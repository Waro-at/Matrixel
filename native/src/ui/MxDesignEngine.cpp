#include "ui/MxDesignEngine.hpp"
#include "ui/MxPatternImageProvider.hpp"
#include "ui/MxFontRegistry.hpp"
#include "ui/MxIconImageProvider.hpp"
#include "ui/MxIconRegistry.hpp"
#include "ui/MxPaletteSynthesizer.hpp"
#include "ui/MxSoundEngine.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QImage>
#include <QJsonDocument>
#include <QJsonObject>
#include <QUrl>
#include <QVariantMap>

namespace mx {

MxDesignEngine::MxDesignEngine(QObject* parent) : QObject(parent) {
    if (m_fontRegistry) m_fontRegistry->scanDirectoriesQuietly(fontSearchDirectories());
    else MxFontRegistry::scanAndLoadFonts(fontSearchDirectories());
    loadBackdropStates();
    loadSavedColorTrios();

    for (const QString& d : designDirectories()) QDir().mkpath(d);
    setupHotReloadWatcher();
    reloadUserDesigns();
}

void MxDesignEngine::attachRuntimeServices(MxSqliteVault* vault, MxSoundEngine* soundEngine) {
    m_vault = vault;
    m_soundEngine = soundEngine;
    if (m_vault) {
        bool ok = false;
        const double sc = m_vault->getSetting(QStringLiteral("design.fontScale"), QStringLiteral("1.0")).toDouble(&ok);
        if (ok && std::isfinite(sc)) m_fontScale = qBound(0.85, sc, 1.30);
        if (m_fontRegistry) m_fontScale = m_fontRegistry->zoomScale();

        const QString savedId = m_vault->getSetting(QStringLiteral("design.activeId"), QString());
        if (!savedId.isEmpty()) {
            for (std::size_t i = 0; i < m_packs.size(); ++i) {
                if (m_packs[i].id == savedId) {
                    m_activeIndex = i;
                    break;
                }
            }
        }
        const QString savedDark = m_vault->getSetting(QStringLiteral("design.darkMode"), QString());
        if (savedDark == QLatin1String("1") || savedDark == QLatin1String("0")) {
            m_darkMode = (savedDark == QLatin1String("1"));
        } else if (currentPack().defaultMood == QLatin1String("dark")) {
            m_darkMode = true;
        } else if (currentPack().defaultMood == QLatin1String("light")) {
            m_darkMode = false;
        }
        rebuildActiveAdjustedPalette();
    }
    syncFontRegistryCurrentPack();
    syncIconRegistryCurrentPack();
    syncSoundAndPersistSelection();
    emit catalogChanged();
    emit themeChanged();
}

QString MxDesignEngine::userPacksDir() const {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/designs");
}

QStringList MxDesignEngine::designDirectories() const {
    const QString envShare = qEnvironmentVariable("MATRIXEL_SHARE_DIR").trimmed();
    const QString appDir = QCoreApplication::applicationDirPath();
    QStringList dirs = { userPacksDir() };
    if (!envShare.isEmpty()) dirs.append(QDir::cleanPath(envShare + QStringLiteral("/designs")));
    dirs.append({
        QDir::cleanPath(appDir + QStringLiteral("/../share/designs")),
        QDir::cleanPath(appDir + QStringLiteral("/../native/share/designs")),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/designs"),
        QStringLiteral("/home/matrixel/Matrixel/native/share/designs"),
        QStringLiteral("/usr/share/matrixel/designs")
    });
    dirs.removeDuplicates();
    return dirs;
}

QStringList MxDesignEngine::fontSearchDirectories() const {
    return MxFontRegistry::defaultSearchDirectories();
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
        Q_UNUSED(o.value(QStringLiteral("customRadius")));
        st.customRadius = -1; // Veraltete Geister-Overrides aus Alt-JSONs ignorieren (Design-Token-Hoheit)
        st.patternId = o.value(QStringLiteral("patternId")).toString();
        st.patternOpacity = o.value(QStringLiteral("patternOpacity")).toDouble(-1.0);
        st.iconSetOverride = o.value(QStringLiteral("iconSetOverride")).toString().trimmed();
        st.soundPackOverride = o.value(QStringLiteral("soundPackOverride")).toString().trimmed();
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
        o.insert(QStringLiteral("iconSetOverride"), it.value().iconSetOverride);
        o.insert(QStringLiteral("soundPackOverride"), it.value().soundPackOverride);
        root.insert(it.key(), o);
    }
    QFile f(backdropStatePath());
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
    }
}

