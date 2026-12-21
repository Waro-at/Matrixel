#pragma once

#include "ui/MxDesignTokens.hpp"
#include <QColor>
#include <QImage>
#include <QString>

namespace mx {

struct ImageStyleSignature {
    bool valid {false};
    QColor primaryAccent {QColor(16, 185, 129)};
    QColor secondaryAccent {QColor(56, 189, 248)};
    QStringList paletteSwatches;
    QColor paperTone {QColor(250, 249, 246)};
    QColor nightTone {QColor(15, 20, 28)};
    double avgLuminance {0.5};
    double warmth {0.0};       // -1.0 (kühl/Tech) .. +1.0 (warm/Papier)
    double edgeEnergy {0.25};  // 0.0 (weich/Aquarell) .. 1.0 (scharf/Platine)
    QString suggestedPattern {QStringLiteral("paper")};
    int suggestedRadius {16};
};

struct StudioSynthesisRecipe {
    QString id;
    QString name;
    QString icon {QStringLiteral("✨")};
    QColor primary {QColor(16, 185, 129)};
    QColor secondary {QColor(56, 189, 248)};
    double warmth {0.0};          // -1.0 .. +1.0
    int roundness {16};           // 0 .. 28
    double surfaceFeel {0.35};    // 0.0 (ruhiges Papier) .. 1.0 (Glas & Tiefe)
    QString patternId {QStringLiteral("paper")};
    double patternStrength {0.10}; // 0.0 .. 0.35
};

class MxPaletteSynthesizer {
public:
    static double relativeLuminance(const QColor& c);
    static double contrastRatio(const QColor& a, const QColor& b);
    static QColor ensureContrast(const QColor& fg, const QColor& bg, double minRatio, bool darkBg);

    static void sanitizePalette(DesignPaletteVariant& pal, bool dark);
    static ImageStyleSignature extractFromImage(const QImage& source);
    static DesignPackSpec synthesizePack(const StudioSynthesisRecipe& recipe);
};

} // namespace mx
