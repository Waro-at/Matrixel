#pragma once

#include <QObject>
#include <QString>
#include <QTimer>
#include <cstdint>

namespace mx {

/**
 * 0-ms C++20 Hardware- & QtDBus-Systemcockpit (Audio, Netzwerk, PowerProfiles,
 * Kernel-/GPU-Telemetrie, Tailscale-Interface & natives UDP Wake-on-LAN).
 */
class MxSystemCockpit : public QObject {
    Q_OBJECT
    Q_PROPERTY(int cpuPercent READ cpuPercent NOTIFY telemetryChanged)
    Q_PROPERTY(int cpuCores READ cpuCores CONSTANT)
    Q_PROPERTY(double ramUsedGb READ ramUsedGb NOTIFY telemetryChanged)
    Q_PROPERTY(double ramTotalGb READ ramTotalGb NOTIFY telemetryChanged)
    Q_PROPERTY(int ramPercent READ ramPercent NOTIFY telemetryChanged)

    Q_PROPERTY(QString gpuLabel READ gpuLabel CONSTANT)
    Q_PROPERTY(int gpuPercent READ gpuPercent NOTIFY telemetryChanged)
    Q_PROPERTY(double vramUsedGb READ vramUsedGb NOTIFY telemetryChanged)
    Q_PROPERTY(double vramTotalGb READ vramTotalGb NOTIFY telemetryChanged)
    Q_PROPERTY(int gpuTempC READ gpuTempC NOTIFY telemetryChanged)

    Q_PROPERTY(QString networkStatus READ networkStatus NOTIFY dbusStateChanged)
    Q_PROPERTY(QString powerProfile READ powerProfile NOTIFY dbusStateChanged)
    Q_PROPERTY(QString kernelLabel READ kernelLabel CONSTANT)
    Q_PROPERTY(QString tailscaleIp READ tailscaleIp NOTIFY networkProbeChanged)
    Q_PROPERTY(bool piLanOnline READ piLanOnline NOTIFY networkProbeChanged)
    Q_PROPERTY(bool piTailscaleOnline READ piTailscaleOnline NOTIFY networkProbeChanged)

    Q_PROPERTY(int audioVolume READ audioVolume NOTIFY audioChanged)
    Q_PROPERTY(bool audioMuted READ audioMuted NOTIFY audioChanged)
    Q_PROPERTY(QString lastActionStatus READ lastActionStatus NOTIFY actionStatusChanged)

public:
    explicit MxSystemCockpit(QObject* parent = nullptr);

    int cpuPercent() const { return m_cpuPercent; }
    int cpuCores() const { return m_cpuCores; }
    double ramUsedGb() const { return m_ramUsedGb; }
    double ramTotalGb() const { return m_ramTotalGb; }
    int ramPercent() const { return m_ramPercent; }

    QString gpuLabel() const { return m_gpuLabel; }
    int gpuPercent() const { return m_gpuPercent; }
    double vramUsedGb() const { return m_vramUsedGb; }
    double vramTotalGb() const { return m_vramTotalGb; }
    int gpuTempC() const { return m_gpuTempC; }

    QString networkStatus() const { return m_networkStatus; }
    QString powerProfile() const { return m_powerProfile; }
    QString kernelLabel() const { return m_kernelLabel; }
    QString tailscaleIp() const { return m_tailscaleIp; }
    bool piLanOnline() const { return m_piLanOnline; }
    bool piTailscaleOnline() const { return m_piTailscaleOnline; }

    int audioVolume() const { return m_audioVolume; }
    bool audioMuted() const { return m_audioMuted; }
    QString lastActionStatus() const { return m_lastActionStatus; }

    Q_INVOKABLE void setAudioVolume(int percent);
    Q_INVOKABLE void toggleAudioMute();
    Q_INVOKABLE void setPowerProfile(const QString& profile);
    Q_INVOKABLE void probeHeimPi();
    Q_INVOKABLE void sendWakeOnLan(const QString& macAddress, const QString& targetLabel);

signals:
    void telemetryChanged();
    void dbusStateChanged();
    void networkProbeChanged();
    void audioChanged();
    void actionStatusChanged();

private slots:
    void onDBusPropertiesChanged(const QString& interfaceName, const QVariantMap& changed, const QStringList& invalidated);

private:
    void discoverPrimaryGpuSysfs();
    void updateKernelTelemetry();
    void refreshDBusState();
    void refreshTailscaleInterface();
    void refreshAudioAsync();

    QTimer m_telemetryTimer;
    QTimer m_networkTimer;

    uint64_t m_prevCpuTotal {0};
    uint64_t m_prevCpuIdle {0};
    int m_cpuPercent {0};
    int m_cpuCores {1};
    double m_ramUsedGb {0.0};
    double m_ramTotalGb {0.0};
    int m_ramPercent {0};

    QString m_gpuDeviceDir;
    QString m_gpuTempFile;
    QString m_gpuLabel {QStringLiteral("Linux DRM GPU")};
    int m_gpuPercent {0};
    double m_vramUsedGb {0.0};
    double m_vramTotalGb {0.0};
    int m_gpuTempC {0};

    QString m_networkStatus {QStringLiteral("Prüfe D-Bus…")};
    QString m_powerProfile {QStringLiteral("balanced")};
    QString m_kernelLabel;
    QString m_tailscaleIp {QStringLiteral("offline")};
    bool m_piLanOnline {false};
    bool m_piTailscaleOnline {false};

    int m_audioVolume {100};
    bool m_audioMuted {false};
    QString m_lastActionStatus {QStringLiteral("QtDBus & Sysfs-Telemetrie aktiv (0 ms Direktzugriff)")};
};

} // namespace mx
