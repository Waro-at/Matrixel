#include "ui/MxDesignEngine.hpp"
#include "ui/MxFontRegistry.hpp"
#include "ui/MxIconImageProvider.hpp"
#include "ui/MxIconRegistry.hpp"
#include "ui/MxPatternImageProvider.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonParseError>

namespace mx {

namespace {

bool isJsonFileValidObject(const QString& filePath, QString* outError) {
    QFile f(filePath);
    if (!f.exists() || f.size() <= 0 || !f.open(QIODevice::ReadOnly)) {
        if (outError) *outError = QStringLiteral("Datei leer oder im Schreibvorgang");
        return false;
    }
    QJsonParseError perr {};
    const QJsonDocument doc = QJsonDocument::fromJson(f.readAll(), &perr);
    if (perr.error != QJsonParseError::NoError || !doc.isObject() || doc.object().isEmpty()) {
        if (outError) {
            *outError = (perr.error != QJsonParseError::NoError)
                            ? perr.errorString()
                            : QStringLiteral("Kein gültiges JSON-Objekt");
        }
        return false;
    }
    return true;
}

QString inferPackIdFromManifestPath(const QString& filePath) {
    const QFileInfo fi(filePath);
    if (fi.fileName() == QLatin1String("manifest.json")) {
        QString folder = fi.dir().dirName();
        if (folder.endsWith(QLatin1String(".mxpack"), Qt::CaseInsensitive)) folder.chop(7);
        return folder.trimmed().toLower();
    }
    if (fi.suffix().compare(QLatin1String("json"), Qt::CaseInsensitive) == 0) {
        return fi.completeBaseName().trimmed().toLower();
    }
    return {};
}

} // namespace

void MxDesignEngine::setupHotReloadWatcher() {
    m_hotReloadTimer.setSingleShot(true);
    m_hotReloadTimer.setInterval(180); // 180 ms Debounce gegen Editor-Save + Atomic-Rename

    connect(&m_hotReloadTimer, &QTimer::timeout, this, [this]() {
        performDebouncedHotReload();
    });
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, [this](const QString& dirPath) {
        scheduleHotReload(dirPath);
    });
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& filePath) {
        scheduleHotReload(filePath);
    });

    refreshHotReloadWatchPaths({});
}

void MxDesignEngine::scheduleHotReload(const QString& changedPath) {
    if (!changedPath.isEmpty()) m_pendingHotReloadPaths.insert(changedPath);
    m_hotReloadTimer.start(180);
}

void MxDesignEngine::refreshHotReloadWatchPaths(const QStringList& extraFiles) {
    QStringList dirsToWatch = designDirectories();
    dirsToWatch.append(fontSearchDirectories());
    dirsToWatch.append(MxIconRegistry::userIconsDir());
    for (const QString& sysIc : MxIconRegistry::systemIconsRootDirs()) dirsToWatch.append(sysIc);

    for (const QString& d : designDirectories()) {
        QDir dir(d);
        if (!dir.exists()) continue;
        for (const QFileInfo& sub : dir.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot)) {
            dirsToWatch.append(sub.absoluteFilePath());
            for (const QString& child : {QStringLiteral("/icons"), QStringLiteral("/fonts"), QStringLiteral("/patterns")}) {
                if (QDir(sub.absoluteFilePath() + child).exists()) {
                    dirsToWatch.append(sub.absoluteFilePath() + child);
                }
            }
        }
    }

    if (m_iconRegistry) {
        for (const QString& p : m_iconRegistry->watchedPathsSnapshot()) {
            const QFileInfo fi(p);
            if (fi.isDir()) dirsToWatch.append(fi.absoluteFilePath());
        }
    }

    dirsToWatch.removeDuplicates();
    const QStringList curDirs = m_watcher.directories();
    for (const QString& d : dirsToWatch) {
        if (QDir(d).exists() && !curDirs.contains(d)) m_watcher.addPath(d);
    }

    QStringList filesToWatch = extraFiles;
    filesToWatch.append(iconFiles());
    if (m_iconRegistry) {
        for (const QString& p : m_iconRegistry->watchedPathsSnapshot()) {
            if (QFileInfo(p).isFile()) filesToWatch.append(p);
        }
    }
    int customAssetCount = 0;
    for (const QString& uAssetRoot : {MxIconRegistry::userIconsDir(), userPacksDir()}) {
        if (!QDir(uAssetRoot).exists()) continue;
        QDirIterator it(uAssetRoot, {QStringLiteral("*.svg"), QStringLiteral("*.png"), QStringLiteral("*.webp"), QStringLiteral("*.json")},
                        QDir::Files, QDirIterator::Subdirectories);
        while (it.hasNext() && customAssetCount < 384) {
            filesToWatch.append(it.next());
            ++customAssetCount;
        }
    }
    filesToWatch.removeDuplicates();
    const QStringList curFiles = m_watcher.files();
    for (const QString& f : filesToWatch) {
        if (QFileInfo::exists(f) && !curFiles.contains(f)) m_watcher.addPath(f);
    }
}

