#include "ui/MxStripChartBase.hpp"

#include <QVariantMap>
#include <algorithm>
#include <vector>

namespace mx {

MxStripChartBase::MxStripChartBase(QQuickItem* parent)
    : QQuickItem(parent) {
    rebuildTracks();
}

void MxStripChartBase::setSamples(const QVariantList& list) {
    m_samples = list;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setBreakdownRows(const QVariantList& rows) {
    m_breakdownRows = rows;
    emit breakdownChanged();
}

void MxStripChartBase::setLimitValue(double v) {
    const double clamped = std::max(1.0, v);
    if (std::abs(m_limitValue - clamped) < 0.001) return;
    m_limitValue = clamped;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setCurrentValue(double v) {
    const double clamped = std::max(0.0, v);
    if (std::abs(m_currentValue - clamped) < 0.001) return;
    m_currentValue = clamped;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setHasPending(bool on) {
    if (m_hasPending == on) return;
    m_hasPending = on;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setPendingValue(double v) {
    const double clamped = std::max(0.0, v);
    if (std::abs(m_pendingValue - clamped) < 0.001) return;
    m_pendingValue = clamped;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setPendingLabel(const QString& s) {
    if (m_pendingLabel == s) return;
    m_pendingLabel = s;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setUnitSuffix(const QString& s) {
    if (m_unitSuffix == s) return;
    m_unitSuffix = s;
    emit chartChanged();
}

void MxStripChartBase::setIconShape(const QString& s) {
    if (m_iconShape == s) return;
    m_iconShape = s;
    emit metaChanged();
}

void MxStripChartBase::setTitleText(const QString& s) {
    if (m_titleText == s) return;
    m_titleText = s;
    emit metaChanged();
}

void MxStripChartBase::setSubtitleText(const QString& s) {
    if (m_subtitleText == s) return;
    m_subtitleText = s;
    emit metaChanged();
}

void MxStripChartBase::setTooltipText(const QString& s) {
    if (m_tooltipText == s) return;
    m_tooltipText = s;
    emit metaChanged();
}

void MxStripChartBase::setMiniSlots(int n) {
    const int c = std::clamp(n, 4, 32);
    if (m_miniSlots == c) return;
    m_miniSlots = c;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setDetailSlots(int n) {
    const int c = std::clamp(n, 6, 64);
    if (m_detailSlots == c) return;
    m_detailSlots = c;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setMiniTrackHeightPx(int px) {
    const int c = std::clamp(px, 8, 32);
    if (m_miniTrackHeightPx == c) return;
    m_miniTrackHeightPx = c;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setDetailTrackHeightPx(int px) {
    const int c = std::clamp(px, 24, 120);
    if (m_detailTrackHeightPx == c) return;
    m_detailTrackHeightPx = c;
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setWarnPercent(double p) {
    m_warnPercent = std::clamp(p, 1.0, 99.0);
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setCritPercent(double p) {
    m_critPercent = std::clamp(p, m_warnPercent, 100.0);
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::setMinPeakFloor(double f) {
    m_minPeakFloor = std::max(1.0, f);
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::pushSample(double value, const QString& label, int maxKeep) {
    m_samples.push_back(QVariantMap{
        {QStringLiteral("value"), std::max(0.0, value)},
        {QStringLiteral("label"), label}
    });
    const int keep = std::clamp(maxKeep, 4, 256);
    while (m_samples.size() > keep) {
        m_samples.removeFirst();
    }
    m_currentValue = std::max(0.0, value);
    rebuildTracks();
    emit chartChanged();
}

void MxStripChartBase::clearSamples() {
    m_samples.clear();
    rebuildTracks();
    emit chartChanged();
}

double MxStripChartBase::effectiveHeadlineValue() const {
    if (m_hasPending && m_pendingValue > 0.0) return m_pendingValue;
    if (m_currentValue > 0.0) return m_currentValue;
    if (!m_samples.isEmpty()) {
        const QVariant& last = m_samples.back();
        if (last.typeId() == QMetaType::QVariantMap) {
            const QVariantMap m = last.toMap();
            return m.contains(QStringLiteral("value"))
                ? m.value(QStringLiteral("value")).toDouble()
                : m.value(QStringLiteral("tokens")).toDouble();
        }
        return last.toDouble();
    }
    return 0.0;
}

QString MxStripChartBase::severityLevel() const {
    if (m_exactPercent >= m_critPercent) return QStringLiteral("crit");
    if (m_exactPercent >= m_warnPercent) return QStringLiteral("warn");
    return QStringLiteral("normal");
}

QString MxStripChartBase::classifyPct(double pct, bool isPending, bool isEmpty) const {
    if (isEmpty) return QStringLiteral("empty");
    if (pct >= m_critPercent) return QStringLiteral("crit");
    if (pct >= m_warnPercent) return QStringLiteral("warn");
    if (isPending) return QStringLiteral("pending");
    return QStringLiteral("normal");
}

QString MxStripChartBase::formatCompactValue(double n) {
    const double v = std::max(0.0, n);
    if (v >= 995000.0) return QString::number(v / 1048576.0, 'f', 1) + QStringLiteral("M");
    if (v >= 10000.0) return QString::number(std::round(v / 1000.0), 'f', 0) + QStringLiteral("k");
    if (v >= 1000.0) return QString::number(v / 1000.0, 'f', 1) + QStringLiteral("k");
    return QString::number(std::round(v), 'f', 0);
}

void MxStripChartBase::rebuildTracks() {
    const double lim = std::max(1.0, m_limitValue);
    std::vector<NormalizedPoint> series;
    series.reserve(static_cast<size_t>(m_samples.size()) + 2);

    int idx = 0;
    for (const QVariant& item : m_samples) {
        ++idx;
        double val = 0.0;
        QString lbl = QStringLiteral("#") + QString::number(idx);
        if (item.typeId() == QMetaType::QVariantMap) {
            const QVariantMap m = item.toMap();
            val = m.contains(QStringLiteral("value"))
                ? m.value(QStringLiteral("value")).toDouble()
                : m.value(QStringLiteral("tokens")).toDouble();
            if (m.contains(QStringLiteral("label"))) {
                lbl = m.value(QStringLiteral("label")).toString();
            } else if (m.contains(QStringLiteral("turn"))) {
                lbl = QStringLiteral("#") + QString::number(m.value(QStringLiteral("turn")).toInt());
            }
        } else {
            val = item.toDouble();
        }
        val = std::max(0.0, val);
        series.push_back(NormalizedPoint{val, (val / lim) * 100.0, lbl, false});
    }

    // Kein Doppel-Balken: Pending-Säule rechts NUR wenn aktiv (z.B. Entwurf/Anhang vorhanden)
    if (m_hasPending) {
        const double pv = std::max(0.0, m_pendingValue > 0.0 ? m_pendingValue : m_currentValue);
        series.push_back(NormalizedPoint{pv, (pv / lim) * 100.0, m_pendingLabel, true});
    } else if (series.empty() && m_currentValue > 0.0) {
        series.push_back(NormalizedPoint{m_currentValue, (m_currentValue / lim) * 100.0, QStringLiteral("#0"), false});
    }

    const double headline = effectiveHeadlineValue();
    m_exactPercent = (headline / lim) * 100.0;
    if (m_exactPercent > 0.0 && m_exactPercent < 1.0) {
        m_percentBadge = QStringLiteral("<1");
    } else {
        m_percentBadge = QString::number(std::clamp(static_cast<int>(std::round(m_exactPercent)), 0, 100));
    }

    auto calcPx = [](double val, double peak, int minPx, int maxPx) -> int {
        const double ratio = std::clamp(val / (std::max(1.0, peak) * 1.05), 0.0, 1.0);
        return static_cast<int>(std::round(minPx + ratio * (maxPx - minPx)));
    };

    // 1. Mini-Laufband (feste Spurplätze: neue Werte rechts, ältere rutschen nach links!)
    m_miniTrackBars.clear();
    const int total = static_cast<int>(series.size());
    const int miniStart = std::max(0, total - m_miniSlots);
    double miniPeak = m_minPeakFloor;
    for (int i = miniStart; i < total; ++i) {
        miniPeak = std::max(miniPeak, series[static_cast<size_t>(i)].value);
    }
    const int padCount = std::max(0, m_miniSlots - (total - miniStart));
    for (int p = 0; p < padCount; ++p) {
        m_miniTrackBars.push_back(QVariantMap{
            {QStringLiteral("isEmpty"), true},
            {QStringLiteral("isPending"), false},
            {QStringLiteral("isLatest"), false},
            {QStringLiteral("heightPx"), 2},
            {QStringLiteral("role"), QStringLiteral("empty")},
            {QStringLiteral("tooltip"), QString()}
        });
    }
    for (int i = miniStart; i < total; ++i) {
        const auto& pt = series[static_cast<size_t>(i)];
        const bool isLast = (i == total - 1);
        m_miniTrackBars.push_back(QVariantMap{
            {QStringLiteral("isEmpty"), false},
            {QStringLiteral("isPending"), pt.isPending},
            {QStringLiteral("isLatest"), isLast},
            {QStringLiteral("heightPx"), calcPx(pt.value, miniPeak, 3, m_miniTrackHeightPx)},
            {QStringLiteral("role"), classifyPct(pt.pct, pt.isPending, false)},
            {QStringLiteral("tooltip"), pt.label + QStringLiteral(": ~") + formatCompactValue(pt.value)}
        });
    }

    // 2. Detail-Laufband fürs Popover
    m_detailTrackBars.clear();
    const int detStart = std::max(0, total - m_detailSlots);
    m_detailPeak = m_minPeakFloor;
    for (int i = detStart; i < total; ++i) {
        m_detailPeak = std::max(m_detailPeak, series[static_cast<size_t>(i)].value);
    }
    for (int i = detStart; i < total; ++i) {
        const auto& pt = series[static_cast<size_t>(i)];
        const bool isLast = (i == total - 1);
        m_detailTrackBars.push_back(QVariantMap{
            {QStringLiteral("isEmpty"), false},
            {QStringLiteral("isPending"), pt.isPending},
            {QStringLiteral("isLatest"), isLast},
            {QStringLiteral("heightPx"), calcPx(pt.value, m_detailPeak, 5, m_detailTrackHeightPx)},
            {QStringLiteral("role"), classifyPct(pt.pct, pt.isPending, false)},
            {QStringLiteral("label"), pt.label},
            {QStringLiteral("formatted"), formatCompactValue(pt.value)},
            {QStringLiteral("pctLabel"), QString::number(std::max(1, static_cast<int>(std::round(pt.pct)))) + QStringLiteral("%")}
        });
    }
}

} // namespace mx
