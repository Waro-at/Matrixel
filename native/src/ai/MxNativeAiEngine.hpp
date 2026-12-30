#pragma once

#include "MxChatModels.hpp"
#include "MxNativeModelCatalog.hpp"
#include "MxStreamProviders.hpp"
#include "../terminal/MxPtyTerminal.hpp"
#include "../vault/MxSqliteVault.hpp"
#include "../orchester/MxOrchesterAndZoellner.hpp"
#include <QElapsedTimer>
#include <QTimer>
#include <QNetworkAccessManager>
#include <QObject>
#include <QVariantList>
#include <QVariantMap>
#include <memory>

namespace mx {

class MxMemoryEngine;
class MxPersonalOsAdapter;

class MxNativeAiEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(MxConversationListModel* conversations READ conversations CONSTANT)
    Q_PROPERTY(MxMessageListModel* messages READ messages CONSTANT)
    Q_PROPERTY(MxNativeModelCatalog* catalog READ catalog CONSTANT)
    Q_PROPERTY(QString activeModelId READ activeModelId WRITE setActiveModelId NOTIFY activeModelChanged)
    Q_PROPERTY(QString activeModelLabel READ activeModelLabel NOTIFY activeModelChanged)
    Q_PROPERTY(QString activeModelBadge READ activeModelBadge NOTIFY activeModelChanged)
    Q_PROPERTY(QString thinkingDepth READ thinkingDepth WRITE setThinkingDepth NOTIFY thinkingDepthChanged)
    Q_PROPERTY(QString composerMode READ composerMode WRITE setComposerMode NOTIFY composerStateChanged)
    Q_PROPERTY(QString webSearchMode READ webSearchMode WRITE setWebSearchMode NOTIFY composerStateChanged)
    Q_PROPERTY(bool autoReadAloud READ autoReadAloud WRITE setAutoReadAloud NOTIFY composerStateChanged)
    Q_PROPERTY(QString tokenGuardHint READ tokenGuardHint NOTIFY composerStateChanged)
    Q_PROPERTY(QString tokenGuardSuggestedDepth READ tokenGuardSuggestedDepth NOTIFY composerStateChanged)
    Q_PROPERTY(QString resolvedAutoDepth READ resolvedAutoDepth NOTIFY thinkingDepthChanged)
    Q_PROPERTY(QStringList pinnedFiles READ pinnedFiles NOTIFY composerStateChanged)
    Q_PROPERTY(QString activeConversationId READ activeConversationId NOTIFY activeConversationChanged)
    Q_PROPERTY(QString activeConversationTitle READ activeConversationTitle NOTIFY activeConversationChanged)
    Q_PROPERTY(QString activeChatUserName READ activeChatUserName NOTIFY activeConversationChanged)
    Q_PROPERTY(QString activeChatUserAvatar READ activeChatUserAvatar NOTIFY activeConversationChanged)
    Q_PROPERTY(bool welcomeDraftActive READ welcomeDraftActive NOTIFY activeConversationChanged)
    Q_PROPERTY(QString draftFolderName READ draftFolderName NOTIFY activeConversationChanged)
    Q_PROPERTY(QString previousConversationId READ previousConversationId NOTIFY activeConversationChanged)
    Q_PROPERTY(QString previousConversationTitle READ previousConversationTitle NOTIFY activeConversationChanged)
    Q_PROPERTY(QString streamingConversationId READ streamingConversationId NOTIFY generatingChanged)
    Q_PROPERTY(QString readyFinishedConvId READ readyFinishedConvId NOTIFY sidebarTreeChanged)
    Q_PROPERTY(QString renamingChatId READ renamingChatId WRITE setRenamingChatId NOTIFY sidebarTreeChanged)
    Q_PROPERTY(QString sidebarDockSide READ sidebarDockSide WRITE setSidebarDockSide NOTIFY sidebarDockChanged)
    Q_PROPERTY(QString sidebarViewMode READ sidebarViewMode WRITE setSidebarViewMode NOTIFY sidebarDockChanged)
    Q_PROPERTY(QString sidebarSearchQuery READ sidebarSearchQuery WRITE setSidebarSearchQuery NOTIFY sidebarDockChanged)
    Q_PROPERTY(QVariantList folderTree READ folderTree NOTIFY sidebarTreeChanged)
    Q_PROPERTY(QVariantList unfiledChats READ unfiledChats NOTIFY sidebarTreeChanged)
    Q_PROPERTY(QVariantList archivedChats READ archivedChats NOTIFY sidebarTreeChanged)
    Q_PROPERTY(QStringList folderNames READ folderNames NOTIFY sidebarTreeChanged)
    Q_PROPERTY(QVariantMap welcomeConfig READ welcomeConfig NOTIFY welcomeConfigChanged)
    Q_PROPERTY(bool generating READ generating NOTIFY generatingChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY statusChanged)
    Q_PROPERTY(bool hasAttachment READ hasAttachment NOTIFY attachmentChanged)
    Q_PROPERTY(QString attachedFileLabel READ attachedFileLabel NOTIFY attachmentChanged)
    Q_PROPERTY(bool attachedIsImage READ attachedIsImage NOTIFY attachmentChanged)
    Q_PROPERTY(QVariantList attachmentItems READ attachmentItems NOTIFY attachmentChanged)
    Q_PROPERTY(int attachmentCount READ attachmentCount NOTIFY attachmentChanged)
    Q_PROPERTY(QString attachedFilePath READ attachedFilePath NOTIFY attachmentChanged)
    Q_PROPERTY(bool attachedKiLocked READ attachedKiLocked NOTIFY attachmentChanged)
    Q_PROPERTY(bool attachedOriginalSize READ attachedOriginalSize NOTIFY attachmentChanged)
    Q_PROPERTY(bool fallbackBannerVisible READ fallbackBannerVisible NOTIFY fallbackNoticeChanged)
    Q_PROPERTY(bool hasFallbackRecommendation READ fallbackBannerVisible NOTIFY fallbackNoticeChanged)
    Q_PROPERTY(QString fallbackReasonText READ fallbackReasonText NOTIFY fallbackNoticeChanged)
    Q_PROPERTY(QString fallbackReason READ fallbackReasonText NOTIFY fallbackNoticeChanged)
    Q_PROPERTY(QString fallbackRecommendLabel READ fallbackRecommendLabel NOTIFY fallbackNoticeChanged)


public:
    void setTerminalUnlockedLive(bool on) { m_terminalUnlockedLive = on; }
    bool m_terminalUnlockedLive{false};
    explicit MxNativeAiEngine(MxSqliteVault* vault, MxPtyTerminal* pty, QObject* parent = nullptr);