void MxDesignEngine::reloadUserDesigns() {
    reloadUserDesignsPreservingBroken({});
}

QString MxDesignEngine::iconSetId() const {
    const QString ov = currentBackdropState().iconSetOverride;
    return MxIconRegistry::normalizeSetId(ov.isEmpty() ? currentPack().iconSetId : ov, currentPack().id);
}

QString MxDesignEngine::soundPack() const {
    const QString ov = currentBackdropState().soundPackOverride;
    return ov.isEmpty() ? currentPack().soundProfile : ov;
}

const DesignPackSpec& MxDesignEngine::committedPack() const {
    if (m_packs.empty()) return m_fallbackPack;
    return m_packs[std::min(m_activeIndex, m_packs.size() - 1)];
}

const DesignPackSpec& MxDesignEngine::currentPack() const {
    if (m_hasTransientPack) return m_transientPack;
    if (m_previewIndex >= 0 && static_cast<std::size_t>(m_previewIndex) < m_packs.size()) {
        return m_packs[static_cast<std::size_t>(m_previewIndex)];
    }
    return committedPack();
}

PerThemeBackdropState MxDesignEngine::currentBackdropState() const {
    return m_backdropByTheme.value(currentPack().id);
}

void MxDesignEngine::rebuildActiveAdjustedPalette() {
    const DesignPackSpec& pk = currentPack();
    m_effectiveLight = pk.light;
    m_effectiveDark = pk.dark;
    const PerThemeBackdropState st = currentBackdropState();
    if (st.customAccent.isValid()) {
        MxDesignCatalog::applyAccentOverride(m_effectiveLight, st.customAccent, false);
        MxDesignCatalog::applyAccentOverride(m_effectiveDark, st.customAccent, true);
    }
}

bool MxDesignEngine::darkMode() const {
    if (m_previewIndex >= 0 && static_cast<std::size_t>(m_previewIndex) < m_packs.size()) {
        const QString& pm = m_packs[static_cast<std::size_t>(m_previewIndex)].defaultMood;
        if (pm == QLatin1String("dark")) return true;
        if (pm == QLatin1String("light")) return false;
    }
    return m_darkMode;
}

const DesignPaletteVariant& MxDesignEngine::pal() const {
    return darkMode() ? m_effectiveDark : m_effectiveLight;
}

QString MxDesignEngine::fontSans() const {
    return m_fontRegistry ? m_fontRegistry->sansFamily() : MxFontRegistry::resolveSansFamily(currentPack().fontSans);
}
QString MxDesignEngine::fontHeading() const {
    return m_fontRegistry ? m_fontRegistry->headingFamily()
                          : MxFontRegistry::resolveHeadingFamily(currentPack().fontHeading, fontSans());
}
QString MxDesignEngine::fontReading() const {
    return MxFontRegistry::resolveReadingFamily(currentPack().fontReading, fontSans());
}
QString MxDesignEngine::fontMono() const {
    return m_fontRegistry ? m_fontRegistry->monoFamily() : MxFontRegistry::resolveMonoFamily(currentPack().fontMono);
}
qreal MxDesignEngine::letterSpacing() const {
    return m_fontRegistry ? m_fontRegistry->letterSpacing() : currentPack().letterSpacing;
}
qreal MxDesignEngine::lineHeight() const {
    return m_fontRegistry ? m_fontRegistry->lineHeight() : currentPack().lineHeight;
}
int MxDesignEngine::fontSizeTitle() const { return qMax(12, qRound(currentPack().fontSizeTitle * m_fontScale)); }
int MxDesignEngine::fontSizeBody() const { return qMax(10, qRound(currentPack().fontSizeBody * m_fontScale)); }
int MxDesignEngine::fontSizeCaption() const { return qMax(9, qRound(currentPack().fontSizeCaption * m_fontScale)); }
int MxDesignEngine::fontSizeMicro() const { return qMax(8, qRound(currentPack().fontSizeMicro * m_fontScale)); }

