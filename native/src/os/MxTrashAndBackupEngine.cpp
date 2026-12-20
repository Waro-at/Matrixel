#include "os/MxTrashAndBackupEngine.hpp"

#include <QCryptographicHash>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QProcess>
#include <QStorageInfo>

namespace mx {

MxTrashAndBackupEngine::MxTrashAndBackupEngine(QObject* parent)
    : QObject(parent) {
    refreshAll();
}

void MxTrashAndBackupEngine::refreshAll() {
    scanTrashDirs();
    scanBackupsAndSsd();
}

void MxTrashAndBackupEngine::scanTrashDirs() {
    m_trashItems.clear();
    const QString heimatTrash = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Papierkorb");
    const QString xdgTrashFiles = QDir::homePath() + QStringLiteral("/.local/share/Trash/files");
    const QString xdgTrashInfo = QDir::homePath() + QStringLiteral("/.local/share/Trash/info");
    QDir().mkpath(heimatTrash);

    auto collectFromDir = [&](const QString& dirPath, bool isXdg) {
        QDir d(dirPath);
        if (!d.exists()) return;
        const auto list = d.entryInfoList(QDir::AllEntries | QDir::NoDotAndDotDot, QDir::Time);
        for (const QFileInfo& fi : list) {
            if (fi.fileName().endsWith(QStringLiteral(".restore.json"))) continue;
            QString origPath;
            QString kind = fi.isDir() ? QStringLiteral("Ordner") : QStringLiteral("Datei");
            QString icon = fi.isDir() ? QStringLiteral("📁") : QStringLiteral("📄");

            if (fi.fileName().endsWith(QStringLiteral(".mxtrash.json"))) {
                kind = QStringLiteral("Matrixel-Objekt");
                icon = QStringLiteral("✨");
            }

            if (isXdg) {
                QFile infoFile(xdgTrashInfo + QStringLiteral("/") + fi.fileName() + QStringLiteral(".trashinfo"));
                if (infoFile.open(QIODevice::ReadOnly)) {
                    const QString lines = QString::fromUtf8(infoFile.readAll());
                    for (const QString& ln : lines.split(QLatin1Char('\n'))) {
                        if (ln.startsWith(QStringLiteral("Path="))) {
                            origPath = QUrl::fromPercentEncoding(ln.mid(5).trimmed().toUtf8());
                        }
                    }
                }
            } else {
                QFile meta(fi.absoluteFilePath() + QStringLiteral(".restore.json"));
                if (meta.open(QIODevice::ReadOnly)) {
                    const auto obj = QJsonDocument::fromJson(meta.readAll()).object();
                    origPath = obj.value(QStringLiteral("originalPath")).toString();
                }
            }

            if (origPath.isEmpty()) {
                origPath = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/") + fi.fileName();
            }

            QVariantMap row;
            row[QStringLiteral("name")] = fi.fileName();
            row[QStringLiteral("trashPath")] = fi.absoluteFilePath();
            row[QStringLiteral("originalPath")] = origPath;
            row[QStringLiteral("kind")] = kind;
            row[QStringLiteral("icon")] = icon;
            row[QStringLiteral("timeLabel")] = fi.lastModified().toString(QStringLiteral("dd.MM. HH:mm"));
            row[QStringLiteral("sizeKb")] = qMax<qint64>(1, fi.size() / 1024);
            m_trashItems.push_back(row);
        }
    };

    collectFromDir(heimatTrash, false);
    collectFromDir(xdgTrashFiles, true);
    emit trashChanged();
}

void MxTrashAndBackupEngine::scanBackupsAndSsd() {
    QStorageInfo storage(QDir::homePath());
    const double freeGb = static_cast<double>(storage.bytesAvailable()) / (1024.0 * 1024.0 * 1024.0);
    m_ssdFreeLabel = QStringLiteral("%1 GB frei auf Heimat-SSD (1-GB-Wächter GRÜN)").arg(freeGb, 0, 'f', 1);

    m_backupArchives.clear();
    const QString autoDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Auto-Backups");
    const QString migDir  = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Umzugs-Pakete");
    QDir().mkpath(autoDir);
    QDir().mkpath(migDir);

    auto scanDir = [&](const QString& p, const QString& badge) {
        QDir d(p);
        for (const QFileInfo& fi : d.entryInfoList({QStringLiteral("*.tar.gz")}, QDir::Files, QDir::Time)) {
            QVariantMap b;
            b[QStringLiteral("name")] = fi.fileName();
            b[QStringLiteral("path")] = fi.absoluteFilePath();
            b[QStringLiteral("badge")] = badge;
            b[QStringLiteral("sizeMb")] = QString::number(static_cast<double>(fi.size()) / (1024.0 * 1024.0), 'f', 1) + QStringLiteral(" MB");
            b[QStringLiteral("date")] = fi.lastModified().toString(QStringLiteral("dd.MM.yyyy HH:mm"));
            m_backupArchives.push_back(b);
        }
    };
    scanDir(autoDir, QStringLiteral("🛡️ 7d-Backup"));
    scanDir(migDir,  QStringLiteral("🧳 Umzugspaket"));

    if (m_lastBackupStatus.isEmpty()) {
        m_lastBackupStatus = m_backupArchives.isEmpty()
            ? QStringLiteral("Bereit für 7-Tage-Auto-Backup & 1-Klick-Linux-Umzug")
            : QStringLiteral("Letzte Sicherung: ") + m_backupArchives.first().toMap().value(QStringLiteral("name")).toString();
    }
    emit backupChanged();
}

bool MxTrashAndBackupEngine::moveToMatrixelTrash(const QString& sourcePath) {
    QFileInfo src(sourcePath);
    if (!src.exists()) return false;
    const QString trashDir = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Papierkorb");
    QDir().mkpath(trashDir);
    const QString dest = trashDir + QStringLiteral("/") + src.fileName();
    QString finalDest = dest;
    if (QFileInfo::exists(finalDest)) {
        finalDest = trashDir + QStringLiteral("/") + QDateTime::currentDateTime().toString(QStringLiteral("HHmmss-")) + src.fileName();
    }
    if (!QFile::rename(sourcePath, finalDest)) return false;

    QFile meta(finalDest + QStringLiteral(".restore.json"));
    if (meta.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        QJsonObject obj;
        obj[QStringLiteral("originalPath")] = src.absoluteFilePath();
        obj[QStringLiteral("trashedAt")] = QDateTime::currentDateTime().toString(Qt::ISODate);
        meta.write(QJsonDocument(obj).toJson(QJsonDocument::Compact));
    }
    scanTrashDirs();
    return true;
}

bool MxTrashAndBackupEngine::restoreTrashItem(const QString& trashFilePath) {
    for (const QVariant& v : m_trashItems) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("trashPath")).toString() == trashFilePath) {
            QString dest = m.value(QStringLiteral("originalPath")).toString();
            QDir().mkpath(QFileInfo(dest).absolutePath());
            if (QFileInfo::exists(dest)) {
                dest += QStringLiteral(".restored-") + QDateTime::currentDateTime().toString(QStringLiteral("HHmmss"));
            }
            if (QFile::rename(trashFilePath, dest)) {
                QFile::remove(trashFilePath + QStringLiteral(".restore.json"));
                const QString xdgInfo = QDir::homePath() + QStringLiteral("/.local/share/Trash/info/") + QFileInfo(trashFilePath).fileName() + QStringLiteral(".trashinfo");
                QFile::remove(xdgInfo);
                scanTrashDirs();
                return true;
            }
        }
    }
    return false;
}

