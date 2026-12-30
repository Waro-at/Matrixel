#include "ai/MxNativeAiEngine.hpp"
#include "MxLocalWebResearcher.hpp"
#include "memory/MxMemoryEngine.hpp"
#include "../os/MxPersonalOsAdapter.hpp"

#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QTimer>

namespace mx {

void MxNativeAiEngine::startProviderForTurn(const NativeModelDescriptor& desc, const std::vector<VisionPayloadItem>& visItems, bool forceSynthesis) {
    if (desc.provider == QStringLiteral("openrouter")
        || desc.provider == QStringLiteral("openai")
        || desc.provider == QStringLiteral("mistral")) {
        m_activeProvider = std::make_unique<MxOpenRouterStreamProvider>(&m_net, this);
    } else if (desc.provider == QStringLiteral("anthropic")) {
        m_activeProvider = std::make_unique<MxAnthropicStreamProvider>(&m_net, this);
    } else if (desc.provider == QStringLiteral("gemini")) {
        m_activeProvider = std::make_unique<MxGeminiStreamProvider>(&m_net, this);
    } else {
        m_activeProvider = std::make_unique<MxOllamaStreamProvider>(&m_net, this);
    }

    const ToolAgentPolicy toolPolicy = MxNativeToolAgent::loadPolicy(
        m_vault ? m_vault->getSetting(QStringLiteral("ai.maxToolRounds")) : QString());
    const int contentLenBeforeTurn = m_liveAssistantRow.content.size();

    connect(m_activeProvider.get(), &IMxStreamProvider::toolCallsRequested, this,
            [this, desc, visItems, forceSynthesis, toolPolicy](const std::vector<NativeToolCall>& calls) {
        if (!m_toolAgent) {
            m_liveAssistantRow.content += toolPolicy.fallbackNotice;
            m_liveAssistantRow.durationMs = m_turnTimer.isValid() ? m_turnTimer.elapsed() : 0;
            m_vault->insertOrUpdateMessage(m_liveAssistantRow);
            m_streamingConvId.clear();
            if (m_turnTickTimer) m_turnTickTimer->stop();
            emit generatingChanged();
            return;
        }
        if (forceSynthesis || m_activeToolRounds.size() >= toolPolicy.maxRounds) {
            if (!forceSynthesis) {
                m_statusText = QStringLiteral("📝 Werkzeug-Limit erreicht – erstelle Zusammenfassung…");
                emit statusChanged();
                QTimer::singleShot(10, this, [this, desc, visItems]() {
                    if (m_userAborted || m_streamingConvId.isEmpty()) return;
                    startProviderForTurn(desc, visItems, true);
                });
                return;
            }
            m_liveAssistantRow.content += toolPolicy.fallbackNotice;
            if (m_activeConvId == m_liveAssistantRow.convId) {
                m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning,
                                              m_turnTimer.elapsed(), m_liveAssistantRow.inputTokens, m_liveAssistantRow.outputTokens);
            }
            m_liveAssistantRow.durationMs = m_turnTimer.isValid() ? m_turnTimer.elapsed() : 0;
            m_vault->insertOrUpdateMessage(m_liveAssistantRow);
            m_streamingConvId.clear();
            if (m_turnTickTimer) m_turnTickTimer->stop();
            emit generatingChanged();
            return;
        }
        m_statusText = QStringLiteral("⚙️ Autopilot führt Befehl aus (%1/%2)…")
            .arg(m_activeToolRounds.size() + 1).arg(toolPolicy.maxRounds);
        emit statusChanged();
        m_toolAgent->executeToolCallsAsync(calls, QString(), [this](const QString& prog) {
            m_liveAssistantRow.content += prog;
            if (m_activeConvId == m_liveAssistantRow.convId) {
                m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning,
                                              m_turnTimer.elapsed(), m_liveAssistantRow.inputTokens, m_liveAssistantRow.outputTokens);
            }
        }, [this, desc, visItems, calls, toolPolicy](const std::vector<QString>& results) {
            m_activeToolRounds.push_back(NativeToolRoundEntry{calls, results});
            const bool reachedLimit = (m_activeToolRounds.size() >= toolPolicy.maxRounds);
            if (reachedLimit) {
                m_statusText = QStringLiteral("📝 Werkzeug-Limit (%1) erreicht – erstelle deutsche Zusammenfassung…").arg(toolPolicy.maxRounds);
                emit statusChanged();
            }
            QTimer::singleShot(10, this, [this, desc, visItems, reachedLimit]() {
                if (m_userAborted || m_streamingConvId.isEmpty()) return;
                startProviderForTurn(desc, visItems, reachedLimit);
            });
        });
    });
    connect(m_activeProvider.get(), &IMxStreamProvider::usageReceived, this,
            [this](int inTok, int outTok, int cachedTok) {
                if (inTok > 0) m_liveAssistantRow.inputTokens = inTok;
                if (outTok > 0) m_liveAssistantRow.outputTokens = outTok;
                if (cachedTok >= 0) m_liveAssistantRow.cachedInputTokens = cachedTok;
            });

    connect(m_activeProvider.get(), &IMxStreamProvider::deltaReceived, this,
            [this](const QString& cDelta, const QString& rDelta) {
                m_liveAssistantRow.content += cDelta;
                m_liveAssistantRow.reasoning += rDelta;
                if (m_activeConvId == m_liveAssistantRow.convId) {
                    m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning,
                                                  m_turnTimer.elapsed(), m_liveAssistantRow.inputTokens, m_liveAssistantRow.outputTokens);
                    emit streamChunkArrived();
                }
            });

    connect(m_activeProvider.get(), &IMxStreamProvider::streamFinished, this,
            [this, desc, contentLenBeforeTurn, forceSynthesis, toolPolicy](const QString& err) {
        m_liveAssistantRow.durationMs = m_turnTimer.isValid() ? m_turnTimer.elapsed() : 0;
        const bool addedTextThisHop = m_liveAssistantRow.content.mid(contentLenBeforeTurn).trimmed().isEmpty() == false;
        if (!err.isEmpty() && m_liveAssistantRow.content.isEmpty() && !m_turnUsedFallback) {
            const NativeModelDescriptor fb = resolveFallbackConductor(desc.fullId);
            if (!fb.fullId.isEmpty() && fb.fullId != desc.fullId) {
                m_turnUsedFallback = true;
                m_failedModelLabel = desc.cleanTitle.isEmpty() ? desc.fullId : desc.cleanTitle;
                m_failedReasonShort = err.left(140);
                m_liveAssistantRow.modelLabel = QStringLiteral("🎻 Dirigent (") + fb.cleanTitle + QStringLiteral(")");
                m_statusText = QStringLiteral("🎻 Gewähltes Modell antwortet nicht – Dirigent übernimmt sofort…");
                emit statusChanged();
                QTimer::singleShot(10, this, [this, fb]() { startProviderForTurn(fb, m_lastTurnVisItems); });
                return;
            }
            m_liveAssistantRow.content = QStringLiteral("⚠️ Engine-Hinweis: ") + err;
        } else if (!err.isEmpty() && m_liveAssistantRow.content.isEmpty()) {
            m_liveAssistantRow.content = QStringLiteral("⚠️ Auch Dirigenten-Fallback fehlgeschlagen (") + m_failedModelLabel + QStringLiteral("): ") + err;
        } else if (!err.isEmpty() && !addedTextThisHop) {
            m_liveAssistantRow.content += QStringLiteral("\n\n⚠️ Engine-Hinweis: ") + err;
        } else if (m_liveAssistantRow.content.isEmpty()) {
            m_liveAssistantRow.content = !m_activeToolRounds.empty() ? toolPolicy.fallbackNotice : QStringLiteral("_(Abgebrochen oder leere Antwort)_");
        } else if (!m_activeToolRounds.empty() && !addedTextThisHop) {
            if (!forceSynthesis) {
                QTimer::singleShot(10, this, [this, desc]() { startProviderForTurn(desc, m_lastTurnVisItems, true); });
                return;
            }
            m_liveAssistantRow.content += toolPolicy.fallbackNotice;
        }
        if (m_activeConvId == m_liveAssistantRow.convId) {
            m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning,
                                          m_liveAssistantRow.durationMs, m_liveAssistantRow.inputTokens, m_liveAssistantRow.outputTokens);
        } else {
            m_readyFinishedConvId = m_liveAssistantRow.convId;
        }
        if (err.isEmpty() && m_archiveRecallHopsUsed < 2 && m_memory && m_memory->archiveRecallEnabled()
            && m_liveAssistantRow.content.contains(QLatin1String("<recall_archive>"))) {
            static const QRegularExpression reRec(
                QStringLiteral("<recall_archive>\\s*(\\{.*?\\})\\s*</recall_archive>"),
                QRegularExpression::DotMatchesEverythingOption);
            const auto mRec = reRec.match(m_liveAssistantRow.content);
            if (mRec.hasMatch()) {
                const QJsonObject ro = QJsonDocument::fromJson(mRec.captured(1).toUtf8()).object();
                const int fromI = ro.value(QStringLiteral("from")).toInt(ro.value(QStringLiteral("from_index")).toInt(1));
                const int toI = ro.value(QStringLiteral("to")).toInt(ro.value(QStringLiteral("to_index")).toInt(fromI + 6));
                const QString qStr = ro.value(QStringLiteral("query")).toString();
                const auto& curAll = m_msgModel.messages();
                if (curAll.size() >= 2) {
                    std::vector<VaultMessageRow> rawH(curAll.begin(), curAll.end() - 1);
                    const QString sliceTxt = m_memory->queryArchiveSlice(rawH, fromI, toI, qStr, 18);
                    if (!sliceTxt.isEmpty()) {
                        ++m_archiveRecallHopsUsed;
                        m_liveAssistantRow.content.clear();
                        m_liveAssistantRow.reasoning.clear();
                        m_msgModel.updateLastAssistant(QStringLiteral("_(📖 Schlage Original-Nachrichten #%1–#%2 nach…)_").arg(fromI).arg(toI), QString(), 0);
                        StreamTurnRequest hopReq;
                        hopReq.model = desc;
                        hopReq.systemPrompt = m_memory->assembleLayeredSystemPrompt()
                            + (m_personalOs ? m_personalOs->buildSystemPromptDirective() : QString());
                        hopReq.thinkingDepth = (m_thinkingDepth == QLatin1String("auto")) ? m_resolvedAutoDepth : m_thinkingDepth;
                        hopReq.terminalUnlocked = m_terminalUnlockedLive;
                        hopReq.toolRounds = m_activeToolRounds;
                        hopReq.apiKey = m_catalog.apiKeyForProvider(desc.provider);
                        hopReq.history = m_memory->sliceShortTermHistory(rawH);
                        if (!hopReq.history.empty()) {
                            hopReq.history.back().content += sliceTxt
                                + QStringLiteral("\n[Hinweis: Die angeforderten Original-Nachrichten #%1–#%2 liegen nun vor. Antworte jetzt direkt auf Deutsch ohne weiteres <recall_archive>-Tag.]").arg(fromI).arg(toI);
                        }
                        m_statusText = QStringLiteral("📖 Originalverlauf #%1–#%2 geladen · Antworte…").arg(fromI).arg(toI);
                        emit statusChanged();
                        m_streamingConvId = m_liveAssistantRow.convId;
                        emit generatingChanged();
                        QMetaObject::invokeMethod(this, [this, hopReq]() {
                            if (m_activeProvider) m_activeProvider->startStream(hopReq);
                        }, Qt::QueuedConnection);
                        return;
                    }
                }
            }
        }
        {
            VaultMessageRow dbRow = m_liveAssistantRow;
            if (!desc.fullId.isEmpty() && !m_turnUsedFallback) dbRow.modelLabel = desc.fullId;
            m_vault->insertOrUpdateMessage(dbRow);
        }
        m_streamingConvId.clear();
        if (m_turnTickTimer) m_turnTickTimer->stop();
        emit generatingChanged();
        m_statusText = QStringLiteral("✅ Gesichert in SQLite3 WAL (")
            + QString::number(static_cast<double>(m_liveAssistantRow.durationMs) / 1000.0, 'f', 1) + QStringLiteral(" s)");
        if (m_liveAssistantRow.content.contains(QLatin1String("<design_action>"))) {
            static const QRegularExpression reDes(QStringLiteral("<design_action>\\s*(\\{.*?\\})\\s*</design_action>"),
                                                  QRegularExpression::DotMatchesEverythingOption);
            const QRegularExpressionMatch mDes = reDes.match(m_liveAssistantRow.content);
            if (mDes.hasMatch()) {
                emit designActionRequested(mDes.captured(1));
            }
        }
        if (m_personalOs && m_liveAssistantRow.content.contains(QLatin1String("<personal_os_action>"))) {
            static const QRegularExpression reAct(QStringLiteral("<personal_os_action>\\s*(\\{.*?\\})\\s*</personal_os_action>"),
                                                  QRegularExpression::DotMatchesEverythingOption);
            const QRegularExpressionMatch mAct = reAct.match(m_liveAssistantRow.content);
            if (mAct.hasMatch()) {
                m_personalOs->applyAiJsonAction(mAct.captured(1));
            }
        }
        if (m_turnUsedFallback && err.isEmpty()) {
            m_fallbackRecommendId = desc.fullId;
            m_fallbackRecommendLabel = desc.cleanTitle.isEmpty() ? desc.displayName : desc.cleanTitle;
            m_fallbackReason = QStringLiteral("🎻 Dirigent hat übernommen, weil „") + m_failedModelLabel
                + QStringLiteral("“ nicht erreichbar war (") + m_failedReasonShort + QStringLiteral(").");
            m_liveAssistantRow.content += QStringLiteral("\n\n---\n> **🎻 Dirigenten-Übergabe:** *„")
                + m_failedModelLabel + QStringLiteral("“ fiel aus (") + m_failedReasonShort
                + QStringLiteral("). Der Dirigent hat die Aufgabe mit **") + m_fallbackRecommendLabel
                + QStringLiteral("** erledigt. Unten kannst du diese Empfehlung mit 1 Klick übernehmen.*");
            if (m_activeConvId == m_liveAssistantRow.convId) {
                m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning, m_liveAssistantRow.durationMs);
            }
            {
                VaultMessageRow fbRow = m_liveAssistantRow;
                if (!desc.fullId.isEmpty()) fbRow.modelLabel = desc.fullId;
                m_vault->insertOrUpdateMessage(fbRow);
            }
            emit fallbackNoticeChanged();
        }
        // 1) <thinking_ampel> für glasartigen Token-Wächter auswerten
        {
            static const QRegularExpression reAmp(QStringLiteral("<thinking_ampel>\\s*(\\{.*?\\})\\s*</thinking_ampel>"),
                                                  QRegularExpression::DotMatchesEverythingOption);
            const auto mAmp = reAmp.match(m_liveAssistantRow.content);
            if (mAmp.hasMatch()) {
                const QJsonObject ao = QJsonDocument::fromJson(mAmp.captured(1).toUtf8()).object();
                const QString lvl = ao.value(QStringLiteral("level")).toString();
                const QString saveTip = ao.value(QStringLiteral("save")).toString();
                const QString nextWhy = ao.value(QStringLiteral("next")).toString();
                if ((lvl == QLatin1String("green") || lvl == QLatin1String("yellow"))
                    && (m_thinkingDepth == QLatin1String("high") || m_thinkingDepth == QLatin1String("max"))) {
                    m_tokenGuardSuggestedDepth = (lvl == QLatin1String("green")) ? QStringLiteral("minimal") : QStringLiteral("medium");
                    m_tokenGuardHint = !saveTip.isEmpty() ? saveTip : nextWhy;
                    emit composerStateChanged();
                }
            }
        }
        // 2) <board_action> & <memory_db_action> live ausführen
        {
            static const QRegularExpression reBrd(QStringLiteral("<board_action>\\s*(\\{.*?\\})\\s*</board_action>"),
                                                  QRegularExpression::DotMatchesEverythingOption);
            auto bit = reBrd.globalMatch(m_liveAssistantRow.content);
            while (bit.hasNext()) {
                const QJsonObject bo = QJsonDocument::fromJson(bit.next().captured(1).toUtf8()).object();
                emit boardActionReceived(bo.value(QStringLiteral("type")).toString(),
                                         bo.value(QStringLiteral("categoryName")).toString(),
                                         bo.value(QStringLiteral("text")).toString(bo.value(QStringLiteral("title")).toString()),
                                         bo.value(QStringLiteral("description")).toString(bo.value(QStringLiteral("content")).toString()));
            }
            static const QRegularExpression reMem(QStringLiteral("<memory_db_action>\\s*(\\{.*?\\})\\s*</memory_db_action>"),
                                                  QRegularExpression::DotMatchesEverythingOption);
            auto mit = reMem.globalMatch(m_liveAssistantRow.content);
            while (mit.hasNext() && m_vault) {
                const QJsonObject mo = QJsonDocument::fromJson(mit.next().captured(1).toUtf8()).object();
                if (mo.value(QStringLiteral("type")).toString() == QLatin1String("upsert_card")) {
                    m_vault->addKnowledgeCard(
                        mo.value(QStringLiteral("titel")).toString(),
                        mo.value(QStringLiteral("kategorie")).toString(QStringLiteral("architektur")),
                        mo.value(QStringLiteral("kurzEssenz")).toString(),
                        mo.value(QStringLiteral("inhalt")).toString());
                }
            }
        }
        if (m_autoReadAloud && err.isEmpty()) {
            QString cleanSpeak = m_liveAssistantRow.content;
            cleanSpeak.remove(QRegularExpression(QStringLiteral("<[^>]+>[\\s\\S]*?</[^>]+>")));
            emit assistantReplyCompleted(cleanSpeak.left(1800));
        }
        if (m_memory && err.isEmpty()) {
            m_memory->markPromptCacheWarm(desc.fullId, m_liveAssistantRow.inputTokens, m_liveAssistantRow.cachedInputTokens);
            m_memory->maybeAutoCompressAfterTurn();
        }
        emit statusChanged();
        reloadConversationList();
    });

    StreamTurnRequest turnReq;
    turnReq.model = desc;
    turnReq.systemPrompt = (m_memory ? m_memory->assembleLayeredSystemPrompt() : m_vault->buildCompactSystemPromptIndex(35))
        + (m_personalOs ? m_personalOs->buildSystemPromptDirective() : QString());
    turnReq.thinkingDepth = (m_thinkingDepth == QLatin1String("auto")) ? m_resolvedAutoDepth : m_thinkingDepth;
    turnReq.terminalUnlocked = m_terminalUnlockedLive;
    turnReq.toolRounds = m_activeToolRounds;
    turnReq.forceNoTools = forceSynthesis;
    if (forceSynthesis) {
        turnReq.synthesisDirective = toolPolicy.synthesisPrompt;
    }
    if (turnReq.terminalUnlocked) turnReq.systemPrompt += QStringLiteral("\n[🔓 KI-TERMINAL-AUTOPILOT AKTIV]: Nutze das Tool run_terminal direkt fuer Shell-Befehle, Datei-Pruefungen und Builds!\n");
    if (m_webSearchMode == QLatin1String("off")) {
        turnReq.systemPrompt += QStringLiteral("\n[Web-Recherche: AUS – Antwort basiert rein auf Trainingswissen & lokalen Werkzeugen.]\n");
    } else {
        m_statusText = QStringLiteral("🌐 Live-Web-Recherche läuft (%1)…").arg(m_webSearchMode);
        emit statusChanged();
        int webHits = 0;
        const QString webBlock = MxLocalWebResearcher::performBlockingResearch(m_lastUserPromptRaw, m_webSearchMode, &webHits);
        if (!webBlock.isEmpty()) turnReq.systemPrompt += webBlock;
    }
    if (!m_pinnedFiles.isEmpty()) {
        QString pinBlock;
        for (const QString& pf : m_pinnedFiles) {
            QFile f(pf);
            if (f.exists() && f.open(QIODevice::ReadOnly)) {
                pinBlock += QStringLiteral("\n=== 📌 ANGEPINNTE WERKBANK-DATEI: ") + pf + QStringLiteral(" ===\n")
                         + QString::fromUtf8(f.read(24000)) + QStringLiteral("\n");
            }
        }
        if (!pinBlock.isEmpty()) turnReq.systemPrompt += pinBlock;
    }
    turnReq.apiKey = m_catalog.apiKeyForProvider(desc.provider);
    turnReq.visionItems = visItems;
    if (!visItems.empty()) {
        turnReq.visionMimeType = visItems.front().mimeType;
        turnReq.visionBase64 = visItems.front().base64Data;
    }

    const auto& all = m_msgModel.messages();
    if (!all.empty()) {
        std::vector<VaultMessageRow> rawHist(all.begin(), all.end() - 1);
        if (m_memory) {
            turnReq.history = m_memory->sliceShortTermHistory(rawHist);
            const QString recallCtx = m_memory->buildArchiveRecallContext(rawHist, m_lastUserPromptRaw);
            if (!recallCtx.isEmpty() && !turnReq.history.empty()) {
                turnReq.history.back().content += recallCtx;
            }
        } else {
            turnReq.history = std::move(rawHist);
        }
        if (!turnReq.history.empty()) {
            // Unsichtbarer Dokument-Kontext fuer Textdateien/Office sowie PDF-Fallback fuer Nicht-PDF-Provider (z.B. Ollama)
            QString extraDoc = m_lastTurnHiddenDocText;
            const bool providerSupportsNativePdf = (desc.provider == QLatin1String("gemini")
                                                 || desc.provider == QLatin1String("openrouter")
                                                 || desc.provider == QLatin1String("anthropic"));
            if (!providerSupportsNativePdf) {
                for (const auto& vi : visItems) {
                    if (!vi.extractedText.isEmpty()) extraDoc += vi.extractedText;
                }
            }
            if (!extraDoc.isEmpty()) {
                turnReq.history.back().content += extraDoc;
            }
            // Auch fuer spaetere Zuege im Live-Fenster kurze Metadaten der angehaengten Dokument-Kacheln sichtbar machen
            for (size_t hi = 0; hi < turnReq.history.size(); ++hi) {
                auto& hr = turnReq.history[hi];
                if (!hr.docAttachments.isEmpty() && hi + 1 < turnReq.history.size()) {
                    QStringList docTags;
                    for (const QVariant& dv : hr.docAttachments) {
                        const QVariantMap dm = dv.toMap();
                        docTags << (dm.value(QStringLiteral("fileName")).toString()
                                  + QStringLiteral(" (") + dm.value(QStringLiteral("kind")).toString().toUpper() + QLatin1Char(')'));
                    }
                    hr.content = QStringLiteral("[📎 Angehängte Datei(en): ") + docTags.join(QStringLiteral(", ")) + QStringLiteral("]\n") + hr.content;
                }
            }
        }
    }

    m_statusText = QStringLiteral("⚡ Streame live: ") + desc.displayName;
    emit statusChanged();
    m_activeProvider->startStream(turnReq);
    emit generatingChanged();
}

void MxNativeAiEngine::abortGeneration() {
    m_userAborted = true;
    if (m_turnTickTimer) m_turnTickTimer->stop();
    if (m_toolAgent) m_toolAgent->abortActive();
    if (m_activeProvider) m_activeProvider->abort();
    if (!m_streamingConvId.isEmpty() && !m_liveAssistantRow.id.isEmpty() && m_vault) {
        m_liveAssistantRow.durationMs = m_turnTimer.isValid() ? m_turnTimer.elapsed() : 0;
        m_vault->insertOrUpdateMessage(m_liveAssistantRow);
    }
    m_streamingConvId.clear();
    m_statusText = QStringLiteral("⏹ Generierung gestoppt");
    emit statusChanged();
    emit generatingChanged();
}



} // namespace mx