    MxConversationListModel* conversations() { return &m_convModel; }
    MxMessageListModel* messages() { return &m_msgModel; }
    MxNativeModelCatalog* catalog() { return &m_catalog; }
    void setOrchester(MxOrchesterAndZoellner* orch) { m_orchester = orch; }
    void setMemoryEngine(MxMemoryEngine* mem);
    void setPersonalOsAdapter(MxPersonalOsAdapter* p) { m_personalOs = p; }

    QString activeModelId() const { return m_activeModelId; }
    void setActiveModelId(const QString& modelId);
    QString activeModelLabel() const;
    QString activeModelBadge() const;

    QString composerMode() const { return m_composerMode; }
    void setComposerMode(const QString& mode);
    QString webSearchMode() const { return m_webSearchMode; }
    void setWebSearchMode(const QString& mode);
    bool autoReadAloud() const { return m_autoReadAloud; }
    void setAutoReadAloud(bool on);
    QString tokenGuardHint() const { return m_tokenGuardHint; }
    QString tokenGuardSuggestedDepth() const { return m_tokenGuardSuggestedDepth; }
    Q_INVOKABLE void dismissTokenGuard();
    Q_INVOKABLE void applyTokenGuardSuggestion();
    Q_INVOKABLE void requestJumpToMessage(int zeroBasedIndex);
    Q_INVOKABLE QString saveChatImageToPictures(const QString& srcPath);
    QString resolvedAutoDepth() const { return m_resolvedAutoDepth; }
    QStringList pinnedFiles() const { return m_pinnedFiles; }
    Q_INVOKABLE void togglePinnedFile(const QString& absPath);
    Q_INVOKABLE void clearPinnedFiles();
    Q_INVOKABLE QString stepPromptHistory(int delta, const QString& currentDraft);
    Q_INVOKABLE bool hasSecretInText(const QString& text) const;
    Q_INVOKABLE QString scrubSecretsInText(const QString& text) const;
    Q_INVOKABLE QString detectSecretInDraft(const QString& text) const {
        return hasSecretInText(text) ? QStringLiteral("Mögliches Geheimnis (API-Key / IBAN / Karte) im Entwurf erkannt") : QString();
    }
    Q_INVOKABLE QString scrubDraftSecrets(const QString& text) const { return scrubSecretsInText(text); }
    QString computeSmartThinkingDepth(const QString& prompt) const;
    QString thinkingDepth() const { return m_thinkingDepth; }
    void setThinkingDepth(const QString& depth);

