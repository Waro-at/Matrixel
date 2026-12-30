#include <QRegularExpression>
#include <QSet>
#include <algorithm>
#include "memory/MxMemoryEngine.hpp"
#include "memory/MxMemoryLlmCurator.hpp"
#include "ai/MxNativeAiEngine.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>

namespace mx {

void MxMemoryEngine::setAutoSuperCompress(bool on) {
    if (m_autoSuperCompress == on) return;
    m_autoSuperCompress = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.autoSuperCompress"), on ? QStringLiteral("1") : QStringLiteral("0"));
    emit settingsChanged();
    if (on && !m_busy && static_cast<int>(m_summaryBlocks.size()) >= m_maxSummaryBlocks && m_summaryBlocks.size() >= 2) {
        superCompressBlocksNow();
    }
}

void MxMemoryEngine::setMaxSummaryBlocks(int v) {
    const int c = std::clamp(v, 2, 40);
    if (m_maxSummaryBlocks == c) return;
    m_maxSummaryBlocks = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.maxSummaryBlocks"), QString::number(c));
    emit settingsChanged();
    if (m_autoSuperCompress && !m_busy
        && static_cast<int>(m_summaryBlocks.size()) >= m_maxSummaryBlocks
        && m_summaryBlocks.size() >= 2) {
        superCompressBlocksNow();
    }
}

void MxMemoryEngine::setSuperCompressBatch(int v) {
    const int c = std::clamp(v, 2, 10);
    if (m_superCompressBatch == c) return;
    m_superCompressBatch = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.superCompressBatch"), QString::number(c));
    emit settingsChanged();
    if (m_autoSuperCompress && !m_busy
        && static_cast<int>(m_summaryBlocks.size()) >= m_maxSummaryBlocks
        && m_summaryBlocks.size() >= 2) {
        superCompressBlocksNow();
    }
}

void MxMemoryEngine::setShowStartupManual(bool on) {
    if (m_showStartupManual == on) return;
    m_showStartupManual = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("os.showStartupManual"), on ? QStringLiteral("1") : QStringLiteral("0"));
    emit settingsChanged();
}

void MxMemoryEngine::loadBundledManualCards() {
    m_manualCards.clear();
    const QStringList candidates = {
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/manual/handbuch.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/manual/handbuch.default.json"),
        QStringLiteral("/usr/share/matrixel/manual/handbuch.default.json")
    };
    for (const QString& p : candidates) {
        QFile f(p);
        if (!f.exists() || !f.open(QIODevice::ReadOnly)) continue;
        const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
        if (!doc.isObject()) continue;
        const QJsonArray arr = doc.object().value(QStringLiteral("cards")).toArray();
        for (const auto& v : arr) m_manualCards.push_back(v.toObject().toVariantMap());
        if (!m_manualCards.isEmpty()) break;
    }
}

void MxMemoryEngine::superCompressBlocksNow() {
    if (!m_vault || m_activeConvId.isEmpty() || m_busy || !m_curator) return;
    m_summaryBlocks = m_vault->loadKompBlocksForUi(m_activeConvId);
    const int total = static_cast<int>(m_summaryBlocks.size());
    const int take = std::min(m_superCompressBatch, total);
    if (take < 2) {
        m_statusBanner = QStringLiteral("ℹ️ Mindestens 2 Gedächtnis-Blöcke nötig, um Blöcke weiter zusammenzufassen.");
        emit statusChanged();
        return;
    }

    int firstFrom = 0;
    int lastTo = 0;
    QStringList parts;
    for (int i = 0; i < take; ++i) {
        const QVariantMap bm = m_summaryBlocks[i].toMap();
        if (i == 0) firstFrom = bm.value(QStringLiteral("fromIndex"), 1).toInt();
        lastTo = std::max(lastTo, bm.value(QStringLiteral("toIndex"), firstFrom).toInt());
        parts.push_back(QStringLiteral("[%1]:\n%2")
                        .arg(bm.value(QStringLiteral("rangeLabel")).toString(),
                             bm.value(QStringLiteral("summary")).toString().trimmed()));
    }

    const QString convId = m_activeConvId;
    const QString curProf = m_relationshipProfile;
    m_busy = true;
    m_statusBanner = QStringLiteral("🧱 Verschmelze %1 Blöcke (Msg #%2–#%3) semantisch mit %4…")
        .arg(take).arg(firstFrom).arg(lastTo).arg(caretakerModelLabel());
    emit statusChanged();

    m_curator->fuseEpochBlocks(firstFrom, lastTo, parts, curProf,
        [this, convId, take, firstFrom, lastTo](const MemoryDigestResult& res) {
            m_busy = false;
            if (!m_vault || convId.isEmpty()) return;
            m_vault->mergeOldestKompBlocks(convId, take, res.summaryText);
            if (!res.updatedProfile.isEmpty()) {
                m_vault->saveChatRelationshipProfile(convId, res.updatedProfile);
            }
            if (m_activeConvId == convId) reloadForActiveConversation();
            m_statusBanner = QStringLiteral("✅ %1 Blöcke semantisch zu 1 Kapitel-Epoche (Msg #%2–#%3) verschmolzen (%4)!")
                .arg(take).arg(firstFrom).arg(lastTo).arg(res.modelLabel);
            emit statusChanged();
            emit compressionCompleted();
        });
}