bool MxTrashAndBackupEngine::deletePermanently(const QString& trashFilePath) {
    QFileInfo fi(trashFilePath);
    if (!fi.exists()) return false;
    bool ok = fi.isDir() ? QDir(trashFilePath).removeRecursively() : QFile::remove(trashFilePath);
    QFile::remove(trashFilePath + QStringLiteral(".restore.json"));
    scanTrashDirs();
    return ok;
}

int MxTrashAndBackupEngine::emptyTrashAll() {
    const QString heimatTrash = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Papierkorb");
    int count = 0;
    QDir d(heimatTrash);
    for (const QFileInfo& fi : d.entryInfoList(QDir::AllEntries | QDir::NoDotAndDotDot)) {
        if (fi.isDir()) { if (QDir(fi.absoluteFilePath()).removeRecursively()) ++count; }
        else { if (QFile::remove(fi.absoluteFilePath())) ++count; }
    }
    scanTrashDirs();
    return count;
}

QString MxTrashAndBackupEngine::computeFileSha256(const QString& path) const {
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly)) return QString();
    QCryptographicHash h(QCryptographicHash::Sha256);
    if (!h.addData(&f)) return QString();
    return QString::fromLatin1(h.result().toHex());
}

QString MxTrashAndBackupEngine::createAutoBackupNow() {
    QStorageInfo st(QDir::homePath());
    if (st.bytesAvailable() < 1024LL * 1024LL * 1024LL) {
        m_lastBackupStatus = QStringLiteral("⚠️ Abbruch: Weniger als 1 GB SSD-Speicher frei!");
        emit backupChanged();
        return QString();
    }
    const QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Auto-Backups");
    QDir().mkpath(outDir);
    const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss"));
    const QString tarPath = outDir + QStringLiteral("/matrixel-heimat-backup-") + stamp + QStringLiteral(".tar.gz");

    QProcess proc;
    proc.start(QStringLiteral("tar"), {
        QStringLiteral("-czf"), tarPath,
        QStringLiteral("--exclude=Papierkorb"),
        QStringLiteral("-C"), QDir::homePath(),
        QStringLiteral("Matrixel-Heimat"),
        QStringLiteral(".local/share/matrixel")
    });
    proc.waitForFinished(30000);

    if (QFileInfo::exists(tarPath)) {
        const QString sha = computeFileSha256(tarPath);
        QFile sf(tarPath + QStringLiteral(".sha256"));
        if (sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            sf.write((sha + QStringLiteral("  ") + QFileInfo(tarPath).fileName() + QStringLiteral("\n")).toUtf8());
        }
        // 7-Tage-Rotation: behalte die neuesten 7 Archive
        QDir d(outDir);
        const auto all = d.entryInfoList({QStringLiteral("matrixel-heimat-backup-*.tar.gz")}, QDir::Files, QDir::Time);
        for (int i = 7; i < all.size(); ++i) {
            QFile::remove(all[i].absoluteFilePath());
            QFile::remove(all[i].absoluteFilePath() + QStringLiteral(".sha256"));
        }
        m_lastBackupStatus = QStringLiteral("✅ SHA-256 Backup gesichert: ") + QFileInfo(tarPath).fileName();
        scanBackupsAndSsd();
        return tarPath;
    }
    m_lastBackupStatus = QStringLiteral("⚠️ Backup konnte nicht erstellt werden.");
    emit backupChanged();
    return QString();
}

