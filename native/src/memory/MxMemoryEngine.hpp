#pragma once

#include <QNetworkAccessManager>
#include <QObject>
#include <QString>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>
#include <vector>
#include "../vault/MxSqliteVault.hpp"

namespace mx {

class MxNativeAiEngine;
class MxOrchesterKatalog;
class MxOrchesterAndZoellner;
class MxMemoryLlmCurator;

class MxMemoryEngine : public QObject {
    Q_OBJECT
    // Ebene 1 & 2 (Aktives Gespraech)
    Q_PROPERTY(QString activeConvId READ activeConvId NOTIFY memoryChanged)
    Q_PROPERTY(QString activeConvTitle READ activeConvTitle NOTIFY memoryChanged)
    Q_PROPERTY(int windowSize READ windowSize WRITE setWindowSize NOTIFY settingsChanged)
    Q_PROPERTY(int chunkSize READ chunkSize WRITE setChunkSize NOTIFY settingsChanged)
    Q_PROPERTY(int cacheRetentionMinutes READ cacheRetentionMinutes WRITE setCacheRetentionMinutes NOTIFY settingsChanged)
    Q_PROPERTY(int imageRetentionTurns READ imageRetentionTurns WRITE setImageRetentionTurns NOTIFY settingsChanged)
    Q_PROPERTY(int docRetentionTurns READ docRetentionTurns WRITE setDocRetentionTurns NOTIFY settingsChanged)
    Q_PROPERTY(bool autoSuperCompress READ autoSuperCompress WRITE setAutoSuperCompress NOTIFY settingsChanged)
    Q_PROPERTY(bool archiveRecallEnabled READ archiveRecallEnabled WRITE setArchiveRecallEnabled NOTIFY settingsChanged)
    Q_PROPERTY(int maxSummaryBlocks READ maxSummaryBlocks WRITE setMaxSummaryBlocks NOTIFY settingsChanged)
    Q_PROPERTY(int superCompressBatch READ superCompressBatch WRITE setSuperCompressBatch NOTIFY settingsChanged)
    Q_PROPERTY(bool showStartupManual READ showStartupManual WRITE setShowStartupManual NOTIFY settingsChanged)
    Q_PROPERTY(QVariantList manualCards READ manualCards CONSTANT)

    Q_PROPERTY(int cacheSecondsLeft READ cacheSecondsLeft NOTIFY cacheTickChanged)
    Q_PROPERTY(QString cacheTimerLabel READ cacheTimerLabel NOTIFY cacheTickChanged)
    Q_PROPERTY(bool cacheWarm READ cacheWarm NOTIFY cacheTickChanged)

    Q_PROPERTY(int totalMessages READ totalMessages NOTIFY memoryChanged)
    Q_PROPERTY(double approxPages READ approxPages NOTIFY memoryChanged)
    Q_PROPERTY(int compressedBlockCount READ compressedBlockCount NOTIFY memoryChanged)
    Q_PROPERTY(int singleBlockCount READ singleBlockCount NOTIFY memoryChanged)
    Q_PROPERTY(int epochBlockCount READ epochBlockCount NOTIFY memoryChanged)
    Q_PROPERTY(QString ebene3ModelLabel READ ebene3ModelLabel NOTIFY settingsChanged)
    Q_PROPERTY(int liveWindowCount READ liveWindowCount NOTIFY memoryChanged)
    Q_PROPERTY(int pendingBufferCount READ pendingBufferCount NOTIFY memoryChanged)
    Q_PROPERTY(int rawTokensApprox READ rawTokensApprox NOTIFY memoryChanged)
    Q_PROPERTY(int sentTokensApprox READ sentTokensApprox NOTIFY memoryChanged)
    Q_PROPERTY(int savedPercent READ savedPercent NOTIFY memoryChanged)

