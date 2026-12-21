#pragma once

#include "config/MxConfigSchema.hpp"
#include "config/MxConfigSnapshotStore.hpp"

#include <QFileSystemWatcher>
#include <QObject>
#include <QTimer>
#include <QVariant>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSettingsEngine;
class MxRootBroker;

class MxConfigEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(int revision READ revision NOTIFY configChanged)
    Q_PROPERTY(int modifiedCount READ modifiedCount NOTIFY configChanged)
    Q_PROPERTY(bool onlyModifiedFilter READ onlyModifiedFilter WRITE setOnlyModifiedFilter NOTIFY filterChanged)
    Q_PROPERTY(bool airbagActive READ airbagActive NOTIFY airbagChanged)
    Q_PROPERTY(int airbagSecondsLeft READ airbagSecondsLeft NOTIFY airbagChanged)
    Q_PROPERTY(QString airbagTitle READ airbagTitle NOTIFY airbagChanged)
    Q_PROPERTY(QVariantList snapshots READ snapshots NOTIFY snapshotsChanged)
    Q_PROPERTY(QString statusBanner READ statusBanner NOTIFY statusChanged)
    Q_PROPERTY(QString userOverridesPath READ userOverridesPath NOTIFY configChanged)
    Q_PROPERTY(QString machineConfigPath READ machineConfigPath CONSTANT)

public:
    explicit MxConfigEngine(MxSettingsEngine* legacyEngine, MxRootBroker* rootBroker, QObject* parent = nullptr);

    int revision() const { return m_revision; }
    int modifiedCount() const;
    bool onlyModifiedFilter() const { return m_onlyModifiedFilter; }
    void setOnlyModifiedFilter(bool on);

    bool airbagActive() const { return !m_airbagKey.isEmpty() && m_airbagSecLeft > 0; }
    int airbagSecondsLeft() const { return m_airbagSecLeft; }
    QString airbagTitle() const { return m_airbagTitle; }
    QVariantList snapshots() const;
    QString statusBanner() const { return m_statusBanner; }

    QString userOverridesPath() const;
    QString machineConfigPath() const;

    Q_INVOKABLE QVariantList centers() const { return m_schema.centers(); }
    Q_INVOKABLE QVariantMap centerMeta(const QString& centerId) const { return m_schema.centerMeta(centerId); }
    Q_INVOKABLE QVariantList branchesForCenter(const QString& centerId) const;
    Q_INVOKABLE QVariantList settingsForBranch(const QString& centerId, const QString& branchId) const;
    Q_INVOKABLE QVariantList allModifiedSettings() const;
    Q_INVOKABLE QVariantList searchAll(const QString& query) const;

    Q_INVOKABLE QVariant getValue(const QString& key) const;
    Q_INVOKABLE QString originLayer(const QString& key) const;
    Q_INVOKABLE bool isModified(const QString& key) const;
    Q_INVOKABLE bool setValue(const QString& key, const QVariant& value);
    Q_INVOKABLE bool resetKey(const QString& key);
    Q_INVOKABLE int resetAllUserOverrides();

    Q_INVOKABLE void confirmAirbag();
    Q_INVOKABLE void cancelAirbag();

    Q_INVOKABLE bool createSnapshot(const QString& name, const QString& note);
    Q_INVOKABLE QVariantList previewSnapshotDiff(const QString& snapshotId) const;
    Q_INVOKABLE bool applySnapshot(const QString& snapshotId);
    Q_INVOKABLE bool deleteSnapshot(const QString& snapshotId);
    Q_INVOKABLE void reloadSchemasAndLayers();

signals:
    void configChanged();
    void filterChanged();
    void airbagChanged();
    void snapshotsChanged();
    void statusChanged();

private:
    QString activeUserId() const;
    QString activeLifeWorld() const;
    QString activeDepth() const;

    QVariant baseValueBelowUser(const MxSettingDef& d) const;
    QVariant liveRootValue(const QString& key) const;
    QVariant coerceToSchemaType(const MxSettingDef& d, const QVariant& raw) const;
    QVariantMap buildSettingRowMap(const MxSettingDef& d) const;
    QVariantMap currentEffectiveMap() const;

    void loadLayersFromDisk();
    void syncFromLegacyEngine();
    void pushToLegacyEngine(const MxSettingDef& d, const QVariant& val);
    bool saveJsonAtomic(const QString& path, const QVariantMap& map) const;
    void commitValidatedValue(const MxSettingDef& d, const QVariant& cleanVal);
    void bumpRevision();

    MxSettingsEngine* m_legacy {nullptr};
    MxRootBroker* m_root {nullptr};
    MxConfigSchema m_schema;
    MxConfigSnapshotStore m_snapshots;
    QFileSystemWatcher m_watcher;

    QVariantMap m_machineLayer;
    QVariantMap m_userDelta;
    QVariantMap m_ramLayer;

    bool m_onlyModifiedFilter {false};
    bool m_syncGuard {false};
    int m_revision {1};

    QString m_airbagKey;
    QString m_airbagTitle;
    QVariant m_airbagCandidate;
    int m_airbagSecLeft {0};
    QTimer m_airbagTimer;

    QString m_statusBanner {QStringLiteral("✅ 5-Schichten-Delta-Engine bereit (0 Boilerplate · Reines Delta)")};
};

} // namespace mx