void MxDesignEngine::performDebouncedHotReload() {
    const QSet<QString> changed = m_pendingHotReloadPaths;
    m_pendingHotReloadPaths.clear();

    bool touchesFonts = false;
    bool touchesIcons = false;
    bool touchesThemes = false;
    QString syntaxWarning;
    QSet<QString> brokenPackIds;

    for (const QString& p : changed) {
        // Atomic-Rename-Heilung: falls Datei ersetzt wurde, Inode sofort wieder überwachen
        if (QFileInfo::exists(p) && QFileInfo(p).isFile() && !m_watcher.files().contains(p)) {
            m_watcher.addPath(p);
        }
        const QString lower = p.toLower();
        if (lower.contains(QLatin1String("/fonts")) || lower.endsWith(QLatin1String(".ttf")) || lower.endsWith(QLatin1String(".otf"))) {
            touchesFonts = true;
        }
        if (lower.contains(QLatin1String("/icons")) || lower.endsWith(QLatin1String(".svg"))
            || lower.endsWith(QLatin1String(".png")) || lower.endsWith(QLatin1String(".webp"))) {
            touchesIcons = true;
        }
        if (lower.contains(QLatin1String("/designs")) || lower.contains(QLatin1String(".mxpack"))
            || lower.endsWith(QLatin1String(".json"))) {
            touchesThemes = true;
        }
    }

    // Alle User-Design-JSONs auf Syntaxfehler prüfen, bevor wir den Katalog neu aufbauen
    if (touchesThemes || changed.isEmpty()) {
        for (const QString& dRoot : designDirectories()) {
            QDir uDir(dRoot);
            if (!uDir.exists()) continue;
            for (const QFileInfo& fi : uDir.entryInfoList(QDir::Dirs | QDir::Files | QDir::NoDotAndDotDot)) {
                QString jsonCandidate;
                if (fi.isDir() && QFileInfo::exists(fi.absoluteFilePath() + QStringLiteral("/manifest.json"))) {
                    jsonCandidate = fi.absoluteFilePath() + QStringLiteral("/manifest.json");
                } else if (fi.isFile() && fi.suffix().compare(QLatin1String("json"), Qt::CaseInsensitive) == 0) {
                    jsonCandidate = fi.absoluteFilePath();
                }
                if (!jsonCandidate.isEmpty()) {
                    QString err;
                    if (!isJsonFileValidObject(jsonCandidate, &err)) {
                        const QString pid = inferPackIdFromManifestPath(jsonCandidate);
                        if (!pid.isEmpty()) brokenPackIds.insert(pid);
                        syntaxWarning = QStringLiteral("⚠️ Hot-Reload: JSON-Syntaxfehler in '%1' (%2) – letzter gültiger Stand bleibt aktiv")
                                            .arg(QFileInfo(jsonCandidate).fileName(), err);
                    }
                }
            }
        }
    }

    if (touchesFonts) {
        if (m_fontRegistry) m_fontRegistry->scanDirectoriesQuietly(fontSearchDirectories());
        else MxFontRegistry::scanAndLoadFonts(fontSearchDirectories());
    }

    if (touchesIcons) {
        if (auto* prov = MxIconImageProvider::globalInstance()) prov->clearCache();
        if (m_iconRegistry) {
            m_iconRegistry->reloadIconSets();
            if (!m_iconRegistry->lastWarning().isEmpty() && syntaxWarning.isEmpty()) {
                syntaxWarning = m_iconRegistry->lastWarning();
            }
        }
    }

    if (touchesThemes || changed.isEmpty()) {
        reloadUserDesignsPreservingBroken(brokenPackIds);
    } else {
        refreshHotReloadWatchPaths(m_lastWatchedFiles);
        emit themeChanged();
    }

    if (!syntaxWarning.isEmpty()) {
        setPackStatus(syntaxWarning);
    }
}

