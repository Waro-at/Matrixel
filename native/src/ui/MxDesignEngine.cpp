#include <QStandardPaths>
#include <QUrl>
#include <QFileInfo>
#include "ui/MxDesignEngine.hpp"
#include "ui/MxPaletteSynthesizer.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QImage>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QUrl>
#include <QVariantMap>

namespace mx {

namespace {
} // namespace

MxDesignEngine::MxDesignEngine(QObject* parent) : QObject(parent) {
    loadBackdropStates();
    for (const QString& d : designDirectories()) {
        QDir().mkpath(d);
        if (QDir(d).exists()) m_watcher.addPath(d);
    }
    for (const QString& ic : iconFiles()) {
        if (QFileInfo::exists(ic)) m_watcher.addPath(ic);
    }

    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, [this](const QString&) {
        reloadUserDesigns();
    });
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        reloadUserDesigns();
    });

    reloadUserDesigns();
}

QStringList MxDesignEngine::designDirectories() const {
    return {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/designs"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/designs"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/designs"),
        QStringLiteral("/usr/share/matrixel/designs")
    };
}

QStringList MxDesignEngine::iconFiles() const {
    return {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/icons.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/icons.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/icons.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/icons.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/icons.default.json"),
        QStringLiteral("/usr/share/matrixel/system/icons.default.json")
    };
}

QString MxDesignEngine::backdropStatePath() const {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/design-wallpapers.json");
}

void MxDesignEngine::loadBackdropStates() {
    m_backdropByTheme.clear();
    QFile f(backdropStatePath());
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) return;
    const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
    for (auto it = root.begin(); it != root.end(); ++it) {
        const QJsonObject o = it.value().toObject();
        PerThemeBackdropState st;
        st.presetId = o.value(QStringLiteral("presetId")).toString();
        st.customFile = o.value(QStringLiteral("customFile")).toString();
        st.dimming = o.value(QStringLiteral("dimming")).toDouble(0.18);
        st.blur = o.value(QStringLiteral("blur")).toInt(0);
        const QString acc = o.value(QStringLiteral("customAccent")).toString();
        if (!acc.isEmpty()) st.customAccent = QColor(acc);
        st.customRadius = o.value(QStringLiteral("customRadius")).toInt(-1);
        st.patternId = o.value(QStringLiteral("patternId")).toString();
        st.patternOpacity = o.value(QStringLiteral("patternOpacity")).toDouble(-1.0);
        m_backdropByTheme.insert(it.key(), st);
    }
}

void MxDesignEngine::saveBackdropStates() const {
    QDir().mkpath(QFileInfo(backdropStatePath()).absolutePath());
    QJsonObject root;
    for (auto it = m_backdropByTheme.cbegin(); it != m_backdropByTheme.cend(); ++it) {
        QJsonObject o;
        o.insert(QStringLiteral("presetId"), it.value().presetId);
        o.insert(QStringLiteral("customFile"), it.value().customFile);
        o.insert(QStringLiteral("dimming"), it.value().dimming);
        o.insert(QStringLiteral("blur"), it.value().blur);
        o.insert(QStringLiteral("customAccent"), it.value().customAccent.isValid() ? it.value().customAccent.name() : QString());
        o.insert(QStringLiteral("customRadius"), it.value().customRadius);
        o.insert(QStringLiteral("patternId"), it.value().patternId);
        o.insert(QStringLiteral("patternOpacity"), it.value().patternOpacity);
        root.insert(it.key(), o);
    }
    QFile f(backdropStatePath());
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
    }
}

void MxDesignEngine::reloadUserDesigns() {
    const QString prevId = m_packs.empty() ? QString() : committedPack().id;
    QStringList watched;
    const QStringList defaultDesignFiles = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/design.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/design.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/design.default.json"),
        QStringLiteral("/usr/share/matrixel/system/design.default.json")
    };
    m_packs = MxDesignCatalog::loadPacksFromDirectories(designDirectories(), defaultDesignFiles, &m_fallbackPack, &watched);
    const QString legacyUserJson = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/designs.json");
    MxDesignCatalog::appendUserDesignsFromJson(m_packs, legacyUserJson);
    for (const QString& wf : watched) {
        if (!m_watcher.files().contains(wf)) m_watcher.addPath(wf);
    }

    m_icons = MxDesignCatalog::loadIconsFromFiles(iconFiles());
    for (const QString& ic : iconFiles()) {
        if (QFileInfo::exists(ic) && !m_watcher.files().contains(ic)) m_watcher.addPath(ic);
    }
    ++m_iconRev;

    m_activeIndex = 0;
    for (std::size_t i = 0; i < m_packs.size(); ++i) {
        if (!prevId.isEmpty() && m_packs[i].id == prevId) {
            m_activeIndex = i;
            break;
        }
    }
    m_previewIndex = -1;
    m_hasTransientPack = false;
    rebuildActiveAdjustedPalette();
    emit catalogChanged();
    emit themeChanged();
}

