#include "files/MxFileManager.hpp"
#include "compositor/MxWaylandAppLauncher.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QStandardPaths>
#include <QUrl>

#include <algorithm>
#include <filesystem>

namespace fs = std::filesystem;

namespace mx {

namespace {
QString formatHumanSize(qint64 bytes) {
    if (bytes < 1024) return QStringLiteral("%1 B").arg(bytes);
    if (bytes < 1024 * 1024) return QStringLiteral("%1 KB").arg(bytes / 1024.0, 0, 'f', 1);
    if (bytes < 1024LL * 1024LL * 1024LL) return QStringLiteral("%1 MB").arg(bytes / (1024.0 * 1024.0), 0, 'f', 1);
    return QStringLiteral("%1 GB").arg(bytes / (1024.0 * 1024.0 * 1024.0), 0, 'f', 2);
}

QString formatHumanRights(const QFileInfo& info) {
    const auto perms = info.permissions();
    const bool groupOrOther = (perms & QFileDevice::ReadGroup) || (perms & QFileDevice::ReadOther);
    if (!groupOrOther) {
        return QStringLiteral("Geschützt (Privat)");
    }
    if (info.isWritable()) {
        return QStringLiteral("Lesen & Bearbeiten");
    }
    return QStringLiteral("Nur Lesen");
}

QString chooseEntryIcon(const QFileInfo& info) {
    if (info.isDir()) {
        const QString n = info.fileName().toLower();
        if (n == QStringLiteral("privat")) return QStringLiteral("🔒");
        if (n == QStringLiteral("gemeinsam")) return QStringLiteral("🏠");
        if (n == QStringLiteral("atelier") || n == QStringLiteral("screenshots")) return QStringLiteral("🎨");
        if (n == QStringLiteral("downloads")) return QStringLiteral("📥");
        return QStringLiteral("📁");
    }
    const QString ext = info.suffix().toLower();
    if (ext == QStringLiteral("pdf")) return QStringLiteral("📕");
    if (ext == QStringLiteral("odt") || ext == QStringLiteral("docx") || ext == QStringLiteral("doc")) return QStringLiteral("📄");
    if (ext == QStringLiteral("png") || ext == QStringLiteral("webp") || ext == QStringLiteral("jpg") || ext == QStringLiteral("jpeg") || ext == QStringLiteral("gif")) return QStringLiteral("🖼️");
    if (ext == QStringLiteral("cpp") || ext == QStringLiteral("hpp") || ext == QStringLiteral("ts") || ext == QStringLiteral("tsx") || ext == QStringLiteral("qml")) return QStringLiteral("⚙️");
    if (ext == QStringLiteral("md") || ext == QStringLiteral("txt") || ext == QStringLiteral("json")) return QStringLiteral("📝");
    if (ext == QStringLiteral("tar") || ext == QStringLiteral("gz") || ext == QStringLiteral("zip") || ext == QStringLiteral("apk") || ext == QStringLiteral("appimage")) return QStringLiteral("📦");
    return QStringLiteral("📄");
}
} // namespace

// ============================================================================
// MxDirectoryPaneModel
// ============================================================================

MxDirectoryPaneModel::MxDirectoryPaneModel(const QSet<QString>* sharedLocks, QObject* parent)
    : QAbstractListModel(parent)
    , m_sharedLocks(sharedLocks) {
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, [this](const QString&) {
        reload();
    });
}

int MxDirectoryPaneModel::rowCount(const QModelIndex& parent) const {
    if (parent.isValid()) return 0;
    return static_cast<int>(m_entries.size());
}

QVariant MxDirectoryPaneModel::data(const QModelIndex& index, int role) const {
    if (!index.isValid() || index.row() < 0 || static_cast<std::size_t>(index.row()) >= m_entries.size()) {
        return {};
    }
    const FileEntryItem& item = m_entries[static_cast<std::size_t>(index.row())];
    switch (role) {
        case NameRole: return item.name;
        case PathRole: return item.fullPath;
        case IsDirRole: return item.isDir;
        case SizeLabelRole: return item.sizeLabel;
        case ModifiedLabelRole: return item.modifiedLabel;
        case RightsLabelRole: return item.rightsLabel;
        case IconRole: return item.icon;
        case KiLockedRole: return item.kiLocked;
        default: return {};
    }
}

