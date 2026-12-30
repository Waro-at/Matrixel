#pragma once

#include "ui/MxDesignTokens.hpp"
#include "ui/MxHardwareProfile.hpp"

#include <QColor>
#include <QFileSystemWatcher>
#include <QHash>
#include <QSet>
#include <QTimer>
#include <QObject>
#include <QStringList>
#include <QVariantList>

namespace mx {

class MxSqliteVault;
class MxSoundEngine;
class MxFontRegistry;
class MxIconRegistry;

struct PerThemeBackdropState {
    QString presetId;
    QString customFile;
    qreal dimming {0.18};
    int blur {0};
    QColor customAccent;
    int customRadius {-1};
    QString patternId;
    qreal patternOpacity {-1.0};
    QString iconSetOverride;
    QString soundPackOverride;
};

class MxDesignEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString activeId READ activeId WRITE setActiveId NOTIFY themeChanged)
    Q_PROPERTY(QString packId READ activeId WRITE setActiveId NOTIFY themeChanged)
    Q_PROPERTY(QString activeName READ activeName NOTIFY themeChanged)
    Q_PROPERTY(QString activeSubtitle READ activeSubtitle NOTIFY themeChanged)
    Q_PROPERTY(QString activeIcon READ activeIcon NOTIFY themeChanged)
    Q_PROPERTY(QString defaultMood READ defaultMood NOTIFY themeChanged)
    Q_PROPERTY(QString surfaceStyle READ surfaceStyle NOTIFY themeChanged)
    Q_PROPERTY(QString iconSetId READ iconSetId WRITE setActiveIconSetId NOTIFY themeChanged)
    Q_PROPERTY(QString soundProfile READ soundProfile NOTIFY themeChanged)
    Q_PROPERTY(QString soundPack READ soundPack WRITE setActiveSoundPack NOTIFY themeChanged)
    Q_PROPERTY(bool darkMode READ darkMode WRITE setDarkMode NOTIFY themeChanged)
    Q_PROPERTY(bool isDark READ darkMode WRITE setDarkMode NOTIFY themeChanged)
    Q_PROPERTY(QString modeLabel READ modeLabel NOTIFY themeChanged)
    Q_PROPERTY(qreal fontScale READ fontScale WRITE setFontScale NOTIFY themeChanged)

    // Geometrie, Schriften & 3D-Charakteristik
    Q_PROPERTY(QString fontSans READ fontSans NOTIFY themeChanged)
    Q_PROPERTY(QString fontHeading READ fontHeading NOTIFY themeChanged)
    Q_PROPERTY(QString fontReading READ fontReading NOTIFY themeChanged)
    Q_PROPERTY(QString fontMono READ fontMono NOTIFY themeChanged)
    Q_PROPERTY(qreal letterSpacing READ letterSpacing NOTIFY themeChanged)
    Q_PROPERTY(qreal lineHeight READ lineHeight NOTIFY themeChanged)
    Q_PROPERTY(int fontSizeTitle READ fontSizeTitle NOTIFY themeChanged)
    Q_PROPERTY(int fontSizeBody READ fontSizeBody NOTIFY themeChanged)
    Q_PROPERTY(int fontSizeCaption READ fontSizeCaption NOTIFY themeChanged)
    Q_PROPERTY(int fontSizeMicro READ fontSizeMicro NOTIFY themeChanged)
    Q_PROPERTY(QString cornerStyle READ cornerStyle NOTIFY themeChanged)
    Q_PROPERTY(qreal radiusScale READ radiusScale NOTIFY themeChanged)
    Q_PROPERTY(int radiusWindow READ radiusWindow NOTIFY themeChanged)
    Q_PROPERTY(int radiusPanel READ radiusPanel NOTIFY themeChanged)
    Q_PROPERTY(int radiusCard READ radiusCard NOTIFY themeChanged)
    Q_PROPERTY(int radiusControl READ radiusControl NOTIFY themeChanged)
    Q_PROPERTY(int radiusInput READ radiusInput NOTIFY themeChanged)
    Q_PROPERTY(int radiusChip READ radiusChip NOTIFY themeChanged)
    Q_PROPERTY(int radiusTable READ radiusTable NOTIFY themeChanged)
    Q_PROPERTY(int radiusTooltip READ radiusTooltip NOTIFY themeChanged)
    Q_PROPERTY(int radiusTrack READ radiusTrack NOTIFY themeChanged)
    Q_PROPERTY(int radiusIndicator READ radiusIndicator NOTIFY themeChanged)
    Q_PROPERTY(int radiusBtn READ radiusBtn NOTIFY themeChanged)
    Q_PROPERTY(int radiusModal READ radiusModal NOTIFY themeChanged)
    Q_PROPERTY(int radiusBead READ radiusBead NOTIFY themeChanged)
    Q_PROPERTY(int menuRadius READ menuRadius NOTIFY themeChanged)
    Q_PROPERTY(int tooltipRadius READ tooltipRadius NOTIFY themeChanged)
    Q_PROPERTY(int radiusSm READ radiusSm NOTIFY themeChanged)
    Q_PROPERTY(int radiusButton READ radiusControl NOTIFY themeChanged)
    Q_PROPERTY(int cornerRadiusOverride READ cornerRadiusOverride WRITE setCustomCornerRadius NOTIFY themeChanged)
    Q_PROPERTY(int borderWidth READ borderWidth NOTIFY themeChanged)
    Q_PROPERTY(qreal iconStrokeWidth READ iconStrokeWidth NOTIFY themeChanged)
    Q_PROPERTY(bool hasBevel READ hasBevel NOTIFY themeChanged)
    Q_PROPERTY(int bottomLedgeHeight READ bottomLedgeHeight NOTIFY themeChanged)
    Q_PROPERTY(int glassBlurRadius READ glassBlurRadius NOTIFY themeChanged)
    Q_PROPERTY(int glowStrength READ glowStrength NOTIFY themeChanged)
    Q_PROPERTY(bool hasCardGradient READ hasCardGradient NOTIFY themeChanged)
    Q_PROPERTY(int pressOffsetY READ pressOffsetY NOTIFY themeChanged)
    Q_PROPERTY(QString hardwareSummary READ hardwareSummary NOTIFY themeChanged)
    Q_PROPERTY(bool hardwareLowPower READ hardwareLowPower NOTIFY themeChanged)
    Q_PROPERTY(int hardwareTierIndex READ hardwareTierIndex NOTIFY themeChanged)
    Q_PROPERTY(QString hardwareTier READ hardwareTier NOTIFY themeChanged)
    Q_PROPERTY(bool hwEnableGlowShaders READ hwEnableGlowShaders NOTIFY themeChanged)
    Q_PROPERTY(bool hwEnableLiveBlur READ hwEnableLiveBlur NOTIFY themeChanged)
    Q_PROPERTY(bool hwEnableHiDpiPatterns READ hwEnableHiDpiPatterns NOTIFY themeChanged)
    Q_PROPERTY(QString hwTextRenderType READ hwTextRenderType NOTIFY themeChanged)
    Q_PROPERTY(qreal hwMotionScale READ hwMotionScale NOTIFY themeChanged)
    Q_PROPERTY(qreal glassOpacity READ glassOpacity NOTIFY themeChanged)
    Q_PROPERTY(QColor glassSolidColor READ glassSolidColor NOTIFY themeChanged)
    Q_PROPERTY(QColor topRimColor READ topRimColor NOTIFY themeChanged)
    Q_PROPERTY(QColor bottomRimColor READ bottomRimColor NOTIFY themeChanged)
    Q_PROPERTY(QColor glowColor READ glowColor NOTIFY themeChanged)
    Q_PROPERTY(qreal glowRadius READ glowRadius NOTIFY themeChanged)
    Q_PROPERTY(bool hasLightSpheres READ hasLightSpheres NOTIFY themeChanged)

    // Kern-Farbtokens & abgeleitete Glas-/Hover-Rollen
    Q_PROPERTY(QColor sidebarBg READ sidebarBg NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceAlt READ surfaceElevated NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceHover READ surfaceHover NOTIFY themeChanged)
    Q_PROPERTY(QColor appBg READ bg NOTIFY themeChanged)
    Q_PROPERTY(QColor glassBg READ glassBg NOTIFY themeChanged)
    Q_PROPERTY(QColor windowGlassBg READ windowGlassBg NOTIFY themeChanged)
    Q_PROPERTY(QColor beadGlassBg READ beadGlassBg NOTIFY themeChanged)
    Q_PROPERTY(QColor accentSoft READ accentSoft NOTIFY themeChanged)
    Q_PROPERTY(QColor emerald READ successFg NOTIFY themeChanged)
    Q_PROPERTY(QColor danger READ dangerFg NOTIFY themeChanged)
    Q_PROPERTY(QColor bg READ bg NOTIFY themeChanged)
    Q_PROPERTY(QColor surface READ surface NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceBg READ surface NOTIFY themeChanged)
    Q_PROPERTY(QColor borderSubtle READ border NOTIFY themeChanged)
    Q_PROPERTY(bool isLightMode READ isLightMode NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceElevated READ surfaceElevated NOTIFY themeChanged)
    Q_PROPERTY(QColor cardBg READ cardBg NOTIFY themeChanged)
    Q_PROPERTY(QColor cardBgBottom READ cardBgBottom NOTIFY themeChanged)
    Q_PROPERTY(QColor border READ border NOTIFY themeChanged)
    Q_PROPERTY(QColor cardBorder READ border NOTIFY themeChanged)
    Q_PROPERTY(QColor text READ text NOTIFY themeChanged)
    Q_PROPERTY(QColor textPrimary READ text NOTIFY themeChanged)
    Q_PROPERTY(QColor textMuted READ textMuted NOTIFY themeChanged)
    Q_PROPERTY(QColor textSecondary READ textMuted NOTIFY themeChanged)
    Q_PROPERTY(QColor accent READ accent NOTIFY themeChanged)
    Q_PROPERTY(QColor accent2 READ accent2 NOTIFY themeChanged)
    Q_PROPERTY(QString customAccentHex READ customAccentHex WRITE setCustomAccentHex NOTIFY themeChanged)
    Q_PROPERTY(QVariantList savedColorTrios READ savedColorTrios NOTIFY savedColorTriosChanged)

    // Buttons & Statusfarben
    Q_PROPERTY(QColor btnPrimaryBg READ btnPrimaryBg NOTIFY themeChanged)
    Q_PROPERTY(QColor btnPrimaryBgBottom READ btnPrimaryBgBottom NOTIFY themeChanged)
    Q_PROPERTY(QColor btnPrimaryFg READ btnPrimaryFg NOTIFY themeChanged)
    Q_PROPERTY(QColor btnPrimaryBorder READ btnPrimaryBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor btnSoftBg READ btnSoftBg NOTIFY themeChanged)
    Q_PROPERTY(QColor btnSoftFg READ btnSoftFg NOTIFY themeChanged)
    Q_PROPERTY(QColor btnSoftBorder READ btnSoftBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor dangerBg READ dangerBg NOTIFY themeChanged)
    Q_PROPERTY(QColor dangerFg READ dangerFg NOTIFY themeChanged)
    Q_PROPERTY(QColor dangerBorder READ dangerBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor successBg READ successBg NOTIFY themeChanged)
    Q_PROPERTY(QColor successFg READ successFg NOTIFY themeChanged)
    Q_PROPERTY(QColor warningBg READ warningBg NOTIFY themeChanged)
    Q_PROPERTY(QColor warningFg READ warningFg NOTIFY themeChanged)
    Q_PROPERTY(QColor inputBg READ inputBg NOTIFY themeChanged)
    Q_PROPERTY(QColor inputFg READ inputFg NOTIFY themeChanged)
    Q_PROPERTY(QColor inputBorder READ inputBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor selectionBg READ selectionBg NOTIFY themeChanged)
    Q_PROPERTY(QColor selectionFg READ selectionFg NOTIFY themeChanged)
    Q_PROPERTY(QColor tooltipBg READ tooltipBg NOTIFY themeChanged)
    Q_PROPERTY(QColor tooltipFg READ tooltipFg NOTIFY themeChanged)
    Q_PROPERTY(QColor tooltipBorder READ tooltipBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor menuBg READ menuBg NOTIFY themeChanged)
    Q_PROPERTY(QColor menuBorder READ menuBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor divider READ divider NOTIFY themeChanged)
    Q_PROPERTY(QColor overlayBackdrop READ overlayBackdrop NOTIFY themeChanged)
    Q_PROPERTY(QColor starColor READ starColor NOTIFY themeChanged)
    Q_PROPERTY(QColor codeBg READ codeBg NOTIFY themeChanged)
    Q_PROPERTY(QColor codeFg READ codeFg NOTIFY themeChanged)
    Q_PROPERTY(QColor codeHeaderBg READ codeHeaderBg NOTIFY themeChanged)
    Q_PROPERTY(QColor codeBorder READ codeBorder NOTIFY themeChanged)

    Q_PROPERTY(QColor bevelTopLeftColor READ bevelTopLeftColor NOTIFY themeChanged)
    Q_PROPERTY(QColor bevelBottomRightColor READ bevelBottomRightColor NOTIFY themeChanged)
    Q_PROPERTY(QColor inputBevelTopLeftColor READ inputBevelTopLeftColor NOTIFY themeChanged)
    Q_PROPERTY(QColor inputBevelBottomRightColor READ inputBevelBottomRightColor NOTIFY themeChanged)
    Q_PROPERTY(QColor bottomLedgeColor READ bottomLedgeColor NOTIFY themeChanged)
    Q_PROPERTY(QColor topHighlightColor READ topHighlightColor NOTIFY themeChanged)
    Q_PROPERTY(QColor activeItemBg READ activeItemBg NOTIFY themeChanged)
    Q_PROPERTY(QColor activeItemFg READ activeItemFg NOTIFY themeChanged)
    Q_PROPERTY(QColor activeItemBorder READ activeItemBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor treeLineColor READ treeLineColor NOTIFY themeChanged)
    Q_PROPERTY(QColor badgeBg READ badgeBg NOTIFY themeChanged)
    Q_PROPERTY(QColor badgeFg READ badgeFg NOTIFY themeChanged)
    Q_PROPERTY(QColor warmHighlightBg READ warmHighlightBg NOTIFY themeChanged)
    Q_PROPERTY(QColor warmHighlightFg READ warmHighlightFg NOTIFY themeChanged)
    Q_PROPERTY(QColor warmHighlightBorder READ warmHighlightBorder NOTIFY themeChanged)
    Q_PROPERTY(QColor studioIslandBg READ studioIslandBg CONSTANT)
    Q_PROPERTY(QColor studioIslandFg READ studioIslandFg CONSTANT)
    Q_PROPERTY(QColor studioIslandBorder READ studioIslandBorder CONSTANT)

    // Globaler Einzel-Tooltip
    Q_PROPERTY(QString tooltipText READ tooltipText NOTIFY tooltipChanged)
    Q_PROPERTY(qreal tooltipX READ tooltipX NOTIFY tooltipChanged)
    Q_PROPERTY(qreal tooltipY READ tooltipY NOTIFY tooltipChanged)
    Q_PROPERTY(bool tooltipVisible READ tooltipVisible NOTIFY tooltipChanged)

    // Pakete, Muster, Hintergrund & Status
    Q_PROPERTY(QVariantList availableThemes READ availableThemes NOTIFY catalogChanged)
    Q_PROPERTY(QVariantList availablePatterns READ availablePatterns NOTIFY catalogChanged)
    Q_PROPERTY(QString activePatternId READ activePatternId WRITE setActivePatternId NOTIFY themeChanged)
    Q_PROPERTY(qreal activePatternOpacity READ activePatternOpacity WRITE setActivePatternOpacity NOTIFY themeChanged)
    Q_PROPERTY(QString activePatternUrl READ activePatternUrl NOTIFY themeChanged)
    Q_PROPERTY(qreal cardGrainOpacity READ cardGrainOpacity NOTIFY themeChanged)
    Q_PROPERTY(QVariantList currentWallpapers READ currentWallpapers NOTIFY themeChanged)
    Q_PROPERTY(QStringList wallpaperSwatches READ wallpaperSwatches NOTIFY themeChanged)
    Q_PROPERTY(QString activeWallpaperPreset READ activeWallpaperPreset WRITE setActiveWallpaperPreset NOTIFY themeChanged)
    Q_PROPERTY(QString customWallpaperUrl READ customWallpaperUrl NOTIFY themeChanged)
    Q_PROPERTY(QString customWallpaperPath READ customWallpaperPath NOTIFY themeChanged)
    Q_PROPERTY(QStringList activeBackdropStops READ activeBackdropStops NOTIFY themeChanged)
    Q_PROPERTY(qreal wallpaperDimming READ wallpaperDimming WRITE setWallpaperDimming NOTIFY themeChanged)
    Q_PROPERTY(int wallpaperBlur READ wallpaperBlur WRITE setWallpaperBlur NOTIFY themeChanged)
    Q_PROPERTY(bool chameleonActive READ chameleonActive NOTIFY themeChanged)
    Q_PROPERTY(int iconRevision READ iconRevision NOTIFY themeChanged)
    Q_PROPERTY(QString userPacksDir READ userPacksDir CONSTANT)
    Q_PROPERTY(QString packStatusMessage READ packStatusMessage NOTIFY packStatusChanged)

