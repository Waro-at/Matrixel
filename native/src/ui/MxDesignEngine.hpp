#pragma once

#include "ui/MxDesignTokens.hpp"
#include <QColor>
#include <QFileSystemWatcher>
#include <QHash>
#include <QObject>
#include <QStringList>
#include <QVariantList>

namespace mx {

struct PerThemeBackdropState {
    QString presetId;
    QString customFile;
    qreal dimming {0.18};
    int blur {0};
    QColor customAccent;
    int customRadius {-1};
    QString patternId;
    qreal patternOpacity {-1.0};
};

class MxDesignEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString activeId READ activeId WRITE setActiveId NOTIFY themeChanged)
    Q_PROPERTY(QString activeName READ activeName NOTIFY themeChanged)
    Q_PROPERTY(QString activeIcon READ activeIcon NOTIFY themeChanged)
    Q_PROPERTY(bool darkMode READ darkMode WRITE setDarkMode NOTIFY themeChanged)
    Q_PROPERTY(QString modeLabel READ modeLabel NOTIFY themeChanged)

    // Geometrie, Schriften & 3D-Charakteristik
    Q_PROPERTY(QString fontSans READ fontSans NOTIFY themeChanged)
    Q_PROPERTY(QString fontMono READ fontMono NOTIFY themeChanged)
    Q_PROPERTY(int radiusCard READ radiusCard NOTIFY themeChanged)
    Q_PROPERTY(int radiusBtn READ radiusBtn NOTIFY themeChanged)
    Q_PROPERTY(int radiusInput READ radiusInput NOTIFY themeChanged)
    Q_PROPERTY(int radiusModal READ radiusModal NOTIFY themeChanged)
    Q_PROPERTY(int menuRadius READ menuRadius NOTIFY themeChanged)
    Q_PROPERTY(int tooltipRadius READ tooltipRadius NOTIFY themeChanged)
    Q_PROPERTY(int radiusSm READ radiusSm NOTIFY themeChanged)
    Q_PROPERTY(int radiusButton READ radiusBtn NOTIFY themeChanged)
    Q_PROPERTY(int radiusControl READ radiusInput NOTIFY themeChanged)
    Q_PROPERTY(QColor sidebarBg READ sidebarBg NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceAlt READ surfaceElevated NOTIFY themeChanged)
    Q_PROPERTY(QColor appBg READ bg NOTIFY themeChanged)
    Q_PROPERTY(QColor glassBg READ glassBg NOTIFY themeChanged)
    Q_PROPERTY(QColor windowGlassBg READ windowGlassBg NOTIFY themeChanged)
    Q_PROPERTY(QColor beadGlassBg READ beadGlassBg NOTIFY themeChanged)
    Q_PROPERTY(QColor accentSoft READ accentSoft NOTIFY themeChanged)
    Q_PROPERTY(QColor emerald READ successFg NOTIFY themeChanged)
    Q_PROPERTY(QColor danger READ dangerFg NOTIFY themeChanged)
    Q_PROPERTY(int borderWidth READ borderWidth NOTIFY themeChanged)
    Q_PROPERTY(bool hasBevel READ hasBevel NOTIFY themeChanged)
    Q_PROPERTY(int bottomLedgeHeight READ bottomLedgeHeight NOTIFY themeChanged)
    Q_PROPERTY(int glassBlurRadius READ glassBlurRadius NOTIFY themeChanged)
    Q_PROPERTY(bool hasCardGradient READ hasCardGradient NOTIFY themeChanged)
    Q_PROPERTY(int pressOffsetY READ pressOffsetY NOTIFY themeChanged)

    // Kern-Farbtokens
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

    // Eingabefelder, Menüs, Tooltips, Overlay & Code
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

    // 3D-Kanten & Studio-Insel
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

    // Designs, Symbole & Schreibtisch-Atmosphären (v2.38.0)
    Q_PROPERTY(QVariantList availableThemes READ availableThemes NOTIFY catalogChanged)
    Q_PROPERTY(QString activePatternId READ activePatternId WRITE setActivePatternId NOTIFY themeChanged)
    Q_PROPERTY(qreal activePatternOpacity READ activePatternOpacity WRITE setActivePatternOpacity NOTIFY themeChanged)
    Q_PROPERTY(QString activePatternUrl READ activePatternUrl NOTIFY themeChanged)
    Q_PROPERTY(qreal cardGrainOpacity READ cardGrainOpacity NOTIFY themeChanged)
    Q_PROPERTY(QVariantList currentWallpapers READ currentWallpapers NOTIFY themeChanged)
    Q_PROPERTY(QString activeWallpaperPreset READ activeWallpaperPreset WRITE setActiveWallpaperPreset NOTIFY themeChanged)
    Q_PROPERTY(QString customWallpaperUrl READ customWallpaperUrl NOTIFY themeChanged)
    Q_PROPERTY(QString customWallpaperPath READ customWallpaperPath NOTIFY themeChanged)
    Q_PROPERTY(QStringList activeBackdropStops READ activeBackdropStops NOTIFY themeChanged)
    Q_PROPERTY(qreal wallpaperDimming READ wallpaperDimming WRITE setWallpaperDimming NOTIFY themeChanged)
    Q_PROPERTY(int wallpaperBlur READ wallpaperBlur WRITE setWallpaperBlur NOTIFY themeChanged)
    Q_PROPERTY(bool chameleonActive READ chameleonActive NOTIFY themeChanged)
    Q_PROPERTY(int iconRevision READ iconRevision NOTIFY themeChanged)

