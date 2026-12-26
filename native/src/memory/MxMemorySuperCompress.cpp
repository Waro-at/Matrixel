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

} // namespace mx