public:
    explicit MxDesignEngine(QObject* parent = nullptr);

    void attachRuntimeServices(MxSqliteVault* vault, MxSoundEngine* soundEngine);
    void attachHardwareProfile(MxHardwareProfile* externalProfile);
    void attachFontRegistry(MxFontRegistry* fontRegistry);
    void attachIconRegistry(MxIconRegistry* iconRegistry);

    QString activeId() const { return committedPack().id; }
    QString activeName() const { return currentPack().name; }
    QString activeSubtitle() const { return currentPack().subtitle; }
    QString activeIcon() const { return currentPack().icon; }
    QString defaultMood() const { return currentPack().defaultMood; }
    QString surfaceStyle() const { return currentPack().surfaceStyle; }
    QString iconSetId() const;
    QString soundProfile() const { return soundPack(); }
    QString soundPack() const;
    bool isLightMode() const { return !darkMode(); }
    bool darkMode() const;
    QString modeLabel() const { return darkMode() ? QStringLiteral("Dunkel") : QStringLiteral("Hell"); }
    qreal fontScale() const { return m_fontScale; }

    QString fontSans() const;
    QString fontHeading() const;
    QString fontReading() const;
    QString fontMono() const;
    qreal letterSpacing() const;
    qreal lineHeight() const;
    int fontSizeTitle() const;
    int fontSizeBody() const;
    int fontSizeCaption() const;
    int fontSizeMicro() const;
    QString cornerStyle() const;
    qreal radiusScale() const;
    int radiusWindow() const;
    int radiusPanel() const;
    int radiusCard() const;
    int radiusControl() const;
    int radiusInput() const;
    int radiusChip() const;
    int radiusTable() const;
    int radiusTooltip() const;
    int radiusTrack() const;
    int radiusIndicator() const;
    int radiusBtn() const { return radiusControl(); }
    int radiusModal() const { return radiusWindow(); }
    int radiusBead() const;
    int menuRadius() const;
    int tooltipRadius() const { return radiusTooltip(); }
    int radiusSm() const;
    int cornerRadiusOverride() const { return currentBackdropState().customRadius; }
    int borderWidth() const { return currentPack().borderWidth; }
    qreal iconStrokeWidth() const { return currentPack().iconStrokeWidth; }

    bool hasBevel() const { return currentPack().hasBevel; }
    int bottomLedgeHeight() const { return currentPack().bottomLedgeHeight; }
    int glassBlurRadius() const { return hardwareProfile().clampBlur(currentPack().glassBlurRadius); }
    int glowStrength() const { return !hardwareProfile().enableGlowShaders() ? 0 : currentPack().glowStrength; }
    bool hasCardGradient() const { return currentPack().hasCardGradient; }
    int pressOffsetY() const { return currentPack().pressOffsetY; }
    const MxHardwareProfile& hardwareProfile() const { return m_extHwProfile ? *m_extHwProfile : m_hwProfile; }
    QString hardwareSummary() const { return hardwareProfile().summary(); }
    bool hardwareLowPower() const { return hardwareProfile().isPiOrLowPower(); }
    int hardwareTierIndex() const { return hardwareProfile().tierIndex(); }
    QString hardwareTier() const { return hardwareProfile().tier(); }
    bool hwEnableGlowShaders() const { return hardwareProfile().enableGlowShaders(); }
    bool hwEnableLiveBlur() const { return hardwareProfile().enableLiveBlur(); }
    bool hwEnableHiDpiPatterns() const { return hardwareProfile().enableHiDpiPatterns(); }
    QString hwTextRenderType() const { return hardwareProfile().textRenderType(); }
    qreal hwMotionScale() const { return hardwareProfile().motionScale(); }
    qreal glassOpacity() const;
    QColor glassSolidColor() const;
    QColor topRimColor() const;
    QColor bottomRimColor() const;
    QColor glowColor() const { return accent(); }
    qreal glowRadius() const;
    bool hasLightSpheres() const;
    Q_INVOKABLE QString patternUrlForDpr(qreal dpr) const;
    Q_INVOKABLE QString sphereUrl(int slotIndex, qreal dpr = 1.0) const;

    QColor sidebarBg() const { return withAlpha(surface(), darkMode() ? 0.90 : 0.95); }
    QColor surfaceHover() const { return withAlpha(accent(), darkMode() ? 0.14 : 0.10); }
    QColor glassBg() const { return withAlpha(surfaceElevated(), darkMode() ? 0.90 : 0.94); }
    QColor windowGlassBg() const { return withAlpha(surface(), darkMode() ? 0.97 : 0.98); }
    QColor beadGlassBg() const { return withAlpha(surfaceElevated(), darkMode() ? 0.97 : 0.99); }
    QColor accentSoft() const { return withAlpha(accent(), darkMode() ? 0.18 : 0.14); }

    QColor bg() const { return m_customSurface.isValid() ? m_customSurface : pal().bg; }
    QColor surface() const { return m_customSurface.isValid() ? m_customSurface.lighter(darkMode() ? 114 : 97) : pal().surface; }
    QColor surfaceElevated() const { return m_customSurface.isValid() ? m_customSurface.lighter(darkMode() ? 126 : 94) : pal().surfaceElevated; }
    QColor cardBg() const { return m_customSurface.isValid() ? m_customSurface.lighter(darkMode() ? 118 : 99) : pal().cardBg; }
    QColor cardBgBottom() const { return pal().cardBgBottom; }
    QColor border() const { return pal().cardBorder; }
    QColor text() const { return pal().text; }
    QColor textMuted() const { return pal().textMuted; }
    QColor accent() const { return m_customAccentOverride.isValid() ? m_customAccentOverride : pal().accent; }
    QColor accent2() const { return m_customAccent2.isValid() ? m_customAccent2 : pal().accent2; }
    QVariantList savedColorTrios() const { return m_savedColorTrios; }

    QColor btnPrimaryBg() const { return pal().btnPrimaryBg; }
    QColor btnPrimaryBgBottom() const { return pal().btnPrimaryBgBottom; }
    QColor btnPrimaryFg() const { return pal().btnPrimaryFg; }
    QColor btnPrimaryBorder() const { return pal().btnPrimaryBorder; }
    QColor btnSoftBg() const { return pal().btnSoftBg; }
    QColor btnSoftFg() const { return pal().btnSoftFg; }
    QColor btnSoftBorder() const { return pal().btnSoftBorder; }
    QColor dangerBg() const { return pal().dangerBg; }
    QColor dangerFg() const { return pal().dangerFg; }
    QColor dangerBorder() const { return pal().dangerBorder; }
    QColor successBg() const { return pal().successBg; }
    QColor successFg() const { return pal().successFg; }
    QColor warningBg() const { return pal().warningBg; }
    QColor warningFg() const { return pal().warningFg; }

    QColor inputBg() const { return pal().inputBg; }
    QColor inputFg() const { return pal().inputFg; }
    QColor inputBorder() const { return pal().inputBorder; }
    QColor selectionBg() const { return pal().selectionBg; }
    QColor selectionFg() const { return pal().selectionFg; }
    QColor tooltipBg() const { return pal().tooltipBg; }
    QColor tooltipFg() const { return pal().tooltipFg; }
    QColor tooltipBorder() const { return pal().tooltipBorder; }
    QColor menuBg() const { return pal().menuBg; }
    QColor menuBorder() const { return pal().menuBorder; }
    QColor divider() const { return pal().divider; }
    QColor overlayBackdrop() const { return pal().overlayBackdrop.isValid() ? pal().overlayBackdrop : QColor(4, 8, 16, 185); }
    QColor starColor() const { return pal().starColor; }
    QColor codeBg() const { return pal().codeBg; }
    QColor codeFg() const { return pal().codeFg; }
    QColor codeHeaderBg() const { return pal().codeHeaderBg; }
    QColor codeBorder() const { return pal().codeBorder; }

    QColor bevelTopLeftColor() const { return pal().bevelTopLeft; }
    QColor bevelBottomRightColor() const { return pal().bevelBottomRight; }
    QColor inputBevelTopLeftColor() const { return pal().inputBevelTopLeft; }
    QColor inputBevelBottomRightColor() const { return pal().inputBevelBottomRight; }
    QColor bottomLedgeColor() const { return pal().bottomLedgeColor; }
    QColor topHighlightColor() const { return pal().topHighlightColor; }
    QColor activeItemBg() const { return pal().activeItemBg; }
    QColor activeItemFg() const { return pal().activeItemFg; }
    QColor activeItemBorder() const { return pal().activeItemBorder; }
    QColor treeLineColor() const { return pal().treeLineColor; }
    QColor badgeBg() const { return pal().badgeBg; }
    QColor badgeFg() const { return pal().badgeFg; }
    QColor warmHighlightBg() const { return pal().warmHighlightBg; }
    QColor warmHighlightFg() const { return pal().warmHighlightFg; }
    QColor warmHighlightBorder() const { return pal().warmHighlightBorder; }

    QColor studioIslandBg() const { return QColor(251, 253, 255); }
    QColor studioIslandFg() const { return QColor(15, 23, 42); }
    QColor studioIslandBorder() const { return QColor(203, 213, 225); }

    QString tooltipText() const { return m_tooltipText; }
    qreal tooltipX() const { return m_tooltipX; }
    qreal tooltipY() const { return m_tooltipY; }
    bool tooltipVisible() const { return m_tooltipVisible; }

    QVariantList availableThemes() const;
    QVariantList availablePatterns() const;
    QVariantList currentWallpapers() const;
    QStringList wallpaperSwatches() const { return m_wallpaperSwatches; }
    QString activeWallpaperPreset() const;
    QString customWallpaperUrl() const;
    QString customWallpaperPath() const;
    QStringList activeBackdropStops() const;
    qreal wallpaperDimming() const;
    int wallpaperBlur() const;
    bool chameleonActive() const;
    QString customAccentHex() const;
    QString activePatternId() const;
    qreal activePatternOpacity() const;
    QString activePatternUrl() const;
    qreal cardGrainOpacity() const { return currentPack().cardGrainOpacity; }
    int iconRevision() const { return m_iconRev; }
    QString userPacksDir() const;
    QString packStatusMessage() const { return m_packStatusMsg; }

    Q_INVOKABLE QString icon(const QString& key, const QString& fallback = QString()) const;
    Q_INVOKABLE QString rasterIconUrl(const QString& pack, const QString& name) const;
    Q_INVOKABLE bool hasCustomSvgIcon(const QString& shapeName) const;
    Q_INVOKABLE QString customSvgIconUrl(const QString& shapeName, const QColor& tintColor) const;

    Q_INVOKABLE void setActiveId(const QString& id);
    Q_INVOKABLE void setDarkMode(bool dark);
    Q_INVOKABLE void toggleDarkMode();
    Q_INVOKABLE void setFontScale(qreal scale);
    Q_INVOKABLE void nextTheme();
    Q_INVOKABLE void reloadUserDesigns();

    // Schwebevorschau & Hintergrund
    Q_INVOKABLE void previewTheme(const QString& id);
    Q_INVOKABLE void clearThemePreview();
    Q_INVOKABLE void previewWallpaperPreset(const QString& presetId);
    Q_INVOKABLE void clearWallpaperPreview();
    Q_INVOKABLE void setActiveWallpaperPreset(const QString& presetId);
    Q_INVOKABLE void setWallpaperDimming(qreal dim);
    Q_INVOKABLE void setWallpaperBlur(int blurPx);
    Q_INVOKABLE void setCustomWallpaperFile(const QString& filePath, bool autoChameleon = true);
    Q_INVOKABLE bool applyLatestAtelierWallpaper(bool autoChameleon = true);
    Q_INVOKABLE void clearCustomWallpaper();
    Q_INVOKABLE bool applyChameleonFromCurrentWallpaper();
    Q_INVOKABLE void setCustomAccentHex(const QString& hexColor);
    Q_INVOKABLE void setCustomAccentColor(const QString& hexColor) { setCustomAccentHex(hexColor); }
    Q_INVOKABLE void setCustomCornerRadius(int radiusPx);
    Q_INVOKABLE void setActivePatternId(const QString& patternId);
    Q_INVOKABLE void setActivePatternOpacity(qreal opacity);
    Q_INVOKABLE void setActiveIconSetId(const QString& setId);
    Q_INVOKABLE void setActiveSoundPack(const QString& soundPackId);
    Q_INVOKABLE void resetDesignCustomizations();
    Q_INVOKABLE QString saveAsCustomDesign(const QString& customName, const QString& customIcon = QStringLiteral("🎨"));

    // Kompilierfreier .mxpack Austausch (Export / Datei-Import / URL von Pi & GitHub / KI-Live-Körper)
    Q_INVOKABLE QString exportActiveTheme(const QString& targetFilePath = QString());
    Q_INVOKABLE bool importThemeArchive(const QString& localPath);
    Q_INVOKABLE QString exportActivePackArchive();
    Q_INVOKABLE bool importPackArchiveOrFolder(const QString& localPath);
    Q_INVOKABLE void installPackFromUrl(const QString& urlText);
    Q_INVOKABLE bool applyAiDesignActionJson(const QString& jsonPayload);
    Q_INVOKABLE bool deleteUserPack(const QString& packId);

    // Kompatibilitäts-Methoden (Karten-Tints, Tooltip, Farb-Trios)
    Q_INVOKABLE QColor resolveCardTintBg(const QString& tintRole, bool bottomStop = false) const;
    Q_INVOKABLE QColor resolveCardTintBorder(const QString& tintRole) const;
    Q_INVOKABLE QColor resolveCardTintFg(const QString& tintRole) const;
    Q_INVOKABLE QColor withAlpha(const QColor& c, qreal alpha) const;
    Q_INVOKABLE void showGlobalTooltip(const QString& text, qreal globalX, qreal globalY);
    Q_INVOKABLE void showGlobalTooltip(QObject* anchorItem, const QString& text);
    Q_INVOKABLE void hideGlobalTooltip(QObject* anchorItem);
    Q_INVOKABLE void hideGlobalTooltip();
    Q_INVOKABLE void setCustomTrioColor(int slotIndex, const QString& hexColor);
    Q_INVOKABLE void resetCustomTrio();
    Q_INVOKABLE void saveNamedColorTrio(const QString& name);
    Q_INVOKABLE void applySavedColorTrio(const QString& id);
    Q_INVOKABLE void deleteSavedColorTrio(const QString& id);

    void applyTransientPack(const DesignPackSpec& pack);

