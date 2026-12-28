#include <QJsonDocument>
#include <QJsonObject>
#include "MxLocalWebResearcher.hpp"
#include <QClipboard>
#include <QGuiApplication>
#include <QTimer>
#include "../os/MxPersonalOsAdapter.hpp"
#include <QRegularExpression>
#include "memory/MxMemoryEngine.hpp"
#include "ai/MxNativeAiEngine.hpp"

#include <QBuffer>
#include <QClipboard>
#include <QCryptographicHash>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QPixmap>
#include <QRegularExpression>
#include <QScreen>
#include <QUuid>

namespace mx {

namespace {
} // namespace

MxNativeAiEngine::MxNativeAiEngine(MxSqliteVault* vault, MxPtyTerminal* pty, QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_pty(pty)
    , m_catalog(vault, this) {
    m_toolAgent = new MxNativeToolAgent(this);
    m_turnTickTimer = new QTimer(this);
    m_turnTickTimer->setInterval(500);
    connect(m_turnTickTimer, &QTimer::timeout, this, [this]() {
        if (m_streamingConvId.isEmpty() || !m_turnTimer.isValid()) {
            m_turnTickTimer->stop();
            return;
        }
        if (m_activeConvId == m_liveAssistantRow.convId) {
            m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning,
                                          m_turnTimer.elapsed(), m_liveAssistantRow.inputTokens, m_liveAssistantRow.outputTokens);
        }
    });
    m_activeModelId = m_vault->getSetting(QStringLiteral("ai.activeModel"), m_catalog.firstAvailableModelId());
    if (m_activeModelId.endsWith(QStringLiteral(":batch"))) {
        m_activeModelId = m_catalog.firstAvailableModelId();
        m_vault->setSetting(QStringLiteral("ai.activeModel"), m_activeModelId);
    }
    m_thinkingDepth = m_vault->getSetting(QStringLiteral("ai.thinkingDepth"), m_catalog.defaultThinkingDepth());
    if (!m_catalog.isValidThinkingDepth(m_thinkingDepth)) {
        m_thinkingDepth = m_catalog.defaultThinkingDepth();
    }
    m_catalog.setActiveModelForSort(m_activeModelId);

    connect(&m_catalog, &MxNativeModelCatalog::mainChatModelSelected, this, &MxNativeAiEngine::setActiveModelId);
    connect(&m_catalog, &MxNativeModelCatalog::mainChatThinkingChanged, this, &MxNativeAiEngine::setThinkingDepth);
    connect(&m_catalog, &MxNativeModelCatalog::slotsChanged, this, &MxNativeAiEngine::activeModelChanged);
    connect(m_vault, &MxSqliteVault::externalVaultChanged, this, [this](const QString& changedChatId) {
        if (generating()) return;
        reloadConversationList();
        if (!m_activeConvId.isEmpty() && (changedChatId.isEmpty() || changedChatId == m_activeConvId)) {
            m_msgModel.setMessages(m_vault->loadMessages(m_activeConvId));
        }
    });
    connect(&m_catalog, &MxNativeModelCatalog::catalogChanged, this, [this]() {
        if (m_activeModelId.isEmpty() || m_activeModelId.endsWith(QStringLiteral(":batch"))) {
            setActiveModelId(m_catalog.firstAvailableModelId());
        } else {
            emit activeModelChanged();
        }
    });

    m_sidebarDockSide = m_vault->getSetting(QStringLiteral("ui.sidebarDockSide"), QStringLiteral("left"));
    m_sidebarViewMode = m_vault->getSetting(QStringLiteral("ui.sidebarViewMode"), QStringLiteral("history"));
    m_composerMode = m_vault->getSetting(QStringLiteral("ui.composerMode"), QStringLiteral("zentrale"));
    m_webSearchMode = m_vault->getSetting(QStringLiteral("ai.webSearchMode"), QStringLiteral("off"));
        if (m_webSearchMode == QLatin1String("auto")) m_webSearchMode = QStringLiteral("fast");
        m_autoReadAloud = m_vault->getSetting(QStringLiteral("ai.autoReadAloud"), QStringLiteral("false")) == QStringLiteral("true");
    reloadWelcomeConfig();
    reloadConversationList();
    const QString savedConv = m_vault->getSetting(QStringLiteral("ai.lastConvId"));
    if (!savedConv.isEmpty()) selectConversation(savedConv);
    if (m_activeConvId.isEmpty() && !m_convModel.firstConversationId().isEmpty()) {
        selectConversation(m_convModel.firstConversationId());
    } else if (m_activeConvId.isEmpty()) {
        startWelcomeDraft();
    }
}

void MxNativeAiEngine::setActiveModelId(const QString& modelId) {
    if (modelId.isEmpty()) return;
    if (m_activeModelId != modelId) {
        m_activeModelId = modelId;
        m_vault->setSetting(QStringLiteral("ai.activeModel"), modelId);
        m_catalog.setActiveModelForSort(modelId);
    }
    if (m_vault && !m_activeConvId.isEmpty() && !m_welcomeDraftActive) {
        m_vault->setChatModelId(m_activeConvId, modelId);
    }
    emit activeModelChanged();
}

QString MxNativeAiEngine::activeModelLabel() const { return m_catalog.findModel(m_activeModelId).displayName; }
QString MxNativeAiEngine::activeModelBadge() const { return m_catalog.findModel(m_activeModelId).badge; }

void MxNativeAiEngine::setThinkingDepth(const QString& depth) {
    if (m_thinkingDepth == depth) return;
    m_thinkingDepth = depth;
    m_vault->setSetting(QStringLiteral("ai.thinkingDepth"), depth);
    emit thinkingDepthChanged();
}

void MxNativeAiEngine::reloadConversationList() {
    auto rows = m_vault->loadConversations(m_convFilter, false);
    for (const auto& r : rows) {
        if (r.id == m_activeConvId) m_activeConvTitle = r.title;
        if (r.id == m_prevConvId) m_prevConvTitle = r.title;
    }
    m_convModel.setRows(std::move(rows));
    m_folderTree = m_vault->buildFolderTree(m_convFilter);
    m_unfiledChats = m_vault->buildUnfiledList(m_convFilter);
    m_archivedChats = m_vault->buildArchivedList(m_convFilter);
    m_folderNames = m_vault->allFolderNames();
    emit sidebarTreeChanged();
}

void MxNativeAiEngine::reloadConversationsFromVault() {
    reloadConversationList();
    if (!m_activeConvId.isEmpty() && !generating()) m_msgModel.setMessages(m_vault->loadMessages(m_activeConvId));
}

void MxNativeAiEngine::selectConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    if (!m_activeConvId.isEmpty() && m_activeConvId != convId) {
        m_prevConvId = m_activeConvId;
        m_prevConvTitle = m_activeConvTitle;
    }
    m_welcomeDraftActive = false;
    m_draftFolderName.clear();
    if (m_readyFinishedConvId == convId) m_readyFinishedConvId.clear();

