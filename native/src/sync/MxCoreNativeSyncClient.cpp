#include "MxCoreNativeSyncClient.hpp"
#include "MxE2eeBlockCipher.hpp"
#include "../../core/MxCoreCrypto.hpp"
#include "../../core/MxCoreJson.hpp"
#include "../../core/MxCoreSyncEngine.hpp"
#include "../../core/MxSqlite3Api.hpp"

#include <QDateTime>
#include <QDir>
#include <QEventLoop>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QMetaObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QPointer>
#include <QTimer>
#include <QUrl>
#include <QUrlQuery>
#include <QUuid>

namespace {
QString normalizeBaseUrl(const QString& raw) {
    QString u = raw.trimmed();
    while (u.endsWith(QLatin1Char('/'))) u.chop(1);
    return u;
}

QJsonObject loadIdentityJson() {
    const QString path = QDir::homePath() + QStringLiteral("/.local/share/matrixel/user-identity-x25519.json");
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly)) return {};
    return QJsonDocument::fromJson(f.readAll()).object();
}
} // namespace

MxCoreNativeSyncClient::MxCoreNativeSyncClient(QObject* parent) : QObject(parent) {}

MxCoreNativeSyncClient::~MxCoreNativeSyncClient() {
    m_shuttingDown.store(true);
    if (m_workerThread) {
        if (m_workerThread->isRunning()) {
            m_workerThread->wait(3500);
        }
        delete m_workerThread;
        m_workerThread = nullptr;
    }
}

void MxCoreNativeSyncClient::configure(const QString& dbFilePath,
                                       const QString& primaryUrl,
                                       const QString& fallbackUrl,
                                       const QString& activeUserId) {
    m_dbPath = dbFilePath;
    m_primaryUrl = normalizeBaseUrl(primaryUrl);
    m_fallbackUrl = normalizeBaseUrl(fallbackUrl);
    m_activeUserId = activeUserId.trimmed().isEmpty() ? QStringLiteral("walter") : activeUserId.trimmed();
    m_activeHubUrl.clear();
    if (!m_dbPath.isEmpty()) {
        m_leaderLock.tryAcquire(
            mx::core::MxSyncFileLock::leaderLockPathForDb(m_dbPath.toStdString()),
            "matrixel-native");
    } else {
        m_leaderLock.release();
    }
}

void MxCoreNativeSyncClient::setAmpel(const QString& state, const QString& msg) {
    if (m_ampelState == state && m_lastStatus == msg) return;
    m_ampelState = state;
    m_lastStatus = msg;
    emit syncStatusChanged(m_ampelState, m_lastStatus);
}

void MxCoreNativeSyncClient::postAmpelThreadSafe(const QString& state, const QString& msg) {
    if (m_shuttingDown.load()) return;
    if (QThread::currentThread() == thread()) {
        setAmpel(state, msg);
        return;
    }
    QPointer<MxCoreNativeSyncClient> self(this);
    QMetaObject::invokeMethod(this, [self, state, msg]() {
        if (self && !self->m_shuttingDown.load()) {
            self->setAmpel(state, msg);
        }
    }, Qt::QueuedConnection);
}

qint64 MxCoreNativeSyncClient::pendingOutboxCount() const {
    if (m_dbPath.isEmpty()) return 0;
    mx::core::MxSqlDb db;
    if (!db.open(m_dbPath.toStdString())) return 0;
    return static_cast<qint64>(mx::core::MxCoreSyncEngine::pendingOutboxCount(db, m_activeUserId.toStdString()));
}

QByteArray MxCoreNativeSyncClient::httpJsonRequestOn(QNetworkAccessManager& net,
                                                     const QString& method,
                                                     const QString& fullUrl,
                                                     const QByteArray& body,
                                                     int* httpCodeOut,
                                                     int timeoutMs) {
    if (httpCodeOut) *httpCodeOut = 0;
    const int effMs = qBound(800, timeoutMs, 25000);
    QNetworkRequest req{QUrl(fullUrl)};
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    req.setTransferTimeout(effMs);

    QNetworkReply* reply = (method == QLatin1String("POST")) ? net.post(req, body) : net.get(req);
    QEventLoop loop;
    QTimer guard;
    guard.setSingleShot(true);
    QObject::connect(&guard, &QTimer::timeout, &loop, &QEventLoop::quit);
    QObject::connect(reply, &QNetworkReply::finished, &loop, &QEventLoop::quit);
    guard.start(effMs + 400);
    loop.exec();

    if (!reply->isFinished()) reply->abort();
    const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
    if (httpCodeOut) *httpCodeOut = status;
    const QByteArray payload = (reply->error() == QNetworkReply::NoError || status >= 400)
                                   ? reply->readAll()
                                   : QByteArray();
    delete reply;
    return payload;
}

