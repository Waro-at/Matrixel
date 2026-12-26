#pragma once

#include <QDir>
#include <QFileInfo>
#include <QStandardPaths>
#include <QString>
#include <pwd.h>
#include <sys/stat.h>
#include <unistd.h>

namespace mx {

struct MxPosixUserInfo {
    uid_t uid {0};
    QString username;
    QString homeDir;
    QString xdgDataDir;
    QString xdgRuntimeDir;
    QString documentsDir;
    bool isGuest {false};
};

class MxLinuxUserContext {
public:
    static MxPosixUserInfo current() {
        MxPosixUserInfo out;
        out.uid = ::getuid();
        if (const struct passwd* pw = ::getpwuid(out.uid)) {
            out.username = QString::fromLocal8Bit(pw->pw_name);
            out.homeDir = QString::fromLocal8Bit(pw->pw_dir);
        }
        if (out.homeDir.isEmpty()) out.homeDir = QDir::homePath();
        if (out.username.isEmpty()) out.username = QFileInfo(out.homeDir).fileName();

        const QString lower = out.username.toLower();
        out.isGuest = (lower == QStringLiteral("guest") || lower == QStringLiteral("gast")
                       || lower.startsWith(QStringLiteral("guest-")));

        QString dataBase = qEnvironmentVariable("XDG_DATA_HOME");
        if (dataBase.isEmpty()) dataBase = out.homeDir + QStringLiteral("/.local/share");
        out.xdgDataDir = dataBase + QStringLiteral("/matrixel");
        QDir().mkpath(out.xdgDataDir);
        ::chmod(out.xdgDataDir.toUtf8().constData(), 0700);

        QString runBase = qEnvironmentVariable("XDG_RUNTIME_DIR");
        if (runBase.isEmpty()) {
            const QString sysRun = QStringLiteral("/run/user/%1").arg(out.uid);
            runBase = QFileInfo::exists(sysRun) ? sysRun : (QDir::tempPath() + QStringLiteral("/matrixel-run-") + QString::number(out.uid));
        }
        out.xdgRuntimeDir = runBase + QStringLiteral("/matrixel");
        QDir().mkpath(out.xdgRuntimeDir);
        ::chmod(out.xdgRuntimeDir.toUtf8().constData(), 0700);

        QString docs = QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation);
        if (docs.isEmpty()) docs = out.homeDir + QStringLiteral("/Dokumente");
        out.documentsDir = docs;
        return out;
    }

    /** Löst das Heimat-Wurzelverzeichnis dieses Linux-Benutzers komplett ohne feste Benutzernamen auf. */
    static QString userHeimatRoot() {
        const auto u = current();
        const QString baseHeimat = u.homeDir + QStringLiteral("/Matrixel-Heimat");
        const QString exactUserDir = baseHeimat + QStringLiteral("/users/") + u.username;
        if (QFileInfo(exactUserDir).isDir()) return exactUserDir;
        if (QFileInfo(baseHeimat).isDir()) return baseHeimat;
        QDir().mkpath(baseHeimat);
        return baseHeimat;
    }

    static QString userHeimatSubdir(const QString& subName) {
        const QString dir = userHeimatRoot() + QLatin1Char('/') + subName;
        QDir().mkpath(dir);
        return dir;
    }

    /** Löst .os-state-Dateien XDG- & Linux-User-konform auf (inkl. namensfreier Bestands-Erkennung). */
    static QString resolveUserOsStateFile(const QString& fileName) {
        const auto u = current();
        const QString xdgStateDir = u.xdgDataDir + QStringLiteral("/state");
        const QString xdgFile = xdgStateDir + QLatin1Char('/') + fileName;
        if (QFileInfo::exists(xdgFile)) return xdgFile;

        const QString byPosixName = u.homeDir + QStringLiteral("/Matrixel-Heimat/users/") + u.username + QStringLiteral("/.os-state/") + fileName;
        if (QFileInfo::exists(byPosixName)) return byPosixName;

        // Namensfreier Bestands-Scan eigener Unterordner (falls das Linux-Konto z. B. 'matrixel' heißt)
        QDir usersDir(u.homeDir + QStringLiteral("/Matrixel-Heimat/users"));
        if (usersDir.exists()) {
            const auto entries = usersDir.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot);
            for (const QFileInfo& fi : entries) {
                if (fi.fileName().toLower() == QStringLiteral("gast") || fi.ownerId() != u.uid) continue;
                const QString cand = fi.absoluteFilePath() + QStringLiteral("/.os-state/") + fileName;
                if (QFileInfo::exists(cand)) return cand;
            }
        }
        QDir().mkpath(xdgStateDir);
        ::chmod(xdgStateDir.toUtf8().constData(), 0700);
        return xdgFile;
    }

    static QString chatExportDir() {
        return userHeimatSubdir(QStringLiteral("Dokumente/Chat-Exporte"));
    }
};

} // namespace mx