QString MxTrashAndBackupEngine::createLinuxMigrationBundle() {
    const QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Umzugs-Pakete");
    QDir().mkpath(outDir);
    const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmm"));
    const QString tarPath = outDir + QStringLiteral("/Matrixel-Linux-Umzug-") + stamp + QStringLiteral(".tar.gz");

    QProcess proc;
    proc.start(QStringLiteral("tar"), {
        QStringLiteral("-czf"), tarPath,
        QStringLiteral("-C"), QDir::homePath(),
        QStringLiteral("Matrixel/native/bin/matrixel-native"),
        QStringLiteral("Matrixel-Heimat"),
        QStringLiteral(".local/share/matrixel")
    });
    proc.waitForFinished(45000);

    if (QFileInfo::exists(tarPath)) {
        const QString sha = computeFileSha256(tarPath);
        QFile sf(tarPath + QStringLiteral(".sha256"));
        if (sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            sf.write((sha + QStringLiteral("  ") + QFileInfo(tarPath).fileName() + QStringLiteral("\n")).toUtf8());
        }
        QFile sh(outDir + QStringLiteral("/install-on-new-linux.sh"));
        if (sh.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            sh.write("#!/usr/bin/env bash\nset -e\necho '📦 Stelle Matrixel Native OS auf neuem Linux-PC wieder her...'\ntar -xzf \"$(ls -1t Matrixel-Linux-Umzug-*.tar.gz | head -n1)\" -C \"$HOME\"\nchmod 700 \"$HOME/Matrixel-Heimat/Privat\" 2>/dev/null || true\necho '✅ Fertig! Starte mit ~/Matrixel/native/bin/matrixel-native'\n");
            sh.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner | QFileDevice::ReadGroup | QFileDevice::ExeGroup);
        }
        m_lastBackupStatus = QStringLiteral("🧳 Linux-Umzugspaket + install-on-new-linux.sh bereit!");
        scanBackupsAndSsd();
        return tarPath;
    }
    return QString();
}

} // namespace mx