    QString activeConversationId() const { return m_activeConvId; }
    QString activeConversationTitle() const { return m_activeConvTitle; }
    QString activeChatUserName() const;
    QString activeChatUserAvatar() const;
    Q_INVOKABLE void setActiveChatUserIdentity(const QString& userName, const QString& userAvatar);
    Q_INVOKABLE QVariantMap chatUserIdentityMap(const QString& convId) const;
    Q_INVOKABLE void setChatUserIdentityFor(const QString& convId, const QString& userName, const QString& userAvatar);
    Q_INVOKABLE QString latestAssistantText() const;
    bool welcomeDraftActive() const { return m_welcomeDraftActive; }
    QString draftFolderName() const { return m_draftFolderName; }
    QString previousConversationId() const { return m_prevConvId; }
    QString previousConversationTitle() const { return m_prevConvTitle; }
    QString streamingConversationId() const { return generating() ? m_streamingConvId : QString(); }
    QString readyFinishedConvId() const { return m_readyFinishedConvId; }
    QString sidebarDockSide() const { return m_sidebarDockSide; }
    void setSidebarDockSide(const QString& side);
    QString sidebarViewMode() const { return m_sidebarViewMode; }
    void setSidebarViewMode(const QString& mode);
    QString sidebarSearchQuery() const { return m_sidebarSearchQuery; }
    void setSidebarSearchQuery(const QString& q);
    QVariantList folderTree() const { return m_folderTree; }
    QVariantList unfiledChats() const { return m_unfiledChats; }
    QVariantList archivedChats() const { return m_archivedChats; }
    QStringList folderNames() const { return m_folderNames; }
    QVariantMap welcomeConfig() const { return m_welcomeConfig; }

    bool generating() const { return !m_streamingConvId.isEmpty() || (m_activeProvider && m_activeProvider->isRunning()) || (m_toolAgent && m_toolAgent->isRunning()); }
    QString statusText() const { return m_statusText; }
    bool fallbackBannerVisible() const { return !m_fallbackRecommendId.isEmpty(); }
    QString fallbackReasonText() const { return m_fallbackReason; }
    QString fallbackRecommendLabel() const { return m_fallbackRecommendLabel; }
    Q_INVOKABLE void acceptFallbackRecommendation();
    Q_INVOKABLE void dismissFallbackRecommendation();
    NativeModelDescriptor resolveFallbackConductor(const QString& failedFullId) const;

    bool hasAttachment() const { return !m_attachments.empty() || !m_attachedFileLabel.isEmpty(); }
    QString attachedFileLabel() const;
    bool attachedIsImage() const;
    QVariantList attachmentItems() const;
    int attachmentCount() const { return static_cast<int>(m_attachments.size()); }
    QString attachedFilePath() const { return m_attachedFilePath; }
    bool attachedKiLocked() const;
    bool attachedOriginalSize() const;

    Q_INVOKABLE void selectConversation(const QString& convId);
    Q_INVOKABLE void selectConversationAndJump(const QString& convId, int messageIndex);
    Q_INVOKABLE void startWelcomeDraft(const QString& folderName = QString());
    Q_INVOKABLE void createNewConversation();
    Q_INVOKABLE void swapWithPreviousConversation();
    Q_INVOKABLE void renameConversation(const QString& convId, const QString& newTitle);
    Q_INVOKABLE void duplicateConversation(const QString& convId);
    Q_INVOKABLE void toggleArchiveConversation(const QString& convId);
    Q_INVOKABLE void assignConversationFolder(const QString& convId, const QString& folderName);
    Q_INVOKABLE void deleteConversation(const QString& convId);
    Q_INVOKABLE void togglePinConversation(const QString& convId);
    Q_INVOKABLE void filterConversations(const QString& query);
    Q_INVOKABLE void reloadConversationsFromVault();
    Q_INVOKABLE void splitChatUpTo(const QString& msgId);
    Q_INVOKABLE void splitChatFrom(const QString& msgId);
    Q_INVOKABLE void deleteChatMessage(const QString& msgId);
    Q_INVOKABLE void regenerateFromMessage(const QString& msgId);
    Q_INVOKABLE void quoteMessageIntoComposer(const QString& rawText);
    Q_INVOKABLE void splitConversationTail(const QString& convId);

