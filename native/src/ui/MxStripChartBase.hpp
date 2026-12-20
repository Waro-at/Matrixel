#pragma once

#include <QQuickItem>
#include <QString>
#include <QVariantList>
#include <cmath>

namespace mx {

/**
 * Zentrale C++20-Grundklasse für JEDES Laufband-Säulendiagramm im KI-OS ("Strip-Chart"):
 *  - Wiederverwendbar für KI-Rucksack (Tokens), VRAM/GPU-Puls, RAM/CPU, Orchester-Latenz & Mini-SDK
 *  - Deterministisches Rechts-nach-Links-Laufband auf festen Spurplätzen (miniSlots / detailSlots)
 *  - Kein Doppel-Endbalken: Live-Vorschau erscheint rechts NUR wenn hasPending == true
 *  - Echte C++20-Pixelhöhen mit Auto-Zoom auf die aktuelle Spur-Spitze + Ampelstufen (normal/warn/crit)
 */
class MxStripChartBase : public QQuickItem {
    Q_OBJECT
    Q_PROPERTY(QVariantList samples READ samples WRITE setSamples NOTIFY chartChanged)
    Q_PROPERTY(QVariantList breakdownRows READ breakdownRows WRITE setBreakdownRows NOTIFY breakdownChanged)
    Q_PROPERTY(double limitValue READ limitValue WRITE setLimitValue NOTIFY chartChanged)
    Q_PROPERTY(double currentValue READ currentValue WRITE setCurrentValue NOTIFY chartChanged)
    Q_PROPERTY(bool hasPending READ hasPending WRITE setHasPending NOTIFY chartChanged)
    Q_PROPERTY(double pendingValue READ pendingValue WRITE setPendingValue NOTIFY chartChanged)
    Q_PROPERTY(QString pendingLabel READ pendingLabel WRITE setPendingLabel NOTIFY chartChanged)
    Q_PROPERTY(QString unitSuffix READ unitSuffix WRITE setUnitSuffix NOTIFY chartChanged)
    Q_PROPERTY(QString iconShape READ iconShape WRITE setIconShape NOTIFY metaChanged)
    Q_PROPERTY(QString titleText READ titleText WRITE setTitleText NOTIFY metaChanged)
    Q_PROPERTY(QString subtitleText READ subtitleText WRITE setSubtitleText NOTIFY metaChanged)
    Q_PROPERTY(QString tooltipText READ tooltipText WRITE setTooltipText NOTIFY metaChanged)
    Q_PROPERTY(int miniSlots READ miniSlots WRITE setMiniSlots NOTIFY chartChanged)
    Q_PROPERTY(int detailSlots READ detailSlots WRITE setDetailSlots NOTIFY chartChanged)
    Q_PROPERTY(int miniTrackHeightPx READ miniTrackHeightPx WRITE setMiniTrackHeightPx NOTIFY chartChanged)
    Q_PROPERTY(int detailTrackHeightPx READ detailTrackHeightPx WRITE setDetailTrackHeightPx NOTIFY chartChanged)
    Q_PROPERTY(double warnPercent READ warnPercent WRITE setWarnPercent NOTIFY chartChanged)
    Q_PROPERTY(double critPercent READ critPercent WRITE setCritPercent NOTIFY chartChanged)
    Q_PROPERTY(double minPeakFloor READ minPeakFloor WRITE setMinPeakFloor NOTIFY chartChanged)

    // Berechnete Ausgaben für QML (0 Rechenlogik im View nötig!)
    Q_PROPERTY(QVariantList miniTrackBars READ miniTrackBars NOTIFY chartChanged)
    Q_PROPERTY(QVariantList detailTrackBars READ detailTrackBars NOTIFY chartChanged)
    Q_PROPERTY(int realSampleCount READ realSampleCount NOTIFY chartChanged)
    Q_PROPERTY(double exactPercent READ exactPercent NOTIFY chartChanged)
    Q_PROPERTY(QString percentBadge READ percentBadge NOTIFY chartChanged)
    Q_PROPERTY(QString formattedCurrent READ formattedCurrent NOTIFY chartChanged)
    Q_PROPERTY(QString formattedLimit READ formattedLimit NOTIFY chartChanged)
    Q_PROPERTY(QString formattedPeak READ formattedPeak NOTIFY chartChanged)
    Q_PROPERTY(QString severityLevel READ severityLevel NOTIFY chartChanged)

public:
    explicit MxStripChartBase(QQuickItem* parent = nullptr);

