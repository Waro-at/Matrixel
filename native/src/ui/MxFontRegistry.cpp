#include "ui/MxFontRegistry.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QFontDatabase>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QSaveFile>
#include <algorithm>
#include <cmath>

namespace mx {

namespace {
constexpr qint64 kMaxFontBytes = 32LL * 1024LL * 1024LL;

QStringList splitFontCandidates(const QString& preferred) {
    QStringList cands;
    for (const QString& part : preferred.split(QLatin1Char(','), Qt::SkipEmptyParts)) {
        QString clean = part.trimmed();
        clean.remove(QLatin1Char('\''));
        clean.remove(QLatin1Char('"'));
        if (!clean.isEmpty()) cands.append(clean);
    }
    return cands;
}
} // namespace

QHash<QString, QString>& MxFontRegistry::cache() {
    static QHash<QString, QString> s_cache;
    return s_cache;
}

QHash<QString, QStringList>& MxFontRegistry::loadedFileMap() {
    static QHash<QString, QStringList> s_files;
    return s_files;
}

QString MxFontRegistry::userFontsDirectoryPath() {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/fonts");
}

QStringList MxFontRegistry::defaultSearchDirectories() {
    return {
        userFontsDirectoryPath(),
        QDir::homePath() + QStringLiteral("/.local/share/fonts"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/designs"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/fonts"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/designs"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/fonts"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/designs"),
        QStringLiteral("/usr/share/matrixel/fonts")
    };
}

bool MxFontRegistry::hasValidSfntHeader(const QString& filePath, QString* outReason) {
    QFileInfo fi(filePath);
    if (!fi.exists() || !fi.isFile() || !fi.isReadable()) {
        if (outReason) *outReason = QStringLiteral("Schriftdatei fehlt oder ist nicht lesbar");
        return false;
    }
    const qint64 sz = fi.size();
    if (sz < 64 || sz > kMaxFontBytes) {
        if (outReason) *outReason = QStringLiteral("Ungültige Dateigröße für .ttf/.otf");
        return false;
    }
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly)) {
        if (outReason) *outReason = QStringLiteral("Schriftdatei konnte nicht geöffnet werden");
        return false;
    }
    const QByteArray hdr = f.read(4);
    if (hdr.size() < 4) {
        if (outReason) *outReason = QStringLiteral("Unvollständiger Font-Header");
        return false;
    }
    const bool isTrueType = (static_cast<unsigned char>(hdr[0]) == 0x00
                             && static_cast<unsigned char>(hdr[1]) == 0x01
                             && static_cast<unsigned char>(hdr[2]) == 0x00
                             && static_cast<unsigned char>(hdr[3]) == 0x00);
    const bool isOpenType = (hdr == QByteArrayLiteral("OTTO"));
    const bool isAppleTtf = (hdr == QByteArrayLiteral("true") || hdr == QByteArrayLiteral("typ1"));
    const bool isTtc      = (hdr == QByteArrayLiteral("ttcf"));
    if (!isTrueType && !isOpenType && !isAppleTtf && !isTtc) {
        if (outReason) *outReason = QStringLiteral("Kein gültiges TrueType/OpenType-Binärformat");
        return false;
    }
    return true;
}

bool MxFontRegistry::registerLocalFontFile(const QString& filePath, QStringList* outFamilies, QString* outError) {
    QFileInfo fi(filePath.trimmed());
    const QString canon = fi.exists() ? fi.canonicalFilePath() : filePath.trimmed();
    if (!canon.isEmpty() && loadedFileMap().contains(canon)) {
        if (outFamilies) *outFamilies = loadedFileMap().value(canon);
        return true;
    }

    QString reason;
    if (!hasValidSfntHeader(canon, &reason)) {
        if (outError) *outError = reason;
        return false;
    }

    const int fontId = QFontDatabase::addApplicationFont(canon);
    if (fontId < 0) {
        if (outError) *outError = QStringLiteral("Schriftdatei beschädigt (addApplicationFont fehlgeschlagen)");
        return false;
    }
    const QStringList fams = QFontDatabase::applicationFontFamilies(fontId);
    if (fams.isEmpty()) {
        QFontDatabase::removeApplicationFont(fontId);
        if (outError) *outError = QStringLiteral("Schriftdatei enthält keine gültige Schriftfamilie");
        return false;
    }

    loadedFileMap().insert(canon, fams);
    cache().clear();
    if (outFamilies) *outFamilies = fams;
    return true;
}

void MxFontRegistry::scanAndLoadFonts(const QStringList& searchDirs) {
    QDir().mkpath(userFontsDirectoryPath());
    for (const QString& dir : searchDirs) {
        if (dir.isEmpty() || !QDir(dir).exists()) continue;
        QDirIterator it(dir, {QStringLiteral("*.ttf"), QStringLiteral("*.otf"),
                              QStringLiteral("*.TTF"), QStringLiteral("*.OTF")},
                        QDir::Files, QDirIterator::Subdirectories);
        while (it.hasNext()) {
            registerLocalFontFile(it.next(), nullptr, nullptr);
        }
    }
    cache().clear();
}

int MxFontRegistry::localFontFilesCount() {
    return static_cast<int>(loadedFileMap().size());
}