const DesignPackSpec& MxDesignEngine::committedPack() const {
    if (m_packs.empty()) return m_fallbackPack;
    return m_packs.at(qMin(m_activeIndex, m_packs.size() - 1));
}

const DesignPackSpec& MxDesignEngine::currentPack() const {
    if (m_hasTransientPack) return m_transientPack;
    if (m_packs.empty()) return m_fallbackPack;
    if (m_previewIndex >= 0 && static_cast<std::size_t>(m_previewIndex) < m_packs.size()) {
        return m_packs.at(static_cast<std::size_t>(m_previewIndex));
    }
    return committedPack();
}

PerThemeBackdropState MxDesignEngine::currentBackdropState() const {
    const DesignPackSpec& p = currentPack();
    PerThemeBackdropState st = m_backdropByTheme.value(p.id);
    if (st.presetId.isEmpty() && !p.wallpapers.empty()) {
        st.presetId = p.wallpapers.front().id;
    }
    return st;
}

void MxDesignEngine::rebuildActiveAdjustedPalette() {
    const DesignPackSpec& p = currentPack();
    m_effectiveLight = p.light;
    m_effectiveDark = p.dark;
    const PerThemeBackdropState st = currentBackdropState();
    if (st.customAccent.isValid()) {
        MxDesignCatalog::applyAccentOverride(m_effectiveLight, st.customAccent, false);
        MxDesignCatalog::applyAccentOverride(m_effectiveDark, st.customAccent, true);
    }
    MxPaletteSynthesizer::sanitizePalette(m_effectiveLight, false);
    MxPaletteSynthesizer::sanitizePalette(m_effectiveDark, true);
}

const DesignPaletteVariant& MxDesignEngine::pal() const {
    return m_darkMode ? m_effectiveDark : m_effectiveLight;
}

int MxDesignEngine::radiusCard() const {
    const PerThemeBackdropState st = currentBackdropState();
    return (st.customRadius >= 0) ? st.customRadius : currentPack().radiusCard;
}

int MxDesignEngine::radiusBtn() const {
    const PerThemeBackdropState st = currentBackdropState();
    if (st.customRadius >= 0 && currentPack().radiusBtn < 900) {
        return qMax(0, st.customRadius - 2);
    }
    return currentPack().radiusBtn;
}

QString MxDesignEngine::icon(const QString& key, const QString& fallback) const {
    const auto& ov = currentPack().iconOverrides;
    auto oit = ov.constFind(key);
    if (oit != ov.cend() && !oit.value().isEmpty()) return oit.value();
    auto it = m_icons.constFind(key);
    if (it != m_icons.cend() && !it.value().isEmpty()) return it.value();
    return fallback;
}

QString MxDesignEngine::rasterIconUrl(const QString& pack, const QString& name) const {
    if (name.isEmpty()) return {};
    const QString dataRoot = QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
                             + QStringLiteral("/matrixel");
    const QString themeId = currentPack().id;
    const QStringList exts = {QStringLiteral("webp"), QStringLiteral("png"), QStringLiteral("svg")};

    // 1. Design-eigenes Iconset (.mxpack): ~/.local/share/matrixel/designs/<themeId>/icons/<pack>/<name>.*
    for (const QString& ext : exts) {
        const QString p1 = QStringLiteral("%1/designs/%2/icons/%3/%4.%5").arg(dataRoot, themeId, pack, name, ext);
        if (QFileInfo::exists(p1)) return QUrl::fromLocalFile(p1).toString();
    }
    // 1b. Mitgeliefertes Design-Iconset: share/designs/<themeId>/icons/<pack>/<name>.*
    const QString appShare = QCoreApplication::applicationDirPath() + QStringLiteral("/../share");
    for (const QString& ext : exts) {
        const QString pSys = QStringLiteral("%1/designs/%2/icons/%3/%4.%5").arg(appShare, themeId, pack, name, ext);
        if (QFileInfo::exists(pSys)) return QUrl::fromLocalFile(pSys).toString();
    }
    // 2. Persönliches Nutzer-Iconset: ~/.local/share/matrixel/icons/<pack>/<name>.*
    for (const QString& ext : exts) {
        const QString p2 = QStringLiteral("%1/icons/%2/%3.%4").arg(dataRoot, pack, name, ext);
        if (QFileInfo::exists(p2)) return QUrl::fromLocalFile(p2).toString();
    }
    // 3. Eingebauter Matrixel-Standard (qrc)
    return QStringLiteral("qrc:/icons/%1/%2.png").arg(pack, name);
}