    QVariantList samples() const { return m_samples; }
    void setSamples(const QVariantList& list);

    QVariantList breakdownRows() const { return m_breakdownRows; }
    void setBreakdownRows(const QVariantList& rows);

    double limitValue() const { return m_limitValue; }
    void setLimitValue(double v);

    double currentValue() const { return m_currentValue; }
    void setCurrentValue(double v);

    bool hasPending() const { return m_hasPending; }
    void setHasPending(bool on);

    double pendingValue() const { return m_pendingValue; }
    void setPendingValue(double v);

    QString pendingLabel() const { return m_pendingLabel; }
    void setPendingLabel(const QString& s);

    QString unitSuffix() const { return m_unitSuffix; }
    void setUnitSuffix(const QString& s);

    QString iconShape() const { return m_iconShape; }
    void setIconShape(const QString& s);

    QString titleText() const { return m_titleText; }
    void setTitleText(const QString& s);

    QString subtitleText() const { return m_subtitleText; }
    void setSubtitleText(const QString& s);

    QString tooltipText() const { return m_tooltipText; }
    void setTooltipText(const QString& s);

    int miniSlots() const { return m_miniSlots; }
    void setMiniSlots(int n);

    int detailSlots() const { return m_detailSlots; }
    void setDetailSlots(int n);

    int miniTrackHeightPx() const { return m_miniTrackHeightPx; }
    void setMiniTrackHeightPx(int px);

    int detailTrackHeightPx() const { return m_detailTrackHeightPx; }
    void setDetailTrackHeightPx(int px);

    double warnPercent() const { return m_warnPercent; }
    void setWarnPercent(double p);

    double critPercent() const { return m_critPercent; }
    void setCritPercent(double p);

    double minPeakFloor() const { return m_minPeakFloor; }
    void setMinPeakFloor(double f);

    QVariantList miniTrackBars() const { return m_miniTrackBars; }
    QVariantList detailTrackBars() const { return m_detailTrackBars; }
    int realSampleCount() const { return static_cast<int>(m_samples.size()); }
    double exactPercent() const { return m_exactPercent; }
    QString percentBadge() const { return m_percentBadge; }
    QString formattedCurrent() const { return formatCompactValue(effectiveHeadlineValue()); }
    QString formattedLimit() const { return formatCompactValue(m_limitValue); }
    QString formattedPeak() const { return formatCompactValue(m_detailPeak); }
    QString severityLevel() const;

    // Imperative Live-Telemetrie-API (z.B. für GPU/RAM/Netzwerk-Timer im Sekundentakt)
    Q_INVOKABLE void pushSample(double value, const QString& label = QString(), int maxKeep = 64);
    Q_INVOKABLE void clearSamples();
    Q_INVOKABLE QString formatValue(double v) const { return formatCompactValue(v); }

signals:
    void chartChanged();
    void breakdownChanged();
    void metaChanged();

private:
    struct NormalizedPoint {
        double value {0.0};
        double pct {0.0};
        QString label;
        bool isPending {false};
    };

    double effectiveHeadlineValue() const;
    void rebuildTracks();
    static QString formatCompactValue(double n);
    QString classifyPct(double pct, bool isPending, bool isEmpty) const;

    QVariantList m_samples;
    QVariantList m_breakdownRows;
    QVariantList m_miniTrackBars;
    QVariantList m_detailTrackBars;

    double m_limitValue {128000.0};
    double m_currentValue {0.0};
    bool m_hasPending {false};
    double m_pendingValue {0.0};
    QString m_pendingLabel {QStringLiteral("+")};
    QString m_unitSuffix {QStringLiteral("Tok.")};
    QString m_iconShape {QStringLiteral("backpack")};
    QString m_titleText;
    QString m_subtitleText;
    QString m_tooltipText;

    int m_miniSlots {12};
    int m_detailSlots {24};
    int m_miniTrackHeightPx {12};
    int m_detailTrackHeightPx {46};
    double m_warnPercent {60.0};
    double m_critPercent {85.0};
    double m_minPeakFloor {6000.0};

    double m_exactPercent {0.0};
    double m_detailPeak {6000.0};
    QString m_percentBadge {QStringLiteral("0")};
};

} // namespace mx