    Q_PROPERTY(QString relationshipProfile READ relationshipProfile WRITE setRelationshipProfile NOTIFY memoryChanged)
    Q_PROPERTY(QVariantList summaryBlocks READ summaryBlocks NOTIFY memoryChanged)
    Q_PROPERTY(QVariantList pearlChain READ pearlChain NOTIFY memoryChanged)
    Q_PROPERTY(QVariantList turnGraphBars READ turnGraphBars NOTIFY memoryChanged)
    Q_PROPERTY(int activeContextLimit READ activeContextLimit NOTIFY memoryChanged)

    // Ebene 3A (Ueber-Gedaechtnis)
    Q_PROPERTY(bool globalEnabled READ globalEnabled WRITE setGlobalEnabled NOTIFY globalChanged)
    Q_PROPERTY(QString coreEssence READ coreEssence WRITE setCoreEssence NOTIFY globalChanged)
    Q_PROPERTY(QString architectureDirective READ architectureDirective WRITE setArchitectureDirective NOTIFY globalChanged)
    Q_PROPERTY(QVariantList pinnedBlocks READ pinnedBlocks NOTIFY globalChanged)

    // Ebene 3B (Wissens-DB & Röntgen)
    Q_PROPERTY(int totalCardsCount READ totalCardsCount NOTIFY cardsChanged)
    Q_PROPERTY(int promptCardsCount READ promptCardsCount NOTIFY cardsChanged)
    Q_PROPERTY(int lockedCardsCount READ lockedCardsCount NOTIFY cardsChanged)
    Q_PROPERTY(QString cardSearch READ cardSearch WRITE setCardSearch NOTIFY cardsChanged)
    Q_PROPERTY(QString cardCategory READ cardCategory WRITE setCardCategory NOTIFY cardsChanged)
    Q_PROPERTY(QVariantList filteredCards READ filteredCards NOTIFY cardsChanged)
    Q_PROPERTY(QVariantMap promptXray READ promptXray NOTIFY memoryChanged)

    Q_PROPERTY(bool busy READ busy NOTIFY statusChanged)
    Q_PROPERTY(QString statusBanner READ statusBanner NOTIFY statusChanged)
    Q_PROPERTY(QString caretakerModelLabel READ caretakerModelLabel NOTIFY settingsChanged)

public:
    explicit MxMemoryEngine(MxSqliteVault* vault,
                            MxNativeAiEngine* aiEngine,
                            MxOrchesterKatalog* orchesterKatalog,
                            MxOrchesterAndZoellner* zoellner = nullptr,
                            QObject* parent = nullptr);

    QString activeConvId() const { return m_activeConvId; }
    QString activeConvTitle() const { return m_activeConvTitle; }

    int windowSize() const { return m_windowSize; }
    void setWindowSize(int v);
    int chunkSize() const { return m_chunkSize; }
    void setChunkSize(int v);
    int cacheRetentionMinutes() const { return m_cacheRetentionMinutes; }
    void setCacheRetentionMinutes(int v);
    int imageRetentionTurns() const { return m_imageRetentionTurns; }
    void setImageRetentionTurns(int v);
    int docRetentionTurns() const { return m_docRetentionTurns; }
    void setDocRetentionTurns(int v);
    bool autoSuperCompress() const { return m_autoSuperCompress; }
    void setAutoSuperCompress(bool on);
    bool archiveRecallEnabled() const { return m_archiveRecallEnabled; }
    void setArchiveRecallEnabled(bool on);
    Q_INVOKABLE void toggleArchiveRecall() { setArchiveRecallEnabled(!m_archiveRecallEnabled); }
    int maxSummaryBlocks() const { return m_maxSummaryBlocks; }
    void setMaxSummaryBlocks(int v);
    int superCompressBatch() const { return m_superCompressBatch; }
    void setSuperCompressBatch(int v);
    bool showStartupManual() const { return m_showStartupManual; }
    void setShowStartupManual(bool on);
    QVariantList manualCards() const { return m_manualCards; }
    Q_INVOKABLE void superCompressBlocksNow();
    Q_INVOKABLE void rebuildChapterIndexWithAi();

