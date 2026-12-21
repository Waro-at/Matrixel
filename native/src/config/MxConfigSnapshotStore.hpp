#pragma once

#include <QJsonObject>
#include <QString>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxConfigSchema;

class MxConfigSnapshotStore {
public:
    QString profilesDir(const QString& userId) const;
    QVariantList listSnapshots(const QString& userId) const;

    bool saveSnapshot(const QString& userId,
                      const QString& name,
                      const QString& note,
                      const QVariantMap& userDelta,
                      const QVariantMap& machineDelta,
                      const QJsonObject& fullLegacyBundle,
                      QString* outCreatedId = nullptr) const;

    QJsonObject loadSnapshotObject(const QString& userId, const QString& snapshotId) const;
    bool deleteSnapshot(const QString& userId, const QString& snapshotId) const;

    QVariantList computeDiff(const QString& userId,
                             const QString& snapshotId,
                             const QVariantMap& currentEffective,
                             const MxConfigSchema& schema) const;
};

} // namespace mx