QByteArray MxCoreNativeSyncClient::httpJsonRequest(const QString& method,
                                                   const QString& fullUrl,
                                                   const QByteArray& body,
                                                   int* httpCodeOut,
                                                   int timeoutMs) {
    return httpJsonRequestOn(m_net, method, fullUrl, body, httpCodeOut, timeoutMs);
}

QString MxCoreNativeSyncClient::resolveReachableHubUrl(QNetworkAccessManager& net, QString* cachedActiveHub) {
    QStringList candidates;
    const QString curActive = cachedActiveHub ? *cachedActiveHub : m_activeHubUrl;
    if (!curActive.isEmpty()) candidates << curActive;
    if (!m_primaryUrl.isEmpty() && !candidates.contains(m_primaryUrl)) candidates << m_primaryUrl;
    if (!m_fallbackUrl.isEmpty() && !candidates.contains(m_fallbackUrl)) candidates << m_fallbackUrl;

    for (const QString& base : candidates) {
        int code = 0;
        const QByteArray raw = httpJsonRequestOn(net,
                                                 QStringLiteral("GET"),
                                                 base + QStringLiteral("/api/home-sync/v3/status"),
                                                 {},
                                                 &code,
                                                 1500);
        if (code == 200 && !raw.isEmpty()) {
            if (cachedActiveHub) *cachedActiveHub = base;
            return base;
        }
    }
    if (cachedActiveHub) cachedActiveHub->clear();
    return {};
}