    const auto msgs = m_vault->loadMessages(convId);
    if ( msgs.empty() && m_activeConvId != convId ) {
        // Bestehenden leeren Chat normal öffnen
    }
    m_activeConvId = convId;
    m_vault->setSetting(QStringLiteral("ai.lastConvId"), convId);
    m_msgModel.setMessages(msgs);
    reloadConversationList();
}

void MxNativeAiEngine::createNewConversation() {
    const QString cid = m_vault->createConversation(QStringLiteral("Neuer Chat"), m_activeModelId, m_draftFolderName);
    if (!cid.isEmpty()) {
        m_welcomeDraftActive = false;
        reloadConversationList();
        selectConversation(cid);
    }
}

void MxNativeAiEngine::deleteConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    if (m_prevConvId == convId) {
        m_prevConvId.clear();
        m_prevConvTitle.clear();
    }
    m_vault->deleteConversation(convId);
    reloadConversationList();
    if (m_activeConvId == convId) {
        m_activeConvId.clear();
        if (!m_convModel.firstConversationId().isEmpty()) {
            selectConversation(m_convModel.firstConversationId());
        } else {
            startWelcomeDraft();
        }
    }
}

void MxNativeAiEngine::togglePinConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    m_vault->togglePinConversation(convId);
    reloadConversationList();
}

void MxNativeAiEngine::filterConversations(const QString& query) {
    m_convFilter = query.trimmed();
    reloadConversationList();
}

void MxNativeAiEngine::splitChatUpTo(const QString& msgId) {
    if (m_activeConvId.isEmpty() || msgId.isEmpty()) return;
    const QString newId = m_vault->splitConversationUpTo(m_activeConvId, msgId);
    if (!newId.isEmpty()) {
        reloadConversationList();
        selectConversation(newId);
        m_statusText = QStringLiteral("✂️ Sauber abgespalten – neues Gespräch ohne Alt-Ballast geöffnet!");
        emit statusChanged();
    }
}

