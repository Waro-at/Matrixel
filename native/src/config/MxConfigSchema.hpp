#pragma once

#include <QMap>
#include <QString>
#include <QStringList>
#include <QVariant>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

struct MxSettingDef {
    QString key;
    QString legacyKey;
    QString center;
    QString branch;
    QString scope;       // "user" | "machine" | "root" | "secret"
    QString tier;        // "wohnzimmer" | "cockpit"
    QString type;        // "bool" | "int" | "double" | "enum" | "string"
    QVariant defaultValue;
    double minVal {0.0};
    double maxVal {100.0};
    double stepVal {1.0};
    bool hasRange {false};
    int airbagSeconds {0};
    QString unit;
    QString title;
    QString description;
    QString keywords;
    QVariantList options;
    QString sourcePack;  // "core", "linux-root" oder App-ID
};

class MxConfigSchema {
public:
    void reloadAll();

    QStringList shareSettingsDirs() const;
    const QMap<QString, MxSettingDef>& definitions() const { return m_defs; }
    bool contains(const QString& key) const { return m_defs.contains(key); }
    MxSettingDef definition(const QString& key) const { return m_defs.value(key); }
    QString keyForLegacy(const QString& legacyKey) const { return m_legacyToKey.value(legacyKey); }

    QVariantList centers() const { return m_centers; }
    QVariantMap centerMeta(const QString& centerId) const;
    QVariantList branchesForCenter(const QString& centerId, const QString& activeLifeWorld) const;
    QVariantList allBranches() const { return m_branches; }

    QVariantMap lifeworldPresets(const QString& worldId) const;

private:
    void loadCentersFile(const QString& filePath);
    void loadLifeworldsFile(const QString& filePath);
    void loadSchemaFile(const QString& filePath, const QString& fallbackPack);
    void scanPluggedAppSchemas();

    QMap<QString, MxSettingDef> m_defs;
    QStringList m_orderedKeys;
    QMap<QString, QString> m_legacyToKey;
    QVariantList m_centers;
    QVariantList m_branches;
    QMap<QString, QVariantMap> m_lifeworlds;
};

} // namespace mx
