#include "../vault/MxTrueTimeEngine.hpp"
#include "ai/MxStreamProviders.hpp"

#include <QAbstractSocket>
#include <QJsonArray>
#include <QRegularExpression>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkRequest>
#include <algorithm>

namespace mx {

IMxStreamProvider::IMxStreamProvider(QNetworkAccessManager* net, QObject* parent)
    : QObject(parent)
    , m_net(net) {}

IMxStreamProvider::~IMxStreamProvider() {
    abort();
}
void IMxStreamProvider::abort() {
    m_streamDoneEmitted = true;
    if (m_ipv4Timer) {
        m_ipv4Timer->stop();
        m_ipv4Timer->deleteLater();
        m_ipv4Timer = nullptr;
    }
    if (m_sslSock) {
        m_sslSock->disconnect(this);
        m_sslSock->abort();
        m_sslSock->deleteLater();
        m_sslSock = nullptr;
    }
    if (m_reply) {
        m_reply->disconnect(this);
        m_reply->abort();
        m_reply->deleteLater();
        m_reply = nullptr;
    }
}
void IMxStreamProvider::postHttpsSseIpv4First(
    const QUrl& url,
    const std::vector<std::pair<QByteArray, QByteArray>>& extraHeaders,
    const QByteArray& jsonBody) {
    m_pendingWriteBuf.clear();
    m_pendingWriteOffset = 0;
    m_lineBuffer.clear();
    m_errorSample.clear();
    m_rawSockBuf.clear();
    m_ssePayloadBuf.clear();
    m_headersParsed = false;
    m_isChunked = false;
    m_streamDoneEmitted = false;
    m_httpStatus = 0;

    if (url.scheme().toLower() != QLatin1String("https")) {
        QNetworkRequest netReq(url);
        netReq.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        for (const auto& kv : extraHeaders) netReq.setRawHeader(kv.first, kv.second);
        attachReplyHandlers(m_net->post(netReq, jsonBody));
        return;
    }

    auto* sock = new QSslSocket(this);
    m_sslSock = sock;
    auto* timer = new QTimer(this);
    timer->setSingleShot(true);
    m_ipv4Timer = timer;
    const qint64 reqMonoStart = MxTrueTimeEngine::monotonicNowMs();

    auto fallbackToQnam = [this, url, extraHeaders, jsonBody]() {
        if (m_streamDoneEmitted || m_headersParsed) return;
        if (m_ipv4Timer) { m_ipv4Timer->stop(); m_ipv4Timer->deleteLater(); m_ipv4Timer = nullptr; }
        if (m_sslSock) {
            m_sslSock->disconnect(this);
            m_sslSock->abort();
            m_sslSock->deleteLater();
            m_sslSock = nullptr;
        }
        QNetworkRequest netReq(url);
        netReq.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        for (const auto& kv : extraHeaders) netReq.setRawHeader(kv.first, kv.second);
        attachReplyHandlers(m_net->post(netReq, jsonBody));
    };

    connect(timer, &QTimer::timeout, this, [this, sock, fallbackToQnam]() {
        // Nur abbrechen, wenn der TCP/TLS-Handshake haengt – NIEMALS mitten im Upload!
        if (sock && (sock->isEncrypted() || sock->state() == QAbstractSocket::ConnectedState)) return;
        fallbackToQnam();
    });
    timer->start(4500);

    auto pumpUploadChunks = [this, sock]() {
        if (!sock || !sock->isEncrypted()) return;
        constexpr qint64 kChunk = 65536;
        while (m_pendingWriteOffset < m_pendingWriteBuf.size() && sock->bytesToWrite() < 262144) {
            const qint64 n = std::min<qint64>(kChunk, m_pendingWriteBuf.size() - m_pendingWriteOffset);
            const qint64 w = sock->write(m_pendingWriteBuf.constData() + m_pendingWriteOffset, n);
            if (w <= 0) break;
            m_pendingWriteOffset += w;
        }
        if (m_pendingWriteOffset >= m_pendingWriteBuf.size() && !m_pendingWriteBuf.isEmpty()) {
            m_pendingWriteBuf.clear();
            m_pendingWriteOffset = 0;
        }
    };
    connect(sock, &QIODevice::bytesWritten, this, [pumpUploadChunks](qint64) { pumpUploadChunks(); });

    connect(sock, &QSslSocket::encrypted, this, [this, sock, url, extraHeaders, jsonBody, pumpUploadChunks]() {
        if (m_ipv4Timer) { m_ipv4Timer->stop(); m_ipv4Timer->deleteLater(); m_ipv4Timer = nullptr; }
        QByteArray path = url.path(QUrl::FullyEncoded).toUtf8();
        if (path.isEmpty()) path = "/";
        if (url.hasQuery()) path += "?" + url.query(QUrl::FullyEncoded).toUtf8();

        QByteArray reqBytes = "POST " + path + " HTTP/1.1\r\n";
        reqBytes += "Host: " + url.host().toUtf8() + "\r\n";
        reqBytes += "Content-Type: application/json\r\n";
        reqBytes += "Accept: text/event-stream\r\n";
        reqBytes += "Connection: close\r\n";
        reqBytes += "Content-Length: " + QByteArray::number(jsonBody.size()) + "\r\n";
        for (const auto& kv : extraHeaders) {
            reqBytes += kv.first + ": " + kv.second + "\r\n";
        }
        reqBytes += "\r\n";
        m_pendingWriteBuf.reserve(reqBytes.size() + jsonBody.size());
        m_pendingWriteBuf = reqBytes;
        m_pendingWriteBuf.append(jsonBody);
        m_pendingWriteOffset = 0;
        pumpUploadChunks();
    });

    auto drainPayloadLines = [this](bool flushRemainder) {
        int nl = -1;
        while ((nl = m_ssePayloadBuf.indexOf('\n')) >= 0) {
            const QByteArray line = m_ssePayloadBuf.left(nl).trimmed();
            m_ssePayloadBuf.remove(0, nl + 1);
            if (!line.isEmpty() && m_httpStatus >= 200 && m_httpStatus < 300) parseLine(line);
        }
        if (flushRemainder && !m_ssePayloadBuf.trimmed().isEmpty()) {
            if (m_httpStatus >= 200 && m_httpStatus < 300) parseLine(m_ssePayloadBuf.trimmed());
            m_ssePayloadBuf.clear();
        }
    };

    auto pumpSocketBytes = [this, sock, reqMonoStart, drainPayloadLines]() {
        if (!sock) return;
        const QByteArray fresh = sock->readAll();
        if (fresh.isEmpty()) return;
        m_rawSockBuf.append(fresh);

        if (!m_headersParsed) {
            const int hdrEnd = m_rawSockBuf.indexOf("\r\n\r\n");
            if (hdrEnd < 0) return;
            const QByteArray hdrBlock = m_rawSockBuf.left(hdrEnd);
            m_rawSockBuf.remove(0, hdrEnd + 4);
            m_headersParsed = true;

            const QList<QByteArray> hdrLines = hdrBlock.split('\n');
            if (!hdrLines.isEmpty()) {
                const QList<QByteArray> parts = hdrLines.first().trimmed().split(' ');
                if (parts.size() >= 2) m_httpStatus = parts[1].toInt();
            }
            for (int i = 1; i < hdrLines.size(); ++i) {
                const QByteArray hl = hdrLines[i].trimmed();
                const int colon = hl.indexOf(':');
                if (colon <= 0) continue;
                const QByteArray k = hl.left(colon).trimmed().toLower();
                const QByteArray v = hl.mid(colon + 1).trimmed();
                if (k == "transfer-encoding" && v.toLower().contains("chunked")) m_isChunked = true;
                if (k == "date" && !v.isEmpty()) {
                    const qint64 rtt = std::max<qint64>(0, MxTrueTimeEngine::monotonicNowMs() - reqMonoStart);
                    MxTrueTimeEngine::instance().observeHttpDateHeader(v, rtt);
                }
            }
        }

        if (m_isChunked) {
            while (true) {
                const int crlf = m_rawSockBuf.indexOf("\r\n");
                if (crlf < 0) break;
                if (crlf == 0) { m_rawSockBuf.remove(0, 2); continue; }
                QByteArray sizeHex = m_rawSockBuf.left(crlf).trimmed();
                const int semi = sizeHex.indexOf(';');
                if (semi >= 0) sizeHex = sizeHex.left(semi).trimmed();
                bool ok = false;
                const int chunkLen = sizeHex.toInt(&ok, 16);
                if (!ok || chunkLen < 0) { m_rawSockBuf.remove(0, crlf + 2); continue; }
                if (chunkLen == 0) {
                    if (m_rawSockBuf.size() >= crlf + 4) m_rawSockBuf.remove(0, crlf + 4);
                    break;
                }
                if (m_rawSockBuf.size() < crlf + 2 + chunkLen + 2) break;
                const QByteArray chunkData = m_rawSockBuf.mid(crlf + 2, chunkLen);
                m_rawSockBuf.remove(0, crlf + 2 + chunkLen + 2);
                if (m_errorSample.size() < 1024) m_errorSample.append(chunkData.left(1024 - m_errorSample.size()));
                m_ssePayloadBuf.append(chunkData);
            }
        } else {
            if (m_errorSample.size() < 1024) m_errorSample.append(m_rawSockBuf.left(1024 - m_errorSample.size()));
            m_ssePayloadBuf.append(m_rawSockBuf);
            m_rawSockBuf.clear();
        }
        drainPayloadLines(false);
    };

    connect(sock, &QSslSocket::readyRead, this, pumpSocketBytes);

    auto finishSslStream = [this, sock, pumpSocketBytes, drainPayloadLines, fallbackToQnam]() {
        if (m_streamDoneEmitted) return;
        if (!m_headersParsed) {
            fallbackToQnam();
            return;
        }
        pumpSocketBytes();
        drainPayloadLines(true);
        m_streamDoneEmitted = true;

        QString err;
        if (m_httpStatus < 200 || m_httpStatus >= 300) {
            QString detail;
            const QJsonObject errJson = QJsonDocument::fromJson(m_errorSample).object();
            if (errJson.contains(QStringLiteral("error"))) {
                const QJsonValue ev = errJson.value(QStringLiteral("error"));
                detail = ev.isObject() ? ev.toObject().value(QStringLiteral("message")).toString() : ev.toString();
            }
            if (detail.isEmpty() && !m_errorSample.trimmed().isEmpty()) {
                detail = QString::fromUtf8(m_errorSample.trimmed().left(280));
            }
            err = QStringLiteral("HTTP %1").arg(m_httpStatus);
            if (!detail.isEmpty()) err += QStringLiteral(": ") + detail;
        }
        if (m_sslSock) {
            m_sslSock->disconnect(this);
            m_sslSock->deleteLater();
            m_sslSock = nullptr;
        }
        if (err.isEmpty() && !m_pendingToolCalls.empty()) {
            const auto calls = std::move(m_pendingToolCalls);
            m_pendingToolCalls.clear();
            emit toolCallsRequested(calls);
            return;
        }
        emit streamFinished(err);
    };

    connect(sock, &QSslSocket::disconnected, this, finishSslStream);
    connect(sock, &QAbstractSocket::errorOccurred, this, [this, sock, finishSslStream, fallbackToQnam](QAbstractSocket::SocketError se) {
        if (m_streamDoneEmitted) return;
        if (!m_headersParsed) {
            fallbackToQnam();
            return;
        }
        if (se == QAbstractSocket::RemoteHostClosedError) {
            finishSslStream();
            return;
        }
        m_streamDoneEmitted = true;
        const QString err = sock ? sock->errorString() : QStringLiteral("Netzwerkfehler");
        if (m_sslSock) {
            m_sslSock->disconnect(this);
            m_sslSock->deleteLater();
            m_sslSock = nullptr;
        }
        emit streamFinished(err);
    });

    const quint16 port = static_cast<quint16>(url.port(443));
    sock->connectToHostEncrypted(url.host(), port, QIODevice::ReadWrite, QAbstractSocket::IPv4Protocol);
}
void IMxStreamProvider::attachReplyHandlers(QNetworkReply* reply) {
    m_reply = reply;
    m_lineBuffer.clear();
    m_errorSample.clear();
    const qint64 reqMonoStart = MxTrueTimeEngine::monotonicNowMs();

    connect(reply, &QNetworkReply::metaDataChanged, this, [reply, reqMonoStart]() {
        const QByteArray dateHdr = reply->rawHeader(QByteArrayLiteral("Date"));
        if (!dateHdr.isEmpty()) {
            const qint64 rtt = std::max<qint64>(0, MxTrueTimeEngine::monotonicNowMs() - reqMonoStart);
            MxTrueTimeEngine::instance().observeHttpDateHeader(dateHdr, rtt);
        }
    });

    connect(reply, &QNetworkReply::readyRead, this, [this]() {
        if (!m_reply) return;
        const QByteArray chunk = m_reply->readAll();
        if (m_errorSample.size() < 1024) m_errorSample.append(chunk.left(1024 - m_errorSample.size()));
        m_lineBuffer.append(chunk);
        int nl = -1;
        while ((nl = m_lineBuffer.indexOf('\n')) >= 0) {
            const QByteArray line = m_lineBuffer.left(nl).trimmed();
            m_lineBuffer.remove(0, nl + 1);
            if (!line.isEmpty()) parseLine(line);
        }
    });

    connect(reply, &QNetworkReply::finished, this, [this]() {
        if (!m_lineBuffer.trimmed().isEmpty()) {
            parseLine(m_lineBuffer.trimmed());
            m_lineBuffer.clear();
        }
        QString err;
        if (m_reply && m_reply->error() != QNetworkReply::NoError
            && m_reply->error() != QNetworkReply::OperationCanceledError) {
            const QByteArray rest = m_reply->readAll();
            if (m_errorSample.size() < 1024 && !rest.isEmpty()) m_errorSample.append(rest.left(1024 - m_errorSample.size()));
            const int httpCode = m_reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            QString detail;
            const QJsonObject errJson = QJsonDocument::fromJson(m_errorSample).object();
            if (errJson.contains(QStringLiteral("error"))) {
                const QJsonValue ev = errJson.value(QStringLiteral("error"));
                detail = ev.isObject() ? ev.toObject().value(QStringLiteral("message")).toString() : ev.toString();
            }
            if (detail.isEmpty() && !m_errorSample.trimmed().isEmpty()) {
                detail = QString::fromUtf8(m_errorSample.trimmed().left(280));
            }
            err = QStringLiteral("HTTP %1").arg(httpCode > 0 ? QString::number(httpCode) : m_reply->errorString());
            if (!detail.isEmpty()) err += QStringLiteral(": ") + detail;
        }
        if (m_reply) {
            m_reply->deleteLater();
            m_reply = nullptr;
        }
        if (err.isEmpty() && !m_pendingToolCalls.empty()) {
            const auto calls = std::move(m_pendingToolCalls);
            m_pendingToolCalls.clear();
            emit toolCallsRequested(calls);
            return;
        }
        emit streamFinished(err);
    });
}

// ─── 1) OLLAMA LOKAL (NDJSON + Vision + <think>-Parser) ──────────────────────
void MxOllamaStreamProvider::startStream(const StreamTurnRequest& req) {
    m_insideThinkTag = false;
    QJsonArray msgs;
    QJsonObject sysObj;
    sysObj.insert(QStringLiteral("role"), QStringLiteral("system"));
    sysObj.insert(QStringLiteral("content"), req.systemPrompt);
    msgs.append(sysObj);

    const int n = static_cast<int>(req.history.size());
    for (int i = 0; i < n; ++i) {
        const auto& hRow = req.history[static_cast<std::size_t>(i)];
        if (hRow.role != QLatin1String("user") && hRow.role != QLatin1String("assistant")) continue;
        if (hRow.content.trimmed().isEmpty() && i < n - 1) continue;
        QJsonObject o;
        o.insert(QStringLiteral("role"), hRow.role);
        o.insert(QStringLiteral("content"), hRow.content);
        if (i == n - 1 && (!req.visionItems.empty() || !req.visionBase64.isEmpty())) {
            QJsonArray imgs;
            if (!req.visionItems.empty()) {
                for (const auto& vi : req.visionItems) {
                    if (!vi.base64Data.isEmpty() && (vi.mimeType.isEmpty() || vi.mimeType.startsWith(QLatin1String("image/"), Qt::CaseInsensitive))) {
                        imgs.append(QString::fromLatin1(vi.base64Data));
                    }
                }
            } else if (req.visionMimeType.isEmpty() || req.visionMimeType.startsWith(QLatin1String("image/"), Qt::CaseInsensitive)) {
                imgs.append(QString::fromLatin1(req.visionBase64));
            }
            if (!imgs.isEmpty()) o.insert(QStringLiteral("images"), imgs);
        }
        msgs.append(o);
    }

    QJsonObject payload;
    payload.insert(QStringLiteral("model"), req.model.rawModelId);
    payload.insert(QStringLiteral("stream"), true);
    if (req.model.supportsThinking) payload.insert(QStringLiteral("think"), req.thinkingDepth != QLatin1String("off"));
    payload.insert(QStringLiteral("messages"), msgs);

    QNetworkRequest netReq(QUrl(QStringLiteral("http://127.0.0.1:11434/api/chat")));
    netReq.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    attachReplyHandlers(m_net->post(netReq, QJsonDocument(payload).toJson(QJsonDocument::Compact)));
}
void MxOllamaStreamProvider::parseLine(const QByteArray& line) {
    const QJsonObject root = QJsonDocument::fromJson(line).object();
    const QJsonObject msgObj = root.value(QStringLiteral("message")).toObject();
    QString content = msgObj.value(QStringLiteral("content")).toString();
    const QString explThinking = msgObj.value(QStringLiteral("thinking")).toString();
    if (!explThinking.isEmpty()) emit deltaReceived(QString(), explThinking);
    if (content.isEmpty()) return;

    QString outText;
    QString outThink;
    int pos = 0;
    while (pos < content.size()) {
        if (!m_insideThinkTag) {
            const int idx = content.indexOf(QStringLiteral("<think>"), pos);
            if (idx < 0) { outText += content.mid(pos); break; }
            outText += content.mid(pos, idx - pos);
            m_insideThinkTag = true;
            pos = idx + 7;
        } else {
            const int idx = content.indexOf(QStringLiteral("</think>"), pos);
            if (idx < 0) { outThink += content.mid(pos); break; }
            outThink += content.mid(pos, idx - pos);
            m_insideThinkTag = false;
            pos = idx + 8;
        }
    }
    if (!outText.isEmpty() || !outThink.isEmpty()) emit deltaReceived(outText, outThink);
}

QString sanitizeHistoryTextForProvider(const QString& raw, bool isAssistant) {
    if (!isAssistant) return raw.trimmed();
    QString s = raw;
    static const QRegularExpression reStrip(
        QStringLiteral("<(?:think|thinking_ampel|board_receipt|board_action|memory_db_action|os_action|personal_os_action|design_action|recall_archive)>[\\s\\S]*?</(?:think|thinking_ampel|board_receipt|board_action|memory_db_action|os_action|personal_os_action|design_action|recall_archive)>"));
    s.remove(reStrip);
    return s.trimmed();
}

// ─── 3) GEMINI DIREKT HTTPS SSE (IPv4-First + Live-Thinking + Rollen-Schutz) ─
void MxGeminiStreamProvider::startStream(const StreamTurnRequest& req) {
    QJsonArray contents;
    QString lastRole;
    QJsonArray accParts;

    auto flushTurn = [&]() {
        if (!lastRole.isEmpty() && !accParts.isEmpty()) {
            QJsonObject item;
            item.insert(QStringLiteral("role"), lastRole);
            item.insert(QStringLiteral("parts"), accParts);
            contents.append(item);
        }
        accParts = QJsonArray{};
    };

    const int n = static_cast<int>(req.history.size());
    for (int i = 0; i < n; ++i) {
        const auto& row = req.history[static_cast<std::size_t>(i)];
        if (row.role != QLatin1String("user") && row.role != QLatin1String("assistant")) continue;
        const bool hasVis = (i == n - 1 && row.role == QStringLiteral("user") && (!req.visionItems.empty() || !req.visionBase64.isEmpty()));
        const QString cleanTxt = sanitizeHistoryTextForProvider(row.content, row.role == QLatin1String("assistant"));
        if (cleanTxt.isEmpty() && !hasVis) continue;

        const QString gemRole = (row.role == QStringLiteral("assistant")) ? QStringLiteral("model") : QStringLiteral("user");
        if (contents.isEmpty() && lastRole.isEmpty() && gemRole == QLatin1String("model")) continue;
        if (gemRole != lastRole) {
            flushTurn();
            lastRole = gemRole;
        }
        if (!cleanTxt.isEmpty()) {
            QJsonObject p;
            p.insert(QStringLiteral("text"), cleanTxt);
            accParts.append(p);
        }
        if (hasVis) {
            auto addGmImg = [&](const QString& mime, const QByteArray& b64) {
                if (b64.isEmpty()) return;
                QJsonObject inlineData;
                inlineData.insert(QStringLiteral("mime_type"), mime);
                inlineData.insert(QStringLiteral("data"), QString::fromLatin1(b64));
                QJsonObject imgPart;
                imgPart.insert(QStringLiteral("inline_data"), inlineData);
                accParts.append(imgPart);
            };
            if (!req.visionItems.empty()) {
                for (const auto& vi : req.visionItems) addGmImg(vi.mimeType, vi.base64Data);
            } else {
                addGmImg(req.visionMimeType, req.visionBase64);
            }
        }
    }
    flushTurn();

    QJsonObject sysPart;
    sysPart.insert(QStringLiteral("text"), req.systemPrompt);
    QJsonObject sysInst;
    sysInst.insert(QStringLiteral("parts"), QJsonArray{sysPart});

    MxNativeToolAgent::appendGeminiToolRounds(contents, req.toolRounds);
    if (!req.synthesisDirective.isEmpty()) {
        QJsonObject synPart;
        synPart.insert(QStringLiteral("text"), req.synthesisDirective);
        QJsonObject synTurn;
        synTurn.insert(QStringLiteral("role"), QStringLiteral("user"));
        synTurn.insert(QStringLiteral("parts"), QJsonArray{synPart});
        contents.append(synTurn);
    }
    QJsonObject payload;
    payload.insert(QStringLiteral("contents"), contents);
    payload.insert(QStringLiteral("systemInstruction"), sysInst);
    MxNativeToolAgent::injectGeminiTools(payload, req.terminalUnlocked);
    if (req.forceNoTools) {
        QJsonObject fcCfg;
        fcCfg.insert(QStringLiteral("mode"), QStringLiteral("NONE"));
        QJsonObject tCfg;
        tCfg.insert(QStringLiteral("functionCallingConfig"), fcCfg);
        payload.insert(QStringLiteral("toolConfig"), tCfg);
    }

    if (req.model.supportsThinking || req.model.rawModelId.contains(QLatin1String("gemini"), Qt::CaseInsensitive)) {
        QJsonObject thinkCfg;
        const QString td = req.thinkingDepth.trimmed().toLower();
        const bool isGem3 = req.model.rawModelId.contains(QLatin1String("gemini-3"), Qt::CaseInsensitive);
        if (td == QLatin1String("off")) {
            thinkCfg.insert(QStringLiteral("includeThoughts"), false);
            if (!isGem3) thinkCfg.insert(QStringLiteral("thinkingBudget"), 0);
        } else {
            thinkCfg.insert(QStringLiteral("includeThoughts"), true);
            if (isGem3) {
                const QString gLevel = (td == QLatin1String("minimal")) ? QStringLiteral("MINIMAL")
                                     : (td == QLatin1String("low"))     ? QStringLiteral("LOW")
                                     : (td == QLatin1String("medium"))  ? QStringLiteral("MEDIUM")
                                                                        : QStringLiteral("HIGH");
                thinkCfg.insert(QStringLiteral("thinkingLevel"), gLevel);
            } else {
                const int budget = (td == QLatin1String("minimal")) ? 1024
                                 : (td == QLatin1String("low"))     ? 4096
                                 : (td == QLatin1String("medium"))  ? 8192
                                 : (td == QLatin1String("high"))    ? 16384
                                 : (td == QLatin1String("max"))     ? 24576
                                                                    : 8192;
                thinkCfg.insert(QStringLiteral("thinkingBudget"), budget);
            }
        }
        QJsonObject genCfg;
        genCfg.insert(QStringLiteral("thinkingConfig"), thinkCfg);
        payload.insert(QStringLiteral("generationConfig"), genCfg);
    }

    const QString url = QStringLiteral("https://generativelanguage.googleapis.com/v1beta/models/")
        + req.model.rawModelId + QStringLiteral(":streamGenerateContent?alt=sse&key=") + req.apiKey;
    postHttpsSseIpv4First(QUrl(url), {}, QJsonDocument(payload).toJson(QJsonDocument::Compact));
}

void MxGeminiStreamProvider::parseLine(const QByteArray& line) {
    if (!line.startsWith("data:")) return;
    const QByteArray slice = line.mid(5).trimmed();
    if (slice == "[DONE]" || slice.isEmpty()) return;

    const QJsonObject root = QJsonDocument::fromJson(slice).object();
    if (root.contains(QStringLiteral("error"))) {
        const QString em = root.value(QStringLiteral("error")).toObject().value(QStringLiteral("message")).toString();
        if (!em.isEmpty()) emit deltaReceived(QStringLiteral("\n⚠️ ") + em, QString());
        return;
    }
    const QJsonObject uMeta = root.value(QStringLiteral("usageMetadata")).toObject();
    if (!uMeta.isEmpty()) {
        emit usageReceived(uMeta.value(QStringLiteral("promptTokenCount")).toInt(),
                           uMeta.value(QStringLiteral("candidatesTokenCount")).toInt()
                           + uMeta.value(QStringLiteral("thoughtsTokenCount")).toInt(),
                           uMeta.value(QStringLiteral("cachedContentTokenCount")).toInt());
    }
    const QJsonArray cands = root.value(QStringLiteral("candidates")).toArray();
    if (cands.isEmpty()) return;
    const QJsonObject firstCand = cands.first().toObject();
    const QString finReason = firstCand.value(QStringLiteral("finishReason")).toString();
    if (!finReason.isEmpty() && finReason != QStringLiteral("STOP") && finReason != QStringLiteral("MAX_TOKENS")) {
        m_apiFinishError = (finReason == QStringLiteral("MALFORMED_FUNCTION_CALL"))
            ? QStringLiteral("Direkter Tool-Aufruf im Text-Modus blockiert (MALFORMED_FUNCTION_CALL)")
            : (QStringLiteral("Gemini FinishReason: ") + finReason);
    }
    const QJsonArray parts = firstCand.value(QStringLiteral("content")).toObject().value(QStringLiteral("parts")).toArray();
    for (const QJsonValue& pv : parts) {
        const QJsonObject po = pv.toObject();
        if (MxNativeToolAgent::extractGeminiPartToolCall(m_pendingToolCalls, po)) continue;
        const QString txt = po.value(QStringLiteral("text")).toString();
        if (txt.isEmpty()) continue;
        if (po.value(QStringLiteral("thought")).toBool(false)) {
            emit deltaReceived(QString(), txt);
        } else {
            emit deltaReceived(txt, QString());
        }
    }
}

} // namespace mx
