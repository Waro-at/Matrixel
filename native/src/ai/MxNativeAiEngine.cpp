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

void MxNativeAiEngine::setMemoryEngine(MxMemoryEngine* mem) {
    m_memory = mem;
    if (m_memory) {
        connect(m_memory, &MxMemoryEngine::compressionCompleted, this, [this]() {
            if (generating()) return;
            if (m_vault && !m_activeConvId.isEmpty()) {
                m_msgModel.setMessages(m_vault->loadMessages(m_activeConvId));
            }
        });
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
    m_catalog.setSlotThinkingDepth(QStringLiteral("chat.fenster"), depth);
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
    emit activeConversationChanged();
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

bool MxNativeAiEngine::sendPrompt(const QString& userText) {
    QString trimmed = userText.trimmed();
    if (trimmed.isEmpty() && !m_attachments.empty()) {
        const QString firstKind = m_attachments.front().kind;
        trimmed = (firstKind == QLatin1String("audio"))
            ? QStringLiteral("Bitte höre dir diese Audio-/Stimmprobe genau an und werte Klang, Verständlichkeit, Sprache und Inhalt aus.")
            : (attachedIsImage()
                ? QStringLiteral("Bitte analysiere die angehängten Bilder.")
                : QStringLiteral("Bitte analysiere den angehängten Datei-Inhalt."));
    }
    if (trimmed.isEmpty() || generating()) return false;
    m_userAborted = false;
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
        emit activeConversationChanged();
    }

    QString payloadText = trimmed;
    QString hiddenDocContext;
    QStringList savedMediaRefs;
    QVariantList savedDocChips;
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
                visItems.push_back(VisionPayloadItem{att.mimeType, att.base64Payload, att.fileName, QString(), QString()});
            } else if (att.kiLocked) {
                payloadText = QStringLiteral("[🔒 Lokales Bild gesperrt: ") + att.fileName + QStringLiteral("]\n") + payloadText;
            }
        } else {
            QString docId;
            if (!att.rawBytes.isEmpty()) {
                const QString hex = QString::fromLatin1(
                    QCryptographicHash::hash(att.rawBytes, QCryptographicHash::Sha256).toHex().left(24));
                docId = QStringLiteral("d_") + hex;
                const QString ext = QFileInfo(att.fileName).suffix().toLower();
                const QString binPath = mediaDir + QLatin1Char('/') + docId
                    + (ext.isEmpty() ? QStringLiteral(".bin") : (QLatin1Char('.') + ext));
                if (!QFileInfo::exists(binPath)) {
                    QFile bf(binPath);
                    if (bf.open(QIODevice::WriteOnly)) bf.write(att.rawBytes);
                }
            }
            savedDocChips.push_back(QVariantMap{
                {QStringLiteral("id"), docId.isEmpty() ? att.id : docId},
                {QStringLiteral("kind"), att.kind.isEmpty() ? QStringLiteral("doc") : att.kind},
                {QStringLiteral("fileName"), att.fileName},
                {QStringLiteral("filePath"), att.filePath},
                {QStringLiteral("mimeType"), att.mimeType},
                {QStringLiteral("sizeKb"), att.sizeKb},
                {QStringLiteral("badgeLabel"), att.badgeLabel}
            });
            if (att.kiLocked) {
                payloadText = QStringLiteral("[🔒 Lokaler Anhang gesperrt: ") + att.fileName + QStringLiteral("]\n") + payloadText;
                continue;
            }
            if (!att.base64Payload.isEmpty() && (att.kind == QLatin1String("audio") || att.kind == QLatin1String("pdf"))) {
                // Natives PDF/Audio geht als echtes Attachment an Cloud-Provider (kein doppelter 30k-Text-Ballast!);
                // extractedText bleibt als Fallback fuer reine Text-Modelle (z. B. lokales Ollama) erhalten.
                visItems.push_back(VisionPayloadItem{att.mimeType, att.base64Payload, att.fileName, att.audioFormat, att.textContent});
            } else if (!att.textContent.isEmpty()) {
                hiddenDocContext += att.textContent;
            }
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
        if (!hiddenDocContext.isEmpty()) {
            hiddenDocContext = m_orchester->scrubPromptForCloud(hiddenDocContext);
        }
    }

    const QVariantMap chatIden = m_vault ? m_vault->chatUserIdentity(m_activeConvId) : QVariantMap{};
    const QString defName = m_vault ? m_vault->getSetting(QStringLiteral("user.activeLabel"), QStringLiteral("Walter")) : QStringLiteral("Walter");
    const QString defAvatar = m_vault ? m_vault->getSetting(QStringLiteral("user.activeAvatar"), QStringLiteral("/avatars/eule.png")) : QStringLiteral("/avatars/eule.png");
    const QString turnUserName = chatIden.value(QStringLiteral("userName")).toString().trimmed();
    const QString turnUserAvatar = chatIden.value(QStringLiteral("userAvatar")).toString().trimmed();

    VaultMessageRow userRow;
    userRow.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    userRow.convId = m_activeConvId;
    userRow.blockId = QStringLiteral("blk-") + userRow.id;
    userRow.role = QStringLiteral("user");
    userRow.modelLabel = turnUserName.isEmpty() ? defName : turnUserName;
    userRow.senderAvatar = turnUserAvatar.isEmpty() ? defAvatar : turnUserAvatar;
    userRow.content = payloadText;
    userRow.imagePaths = savedMediaRefs;
    userRow.docAttachments = savedDocChips;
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
        return true;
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
    m_lastTurnHiddenDocText = hiddenDocContext;
    m_liveAssistantRow.cachedInputTokens = 0;
    emit generatingChanged();
    // Auf naechsten Event-Loop-Tick entkoppeln, damit die gesendete Nachricht + Kachel sofort fluessig gerendert wird!
    QTimer::singleShot(0, this, [this, desc]() {
        if (m_userAborted || m_streamingConvId.isEmpty()) return;
        startProviderForTurn(desc, m_lastTurnVisItems);
    });
    return true;
}