    // Projekt-Ordner & Exporte (MxNativeAiSidebarActions.cpp)
    Q_INVOKABLE bool createChatFolder(const QString& folderName);
    Q_INVOKABLE bool renameChatFolder(const QString& oldName, const QString& newName);
    Q_INVOKABLE bool dissolveChatFolder(const QString& folderName);
    Q_INVOKABLE void toggleChatFolderExpanded(const QString& folderName);
    Q_INVOKABLE void setFolderPreferredModel(const QString& folderName, const QString& modelId);
    Q_INVOKABLE QString exportConversation(const QString& convId, const QString& format);
    Q_INVOKABLE QString conversationMarkdown(const QString& convId) const;
    Q_INVOKABLE void triggerStarterPrompt(const QString& promptText);
    Q_INVOKABLE void reloadWelcomeConfig();

    Q_INVOKABLE bool attachFileForContext(const QString& filePath, bool isKiLocked = false);
    Q_INVOKABLE void attachWindowContext(const QString& label, const QString& markdownContext);
    Q_INVOKABLE bool captureAndAttachScreenshot();
    Q_INVOKABLE void clearAttachment();
    Q_INVOKABLE void removeAttachmentAt(int index);
    Q_INVOKABLE void toggleAttachmentLockAt(int index);
    Q_INVOKABLE void cycleAttachmentQualityAt(int index);
    Q_INVOKABLE void setAttachmentQualityAt(int index, const QString& quality);
    Q_INVOKABLE QString importConversationJson(const QString& filePath);
    Q_INVOKABLE QVariantList listImportableChatJsonFiles() const;
    Q_INVOKABLE void createNewChat() { createNewConversation(); }
    Q_INVOKABLE void togglePinChat(const QString& convId) { togglePinConversation(convId); }
    Q_INVOKABLE void moveChatToFolder(const QString& convId, const QString& folderName) { assignConversationFolder(convId, folderName); }
    Q_INVOKABLE void duplicateChat(const QString& convId) { duplicateConversation(convId); }
    Q_INVOKABLE void toggleArchiveChat(const QString& convId) { toggleArchiveConversation(convId); }
    Q_INVOKABLE void toggleAttachedKiLock();
    Q_INVOKABLE void toggleAttachedOriginalSize();
    Q_INVOKABLE void toggleAttachmentKiLock();
    Q_INVOKABLE void toggleAttachmentOriginalSize();
    Q_INVOKABLE bool clipboardHasImage() const;
    Q_INVOKABLE bool pasteClipboardImage();
    Q_INVOKABLE QString materializeChatImageRef(const QString& imgRef) const;
    Q_INVOKABLE QString resolveChatMediaUrl(const QString& imgRef) const;
    Q_INVOKABLE bool isAnimatedMediaRef(const QString& imgRef) const;
    Q_INVOKABLE bool saveChatImageToPath(const QString& imgRef, const QString& destFilePath);
    Q_INVOKABLE QString saveChatImageToDownloads(const QString& imgRef);
    Q_INVOKABLE void requestSaveChatImageDialog(const QString& imgRef);
    Q_INVOKABLE QString prepareChatImageForSketch(const QString& imgRef);
    Q_INVOKABLE QString takePendingSketchImagePath();
    Q_INVOKABLE QVariantList pickerQuickPlaces() const;
    Q_INVOKABLE QVariantList browsePickerEntries(const QString& dirPath, const QString& filterMode) const;

    Q_INVOKABLE void copyToClipboard(const QString& text) const;
    Q_INVOKABLE bool executeSnippetInPty(const QString& bashCode, bool terminalUnlocked);

