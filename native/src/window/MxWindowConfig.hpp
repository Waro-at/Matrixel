#pragma once

#include <QFileSystemWatcher>
#include <QObject>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxWindowConfig : public QObject {
    Q_OBJECT
    Q_PROPERTY(int beadHeight READ beadHeight NOTIFY configChanged)
    Q_PROPERTY(int beadGap READ beadGap NOTIFY configChanged)
    Q_PROPERTY(int topFrameOffset READ topFrameOffset NOTIFY configChanged)
    Q_PROPERTY(int beadMinWidth READ beadMinWidth NOTIFY configChanged)
    Q_PROPERTY(int beadTitleMinWidth READ beadTitleMinWidth NOTIFY configChanged)
    Q_PROPERTY(int beadBtnWidth READ beadBtnWidth NOTIFY configChanged)
    Q_PROPERTY(int beadBtnHeight READ beadBtnHeight NOTIFY configChanged)
    Q_PROPERTY(double calmIdleOpacity READ calmIdleOpacity NOTIFY configChanged)
    Q_PROPERTY(double disabledIconOpacity READ disabledIconOpacity NOTIFY configChanged)
    Q_PROPERTY(int contentPadding READ contentPadding NOTIFY configChanged)
    Q_PROPERTY(int dragThresholdPx READ dragThresholdPx NOTIFY configChanged)
    Q_PROPERTY(int animFastMs READ animFastMs NOTIFY configChanged)
    Q_PROPERTY(int tooltipDelayMs READ tooltipDelayMs NOTIFY configChanged)
    Q_PROPERTY(int edgePillRestThickness READ edgePillRestThickness NOTIFY configChanged)
    Q_PROPERTY(int edgePillRestLength READ edgePillRestLength NOTIFY configChanged)
    Q_PROPERTY(int edgePillExpandedThickness READ edgePillExpandedThickness NOTIFY configChanged)
    Q_PROPERTY(int edgePillExpandedLength READ edgePillExpandedLength NOTIFY configChanged)
    Q_PROPERTY(int edgeHitThickness READ edgeHitThickness NOTIFY configChanged)
    Q_PROPERTY(int stripLength READ stripLength NOTIFY configChanged)
    Q_PROPERTY(int stripThickness READ stripThickness NOTIFY configChanged)
    Q_PROPERTY(int stripHoverThickness READ stripHoverThickness NOTIFY configChanged)
    Q_PROPERTY(int wallSlotGap READ wallSlotGap NOTIFY configChanged)
    Q_PROPERTY(int wallMargin READ wallMargin NOTIFY configChanged)
    Q_PROPERTY(int columnCollapseWidth READ columnCollapseWidth NOTIFY configChanged)
    Q_PROPERTY(int columnMinWidth READ columnMinWidth NOTIFY configChanged)
    Q_PROPERTY(int sidebarCollapseWidth READ sidebarCollapseWidth NOTIFY configChanged)
    Q_PROPERTY(int sidebarMinWidth READ sidebarMinWidth NOTIFY configChanged)
    Q_PROPERTY(int sidebarMaxWidth READ sidebarMaxWidth NOTIFY configChanged)
    Q_PROPERTY(int splitterThickness READ splitterThickness NOTIFY configChanged)
    Q_PROPERTY(int gridBaseBlockW READ gridBaseBlockW NOTIFY configChanged)
    Q_PROPERTY(int gridBaseBlockH READ gridBaseBlockH NOTIFY configChanged)
    Q_PROPERTY(int gridMinBlockW READ gridMinBlockW NOTIFY configChanged)
    Q_PROPERTY(int gridMinBlockH READ gridMinBlockH NOTIFY configChanged)
    Q_PROPERTY(double rolloCollapseRatio READ rolloCollapseRatio NOTIFY configChanged)
    Q_PROPERTY(double rolloMinRatio READ rolloMinRatio NOTIFY configChanged)
    Q_PROPERTY(double rolloMaxRatio READ rolloMaxRatio NOTIFY configChanged)
    Q_PROPERTY(QVariantList rolloSnapPresets READ rolloSnapPresets NOTIFY configChanged)

public:
    explicit MxWindowConfig(QObject* parent = nullptr);

    int beadHeight() const { return valInt("beadHeight", 25); }
    int beadGap() const { return valInt("beadGap", 4); }
    int topFrameOffset() const { return beadHeight() + beadGap(); }
    int beadMinWidth() const { return valInt("beadMinWidth", 156); }
    int beadTitleMinWidth() const { return valInt("beadTitleMinWidth", 96); }
    int beadBtnWidth() const { return valInt("beadBtnWidth", 21); }
    int beadBtnHeight() const { return valInt("beadBtnHeight", 19); }
    double calmIdleOpacity() const { return valDouble("calmIdleOpacity", 0.64); }
    double disabledIconOpacity() const { return valDouble("disabledIconOpacity", 0.32); }
    int contentPadding() const { return valInt("contentPadding", 4); }
    int dragThresholdPx() const { return valInt("dragThresholdPx", 6); }
    int animFastMs() const { return valInt("animFastMs", 115); }
    int tooltipDelayMs() const { return valInt("tooltipDelayMs", 420); }
    int edgePillRestThickness() const { return valInt("edgePillRestThickness", 4); }
    int edgePillRestLength() const { return valInt("edgePillRestLength", 42); }
    int edgePillExpandedThickness() const { return valInt("edgePillExpandedThickness", 20); }
    int edgePillExpandedLength() const { return valInt("edgePillExpandedLength", 32); }
    int edgeHitThickness() const { return valInt("edgeHitThickness", 24); }
    int stripLength() const { return valInt("stripLength", 96); }
    int stripThickness() const { return valInt("stripThickness", 9); }
    int stripHoverThickness() const { return valInt("stripHoverThickness", 13); }
    int wallSlotGap() const { return valInt("wallSlotGap", 26); }
    int wallMargin() const { return valInt("wallMargin", 22); }
    int columnCollapseWidth() const { return valInt("columnCollapseWidth", 195); }
    int columnMinWidth() const { return valInt("columnMinWidth", 215); }
    int sidebarCollapseWidth() const { return valInt("sidebarCollapseWidth", 165); }
    int sidebarMinWidth() const { return valInt("sidebarMinWidth", 220); }
    int sidebarMaxWidth() const { return valInt("sidebarMaxWidth", 540); }
    int splitterThickness() const { return valInt("splitterThickness", 12); }
    int gridBaseBlockW() const { return valInt("gridBaseBlockW", 336); }
    int gridBaseBlockH() const { return valInt("gridBaseBlockH", 252); }
    int gridMinBlockW() const { return valInt("gridMinBlockW", 250); }
    int gridMinBlockH() const { return valInt("gridMinBlockH", 190); }
    double rolloCollapseRatio() const { return valDouble("rolloCollapseRatio", 0.16); }
    double rolloMinRatio() const { return valDouble("rolloMinRatio", 0.24); }
    double rolloMaxRatio() const { return valDouble("rolloMaxRatio", 0.92); }
    QVariantList rolloSnapPresets() const;
    QVariantMap presetMap(const QString& presetName) const;

    Q_INVOKABLE void reload();

signals:
    void configChanged();

private:
    int valInt(const char* key, int fallback) const;
    double valDouble(const char* key, double fallback) const;
    QStringList candidatePaths() const;

    QFileSystemWatcher m_watcher;
    QVariantMap m_cfg;
};

} // namespace mx