QVariantList MxDesignEngine::availableThemes() const {
    QVariantList list;
    for (const auto& p : m_packs) {
        QVariantMap m;
        m[QStringLiteral("id")] = p.id;
        m[QStringLiteral("name")] = p.name;
        m[QStringLiteral("icon")] = p.icon;
        m[QStringLiteral("accent")] = (m_darkMode ? p.dark.accent : p.light.accent).name();
        m[QStringLiteral("bg")] = (m_darkMode ? p.dark.bg : p.light.bg).name();
        m[QStringLiteral("cardBg")] = (m_darkMode ? p.dark.cardBg : p.light.cardBg).name();
        m[QStringLiteral("text")] = (m_darkMode ? p.dark.text : p.light.text).name();
        m[QStringLiteral("textMuted")] = (m_darkMode ? p.dark.textMuted : p.light.textMuted).name();
        m[QStringLiteral("radiusCard")] = p.radiusCard;
        list.append(m);
    }
    return list;
}

QVariantList MxDesignEngine::currentWallpapers() const {
    QVariantList out;
    const QString activePreset = activeWallpaperPreset();
    for (const auto& wp : currentPack().wallpapers) {
        QVariantMap m;
        m.insert(QStringLiteral("id"), wp.id);
        m.insert(QStringLiteral("name"), wp.name);
        const QStringList& stops = m_darkMode ? wp.darkStops : wp.lightStops;
        m.insert(QStringLiteral("stops"), stops);
        m.insert(QStringLiteral("c0"), stops.value(0, bg().name()));
        m.insert(QStringLiteral("c1"), stops.value(1, surface().name()));
        m.insert(QStringLiteral("c2"), stops.value(2, accent().name()));
        m.insert(QStringLiteral("active"), customWallpaperPath().isEmpty() && wp.id == activePreset);
        out.append(m);
    }
    return out;
}

QString MxDesignEngine::activeWallpaperPreset() const {
    if (!m_previewPresetId.isEmpty()) return m_previewPresetId;
    return currentBackdropState().presetId;
}

QString MxDesignEngine::customWallpaperPath() const {
    if (!m_previewPresetId.isEmpty()) return QString();
    const QString f = currentBackdropState().customFile;
    return (!f.isEmpty() && QFileInfo::exists(f)) ? f : QString();
}

QString MxDesignEngine::customWallpaperUrl() const {
    const QString p = customWallpaperPath();
    return p.isEmpty() ? QString() : QUrl::fromLocalFile(p).toString();
}

QStringList MxDesignEngine::activeBackdropStops() const {
    const QString pid = activeWallpaperPreset();
    for (const auto& wp : currentPack().wallpapers) {
        if (wp.id == pid) {
            const QStringList& stops = m_darkMode ? wp.darkStops : wp.lightStops;
            if (stops.size() >= 3) return stops;
        }
    }
    return { bg().name(), surface().name(), withAlpha(accent(), 0.16).name(QColor::HexArgb) };
}

qreal MxDesignEngine::wallpaperDimming() const { return currentBackdropState().dimming; }
int MxDesignEngine::wallpaperBlur() const { return currentBackdropState().blur; }
bool MxDesignEngine::chameleonActive() const { return currentBackdropState().customAccent.isValid(); }

QString MxDesignEngine::activePatternId() const {
    const PerThemeBackdropState st = currentBackdropState();
    return st.patternId.isEmpty() ? currentPack().defaultPatternId : st.patternId;
}

qreal MxDesignEngine::activePatternOpacity() const {
    const PerThemeBackdropState st = currentBackdropState();
    return (st.patternOpacity >= 0.0) ? st.patternOpacity : currentPack().defaultPatternOpacity;
}

