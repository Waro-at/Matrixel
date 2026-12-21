#pragma once

#include <QByteArray>
#include <QObject>
#include <QString>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxRootBroker : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool unlocked READ unlocked NOTIFY authChanged)
    Q_PROPERTY(int remainingSeconds READ remainingSeconds NOTIFY authChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY statusChanged)
    Q_PROPERTY(QString kernelRelease READ kernelRelease NOTIFY systemStateChanged)
    Q_PROPERTY(QString uptimeText READ uptimeText NOTIFY systemStateChanged)
    Q_PROPERTY(QString currentHostname READ currentHostname NOTIFY systemStateChanged)
    Q_PROPERTY(int currentSwappiness READ currentSwappiness NOTIFY systemStateChanged)
    Q_PROPERTY(int currentInotifyWatches READ currentInotifyWatches NOTIFY systemStateChanged)
    Q_PROPERTY(bool ufwActive READ ufwActive NOTIFY systemStateChanged)
    Q_PROPERTY(QVariantList managedServices READ managedServices NOTIFY systemStateChanged)
    Q_PROPERTY(QVariantList rootBackups READ rootBackups NOTIFY backupsChanged)

public:
    explicit MxRootBroker(QObject* parent = nullptr);
    ~MxRootBroker() override;

    bool unlocked() const { return !m_lockedPass.isEmpty() && m_remainingSec > 0; }
    int remainingSeconds() const { return m_remainingSec; }
    QString statusText() const { return m_statusText; }
    QString kernelRelease() const { return m_kernelRelease; }
    QString uptimeText() const { return m_uptimeText; }
    QString currentHostname() const { return m_hostname; }
    int currentSwappiness() const { return m_swappiness; }
    int currentInotifyWatches() const { return m_inotifyWatches; }
    bool ufwActive() const { return m_ufwActive; }
    QVariantList managedServices() const { return m_services; }
    QVariantList rootBackups() const { return m_backups; }

    Q_INVOKABLE bool unlockRoot(const QString& password, int durationMinutes = 10);
    Q_INVOKABLE void lockRootNow();
    Q_INVOKABLE void refreshSystemState();

    Q_INVOKABLE bool setSystemHostname(const QString& newHostname);
    Q_INVOKABLE bool setKernelSysctlInt(const QString& sysctlKey, int value);
    Q_INVOKABLE bool setSystemdServiceState(const QString& unitName, bool shouldRun, bool autostart);
    Q_INVOKABLE bool setUfwEnabled(bool enabled);
    Q_INVOKABLE bool restoreRootBackup(const QString& backupId);

signals:
    void authChanged();
    void statusChanged();
    void systemStateChanged();
    void backupsChanged();

private:
    static void secureZero(void* ptr, size_t len);
    static QString readTrimmedFile(const QString& path);
    static bool isSafeIdentifier(const QString& token);

    void wipePassword();
    QString backupDir() const;
    void loadBackupsIndex();
    QString createEtcBackup(const QString& targetPath, const QString& reason);
    bool runSudoCommand(const QStringList& args, QString* stdOut = nullptr, QString* stdErr = nullptr, int timeoutMs = 8000);
    bool writeRootFileAtomic(const QString& targetPath, const QByteArray& content, const QString& modeOctal, const QString& reason);

    QByteArray m_lockedPass;
    bool m_isMlocked {false};
    int m_remainingSec {0};
    QTimer m_tickTimer;

    QString m_statusText {QStringLiteral("🔒 Root-Tresor gesperrt (0 Bytes auf SSD · mlock bereit)")};
    QString m_kernelRelease;
    QString m_uptimeText;
    QString m_hostname;
    int m_swappiness {60};
    int m_inotifyWatches {65536};
    bool m_ufwActive {false};
    QVariantList m_services;
    QVariantList m_backups;
};

} // namespace mx