void MxCoreNativeSyncClient::syncUserNow(bool forceFullSnapshot) {
    if (m_dbPath.isEmpty()) {
        emit syncCycleFinished(false, 0);
        return;
    }
    if (m_primaryUrl.isEmpty() && m_fallbackUrl.isEmpty()) {
        setAmpel(QStringLiteral("off"), QStringLiteral("Kein Heim-Sync-Server konfiguriert."));
        emit syncCycleFinished(false, 0);
        return;
    }
    bool expected = false;
    if (!m_busy.compare_exchange_strong(expected, true)) {
        return;
    }
    if (m_workerThread) {
        if (m_workerThread->isRunning()) {
            m_busy.store(false);
            return;
        }
        delete m_workerThread;
        m_workerThread = nullptr;
    }

    const QString dbPathSnap = m_dbPath;
    const QString primarySnap = m_primaryUrl;
    const QString fallbackSnap = m_fallbackUrl;
    const QString cachedHubSnap = m_activeHubUrl;
    const QString userSnap = m_activeUserId;

    setAmpel(QStringLiteral("yellow"),
             QStringLiteral("Synchronisiere Benutzer %1 mit 1-TB-Pi …").arg(userSnap));

    QPointer<MxCoreNativeSyncClient> self(this);
    m_workerThread = QThread::create([this, self, dbPathSnap, primarySnap, fallbackSnap, cachedHubSnap, userSnap, forceFullSnapshot]() {
        mx::core::MxSyncFileLock runLock;
        const std::string runLockPath = mx::core::MxSyncFileLock::runLockPathForDb(dbPathSnap.toStdString());
        if (!runLock.tryAcquire(runLockPath, "matrixel-native-run")) {
            postAmpelThreadSafe(QStringLiteral("yellow"), QStringLiteral("Sync läuft bereits im Partner-Prozess …"));
            m_busy.store(false);
            if (self && !self->m_shuttingDown.load()) {
                QMetaObject::invokeMethod(self, [self]() {
                    if (self) emit self->syncCycleFinished(false, 0);
                }, Qt::QueuedConnection);
            }
            return;
        }

        QNetworkAccessManager workerNet;
        QStringList hubCandidates;
        if (!cachedHubSnap.isEmpty()) hubCandidates << cachedHubSnap;
        if (!primarySnap.isEmpty() && !hubCandidates.contains(primarySnap)) hubCandidates << primarySnap;
        if (!fallbackSnap.isEmpty() && !hubCandidates.contains(fallbackSnap)) hubCandidates << fallbackSnap;

        QString hubBase;
        for (const QString& base : hubCandidates) {
            if (m_shuttingDown.load()) break;
            int code = 0;
            const QByteArray raw = httpJsonRequestOn(workerNet,
                                                     QStringLiteral("GET"),
                                                     base + QStringLiteral("/api/home-sync/v3/status"),
                                                     {},
                                                     &code,
                                                     1500);
            if (code == 200 && !raw.isEmpty()) {
                hubBase = base;
                break;
            }
        }

        if (hubBase.isEmpty() || m_shuttingDown.load()) {
            m_busy.store(false);
            if (!m_shuttingDown.load()) {
                postAmpelThreadSafe(QStringLiteral("red"), QStringLiteral("1-TB-Pi / Tailscale momentan nicht erreichbar."));
                if (self) {
                    QMetaObject::invokeMethod(self, [self]() {
                        if (self) {
                            self->m_activeHubUrl.clear();
                            emit self->syncCycleFinished(false, 0);
                        }
                    }, Qt::QueuedConnection);
                }
            }
            return;
        }

        {
            mx::core::MxSqlDb db;
            if (db.open(dbPathSnap.toStdString())) {
                auto st = db.prepare("SELECT user_id, handle, display_name, avatar_emoji, public_key_b64, updated_at_ms "
                                     "FROM users WHERE user_id = ?1 AND deleted_at_ms IS NULL;");
                if (st.valid()) {
                    st.bindText(1, userSnap.toStdString());
                    if (st.stepRow()) {
                        QJsonObject u;
                        u.insert(QStringLiteral("userId"), QString::fromStdString(st.colText(0)));
                        u.insert(QStringLiteral("handle"), QString::fromStdString(st.colText(1)));
                        u.insert(QStringLiteral("displayName"), QString::fromStdString(st.colText(2)));
                        u.insert(QStringLiteral("avatarEmoji"), QString::fromStdString(st.colText(3)));
                        u.insert(QStringLiteral("publicKeyB64"), QString::fromStdString(st.colText(4)));
                        u.insert(QStringLiteral("updatedAtMs"), static_cast<qint64>(st.colInt64(5)));
                        httpJsonRequestOn(workerNet,
                                          QStringLiteral("POST"),
                                          hubBase + QStringLiteral("/api/home-sync/v3/users/upsert"),
                                          QJsonDocument(u).toJson(QJsonDocument::Compact));
                    }
                }
                if (forceFullSnapshot) {
                    mx::core::MxCoreSyncEngine::enqueueFullUserSnapshot(db, userSnap.toStdString());
                }
            }
        }

        qint64 appliedCount = 0;
        const bool ok = syncSingleUserOnManager(workerNet, dbPathSnap, hubBase, userSnap, &appliedCount);
        qint64 rem = 0;
        if (ok) {
            mx::core::MxSqlDb dbRem;
            if (dbRem.open(dbPathSnap.toStdString())) {
                rem = static_cast<qint64>(mx::core::MxCoreSyncEngine::pendingOutboxCount(dbRem, userSnap.toStdString()));
            }
        }
        m_busy.store(false);

        if (self && !self->m_shuttingDown.load()) {
            QMetaObject::invokeMethod(self, [self, ok, rem, appliedCount, hubBase, userSnap]() {
                if (!self || self->m_shuttingDown.load()) return;
                self->m_activeHubUrl = hubBase;
                if (appliedCount > 0) {
                    emit self->remoteRecordsApplied(appliedCount);
                }
                if (ok) {
                    self->setAmpel(QStringLiteral("green"),
                                   rem > 0
                                       ? QStringLiteral("Synchronisiert (%1 Rest-Einträge)").arg(rem)
                                       : QStringLiteral("🍓 Synchron mit 1-TB-Pi (%1)").arg(userSnap));
                }
                emit self->syncCycleFinished(ok, appliedCount);
            }, Qt::QueuedConnection);
        }
    });
    m_workerThread->start();
}