namespace {
int scalePackRadius(int basePx, const QString& cStyle, double scale, int capMatrix = 3) {
    if (basePx <= 0 || scale <= 0.001 || cStyle == QLatin1String("sharp")) return 0;
    if (cStyle == QLatin1String("matrix")) {
        const int effCap = std::max(0, capMatrix);
        const int capped = (basePx >= 100) ? effCap : std::min(basePx, effCap);
        return std::max(0, qRound(capped * scale));
    }
    if (basePx >= 100) return 999;
    return std::clamp(qRound(basePx * scale), 0, 48);
}
} // namespace

QString MxDesignEngine::cornerStyle() const {
    const int ov = currentBackdropState().customRadius;
    if (ov == 0) return QStringLiteral("sharp");
    if (ov > 0 && ov <= 3) return QStringLiteral("matrix");
    return currentPack().cornerStyle;
}
qreal MxDesignEngine::radiusScale() const { return currentPack().radiusScale; }

int MxDesignEngine::radiusWindow() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov == 0) ? 0 : (ov <= 3 ? ov : ov + 4);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusWindow, pk.cornerStyle, pk.radiusScale, 3);
}
int MxDesignEngine::radiusPanel() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return ov;
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusPanel, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusCard() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return ov;
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusCard, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusControl() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov <= 2) ? ov : std::max(0, ov - 2);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusControl, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusInput() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov <= 2) ? ov : std::max(0, ov - 2);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusInput, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusChip() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov <= 2) ? ov : std::max(0, ov - 3);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusChip, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusTable() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov <= 2) ? ov : std::max(0, ov - 3);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusTable, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusTooltip() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov <= 2) ? ov : std::max(0, ov - 4);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusTooltip, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::radiusTrack() const {
    const int ov = currentBackdropState().customRadius;
    if (ov == 0) return 0;
    if (ov > 0 && ov <= 3) return 1;
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusTrack, pk.cornerStyle, pk.radiusScale, 1);
}
int MxDesignEngine::radiusIndicator() const {
    const int ov = currentBackdropState().customRadius;
    if (ov == 0) return 0;
    if (ov > 0 && ov <= 3) return 1;
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusIndicator, pk.cornerStyle, pk.radiusScale, 1);
}
int MxDesignEngine::radiusBead() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return (ov == 0) ? 0 : (ov <= 3 ? ov : 999);
    const auto& pk = currentPack();
    return scalePackRadius(pk.radiusBead, pk.cornerStyle, pk.radiusScale, 2);
}
int MxDesignEngine::menuRadius() const {
    const int ov = currentBackdropState().customRadius;
    if (ov >= 0) return ov;
    const auto& pk = currentPack();
    return scalePackRadius(pk.menuRadius, pk.cornerStyle, pk.radiusScale, 3);
}
int MxDesignEngine::radiusSm() const {
    const int tbl = radiusTable();
    const int ch = radiusChip();
    return (ch >= 100) ? tbl : std::min(tbl, ch);
}

QString MxDesignEngine::icon(const QString& key, const QString& fallback) const {
    const auto ovIt = currentPack().iconOverrides.constFind(key);
    if (ovIt != currentPack().iconOverrides.cend() && !ovIt.value().isEmpty()) return ovIt.value();
    const auto it = m_icons.constFind(key);
    if (it != m_icons.cend() && !it.value().isEmpty()) return it.value();
    return fallback;
}

bool MxDesignEngine::hasCustomSvgIcon(const QString& shapeName) const {
    return MxIconImageProvider::hasPackIcon(currentPack().id, iconSetId(), shapeName);
}

QString MxDesignEngine::customSvgIconUrl(const QString& shapeName, const QColor& tintColor) const {
    const QString col = (tintColor.isValid() ? tintColor : text()).name(QColor::HexArgb);
    const qreal dpr = hardwareProfile().enableHiDpiPatterns() ? 2.0 : 1.0;
    const int ver = m_iconRegistry ? m_iconRegistry->iconSetVersion() : m_iconRev;
    return QStringLiteral("image://mxicon/%1/%2?color=%3&dpr=%4&tier=%5&v=%6&pack=%7")
        .arg(iconSetId(), shapeName, QString::fromLatin1(QUrl::toPercentEncoding(col)))
        .arg(QString::number(dpr, 'f', 2))
        .arg(hardwareTierIndex())
        .arg(ver)
        .arg(currentPack().id);
}

