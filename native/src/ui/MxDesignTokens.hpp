#pragma once

#include <QColor>
#include <QHash>
#include <QJsonObject>
#include <QString>
#include <QStringList>
#include <vector>

namespace mx {

struct DesignPaletteVariant {
    QColor bg;
    QColor surface;
    QColor surfaceElevated;
    QColor cardBg;
    QColor cardBgBottom;
    QColor cardBorder;
    QColor text;
    QColor textMuted;
    QColor accent;
    QColor accent2;

    QColor btnPrimaryBg;
    QColor btnPrimaryBgBottom;
    QColor btnPrimaryFg;
    QColor btnPrimaryBorder;

    QColor btnSoftBg;
    QColor btnSoftFg;
    QColor btnSoftBorder;

    QColor dangerBg;
    QColor dangerFg;
    QColor dangerBorder;
    QColor successBg;
    QColor successFg;
    QColor warningBg;
    QColor warningFg;

    QColor inputBg;
    QColor inputFg;
    QColor inputBorder;
    QColor selectionBg;
    QColor selectionFg;

    QColor tooltipBg;
    QColor tooltipFg;
    QColor tooltipBorder;

    QColor menuBg;
    QColor menuBorder;
    QColor divider;
    QColor overlayBackdrop;
    QColor starColor;

    QColor codeBg;
    QColor codeFg;
    QColor codeHeaderBg;
    QColor codeBorder;

    QColor bevelTopLeft;
    QColor bevelBottomRight;
    QColor inputBevelTopLeft;
    QColor inputBevelBottomRight;
    QColor bottomLedgeColor;
    QColor topHighlightColor;

    QColor activeItemBg;
    QColor activeItemFg;
    QColor activeItemBorder;
    QColor treeLineColor;
    QColor badgeBg;
    QColor badgeFg;
    QColor warmHighlightBg;
    QColor warmHighlightFg;
    QColor warmHighlightBorder;
};

struct DesignWallpaperPreset {
    QString id;
    QString name;
    QStringList lightStops;
    QStringList darkStops;
};

struct DesignPackSpec {
    int order {99};
    QString id;
    QString name;
    QString subtitle;
    QString icon;
    QString category {QStringLiteral("classic")};       // "classic" | "youth" | "custom"
    QString defaultMood {QStringLiteral("auto")};      // "light" | "dark" | "auto"
    QString surfaceStyle {QStringLiteral("flat")};     // "flat" | "glass" | "relief" | "bevel" | "wire"
    QString iconSetId {QStringLiteral("minimal")};
    QString soundProfile {QStringLiteral("soft-wood")};

    QString fontSans;
    QString fontReading;
    QString fontMono;
    QString fontHeading;
    double letterSpacing {0.0};
    double lineHeight {1.35};
    int fontSizeTitle {16};
    int fontSizeBody {13};
    int fontSizeCaption {11};
    int fontSizeMicro {10};

    QString cornerStyle {QStringLiteral("soft")}; // "sharp" | "matrix" | "soft" | "pill"
    double radiusScale {1.0};

    int radiusWindow {18};
    int radiusPanel {14};
    int radiusCard {14};
    int radiusControl {12};
    int radiusInput {10};
    int radiusChip {10};
    int radiusTable {10};
    int radiusTooltip {8};
    int radiusTrack {3};
    int radiusIndicator {999};

    int radiusBtn {12};
    int radiusModal {18};
    int radiusBead {999};
    int menuRadius {14};
    int tooltipRadius {8};
    int borderWidth {1};
    double iconStrokeWidth {1.45};

    bool hasBevel {false};
    int bottomLedgeHeight {0};
    int glassBlurRadius {0};
    int glowStrength {0};
    bool hasCardGradient {false};
    int pressOffsetY {0};

    QString defaultPatternId {QStringLiteral("none")};
    double defaultPatternOpacity {0.0};
    double cardGrainOpacity {0.0};

    QHash<QString, QString> iconOverrides;
    std::vector<DesignWallpaperPreset> wallpapers;
    DesignPaletteVariant light;
    DesignPaletteVariant dark;
};

class MxDesignCatalog {
public:
    static std::vector<DesignPackSpec> loadPacksFromDirectories(const QStringList& dirs,
                                                                const QStringList& defaultJsonPaths,
                                                                DesignPackSpec* outDefaultSpec = nullptr,
                                                                QStringList* watchedFiles = nullptr);
    static DesignPackSpec parsePackFromJsonObject(const QJsonObject& merged, const QString& fallbackId = QString());
    static QJsonObject packToJsonObject(const DesignPackSpec& pack);
    static void appendUserDesignsFromJson(std::vector<DesignPackSpec>& target, const QString& jsonPath, const QStringList& defaultJsonPaths = {});
    static QHash<QString, QString> loadIconsFromFiles(const QStringList& jsonPaths);
    static bool savePackToJsonFile(const DesignPackSpec& pack, const QString& filePath);
    static void applyAccentOverride(DesignPaletteVariant& pal, const QColor& accent, bool dark);
};

} // namespace mx