    QString renamingChatId() const { return m_renamingChatId; }
    Q_INVOKABLE void setRenamingChatId(const QString& cid) {
        if (m_renamingChatId == cid) return;
        m_renamingChatId = cid;
        emit sidebarTreeChanged();
    }
    Q_INVOKABLE bool sendPrompt(const QString& userText);
    Q_INVOKABLE void abortGeneration();

signals:
    void designActionRequested(const QString& actionJson);
    void composerStateChanged();
    void activeModelChanged();
    void thinkingDepthChanged();
    void activeConversationChanged();
    void sidebarTreeChanged();
    void sidebarDockChanged();
    void welcomeConfigChanged();
    void generatingChanged();
    void statusChanged();
    void fallbackNoticeChanged();
    void attachmentChanged();
    void streamChunkArrived();
    void ptySwitchedRequested();
    void jumpToMessageRequested(int messageIndex);
    void assistantReplyCompleted(const QString& cleanText);
    void boardActionReceived(const QString& actionType, const QString& categoryName, const QString& titleOrText, const QString& descOrContent);
    void insertStarterPromptRequested(const QString& promptText);
    void saveChatImageDialogRequested(const QString& sourceFilePath, const QString& suggestedName);
    void sketchExternalImageRequested(const QString& localFilePath);

private:
    struct PendingAttachmentItem {
        QString id;
        QString filePath;
        QString fileName;
        QString kind = QStringLiteral("text"); // "image" | "audio" | "pdf" | "text" | "archive"
        bool isImage = false;
        bool kiLocked = false;
        QString quality = QStringLiteral("standard");
        QString mimeType;
        QString audioFormat;
        QByteArray rawBytes;
        QByteArray base64Payload;
        QString textContent;
        int origW = 0, origH = 0, outW = 0, outH = 0, sizeKb = 0;
        QString previewUrl;
        QString badgeLabel;
    };
    bool rebuildPendingImageItem(PendingAttachmentItem& item);
    void startProviderForTurn(const NativeModelDescriptor& desc, const std::vector<VisionPayloadItem>& visItems = {}, bool forceSynthesis = false);
    void reloadConversationList();
    
    MxSqliteVault* m_vault {nullptr};
    MxPtyTerminal* m_pty {nullptr};
    QNetworkAccessManager m_net;
    MxNativeModelCatalog m_catalog;
    MxConversationListModel m_convModel;
    MxMessageListModel m_msgModel;

    std::unique_ptr<IMxStreamProvider> m_activeProvider;
    QString m_activeModelId;
    QString m_thinkingDepth;
    QString m_composerMode {QStringLiteral("zentrale")};
    QString m_webSearchMode {QStringLiteral("off")};
    QString m_pendingSketchImagePath;
    int m_archiveRecallHopsUsed {0};
    bool m_autoReadAloud {false};
    QString m_tokenGuardHint;
    QString m_tokenGuardSuggestedDepth;
    QString m_lastUserPromptRaw;
    QString m_resolvedAutoDepth {QStringLiteral("medium")};
    QStringList m_pinnedFiles;
    QStringList m_promptHistory;
    int m_historyCursor {-1};
    QString m_historySavedDraft;
    QString m_activeConvId;
    QString m_activeConvTitle;
    QString m_prevConvId;
    QString m_prevConvTitle;
    QString m_streamingConvId;
    QString m_readyFinishedConvId;
    QString m_renamingChatId;
    bool m_userAborted {false};
    QString m_draftFolderName;
    QString m_sidebarDockSide {QStringLiteral("left")};
    QString m_sidebarViewMode {QStringLiteral("folders")};
    QString m_sidebarSearchQuery;
    bool m_welcomeDraftActive {false};
    QString m_convFilter;
    QString m_statusText {QStringLiteral("Bereit · SQLite3 WAL & C++20 Streaming aktiv")};
    QString m_attachedFileLabel;
    QString m_attachedFileContent;
    QString m_attachedImageMime;
    QByteArray m_attachedImageBase64;
    QString m_attachedPath;
    bool m_attachedIsImageFile {false};
    bool m_attachedKiLocked {false};
    bool m_attachedOriginalSize {false};
    bool m_turnUsedFallback {false};
    QString m_failedModelLabel;
    QString m_failedReasonShort;
    QString m_lastTurnVisMime;
    QByteArray m_lastTurnVisB64;
    std::vector<VisionPayloadItem> m_lastTurnVisItems;
    QString m_lastTurnHiddenDocText;
    std::vector<PendingAttachmentItem> m_attachments;
    QString m_fallbackReason;
    QString m_fallbackRecommendId;
    QString m_fallbackRecommendLabel;

    QString m_attachedFilePath;
    bool m_attachedIsImgFlag = false;
    bool rebuildImageAttachmentPayload();
    QVariantList m_folderTree;
    QVariantList m_unfiledChats;
    QVariantList m_archivedChats;
    QStringList m_folderNames;
    QVariantMap m_welcomeConfig;

    VaultMessageRow m_liveAssistantRow;
    MxNativeToolAgent* m_toolAgent {nullptr};
    std::vector<NativeToolRoundEntry> m_activeToolRounds;
    QElapsedTimer m_turnTimer;
    QTimer* m_turnTickTimer {nullptr};
    MxOrchesterAndZoellner* m_orchester = nullptr;
    MxMemoryEngine* m_memory = nullptr;
    MxPersonalOsAdapter* m_personalOs = nullptr;
};

} // namespace mx