void MxDesignEngine::reloadUserDesignsPreservingBroken(const QSet<QString>& brokenPackIds) {
    const QString prevId = m_packs.empty() ? QString() : committedPack().id;
    if (m_fontRegistry) m_fontRegistry->scanDirectoriesQuietly(fontSearchDirectories());
    else MxFontRegistry::scanAndLoadFonts(fontSearchDirectories());

    QStringList watched;
    const QStringList defaultDesignFiles = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/design.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/design.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/design.default.json"),
        QStringLiteral("/usr/share/matrixel/system/design.default.json")
    };

    std::vector<DesignPackSpec> loaded = MxDesignCatalog::loadPacksFromDirectories(
        designDirectories(), defaultDesignFiles, &m_fallbackPack, &watched);
    const QString legacyUserJson = QDir::homePath() + QStringLiteral("/.local/share/matrixel/user-designs.json");
    MxDesignCatalog::appendUserDesignsFromJson(loaded, legacyUserJson, defaultDesignFiles);
    if (QFileInfo::exists(legacyUserJson)) watched.append(legacyUserJson);

    // Gültige Packs im Airbag-Snapshot merken; defekte JSONs durch letzten gültigen Stand ersetzen!
    for (auto& pk : loaded) {
        if (brokenPackIds.contains(pk.id) && m_lastValidPacksById.contains(pk.id)) {
            pk = m_lastValidPacksById.value(pk.id);
        } else {
            m_lastValidPacksById.insert(pk.id, pk);
        }
    }
    for (const QString& brokenId : brokenPackIds) {
        if (!m_lastValidPacksById.contains(brokenId)) continue;
        bool present = false;
        for (const auto& pk : loaded) {
            if (pk.id == brokenId) { present = true; break; }
        }
        if (!present) loaded.push_back(m_lastValidPacksById.value(brokenId));
    }

    if (!loaded.empty()) m_packs = std::move(loaded);
    m_lastWatchedFiles = watched;
    refreshHotReloadWatchPaths(watched);

    if (auto* prov = MxIconImageProvider::globalInstance()) prov->clearCache();
    m_icons = MxDesignCatalog::loadIconsFromFiles(iconFiles());
    ++m_iconRev;

    m_activeIndex = 0;
    if (!prevId.isEmpty()) {
        for (std::size_t i = 0; i < m_packs.size(); ++i) {
            if (m_packs[i].id == prevId) {
                m_activeIndex = i;
                break;
            }
        }
    }
    m_previewIndex = -1;
    rebuildActiveAdjustedPalette();
    syncFontRegistryCurrentPack();
    syncIconRegistryCurrentPack();
    syncSoundAndPersistSelection();
    updateWallpaperSwatches(currentBackdropState().customFile);
    emit catalogChanged();
    emit themeChanged();
}

} // namespace mx
