#include "ui/MxIconRegistry.hpp"
#include "ui/MxDesignEngine.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonParseError>
#include <QMutexLocker>
#include <QRegularExpression>

namespace mx {

namespace {

MxIconRegistry* g_iconRegistryInstance = nullptr;

const QStringList kBuiltinSetOrder = {
    QStringLiteral("studio-clean"),
    QStringLiteral("cosmos-crystal"),
    QStringLiteral("matrix-neon"),
    QStringLiteral("retro-pixel")
};

const QStringList kIconExts = {
    QStringLiteral(".svg"),
    QStringLiteral(".png"),
    QStringLiteral(".webp")
};

QStringList designSearchRoots() {
    const QString home = QDir::homePath();
    const QString appDir = QCoreApplication::applicationDirPath();
    return {
        home + QStringLiteral("/.local/share/matrixel/designs"),
        home + QStringLiteral("/Matrixel/native/share/designs"),
        appDir + QStringLiteral("/../share/designs"),
        QStringLiteral("/usr/share/matrixel/designs")
    };
}

} // namespace

MxIconRegistry::MxIconRegistry(QObject* parent) : QObject(parent) {
    g_iconRegistryInstance = this;
    QDir().mkpath(userIconsDir());
    reloadIconSets();
}

MxIconRegistry* MxIconRegistry::globalInstance() {
    return g_iconRegistryInstance;
}

void MxIconRegistry::attachDesignEngine(MxDesignEngine* designEngine) {
    m_designEngine = designEngine;
    if (m_designEngine) {
        syncFromPackSetId(m_designEngine->iconSetId(), m_designEngine->activeId());
    }
}

QString MxIconRegistry::userIconsDir() {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/icons");
}

QStringList MxIconRegistry::systemIconsRootDirs() {
    const QString home = QDir::homePath();
    const QString appDir = QCoreApplication::applicationDirPath();
    const QString envShare = qEnvironmentVariable("MATRIXEL_SHARE_DIR").trimmed();
    QStringList dirs;
    if (!envShare.isEmpty()) dirs.append(QDir::cleanPath(envShare + QStringLiteral("/icons")));
    dirs.append({
        QDir::cleanPath(appDir + QStringLiteral("/../share/icons")),
        QDir::cleanPath(appDir + QStringLiteral("/../native/share/icons")),
        home + QStringLiteral("/Matrixel/native/share/icons"),
        QStringLiteral("/home/matrixel/Matrixel/native/share/icons"),
        QStringLiteral("/usr/share/matrixel/icons")
    });
    dirs.removeDuplicates();
    return dirs;
}

QString MxIconRegistry::sanitizeIconToken(const QString& raw) {
    QString s = raw.trimmed();
    if (s.isEmpty() || s.contains(QLatin1String("..")) || s.contains(QLatin1Char('/'))
        || s.contains(QLatin1Char('\\')) || s.contains(QChar(0))) {
        return {};
    }
    static const QRegularExpression kSafeRe(QStringLiteral("^[A-Za-z0-9._-]+$"));
    if (!kSafeRe.match(s).hasMatch()) return {};
    return s;
}

QString MxIconRegistry::normalizeSetId(const QString& rawSetId, const QString& packId) {
    const QString clean = sanitizeIconToken(rawSetId).toLower();
    if (clean.isEmpty() || clean == QLatin1String("minimal") || clean == QLatin1String("default")) {
        const QString pk = packId.trimmed().toLower();
        if (pk == QLatin1String("matrix")) return QStringLiteral("matrix-neon");
        if (pk == QLatin1String("cosmos") || pk == QLatin1String("glass")
            || pk == QLatin1String("princess") || pk == QLatin1String("disney")) {
            return QStringLiteral("cosmos-crystal");
        }
        if (pk == QLatin1String("retro95") || pk == QLatin1String("lego") || pk == QLatin1String("winxp")) {
            return QStringLiteral("retro-pixel");
        }
        return QStringLiteral("studio-clean");
    }
    return clean;
}

IconSetManifestSpec MxIconRegistry::defaultBuiltinSpec(const QString& setId) const {
    IconSetManifestSpec spec;
    spec.id = setId;
    spec.fallbackSet = QStringLiteral("studio-clean");
    spec.tintable = true;
    spec.tintRaster = false;
    spec.pixelPerfect = (setId == QLatin1String("retro-pixel"));
    if (setId == QLatin1String("studio-clean")) {
        spec.name = QStringLiteral("Studio Clean");
        spec.description = QStringLiteral("Klare Präzisions-Vektorlinie (Standard)");
    } else if (setId == QLatin1String("cosmos-crystal")) {
        spec.name = QStringLiteral("Cosmos Crystal");
        spec.description = QStringLiteral("Feine Kristall-Facetten mit Akzentpunkten");
    } else if (setId == QLatin1String("matrix-neon")) {
        spec.name = QStringLiteral("Matrix Neon");
        spec.description = QStringLiteral("Messerscharfe 90°-Terminal-Geometrie");
    } else if (setId == QLatin1String("retro-pixel")) {
        spec.name = QStringLiteral("Retro Pixel");
        spec.description = QStringLiteral("Knackige Pixelkanten ohne Weichzeichner");
    } else {
        spec.name = setId;
    }
    return spec;
}

bool MxIconRegistry::parseSetManifestFile(const QString& manifestPath,
                                          IconSetManifestSpec& inoutSpec,
                                          QString* outErr) const {
    QFile f(manifestPath);
    if (!f.open(QIODevice::ReadOnly)) return false;
    const QByteArray raw = f.readAll();
    QJsonParseError perr {};
    const QJsonDocument doc = QJsonDocument::fromJson(raw, &perr);
    if (perr.error != QJsonParseError::NoError || !doc.isObject()) {
        if (outErr) *outErr = perr.errorString();
        return false;
    }
    const QJsonObject o = doc.object();
    const QString name = o.value(QStringLiteral("name")).toString().trimmed();
    if (!name.isEmpty()) inoutSpec.name = name;
    const QString desc = o.value(QStringLiteral("description")).toString().trimmed();
    if (!desc.isEmpty()) inoutSpec.description = desc;
    const QString ver = o.value(QStringLiteral("version")).toString().trimmed();
    if (!ver.isEmpty()) inoutSpec.version = ver;
    if (o.contains(QStringLiteral("tintable"))) inoutSpec.tintable = o.value(QStringLiteral("tintable")).toBool(true);
    if (o.contains(QStringLiteral("tintRaster"))) inoutSpec.tintRaster = o.value(QStringLiteral("tintRaster")).toBool(false);
    if (o.contains(QStringLiteral("pixelPerfect"))) inoutSpec.pixelPerfect = o.value(QStringLiteral("pixelPerfect")).toBool(false);

    const QString fb = sanitizeIconToken(o.value(QStringLiteral("fallbackSet")).toString()).toLower();
    if (!fb.isEmpty() && fb != inoutSpec.id) inoutSpec.fallbackSet = fb;

    for (const QString& key : {QStringLiteral("untintedIcons"), QStringLiteral("noTint")}) {
        for (const QJsonValue& v : o.value(key).toArray()) {
            const QString tok = sanitizeIconToken(v.toString());
            if (!tok.isEmpty()) inoutSpec.untintedIcons.insert(tok);
        }
    }
    for (const QJsonValue& v : o.value(QStringLiteral("tintedIcons")).toArray()) {
        const QString tok = sanitizeIconToken(v.toString());
        if (!tok.isEmpty()) inoutSpec.tintedIcons.insert(tok);
    }
    const QJsonObject al = o.value(QStringLiteral("aliases")).toObject();
    for (auto it = al.begin(); it != al.end(); ++it) {
        const QString k = sanitizeIconToken(it.key());
        const QString val = sanitizeIconToken(it.value().toString());
        if (!k.isEmpty() && !val.isEmpty()) inoutSpec.aliases.insert(k, val);
    }
    return true;
}

void MxIconRegistry::reloadIconSets() {
    QHash<QString, IconSetManifestSpec> nextSets;
    QStringList nextOrder;
    QStringList nextWatched;
    QString warningMsg;

    for (const QString& builtinId : kBuiltinSetOrder) {
        IconSetManifestSpec spec = defaultBuiltinSpec(builtinId);
        for (const QString& sysRoot : systemIconsRootDirs()) {
            const QString dirPath = sysRoot + QLatin1Char('/') + builtinId;
            if (QDir(dirPath).exists()) {
                spec.rootDirs.append(dirPath);
                const QString mf = dirPath + QStringLiteral("/manifest.json");
                if (QFileInfo::exists(mf)) {
                    parseSetManifestFile(mf, spec, nullptr);
                    nextWatched.append(mf);
                }
            }
        }
        nextSets.insert(builtinId, spec);
        nextOrder.append(builtinId);
    }

    // Eigene Ordner unter ~/.local/share/matrixel/icons/ (sowie /sets/ Kompatibilität)
    const QString uRoot = userIconsDir();
    QDir().mkpath(uRoot);
    nextWatched.append(uRoot);
    const QStringList userScanRoots = {uRoot, uRoot + QStringLiteral("/sets")};

    for (const QString& scanRoot : userScanRoots) {
        QDir d(scanRoot);
        if (!d.exists()) continue;
        nextWatched.append(scanRoot);
        const QFileInfoList subDirs = d.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot, QDir::Name);
        for (const QFileInfo& fi : subDirs) {
            const QString sid = sanitizeIconToken(fi.fileName()).toLower();
            if (sid.isEmpty() || sid == QLatin1String("sets")) continue;

            const QString folderPath = fi.absoluteFilePath();
            nextWatched.append(folderPath);

            IconSetManifestSpec spec = nextSets.contains(sid) ? nextSets.value(sid) : defaultBuiltinSpec(sid);
            if (!kBuiltinSetOrder.contains(sid)) spec.isCustom = true;
            // User-Ordner hat Vorrang vor System-Ordnern (vorne einfügen)
            spec.rootDirs.prepend(folderPath);

            const QString mf = folderPath + QStringLiteral("/manifest.json");
            if (QFileInfo::exists(mf)) {
                nextWatched.append(mf);
                QString parseErr;
                if (parseSetManifestFile(mf, spec, &parseErr)) {
                    QMutexLocker lock(&m_mutex);
                    m_lastValidCustomSpecs.insert(sid, spec);
                } else {
                    warningMsg = QStringLiteral("⚠️ Ungültige Icon-manifest.json in '%1' (%2) – letzter gültiger Stand bleibt aktiv")
                                     .arg(sid, parseErr);
                    QMutexLocker lock(&m_mutex);
                    if (m_lastValidCustomSpecs.contains(sid)) {
                        spec = m_lastValidCustomSpecs.value(sid);
                        if (!spec.rootDirs.contains(folderPath)) spec.rootDirs.prepend(folderPath);
                    }
                }
            }
            nextSets.insert(sid, spec);
            if (!nextOrder.contains(sid)) nextOrder.append(sid);
        }
    }