public:
    explicit MxDesignEngine(QObject* parent = nullptr);

    QString activeId() const { return committedPack().id; }
    QString activeName() const { return currentPack().name; }
    QString activeIcon() const { return currentPack().icon; }
    bool isLightMode() const { return !darkMode(); }
    bool darkMode() const { return m_darkMode; }
    QString modeLabel() const { return m_darkMode ? QStringLiteral("Dunkel") : QStringLiteral("Hell"); }

    QString fontSans() const { return currentPack().fontSans; }
    QString fontMono() const { return currentPack().fontMono; }
    int radiusCard() const;
    int radiusBtn() const;
    int radiusInput() const { return currentPack().radiusInput; }
    int radiusModal() const { return currentPack().radiusModal; }
    int menuRadius() const { return currentPack().menuRadius; }
    int tooltipRadius() const { return currentPack().tooltipRadius; }
    int radiusSm() const { return std::max(4, radiusBtn() - 2); }
    QColor sidebarBg() const { return withAlpha(pal().surface, m_darkMode ? 0.88 : 0.94); }
    QColor glassBg() const { return withAlpha(pal().surfaceElevated, m_darkMode ? 0.88 : 0.93); }
    QColor windowGlassBg() const { return withAlpha(pal().surface, m_darkMode ? 0.97 : 0.98); }
    QColor beadGlassBg() const { return withAlpha(pal().surfaceElevated, m_darkMode ? 0.97 : 0.99); }
    QColor accentSoft() const { return withAlpha(pal().accent, m_darkMode ? 0.18 : 0.14); }
    int borderWidth() const { return currentPack().borderWidth; }

    bool hasBevel() const { return currentPack().hasBevel; }
    int bottomLedgeHeight() const { return currentPack().bottomLedgeHeight; }
    int glassBlurRadius() const { return currentPack().glassBlurRadius; }
    bool hasCardGradient() const { return currentPack().hasCardGradient; }
    int pressOffsetY() const { return currentPack().pressOffsetY; }

    QColor bg() const { return m_customSurface.isValid() ? m_customSurface : pal().bg; }
    QColor surface() const { return m_customSurface.isValid() ? m_customSurface.lighter(m_darkMode ? 114 : 97) : pal().surface; }
    QColor surfaceElevated() const { return pal().surfaceElevated; }
    QColor cardBg() const { return m_customSurface.isValid() ? m_customSurface.lighter(m_darkMode ? 122 : 102) : pal().cardBg; }
    QColor cardBgBottom() const { return pal().cardBgBottom; }
    QColor border() const { return pal().cardBorder; }
    QColor text() const { return pal().text; }
    QColor textMuted() const { return pal().textMuted; }
    QColor accent() const { return m_customAccentOverride.isValid() ? m_customAccentOverride : pal().accent; }
    QColor accent2() const { return m_customAccent2.isValid() ? m_customAccent2 : pal().accent2; }

    QColor btnPrimaryBg() const { return m_customAccentOverride.isValid() ? m_customAccentOverride : pal().btnPrimaryBg; }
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
    QVariantList currentWallpapers() const;
    QString activeWallpaperPreset() const;
    QString customWallpaperUrl() const;
    QString customWallpaperPath() const;
    QStringList activeBackdropStops() const;
    qreal wallpaperDimming() const;
    int wallpaperBlur() const;
    bool chameleonActive() const;
    QString activePatternId() const;
    qreal activePatternOpacity() const;
    QString activePatternUrl() const;
    qreal cardGrainOpacity() const { return currentPack().cardGrainOpacity; }
    int iconRevision() const { return m_iconRev; }

    Q_INVOKABLE QString icon(const QString& key, const QString& fallback = QString()) const;
    Q_INVOKABLE QString rasterIconUrl(const QString& pack, const QString& name) const;

    Q_INVOKABLE void setActiveId(const QString& id);
    Q_INVOKABLE void setDarkMode(bool dark);
    Q_INVOKABLE void toggleDarkMode();
    Q_INVOKABLE void nextTheme();
    Q_INVOKABLE void reloadUserDesigns();

    // Echtzeit-Schwebevorschau & Pro-Design-Atmosphäre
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
    Q_INVOKABLE void setCustomAccentColor(const QString& hexColor);
    Q_INVOKABLE void setCustomCornerRadius(int radiusPx);
    Q_INVOKABLE void resetDesignCustomizations();
    Q_INVOKABLE void setCustomAccentHex(const QString& hexColor);
    Q_INVOKABLE QString customAccentHex() const;
    Q_INVOKABLE void setCustomTrioColor(int slotIndex, const QString& hexColor);
    Q_INVOKABLE void resetCustomTrio();
    Q_INVOKABLE QVariantList savedColorTrios() const { return m_savedColorTrios; }
    Q_INVOKABLE void saveNamedColorTrio(const QString& name);
    Q_INVOKABLE void applySavedColorTrio(const QString& id);
    Q_INVOKABLE void deleteSavedColorTrio(const QString& id);
    Q_INVOKABLE void setActivePatternId(const QString& patternId);
    Q_INVOKABLE void setActivePatternOpacity(qreal opacity);
    void applyTransientPack(const DesignPackSpec& pack);
    Q_INVOKABLE QString saveAsCustomDesign(const QString& customName, const QString& customIcon = QString());

    Q_INVOKABLE QColor resolveCardTintBg(const QString& tintRole, bool bottomStop = false) const;
    Q_INVOKABLE QColor resolveCardTintBorder(const QString& tintRole) const;
    Q_INVOKABLE QColor resolveCardTintFg(const QString& tintRole) const;
    Q_INVOKABLE QColor withAlpha(const QColor& c, qreal alpha) const;

    Q_INVOKABLE void showGlobalTooltip(const QString& text, qreal globalX, qreal globalY);
    Q_INVOKABLE void showGlobalTooltip(QObject* anchorItem, const QString& text);
    Q_INVOKABLE void hideGlobalTooltip();
    Q_INVOKABLE void hideGlobalTooltip(QObject* anchorItem);

