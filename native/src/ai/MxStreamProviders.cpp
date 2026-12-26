#include "../vault/MxTrueTimeEngine.hpp"
#include "ai/MxStreamProviders.hpp"

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkRequest>
#include <algorithm>

namespace mx {

IMxStreamProvider::IMxStreamProvider(QNetworkAccessManager* net, QObject* parent)
    : QObject(parent)
    , m_net(net) {}

void IMxStreamProvider::abort() {
    if (m_reply) m_reply->abort();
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
        if (m_errorSample.size() < 1024) {
            m_errorSample.append(chunk.left(1024 - m_errorSample.size()));
        }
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
            if (m_errorSample.size() < 1024 && !rest.isEmpty()) {
                m_errorSample.append(rest.left(1024 - m_errorSample.size()));
            }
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
    for (int i = std::max(0, n - 18); i < n; ++i) {
        const auto& hRow = req.history[static_cast<std::size_t>(i)];
        if (hRow.role != QLatin1String("user") && hRow.role != QLatin1String("assistant")) continue;
        QJsonObject o;
        o.insert(QStringLiteral("role"), req.history[static_cast<std::size_t>(i)].role);
        o.insert(QStringLiteral("content"), req.history[static_cast<std::size_t>(i)].content);
        if (i == n - 1 && !req.visionBase64.isEmpty()) {
            QJsonArray imgs;
            imgs.append(QString::fromLatin1(req.visionBase64));
            o.insert(QStringLiteral("images"), imgs);
        }
        msgs.append(o);
    }

    QJsonObject payload;
    payload.insert(QStringLiteral("model"), req.model.rawModelId);
    payload.insert(QStringLiteral("stream"), true);
    payload.insert(QStringLiteral("messages"), msgs);

    QNetworkRequest netReq(QUrl(QStringLiteral("http://127.0.0.1:11434/api/chat")));
    netReq.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    attachReplyHandlers(m_net->post(netReq, QJsonDocument(payload).toJson(QJsonDocument::Compact)));
}

void MxOllamaStreamProvider::parseLine(const QByteArray& line) {
    const QJsonObject obj = QJsonDocument::fromJson(line).object();
    const QJsonObject msgObj = obj.value(QStringLiteral("message")).toObject();
    QString chunk = msgObj.value(QStringLiteral("content")).toString();
    const QString explicitThink = msgObj.value(QStringLiteral("thinking")).toString();
    if (!explicitThink.isEmpty()) emit deltaReceived(QString(), explicitThink);
    if (chunk.isEmpty()) return;

    if (chunk.contains(QStringLiteral("<think>"))) {
        m_insideThinkTag = true;
        chunk.replace(QStringLiteral("<think>"), QString());
    }
    if (m_insideThinkTag) {
        const int endIdx = chunk.indexOf(QStringLiteral("</think>"));
        if (endIdx >= 0) {
            const QString rPart = chunk.left(endIdx);
            const QString cPart = chunk.mid(endIdx + 8);
            m_insideThinkTag = false;
            emit deltaReceived(cPart, rPart);
        } else {
            emit deltaReceived(QString(), chunk);
        }
    } else {
        emit deltaReceived(chunk, QString());
    }
}

// ─── 2) OPENROUTER HTTPS SSE (Multimodal Vision + Capability Reasoning) ──────
void MxOpenRouterStreamProvider::startStream(const StreamTurnRequest& req) {
    QJsonArray msgs;
    QJsonObject sysObj;
    sysObj.insert(QStringLiteral("role"), QStringLiteral("system"));
    sysObj.insert(QStringLiteral("content"), req.systemPrompt);
    msgs.append(sysObj);

    const int n = static_cast<int>(req.history.size());
    for (int i = std::max(0, n - 22); i < n; ++i) {
        const auto& row = req.history[static_cast<std::size_t>(i)];
        if (row.role != QLatin1String("user") && row.role != QLatin1String("assistant")) continue;
        QJsonObject o;
        o.insert(QStringLiteral("role"), row.role);
        if (i == n - 1 && row.role == QStringLiteral("user") && !req.visionBase64.isEmpty()) {
            QJsonArray contentArr;
            QJsonObject txtPart;
            txtPart.insert(QStringLiteral("type"), QStringLiteral("text"));
            txtPart.insert(QStringLiteral("text"), row.content);
            contentArr.append(txtPart);

            QJsonObject imgUrlObj;
            imgUrlObj.insert(QStringLiteral("url"),
                QStringLiteral("data:") + req.visionMimeType + QStringLiteral(";base64,") + QString::fromLatin1(req.visionBase64));
            QJsonObject imgPart;
            imgPart.insert(QStringLiteral("type"), QStringLiteral("image_url"));
            imgPart.insert(QStringLiteral("image_url"), imgUrlObj);
            contentArr.append(imgPart);
            o.insert(QStringLiteral("content"), contentArr);
        } else {
            o.insert(QStringLiteral("content"), row.content);
        }
        msgs.append(o);
    }

    QJsonObject payload;
    payload.insert(QStringLiteral("model"), req.model.rawModelId);
    payload.insert(QStringLiteral("stream"), true);
    payload.insert(QStringLiteral("messages"), msgs);

    if (req.model.supportsThinking) {
        QJsonObject reasoning;
        const QString eff = (req.thinkingDepth == QStringLiteral("high") || req.thinkingDepth == QStringLiteral("RED"))
            ? QStringLiteral("high")
            : ((req.thinkingDepth == QStringLiteral("low") || req.thinkingDepth == QStringLiteral("GREEN"))
               ? QStringLiteral("low") : QStringLiteral("medium"));
        reasoning.insert(QStringLiteral("effort"), eff);
        payload.insert(QStringLiteral("reasoning"), reasoning);
    }

    QNetworkRequest netReq(QUrl(QStringLiteral("https://openrouter.ai/api/v1/chat/completions")));
    netReq.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    netReq.setRawHeader("Authorization", QByteArray("Bearer ") + req.apiKey.toUtf8());
    netReq.setRawHeader("HTTP-Referer", "https://matrixel.local");
    netReq.setRawHeader("X-Title", "Matrixel Native OS C++20");
    attachReplyHandlers(m_net->post(netReq, QJsonDocument(payload).toJson(QJsonDocument::Compact)));
}

void MxOpenRouterStreamProvider::parseLine(const QByteArray& line) {
    if (!line.startsWith("data:")) return;
    const QByteArray slice = line.mid(5).trimmed();
    if (slice == "[DONE]" || slice.isEmpty()) return;

    const QJsonObject root = QJsonDocument::fromJson(slice).object();
    if (root.contains(QStringLiteral("error"))) {
        const QString em = root.value(QStringLiteral("error")).toObject().value(QStringLiteral("message")).toString();
        if (!em.isEmpty()) emit deltaReceived(QStringLiteral("\n⚠️ ") + em, QString());
        return;
    }
    const QJsonArray choices = root.value(QStringLiteral("choices")).toArray();
    if (choices.isEmpty()) return;
    const QJsonObject delta = choices.first().toObject().value(QStringLiteral("delta")).toObject();
    const QString cDelta = delta.value(QStringLiteral("content")).toString();
    QString rDelta = delta.value(QStringLiteral("reasoning")).toString();
    if (rDelta.isEmpty()) rDelta = delta.value(QStringLiteral("reasoning_content")).toString();
    if (!cDelta.isEmpty() || !rDelta.isEmpty()) emit deltaReceived(cDelta, rDelta);
}

// ─── 3) GEMINI DIREKT HTTPS SSE (Multimodal Vision + Thinking) ───────────────
void MxGeminiStreamProvider::startStream(const StreamTurnRequest& req) {
    QJsonArray contents;
    const int n = static_cast<int>(req.history.size());
    for (int i = std::max(0, n - 22); i < n; ++i) {
        const auto& row = req.history[static_cast<std::size_t>(i)];
        if (row.role != QLatin1String("user") && row.role != QLatin1String("assistant")) continue;
        QJsonArray parts;
        QJsonObject p;
        p.insert(QStringLiteral("text"), row.content);
        parts.append(p);
        if (i == n - 1 && row.role == QStringLiteral("user") && !req.visionBase64.isEmpty()) {
            QJsonObject inlineData;
            inlineData.insert(QStringLiteral("mime_type"), req.visionMimeType);
            inlineData.insert(QStringLiteral("data"), QString::fromLatin1(req.visionBase64));
            QJsonObject imgPart;
            imgPart.insert(QStringLiteral("inline_data"), inlineData);
            parts.append(imgPart);
        }
        QJsonObject item;
        item.insert(QStringLiteral("role"), row.role == QStringLiteral("assistant") ? QStringLiteral("model") : QStringLiteral("user"));
        item.insert(QStringLiteral("parts"), parts);
        contents.append(item);
    }

    QJsonObject sysPart;
    sysPart.insert(QStringLiteral("text"), req.systemPrompt);
    QJsonObject sysInst;
    sysInst.insert(QStringLiteral("parts"), QJsonArray{sysPart});

    QJsonObject payload;
    payload.insert(QStringLiteral("contents"), contents);
    payload.insert(QStringLiteral("systemInstruction"), sysInst);

    const QString url = QStringLiteral("https://generativelanguage.googleapis.com/v1beta/models/")
        + req.model.rawModelId + QStringLiteral(":streamGenerateContent?alt=sse&key=") + req.apiKey;
    QNetworkRequest netReq{QUrl(url)};
    netReq.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    attachReplyHandlers(m_net->post(netReq, QJsonDocument(payload).toJson(QJsonDocument::Compact)));
}

void MxGeminiStreamProvider::parseLine(const QByteArray& line) {
    if (!line.startsWith("data:")) return;
    const QByteArray slice = line.mid(5).trimmed();
    if (slice == "[DONE]" || slice.isEmpty()) return;

    const QJsonArray cands = QJsonDocument::fromJson(slice).object().value(QStringLiteral("candidates")).toArray();
    if (cands.isEmpty()) return;
    const QJsonArray parts = cands.first().toObject().value(QStringLiteral("content")).toObject().value(QStringLiteral("parts")).toArray();
    for (const QJsonValue& pv : parts) {
        const QJsonObject po = pv.toObject();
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
