#include "os/MxLinuxUserContext.hpp"
#include "os/MxMiniSdkBridge.hpp"
#include "files/MxFileManager.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSaveFile>

namespace mx {

MxMiniSdkBridge::MxMiniSdkBridge(MxSqliteVault* vault, MxFileManager* fileMgr, QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_fileMgr(fileMgr) {
    if (m_vault) {
        m_atelierRailOpen = (m_vault->getSetting(QStringLiteral("sdk.atelier.railOpen"), QStringLiteral("0")) == QLatin1String("1"));
        const QString savedSide = m_vault->getSetting(QStringLiteral("sdk.atelier.railSide"), QStringLiteral("right"));
        m_atelierRailSide = (savedSide == QLatin1String("left")) ? QStringLiteral("left") : QStringLiteral("right");
    }
    rescanPluggedApps();
}

void MxMiniSdkBridge::setAtelierRailOpen(bool open) {
    if (m_atelierRailOpen == open) return;
    m_atelierRailOpen = open;
    if (m_vault) m_vault->setSetting(QStringLiteral("sdk.atelier.railOpen"), open ? QStringLiteral("1") : QStringLiteral("0"));
    emit twoPartStateChanged();
}

void MxMiniSdkBridge::setAtelierRailSide(const QString& side) {
    const QString norm = (side == QLatin1String("left")) ? QStringLiteral("left") : QStringLiteral("right");
    if (m_atelierRailSide == norm) return;
    m_atelierRailSide = norm;
    if (m_vault) m_vault->setSetting(QStringLiteral("sdk.atelier.railSide"), m_atelierRailSide);
    emit twoPartStateChanged();
    emit sdkToastRequested(norm == QLatin1String("left")
                               ? QStringLiteral("◧ Atelier-Steuerpult in die linke Seitenleiste gewechselt")
                               : QStringLiteral("◨ Atelier-Steuerpult in die rechte Seitenleiste gewechselt"));
}

void MxMiniSdkBridge::toggleAtelierRailSide() {
    setAtelierRailSide(m_atelierRailSide == QLatin1String("right") ? QStringLiteral("left") : QStringLiteral("right"));
}

QString MxMiniSdkBridge::appsRootDir() const {
    const QString repoApps = QDir::homePath() + QStringLiteral("/Matrixel/apps");
    if (QFileInfo::exists(repoApps)) return repoApps;
    return QDir::homePath() + QStringLiteral("/Matrixel-Heimat/apps");
}

void MxMiniSdkBridge::rescanPluggedApps() {
    QVariantList out;
    QDir root(appsRootDir());
    if (root.exists()) {
        const QFileInfoList dirs = root.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot, QDir::Name);
        for (const QFileInfo& di : dirs) {
            QFile mf(di.absoluteFilePath() + QStringLiteral("/manifest.json"));
            if (!mf.open(QIODevice::ReadOnly)) continue;
            const QJsonObject o = QJsonDocument::fromJson(mf.readAll()).object();
            const QString id = o.value(QStringLiteral("id")).toString(di.fileName());
            const QString title = o.value(QStringLiteral("titel")).toString(
                o.value(QStringLiteral("name")).toString(di.fileName()));
            const QString desc = o.value(QStringLiteral("beschreibung")).toString(
                o.value(QStringLiteral("description")).toString());
            const QString icon = o.value(QStringLiteral("icon")).toString(QStringLiteral("🧩"));
            const QString version = o.value(QStringLiteral("version")).toString(QStringLiteral("1.0.0"));
            const bool twoPart = o.value(QStringLiteral("twoPart")).toBool(false);
            out.push_back(QVariantMap{
                {QStringLiteral("appId"), id},
                {QStringLiteral("title"), title},
                {QStringLiteral("description"), desc},
                {QStringLiteral("icon"), icon},
                {QStringLiteral("version"), version},
                {QStringLiteral("twoPart"), twoPart},
                {QStringLiteral("folderPath"), di.absoluteFilePath()},
                {QStringLiteral("snapshots"), snapshotCount(id)}
            });
        }
    }
    m_pluggedApps = out;
    emit pluggedAppsChanged();
}

QString MxMiniSdkBridge::appStateFilePath(const QString& appId) const {
    const QString clean = QString(appId).replace(QLatin1Char('/'), QLatin1Char('_'));
    const QString dir = MxLinuxUserContext::resolveUserOsStateFile(QStringLiteral("sdk-apps"));
    QDir().mkpath(dir);
    return dir + QLatin1Char('/') + clean + QStringLiteral(".json");
}

QString MxMiniSdkBridge::readAppData(const QString& appId, const QString& key, const QString& fallback) const {
    QFile f(appStateFilePath(appId));
    if (!f.open(QIODevice::ReadOnly)) return fallback;
    const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
    return o.contains(key) ? o.value(key).toString(fallback) : fallback;
}

bool MxMiniSdkBridge::writeAppData(const QString& appId, const QString& key, const QString& value) {
    const QString path = appStateFilePath(appId);
    QJsonObject o;
    {
        QFile existing(path);
        if (existing.open(QIODevice::ReadOnly)) o = QJsonDocument::fromJson(existing.readAll()).object();
    }
    o.insert(key, value);
    QSaveFile sf(path);
    if (!sf.open(QIODevice::WriteOnly)) return false;
    sf.write(QJsonDocument(o).toJson(QJsonDocument::Indented));
    if (!sf.commit()) return false;
    QFile::setPermissions(path, QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    return true;
}

int MxMiniSdkBridge::snapshotCount(const QString& appId) const {
    QDir snapDir(appsRootDir() + QLatin1Char('/') + appId + QStringLiteral("/.snapshots"));
    if (!snapDir.exists()) return 0;
    return snapDir.entryList(QStringList{QStringLiteral("*.tsx"), QStringLiteral("*.qml")}, QDir::Files).size();
}

bool MxMiniSdkBridge::createAppSnapshot(const QString& appId) {
    const QString appDir = appsRootDir() + QLatin1Char('/') + appId;
    const QString srcFile = appDir + QStringLiteral("/app.tsx");
    if (!QFileInfo::exists(srcFile)) return false;
    const QString snapDir = appDir + QStringLiteral("/.snapshots");
    QDir().mkpath(snapDir);
    const QString dst = snapDir + QStringLiteral("/snap-")
                        + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss"))
                        + QStringLiteral(".tsx");
    const bool ok = QFile::copy(srcFile, dst);
    if (ok) {
        rescanPluggedApps();
        emit sdkToastRequested(QStringLiteral("📸 Snapshot für „%1“ gesichert").arg(appId));
    }
    return ok;
}

bool MxMiniSdkBridge::restoreLatestAppSnapshot(const QString& appId) {
    const QString appDir = appsRootDir() + QLatin1Char('/') + appId;
    QDir snapDir(appDir + QStringLiteral("/.snapshots"));
    const QFileInfoList snaps = snapDir.entryInfoList(QStringList{QStringLiteral("*.tsx")}, QDir::Files, QDir::Name);
    if (snaps.isEmpty()) return false;
    const QString dstFile = appDir + QStringLiteral("/app.tsx");
    QFile::remove(dstFile);
    const bool ok = QFile::copy(snaps.last().absoluteFilePath(), dstFile);
    if (ok) {
        rescanPluggedApps();
        emit sdkToastRequested(QStringLiteral("⏪ Zeitreise: „%1“ auf letzten Snapshot zurückgesetzt").arg(appId));
    }
    return ok;
}

} // namespace mx