signals:
    void themeChanged();
    void savedColorTriosChanged();
    void catalogChanged();
    void tooltipChanged();

private:
    QStringList designDirectories() const;
    QStringList iconFiles() const;
    QString backdropStatePath() const;
    void loadBackdropStates();
    void saveBackdropStates() const;
    void rebuildActiveAdjustedPalette();
    QColor extractVibrantColorFromImage(const QString& filePath) const;

    const DesignPackSpec& committedPack() const;
    const DesignPackSpec& currentPack() const;
    const DesignPaletteVariant& pal() const;
    PerThemeBackdropState currentBackdropState() const;

    QFileSystemWatcher m_watcher;
    std::vector<DesignPackSpec> m_packs;
    DesignPackSpec m_fallbackPack;
    DesignPaletteVariant m_effectiveLight;
    DesignPaletteVariant m_effectiveDark;
    QHash<QString, QString> m_icons;
    QHash<QString, PerThemeBackdropState> m_backdropByTheme;

    std::size_t m_activeIndex {0};
    int m_previewIndex {-1};
    bool m_hasTransientPack {false};
    DesignPackSpec m_transientPack;
    QString m_previewPresetId;
    bool m_darkMode {true};
    int m_iconRev {1};

    QString m_tooltipText;
    qreal m_tooltipX {0.0};
    qreal m_tooltipY {0.0};
    bool m_tooltipVisible {false};
    QColor m_customSurface;
    QColor m_customAccentOverride;
    QColor m_customAccent2;
    QVariantList m_savedColorTrios;
    void loadSavedColorTrios();
    void persistSavedColorTrios() const;
};

} // namespace mx