signals:
    void themeChanged();
    void catalogChanged();
    void tooltipChanged();
    void savedColorTriosChanged();
    void packStatusChanged();

private:
    QStringList designDirectories() const;
    QStringList fontSearchDirectories() const;
    QStringList iconFiles() const;
    QString backdropStatePath() const;
    void loadBackdropStates();
    void saveBackdropStates() const;
    void loadSavedColorTrios();
    void persistSavedColorTrios() const;
    void rebuildActiveAdjustedPalette();
    void syncSoundAndPersistSelection();
    void syncFontRegistryCurrentPack();
    void syncIconRegistryCurrentPack();
    void setupHotReloadWatcher();
    void scheduleHotReload(const QString& changedPath);
    void refreshHotReloadWatchPaths(const QStringList& extraFiles);
    void performDebouncedHotReload();
    void reloadUserDesignsPreservingBroken(const QSet<QString>& brokenPackIds);
    DesignPackSpec buildEffectiveExportSpec() const;
    void updateWallpaperSwatches(const QString& filePath);
    void setPackStatus(const QString& msg);
    QColor extractVibrantColorFromImage(const QString& filePath) const;

    const DesignPackSpec& committedPack() const;
    const DesignPackSpec& currentPack() const;
    PerThemeBackdropState currentBackdropState() const;
    const DesignPaletteVariant& pal() const;

    MxHardwareProfile m_hwProfile {false};
    MxHardwareProfile* m_extHwProfile {nullptr};
    MxFontRegistry* m_fontRegistry {nullptr};
    MxIconRegistry* m_iconRegistry {nullptr};
    MxSqliteVault* m_vault {nullptr};
    MxSoundEngine* m_soundEngine {nullptr};

    QFileSystemWatcher m_watcher;
    QTimer m_hotReloadTimer;
    QSet<QString> m_pendingHotReloadPaths;
    QStringList m_lastWatchedFiles;
    QHash<QString, DesignPackSpec> m_lastValidPacksById;
    DesignPackSpec m_fallbackPack;
    std::vector<DesignPackSpec> m_packs;
    QHash<QString, QString> m_icons;
    QHash<QString, PerThemeBackdropState> m_backdropByTheme;

    DesignPaletteVariant m_effectiveLight;
    DesignPaletteVariant m_effectiveDark;

    std::size_t m_activeIndex {0};
    int m_previewIndex {-1};
    QString m_previewPresetId;
    DesignPackSpec m_transientPack;
    bool m_hasTransientPack {false};
    bool m_darkMode {false};
    qreal m_fontScale {1.0};
    int m_iconRev {1};

    QStringList m_wallpaperSwatches;
    QColor m_customSurface;
    QColor m_customAccentOverride;
    QColor m_customAccent2;
    QVariantList m_savedColorTrios;

    QString m_tooltipText;
    qreal m_tooltipX {0.0};
    qreal m_tooltipY {0.0};
    bool m_tooltipVisible {false};
    QString m_packStatusMsg;
};

} // namespace mx