void MxMemoryEngine::rebuildChapterIndexWithAi() {
    if (!m_vault || m_activeConvId.isEmpty() || m_busy || !m_curator) return;
    const QString convId = m_activeConvId;
    const QVariantList blocks = m_vault->loadKompBlocksForUi(convId);
    if (blocks.isEmpty()) {
        m_statusBanner = QStringLiteral("ℹ️ Noch keine Gedächtnis-Blöcke vorhanden – bitte zuerst älteren Verlauf verdichten.");
        emit statusChanged();
        return;
    }

    const auto allRows = m_vault->loadMessages(convId);
    std::vector<VaultMessageRow> realMsgs;
    for (const auto& r : allRows) {
        if (r.role == QLatin1String("user") || r.role == QLatin1String("assistant")) realMsgs.push_back(r);
    }

    auto stepBlock = std::make_shared<std::function<void(int)>>();
    m_busy = true;
    emit statusChanged();

    *stepBlock = [this, convId, blocks, realMsgs, stepBlock](int idx) {
        if (idx >= blocks.size()) {
            m_busy = false;
            if (m_activeConvId == convId) reloadForActiveConversation();
            m_statusBanner = QStringLiteral("✨ Alle %1 Kapitel-Blöcke erfolgreich mit %2 als semantisches Inhaltsverzeichnis neu aufgebaut!")
                .arg(blocks.size()).arg(caretakerModelLabel());
            emit statusChanged();
            emit compressionCompleted();
            return;
        }
        const QVariantMap bm = blocks.at(idx).toMap();
        const QString kbId = bm.value(QStringLiteral("id")).toString();
        const int fromIdx = std::max(1, bm.value(QStringLiteral("fromIndex"), 1).toInt());
        const int toIdx = std::max(fromIdx, bm.value(QStringLiteral("toIndex"), fromIdx).toInt());

        MemoryDigestInput in;
        in.firstMsgNr = fromIdx;
        in.lastMsgNr = toIdx;
        in.currentRelationshipProfile = m_vault->loadChatRelationshipProfile(convId);
        for (const auto& m : realMsgs) {
            if (m.kompBlockId == kbId || (m.indexNr >= fromIdx && m.indexNr <= toIdx)) {
                in.messages.push_back(m);
            }
        }
        if (in.messages.empty()) {
            (*stepBlock)(idx + 1);
            return;
        }
        if (in.messages.size() > 28) {
            std::vector<VaultMessageRow> sampled;
            const double stride = static_cast<double>(in.messages.size()) / 28.0;
            for (int s = 0; s < 28; ++s) {
                sampled.push_back(in.messages[static_cast<size_t>(std::min<int>(static_cast<int>(in.messages.size()) - 1, static_cast<int>(s * stride)))]);
            }
            in.messages = std::move(sampled);
        }

        m_statusBanner = QStringLiteral("🧠 Erstelle semantisches Kapitel-Inhaltsverzeichnis (%1/%2 · Msg #%3–#%4 · %5)…")
            .arg(idx + 1).arg(blocks.size()).arg(fromIdx).arg(toIdx).arg(caretakerModelLabel());
        emit statusChanged();

        m_curator->summarizeMessagesBlock(in, [this, convId, kbId, idx, stepBlock](const MemoryDigestResult& res) {
            if (m_vault && res.ok && !res.summaryText.isEmpty()) {
                m_vault->updateKompBlockSummary(convId, kbId, res.summaryText);
                if (!res.updatedProfile.isEmpty()) {
                    m_vault->saveChatRelationshipProfile(convId, res.updatedProfile);
                }
                if (m_activeConvId == convId) reloadForActiveConversation();
            }
            (*stepBlock)(idx + 1);
        });
    };

    (*stepBlock)(0);
}