bool MxCoreNativeSyncClient::syncSingleUserOnManager(QNetworkAccessManager& net,
                                                     const QString& dbPath,
                                                     const QString& hubBase,
                                                     const QString& userId,
                                                     qint64* appliedOut) {
    if (appliedOut) *appliedOut = 0;
    const QStringList keyList = mx::MxE2eeBlockCipher::loadLocalKeyCandidates(false);
    std::vector<std::string> candidates;
    for (const QString& k : keyList) {
        if (!k.trimmed().isEmpty()) candidates.push_back(k.trimmed().toStdString());
    }
    if (candidates.empty()) {
        postAmpelThreadSafe(QStringLiteral("yellow"), QStringLiteral("Bitte E2EE-Passwort in Einstellungen setzen."));
        return false;
    }
    int statusCode = 0;
    const QByteArray statusRaw = httpJsonRequestOn(
        net, QStringLiteral("GET"), hubBase + QStringLiteral("/api/home-sync/v3/status"), {}, &statusCode);
    if (statusCode != 200 || statusRaw.isEmpty()) {
        postAmpelThreadSafe(QStringLiteral("red"), QStringLiteral("1-TB-Pi Status nicht lesbar (HTTP %1).").arg(statusCode));
        return false;
    }
    const QJsonObject statusObj = QJsonDocument::fromJson(statusRaw).object();
    const int schemaVer = statusObj.value(QStringLiteral("schemaVersion"))
                              .toInt(statusObj.value(QStringLiteral("protocolVersion")).toInt(0));
    if (schemaVer < 4) {
        postAmpelThreadSafe(QStringLiteral("yellow"),
                            QStringLiteral("1-TB-Pi läuft noch auf Sync-Schema v%1 (benötigt v4).").arg(schemaVer));
        return false;
    }
    qint64 hubLastSeq = 0;
    qint64 hubRecordCount = 0;
    for (const QJsonValue& uv : statusObj.value(QStringLiteral("users")).toArray()) {
        const QJsonObject uo = uv.toObject();
        if (uo.value(QStringLiteral("userId")).toString() == userId) {
            hubLastSeq = static_cast<qint64>(uo.value(QStringLiteral("lastSeq")).toDouble(0));
            hubRecordCount = static_cast<qint64>(uo.value(QStringLiteral("recordCount")).toDouble(0));
            break;
        }
    }

    std::string primaryPass = candidates.front();
    {
        QUrl sealUrl(hubBase + QStringLiteral("/api/home-sync/v3/seals"));
        QUrlQuery sq;
        sq.addQueryItem(QStringLiteral("user_ids"), userId);
        sealUrl.setQuery(sq);
        int sealCode = 0;
        const QByteArray sealRaw = httpJsonRequestOn(net, QStringLiteral("GET"), sealUrl.toString(), {}, &sealCode);
        if (sealCode == 200 && !sealRaw.isEmpty()) {
            const QJsonObject sealsObj = QJsonDocument::fromJson(sealRaw).object().value(QStringLiteral("seals")).toObject();
            const QJsonObject mySeal = sealsObj.value(userId).toObject();
            const bool isSealed = mySeal.value(QStringLiteral("sealed")).toBool(false);
            const std::string canary = mySeal.value(QStringLiteral("canaryCipher")).toString().trimmed().toStdString();
            if (isSealed && !canary.empty()) {
                bool matched = false;
                for (const std::string& cand : candidates) {
                    if (mx::core::MxCoreCrypto::verifySealCanary(canary, cand)) {
                        primaryPass = cand;
                        matched = true;
                        break;
                    }
                }
                if (!matched) {
                    postAmpelThreadSafe(QStringLiteral("red"),
                                        QStringLiteral("E2EE-Passwort passt nicht zum Tresor-Siegel (%1) am 1-TB-Pi.").arg(userId));
                    return false;
                }
            } else if (!isSealed) {
                const std::string keyId = mx::core::MxCoreCrypto::computeKeyCheckId(primaryPass);
                const std::string newCanary = mx::core::MxCoreCrypto::createSealCanary(userId.toStdString(), keyId, primaryPass);
                if (!keyId.empty() && !newCanary.empty()) {
                    QJsonObject sealReq;
                    sealReq.insert(QStringLiteral("userId"), userId);
                    sealReq.insert(QStringLiteral("keyId"), QString::fromStdString(keyId));
                    sealReq.insert(QStringLiteral("canaryCipher"), QString::fromStdString(newCanary));
                    httpJsonRequestOn(net,
                                      QStringLiteral("POST"),
                                      hubBase + QStringLiteral("/api/home-sync/v3/seals"),
                                      QJsonDocument(sealReq).toJson(QJsonDocument::Compact));
                }
            }
        }
    }

    mx::core::MxSqlDb db;
    if (!db.open(dbPath.toStdString())) return false;
    const std::string uidStd = userId.toStdString();

    {
        const auto curWin = mx::core::MxCoreSyncEngine::currentPullWindow(db, uidStd);
        if (hubLastSeq < curWin.sinceSeq) {
            auto r1 = db.prepare("UPDATE users SET last_pulled_seq = 0 WHERE user_id = ?1;");
            r1.bindText(1, uidStd);
            r1.stepDone();
            auto r2 = db.prepare("DELETE FROM sync_pull_windows WHERE owner_user_id = ?1;");
            r2.bindText(1, uidStd);
            r2.stepDone();
        }
        if (hubRecordCount == 0 && hubLastSeq == 0) {
            const int64_t queued = mx::core::MxCoreSyncEngine::enqueueFullUserSnapshot(db, uidStd);
            if (queued > 0) {
                postAmpelThreadSafe(QStringLiteral("yellow"),
                                    QStringLiteral("Erst-Sync zum 1-TB-Pi: %1 Datensätze werden verschlüsselt übertragen …").arg(queued));
            }
        }
    }

    for (int guard = 0; guard < 650; ++guard) {
        if (m_shuttingDown.load()) return false;
        const auto batch = mx::core::MxCoreSyncEngine::buildPushBatch(
            db, uidStd, primaryPass, 250);
        if (!batch.ok) {
            postAmpelThreadSafe(QStringLiteral("red"), QString::fromStdString(batch.error));
            return false;
        }
        if (batch.recordCount <= 0) break;

        int pushCode = 0;
        const QByteArray resp = httpJsonRequestOn(
            net,
            QStringLiteral("POST"),
            hubBase + QStringLiteral("/api/home-sync/v3/push"),
            QByteArray::fromStdString(batch.payloadJson),
            &pushCode);
        if (pushCode != 200 || resp.isEmpty()) {
            postAmpelThreadSafe(QStringLiteral("red"), QStringLiteral("Push zum 1-TB-Pi fehlgeschlagen (HTTP %1).").arg(pushCode));
            return false;
        }
        mx::core::MxCoreSyncEngine::ackPushBatch(db, uidStd, batch.maxOutboxSeq);
        if (guard % 12 == 11) {
            const int64_t rem = mx::core::MxCoreSyncEngine::pendingOutboxCount(db, uidStd);
            postAmpelThreadSafe(QStringLiteral("yellow"),
                                QStringLiteral("Übertrage an 1-TB-Pi … (%1 verbleibend)").arg(static_cast<qlonglong>(rem)));
        }
    }

    int64_t totalApplied = 0;
    for (int page = 0; page < 500; ++page) {
        if (m_shuttingDown.load()) return false;
        const auto win = mx::core::MxCoreSyncEngine::currentPullWindow(db, uidStd);
        QUrl url(hubBase + QStringLiteral("/api/home-sync/v3/pull"));
        QUrlQuery q;
        q.addQueryItem(QStringLiteral("user_id"), userId);
        q.addQueryItem(QStringLiteral("since_seq"), QString::number(static_cast<qlonglong>(win.sinceSeq)));
        if (win.targetSeq > 0) {
            q.addQueryItem(QStringLiteral("target_seq"), QString::number(static_cast<qlonglong>(win.targetSeq)));
        }
        q.addQueryItem(QStringLiteral("offset"), QString::number(static_cast<qlonglong>(win.offsetPos)));
        q.addQueryItem(QStringLiteral("limit"), QString::number(400));
        url.setQuery(q);

        int pullCode = 0;
        const QByteArray pullRaw = httpJsonRequestOn(net, QStringLiteral("GET"), url.toString(), {}, &pullCode);
        if (pullCode != 200 || pullRaw.isEmpty()) {
            postAmpelThreadSafe(QStringLiteral("red"), QStringLiteral("Pull vom 1-TB-Pi fehlgeschlagen (HTTP %1).").arg(pullCode));
            return false;
        }
        const auto res = mx::core::MxCoreSyncEngine::applyPullSnapshotPage(
            db, uidStd, pullRaw.toStdString(), candidates);
        if (!res.ok) {
            postAmpelThreadSafe(QStringLiteral("red"), QString::fromStdString(res.error));
            return false;
        }
        totalApplied += res.appliedCount;
        if (res.windowCompleted) break;
    }

    if (appliedOut) *appliedOut = static_cast<qint64>(totalApplied);
    return true;
}

