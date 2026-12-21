#include "config/MxConfigSchema.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>

namespace mx {

QStringList MxConfigSchema::shareSettingsDirs() const {
    const QString appDir = QCoreApplication::applicationDirPath();
    return {
        appDir + QStringLiteral("/../share/settings"),
        appDir + QStringLiteral("/share/settings"),
        QDir::currentPath() + QStringLiteral("/share/settings"),
        QDir::currentPath() + QStringLiteral("/native/share/settings"),
        QStringLiteral("/usr/share/matrixel/settings")
    };
}

void MxConfigSchema::reloadAll() {
    m_defs.clear();
    m_orderedKeys.clear();
    m_legacyToKey.clear();
    m_centers.clear();
    m_branches.clear();
    m_lifeworlds.clear();

    QString activeDir;
    for (const QString& d : shareSettingsDirs()) {
        if (QDir(d).exists()) {
            activeDir = d;
            break;
        }
    }

    if (!activeDir.isEmpty()) {
        loadCentersFile(activeDir + QStringLiteral("/centers.default.json"));
        loadLifeworldsFile(activeDir + QStringLiteral("/lifeworlds.default.json"));
        const QFileInfoList schemaFiles = QDir(activeDir).entryInfoList({QStringLiteral("*.schema.json")}, QDir::Files, QDir::Name);
        for (const QFileInfo& fi : schemaFiles) {
            loadSchemaFile(fi.absoluteFilePath(), fi.baseName());
        }
    }
    scanPluggedAppSchemas();
}

void MxConfigSchema::loadCentersFile(const QString& filePath) {
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly)) return;
    const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
    m_centers  = root.value(QStringLiteral("centers")).toArray().toVariantList();
    m_branches = root.value(QStringLiteral("branches")).toArray().toVariantList();
}

void MxConfigSchema::loadLifeworldsFile(const QString& filePath) {
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly)) return;
    const QJsonObject worlds = QJsonDocument::fromJson(f.readAll()).object().value(QStringLiteral("lifeworlds")).toObject();
    for (auto it = worlds.begin(); it != worlds.end(); ++it) {
        m_lifeworlds.insert(it.key(), it.value().toObject().value(QStringLiteral("presets")).toObject().toVariantMap());
    }
}

void MxConfigSchema::loadSchemaFile(const QString& filePath, const QString& fallbackPack) {
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly)) return;
    const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
    const QString ns = root.value(QStringLiteral("namespace")).toString(fallbackPack);
    const QJsonArray items = root.value(QStringLiteral("settings")).toArray();

    for (const QJsonValue& val : items) {
        const QJsonObject o = val.toObject();
        const QString key = o.value(QStringLiteral("key")).toString().trimmed();
        if (key.isEmpty()) continue;

        MxSettingDef d;
        d.key          = key;
        d.legacyKey    = o.value(QStringLiteral("legacyKey")).toString().trimmed();
        d.center       = o.value(QStringLiteral("center")).toString(QStringLiteral("settings"));
        d.branch       = o.value(QStringLiteral("branch")).toString(QStringLiteral("modules"));
        d.scope        = o.value(QStringLiteral("scope")).toString(QStringLiteral("user"));
        d.tier         = o.value(QStringLiteral("tier")).toString(QStringLiteral("wohnzimmer"));
        d.type         = o.value(QStringLiteral("type")).toString(QStringLiteral("string"));
        d.defaultValue = o.value(QStringLiteral("default")).toVariant();
        if (o.contains(QStringLiteral("min")) || o.contains(QStringLiteral("max"))) {
            d.hasRange = true;
            d.minVal   = o.value(QStringLiteral("min")).toDouble(0.0);
            d.maxVal   = o.value(QStringLiteral("max")).toDouble(100.0);
            d.stepVal  = o.value(QStringLiteral("step")).toDouble(1.0);
        }
        d.airbagSeconds = o.value(QStringLiteral("airbagSeconds")).toInt(0);
        d.unit          = o.value(QStringLiteral("unit")).toString();
        d.title         = o.value(QStringLiteral("title")).toString(key);
        d.description   = o.value(QStringLiteral("description")).toString();
        d.keywords      = o.value(QStringLiteral("keywords")).toString();
        d.options       = o.value(QStringLiteral("options")).toArray().toVariantList();
        d.sourcePack    = ns;

        if (!m_defs.contains(key)) m_orderedKeys.append(key);
        m_defs.insert(key, d);
        if (!d.legacyKey.isEmpty()) m_legacyToKey.insert(d.legacyKey, key);
    }
}

void MxConfigSchema::scanPluggedAppSchemas() {
    const QDir appsDir(QDir::homePath() + QStringLiteral("/Matrixel/apps"));
    if (!appsDir.exists()) return;
    const QFileInfoList subDirs = appsDir.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot, QDir::Name);
    for (const QFileInfo& dirInfo : subDirs) {
        const QString schemaPath = dirInfo.absoluteFilePath() + QStringLiteral("/settings.schema.json");
        if (QFile::exists(schemaPath)) {
            loadSchemaFile(schemaPath, QStringLiteral("app:") + dirInfo.fileName());
        }
    }
}

QVariantMap MxConfigSchema::centerMeta(const QString& centerId) const {
    for (const QVariant& v : m_centers) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == centerId) return m;
    }
    return {};
}

QVariantList MxConfigSchema::branchesForCenter(const QString& centerId, const QString& activeLifeWorld) const {
    QVariantList out;
    QVariant a11yItem;
    for (const QVariant& v : m_branches) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("center")).toString() != centerId) continue;
        if (centerId == QStringLiteral("settings") &&
            activeLifeWorld == QStringLiteral("barrierefrei") &&
            m.value(QStringLiteral("id")).toString() == QStringLiteral("accessibility")) {
            a11yItem = m;
            continue;
        }
        out.append(m);
    }
    if (a11yItem.isValid()) out.prepend(a11yItem);
    return out;
}

QVariantMap MxConfigSchema::lifeworldPresets(const QString& worldId) const {
    return m_lifeworlds.value(worldId);
}

} // namespace mx