void MxMemoryEngine::setArchiveRecallEnabled(bool on) {
    if (m_archiveRecallEnabled == on) return;
    m_archiveRecallEnabled = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.archiveRecall"), on ? QStringLiteral("1") : QStringLiteral("0"));
    m_statusBanner = on
        ? QStringLiteral("📖 Tiefe Erinnerung EIN: KI interpretiert das Kapitel-Inhaltsverzeichnis und lädt bei Bedarf gezielt Original-Nachrichten nach.")
        : QStringLiteral("📕 Tiefe Erinnerung AUS: KI nutzt nur das Kapitel-Inhaltsverzeichnis und das aktive Kurzzeit-Fenster.");
    emit settingsChanged();
    emit statusChanged();
}

QString MxMemoryEngine::queryArchiveSlice(
    const std::vector<VaultMessageRow>& allWithoutPendingAssistant,
    int fromIdx1,
    int toIdx1,
    const QString& /*query*/,
    int maxHits) const {
    struct IndexedMsg {
        int msgNr;
        const VaultMessageRow* row;
    };
    std::vector<IndexedMsg> realMsgs;
    realMsgs.reserve(allWithoutPendingAssistant.size());
    int fallbackOrd = 0;
    int maxMsgNr = 0;
    for (const auto& r : allWithoutPendingAssistant) {
        if (r.role != QLatin1String("user") && r.role != QLatin1String("assistant")) continue;
        ++fallbackOrd;
        const int nr = (r.indexNr > 0) ? r.indexNr : fallbackOrd;
        if (nr > maxMsgNr) maxMsgNr = nr;
        realMsgs.push_back(IndexedMsg{nr, &r});
    }
    if (realMsgs.empty()) return {};

    const int lo = std::clamp(std::min(fromIdx1, toIdx1), 1, std::max(1, maxMsgNr));
    const int hi = std::clamp(std::max(fromIdx1, toIdx1), lo, std::max(lo, maxMsgNr));

    QStringList lines;
    lines << QStringLiteral("\n=== [📖 ORIGINALVERLAUF AUS DEM GEDÄCHTNIS-ARCHIV (Msg #%1–#%2)] ===").arg(lo).arg(hi);
    int emitted = 0;
    const int capHits = std::max(4, maxHits);
    for (const auto& item : realMsgs) {
        if (item.msgNr < lo || item.msgNr > hi) continue;
        if (emitted >= capHits) break;
        QString txt = MxMemoryLlmCurator::stripNoiseAndMarkup(item.row->content);
        QString attNote;
        for (const QVariant& dv : item.row->docAttachments) {
            const QVariantMap dm = dv.toMap();
            attNote += QStringLiteral(" [📎 %1]").arg(dm.value(QStringLiteral("fileName")).toString());
        }
        if (!item.row->imagePaths.isEmpty()) {
            attNote += QStringLiteral(" [🖼️ %1 Bild(er)]").arg(item.row->imagePaths.size());
        }
        if (txt.isEmpty() && attNote.isEmpty()) continue;
        if (txt.size() > 3400) txt = txt.left(3400) + QStringLiteral(" …");
        const QString who = (item.row->role == QLatin1String("user")) ? QStringLiteral("Nutzer") : QStringLiteral("KI");
        lines << QStringLiteral("[Original #%1 · %2]%3: %4").arg(item.msgNr).arg(who, attNote, txt);
        ++emitted;
    }
    return emitted > 0 ? lines.join(QLatin1Char('\n')) : QString();
}