    nextWatched.removeDuplicates();
    {
        QMutexLocker lock(&m_mutex);
        m_sets = nextSets;
        m_setOrder = nextOrder;
        m_watchedPaths = nextWatched;
        m_lastWarning = warningMsg;
        if (!m_sets.contains(m_activeSetId)) {
            m_activeSetId = QStringLiteral("studio-clean");
        }
    }
    bumpVersion();
    emit iconSetsCatalogChanged();
}

void MxIconRegistry::bumpVersion() {
    m_version.fetch_add(1, std::memory_order_relaxed);
    emit iconSetChanged();
}

QString MxIconRegistry::activeSetId() const {
    QMutexLocker lock(&m_mutex);
    return m_activeSetId;
}

void MxIconRegistry::setActiveSetId(const QString& setId) {
    const QString norm = normalizeSetId(setId);
    {
        QMutexLocker lock(&m_mutex);
        const QString target = m_sets.contains(norm) ? norm : QStringLiteral("studio-clean");
        if (m_activeSetId == target) return;
        m_activeSetId = target;
    }
    bumpVersion();
}

void MxIconRegistry::syncFromPackSetId(const QString& packSetId, const QString& packId) {
    const QString norm = normalizeSetId(packSetId, packId);
    {
        QMutexLocker lock(&m_mutex);
        const QString target = m_sets.contains(norm) ? norm : QStringLiteral("studio-clean");
        if (m_activeSetId == target) return;
        m_activeSetId = target;
    }
    bumpVersion();
}

