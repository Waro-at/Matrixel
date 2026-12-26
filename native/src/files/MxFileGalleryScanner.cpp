#include "os/MxLinuxUserContext.hpp"
#include "MxFileManager.hpp"
#include <QDir>
#include <QFileInfo>
#include <QDateTime>
#include <QStandardPaths>
#include <QSet>
#include <QHash>
#include <algorithm>

namespace mx {

QVariantList MxFileManager::scanGalleryImages(const QString& sourceScope) const {
    QVariantList out;
    const QString home = QDir::homePath();
    const QString userRoot = MxLinuxUserContext::userHeimatRoot();
    QStringList roots;
    if (sourceScope == QLatin1String("screenshots")) {
        roots << userRoot + QStringLiteral("/Screenshots") << home + QStringLiteral("/Bilder/Screenshots") << home + QStringLiteral("/Pictures/Screenshots");
    } else if (sourceScope == QLatin1String("pictures")) {
        roots << userRoot + QStringLiteral("/Bilder") << home + QStringLiteral("/Bilder") << home + QStringLiteral("/Pictures");
    } else if (sourceScope == QLatin1String("studio")) {
        roots << userRoot + QStringLiteral("/Atelier") << home + QStringLiteral("/Matrixel-Heimat/Atelier");
    } else if (sourceScope == QLatin1String("sketches")) {
        roots << userRoot + QStringLiteral("/Skizzen")
              << QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation) + QStringLiteral("/matrixel/sketches");
    } else {
        roots << userRoot + QStringLiteral("/Screenshots")
              << userRoot + QStringLiteral("/Bilder")
              << userRoot + QStringLiteral("/Atelier")
              << userRoot + QStringLiteral("/Skizzen")
              << QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation) + QStringLiteral("/matrixel/sketches")
              << home + QStringLiteral("/Bilder");
    }
    const QStringList exts = {
        QStringLiteral("*.png"), QStringLiteral("*.jpg"), QStringLiteral("*.jpeg"),
        QStringLiteral("*.webp"), QStringLiteral("*.gif"), QStringLiteral("*.bmp"), QStringLiteral("*.svg")
    };
    QSet<QString> seen;
    struct EntryTmp { QDateTime mtime; QVariantMap map; };
    QVector<EntryTmp> collected;
    for (const QString& r : roots) {
        QDir dir(r);
        if (!dir.exists()) continue;
        const QFileInfoList list = dir.entryInfoList(exts, QDir::Files | QDir::Readable, QDir::Time);
        for (const QFileInfo& fi : list) {
            const QString canon = fi.canonicalFilePath();
            if (canon.isEmpty() || seen.contains(canon)) continue;
            seen.insert(canon);
            QVariantMap m;
            m.insert(QStringLiteral("name"), fi.fileName());
            m.insert(QStringLiteral("path"), fi.absoluteFilePath());
            m.insert(QStringLiteral("folder"), fi.dir().dirName());
            m.insert(QStringLiteral("sizeKb"), qMax<qint64>(1, fi.size() / 1024));
            m.insert(QStringLiteral("dateLabel"), fi.lastModified().toString(QStringLiteral("dd.MM.yyyy HH:mm")));
            m.insert(QStringLiteral("isGif"), fi.suffix().compare(QStringLiteral("gif"), Qt::CaseInsensitive) == 0);
            collected.push_back({fi.lastModified(), m});
            if (collected.size() >= 180) break;
        }
    }
    std::sort(collected.begin(), collected.end(), [](const EntryTmp& a, const EntryTmp& b) {
        return a.mtime > b.mtime;
    });
    for (const auto& item : collected) out.push_back(item.map);
    return out;
}

} // namespace mx