QVariantMap MxMemoryEngine::previewCompression() const {
    QVariantMap out;
    if (!m_vault || m_activeConvId.isEmpty()) {
        out.insert(QStringLiteral("canCompress"), false);
        out.insert(QStringLiteral("reason"), QStringLiteral("Kein aktives Gespräch ausgewählt."));
        return out;
    }
    const auto allRows = m_vault->loadMessages(m_activeConvId);
    std::vector<VaultMessageRow> msgs;
    for (const auto& r : allRows) {
        if (r.role != QLatin1String("notice")) msgs.push_back(r);
    }
    const int total = static_cast<int>(msgs.size());
    if (total <= m_windowSize) {
        out.insert(QStringLiteral("canCompress"), false);
        out.insert(QStringLiteral("reason"),
                   QStringLiteral("Alle %1 Nachrichten passen noch ins aktive Kurzzeit-Fenster (%2).").arg(total).arg(m_windowSize));
        return out;
    }
    const int olderEnd = total - m_windowSize;
    int firstUncomp = -1;
    int taken = 0;
    int lastUncomp = -1;
    for (int i = 0; i < olderEnd; ++i) {
        if (msgs[static_cast<size_t>(i)].kompBlockId.isEmpty()) {
            if (firstUncomp < 0) firstUncomp = i;
            lastUncomp = i;
            ++taken;
            if (taken >= m_chunkSize) break;
        } else if (firstUncomp >= 0) {
            break;
        }
    }
    if (firstUncomp < 0 || taken <= 0) {
        out.insert(QStringLiteral("canCompress"), false);
        out.insert(QStringLiteral("reason"),
                   QStringLiteral("Das Kapitel-Inhaltsverzeichnis (SQLite komp_blocks) ist bereits aktuell (%1 Blöcke).").arg(m_summaryBlocks.size()));
        return out;
    }
    out.insert(QStringLiteral("canCompress"), true);
    out.insert(QStringLiteral("fromIndex"), msgs[static_cast<size_t>(firstUncomp)].indexNr > 0 ? msgs[static_cast<size_t>(firstUncomp)].indexNr : (firstUncomp + 1));
    out.insert(QStringLiteral("toIndex"), msgs[static_cast<size_t>(lastUncomp)].indexNr > 0 ? msgs[static_cast<size_t>(lastUncomp)].indexNr : (lastUncomp + 1));
    out.insert(QStringLiteral("count"), taken);
    out.insert(QStringLiteral("nextBlockNr"), static_cast<int>(m_summaryBlocks.size()) + 1);
    out.insert(QStringLiteral("cacheWarm"), cacheWarm());
    out.insert(QStringLiteral("cacheTimer"), cacheTimerLabel());
    out.insert(QStringLiteral("caretaker"), caretakerModelLabel());
    return out;
}