QString MxDesignEngine::rasterIconUrl(const QString& pack, const QString& name) const {
    const QStringList bases = {
        userPacksDir() + QLatin1Char('/') + currentPack().id + QStringLiteral("/icons"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/icons/") + pack,
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/icons/") + pack,
        QStringLiteral("/usr/share/matrixel/icons/") + pack
    };
    for (const QString& dirPath : bases) {
        for (const QString& ext : {QStringLiteral(".svg"), QStringLiteral(".png"), QStringLiteral(".webp")}) {
            const QString candidate = dirPath + QLatin1Char('/') + name + ext;
            if (QFileInfo::exists(candidate)) return QUrl::fromLocalFile(candidate).toString();
        }
    }
    return {};
}

QVariantList MxDesignEngine::availableThemes() const {
    QVariantList list;
    const QString userRoot = userPacksDir();
    for (const auto& pk : m_packs) {
        const bool cardDark = (pk.id == activeId())
            ? darkMode()
            : ((pk.defaultMood == QLatin1String("dark")) ? true
               : ((pk.defaultMood == QLatin1String("light")) ? false : darkMode()));
        const DesignPaletteVariant& pv = cardDark ? pk.dark : pk.light;
        const bool isUserPack = QFileInfo::exists(userRoot + QLatin1Char('/') + pk.id + QStringLiteral("/manifest.json"))
                             || QFileInfo::exists(userRoot + QLatin1Char('/') + pk.id + QStringLiteral(".mxpack/manifest.json"))
                             || QFileInfo::exists(userRoot + QLatin1Char('/') + pk.id + QStringLiteral(".json"));
        list.append(QVariantMap{
            {QStringLiteral("id"), pk.id},
            {QStringLiteral("name"), pk.name},
            {QStringLiteral("label"), pk.name},
            {QStringLiteral("subtitle"), pk.subtitle},
            {QStringLiteral("icon"), pk.icon},
            {QStringLiteral("surfaceStyle"), pk.surfaceStyle},
            {QStringLiteral("soundProfile"), pk.soundProfile},
            {QStringLiteral("patternId"), pk.defaultPatternId},
            {QStringLiteral("radiusCard"), pk.radiusCard},
            {QStringLiteral("cornerStyle"), pk.cornerStyle},
            {QStringLiteral("isUserPack"), isUserPack},
            {QStringLiteral("category"), isUserPack ? QStringLiteral("custom") : pk.category},
            {QStringLiteral("defaultMood"), pk.defaultMood},
            {QStringLiteral("accent"), pv.accent.name()},
            {QStringLiteral("accent2"), pv.accent2.name()},
            {QStringLiteral("bg"), pv.bg.name()},
            {QStringLiteral("previewCard"), pv.cardBg.name()}
        });
    }
    return list;
}

QString MxDesignEngine::activeWallpaperPreset() const {
    if (!m_previewPresetId.isEmpty()) return m_previewPresetId;
    const PerThemeBackdropState st = currentBackdropState();
    if (!st.customFile.isEmpty() && QFileInfo::exists(st.customFile)) return QStringLiteral("custom");
    if (!st.presetId.isEmpty()) return st.presetId;
    return currentPack().wallpapers.empty() ? QString() : currentPack().wallpapers.front().id;
}

QString MxDesignEngine::customWallpaperPath() const {
    const QString f = currentBackdropState().customFile;
    return (!f.isEmpty() && QFileInfo::exists(f)) ? f : QString();
}

QString MxDesignEngine::customWallpaperUrl() const {
    const QString p = customWallpaperPath();
    return p.isEmpty() ? QString() : QUrl::fromLocalFile(p).toString();
}

QStringList MxDesignEngine::activeBackdropStops() const {
    const QString targetId = activeWallpaperPreset();
    for (const auto& wp : currentPack().wallpapers) {
        if (wp.id == targetId) {
            const QStringList& stops = darkMode() ? wp.darkStops : wp.lightStops;
            if (stops.size() >= 3) return stops;
        }
    }
    if (!currentPack().wallpapers.empty()) {
        const QStringList& stops = darkMode() ? currentPack().wallpapers.front().darkStops
                                              : currentPack().wallpapers.front().lightStops;
        if (stops.size() >= 3) return stops;
    }
    return {bg().name(), surface().name(), bg().name()};
}

qreal MxDesignEngine::wallpaperDimming() const {
    const PerThemeBackdropState st = currentBackdropState();
    return (!st.customFile.isEmpty() && QFileInfo::exists(st.customFile)) ? st.dimming : 0.0;
}

int MxDesignEngine::wallpaperBlur() const {
    const PerThemeBackdropState st = currentBackdropState();
    if (st.customFile.isEmpty() || !QFileInfo::exists(st.customFile)) return 0;
    return hardwareProfile().clampBlur(st.blur);
}

bool MxDesignEngine::chameleonActive() const {
    return currentBackdropState().customAccent.isValid();
}

QString MxDesignEngine::customAccentHex() const {
    const PerThemeBackdropState st = currentBackdropState();
    return st.customAccent.isValid() ? st.customAccent.name(QColor::HexRgb) : QString();
}

QString MxDesignEngine::activePatternId() const {
    const PerThemeBackdropState st = currentBackdropState();
    const QString raw = st.patternId.isEmpty() ? currentPack().defaultPatternId : st.patternId;
    return MxPatternImageProvider::canonicalPatternId(raw);
}

qreal MxDesignEngine::activePatternOpacity() const {
    const PerThemeBackdropState st = currentBackdropState();
    return (st.patternOpacity >= 0.0) ? st.patternOpacity : currentPack().defaultPatternOpacity;
}

QString MxDesignEngine::activePatternUrl() const {
    const QString pat = activePatternId();
    if (pat.isEmpty() || pat == QLatin1String("none") || activePatternOpacity() <= 0.005) return {};
    const QString pHex = accent().name(QColor::HexRgb).mid(1);
    const QString sHex = accent2().name(QColor::HexRgb).mid(1);
    return QStringLiteral("image://mxpattern/%1/%2/%3/%4").arg(currentPack().id, pat, pHex, sHex);
}

void MxDesignEngine::syncSoundAndPersistSelection() {
    if (m_soundEngine) {
        m_soundEngine->setActivePackId(currentPack().id);
        m_soundEngine->setActiveProfile(soundPack());
    }
    if (m_vault) {
        m_vault->setSetting(QStringLiteral("design.activeId"), committedPack().id);
        m_vault->setSetting(QStringLiteral("design.darkMode"), m_darkMode ? QStringLiteral("1") : QStringLiteral("0"));
        m_vault->setSetting(QStringLiteral("design.fontScale"), QString::number(m_fontScale, 'f', 2));
    }
}

void MxDesignEngine::setActiveId(const QString& id) {
    m_hasTransientPack = false;
    m_previewIndex = -1;
    m_previewPresetId.clear();
    for (std::size_t i = 0; i < m_packs.size(); ++i) {
        if (m_packs[i].id == id) {
            m_activeIndex = i;
            if (m_packs[i].defaultMood == QLatin1String("dark")) m_darkMode = true;
            else if (m_packs[i].defaultMood == QLatin1String("light")) m_darkMode = false;
            rebuildActiveAdjustedPalette();
            syncFontRegistryCurrentPack();
            syncIconRegistryCurrentPack();
            updateWallpaperSwatches(currentBackdropState().customFile);
            syncSoundAndPersistSelection();
            if (m_soundEngine) m_soundEngine->playEvent(QStringLiteral("snap"));
            emit catalogChanged();
            emit themeChanged();
            return;
        }
    }
}

void MxDesignEngine::setFontScale(qreal scale) {
    const qreal safe = std::isfinite(scale) ? qBound(0.85, scale, 1.30) : 1.0;
    const qreal clamped = std::round(safe * 100.0) / 100.0;
    if (std::abs(m_fontScale - clamped) < 0.001) return;
    m_fontScale = clamped;
    if (m_fontRegistry) m_fontRegistry->setZoomPercent(static_cast<int>(std::lround(clamped * 100.0)));
    syncSoundAndPersistSelection();
    emit themeChanged();
}

} // namespace mx
