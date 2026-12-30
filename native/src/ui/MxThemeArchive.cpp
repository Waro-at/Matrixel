#include "ui/MxDesignEngine.hpp"
#include "ui/MxFontRegistry.hpp"
#include "ui/MxIconImageProvider.hpp"
#include "ui/MxIconRegistry.hpp"
#include "ui/MxSoundEngine.hpp"
#include "ui/MxZipArchive.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonParseError>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QProcess>
#include <QRegularExpression>
#include <QSaveFile>
#include <QSet>
#include <QStandardPaths>
#include <QUrl>
#include <QUuid>

namespace mx {

namespace {

QString sanitizeArchiveSlug(const QString& raw) {
    QString s = raw.trimmed().toLower();
    s.replace(QRegularExpression(QStringLiteral("[^a-z0-9_-]+")), QStringLiteral("-"));
    s.remove(QRegularExpression(QStringLiteral("^-+|-+$")));
    return s.isEmpty() ? QStringLiteral("custom-theme") : s.left(48);
}

void copyDirTree(const QString& srcPath, const QString& dstPath) {
    QDir src(srcPath);
    if (!src.exists()) return;
    QDir().mkpath(dstPath);
    for (const QFileInfo& fi : src.entryInfoList(QDir::Files | QDir::Dirs | QDir::NoDotAndDotDot)) {
        const QString target = dstPath + QLatin1Char('/') + fi.fileName();
        if (fi.isDir()) {
            copyDirTree(fi.absoluteFilePath(), target);
        } else {
            QFile::remove(target);
            QFile::copy(fi.absoluteFilePath(), target);
        }
    }
}

void appendFolderToZipEntries(const QString& folderPath,
                              const QString& zipPrefix,
                              std::vector<MxZipEntry>& entries,
                              QSet<QString>& seenRelPaths) {
    QDir baseDir(folderPath);
    if (!baseDir.exists()) return;
    QDirIterator it(folderPath, QDir::Files, QDirIterator::Subdirectories);
    while (it.hasNext()) {
        const QString absFile = it.next();
        const QString relInside = baseDir.relativeFilePath(absFile);
        const QString relZip = zipPrefix.isEmpty() ? relInside : (zipPrefix + QLatin1Char('/') + relInside);
        if (seenRelPaths.contains(relZip) || !MxZipArchive::isAllowedThemeAssetExtension(relZip)) continue;
        if (!MxZipArchive::isSafeRelativeAssetPath(relZip, false, nullptr)) continue;
        QFile f(absFile);
        if (f.size() <= MxZipArchive::kMaxSingleEntryBytes && f.open(QIODevice::ReadOnly)) {
            entries.push_back(MxZipEntry{relZip, f.readAll()});
            seenRelPaths.insert(relZip);
        }
    }
}

QString defaultDownloadsDirectory() {
    const QString stdDl = QStandardPaths::writableLocation(QStandardPaths::DownloadLocation);
    const QString dir = stdDl.isEmpty() ? (QDir::homePath() + QStringLiteral("/Downloads")) : stdDl;
    QDir().mkpath(dir);
    return dir;
}

} // namespace

DesignPackSpec MxDesignEngine::buildEffectiveExportSpec() const {
    DesignPackSpec exported = currentPack();
    exported.light = m_effectiveLight;
    exported.dark = m_effectiveDark;
    if (cornerRadiusOverride() >= 0) {
        exported.radiusCard = radiusCard();
        exported.radiusControl = radiusControl();
        exported.radiusBtn = radiusBtn();
        exported.radiusInput = radiusInput();
        exported.radiusWindow = radiusWindow();
        exported.radiusModal = radiusModal();
    }
    exported.defaultPatternId = activePatternId();
    exported.defaultPatternOpacity = activePatternOpacity();
    exported.iconSetId = iconSetId();
    exported.soundProfile = soundPack();
    if (m_fontRegistry) {
        exported.fontSans = m_fontRegistry->requestedSans();
        exported.fontMono = m_fontRegistry->requestedMono();
        exported.fontHeading = m_fontRegistry->requestedHeading();
        exported.fontReading = exported.fontSans;
        exported.letterSpacing = m_fontRegistry->letterSpacing();
        exported.lineHeight = m_fontRegistry->lineHeight();
    }
    return exported;
}

QString MxDesignEngine::exportActiveTheme(const QString& targetFilePath) {
    const DesignPackSpec exported = buildEffectiveExportSpec();
    const QString slug = sanitizeArchiveSlug(exported.id);
    QString outPath = targetFilePath.trimmed();
    if (outPath.startsWith(QLatin1String("file://"))) outPath = QUrl(outPath).toLocalFile();
    if (outPath.isEmpty()) {
        outPath = defaultDownloadsDirectory() + QLatin1Char('/') + slug + QStringLiteral(".mxtheme");
    } else if (!outPath.endsWith(QLatin1String(".mxtheme"), Qt::CaseInsensitive)
               && !outPath.endsWith(QLatin1String(".zip"), Qt::CaseInsensitive)) {
        outPath += QStringLiteral(".mxtheme");
    }

    std::vector<MxZipEntry> entries;
    QSet<QString> seenPaths;

    // 1) Design-JSON (manifest.json inkl. 4 Säulen + soundPack + iconSet + typography)
    QJsonObject manifestObj = MxDesignCatalog::packToJsonObject(exported);
    manifestObj.insert(QStringLiteral("format"), QStringLiteral("mxtheme-v2"));
    manifestObj.insert(QStringLiteral("iconSet"), exported.iconSetId);
    manifestObj.insert(QStringLiteral("soundPack"), exported.soundProfile);
    entries.push_back(MxZipEntry{
        QStringLiteral("manifest.json"),
        QJsonDocument(manifestObj).toJson(QJsonDocument::Indented)
    });
    seenPaths.insert(QStringLiteral("manifest.json"));

    // 2) Bestehende Pack-Assets (icons/, fonts/, patterns/, sounds/)
    for (const QString& d : designDirectories()) {
        for (const QString& sub : {exported.id, exported.id + QStringLiteral(".mxpack")}) {
            const QString cand = d + QLatin1Char('/') + sub;
            if (QDir(cand).exists()) {
                for (const QString& assetSub : {QStringLiteral("icons"), QStringLiteral("fonts"),
                                                QStringLiteral("patterns"), QStringLiteral("sounds")}) {
                    appendFolderToZipEntries(cand + QLatin1Char('/') + assetSub, assetSub, entries, seenPaths);
                }
            }
        }
    }

    // 3) Benutzerimportierte Custom-Fonts aus ~/.local/share/matrixel/fonts/ bündeln
    for (const QString& fam : {exported.fontSans, exported.fontMono, exported.fontHeading}) {
        const QString localFont = MxFontRegistry::findLocalFontFileForFamily(fam);
        if (!localFont.isEmpty() && localFont.startsWith(MxFontRegistry::userFontsDirectoryPath())) {
            const QString rel = QStringLiteral("fonts/") + QFileInfo(localFont).fileName();
            if (!seenPaths.contains(rel) && MxZipArchive::isSafeRelativeAssetPath(rel, false, nullptr)) {
                QFile ff(localFont);
                if (ff.open(QIODevice::ReadOnly)) {
                    entries.push_back(MxZipEntry{rel, ff.readAll()});
                    seenPaths.insert(rel);
                }
            }
        }
    }

    // 4) Benutzerdefiniertes Icon-Set unter ~/.local/share/matrixel/icons/<setId>/ inkl. manifest.json bündeln
    for (const QString& candIconDir : {
             MxIconRegistry::userIconsDir() + QLatin1Char('/') + exported.iconSetId,
             MxIconRegistry::userIconsDir() + QStringLiteral("/sets/") + exported.iconSetId}) {
        if (QDir(candIconDir).exists()) {
            appendFolderToZipEntries(candIconDir, QStringLiteral("iconsets/") + exported.iconSetId, entries, seenPaths);
            break;
        }
    }

    // 5) Optionales SoundPack-JSON bündeln (cosmos-chime | matrix-click | custom; bei silent stumm)
    if (exported.soundProfile != QLatin1String("silent") && exported.soundProfile != QLatin1String("none")
        && !seenPaths.contains(QStringLiteral("sounds/soundpack.json"))) {
        const QString envShare = qEnvironmentVariable("MATRIXEL_SHARE_DIR").trimmed();
        QStringList soundCands = {
            QDir::homePath() + QStringLiteral("/.local/share/matrixel/sounds/") + exported.soundProfile + QStringLiteral(".json")
        };
        if (!envShare.isEmpty()) soundCands.append(QDir::cleanPath(envShare + QStringLiteral("/sounds/")) + QLatin1Char('/') + exported.soundProfile + QStringLiteral(".json"));
        soundCands.append({
            QCoreApplication::applicationDirPath() + QStringLiteral("/../share/sounds/") + exported.soundProfile + QStringLiteral(".json"),
            QCoreApplication::applicationDirPath() + QStringLiteral("/../native/share/sounds/") + exported.soundProfile + QStringLiteral(".json"),
            QDir::homePath() + QStringLiteral("/Matrixel/native/share/sounds/") + exported.soundProfile + QStringLiteral(".json"),
            QStringLiteral("/home/matrixel/Matrixel/native/share/sounds/") + exported.soundProfile + QStringLiteral(".json"),
            QStringLiteral("/usr/share/matrixel/sounds/") + exported.soundProfile + QStringLiteral(".json")
        });
        for (const QString& sc : soundCands) {
            QFile sf(sc);
            if (sf.exists() && sf.open(QIODevice::ReadOnly)) {
                entries.push_back(MxZipEntry{QStringLiteral("sounds/soundpack.json"), sf.readAll()});
                seenPaths.insert(QStringLiteral("sounds/soundpack.json"));
                break;
            }
        }
    }

    QString zipErr;
    if (!MxZipArchive::writeZip(outPath, entries, &zipErr)) {
        setPackStatus(QStringLiteral("⚠️ .mxtheme Export fehlgeschlagen: %1").arg(zipErr));
        return {};
    }

    const QString tresorDl = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Downloads/designs");
    if (QDir(QDir::homePath() + QStringLiteral("/Matrixel-Tresor")).exists()) {
        QDir().mkpath(tresorDl);
        const QString mirror = tresorDl + QLatin1Char('/') + slug + QStringLiteral(".mxtheme");
        QFile::remove(mirror);
        QFile::copy(outPath, mirror);
    }

    setPackStatus(QStringLiteral("✅ .mxtheme exportiert nach %1").arg(outPath));
    return outPath;
}

bool MxDesignEngine::importThemeArchive(const QString& localPath) {
    QString clean = localPath.trimmed();
    if (clean.startsWith(QLatin1String("file://"))) clean = QUrl(clean).toLocalFile();
    const QFileInfo fi(clean);
    if (!fi.exists() || !fi.isFile()) {
        setPackStatus(QStringLiteral("⚠️ .mxtheme Datei nicht gefunden: %1").arg(clean));
        return false;
    }

    const QString stageDir = QDir::tempPath() + QStringLiteral("/mxtheme-import-")
                           + QUuid::createUuid().toString(QUuid::WithoutBraces);
    QString zipErr;
    if (!MxZipArchive::extractValidatedThemeZip(clean, stageDir, &zipErr)) {
        QDir(stageDir).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ .mxtheme abgelehnt: %1").arg(zipErr));
        return false;
    }

    // Manifest suchen (manifest.json oder theme.json in Root oder 1 Unterordner)
    QString manifestFile;
    for (const QString& candName : {QStringLiteral("manifest.json"), QStringLiteral("theme.json")}) {
        if (QFileInfo::exists(stageDir + QLatin1Char('/') + candName)) {
            manifestFile = stageDir + QLatin1Char('/') + candName;
            break;
        }
    }
    if (manifestFile.isEmpty()) {
        for (const QFileInfo& sub : QDir(stageDir).entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot)) {
            if (QFileInfo::exists(sub.absoluteFilePath() + QStringLiteral("/manifest.json"))) {
                manifestFile = sub.absoluteFilePath() + QStringLiteral("/manifest.json");
                break;
            }
        }
    }
    if (manifestFile.isEmpty()) {
        QDir(stageDir).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ Ungültiges .mxtheme: manifest.json fehlt"));
        return false;
    }

