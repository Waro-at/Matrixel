#pragma once

#include "../../core/MxCoreSyncLock.hpp"
#include <QNetworkAccessManager>
#include <QObject>
#include <QString>
#include <QThread>
#include <QVariantList>
#include <atomic>

class MxCoreNativeSyncClient : public QObject {
    Q_OBJECT
public:
    explicit MxCoreNativeSyncClient(QObject* parent = nullptr);
    ~MxCoreNativeSyncClient() override;

    void configure(const QString& dbFilePath,
                   const QString& primaryUrl,
                   const QString& fallbackUrl,
                   const QString& activeUserId);

    void syncUserNow(bool forceFullSnapshot = false);
    bool isBusy() const { return m_busy.load(); }
    qint64 pendingOutboxCount() const;

    QString ampelState() const { return m_ampelState; }
    QString lastStatus() const { return m_lastStatus; }
    QString activeUserId() const { return m_activeUserId; }

    QVariantList fetchHubUsersDirectory();
    QVariantList fetchPendingInvites();
    bool sendInviteToUser(const QString& targetUserId,
                          const QString& targetKind = QStringLiteral("contact"),
                          const QString& targetId = QString(),
                          const QString& targetLabel = QString(),
                          const QString& role = QStringLiteral("editor"),
                          QString* errorOut = nullptr);
    bool respondToUserInvite(const QString& inviteId, bool accept, QString* errorOut = nullptr);

signals:
    void syncStatusChanged(const QString& ampel, const QString& message);
    void remoteRecordsApplied(qint64 count);
    void syncCycleFinished(bool ok, qint64 appliedCount);

private:
    QString resolveReachableHubUrl(QNetworkAccessManager& net, QString* cachedActiveHub = nullptr);
    bool syncSingleUserOnManager(QNetworkAccessManager& net,
                                 const QString& dbPath,
                                 const QString& hubBase,
                                 const QString& userId,
                                 qint64* appliedOut);
    static QByteArray httpJsonRequestOn(QNetworkAccessManager& net,
                                        const QString& method,
                                        const QString& fullUrl,
                                        const QByteArray& body = QByteArray(),
                                        int* httpCodeOut = nullptr,
                                        int timeoutMs = 12000);
    QByteArray httpJsonRequest(const QString& method,
                               const QString& fullUrl,
                               const QByteArray& body = QByteArray(),
                               int* httpCodeOut = nullptr,
                               int timeoutMs = 12000);
    void postAmpelThreadSafe(const QString& state, const QString& msg);
    void setAmpel(const QString& state, const QString& msg);

    QString m_dbPath;
    QString m_primaryUrl;
    QString m_fallbackUrl;
    QString m_activeHubUrl;
    QString m_activeUserId = QStringLiteral("walter");
    QString m_ampelState = QStringLiteral("off");
    QString m_lastStatus = QStringLiteral("Bereit");
    std::atomic<bool> m_busy{false};
    std::atomic<bool> m_shuttingDown{false};
    QThread* m_workerThread = nullptr;
    QNetworkAccessManager m_net;
    mx::core::MxSyncFileLock m_leaderLock;
};