void MxMemoryEngine::compressNow() {
    if (!m_vault || m_activeConvId.isEmpty() || m_busy || !m_curator) return;
    const QString convId = m_activeConvId;

    const auto allRows = m_vault->loadMessages(convId);
    std::vector<VaultMessageRow> msgs;
    for (const auto& r : allRows) {
        if (r.role != QLatin1String("notice")) msgs.push_back(r);
    }
    const int total = static_cast<int>(msgs.size());
    if (total <= m_windowSize) {
        m_statusBanner = QStringLiteral("ℹ️ Alle %1 Nachrichten passen noch ins aktive Kurzzeit-Fenster (%2).").arg(total).arg(m_windowSize);
        emit statusChanged();
        return;
    }

    const int olderEnd = total - m_windowSize;
    int firstUncomp = -1;
    int lastUncomp = -1;
    int taken = 0;
    QStringList blockIds;
    std::vector<VaultMessageRow> sliceMsgs;
    qint64 fbStart = 0;
    qint64 fbEnd = 0;

    for (int i = 0; i < olderEnd; ++i) {
        const auto& r = msgs[static_cast<size_t>(i)];
        if (r.kompBlockId.isEmpty()) {
            if (firstUncomp < 0) firstUncomp = i;
            lastUncomp = i;
            ++taken;
            sliceMsgs.push_back(r);
            if (!r.blockId.isEmpty() && !blockIds.contains(r.blockId)) blockIds.push_back(r.blockId);
            if (fbStart == 0 || r.createdAt < fbStart) fbStart = r.createdAt;
            if (r.createdAt > fbEnd) fbEnd = r.createdAt;
            if (taken >= m_chunkSize) break;
        } else if (firstUncomp >= 0) {
            break;
        }
    }

    if (firstUncomp < 0 || taken <= 0 || blockIds.isEmpty()) {
        m_statusBanner = QStringLiteral("✅ Kapitel-Inhaltsverzeichnis ist bereits auf dem neuesten Stand (%1 komp_blocks).").arg(m_summaryBlocks.size());
        emit statusChanged();
        return;
    }

    MemoryDigestInput in;
    in.firstMsgNr = sliceMsgs.front().indexNr > 0 ? sliceMsgs.front().indexNr : (firstUncomp + 1);
    in.lastMsgNr = sliceMsgs.back().indexNr > 0 ? sliceMsgs.back().indexNr : (lastUncomp + 1);
    in.currentRelationshipProfile = m_vault->loadChatRelationshipProfile(convId);
    in.messages = std::move(sliceMsgs);

    m_busy = true;
    m_statusBanner = QStringLiteral("🗜️ Verdichte Msg #%1–#%2 zu semantischem Kapitel-Block (%3)…")
        .arg(in.firstMsgNr).arg(in.lastMsgNr).arg(caretakerModelLabel());
    emit statusChanged();

    m_curator->summarizeMessagesBlock(in,
        [this, convId, blockIds, fbStart, fbEnd, firstNr = in.firstMsgNr, lastNr = in.lastMsgNr](const MemoryDigestResult& res) {
            m_busy = false;
            if (!m_vault || convId.isEmpty()) return;
            m_vault->createKompBlockFromBlocks(convId, res.summaryText, blockIds, fbStart, fbEnd);
            if (!res.updatedProfile.isEmpty()) {
                m_vault->saveChatRelationshipProfile(convId, res.updatedProfile);
            }
            if (m_activeConvId == convId) reloadForActiveConversation();

            m_statusBanner = QStringLiteral("✅ Kapitel Msg #%1–#%2 ins Inhaltsverzeichnis aufgenommen (%3 · jetzt %4 Blöcke).")
                .arg(firstNr).arg(lastNr).arg(res.modelLabel).arg(m_summaryBlocks.size());
            emit statusChanged();
            emit compressionCompleted();

            const QVariantMap nextPrev = previewCompression();
            if (m_activeConvId == convId
                && nextPrev.value(QStringLiteral("canCompress")).toBool()
                && nextPrev.value(QStringLiteral("count")).toInt() >= m_chunkSize) {
                compressNow();
                return;
            }
            if (m_autoSuperCompress && static_cast<int>(m_summaryBlocks.size()) >= m_maxSummaryBlocks && m_summaryBlocks.size() >= 2) {
                superCompressBlocksNow();
            }
        });
}

void MxMemoryEngine::maybeAutoCompressAfterTurn() {
    if (!m_vault || m_activeConvId.isEmpty() || m_busy) return;

    const auto allRows = m_vault->loadMessages(m_activeConvId);
    std::vector<VaultMessageRow> uncomp;
    for (const auto& r : allRows) {
        if (r.role == QLatin1String("notice")) continue;
        if (r.kompBlockId.isEmpty()) uncomp.push_back(r);
    }
    const int uncompCount = static_cast<int>(uncomp.size());
    if (uncompCount < m_windowSize + m_chunkSize) {
        m_thermalCooldownTimer.stop();
        return;
    }

    const QString currentModel = m_ai ? m_ai->activeModelId() : QString();
    const bool sameConvAndModel = (m_cacheWarmConvId == m_activeConvId)
        && (m_cacheWarmModelKey.isEmpty() || currentModel.isEmpty() || m_cacheWarmModelKey == currentModel);
    const bool lastTurnHadRealCache = sameConvAndModel && (m_lastCachedInputTokens > 0);

    qint64 overflowChars = 0;
    const int overflowEnd = std::max(0, uncompCount - m_windowSize);
    for (int i = 0; i < overflowEnd; ++i) {
        overflowChars += uncomp[static_cast<size_t>(i)].content.size();
    }
    const bool costGuardTriggered =
        !lastTurnHadRealCache
        || uncompCount >= (m_windowSize + m_chunkSize * 2)
        || overflowChars > 24000;

    if (cacheWarm() && !costGuardTriggered) {
        const int waitMs = std::max(1500, m_cacheSecondsLeft * 1000 + 600);
        m_thermalCooldownTimer.start(waitMs);
        return;
    }
    m_thermalCooldownTimer.stop();
    compressNow();
}

QString MxMemoryEngine::buildArchiveRecallContext(
    const std::vector<VaultMessageRow>& /*allWithoutPendingAssistant*/,
    const QString& /*userPrompt*/) const {
    return {};
}

} // namespace mx