    QFile mf(manifestFile);
    QJsonParseError perr {};
    const QJsonDocument doc = mf.open(QIODevice::ReadOnly) ? QJsonDocument::fromJson(mf.readAll(), &perr) : QJsonDocument();
    mf.close();
    if (perr.error != QJsonParseError::NoError || !doc.isObject()) {
        QDir(stageDir).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ Ungültiges .mxtheme: defektes Manifest-JSON"));
        return false;
    }

    QJsonObject manifestObj = doc.object();
    const bool hasThemeContent = manifestObj.contains(QStringLiteral("light"))
                              || manifestObj.contains(QStringLiteral("dark"))
                              || manifestObj.contains(QStringLiteral("colors"))
                              || manifestObj.contains(QStringLiteral("name"));
    if (!hasThemeContent) {
        QDir(stageDir).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ Ungültiges .mxtheme: Manifest enthält keine Design-Definition"));
        return false;
    }

    const QString themeRoot = QFileInfo(manifestFile).absolutePath();
    QString baseId = fi.completeBaseName();
    if (baseId.endsWith(QLatin1String(".mxtheme"), Qt::CaseInsensitive)) baseId.chop(8);
    const QString packId = sanitizeArchiveSlug(manifestObj.value(QStringLiteral("id")).toString(baseId));
    manifestObj.insert(QStringLiteral("id"), packId);