QHash<int, QByteArray> MxDirectoryPaneModel::roleNames() const {
    return {
        {NameRole, "name"},
        {PathRole, "path"},
        {IsDirRole, "isDir"},
        {SizeLabelRole, "sizeLabel"},
        {ModifiedLabelRole, "modifiedLabel"},
        {RightsLabelRole, "rightsLabel"},
        {IconRole, "icon"},
        {KiLockedRole, "kiLocked"},
    };
}

bool MxDirectoryPaneModel::openOrEnsureDirectory(const QString& primaryPath, const QString& fallbackPath) {
    QString target = primaryPath.trimmed();
    if (!target.isEmpty()) {
        QFileInfo fi(target);
        if (!fi.exists() && target.startsWith(QDir::homePath() + QStringLiteral("/Matrixel-Heimat"))) {
            QDir().mkpath(target);
            if (target.contains(QStringLiteral("/Privat"), Qt::CaseInsensitive)) {
                QFile::setPermissions(target, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
            }
        }
        if (QFileInfo(target).isDir()) {
            setCurrentPath(target);
            return true;
        }
    }
    if (!fallbackPath.trimmed().isEmpty() && QFileInfo(fallbackPath.trimmed()).isDir()) {
        setCurrentPath(fallbackPath.trimmed());
        return true;
    }
    setCurrentPath(QDir::homePath());
    return false;
}

void MxDirectoryPaneModel::setCurrentPath(const QString& path) {
    const QFileInfo fi(path);
    if (!fi.exists() || !fi.isDir()) {
        return;
    }
    const QString clean = fi.canonicalFilePath().isEmpty() ? fi.absoluteFilePath() : fi.canonicalFilePath();
    if (clean == m_currentPath && !m_entries.empty()) {
        return;
    }
    if (!m_currentPath.isEmpty()) {
        m_watcher.removePath(m_currentPath);
    }
    m_currentPath = clean;
    m_watcher.addPath(m_currentPath);
    emit pathChanged();
    reload();
}

void MxDirectoryPaneModel::setShowHidden(bool show) {
    if (m_showHidden == show) return;
    m_showHidden = show;
    reload();
}

void MxDirectoryPaneModel::goUp() {
    if (m_currentPath.isEmpty()) return;
    QDir d(m_currentPath);
    if (d.cdUp()) {
        setCurrentPath(d.absolutePath());
    }
}

void MxDirectoryPaneModel::reload() {
    beginResetModel();
    m_entries.clear();

    if (!m_currentPath.isEmpty()) {
        std::error_code ec;
        const fs::path rootPath(m_currentPath.toStdString());
        for (const auto& dirEntry : fs::directory_iterator(rootPath, fs::directory_options::skip_permission_denied, ec)) {
            const QString fullPath = QString::fromStdString(dirEntry.path().string());
            const QFileInfo qfi(fullPath);
            const QString fname = qfi.fileName();
            if (!m_showHidden && fname.startsWith(QLatin1Char('.'))) {
                continue;
            }

            FileEntryItem item;
            item.name = fname;
            item.fullPath = fullPath;
            item.isDir = qfi.isDir();
            item.sizeBytes = item.isDir ? 0 : qfi.size();
            item.sizeLabel = item.isDir ? QStringLiteral("Ordner") : formatHumanSize(item.sizeBytes);
            item.modifiedLabel = qfi.lastModified().toString(QStringLiteral("dd.MM.yyyy HH:mm"));
            item.rightsLabel = formatHumanRights(qfi);
            item.icon = chooseEntryIcon(qfi);
            item.kiLocked = (m_sharedLocks && m_sharedLocks->contains(fullPath))
                || fname.compare(QStringLiteral("Privat"), Qt::CaseInsensitive) == 0;
            m_entries.push_back(std::move(item));
        }

        std::sort(m_entries.begin(), m_entries.end(), [](const FileEntryItem& a, const FileEntryItem& b) {
            if (a.isDir != b.isDir) return a.isDir > b.isDir;
            return QString::compare(a.name, b.name, Qt::CaseInsensitive) < 0;
        });
    }

    endResetModel();
    emit entriesChanged();
}

// ============================================================================
// MxFileManager
// ============================================================================

MxFileManager::MxFileManager(MxWaylandAppLauncher* waylandLauncher, QObject* parent)
    : QObject(parent)
    , m_waylandLauncher(waylandLauncher)
    , m_leftPane(&m_kiLockedPaths, this)
    , m_rightPane(&m_kiLockedPaths, this) {

    loadLocksFromDisk();

    const QString home = QDir::homePath();
    const QString heimat = QFileInfo(home + QStringLiteral("/Matrixel-Heimat")).isDir()
        ? (home + QStringLiteral("/Matrixel-Heimat"))
        : home;
    const QString downloads = QFileInfo(home + QStringLiteral("/Downloads")).isDir()
        ? (home + QStringLiteral("/Downloads"))
        : home;

    m_leftPane.setCurrentPath(heimat);
    m_rightPane.setCurrentPath(downloads);
}

void MxFileManager::setSplitView(bool enabled) {
    if (m_splitView == enabled) return;
    m_splitView = enabled;
    emit splitViewChanged();
}

QVariantList MxFileManager::quickPlaces() const {
    const QString home = QDir::homePath();
    struct PlaceSpec { QString label; QString icon; QString relPath; };
    const std::vector<PlaceSpec> specs = {
        {QStringLiteral("Heimat"), QStringLiteral("👤"), QStringLiteral("/Matrixel-Heimat")},
        {QStringLiteral("Gemeinsam"), QStringLiteral("🏠"), QStringLiteral("/Matrixel-Heimat/Gemeinsam")},
        {QStringLiteral("Privat"), QStringLiteral("🔒"), QStringLiteral("/Matrixel-Heimat/Privat")},
        {QStringLiteral("Downloads"), QStringLiteral("📥"), QStringLiteral("/Downloads")},
        {QStringLiteral("Tresor"), QStringLiteral("🛡️"), QStringLiteral("/Matrixel-Tresor")},
        {QStringLiteral("Matrixel-Repo"), QStringLiteral("⚙️"), QStringLiteral("/Matrixel")},
    };

    QVariantList out;
    for (const auto& sp : specs) {
        const QString full = home + sp.relPath;
        if (QFileInfo(full).isDir()) {
            QVariantMap m;
            m[QStringLiteral("label")] = sp.label;
            m[QStringLiteral("icon")] = sp.icon;
            m[QStringLiteral("path")] = full;
            out.append(m);
        }
    }
    return out;
}

QString MxFileManager::lockStorePath() const {
    const QString dirPath = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system");
    QDir().mkpath(dirPath);
    return dirPath + QStringLiteral("/native-ki-locks.json");
}

void MxFileManager::loadLocksFromDisk() {
    QFile f(lockStorePath());
    if (!f.open(QIODevice::ReadOnly)) return;
    const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
    if (!doc.isArray()) return;
    for (const QJsonValue& v : doc.array()) {
        if (v.isString()) {
            m_kiLockedPaths.insert(v.toString());
        }
    }
}

void MxFileManager::saveLocksToDisk() const {
    QJsonArray arr;
    for (const QString& p : m_kiLockedPaths) {
        arr.append(p);
    }
    QFile f(lockStorePath());
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f.write(QJsonDocument(arr).toJson(QJsonDocument::Compact));
    }
}

