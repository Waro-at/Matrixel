#include "config/MxConfigSnapshotStore.hpp"
#include "config/MxConfigSchema.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QRegularExpression>

namespace mx {

QString MxConfigSnapshotStore::profilesDir(const QString& userId) const {
    const QString cleanUser = userId.trimmed().isEmpty() ? QStringLiteral("walter") : userId.trimmed();
    const QString dirPath = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/users/") + cleanUser + QStringLiteral("/.config/profiles");
    QDir().mkpath(dirPath);
    QFile::setPermissions(dirPath, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    return dirPath;
}

QVariantList MxConfigSnapshotStore::listSnapshots(const QString& userId) const {
    QVariantList out;
    const QFileInfoList files = QDir(profilesDir(userId)).entryInfoList({QStringLiteral("*.json")}, QDir::Files, QDir::Time);
    for (const QFileInfo& fi : files) {
        QFile f(fi.absoluteFilePath());
        if (!f.open(QIODevice::ReadOnly)) continue;
        const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
        const QJsonObject uDelta = o.value(QStringLiteral("userDelta")).toObject();
        const QJsonObject mDelta = o.value(QStringLiteral("machineDelta")).toObject();
        out.append(QVariantMap{
            {QStringLiteral("id"), o.value(QStringLiteral("id")).toString(fi.completeBaseName())},
            {QStringLiteral("name"), o.value(QStringLiteral("name")).toString(fi.completeBaseName())},
            {QStringLiteral("note"), o.value(QStringLiteral("note")).toString()},
            {QStringLiteral("createdAt"), o.value(QStringLiteral("createdAt")).toString()},
            {QStringLiteral("deltaCount"), uDelta.size() + mDelta.size()}
        });
    }
    return out;
}

bool MxConfigSnapshotStore::saveSnapshot(const QString& userId,
                                         const QString& name,
                                         const QString& note,
                                         const QVariantMap& userDelta,
                                         const QVariantMap& machineDelta,
                                         const QJsonObject& fullLegacyBundle,
                                         QString* outCreatedId) const {
    QString slug = name.trimmed().toLower();
    slug.replace(QRegularExpression(QStringLiteral("[^a-z0-9_-]+")), QStringLiteral("-"));
    slug = slug.mid(0, 36);
    if (slug.isEmpty()) slug = QStringLiteral("profil");
    const QString id = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss-")) + slug;

    QJsonObject root;
    root.insert(QStringLiteral("schema"), QStringLiteral("matrixel-config-snapshot-v1"));
    root.insert(QStringLiteral("id"), id);
    root.insert(QStringLiteral("name"), name.trimmed().isEmpty() ? id : name.trimmed());
    root.insert(QStringLiteral("note"), note.trimmed());
    root.insert(QStringLiteral("createdAt"), QDateTime::currentDateTime().toString(QStringLiteral("dd.MM.yyyy HH:mm")));
    root.insert(QStringLiteral("userDelta"), QJsonObject::fromVariantMap(userDelta));
    root.insert(QStringLiteral("machineDelta"), QJsonObject::fromVariantMap(machineDelta));
    root.insert(QStringLiteral("legacyBundle"), fullLegacyBundle);

    const QString filePath = profilesDir(userId) + QLatin1Char('/') + id + QStringLiteral(".json");
    const QString tmpPath  = filePath + QStringLiteral(".tmp");
    QFile f(tmpPath);
    if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    f.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
    f.flush();
    f.close();
    QFile::setPermissions(tmpPath, QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    QFile::remove(filePath);
    if (!QFile::rename(tmpPath, filePath)) return false;
    if (outCreatedId) *outCreatedId = id;
    return true;
}

QJsonObject MxConfigSnapshotStore::loadSnapshotObject(const QString& userId, const QString& snapshotId) const {
    if (snapshotId.contains(QLatin1Char('/')) || snapshotId.contains(QStringLiteral(".."))) return {};
    QFile f(profilesDir(userId) + QLatin1Char('/') + snapshotId + QStringLiteral(".json"));
    if (!f.open(QIODevice::ReadOnly)) return {};
    return QJsonDocument::fromJson(f.readAll()).object();
}

bool MxConfigSnapshotStore::deleteSnapshot(const QString& userId, const QString& snapshotId) const {
    if (snapshotId.contains(QLatin1Char('/')) || snapshotId.contains(QStringLiteral(".."))) return false;
    return QFile::remove(profilesDir(userId) + QLatin1Char('/') + snapshotId + QStringLiteral(".json"));
}

QVariantList MxConfigSnapshotStore::computeDiff(const QString& userId,
                                                const QString& snapshotId,
                                                const QVariantMap& currentEffective,
                                                const MxConfigSchema& schema) const {
    QVariantList diffs;
    const QJsonObject snap = loadSnapshotObject(userId, snapshotId);
    if (snap.isEmpty()) return diffs;

    const QVariantMap snapUser = snap.value(QStringLiteral("userDelta")).toObject().toVariantMap();
    const QVariantMap snapMach = snap.value(QStringLiteral("machineDelta")).toObject().toVariantMap();

    for (auto it = schema.definitions().begin(); it != schema.definitions().end(); ++it) {
        const MxSettingDef& d = it.value();
        if (d.scope == QStringLiteral("root")) continue;
        QVariant targetVal = d.defaultValue;
        if (snapMach.contains(d.key)) targetVal = snapMach.value(d.key);
        if (snapUser.contains(d.key)) targetVal = snapUser.value(d.key);

        const QVariant curVal = currentEffective.value(d.key, d.defaultValue);
        if (curVal.toString() != targetVal.toString()) {
            diffs.append(QVariantMap{
                {QStringLiteral("key"), d.key},
                {QStringLiteral("title"), d.title},
                {QStringLiteral("currentValue"), curVal.toString()},
                {QStringLiteral("snapshotValue"), targetVal.toString()}
            });
        }
    }
    return diffs;
}

} // namespace mx