    // 1) Enthaltene Custom-Icon-Sets (iconsets/<setId>/ sowie icons/<setId>/-Unterordner) installieren
    for (const QString& subRoot : {themeRoot + QStringLiteral("/iconsets"), themeRoot + QStringLiteral("/icons")}) {
        QDir iconsetsStage(subRoot);
        if (!iconsetsStage.exists()) continue;
        for (const QFileInfo& isub : iconsetsStage.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot)) {
            const QString cleanSetId = MxIconRegistry::sanitizeIconToken(isub.fileName()).toLower();
            if (!cleanSetId.isEmpty()) {
                const QString dstIconSet = MxIconRegistry::userIconsDir() + QLatin1Char('/') + cleanSetId;
                copyDirTree(isub.absoluteFilePath(), dstIconSet);
            }
        }
    }

    // 2) Enthaltene Custom-Fonts validieren (SFNT-Header-Prüfung) & nach ~/.local/share/matrixel/fonts/ übernehmen
    QDir fontsStage(themeRoot + QStringLiteral("/fonts"));
    if (fontsStage.exists()) {
        QDir().mkpath(MxFontRegistry::userFontsDirectoryPath());
        for (const QFileInfo& ffi : fontsStage.entryInfoList({QStringLiteral("*.ttf"), QStringLiteral("*.otf")}, QDir::Files)) {
            QStringList loadedFams;
            if (MxFontRegistry::registerLocalFontFile(ffi.absoluteFilePath(), &loadedFams)) {
                const QString dstFont = MxFontRegistry::userFontsDirectoryPath() + QLatin1Char('/') + ffi.fileName();
                if (!QFileInfo::exists(dstFont)) QFile::copy(ffi.absoluteFilePath(), dstFont);
            } else {
                QFile::remove(ffi.absoluteFilePath());
            }
        }
    }

    // 3) Design-Pack atomar nach ~/.local/share/matrixel/designs/<packId>.mxpack installieren
    QDir().mkpath(userPacksDir());
    const QString dstPackDir = userPacksDir() + QLatin1Char('/') + packId + QStringLiteral(".mxpack");
    QDir(dstPackDir).removeRecursively();
    QDir().mkpath(dstPackDir);
    for (const QString& sub : {QStringLiteral("icons"), QStringLiteral("fonts"),
                               QStringLiteral("patterns"), QStringLiteral("sounds")}) {
        if (QDir(themeRoot + QLatin1Char('/') + sub).exists()) {
            copyDirTree(themeRoot + QLatin1Char('/') + sub, dstPackDir + QLatin1Char('/') + sub);
        }
    }
    QSaveFile outMf(dstPackDir + QStringLiteral("/manifest.json"));
    if (!outMf.open(QIODevice::WriteOnly)
        || outMf.write(QJsonDocument(manifestObj).toJson(QJsonDocument::Indented)) < 0
        || !outMf.commit()) {
        QDir(stageDir).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ Konnte importiertes .mxtheme Manifest nicht schreiben"));
        return false;
    }

    QDir(stageDir).removeRecursively();

    // Eigen-Overrides für diese Pack-ID zurücksetzen, damit alle 4 Säulen des .mxtheme unverfälscht greifen
    m_backdropByTheme.remove(packId);
    saveBackdropStates();
    if (auto* prov = MxIconImageProvider::globalInstance()) prov->clearCache();
    if (m_iconRegistry) m_iconRegistry->reloadIconSets();
    reloadUserDesigns();
    setActiveId(packId);
    setPackStatus(QStringLiteral("✅ .mxtheme importiert & aktiviert: %1").arg(activeName()));
    return true;
}

