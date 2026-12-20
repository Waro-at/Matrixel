#pragma once

#include <QObject>
#include <QString>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSqliteVault;
class MxSettingsEngine;
class MxNativeAiEngine;

class MxSystemVaultAndMigration : public QObject {
    Q_OBJECT
    Q_PROPERTY(int cpuTempC READ cpuTempC NOTIFY hardwareRefreshed)
    Q_PROPERTY(double ssdFreeGb READ ssdFreeGb NOTIFY hardwareRefreshed)
    Q_PROPERTY(double ssdTotalGb READ ssdTotalGb NOTIFY hardwareRefreshed)
    Q_PROPERTY(int ssdUsedPercent READ ssdUsedPercent NOTIFY hardwareRefreshed)
    Q_PROPERTY(bool airbagReady READ airbagReady NOTIFY hardwareRefreshed)
    Q_PROPERTY(QString airbagSummary READ airbagSummary NOTIFY hardwareRefreshed)

    Q_PROPERTY(QString lastVaultMessage READ lastVaultMessage NOTIFY statusUpdated)
    Q_PROPERTY(QString lastMigrationPath READ lastMigrationPath NOTIFY statusUpdated)
    Q_PROPERTY(QString lastMigrationSha256 READ lastMigrationSha256 NOTIFY statusUpdated)
    Q_PROPERTY(QVariantList availableBackups READ availableBackups NOTIFY statusUpdated)

public:
    explicit MxSystemVaultAndMigration(
        MxSqliteVault* vault,
        MxSettingsEngine* settings,
        MxNativeAiEngine* aiEngine,
        QObject* parent = nullptr);

    int cpuTempC() const { return m_cpuTempC; }
    double ssdFreeGb() const { return m_ssdFreeGb; }
    double ssdTotalGb() const { return m_ssdTotalGb; }
    int ssdUsedPercent() const { return m_ssdUsedPercent; }
    bool airbagReady() const { return m_airbagReady; }
    QString airbagSummary() const { return m_airbagSummary; }

    QString lastVaultMessage() const { return m_lastVaultMessage; }
    QString lastMigrationPath() const { return m_lastMigrationPath; }
    QString lastMigrationSha256() const { return m_lastMigrationSha256; }
    QVariantList availableBackups() const { return m_availableBackups; }

    Q_INVOKABLE void refreshHardwareAndBackups();

    // Passwort-verschlüsseltes Einstellungs-Backup (OpenSSL PBKDF2-SHA256 AES-256)
    Q_INVOKABLE QString exportEncryptedSettings(const QString& passphrase);
    Q_INVOKABLE bool importEncryptedSettings(const QString& filePath, const QString& passphrase);

    // Chat-JSON-Export & -Import + SQLite Snapshot
    Q_INVOKABLE QString exportAllChatsJson();
    Q_INVOKABLE int importChatsJson(const QString& filePath);
    Q_INVOKABLE QString createSqliteSnapshotNow();

    // 1-Klick Linux-Umzugspaket (.tar.gz + install-on-new-linux.sh + SHA256)
    Q_INVOKABLE QString createLinuxMigrationPackage();
    Q_INVOKABLE QVariantMap inspectMigrationArchive(const QString& filePath) const;

    // Rettungs-Airbag & Linux-Session-Power (QtDBus login1)
    Q_INVOKABLE QString triggerEmergencyAirbagBackupAndReset();
    Q_INVOKABLE QString restartMatrixelServerService();
    Q_INVOKABLE bool requestSystemRestart();
    Q_INVOKABLE bool requestSystemPowerOff();

signals:
    void hardwareRefreshed();
    void statusUpdated();

private:
    int readCpuThermalZoneC() const;
    static QString computeSha256File(const QString& path);

    MxSqliteVault* m_vault {nullptr};
    MxSettingsEngine* m_settings {nullptr};
    MxNativeAiEngine* m_ai {nullptr};

    int m_cpuTempC {42};
    double m_ssdFreeGb {0.0};
    double m_ssdTotalGb {0.0};
    int m_ssdUsedPercent {0};
    bool m_airbagReady {false};
    QString m_airbagSummary;

    QString m_lastVaultMessage {QStringLiteral("🛡️ Tresor, OpenSSL-Verschlüsselung & Linux-Umzug bereit.")};
    QString m_lastMigrationPath;
    QString m_lastMigrationSha256;
    QVariantList m_availableBackups;
};

} // namespace mx
