#include "memory/MxMemoryTypesAndDiet.hpp"
#include <QDateTime>
#include <QRegularExpression>
#include <algorithm>
#include <cmath>

namespace mx {

QVariantMap MemorySummaryBlock::toMap() const {
    return QVariantMap{
        {QStringLiteral("id"), id},
        {QStringLiteral("fromMsgIndex"), fromMsgIndex},
        {QStringLiteral("toMsgIndex"), toMsgIndex},
        {QStringLiteral("text"), text},
        {QStringLiteral("updatedAt"), updatedAt},
        {QStringLiteral("pinned"), pinned},
        {QStringLiteral("tokenEst"), MxMemoryDietCalculator::estimateTokens(text)}
    };
}

MemorySummaryBlock MemorySummaryBlock::fromMap(const QVariantMap& m) {
    MemorySummaryBlock b;
    b.id = m.value(QStringLiteral("id")).toString();
    b.fromMsgIndex = m.value(QStringLiteral("fromMsgIndex"), 1).toInt();
    b.toMsgIndex = m.value(QStringLiteral("toMsgIndex"), b.fromMsgIndex).toInt();
    b.text = m.value(QStringLiteral("text")).toString();
    b.updatedAt = m.value(QStringLiteral("updatedAt")).toLongLong();
    b.pinned = m.value(QStringLiteral("pinned"), false).toBool();
    return b;
}

QVariantMap ChatTwoTierMemory::toMap() const {
    QVariantList blks;
    blks.reserve(static_cast<int>(summaryBlocks.size()));
    for (const auto& b : summaryBlocks) blks.push_back(b.toMap());
    return QVariantMap{
        {QStringLiteral("enabled"), enabled},
        {QStringLiteral("windowSize"), windowSize},
        {QStringLiteral("chunkSize"), chunkSize},
        {QStringLiteral("autoScaleToModel"), autoScaleToModel},
        {QStringLiteral("compressTrigger"), compressTrigger},
        {QStringLiteral("cacheWarmMinutes"), cacheWarmMinutes},
        {QStringLiteral("imageRetentionCount"), imageRetentionCount},
        {QStringLiteral("documentRetentionCount"), documentRetentionCount},
        {QStringLiteral("styleAndFacts"), styleAndFacts},
        {QStringLiteral("styleLocked"), styleLocked},
        {QStringLiteral("lastCompressedMsgIndex"), lastCompressedMsgIndex},
        {QStringLiteral("lastTurnTimestampMs"), lastTurnTimestampMs},
        {QStringLiteral("updatedAt"), updatedAt},
        {QStringLiteral("summaryBlockCount"), static_cast<int>(summaryBlocks.size())},
        {QStringLiteral("summaryBlocks"), blks}
    };
}

QVariantMap GlobalCrossChatMemory::toMap() const {
    return QVariantMap{
        {QStringLiteral("enabled"), enabled},
        {QStringLiteral("essenceText"), essenceText},
        {QStringLiteral("architectureDirective"), architectureDirective},
        {QStringLiteral("pinnedFacts"), pinnedFacts},
        {QStringLiteral("updatedAt"), updatedAt},
        {QStringLiteral("tokenEst"), MxMemoryDietCalculator::estimateTokens(essenceText + architectureDirective + pinnedFacts.join(QLatin1Char('\n')))}
    };
}

QVariantMap PromptXrayBreakdown::toMap() const {
    return QVariantMap{
        {QStringLiteral("totalMessages"), totalMessages},
        {QStringLiteral("rawBookPages"), std::round(rawBookPages * 10.0) / 10.0},
        {QStringLiteral("rawTotalTokens"), rawTotalTokens},
        {QStringLiteral("sentTotalTokens"), sentTotalTokens},
        {QStringLiteral("savingsPercent"), std::round(savingsPercent * 10.0) / 10.0},
        {QStringLiteral("layer1WindowTokens"), layer1WindowTokens},
        {QStringLiteral("layer2BlocksTokens"), layer2BlocksTokens},
        {QStringLiteral("layer3GlobalTokens"), layer3GlobalTokens},
        {QStringLiteral("knowledgeDbTokens"), knowledgeDbTokens},
        {QStringLiteral("windowMsgCount"), windowMsgCount},
        {QStringLiteral("uncompactedBufferCount"), uncompactedBufferCount},
        {QStringLiteral("omittedAttachmentsNoteCount"), omittedAttachmentsNoteCount},
        {QStringLiteral("cacheIsWarm"), cacheIsWarm},
        {QStringLiteral("cacheRemainingSec"), cacheRemainingSec},
        {QStringLiteral("assembledPreview"), assembledSystemPrompt.left(12000)}
    };
}

int MxMemoryDietCalculator::estimateTokens(const QString& text) {
    if (text.isEmpty()) return 0;
    return std::max(1, static_cast<int>(std::ceil(static_cast<double>(text.size()) / 3.8)));
}

double MxMemoryDietCalculator::estimateBookPages(qint64 totalChars) {
    if (totalChars <= 0) return 0.0;
    return static_cast<double>(totalChars) / 1800.0;
}

PromptXrayBreakdown MxMemoryDietCalculator::assembleThreeLayerTurn(
    const ChatTwoTierMemory& convMem,
    const GlobalCrossChatMemory& globalMem,
    const QString& compactKnowledgeIndex,
    const std::vector<VaultMessageRow>& allMessages,
    qint64 nowMs) {

    PromptXrayBreakdown out;
    out.totalMessages = static_cast<int>(allMessages.size());

    qint64 totalRawChars = 0;
    for (const auto& m : allMessages) {
        totalRawChars += m.content.size() + m.reasoning.size() + 24;
    }
    out.rawBookPages = estimateBookPages(totalRawChars);
    out.rawTotalTokens = estimateTokens(compactKnowledgeIndex) + std::max(0, static_cast<int>(totalRawChars / 4));

    // Thermischer Cache-Zustand (19:10-Prinzip)
    const qint64 warmWindowMs = static_cast<qint64>(std::max(1, convMem.cacheWarmMinutes)) * 60LL * 1000LL;
    if (convMem.lastTurnTimestampMs > 0 && (nowMs - convMem.lastTurnTimestampMs) < warmWindowMs) {
        out.cacheIsWarm = true;
        out.cacheRemainingSec = static_cast<int>((warmWindowMs - (nowMs - convMem.lastTurnTimestampMs)) / 1000LL);
    }

    QStringList sysParts;
    sysParts << QStringLiteral(
        "Du bist Matrixel, ein präziser, hilfsbereiter KI-Assistent im Matrixel Native OS (C++20 / Qt6 / Wayland). "
        "Antworte klar, strukturiert und auf Deutsch. Formuliere zwingend AUCH dein gesamtes internes Denken (<think>-Block "
        "und alle Zwischenüberschriften) von der ersten bis zur letzten Silbe vollständig auf Deutsch!");

    // Wissens-DB Index
    out.knowledgeDbTokens = estimateTokens(compactKnowledgeIndex);
    if (!compactKnowledgeIndex.trimmed().isEmpty()) {
        sysParts << compactKnowledgeIndex.trimmed();
    }

    // EBENE 3: Chat-übergreifendes Über-Gedächtnis
    if (globalMem.enabled) {
        QStringList gSec;
        gSec << QStringLiteral("=== EBENE 3: CHAT-ÜBERGREIFENDES ÜBER-GEDÄCHTNIS ===");
        if (!globalMem.essenceText.trimmed().isEmpty()) {
            gSec << QStringLiteral("[Übergreifende Essenz & Langzeit-Kern]\n") + globalMem.essenceText.trimmed();
        }
        if (!globalMem.architectureDirective.trimmed().isEmpty()) {
            gSec << QStringLiteral("[Architektur-Direktive & System-Leitplanken]\n") + globalMem.architectureDirective.trimmed();
        }
        if (!globalMem.pinnedFacts.isEmpty()) {
            gSec << QStringLiteral("[Angeheftete Wissens-Pins]\n• ") + globalMem.pinnedFacts.join(QStringLiteral("\n• "));
        }
        const QString joinedG = gSec.join(QStringLiteral("\n\n"));
        out.layer3GlobalTokens = estimateTokens(joinedG);
        sysParts << joinedG;
    }

    // EBENE 2: Komprimiertes Gesprächs-Logbuch & Stil-Profil
    const int total = static_cast<int>(allMessages.size());
    int startIdx = 0;
    if (convMem.enabled) {
        QStringList l2;
        if (!convMem.styleAndFacts.trimmed().isEmpty()) {
            l2 << QStringLiteral("[Beziehungs- & Stil-Profil]\n") + convMem.styleAndFacts.trimmed();
        }
        if (!convMem.summaryBlocks.empty()) {
            QStringList bLines;
            for (const auto& b : convMem.summaryBlocks) {
                const QString pinMark = b.pinned ? QStringLiteral("📌 ") : QStringLiteral("• ");
                bLines << QStringLiteral("%1Block Msg %2–%3: %4")
                              .arg(pinMark).arg(b.fromMsgIndex).arg(b.toMsgIndex).arg(b.text.trimmed());
            }
            l2 << QStringLiteral("[Komprimierte Gedächtnis-Blöcke (%1 Blöcke)]\n").arg(convMem.summaryBlocks.size())
                      + bLines.join(QStringLiteral("\n\n"));
        }
        if (!l2.isEmpty()) {
            const QString joinedL2 = QStringLiteral("=== EBENE 2: ZWEI-EBENEN-GEDÄCHTNIS (LANGZEIT-LOGBUCH) ===\n") + l2.join(QStringLiteral("\n\n"));
            out.layer2BlocksTokens = estimateTokens(joinedL2);
            sysParts << joinedL2;
        }

        // EBENE 1: Gleitendes Kurzzeit-Fenster (19:10-Thermik: behält unkomprimierten Puffer + windowSize)
        const int byWindow = std::max(0, total - std::max(2, convMem.windowSize));
        const int afterCompressed = std::clamp(convMem.lastCompressedMsgIndex, 0, total);
        startIdx = (!convMem.summaryBlocks.empty() && afterCompressed > 0)
            ? std::min(byWindow, afterCompressed)
            : byWindow;
        out.uncompactedBufferCount = std::max(0, total - std::max(afterCompressed, std::max(2, convMem.windowSize)));
    }

    // Bilder- & Dokument-Diät im Fenster (ältere Medien-Hinweise schlank halten)
    static const QRegularExpression imgMarkerRx(QStringLiteral("\\[Bild[^\\]]*\\]|!\\[[^\\]]*\\]\\(data:image/[^)]+\\)"));
    int seenImagesFromNewest = 0;
    std::vector<VaultMessageRow> sliced;
    if (startIdx < total) {
        sliced.assign(allMessages.begin() + startIdx, allMessages.end());
    }
    for (int i = static_cast<int>(sliced.size()) - 1; i >= 0; --i) {
        auto& row = sliced[static_cast<size_t>(i)];
        if (imgMarkerRx.match(row.content).hasMatch()) {
            seenImagesFromNewest++;
            if (convMem.imageRetentionCount >= 0 && seenImagesFromNewest > convMem.imageRetentionCount) {
                row.content.replace(imgMarkerRx, QStringLiteral("[Hinweis: Älterer Bildanhang aus Kontextersparnis-Gründen ausgeblendet]"));
                out.omittedAttachmentsNoteCount++;
            }
        }
        out.layer1WindowTokens += estimateTokens(row.content);
    }

    out.windowMsgCount = static_cast<int>(sliced.size());
    out.windowedHistory = std::move(sliced);
    out.assembledSystemPrompt = sysParts.join(QStringLiteral("\n\n"));

    out.sentTotalTokens = out.knowledgeDbTokens + out.layer3GlobalTokens + out.layer2BlocksTokens + out.layer1WindowTokens + 90;
    if (out.rawTotalTokens > out.sentTotalTokens && out.rawTotalTokens > 200) {
        out.savingsPercent = (1.0 - (static_cast<double>(out.sentTotalTokens) / static_cast<double>(out.rawTotalTokens))) * 100.0;
    }
    return out;
}

} // namespace mx