QString MxDesignEngine::activePatternUrl() const {
    const QString pid = activePatternId();
    if (pid.isEmpty() || pid == QLatin1String("none") || activePatternOpacity() <= 0.005) return QString();
    const QString hex = accent().name(QColor::HexRgb).mid(1);
    return QStringLiteral("image://mxpattern/%1/%2/128").arg(pid, hex);
}

void MxDesignEngine::setCustomAccentHex(const QString& hexColor) {
    m_hasTransientPack = false;
    PerThemeBackdropState st = currentBackdropState();
    const QString trimmed = hexColor.trimmed();
    st.customAccent = trimmed.isEmpty() ? QColor() : QColor(trimmed);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    rebuildActiveAdjustedPalette();
    emit catalogChanged();
    emit themeChanged();
}

QString MxDesignEngine::customAccentHex() const {
    const PerThemeBackdropState st = currentBackdropState();
    return st.customAccent.isValid() ? st.customAccent.name(QColor::HexRgb) : QString();
}

void MxDesignEngine::setActivePatternId(const QString& patternId) {
    PerThemeBackdropState st = currentBackdropState();
    st.patternId = patternId;
    if (patternId != QLatin1String("none") && st.patternOpacity < 0.02 && currentPack().defaultPatternOpacity < 0.02) {
        st.patternOpacity = 0.11;
    }
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::setActivePatternOpacity(qreal opacity) {
    PerThemeBackdropState st = currentBackdropState();
    st.patternOpacity = qBound(0.0, opacity, 0.38);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::applyTransientPack(const DesignPackSpec& pack) {
    m_transientPack = pack;
    m_hasTransientPack = true;
    m_previewIndex = -1;
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}

void MxDesignEngine::setActiveId(const QString& id) {
    m_hasTransientPack = false;
    m_previewIndex = -1;
    m_previewPresetId.clear();
    for (std::size_t i = 0; i < m_packs.size(); ++i) {
        if (m_packs[i].id == id) {
            m_activeIndex = i;
            rebuildActiveAdjustedPalette();
            emit themeChanged();
            return;
        }
    }
}

void MxDesignEngine::previewTheme(const QString& id) {
    m_hasTransientPack = false;
    for (std::size_t i = 0; i < m_packs.size(); ++i) {
        if (m_packs[i].id == id) {
            const int want = static_cast<int>(i);
            if (m_previewIndex != want) {
                m_previewIndex = want;
                rebuildActiveAdjustedPalette();
                emit themeChanged();
            }
            return;
        }
    }
}

void MxDesignEngine::clearThemePreview() {
    if (m_previewIndex == -1 && !m_hasTransientPack) return;
    m_hasTransientPack = false;
    m_previewIndex = -1;
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}

void MxDesignEngine::previewWallpaperPreset(const QString& presetId) {
    if (m_previewPresetId == presetId) return;
    m_previewPresetId = presetId;
    emit themeChanged();
}

void MxDesignEngine::clearWallpaperPreview() {
    if (m_previewPresetId.isEmpty()) return;
    m_previewPresetId.clear();
    emit themeChanged();
}

void MxDesignEngine::setActiveWallpaperPreset(const QString& presetId) {
    m_previewPresetId.clear();
    PerThemeBackdropState st = currentBackdropState();
    st.presetId = presetId;
    st.customFile.clear();
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::setWallpaperDimming(qreal dim) {
    PerThemeBackdropState st = currentBackdropState();
    st.dimming = qBound(0.0, dim, 0.88);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::setWallpaperBlur(int blurPx) {
    PerThemeBackdropState st = currentBackdropState();
    st.blur = qBound(0, blurPx, 48);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

QColor MxDesignEngine::extractVibrantColorFromImage(const QString& filePath) const {
    const ImageStyleSignature sig = MxPaletteSynthesizer::extractFromImage(QImage(filePath));
    return sig.valid ? sig.primaryAccent : QColor();
}

void MxDesignEngine::setCustomWallpaperFile(const QString& filePath, bool autoChameleon) {
    if (filePath.isEmpty() || !QFileInfo::exists(filePath)) return;
    m_previewPresetId.clear();
    PerThemeBackdropState st = currentBackdropState();
    st.customFile = filePath;
    if (autoChameleon) {
        const QColor vib = extractVibrantColorFromImage(filePath);
        if (vib.isValid()) st.customAccent = vib;
    }
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}


} // namespace mx