QString MxNativeAiEngine::activeChatUserName() const {
    if (!m_vault || m_activeConvId.isEmpty()) return {};
    return m_vault->chatUserIdentity(m_activeConvId).value(QStringLiteral("userName")).toString();
}

QString MxNativeAiEngine::activeChatUserAvatar() const {
    if (!m_vault || m_activeConvId.isEmpty()) return {};
    return m_vault->chatUserIdentity(m_activeConvId).value(QStringLiteral("userAvatar")).toString();
}

void MxNativeAiEngine::setActiveChatUserIdentity(const QString& userName, const QString& userAvatar) {
    setChatUserIdentityFor(m_activeConvId, userName, userAvatar);
}

QVariantMap MxNativeAiEngine::chatUserIdentityMap(const QString& convId) const {
    const QString cid = convId.trimmed().isEmpty() ? m_activeConvId : convId.trimmed();
    if (!m_vault || cid.isEmpty()) return {};
    return m_vault->chatUserIdentity(cid);
}

void MxNativeAiEngine::setChatUserIdentityFor(const QString& convId, const QString& userName, const QString& userAvatar) {
    const QString cid = convId.trimmed().isEmpty() ? m_activeConvId : convId.trimmed();
    if (!m_vault || cid.isEmpty()) return;
    m_vault->setChatUserIdentity(cid, userName, userAvatar);
    if (cid == m_activeConvId) {
        if (!generating()) m_msgModel.setMessages(m_vault->loadMessages(m_activeConvId));
        emit activeConversationChanged();
    }
}

QString MxNativeAiEngine::latestAssistantText() const {
    const auto& rows = m_msgModel.messages();
    for (auto it = rows.rbegin(); it != rows.rend(); ++it) {
        if (it->role == QLatin1String("assistant") && !it->content.trimmed().isEmpty()) {
            QString clean = it->content;
            clean.remove(QRegularExpression(QStringLiteral("<[^>]+>[\\s\\S]*?</[^>]+>")));
            return clean.trimmed();
        }
    }
    return {};
}

} // namespace mx