    int cacheSecondsLeft() const { return m_cacheSecondsLeft; }
    QString cacheTimerLabel() const;
    bool cacheWarm() const { return m_cacheSecondsLeft > 0; }

    int totalMessages() const { return m_totalMessages; }
    double approxPages() const { return m_approxPages; }
    int compressedBlockCount() const { return static_cast<int>(m_summaryBlocks.size()); }
    int singleBlockCount() const;
    int epochBlockCount() const;
    QString ebene3ModelLabel() const;
    int liveWindowCount() const { return m_liveWindowCount; }
    int pendingBufferCount() const { return m_pendingBufferCount; }
    int rawTokensApprox() const { return m_rawTokensApprox; }
    int sentTokensApprox() const { return m_sentTokensApprox; }
    int savedPercent() const { return m_savedPercent; }

    QString relationshipProfile() const { return m_relationshipProfile; }
    void setRelationshipProfile(const QString& text);
    QVariantList summaryBlocks() const { return m_summaryBlocks; }
    QVariantList pearlChain() const { return m_pearlChain; }
    QVariantList turnGraphBars() const { return m_turnGraphBars; }
    int activeContextLimit() const { return m_activeContextLimit; }

    bool globalEnabled() const { return m_globalEnabled; }
    void setGlobalEnabled(bool on);
    QString coreEssence() const { return m_coreEssence; }
    void setCoreEssence(const QString& text);
    QString architectureDirective() const { return m_architectureDirective; }
    void setArchitectureDirective(const QString& text);
    QVariantList pinnedBlocks() const { return m_pinnedBlocks; }

    int totalCardsCount() const { return static_cast<int>(m_allCards.size()); }
    int promptCardsCount() const { return m_promptCardsCount; }
    int lockedCardsCount() const { return m_lockedCardsCount; }
    QString cardSearch() const { return m_cardSearch; }
    void setCardSearch(const QString& q);
    QString cardCategory() const { return m_cardCategory; }
    void setCardCategory(const QString& cat);
    QVariantList filteredCards() const { return m_filteredCards; }
    QVariantMap promptXray() const { return m_promptXray; }

    bool busy() const { return m_busy; }
    QString statusBanner() const { return m_statusBanner; }
    QString caretakerModelLabel() const;

    // Echter 3-Schichten-Prompt-Assembler fuer MxNativeAiEngine
    QString assembleLayeredSystemPrompt() const;
    std::vector<VaultMessageRow> sliceShortTermHistory(const std::vector<VaultMessageRow>& allWithoutPendingAssistant) const;
    QString buildArchiveRecallContext(const std::vector<VaultMessageRow>& allWithoutPendingAssistant, const QString& userPrompt) const;
    QString queryArchiveSlice(const std::vector<VaultMessageRow>& allWithoutPendingAssistant, int fromIdx1, int toIdx1, const QString& query, int maxHits = 6) const;
    void markPromptCacheWarm(const QString& modelKey = QString(), int inputTokens = 0, int cachedInputTokens = 0);

    Q_INVOKABLE void reloadForActiveConversation();
    Q_INVOKABLE QVariantMap previewCompression() const;
    Q_INVOKABLE void compressNow();
    void maybeAutoCompressAfterTurn();
    Q_INVOKABLE void updateSummaryBlock(int index, const QString& newSummary);
    Q_INVOKABLE void removeSummaryBlock(int index);
    Q_INVOKABLE void clearConversationMemory();
    Q_INVOKABLE void pinSummaryBlockToGlobal(int index);
    Q_INVOKABLE void removePinnedBlock(int index);
    Q_INVOKABLE void saveGlobalMemoryNow();
    Q_INVOKABLE void distillChatToGlobal();