void MxNativeAiEngine::sendPrompt(const QString& userText) {
    QString trimmed = userText.trimmed();
    if (trimmed.isEmpty() && !m_attachments.empty()) {
        trimmed = attachedIsImage()
            ? QStringLiteral("Bitte analysiere die angehängten Bilder.")
            : QStringLiteral("Bitte analysiere die angehängte Datei.");
    }
    if (trimmed.isEmpty() || generating()) return;
    if (m_welcomeDraftActive || m_activeConvId.isEmpty()) {
        QString firstTitle = trimmed.left(48);
        firstTitle.replace(QLatin1Char('\n'), QLatin1Char(' '));
        const QString cid = m_vault->createConversation(firstTitle, m_activeModelId, m_draftFolderName);
        m_welcomeDraftActive = false;
        m_draftFolderName.clear();
        m_activeConvId = cid;
        m_activeConvTitle = firstTitle;
        m_vault->setSetting(QStringLiteral("ai.lastConvId"), cid);
        m_msgModel.setMessages({});
    }

    QString payloadText = trimmed;
    QStringList savedMediaRefs;
    std::vector<VisionPayloadItem> visItems;
    const QString mediaDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media");
    QDir().mkpath(mediaDir);

    for (const auto& att : m_attachments) {
        if (att.isImage) {
            QString mediaId;
            if (!att.rawBytes.isEmpty()) {
                const QString hex = QString::fromLatin1(
                    QCryptographicHash::hash(att.rawBytes, QCryptographicHash::Sha256).toHex().left(24));
                mediaId = QStringLiteral("m_") + hex;
                const QString binPath = mediaDir + QLatin1Char('/') + mediaId + QStringLiteral(".bin");
                if (!QFileInfo::exists(binPath)) {
                    QFile bf(binPath);
                    if (bf.open(QIODevice::WriteOnly)) bf.write(att.rawBytes);
                }
                savedMediaRefs.push_back(mediaId);
            } else if (!att.filePath.isEmpty()) {
                savedMediaRefs.push_back(att.filePath);
            }
            if (!att.kiLocked && !att.base64Payload.isEmpty()) {
                visItems.push_back(VisionPayloadItem{att.mimeType, att.base64Payload});
            } else if (att.kiLocked) {
                payloadText = QStringLiteral("[🔒 Lokales Bild gesperrt: ") + att.fileName + QStringLiteral("]\n") + payloadText;
            }
        } else if (!att.textContent.isEmpty()) {
            payloadText += att.textContent;
        }
    }
    clearAttachment();

    if (m_msgModel.rowCount() <= 1
        && (m_activeConvTitle.startsWith(QStringLiteral("Neues"))
            || m_activeConvTitle.startsWith(QStringLiteral("Neuer Chat"))
            || m_activeConvTitle.startsWith(QStringLiteral("🏔️")))) {
        QString autoTitle = trimmed.isEmpty() ? QStringLiteral("🖼️ Bild-Anfrage") : trimmed.left(46);
        autoTitle.replace(QLatin1Char('\n'), QLatin1Char(' '));
        m_vault->renameConversation(m_activeConvId, autoTitle);
        m_activeConvTitle = autoTitle;
    }

    const bool noAiMode = m_catalog.isSlotNoAi(QStringLiteral("chat.fenster"));
    QString turnModelId = m_catalog.effectiveSlotModelId(QStringLiteral("chat.fenster"), QStringLiteral("chat"));
    if (turnModelId.isEmpty() || turnModelId == QLatin1String("__none__")) turnModelId = m_activeModelId;
    const NativeModelDescriptor desc = m_catalog.findModel(turnModelId);
    const QString prevChatModelId = m_vault->chatModelId(m_activeConvId);
    if (!noAiMode && !turnModelId.isEmpty()) m_vault->setChatModelId(m_activeConvId, turnModelId);
    const bool hadPriorRealMsgs = m_msgModel.realMessageCount() > 0;

    if (!noAiMode && m_orchester && desc.provider != QStringLiteral("ollama")) {
        payloadText = m_orchester->scrubPromptForCloud(payloadText);
    }

    VaultMessageRow userRow;
    userRow.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    userRow.convId = m_activeConvId;
    userRow.blockId = QStringLiteral("blk-") + userRow.id;
    userRow.role = QStringLiteral("user");
    userRow.modelLabel = m_vault ? m_vault->getSetting(QStringLiteral("user.activeLabel"), QStringLiteral("Walter")) : QStringLiteral("Walter");
    userRow.content = payloadText;
    userRow.imagePaths = savedMediaRefs;
    if (!savedMediaRefs.isEmpty()) userRow.imagePath = savedMediaRefs.first();
    if (!noAiMode) m_streamingConvId = m_activeConvId;
    m_activeToolRounds.clear();
    m_archiveRecallHopsUsed = 0;
    userRow.createdAt = QDateTime::currentMSecsSinceEpoch();
    m_vault->insertOrUpdateMessage(userRow);

    if (!noAiMode && hadPriorRealMsgs && !turnModelId.isEmpty() && prevChatModelId != turnModelId) {
        const QString swLabel = QStringLiteral("Wechsel auf ") + (desc.cleanTitle.isEmpty() ? desc.displayName : desc.cleanTitle);
        const QString repId = m_vault->recordModelSwitchBeforeBlock(m_activeConvId, userRow.blockId, userRow.id, swLabel, turnModelId);
        if (!repId.isEmpty()) {
            VaultMessageRow swRow;
            swRow.id = repId;
            swRow.convId = m_activeConvId;
            swRow.blockId = userRow.blockId;
            swRow.role = QStringLiteral("notice");
            swRow.modelLabel = QStringLiteral("model_switch");
            swRow.content = swLabel;
            swRow.createdAt = userRow.createdAt;
            m_msgModel.appendMessage(swRow);
        }
    }
    m_msgModel.appendMessage(userRow);

    if (noAiMode) {
        m_statusText = QStringLiteral("0 Tokens · Lokal notiert");
        emit statusChanged();
        reloadConversationList();
        return;
    }

    m_liveAssistantRow = VaultMessageRow{};
    m_liveAssistantRow.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    m_liveAssistantRow.convId = m_activeConvId;
    m_liveAssistantRow.blockId = userRow.blockId;
    m_liveAssistantRow.role = QStringLiteral("assistant");
    m_liveAssistantRow.modelLabel = !desc.cleanTitle.isEmpty() ? desc.cleanTitle
                                  : (!desc.displayName.isEmpty() ? desc.displayName : desc.fullId);
    m_liveAssistantRow.createdAt = QDateTime::currentMSecsSinceEpoch() + 1;
    m_msgModel.appendMessage(m_liveAssistantRow);

    m_streamingConvId = m_activeConvId;
    m_readyFinishedConvId.clear();
    if (!userText.trimmed().isEmpty() && (m_promptHistory.isEmpty() || m_promptHistory.last() != userText.trimmed())) {
        m_promptHistory.push_back(userText.trimmed());
        if (m_promptHistory.size() > 30) m_promptHistory.removeFirst();
    }
    m_historyCursor = -1;
    if (m_thinkingDepth == QLatin1String("auto")) {
        m_resolvedAutoDepth = computeSmartThinkingDepth(userText);
        emit thinkingDepthChanged();
    }
    m_turnTimer.start();
    if (m_turnTickTimer) m_turnTickTimer->start();
    reloadConversationList();
    m_turnUsedFallback = false;
    m_failedModelLabel.clear();
    m_failedReasonShort.clear();
    m_lastUserPromptRaw = userText;
    m_lastTurnVisItems = visItems;
    startProviderForTurn(desc, visItems);
}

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
                QTimer::singleShot(10, this, [this, desc, visItems]() { startProviderForTurn(desc, visItems, true); });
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
                startProviderForTurn(desc, visItems, reachedLimit);
            });
        });
    });
    connect(m_activeProvider.get(), &IMxStreamProvider::usageReceived, this,
            [this](int inTok, int outTok) {
                if (inTok > 0) m_liveAssistantRow.inputTokens = inTok;
                if (outTok > 0) m_liveAssistantRow.outputTokens = outTok;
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
                    const QString sliceTxt = m_memory->queryArchiveSlice(rawH, fromI, toI, qStr, 8);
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
    }
    if (m_memory) m_memory->markPromptCacheWarm();

    m_statusText = QStringLiteral("⚡ Streame live: ") + desc.displayName;
    emit statusChanged();
    m_activeProvider->startStream(turnReq);
    emit generatingChanged();
}

void MxNativeAiEngine::abortGeneration() {
    if (m_toolAgent) m_toolAgent->abortActive();
    if (m_activeProvider) m_activeProvider->abort();
    m_streamingConvId.clear();
    emit generatingChanged();
}



} // namespace mx