QVariantList MxCoreNativeSyncClient::fetchHubUsersDirectory() {
    const QString hubBase = resolveReachableHubUrl(m_net, &m_activeHubUrl);
    if (hubBase.isEmpty()) return {};
    const QByteArray raw = httpJsonRequest(QStringLiteral("GET"), hubBase + QStringLiteral("/api/home-sync/v3/users"), {});
    return QJsonDocument::fromJson(raw).object().value(QStringLiteral("users")).toArray().toVariantList();
}

QVariantList MxCoreNativeSyncClient::fetchPendingInvites() {
    const QString hubBase = resolveReachableHubUrl(m_net, &m_activeHubUrl);
    if (hubBase.isEmpty()) return {};
    QUrl url(hubBase + QStringLiteral("/api/home-sync/v3/invites"));
    QUrlQuery q;
    q.addQueryItem(QStringLiteral("user_id"), m_activeUserId);
    url.setQuery(q);
    const QByteArray raw = httpJsonRequest(QStringLiteral("GET"), url.toString(), {});
    return QJsonDocument::fromJson(raw).object().value(QStringLiteral("invites")).toArray().toVariantList();
}

bool MxCoreNativeSyncClient::sendInviteToUser(const QString& targetUserId,
                                              const QString& targetKind,
                                              const QString& targetId,
                                              const QString& targetLabel,
                                              const QString& role,
                                              QString* errorOut) {
    const QString hubBase = resolveReachableHubUrl(m_net, &m_activeHubUrl);
    if (hubBase.isEmpty()) {
        if (errorOut) *errorOut = QStringLiteral("1-TB-Pi nicht erreichbar.");
        return false;
    }

    QString wrappedSecret;
    QString targetPubKey;
    for (const QVariant& uv : fetchHubUsersDirectory()) {
        const QVariantMap um = uv.toMap();
        if (um.value(QStringLiteral("userId")).toString() == targetUserId) {
            targetPubKey = um.value(QStringLiteral("publicKeyB64")).toString();
            break;
        }
    }
    if (!targetPubKey.isEmpty()) {
        const QString itemSecret = QString::fromStdString(mx::core::MxCoreCrypto::randomUuidV4());
        wrappedSecret = QString::fromStdString(
            mx::core::MxCoreCrypto::wrapSecretForRecipient(itemSecret.toStdString(), targetPubKey.toStdString()));
    }

    QJsonObject req;
    req.insert(QStringLiteral("inviteId"), QStringLiteral("inv-") + QUuid::createUuid().toString(QUuid::WithoutBraces));
    req.insert(QStringLiteral("fromUserId"), m_activeUserId);
    req.insert(QStringLiteral("toUserId"), targetUserId.trimmed());
    req.insert(QStringLiteral("targetKind"), targetKind.trimmed().isEmpty() ? QStringLiteral("contact") : targetKind.trimmed());
    req.insert(QStringLiteral("targetId"), targetId.trimmed());
    req.insert(QStringLiteral("targetLabel"), targetLabel.trimmed());
    req.insert(QStringLiteral("role"), role.trimmed().isEmpty() ? QStringLiteral("editor") : role.trimmed());
    req.insert(QStringLiteral("wrappedSecretJson"), wrappedSecret);

    int code = 0;
    httpJsonRequest(QStringLiteral("POST"),
                    hubBase + QStringLiteral("/api/home-sync/v3/invites"),
                    QJsonDocument(req).toJson(QJsonDocument::Compact),
                    &code);
    return code == 200;
}

bool MxCoreNativeSyncClient::respondToUserInvite(const QString& inviteId, bool accept, QString* errorOut) {
    const QString hubBase = resolveReachableHubUrl(m_net, &m_activeHubUrl);
    if (hubBase.isEmpty()) {
        if (errorOut) *errorOut = QStringLiteral("1-TB-Pi nicht erreichbar.");
        return false;
    }
    const QJsonObject idObj = loadIdentityJson();
    Q_UNUSED(idObj);

    QJsonObject ack;
    ack.insert(QStringLiteral("inviteId"), inviteId.trimmed());
    ack.insert(QStringLiteral("status"), accept ? QStringLiteral("accepted") : QStringLiteral("declined"));
    int code = 0;
    httpJsonRequest(QStringLiteral("POST"),
                    hubBase + QStringLiteral("/api/home-sync/v3/invites/respond"),
                    QJsonDocument(ack).toJson(QJsonDocument::Compact),
                    &code);
    if (code == 200 && accept) {
        syncUserNow(false);
    }
    return code == 200;
}
