#include "window/MxWindowConfig.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>

namespace mx {

MxWindowConfig::MxWindowConfig(QObject* parent) : QObject(parent) {
    reload();
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        reload();
    });
}

QStringList MxWindowConfig::candidatePaths() const {
    return {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/window-physics.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/window-physics.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/window-physics.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/window-physics.default.json"),
        QStringLiteral("/usr/share/matrixel/system/window-physics.default.json")
    };
}

void MxWindowConfig::reload() {
    for (const QString& p : candidatePaths()) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
    }
    for (const QString& p : candidatePaths()) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
            if (!obj.isEmpty()) {
                m_cfg = obj.toVariantMap();
                emit configChanged();
                return;
            }
        }
    }
}

int MxWindowConfig::valInt(const char* key, int fallback) const {
    const QVariant v = m_cfg.value(QLatin1String(key));
    return v.isValid() ? v.toInt() : fallback;
}

double MxWindowConfig::valDouble(const char* key, double fallback) const {
    const QVariant v = m_cfg.value(QLatin1String(key));
    return v.isValid() ? v.toDouble() : fallback;
}

QVariantList MxWindowConfig::rolloSnapPresets() const {
    const QVariant v = m_cfg.value(QStringLiteral("rolloSnapPresets"));
    if (v.isValid() && !v.toList().isEmpty()) return v.toList();
    return {0.38, 0.62, 0.88};
}

QVariantMap MxWindowConfig::presetMap(const QString& presetName) const {
    const QVariantMap all = m_cfg.value(QStringLiteral("presets")).toMap();
    return all.value(presetName).toMap();
}

} // namespace mx
