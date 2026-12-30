#include "MxStreamProviders.hpp"

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>

namespace mx {

// ─── 1) OPENROUTER / OPENAI / MISTRAL CLOUD SSE (Turn-Sanitizer + Vision) ───
void MxOpenRouterStreamProvider::startStream(const StreamTurnRequest& req) {
    QJsonArray msgs;
    if (!req.systemPrompt.trimmed().isEmpty()) {
        QJsonObject sysObj;
        sysObj.insert(QStringLiteral("role"), QStringLiteral("system"));
        sysObj.insert(QStringLiteral("content"), req.systemPrompt);
        msgs.append(sysObj);
    }

    const int n = static_cast<int>(req.history.size());
    bool seenFirstUser = false;
    for (int i = 0; i < n; ++i) {
        const auto& row = req.history[static_cast<std::size_t>(i)];
        if (row.role != QLatin1String("user") && row.role != QLatin1String("assistant")) continue;
        if (!seenFirstUser && row.role != QLatin1String("user")) continue;
        const bool hasVis = (i == n - 1 && row.role == QStringLiteral("user")
                             && (!req.visionItems.empty() || !req.visionBase64.isEmpty()));
        const QString cleanTxt = sanitizeHistoryTextForProvider(row.content, row.role == QLatin1String("assistant"));
        if (cleanTxt.isEmpty() && !hasVis) continue;
        seenFirstUser = true;

        if (!msgs.isEmpty() && !hasVis) {
            QJsonObject prev = msgs.last().toObject();
            if (prev.value(QStringLiteral("role")).toString() == row.role
                && prev.value(QStringLiteral("content")).isString()) {
                prev.insert(QStringLiteral("content"),
                            prev.value(QStringLiteral("content")).toString() + QStringLiteral("\n\n") + cleanTxt);
                msgs.replace(msgs.size() - 1, prev);
                continue;
            }
        }

        QJsonObject o;
        o.insert(QStringLiteral("role"), row.role);
        if (hasVis) {
            QJsonArray contentArr;
            if (!cleanTxt.isEmpty()) {
                contentArr.append(QJsonObject{
                    {QStringLiteral("type"), QStringLiteral("text")},
                    {QStringLiteral("text"), cleanTxt}
                });
            }
            auto addMedia = [&](const QString& mime, const QByteArray& b64, const QString& fileName, const QString& audioFmt) {
                if (b64.isEmpty()) return;
                if (mime.startsWith(QLatin1String("audio/"), Qt::CaseInsensitive) || !audioFmt.isEmpty()) {
                    const QString fmt = !audioFmt.isEmpty() ? audioFmt : QStringLiteral("wav");
                    contentArr.append(QJsonObject{
                        {QStringLiteral("type"), QStringLiteral("input_audio")},
                        {QStringLiteral("input_audio"), QJsonObject{
                            {QStringLiteral("data"), QString::fromLatin1(b64)},
                            {QStringLiteral("format"), fmt}
                        }}
                    });
                } else if (mime.compare(QLatin1String("application/pdf"), Qt::CaseInsensitive) == 0) {
                    contentArr.append(QJsonObject{
                        {QStringLiteral("type"), QStringLiteral("file")},
                        {QStringLiteral("file"), QJsonObject{
                            {QStringLiteral("filename"), fileName.isEmpty() ? QStringLiteral("document.pdf") : fileName},
                            {QStringLiteral("file_data"), QStringLiteral("data:application/pdf;base64,") + QString::fromLatin1(b64)}
                        }}
                    });
                } else if (mime.startsWith(QLatin1String("image/"), Qt::CaseInsensitive) || mime.isEmpty()) {
                    const QString effMime = mime.isEmpty() ? QStringLiteral("image/png") : mime;
                    contentArr.append(QJsonObject{
                        {QStringLiteral("type"), QStringLiteral("image_url")},
                        {QStringLiteral("image_url"), QJsonObject{
                            {QStringLiteral("url"), QStringLiteral("data:") + effMime + QStringLiteral(";base64,") + QString::fromLatin1(b64)}
                        }}
                    });
                }
            };
            if (!req.visionItems.empty()) {
                for (const auto& vi : req.visionItems) addMedia(vi.mimeType, vi.base64Data, vi.fileName, vi.audioFormat);
            } else {
                addMedia(req.visionMimeType, req.visionBase64, QString(), QString());
            }
            o.insert(QStringLiteral("content"), contentArr);
        } else {
            o.insert(QStringLiteral("content"), cleanTxt);
        }
        msgs.append(o);
    }

    MxNativeToolAgent::appendOpenRouterToolRounds(msgs, req.toolRounds);
    if (!req.synthesisDirective.isEmpty()) {
        msgs.append(QJsonObject{
            {QStringLiteral("role"), QStringLiteral("user")},
            {QStringLiteral("content"), req.synthesisDirective}
        });
    }

    const QString prov = req.model.provider;
    QJsonObject payload;
    payload.insert(QStringLiteral("model"), req.model.rawModelId);
    payload.insert(QStringLiteral("stream"), true);
    payload.insert(QStringLiteral("messages"), msgs);
    MxNativeToolAgent::injectOpenRouterTools(payload, req.terminalUnlocked);
    if (req.forceNoTools) {
        payload.insert(QStringLiteral("tool_choice"), QStringLiteral("none"));
    }

    if (prov == QLatin1String("openrouter")) {
        payload.insert(QStringLiteral("include_reasoning"), true);
        if (req.model.supportsThinking || req.model.rawModelId.contains(QLatin1String("gemini"), Qt::CaseInsensitive)) {
            const QString eff = (req.thinkingDepth == QStringLiteral("high") || req.thinkingDepth == QStringLiteral("RED") || req.thinkingDepth == QStringLiteral("max"))
                ? QStringLiteral("high")
                : ((req.thinkingDepth == QStringLiteral("low") || req.thinkingDepth == QStringLiteral("minimal") || req.thinkingDepth == QStringLiteral("GREEN"))
                   ? QStringLiteral("low") : QStringLiteral("medium"));
            payload.insert(QStringLiteral("reasoning"), QJsonObject{{QStringLiteral("effort"), eff}, {QStringLiteral("exclude"), false}});
        }
    }

    QUrl endpoint(QStringLiteral("https://openrouter.ai/api/v1/chat/completions"));
    std::vector<std::pair<QByteArray, QByteArray>> headers = {
        {"Authorization", QByteArray("Bearer ") + req.apiKey.toUtf8()}
    };
    if (prov == QLatin1String("openai")) {
        endpoint = QUrl(QStringLiteral("https://api.openai.com/v1/chat/completions"));
    } else if (prov == QLatin1String("mistral")) {
        endpoint = QUrl(QStringLiteral("https://api.mistral.ai/v1/chat/completions"));
    } else {
        headers.emplace_back("HTTP-Referer", "https://matrixel.local");
        headers.emplace_back("X-Title", "Matrixel Native OS C++20");
    }

    postHttpsSseIpv4First(endpoint, headers, QJsonDocument(payload).toJson(QJsonDocument::Compact));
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
    const QJsonObject usage = root.value(QStringLiteral("usage")).toObject();
    if (!usage.isEmpty()) {
        const QJsonObject pDetails = usage.value(QStringLiteral("prompt_tokens_details")).toObject();
        int cachedTok = pDetails.value(QStringLiteral("cached_tokens")).toInt();
        if (cachedTok <= 0) cachedTok = usage.value(QStringLiteral("prompt_cache_hit_tokens")).toInt();
        emit usageReceived(usage.value(QStringLiteral("prompt_tokens")).toInt(),
                           usage.value(QStringLiteral("completion_tokens")).toInt(),
                           std::max(0, cachedTok));
    }
    const QJsonArray choices = root.value(QStringLiteral("choices")).toArray();
    if (choices.isEmpty()) return;
    const QJsonObject delta = choices.first().toObject().value(QStringLiteral("delta")).toObject();
    MxNativeToolAgent::accumulateOpenRouterDelta(m_pendingToolCalls, delta);
    const QString cDelta = delta.value(QStringLiteral("content")).toString();
    QString rDelta = delta.value(QStringLiteral("reasoning")).toString();
    if (rDelta.isEmpty()) rDelta = delta.value(QStringLiteral("reasoning_content")).toString();
    if (rDelta.isEmpty() && delta.contains(QStringLiteral("reasoning_details"))) {
        const QJsonArray rdArr = delta.value(QStringLiteral("reasoning_details")).toArray();
        for (const QJsonValue& rv : rdArr) {
            const QJsonObject ro = rv.toObject();
            const QString rt = ro.value(QStringLiteral("text")).toString();
            const QString rs = ro.value(QStringLiteral("summary")).toString();
            if (!rt.isEmpty()) rDelta += rt;
            else if (!rs.isEmpty()) rDelta += rs;
        }
    }
    if (!cDelta.isEmpty() || !rDelta.isEmpty()) emit deltaReceived(cDelta, rDelta);
}

// ─── 2) ANTHROPIC DIREKT HTTPS SSE (Claude Messages API + Vision + Thinking) ─
void MxAnthropicStreamProvider::startStream(const StreamTurnRequest& req) {
    QJsonArray msgs;
    const int n = static_cast<int>(req.history.size());
    bool seenFirstUser = false;
    for (int i = 0; i < n; ++i) {
        const auto& row = req.history[static_cast<std::size_t>(i)];
        if (row.role != QLatin1String("user") && row.role != QLatin1String("assistant")) continue;
        if (!seenFirstUser && row.role != QLatin1String("user")) continue;
        const bool hasVis = (i == n - 1 && row.role == QStringLiteral("user")
                             && (!req.visionItems.empty() || !req.visionBase64.isEmpty()));
        const QString cleanTxt = sanitizeHistoryTextForProvider(row.content, row.role == QLatin1String("assistant"));
        if (cleanTxt.isEmpty() && !hasVis) continue;
        seenFirstUser = true;

        QJsonArray parts;
        if (hasVis) {
            auto addImg = [&](const QString& mime, const QByteArray& b64) {
                if (b64.isEmpty()) return;
                if (mime.compare(QLatin1String("application/pdf"), Qt::CaseInsensitive) == 0) {
                    parts.append(QJsonObject{
                        {QStringLiteral("type"), QStringLiteral("document")},
                        {QStringLiteral("source"), QJsonObject{
                            {QStringLiteral("type"), QStringLiteral("base64")},
                            {QStringLiteral("media_type"), QStringLiteral("application/pdf")},
                            {QStringLiteral("data"), QString::fromLatin1(b64)}
                        }}
                    });
                } else if (mime.startsWith(QLatin1String("image/"), Qt::CaseInsensitive) || mime.isEmpty()) {
                    parts.append(QJsonObject{
                        {QStringLiteral("type"), QStringLiteral("image")},
                        {QStringLiteral("source"), QJsonObject{
                            {QStringLiteral("type"), QStringLiteral("base64")},
                            {QStringLiteral("media_type"), mime.isEmpty() ? QStringLiteral("image/png") : mime},
                            {QStringLiteral("data"), QString::fromLatin1(b64)}
                        }}
                    });
                }
            };
            if (!req.visionItems.empty()) {
                for (const auto& vi : req.visionItems) addImg(vi.mimeType, vi.base64Data);
            } else {
                addImg(req.visionMimeType, req.visionBase64);
            }
        }
        if (!cleanTxt.isEmpty()) {
            parts.append(QJsonObject{
                {QStringLiteral("type"), QStringLiteral("text")},
                {QStringLiteral("text"), cleanTxt}
            });
        }
        if (parts.isEmpty()) continue;

        if (!msgs.isEmpty()) {
            QJsonObject prev = msgs.last().toObject();
            if (prev.value(QStringLiteral("role")).toString() == row.role) {
                QJsonArray prevParts = prev.value(QStringLiteral("content")).toArray();
                for (const auto& pv : parts) prevParts.append(pv);
                prev.insert(QStringLiteral("content"), prevParts);
                msgs.replace(msgs.size() - 1, prev);
                continue;
            }
        }
        msgs.append(QJsonObject{
            {QStringLiteral("role"), row.role},
            {QStringLiteral("content"), parts}
        });
    }

    if (!req.synthesisDirective.isEmpty()) {
        msgs.append(QJsonObject{
            {QStringLiteral("role"), QStringLiteral("user")},
            {QStringLiteral("content"), QJsonArray{QJsonObject{
                {QStringLiteral("type"), QStringLiteral("text")},
                {QStringLiteral("text"), req.synthesisDirective}
            }}}
        });
    }

    QJsonObject payload;
    payload.insert(QStringLiteral("model"), req.model.rawModelId);
    payload.insert(QStringLiteral("max_tokens"), 8192);
    payload.insert(QStringLiteral("stream"), true);
    if (!req.systemPrompt.trimmed().isEmpty()) {
        payload.insert(QStringLiteral("system"), req.systemPrompt);
    }
    payload.insert(QStringLiteral("messages"), msgs);

    postHttpsSseIpv4First(
        QUrl(QStringLiteral("https://api.anthropic.com/v1/messages")),
        {
            {"x-api-key", req.apiKey.toUtf8()},
            {"anthropic-version", "2023-06-01"}
        },
        QJsonDocument(payload).toJson(QJsonDocument::Compact));
}

void MxAnthropicStreamProvider::parseLine(const QByteArray& line) {
    if (!line.startsWith("data:")) return;
    const QByteArray slice = line.mid(5).trimmed();
    if (slice.isEmpty() || slice == "[DONE]") return;
    const QJsonObject root = QJsonDocument::fromJson(slice).object();
    const QString type = root.value(QStringLiteral("type")).toString();
    if (type == QLatin1String("error")) {
        const QString em = root.value(QStringLiteral("error")).toObject().value(QStringLiteral("message")).toString();
        if (!em.isEmpty()) emit deltaReceived(QStringLiteral("\n⚠️ ") + em, QString());
        return;
    }
    if (type == QLatin1String("message_start")) {
        const QJsonObject u = root.value(QStringLiteral("message")).toObject().value(QStringLiteral("usage")).toObject();
        if (!u.isEmpty()) {
            emit usageReceived(u.value(QStringLiteral("input_tokens")).toInt(),
                               u.value(QStringLiteral("output_tokens")).toInt(),
                               u.value(QStringLiteral("cache_read_input_tokens")).toInt());
        }
        return;
    }
    if (type == QLatin1String("message_delta")) {
        const QJsonObject u = root.value(QStringLiteral("usage")).toObject();
        if (!u.isEmpty()) emit usageReceived(0, u.value(QStringLiteral("output_tokens")).toInt());
        return;
    }
    if (type == QLatin1String("content_block_delta")) {
        const QJsonObject d = root.value(QStringLiteral("delta")).toObject();
        const QString dt = d.value(QStringLiteral("type")).toString();
        if (dt == QLatin1String("text_delta")) {
            const QString t = d.value(QStringLiteral("text")).toString();
            if (!t.isEmpty()) emit deltaReceived(t, QString());
        } else if (dt == QLatin1String("thinking_delta")) {
            const QString th = d.value(QStringLiteral("thinking")).toString();
            if (!th.isEmpty()) emit deltaReceived(QString(), th);
        }
    }
}

} // namespace mx
