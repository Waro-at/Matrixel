#include <QRegularExpression>
#include <QSet>
#include <algorithm>
#include "memory/MxMemoryEngine.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>

namespace mx {

void MxMemoryEngine::setAutoSuperCompress(bool on) {
    if (m_autoSuperCompress == on) return;
    m_autoSuperCompress = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.autoSuperCompress"), on ? QStringLiteral("1") : QStringLiteral("0"));
    emit settingsChanged();
}

void MxMemoryEngine::setMaxSummaryBlocks(int v) {
    const int c = std::clamp(v, 4, 40);
    if (m_maxSummaryBlocks == c) return;
    m_maxSummaryBlocks = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.maxSummaryBlocks"), QString::number(c));
    emit settingsChanged();
}

void MxMemoryEngine::setSuperCompressBatch(int v) {
    const int c = std::clamp(v, 2, 10);
    if (m_superCompressBatch == c) return;
    m_superCompressBatch = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.superCompressBatch"), QString::number(c));
    emit settingsChanged();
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
    if (!m_vault || m_activeConvId.isEmpty()) return;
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
        QString s = bm.value(QStringLiteral("summary")).toString().trimmed();
        if (s.size() > 340) s = s.left(337) + QStringLiteral("…");
        parts.push_back(QStringLiteral("• [%1]: %2").arg(bm.value(QStringLiteral("rangeLabel")).toString(), s));
    }

    const QString mergedText = QStringLiteral("Sammel-Epoche aus %1 älteren Blöcken:\n%2")
        .arg(take)
        .arg(parts.join(QLatin1Char('\n')));

    m_vault->mergeOldestKompBlocks(m_activeConvId, take, mergedText);
    reloadForActiveConversation();
    m_statusBanner = QStringLiteral("✅ %1 älteste komp_blocks zu 1 Sammel-Epoche (Msg %2–%3) zusammengefasst!")
                         .arg(take).arg(firstFrom).arg(lastTo);
    emit statusChanged();
}


void MxMemoryEngine::setArchiveRecallEnabled(bool on) {
    if (m_archiveRecallEnabled == on) return;
    m_archiveRecallEnabled = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.archiveRecall"), on ? QStringLiteral("1") : QStringLiteral("0"));
    m_statusBanner = on
        ? QStringLiteral("📖 Archiv-Zugriff (Tiefe Erinnerung) EIN: KI darf Original-Nachrichten zu den Inhaltsblöcken nachschlagen.")
        : QStringLiteral("📕 Archiv-Zugriff (Tiefe Erinnerung) AUS: KI sieht nur das kompakte Gedächtnis und die letzten Nachrichten.");
    emit settingsChanged();
    emit statusChanged();
}

QString MxMemoryEngine::queryArchiveSlice(
    const std::vector<VaultMessageRow>& allWithoutPendingAssistant,
    int fromIdx1,
    int toIdx1,
    const QString& query,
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
    const QString qLower = query.trimmed().toLower();

    QStringList lines;
    lines << QStringLiteral("\n=== [📖 ORIGINALVERLAUF AUS DEM GEDÄCHTNIS-ARCHIV (Msg #%1–#%2)] ===").arg(lo).arg(hi);
    int emitted = 0;
    const int capHits = std::max(1, maxHits);
    for (const auto& item : realMsgs) {
        if (item.msgNr < lo || item.msgNr > hi) continue;
        if (emitted >= capHits) break;
        const QString txt = item.row->content.trimmed();
        if (txt.isEmpty()) continue;
        QString snippet = txt;
        if (!qLower.isEmpty()) {
            const int pos = txt.toLower().indexOf(qLower);
            if (pos < 0 && (hi - lo) > 6) continue;
            if (pos >= 0 && txt.size() > 2400) {
                const int start = std::max(0, pos - 700);
                snippet = (start > 0 ? QStringLiteral("… ") : QString())
                        + txt.mid(start, 2300)
                        + (start + 2300 < txt.size() ? QStringLiteral(" …") : QString());
            }
        }
        if (snippet.size() > 2800) snippet = snippet.left(2800) + QStringLiteral(" …");
        const QString who = (item.row->role == QLatin1String("user")) ? QStringLiteral("Nutzer") : QStringLiteral("KI");
        lines << QStringLiteral("[Original #%1 · %2]: %3").arg(item.msgNr).arg(who, snippet);
        ++emitted;
    }
    if (emitted == 0) {
        for (const auto& item : realMsgs) {
            if (item.msgNr < lo || item.msgNr > hi) continue;
            const QString who = (item.row->role == QLatin1String("user")) ? QStringLiteral("Nutzer") : QStringLiteral("KI");
            lines << QStringLiteral("[Original #%1 · %2]: %3").arg(item.msgNr).arg(who, item.row->content.trimmed().left(2000));
            if (++emitted >= 4) break;
        }
    }
    return lines.join(QLatin1Char('\n'));
}

QString MxMemoryEngine::buildArchiveRecallContext(
    const std::vector<VaultMessageRow>& allWithoutPendingAssistant,
    const QString& userPrompt) const {
    if (!m_archiveRecallEnabled) return {};
    static const QRegularExpression numRx(
        QStringLiteral("(?:^|\\s)(?:#|Msg\\s*|Nachricht\\s*)(\\d{1,5})(?:\\s*[-–]\\s*(\\d{1,5}))?"),
        QRegularExpression::CaseInsensitiveOption);
    const auto m = numRx.match(userPrompt);
    if (!m.hasMatch()) return {};
    const int a = m.captured(1).toInt();
    const int b = m.captured(2).isEmpty() ? (a + 1) : m.captured(2).toInt();
    return queryArchiveSlice(allWithoutPendingAssistant, std::max(1, a - 1), b, QString(), 4);
}

} // namespace mx
