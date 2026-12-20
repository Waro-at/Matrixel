#pragma once

#include "../vault/MxSqliteVault.hpp"
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <QVariantMap>
#include <vector>

namespace mx {

struct MemorySummaryBlock {
    QString id;
    int fromMsgIndex {1};
    int toMsgIndex {10};
    QString text;
    qint64 updatedAt {0};
    bool pinned {false};

    QVariantMap toMap() const;
    static MemorySummaryBlock fromMap(const QVariantMap& m);
};

struct ChatTwoTierMemory {
    bool enabled {true};
    int windowSize {20};
    int chunkSize {10};
    bool autoScaleToModel {true};
    QString compressTrigger {QStringLiteral("cold-cache")}; // "cold-cache" | "immediate"
    int cacheWarmMinutes {5};
    int imageRetentionCount {2};      // -1 = alle, 0 = keine, N = letzte N
    int documentRetentionCount {2};
    QString styleAndFacts;
    bool styleLocked {false};
    int lastCompressedMsgIndex {0};
    qint64 lastTurnTimestampMs {0};
    qint64 updatedAt {0};
    std::vector<MemorySummaryBlock> summaryBlocks;

    QVariantMap toMap() const;
};

struct GlobalCrossChatMemory {
    bool enabled {true};
    QString essenceText;
    QString architectureDirective;
    QStringList pinnedFacts;
    qint64 updatedAt {0};

    QVariantMap toMap() const;
};

struct PromptXrayBreakdown {
    int totalMessages {0};
    double rawBookPages {0.0};
    int rawTotalTokens {0};
    int sentTotalTokens {0};
    double savingsPercent {0.0};
    int layer1WindowTokens {0};
    int layer2BlocksTokens {0};
    int layer3GlobalTokens {0};
    int knowledgeDbTokens {0};
    int windowMsgCount {0};
    int uncompactedBufferCount {0};
    int omittedAttachmentsNoteCount {0};
    bool cacheIsWarm {false};
    int cacheRemainingSec {0};
    QString assembledSystemPrompt;
    std::vector<VaultMessageRow> windowedHistory;

    QVariantMap toMap() const;
};

class MxMemoryDietCalculator {
public:
    static int estimateTokens(const QString& text);
    static double estimateBookPages(qint64 totalChars);

    static PromptXrayBreakdown assembleThreeLayerTurn(
        const ChatTwoTierMemory& convMem,
        const GlobalCrossChatMemory& globalMem,
        const QString& compactKnowledgeIndex,
        const std::vector<VaultMessageRow>& allMessages,
        qint64 nowMs);
};

} // namespace mx