QVariantList MxIconRegistry::availableSets() const {
    QMutexLocker lock(&m_mutex);
    QVariantList out;
    for (const QString& sid : m_setOrder) {
        const IconSetManifestSpec& s = m_sets.value(sid);
        if (sid == QLatin1String("sketch-atelier")) continue; // internes Werkzeug-Rasterset
        QVariantMap row;
        row.insert(QStringLiteral("id"), s.id);
        row.insert(QStringLiteral("name"), s.name);
        row.insert(QStringLiteral("description"), s.description);
        row.insert(QStringLiteral("tintable"), s.tintable);
        row.insert(QStringLiteral("pixelPerfect"), s.pixelPerfect);
        row.insert(QStringLiteral("isCustom"), s.isCustom);
        out.append(row);
    }
    return out;
}

QString MxIconRegistry::lastWarning() const {
    QMutexLocker lock(&m_mutex);
    return m_lastWarning;
}

QStringList MxIconRegistry::watchedPathsSnapshot() const {
    QMutexLocker lock(&m_mutex);
    return m_watchedPaths;
}

bool MxIconRegistry::shouldTintIcon(const QString& setId,
                                    const QString& iconName,
                                    bool isRaster,
                                    const QByteArray& optionalSvgBytes) const {
    const QString cleanName = sanitizeIconToken(iconName);
    if (cleanName.isEmpty()) return true;
    if (!optionalSvgBytes.isEmpty() && optionalSvgBytes.contains("data-mx-notint=\"true\"")) {
        return false;
    }
    QMutexLocker lock(&m_mutex);
    const QString normSet = normalizeSetId(setId);
    const IconSetManifestSpec spec = m_sets.value(normSet, defaultBuiltinSpec(QStringLiteral("studio-clean")));
    const QString resolvedName = spec.aliases.value(cleanName, cleanName);

    if (spec.untintedIcons.contains(cleanName) || spec.untintedIcons.contains(resolvedName)) {
        return false;
    }
    if (spec.tintedIcons.contains(cleanName) || spec.tintedIcons.contains(resolvedName)) {
        return true;
    }
    if (isRaster) {
        return spec.tintRaster;
    }
    return spec.tintable;
}