void MxFileManager::refreshBothPanes() {
    m_leftPane.reload();
    m_rightPane.reload();
}

void MxFileManager::toggleKiLock(const QString& targetPath) {
    if (targetPath.isEmpty()) return;
    if (m_kiLockedPaths.contains(targetPath)) {
        m_kiLockedPaths.remove(targetPath);
        m_statusMessage = QStringLiteral("🔓 KI-Schloss gelöst: ") + QFileInfo(targetPath).fileName();
    } else {
        m_kiLockedPaths.insert(targetPath);
        m_statusMessage = QStringLiteral("🔒 Vor KI-Zugriff geschützt: ") + QFileInfo(targetPath).fileName();
    }
    saveLocksToDisk();
    refreshBothPanes();
    emit statusChanged();
}

void MxFileManager::openQuickLook(const QString& targetPath) {
    const QFileInfo fi(targetPath);
    if (!fi.exists()) return;

    m_quickLookTitle = fi.fileName() + QStringLiteral(" · ") + (fi.isDir() ? QStringLiteral("Ordner") : formatHumanSize(fi.size()));
    if (fi.isDir()) {
        QDir d(targetPath);
        const QStringList children = d.entryList(QDir::NoDotAndDotDot | QDir::AllEntries);
        m_quickLookContent = QStringLiteral("📁 Ordner-Pfad: %1\nEinträge: %2\nRechte: %3\n\nErste Einträge:\n• %4")
                                 .arg(targetPath)
                                 .arg(children.size())
                                 .arg(formatHumanRights(fi))
                                 .arg(children.mid(0, 20).join(QStringLiteral("\n• ")));
    } else {
        QFile f(targetPath);
        if (f.open(QIODevice::ReadOnly)) {
            const QByteArray sample = f.read(16384);
            if (sample.contains('\0')) {
                m_quickLookContent = QStringLiteral("📦 Binär-/Mediendatei\nPfad: %1\nGröße: %2\nGeändert: %3\n\nTipp: Klicke auf '🪟 In Wayland-Spalte öffnen', um PDF/Dokumente direkt einzubetten!")
                                         .arg(targetPath, formatHumanSize(fi.size()), fi.lastModified().toString(QStringLiteral("dd.MM.yyyy HH:mm")));
            } else {
                m_quickLookContent = QString::fromUtf8(sample);
            }
        }
    }
    m_quickLookOpen = true;
    emit quickLookChanged();
}

