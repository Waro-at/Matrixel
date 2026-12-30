#pragma once

#include <QObject>
#include <QString>
#include <atomic>

namespace mx {

class MxHardwareProfile : public QObject {
    Q_OBJECT
    Q_PROPERTY(int tierIndex READ tierIndex NOTIFY hardwareTierChanged)
    Q_PROPERTY(int detectedTierIndex READ detectedTierIndex CONSTANT)
    Q_PROPERTY(QString tier READ tier NOTIFY hardwareTierChanged)
    Q_PROPERTY(QString summary READ summary NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool isPiOrLowPower READ isPiOrLowPower NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool enableGlowShaders READ enableGlowShaders NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool enableLiveBlur READ enableLiveBlur NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool enableStaticBlur READ enableStaticBlur NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool enableHiDpiPatterns READ enableHiDpiPatterns NOTIFY hardwareTierChanged)
    Q_PROPERTY(QString textRenderType READ textRenderType NOTIFY hardwareTierChanged)
    Q_PROPERTY(int textRenderTypeCode READ textRenderTypeCode NOTIFY hardwareTierChanged)
    Q_PROPERTY(qreal motionScale READ motionScale NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool allowHeavyBlur READ enableLiveBlur NOTIFY hardwareTierChanged)
    Q_PROPERTY(bool allowGlow READ enableGlowShaders NOTIFY hardwareTierChanged)
    Q_PROPERTY(int maxBlurRadius READ maxBlurRadius NOTIFY hardwareTierChanged)

public:
    explicit MxHardwareProfile(QObject* parent = nullptr);
    explicit MxHardwareProfile(bool autoProbe, QObject* parent = nullptr);

    int tierIndex() const { return m_tierIndex.load(std::memory_order_relaxed); }
    int detectedTierIndex() const { return m_detectedTierIndex; }
    QString tier() const { return m_tier; }
    QString summary() const { return m_summary; }
    bool isPiOrLowPower() const { return tierIndex() == 0; }
    bool enableGlowShaders() const { return m_enableGlowShaders; }
    bool enableLiveBlur() const { return m_enableLiveBlur; }
    bool enableStaticBlur() const { return tierIndex() == 1; }
    bool enableHiDpiPatterns() const { return m_enableHiDpiPatterns.load(std::memory_order_relaxed); }
    QString textRenderType() const { return m_textRenderType; }
    int textRenderTypeCode() const { return tierIndex() == 2 ? 2 : 0; }
    qreal motionScale() const { return m_motionScale; }
    int maxBlurRadius() const { return m_maxBlurRadius; }

    Q_INVOKABLE int clampBlur(int requestedBlur) const;
    Q_INVOKABLE void setTierOverride(int tier); // -1 = Auto, 0 = Pi 4 Eco, 1 = Balanced, 2 = Vulkan Ultra

signals:
    void hardwareTierChanged();

private:
    void probeSystem();
    void applyTierConfig(int targetTier, bool isManualOverride);

    int m_detectedTierIndex {1};
    std::atomic<int> m_tierIndex {1};
    QString m_hwLabel;
    QString m_gpuTag;
    qint64 m_memTotalMb {8192};

    QString m_tier {QStringLiteral("tier1-standard")};
    QString m_summary;
    bool m_enableGlowShaders {false};
    bool m_enableLiveBlur {false};
    std::atomic<bool> m_enableHiDpiPatterns {false};
    QString m_textRenderType {QStringLiteral("native")};
    qreal m_motionScale {1.0};
    int m_maxBlurRadius {14};
};

} // namespace mx
