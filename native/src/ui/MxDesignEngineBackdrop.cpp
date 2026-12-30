#include "ui/MxDesignEngine.hpp"
#include "ui/MxFontRegistry.hpp"
#include "ui/MxIconRegistry.hpp"
#include "ui/MxSoundEngine.hpp"
#include "ui/MxPatternImageProvider.hpp"
#include <QCoreApplication>
#include <QDir>
#include "ui/MxPaletteSynthesizer.hpp"

#include <QFileInfo>
#include <QImage>
#include <cmath>

namespace mx {

void MxDesignEngine::setActivePatternId(const QString& patternId) {
    PerThemeBackdropState st = currentBackdropState();
    st.patternId = patternId;
    if (patternId != QLatin1String("none") && st.patternOpacity < 0.02 && currentPack().defaultPatternOpacity < 0.02) {
        st.patternOpacity = 0.14;
    }
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::setActivePatternOpacity(qreal opacity) {
    PerThemeBackdropState st = currentBackdropState();
    st.patternOpacity = qBound(0.0, opacity, 0.55);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::applyTransientPack(const DesignPackSpec& pack) {
    m_transientPack = pack;
    m_hasTransientPack = true;
    m_previewIndex = -1;
    rebuildActiveAdjustedPalette();
    syncFontRegistryCurrentPack();
    syncIconRegistryCurrentPack();
    emit themeChanged();
}

void MxDesignEngine::previewTheme(const QString& id) {
    m_hasTransientPack = false;
    for (std::size_t i = 0; i < m_packs.size(); ++i) {
        if (m_packs[i].id == id) {
            const int want = static_cast<int>(i);
            if (m_previewIndex != want) {
                m_previewIndex = want;
                rebuildActiveAdjustedPalette();
                syncFontRegistryCurrentPack();
                syncIconRegistryCurrentPack();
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
    syncFontRegistryCurrentPack();
    syncIconRegistryCurrentPack();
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
    m_wallpaperSwatches.clear();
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

void MxDesignEngine::updateWallpaperSwatches(const QString& filePath) {
    m_wallpaperSwatches.clear();
    if (filePath.isEmpty() || !QFileInfo::exists(filePath)) return;
    QImage img(filePath);
    if (img.isNull()) return;
    QImage small = img.scaled(32, 32, Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    QList<QColor> picks;
    for (int y = 0; y < small.height(); y += 4) {
        for (int x = 0; x < small.width(); x += 4) {
            const QColor c = small.pixelColor(x, y);
            if (c.hslSaturationF() < 0.18 || c.lightnessF() < 0.12 || c.lightnessF() > 0.88) continue;
            bool near = false;
            for (const QColor& ex : picks) {
                if (std::abs(ex.hue() - c.hue()) < 26) { near = true; break; }
            }
            if (!near) {
                picks.append(c);
                if (picks.size() >= 5) break;
            }
        }
        if (picks.size() >= 5) break;
    }
    for (const QColor& c : picks) m_wallpaperSwatches.append(c.name(QColor::HexRgb));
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
    updateWallpaperSwatches(filePath);
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}

void MxDesignEngine::setCustomAccentHex(const QString& hexColor) {
    PerThemeBackdropState st = currentBackdropState();
    const QString trimmed = hexColor.trimmed();
    st.customAccent = trimmed.isEmpty() ? QColor() : QColor(trimmed);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    rebuildActiveAdjustedPalette();
    emit catalogChanged();
    emit themeChanged();
}


void MxDesignEngine::syncFontRegistryCurrentPack() {
    if (!m_fontRegistry) return;
    const DesignPackSpec& pk = currentPack();
    m_fontRegistry->syncFromPack(pk.id, pk.fontSans, pk.fontMono, pk.fontHeading, pk.letterSpacing, pk.lineHeight);
}

void MxDesignEngine::attachFontRegistry(MxFontRegistry* fontRegistry) {
    if (m_fontRegistry == fontRegistry) return;
    if (m_fontRegistry) disconnect(m_fontRegistry, nullptr, this, nullptr);
    m_fontRegistry = fontRegistry;
    if (m_fontRegistry) {
        m_fontScale = m_fontRegistry->zoomScale();
        syncFontRegistryCurrentPack();
        connect(m_fontRegistry, &MxFontRegistry::typographyChanged, this, [this]() {
            emit themeChanged();
        });
        connect(m_fontRegistry, &MxFontRegistry::zoomChanged, this, [this]() {
            const qreal next = m_fontRegistry->zoomScale();
            if (std::abs(m_fontScale - next) >= 0.001) {
                m_fontScale = next;
                syncSoundAndPersistSelection();
            }
            emit themeChanged();
        });
    }
    emit themeChanged();
}


void MxDesignEngine::syncIconRegistryCurrentPack() {
    if (!m_iconRegistry) return;
    m_iconRegistry->syncFromPackSetId(iconSetId(), currentPack().id);
}

void MxDesignEngine::attachIconRegistry(MxIconRegistry* iconRegistry) {
    if (m_iconRegistry == iconRegistry) return;
    if (m_iconRegistry) disconnect(m_iconRegistry, nullptr, this, nullptr);
    m_iconRegistry = iconRegistry;
    if (m_iconRegistry) {
        m_iconRegistry->attachDesignEngine(this);
        syncIconRegistryCurrentPack();
        refreshHotReloadWatchPaths(m_lastWatchedFiles);
        connect(m_iconRegistry, &MxIconRegistry::iconSetChanged, this, [this]() {
            ++m_iconRev;
            emit themeChanged();
        });
    }
    emit themeChanged();
}

void MxDesignEngine::setActiveIconSetId(const QString& setId) {
    PerThemeBackdropState st = currentBackdropState();
    const QString clean = setId.trimmed();
    st.iconSetOverride = clean.isEmpty() ? QString() : MxIconRegistry::normalizeSetId(clean, committedPack().id);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    syncIconRegistryCurrentPack();
    emit themeChanged();
}

void MxDesignEngine::setActiveSoundPack(const QString& soundPackId) {
    PerThemeBackdropState st = currentBackdropState();
    st.soundPackOverride = soundPackId.trimmed();
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    syncSoundAndPersistSelection();
    if (m_soundEngine && soundPack() != QLatin1String("silent")) m_soundEngine->playPreview();
    emit themeChanged();
}

void MxDesignEngine::attachHardwareProfile(MxHardwareProfile* externalProfile) {
    if (m_extHwProfile == externalProfile) return;
    if (m_extHwProfile) disconnect(m_extHwProfile, nullptr, this, nullptr);
    m_extHwProfile = externalProfile;
    if (m_extHwProfile) {
        connect(m_extHwProfile, &MxHardwareProfile::hardwareTierChanged, this, [this]() {
            emit themeChanged();
        });
    }
    emit themeChanged();
}

qreal MxDesignEngine::glassOpacity() const {
    const qreal cardAlpha = cardBg().alphaF();
    const bool isGlassTheme = (currentPack().surfaceStyle == QLatin1String("glass") || currentPack().glassBlurRadius > 0);
    if (cardAlpha < 0.985) {
        // Exakt den vom WCAG-Kontrast-Waechter geprueften Alpha-Wert respektieren
        return qBound(0.10, cardAlpha, 0.97);
    }
    if (isGlassTheme) {
        return darkMode() ? 0.76 : 0.82;
    }
    return 0.92;
}

QColor MxDesignEngine::glassSolidColor() const {
    // Vor-komponierte Eigenfarbe fuer 0-Shader-Pfad (Tier 0 >= 0.95) & blurSource===null:
    // Bewahrt exakt den vom WCAG-Waechter geprueften Kontrast (auch bei weissem Schleier im Dark-Mode!)
    const QColor fg = cardBg();
    const QColor bgCol = bg();
    const qreal a = qBound(0.0, fg.alphaF(), 1.0);
    QColor out;
    out.setRgbF(
        qBound(0.0, fg.redF() * a + bgCol.redF() * (1.0 - a), 1.0),
        qBound(0.0, fg.greenF() * a + bgCol.greenF() * (1.0 - a), 1.0),
        qBound(0.0, fg.blueF() * a + bgCol.blueF() * (1.0 - a), 1.0),
        1.0
    );
    return out;
}

QColor MxDesignEngine::topRimColor() const {
    if (darkMode()) {
        QColor c = accent().lighter(145);
        c.setAlphaF(currentPack().surfaceStyle == QLatin1String("glass") ? 0.62 : 0.42);
        return c;
    }
    QColor hi = topHighlightColor();
    if (!hi.isValid() || hi.alphaF() < 0.12) hi = QColor(255, 255, 255, 210);
    return hi;
}

QColor MxDesignEngine::bottomRimColor() const {
    QColor c = accent2().isValid() ? accent2() : accent();
    c.setAlphaF(darkMode() ? 0.46 : 0.30);
    return c;
}

qreal MxDesignEngine::glowRadius() const {
    if (!hardwareProfile().enableGlowShaders()) return 0.0;
    if (currentPack().glowStrength > 0) return static_cast<qreal>(currentPack().glowStrength);
    return (currentPack().surfaceStyle == QLatin1String("glass")) ? 14.0 : 0.0;
}

bool MxDesignEngine::hasLightSpheres() const {
    const QString id = currentPack().id;
    if (id == QLatin1String("minimal") || id == QLatin1String("paper")
        || id == QLatin1String("retro95") || id == QLatin1String("winxp")
        || id == QLatin1String("lego")) {
        return false;
    }
    return currentPack().surfaceStyle == QLatin1String("glass")
        || currentPack().surfaceStyle == QLatin1String("wire")
        || currentPack().glassBlurRadius > 0
        || currentPack().glowStrength > 0;
}

QString MxDesignEngine::patternUrlForDpr(qreal dpr) const {
    const QString pat = activePatternId();
    if (pat.isEmpty() || pat == QLatin1String("none") || activePatternOpacity() <= 0.005) return {};
    const qreal effDpr = hardwareProfile().enableHiDpiPatterns() ? qBound(1.0, dpr, 4.0) : 1.0;
    const QString pHex = accent().name(QColor::HexRgb).mid(1);
    const QString sHex = accent2().name(QColor::HexRgb).mid(1);
    return QStringLiteral("image://mxpattern/%1/%2/%3/%4?dpr=%5&t=%6")
        .arg(currentPack().id, pat, pHex, sHex)
        .arg(QString::number(effDpr, 'f', 2))
        .arg(hardwareTierIndex());
}

QString MxDesignEngine::sphereUrl(int slotIndex, qreal dpr) const {
    if (!hasLightSpheres()) return {};
    const qreal effDpr = hardwareProfile().enableHiDpiPatterns() ? qBound(1.0, dpr, 4.0) : 1.0;
    QColor c1 = accent();
    QColor c2 = accent2().isValid() ? accent2() : accent().lighter(130);
    if (slotIndex == 1) {
        std::swap(c1, c2);
    } else if (slotIndex == 2) {
        c1 = c1.lighter(darkMode() ? 125 : 110);
        c2 = surfaceElevated();
    }
    return QStringLiteral("image://mxpattern/sphere/%1/%2?dpr=%3&t=%4")
        .arg(c1.name(QColor::HexRgb).mid(1), c2.name(QColor::HexRgb).mid(1))
        .arg(QString::number(effDpr, 'f', 2))
        .arg(hardwareTierIndex());
}


QVariantList MxDesignEngine::availablePatterns() const {
    QVariantList out;
    const QList<QPair<QString, QString>> builtins = {
        {QStringLiteral("none"),              QStringLiteral("Kein Muster")},
        {QStringLiteral("matrix_grid_24_72"), QStringLiteral("Matrix-Raster (24/72 px)")},
        {QStringLiteral("cosmos_stars"),      QStringLiteral("Kosmos-Sternenfeld")},
        {QStringLiteral("paper_grain"),       QStringLiteral("Büttenpapier-Korn")},
        {QStringLiteral("blueprint"),         QStringLiteral("Ingenieurs-Blaupause")}
    };
    QStringList seen;
    for (const auto& b : builtins) {
        out.append(QVariantMap{{QStringLiteral("id"), b.first}, {QStringLiteral("name"), b.second}});
        seen.append(b.first);
    }

    QStringList roots = {
        userPacksDir() + QLatin1Char('/') + currentPack().id + QStringLiteral("/patterns"),
        userPacksDir() + QLatin1Char('/') + currentPack().id + QStringLiteral(".mxpack/patterns"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/patterns"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/patterns"),
        QStringLiteral("/usr/share/matrixel/patterns")
    };
    for (const QString& r : roots) {
        QDir d(r);
        if (!d.exists()) continue;
        for (const QFileInfo& fi : d.entryInfoList({QStringLiteral("*.svg"), QStringLiteral("*.png")}, QDir::Files, QDir::Name)) {
            const QString pid = MxPatternImageProvider::canonicalPatternId(fi.baseName());
            if (seen.contains(pid)) continue;
            seen.append(pid);
            out.append(QVariantMap{{QStringLiteral("id"), pid}, {QStringLiteral("name"), pid}});
        }
    }
    return out;
}

QVariantList MxDesignEngine::currentWallpapers() const {
    QVariantList list;
    for (const auto& wp : currentPack().wallpapers) {
        const QStringList& stops = darkMode() ? wp.darkStops : wp.lightStops;
        list.append(QVariantMap{
            {QStringLiteral("id"), wp.id},
            {QStringLiteral("name"), wp.name},
            {QStringLiteral("c0"), stops.size() > 0 ? stops[0] : pal().bg.name()},
            {QStringLiteral("c1"), stops.size() > 1 ? stops[1] : pal().surface.name()},
            {QStringLiteral("c2"), stops.size() > 2 ? stops[2] : pal().bg.name()}
        });
    }
    return list;
}


} // namespace mx