void MxFileManager::closeQuickLook() {
    m_quickLookOpen = false;
    emit quickLookChanged();
}

bool MxFileManager::createFolder(const QString& parentDir, const QString& folderName) {
    const QString cleanName = folderName.trimmed();
    if (parentDir.isEmpty() || cleanName.isEmpty() || cleanName.contains(QLatin1Char('/'))) {
        return false;
    }
    QDir d(parentDir);
    if (d.mkdir(cleanName)) {
        m_statusMessage = QStringLiteral("📁 Neuer Ordner angelegt: ") + cleanName;
        refreshBothPanes();
        emit statusChanged();
        return true;
    }
    return false;
}

bool MxFileManager::moveToTrash(const QString& targetPath) {
    const QFileInfo fi(targetPath);
    if (!fi.exists()) return false;

    // Echter FreeDesktop.org Linux-Papierkorb (~/.local/share/Trash/files + .trashinfo)
    const QString trashBase = QDir::homePath() + QStringLiteral("/.local/share/Trash");
    const QString filesDir = trashBase + QStringLiteral("/files");
    const QString infoDir = trashBase + QStringLiteral("/info");
    QDir().mkpath(filesDir);
    QDir().mkpath(infoDir);

    QString destName = fi.fileName();
    int counter = 1;
    while (QFileInfo::exists(filesDir + QLatin1Char('/') + destName)) {
        destName = QStringLiteral("%1_%2").arg(fi.fileName()).arg(++counter);
    }

    std::error_code ec;
    fs::rename(fs::path(targetPath.toStdString()), fs::path((filesDir + QLatin1Char('/') + destName).toStdString()), ec);
    if (ec) {
        return false;
    }

    QFile infoFile(infoDir + QLatin1Char('/') + destName + QStringLiteral(".trashinfo"));
    if (infoFile.open(QIODevice::WriteOnly | QIODevice::Truncate | QIODevice::Text)) {
        const QString meta = QStringLiteral("[Trash Info]\nPath=%1\nDeletionDate=%2\n")
                                 .arg(QString::fromUtf8(QUrl::toPercentEncoding(targetPath, "/")),
                                      QDateTime::currentDateTime().toString(QStringLiteral("yyyy-MM-ddTHH:mm:ss")));
        infoFile.write(meta.toUtf8());
    }

    m_statusMessage = QStringLiteral("🗑️ Sicher in den Linux-Papierkorb gelegt: ") + fi.fileName();
    refreshBothPanes();
    emit statusChanged();
    return true;
}