QString MxDesignEngine::exportActivePackArchive() {
    const DesignPackSpec exported = buildEffectiveExportSpec();
    const QString dlDir = defaultDownloadsDirectory();
    const QString stageRoot = QDir::tempPath() + QStringLiteral("/mxpack-export-") + QUuid::createUuid().toString(QUuid::WithoutBraces);
    const QString packDirName = exported.id + QStringLiteral(".mxpack");
    const QString stagePackDir = stageRoot + QLatin1Char('/') + packDirName;
    QDir().mkpath(stagePackDir);

    for (const QString& d : designDirectories()) {
        for (const QString& sub : {exported.id, packDirName}) {
            const QString cand = d + QLatin1Char('/') + sub;
            if (QDir(cand).exists()) { copyDirTree(cand, stagePackDir); break; }
        }
    }
    MxDesignCatalog::savePackToJsonFile(exported, stagePackDir + QStringLiteral("/manifest.json"));

    const QString outArchive = dlDir + QLatin1Char('/') + exported.id + QStringLiteral(".mxpack.tar.gz");
    QFile::remove(outArchive);
    QProcess tar;
    tar.start(QStringLiteral("tar"), {QStringLiteral("-czf"), outArchive, QStringLiteral("-C"), stageRoot, packDirName});
    const bool ok = tar.waitForFinished(8000) && tar.exitCode() == 0 && QFileInfo::exists(outArchive);
    QDir(stageRoot).removeRecursively();

    if (ok) {
        setPackStatus(QStringLiteral("📦 Exportiert nach %1").arg(outArchive));
        return outArchive;
    }
    setPackStatus(QStringLiteral("⚠️ Export fehlgeschlagen"));
    return {};
}