    // Wissens-DB CRUD & Werkzeuge
    Q_INVOKABLE void reloadCards();
    Q_INVOKABLE bool upsertCard(const QString& id,
                                const QString& titel,
                                const QString& kategorie,
                                const QString& kurzEssenz,
                                const QString& inhalt,
                                bool immerImPrompt = true,
                                bool gesperrt = false);
    Q_INVOKABLE bool addKnowledgeCard(const QString& id,
                                      const QString& titel,
                                      const QString& kategorie,
                                      const QString& kurzEssenz,
                                      const QString& inhalt,
                                      bool immerImPrompt = true,
                                      bool gesperrt = false) {
        return upsertCard(id, titel, kategorie, kurzEssenz, inhalt, immerImPrompt, gesperrt);
    }
    Q_INVOKABLE bool toggleCardLock(const QString& id);
    Q_INVOKABLE bool toggleCardPrompt(const QString& id);
    Q_INVOKABLE bool deleteCard(const QString& id);
    Q_INVOKABLE bool deleteKnowledgeCard(const QString& id) { return deleteCard(id); }
    Q_INVOKABLE void rebuildRepoXrayCard();
    Q_INVOKABLE void syncWithPiServer();

signals:
    void memoryChanged();
    void settingsChanged();
    void cacheTickChanged();
    void globalChanged();
    void cardsChanged();
    void statusChanged();
    void compressionCompleted();

private:
    void loadMemorySettings();
    void loadGlobalFromVaultJson();
    void saveConversationMemoryToDisk() const;
    void rebuildMetricsAndXray(const std::vector<VaultMessageRow>& msgs);
    void rebuildFilteredCards();
    bool writeCardsJsonAtomically() const;
    QString resolveCaretakerModelId() const;

    MxSqliteVault* m_vault {nullptr};
    MxNativeAiEngine* m_ai {nullptr};
    MxOrchesterKatalog* m_orchKat {nullptr};
    MxMemoryLlmCurator* m_curator {nullptr};
    QNetworkAccessManager m_net;
    QTimer m_cacheTimer;

    QString m_activeConvId;
    QString m_activeConvTitle;
    QString m_chatsDir;
    QString m_vaultIndexPath;
    QString m_knowledgeJsonPath;

    int m_windowSize {20};
    int m_chunkSize {16};
    int m_cacheRetentionMinutes {20};
    int m_imageRetentionTurns {2};
    int m_docRetentionTurns {3};
    qint64 m_cacheExpiresAtMs {0};
    int m_cacheSecondsLeft {0};
    QString m_cacheWarmConvId;
    QString m_cacheWarmModelKey;
    int m_lastInputTokens {0};
    int m_lastCachedInputTokens {0};
    QTimer m_thermalCooldownTimer;

    int m_totalMessages {0};
    double m_approxPages {0.0};
    int m_liveWindowCount {0};
    int m_pendingBufferCount {0};
    int m_rawTokensApprox {0};
    int m_sentTokensApprox {0};
    int m_savedPercent {0};

    QString m_relationshipProfile;
    QVariantList m_summaryBlocks;
    QVariantList m_pearlChain;
    QVariantList m_turnGraphBars;
    int m_activeContextLimit {128000};

    bool m_globalEnabled {true};
    QString m_coreEssence;
    QString m_architectureDirective;
    QVariantList m_pinnedBlocks;

    QVariantList m_allCards;
    QVariantList m_filteredCards;
    QString m_cardSearch;
    QString m_cardCategory {QStringLiteral("alle")};
    int m_promptCardsCount {0};
    int m_lockedCardsCount {0};
    QVariantMap m_promptXray;

    bool m_autoSuperCompress {false};
    bool m_archiveRecallEnabled {false};
    int m_maxSummaryBlocks {4};
    int m_superCompressBatch {4};
    bool m_showStartupManual {false};
    QVariantList m_manualCards;
    void loadBundledManualCards();

    bool m_busy {false};
    QString m_statusBanner {QStringLiteral("🧠 3-Schichten-Gedächtnis aktiv · Bereit")};
};

} // namespace mx