bool MxFileManager::copyToOtherPane(const QString& sourcePath, bool fromLeftToRight) {
    const QFileInfo src(sourcePath);
    const QString targetDir = fromLeftToRight ? m_rightPane.currentPath() : m_leftPane.currentPath();
    if (!src.exists() || targetDir.isEmpty() || src.absolutePath() == targetDir) {
        return false;
    }

    const fs::path dstPath = fs::path(targetDir.toStdString()) / src.fileName().toStdString();
    std::error_code ec;
    fs::copy(fs::path(sourcePath.toStdString()), dstPath, fs::copy_options::recursive | fs::copy_options::overwrite_existing, ec);
    if (ec) {
        m_statusMessage = QStringLiteral("❌ Kopieren fehlgeschlagen: ") + QString::fromStdString(ec.message());
        emit statusChanged();
        return false;
    }
    m_statusMessage = QStringLiteral("📋 Nach '%1' kopiert: %2").arg(QFileInfo(targetDir).fileName(), src.fileName());
    refreshBothPanes();
    emit statusChanged();
    return true;
}

QString MxFileManager::openInEmbeddedWayland(const QString& filePath) {
    const QFileInfo fi(filePath);
    if (!fi.exists() || !m_waylandLauncher) {
        return QStringLiteral("wayland");
    }
    const QString ext = fi.suffix().toLower();
    if (ext == QStringLiteral("pdf")) {
        m_waylandLauncher->launchApp(QStringLiteral("evince"), {filePath});
        m_statusMessage = QStringLiteral("📕 PDF '%1' im Wayland-Compositor eingebettet").arg(fi.fileName());
        emit statusChanged();
        return QStringLiteral("wayland");
    }
    if (ext == QStringLiteral("odt") || ext == QStringLiteral("docx") || ext == QStringLiteral("doc")
        || ext == QStringLiteral("ods") || ext == QStringLiteral("xlsx") || ext == QStringLiteral("rtf")
        || ext == QStringLiteral("txt") || ext == QStringLiteral("md")) {
        m_waylandLauncher->launchApp(
            QStringLiteral("libreoffice"),
            {QStringLiteral("--nologo"), QStringLiteral("--norestore"),
             QStringLiteral("-env:UserInstallation=file:///tmp/mx-lo-wayland"), filePath}
        );
        m_statusMessage = QStringLiteral("📄 '%1' in LibreOffice (Wayland-Spalte) eingebettet").arg(fi.fileName());
        emit statusChanged();
        return QStringLiteral("wayland");
    }
    openQuickLook(filePath);
    return QStringLiteral("quicklook");
}


bool MxFileManager::openOrEnsureDirectory(const QString& primaryPath, const QString& fallbackPath) {
    const bool ok = m_leftPane.openOrEnsureDirectory(primaryPath, fallbackPath);
    if (ok) {
        m_statusMessage = QStringLiteral("📂 Geöffnet: %1").arg(m_leftPane.currentPath());
        emit statusChanged();
    }
    return ok;
}