std::vector<ResolvedIconCandidate> MxIconRegistry::resolveCandidates(const QString& packId,
                                                                     const QString& requestedSetId,
                                                                     const QString& rawIconName) const {
    std::vector<ResolvedIconCandidate> list;
    const QString cleanName = sanitizeIconToken(rawIconName);
    if (cleanName.isEmpty()) return list;

    const QString cleanPack = sanitizeIconToken(packId);
    QHash<QString, IconSetManifestSpec> setsCopy;
    QString activeCopy;
    {
        QMutexLocker lock(&m_mutex);
        setsCopy = m_sets;
        activeCopy = m_activeSetId;
    }

    const QString primarySet = requestedSetId.trimmed().isEmpty()
                                   ? activeCopy
                                   : normalizeSetId(requestedSetId, cleanPack);
    QSet<QString> seenFiles;

    auto pushIfExists = [&](const QString& candPath, const QString& sid, const QString& iname,
                            const IconSetManifestSpec& spec, int stage) {
        if (!QFileInfo::exists(candPath) || seenFiles.contains(candPath)) return;
        seenFiles.insert(candPath);
        const bool raster = !candPath.endsWith(QLatin1String(".svg"), Qt::CaseInsensitive);
        bool tint = spec.tintable;
        if (spec.untintedIcons.contains(cleanName) || spec.untintedIcons.contains(iname)) tint = false;
        else if (spec.tintedIcons.contains(cleanName) || spec.tintedIcons.contains(iname)) tint = true;
        else if (raster) tint = spec.tintRaster;

        ResolvedIconCandidate rc;
        rc.setId = sid;
        rc.iconName = iname;
        rc.filePath = candPath;
        rc.isRaster = raster;
        rc.allowTint = tint;
        rc.pixelPerfect = spec.pixelPerfect;
        rc.stage = stage;
        list.push_back(rc);
    };

    const IconSetManifestSpec primarySpec = setsCopy.value(primarySet, defaultBuiltinSpec(QStringLiteral("studio-clean")));

    // STUFE 1: Aktives Design-Pack (.mxpack/icons/)
    if (!cleanPack.isEmpty()) {
        for (const QString& dRoot : designSearchRoots()) {
            for (const QString& sub : {cleanPack, cleanPack + QStringLiteral(".mxpack")}) {
                for (const QString& ext : kIconExts) {
                    pushIfExists(dRoot + QLatin1Char('/') + sub + QStringLiteral("/icons/") + cleanName + ext,
                                 primarySet, cleanName, primarySpec, 1);
                }
            }
        }
    }

    // STUFEN 2, 3 & 4: Zyklenfreie Set-Kette (User-Ordner -> gewähltes Set -> fallbackSet -> studio-clean)
    QStringList setChain;
    QString cursor = primarySet;
    QSet<QString> visitedSets;
    while (!cursor.isEmpty() && !visitedSets.contains(cursor) && visitedSets.size() < 6) {
        visitedSets.insert(cursor);
        setChain.append(cursor);
        const IconSetManifestSpec sp = setsCopy.value(cursor, defaultBuiltinSpec(QStringLiteral("studio-clean")));
        cursor = sanitizeIconToken(sp.fallbackSet).toLower();
    }
    if (!visitedSets.contains(QStringLiteral("studio-clean"))) {
        setChain.append(QStringLiteral("studio-clean"));
    }

    const QString uRoot = userIconsDir();
    for (const QString& sid : setChain) {
        const IconSetManifestSpec sp = setsCopy.value(sid, defaultBuiltinSpec(sid));
        QStringList namesToTry = {cleanName};
        const QString aliased = sp.aliases.value(cleanName);
        if (!aliased.isEmpty() && aliased != cleanName) namesToTry.append(aliased);

        for (const QString& dir : sp.rootDirs) {
            const bool isUserDir = dir.startsWith(uRoot);
            const int stage = (sid == QLatin1String("studio-clean") && sid != primarySet)
                                  ? 4
                                  : (isUserDir ? 2 : 3);
            for (const QString& nm : namesToTry) {
                for (const QString& ext : kIconExts) {
                    pushIfExists(dir + QLatin1Char('/') + nm + ext, sid, nm, sp, stage);
                }
            }
        }
    }
    return list;
}

QString MxIconRegistry::resolveIconPath(const QString& setId,
                                        const QString& iconName,
                                        const QString& packId) const {
    const auto cands = resolveCandidates(packId, setId, iconName);
    return cands.empty() ? QString() : cands.front().filePath;
}

QByteArray MxIconRegistry::synthesizeFallbackSvg(const QString& cleanName) {
    Q_UNUSED(cleanName);
    return QByteArrayLiteral(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" "
        "stroke=\"#ffffff\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\" fill=\"none\">"
        "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"4\"/>"
        "<circle cx=\"12\" cy=\"12\" r=\"2.5\"/>"
        "</svg>");
}

} // namespace mx