bool MxDesignEngine::importPackArchiveOrFolder(const QString& localPath) {
    QString clean = localPath.trimmed();
    if (clean.startsWith(QLatin1String("file://"))) clean = QUrl(clean).toLocalFile();
    const QFileInfo fi(clean);
    if (!fi.exists()) {
        setPackStatus(QStringLiteral("⚠️ Datei nicht gefunden: %1").arg(clean));
        return false;
    }

    // Erkenne .mxtheme / .zip per Dateiendung ODER ZIP-Magic-Bytes (PK\x03\x04)
    if (fi.isFile()) {
        bool isZip = clean.endsWith(QLatin1String(".mxtheme"), Qt::CaseInsensitive)
                  || clean.endsWith(QLatin1String(".zip"), Qt::CaseInsensitive);
        if (!isZip) {
            QFile probe(clean);
            if (probe.open(QIODevice::ReadOnly)) {
                const QByteArray head = probe.read(4);
                isZip = (head.size() == 4 && head[0] == 'P' && head[1] == 'K' && head[2] == 3 && head[3] == 4);
            }
        }
        if (isZip) return importThemeArchive(clean);
    }

    QDir().mkpath(userPacksDir());
    if (fi.isFile() && clean.endsWith(QLatin1String(".json"), Qt::CaseInsensitive)) {
        QFile f(clean);
        if (!f.open(QIODevice::ReadOnly)) return false;
        const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
        if (obj.isEmpty()) return false;
        const QString id = sanitizeArchiveSlug(obj.value(QStringLiteral("id")).toString(fi.baseName()));
        const QString dstDir = userPacksDir() + QLatin1Char('/') + id + QStringLiteral(".mxpack");
        QDir().mkpath(dstDir);
        QSaveFile out(dstDir + QStringLiteral("/manifest.json"));
        if (!out.open(QIODevice::WriteOnly) || out.write(QJsonDocument(obj).toJson(QJsonDocument::Indented)) < 0 || !out.commit()) return false;
        reloadUserDesigns();
        setActiveId(id);
        setPackStatus(QStringLiteral("✅ Design importiert: %1").arg(activeName()));
        return true;
    }

    if (fi.isDir() && QFileInfo::exists(clean + QStringLiteral("/manifest.json"))) {
        QFile mf(clean + QStringLiteral("/manifest.json"));
        if (!mf.open(QIODevice::ReadOnly)) return false;
        const QJsonObject obj = QJsonDocument::fromJson(mf.readAll()).object();
        QString base = fi.fileName();
        if (base.endsWith(QLatin1String(".mxpack"))) base.chop(7);
        const QString id = sanitizeArchiveSlug(obj.value(QStringLiteral("id")).toString(base));
        const QString dstDir = userPacksDir() + QLatin1Char('/') + id + QStringLiteral(".mxpack");
        QDir(dstDir).removeRecursively();
        copyDirTree(clean, dstDir);
        reloadUserDesigns();
        setActiveId(id);
        setPackStatus(QStringLiteral("✅ Paket-Ordner aktiviert: %1").arg(activeName()));
        return true;
    }

    const QString tmpExtract = QDir::tempPath() + QStringLiteral("/mxpack-import-") + QUuid::createUuid().toString(QUuid::WithoutBraces);
    QDir().mkpath(tmpExtract);
    QProcess tar;
    tar.start(QStringLiteral("tar"), {QStringLiteral("-xzf"), clean, QStringLiteral("-C"), tmpExtract});
    if (!tar.waitForFinished(10000) || tar.exitCode() != 0) {
        QDir(tmpExtract).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ Archiv konnte nicht entpackt werden"));
        return false;
    }

    QString foundManifestDir;
    if (QFileInfo::exists(tmpExtract + QStringLiteral("/manifest.json"))) {
        foundManifestDir = tmpExtract;
    } else {
        QDirIterator it(tmpExtract, {QStringLiteral("manifest.json")}, QDir::Files, QDirIterator::Subdirectories);
        if (it.hasNext()) foundManifestDir = QFileInfo(it.next()).absolutePath();
    }
    if (foundManifestDir.isEmpty()) {
        QDir(tmpExtract).removeRecursively();
        setPackStatus(QStringLiteral("⚠️ Keine manifest.json im Paket gefunden"));
        return false;
    }
    QDirIterator cleanIt(foundManifestDir, QDir::Files, QDirIterator::Subdirectories);
    while (cleanIt.hasNext()) {
        const QString fp = cleanIt.next();
        if (!MxZipArchive::isAllowedThemeAssetExtension(fp)) QFile::remove(fp);
    }
    const bool res = importPackArchiveOrFolder(foundManifestDir);
    QDir(tmpExtract).removeRecursively();
    return res;
}