QVariantList MxFileManager::listDirectoryEntries(const QString& dirPath, bool showHidden) const {
    QVariantList out;
    QDir dir(dirPath);
    if (!dir.exists()) return out;
    QDir::Filters filters = QDir::AllEntries | QDir::NoDotAndDotDot;
    if (showHidden) filters |= QDir::Hidden;
    const QFileInfoList list = dir.entryInfoList(filters, QDir::DirsFirst | QDir::Name | QDir::IgnoreCase);
    for (const QFileInfo& fi : list) {
        if (fi.fileName() == QStringLiteral(".matrixel-ai-lock")) continue;
        QVariantMap m;
        const QString full = fi.absoluteFilePath();
        const bool locked = m_kiLockedPaths.contains(full)
            || full.contains(QStringLiteral("/Privat"))
            || QFileInfo::exists(full + QStringLiteral("/.matrixel-ai-lock"));
        m.insert(QStringLiteral("name"), fi.fileName());
        m.insert(QStringLiteral("path"), full);
        m.insert(QStringLiteral("isDir"), fi.isDir());
        m.insert(QStringLiteral("sizeLabel"), fi.isDir()
            ? QStringLiteral("Ordner")
            : QStringLiteral("%1 KB").arg(qMax<qint64>(1, fi.size() / 1024)));
        m.insert(QStringLiteral("modifiedLabel"), fi.lastModified().toString(QStringLiteral("dd.MM. HH:mm")));
        m.insert(QStringLiteral("kiLocked"), locked);
        const QString ext = fi.suffix().toLower();
        QString icon = fi.isDir() ? QStringLiteral("📁") : QStringLiteral("📄");
        if (!fi.isDir()) {
            if (ext == QStringLiteral("md") || ext == QStringLiteral("txt")) icon = QStringLiteral("📝");
            else if (ext == QStringLiteral("png") || ext == QStringLiteral("webp") || ext == QStringLiteral("jpg") || ext == QStringLiteral("jpeg") || ext == QStringLiteral("gif")) icon = QStringLiteral("🖼️");
            else if (ext == QStringLiteral("pdf")) icon = QStringLiteral("📕");
            else if (ext == QStringLiteral("cpp") || ext == QStringLiteral("hpp") || ext == QStringLiteral("qml") || ext == QStringLiteral("ts")) icon = QStringLiteral("🧩");
        }
        m.insert(QStringLiteral("icon"), icon);
        out.push_back(m);
    }
    return out;
}

QString MxFileManager::readTextFile(const QString& filePath) const {
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text)) return QString();
    return QString::fromUtf8(f.read(512 * 1024));
}

bool MxFileManager::writeTextFile(const QString& filePath, const QString& content) {
    QFileInfo fi(filePath);
    QDir().mkpath(fi.absolutePath());
    QFile tmp(filePath + QStringLiteral(".tmp"));
    if (!tmp.open(QIODevice::WriteOnly | QIODevice::Truncate | QIODevice::Text)) return false;
    tmp.write(content.toUtf8());
    tmp.flush();
    tmp.close();
    QFile::remove(filePath);
    const bool ok = tmp.rename(filePath);
    if (ok) {
        m_statusMessage = QStringLiteral("💾 Gespeichert: %1").arg(fi.fileName());
        refreshBothPanes();
        emit statusChanged();
    }
    return ok;
}

bool MxFileManager::renameEntry(const QString& fullPath, const QString& newName) {
    const QString clean = newName.trimmed();
    if (clean.isEmpty() || clean.contains(QLatin1Char('/'))) return false;
    const QFileInfo fi(fullPath);
    if (!fi.exists()) return false;
    const QString target = fi.dir().filePath(clean);
    if (QFileInfo::exists(target)) return false;
    const bool ok = QDir().rename(fullPath, target);
    if (ok) {
        m_statusMessage = QStringLiteral("✏️ Umbenannt zu: %1").arg(clean);
        refreshBothPanes();
        emit statusChanged();
    }
    return ok;
}


bool MxFileManager::copyEntryToDir(const QString& sourcePath, const QString& destDir) {
    QFileInfo src(sourcePath);
    if (!src.exists() || !src.isFile() || destDir.isEmpty()) return false;
    QDir d(destDir);
    if (!d.exists()) return false;
    const QString target = d.filePath(src.fileName());
    if (QFile::exists(target)) QFile::remove(target);
    const bool ok = QFile::copy(sourcePath, target);
    m_leftPane.reload();
    m_rightPane.reload();
    return ok;
}

bool MxFileManager::createSubfolder(const QString& parentDir, const QString& name) {
    if (parentDir.isEmpty() || name.trimmed().isEmpty()) return false;
    QDir d(parentDir);
    const bool ok = d.mkdir(name.trimmed());
    m_leftPane.reload();
    m_rightPane.reload();
    return ok;
}

} // namespace mx