QStringList MxFontRegistry::localLoadedFamilies() {
    QStringList out;
    for (auto it = loadedFileMap().cbegin(); it != loadedFileMap().cend(); ++it) {
        for (const QString& fam : it.value()) {
            if (!out.contains(fam, Qt::CaseInsensitive)) out.append(fam);
        }
    }
    out.sort(Qt::CaseInsensitive);
    return out;
}

QString MxFontRegistry::findLocalFontFileForFamily(const QString& familyName) {
    const QString target = familyName.trimmed();
    if (target.isEmpty()) return {};
    for (auto it = loadedFileMap().cbegin(); it != loadedFileMap().cend(); ++it) {
        for (const QString& fam : it.value()) {
            if (fam.compare(target, Qt::CaseInsensitive) == 0) return it.key();
        }
    }
    return {};
}

QString MxFontRegistry::pickInstalledFamily(const QStringList& candidates, const QString& ultimateFallback) {
    const QStringList installed = QFontDatabase::families();
    for (const QString& rawCand : candidates) {
        const QString cand = rawCand.trimmed();
        if (cand.isEmpty()) continue;
        for (const QString& fam : installed) {
            if (fam.compare(cand, Qt::CaseInsensitive) == 0) return fam;
        }
        for (const QString& fam : installed) {
            if (fam.startsWith(cand, Qt::CaseInsensitive)) return fam;
        }
    }
    return ultimateFallback;
}

QString MxFontRegistry::resolveSansFamily(const QString& preferred) {
    const QString key = QStringLiteral("sans:") + preferred.toLower();
    auto it = cache().constFind(key);
    if (it != cache().cend()) return it.value();

    QStringList cands = splitFontCandidates(preferred);
    cands << QStringLiteral("Inter") << QStringLiteral("Plus Jakarta Sans")
          << QStringLiteral("Ubuntu Sans") << QStringLiteral("Ubuntu")
          << QStringLiteral("Noto Sans") << QStringLiteral("Liberation Sans")
          << QStringLiteral("DejaVu Sans");
    const QString resolved = pickInstalledFamily(cands, QStringLiteral("Sans Serif"));
    cache().insert(key, resolved);
    return resolved;
}

QString MxFontRegistry::resolveHeadingFamily(const QString& preferred, const QString& fallbackSans) {
    const QString effPref = preferred.trimmed().isEmpty() ? fallbackSans : preferred.trimmed();
    const QString key = QStringLiteral("head:") + effPref.toLower() + QLatin1Char('|') + fallbackSans.toLower();
    auto it = cache().constFind(key);
    if (it != cache().cend()) return it.value();

    QStringList cands = splitFontCandidates(effPref);
    if (!fallbackSans.trimmed().isEmpty()) cands << fallbackSans;
    cands << QStringLiteral("Plus Jakarta Sans") << QStringLiteral("Inter")
          << QStringLiteral("Ubuntu Sans") << QStringLiteral("Noto Sans")
          << QStringLiteral("DejaVu Sans");
    const QString resolved = pickInstalledFamily(cands, fallbackSans.isEmpty() ? QStringLiteral("Sans Serif") : fallbackSans);
    cache().insert(key, resolved);
    return resolved;
}

QString MxFontRegistry::resolveReadingFamily(const QString& preferred, const QString& fallbackSans) {
    const QString key = QStringLiteral("read:") + preferred.toLower() + QLatin1Char('|') + fallbackSans.toLower();
    auto it = cache().constFind(key);
    if (it != cache().cend()) return it.value();

    QStringList cands = splitFontCandidates(preferred);
    if (preferred.contains(QLatin1String("serif"), Qt::CaseInsensitive)
        || preferred.contains(QLatin1String("book"), Qt::CaseInsensitive)
        || preferred.contains(QLatin1String("charter"), Qt::CaseInsensitive)
        || preferred.contains(QLatin1String("garamond"), Qt::CaseInsensitive)) {
        cands << QStringLiteral("Noto Serif") << QStringLiteral("Liberation Serif")
              << QStringLiteral("DejaVu Serif") << QStringLiteral("URW Bookman");
    }
    cands << fallbackSans;
    const QString resolved = pickInstalledFamily(cands, fallbackSans.isEmpty() ? QStringLiteral("Sans Serif") : fallbackSans);
    cache().insert(key, resolved);
    return resolved;
}

QString MxFontRegistry::resolveMonoFamily(const QString& preferred) {
    const QString key = QStringLiteral("mono:") + preferred.toLower();
    auto it = cache().constFind(key);
    if (it != cache().cend()) return it.value();

    QStringList cands = splitFontCandidates(preferred);
    cands << QStringLiteral("JetBrains Mono") << QStringLiteral("Fira Code")
          << QStringLiteral("Ubuntu Sans Mono") << QStringLiteral("Ubuntu Mono")
          << QStringLiteral("Liberation Mono") << QStringLiteral("DejaVu Sans Mono")
          << QStringLiteral("Noto Mono");
    const QString resolved = pickInstalledFamily(cands, QStringLiteral("Monospace"));
    cache().insert(key, resolved);
    return resolved;
}

} // namespace mx