void MxDesignEngine::installPackFromUrl(const QString& urlText) {
    const QUrl url(urlText.trimmed());
    if (!url.isValid() || (url.scheme() != QLatin1String("http") && url.scheme() != QLatin1String("https"))) {
        setPackStatus(QStringLiteral("⚠️ Bitte gültige http(s)://-URL angeben"));
        return;
    }
    setPackStatus(QStringLiteral("⏳ Lade Design-Paket von %1 …").arg(url.host()));
    auto* nam = new QNetworkAccessManager(this);
    QNetworkRequest req(url);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
    QNetworkReply* reply = nam->get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, nam]() {
        reply->deleteLater();
        nam->deleteLater();
        if (reply->error() != QNetworkReply::NoError) {
            setPackStatus(QStringLiteral("⚠️ Download-Fehler: %1").arg(reply->errorString()));
            return;
        }
        const QByteArray bytes = reply->readAll();
        if (bytes.isEmpty() || bytes.size() > 32 * 1024 * 1024) {
            setPackStatus(QStringLiteral("⚠️ Ungültige Paketgröße"));
            return;
        }
        const bool isZip = (bytes.size() >= 4 && bytes[0] == 'P' && bytes[1] == 'K' && bytes[2] == 3 && bytes[3] == 4);
        const bool looksJson = !isZip && bytes.trimmed().startsWith('{');
        const QString ext = isZip ? QStringLiteral(".mxtheme")
                                  : (looksJson ? QStringLiteral(".json") : QStringLiteral(".mxpack.tar.gz"));
        const QString tmpFile = QDir::tempPath() + QStringLiteral("/mx-dl-")
                              + QUuid::createUuid().toString(QUuid::WithoutBraces) + ext;
        QFile f(tmpFile);
        if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            f.write(bytes);
            f.close();
            importPackArchiveOrFolder(tmpFile);
            QFile::remove(tmpFile);
        }
    });
}

} // namespace mx
