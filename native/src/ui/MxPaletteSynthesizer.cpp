#include "ui/MxPaletteSynthesizer.hpp"

#include <algorithm>
#include <array>
#include <cmath>

namespace mx {

namespace {
QColor mix(const QColor& a, const QColor& b, qreal t) {
    const qreal tc = qBound(0.0, t, 1.0);
    const qreal inv = 1.0 - tc;
    QColor out;
    out.setRedF(a.redF() * inv + b.redF() * tc);
    out.setGreenF(a.greenF() * inv + b.greenF() * tc);
    out.setBlueF(a.blueF() * inv + b.blueF() * tc);
    out.setAlphaF(a.alphaF() * inv + b.alphaF() * tc);
    return out;
}

QColor withAlphaVal(const QColor& c, qreal a) {
    QColor out = c;
    out.setAlphaF(qBound(0.0, a, 1.0));
    return out;
}

double linChannel(double v) {
    const double cv = std::isfinite(v) ? std::clamp(v, 0.0, 1.0) : 0.0;
    return (cv <= 0.04045) ? (cv / 12.92) : std::pow((cv + 0.055) / 1.055, 2.4);
}
} // namespace

double MxPaletteSynthesizer::relativeLuminance(const QColor& c) {
    if (!c.isValid()) return 0.0;
    return 0.2126 * linChannel(c.redF()) + 0.7152 * linChannel(c.greenF()) + 0.0722 * linChannel(c.blueF());
}

double MxPaletteSynthesizer::contrastRatio(const QColor& a, const QColor& b) {
    const double l1 = relativeLuminance(a);
    const double l2 = relativeLuminance(b);
    const double denom = std::max(0.05, std::min(l1, l2) + 0.05);
    const double ratio = (std::max(l1, l2) + 0.05) / denom;
    return std::isfinite(ratio) ? ratio : 1.0;
}

QColor MxPaletteSynthesizer::ensureContrast(const QColor& fg, const QColor& bg, double minRatio, bool darkBg) {
    QColor candidate = fg.isValid() ? fg : (darkBg ? QColor(244, 247, 251) : QColor(15, 23, 42));
    candidate.setAlpha(255);
    QColor opaqueBg = bg.isValid() ? bg : (darkBg ? QColor(14, 18, 26) : QColor(248, 250, 252));
    opaqueBg.setAlpha(255);

    if (contrastRatio(candidate, opaqueBg) >= minRatio) return candidate;

    const QColor pole = darkBg ? QColor(255, 255, 255) : QColor(8, 12, 20);
    for (int step = 1; step <= 20; ++step) {
        const QColor mixed = mix(candidate, pole, step / 20.0);
        if (contrastRatio(mixed, opaqueBg) >= minRatio) return mixed;
    }
    return pole;
}

void MxPaletteSynthesizer::sanitizePalette(DesignPaletteVariant& pal, bool dark) {
    if (!pal.bg.isValid()) pal.bg = dark ? QColor(12, 16, 24) : QColor(247, 249, 252);
    pal.bg.setAlpha(255);

    if (!pal.surface.isValid()) pal.surface = pal.bg;
    pal.surface.setAlpha(255);

    if (!pal.surfaceElevated.isValid()) pal.surfaceElevated = pal.surface;
    pal.surfaceElevated.setAlpha(255);

    // Kritischer Fix gegen durchscheinendes Schwarz im Hell-Modus!
    if (!pal.cardBg.isValid()) pal.cardBg = pal.surface;
    if (!dark) {
        if (pal.cardBg.alpha() < 246) {
            const qreal a = pal.cardBg.alphaF();
            pal.cardBg = mix(pal.surface, QColor(pal.cardBg.red(), pal.cardBg.green(), pal.cardBg.blue(), 255), a);
            pal.cardBg.setAlpha(250);
        }
        if (relativeLuminance(pal.cardBg) < 0.42) {
            pal.cardBg = mix(pal.cardBg, QColor(252, 253, 255), 0.78);
            pal.cardBg.setAlpha(252);
        }
    } else {
        if (pal.cardBg.alpha() < 232) pal.cardBg.setAlpha(238);
    }

    if (!pal.cardBgBottom.isValid()) pal.cardBgBottom = pal.cardBg;
    pal.cardBgBottom.setAlpha(pal.cardBg.alpha());

    if (!pal.menuBg.isValid()) pal.menuBg = pal.surfaceElevated;
    pal.menuBg.setAlpha(dark ? std::max(242, pal.menuBg.alpha()) : std::max(248, pal.menuBg.alpha()));

    if (!pal.overlayBackdrop.isValid()) {
        pal.overlayBackdrop = dark ? QColor(3, 6, 14, 178) : QColor(15, 23, 42, 92);
    } else if (!dark && pal.overlayBackdrop.alpha() > 125) {
        pal.overlayBackdrop.setAlpha(96);
    }

    pal.text = ensureContrast(pal.text, pal.cardBg, 5.2, dark);
    pal.textMuted = ensureContrast(pal.textMuted, pal.cardBg, 3.4, dark);
    pal.inputFg = ensureContrast(pal.inputFg, pal.inputBg.isValid() ? pal.inputBg : pal.cardBg, 4.8, dark);
    pal.btnSoftFg = ensureContrast(pal.btnSoftFg, pal.btnSoftBg.isValid() ? pal.btnSoftBg : pal.surface, 4.5, dark);
    pal.activeItemFg = ensureContrast(pal.activeItemFg, pal.cardBg, 4.5, dark);

    if (pal.btnPrimaryBg.isValid()) {
        const bool darkBtn = relativeLuminance(pal.btnPrimaryBg) < 0.44;
        pal.btnPrimaryFg = ensureContrast(pal.btnPrimaryFg, pal.btnPrimaryBg, 4.6, darkBtn);
    }

    // Verhindert invalide QColor() -> #000000 (pechschwarze 2px-Kastenrahmen in Bevel/Relief-Designs!)
    const QColor safeEdge = pal.cardBorder.isValid() ? pal.cardBorder : withAlphaVal(pal.text, 0.16);
    if (!pal.bevelTopLeft.isValid()) {
        pal.bevelTopLeft = dark ? QColor(255, 255, 255, 34) : QColor(255, 255, 255, 210);
    }
    if (!pal.bevelBottomRight.isValid()) {
        pal.bevelBottomRight = dark ? QColor(0, 0, 0, 105) : withAlphaVal(mix(safeEdge, pal.text, 0.22), 0.16);
    }
    if (!pal.inputBevelTopLeft.isValid()) {
        pal.inputBevelTopLeft = dark ? QColor(0, 0, 0, 95) : withAlphaVal(mix(safeEdge, pal.text, 0.18), 0.13);
    }
    if (!pal.inputBevelBottomRight.isValid()) {
        pal.inputBevelBottomRight = dark ? QColor(255, 255, 255, 26) : QColor(255, 255, 255, 195);
    }
}

ImageStyleSignature MxPaletteSynthesizer::extractFromImage(const QImage& source) {
    ImageStyleSignature sig;
    if (source.isNull()) return sig;

    const QImage img = source.scaled(88, 88, Qt::KeepAspectRatio, Qt::SmoothTransformation)
                             .convertToFormat(QImage::Format_RGB32);
    if (img.width() < 4 || img.height() < 4) return sig;

    struct Bucket { double weight {0.0}; double r {0.0}; double g {0.0}; double b {0.0}; };
    std::array<Bucket, 12> buckets{};

    double lumSum = 0.0;
    double warmSum = 0.0;
    double edgeSum = 0.0;
    int totalPx = 0;

    for (int y = 0; y < img.height(); ++y) {
        for (int x = 0; x < img.width(); ++x) {
            const QColor px = img.pixelColor(x, y);
            const double lum = relativeLuminance(px);
            lumSum += lum;
            warmSum += (px.redF() * 0.65 + px.greenF() * 0.35) - px.blueF();
            ++totalPx;

            if (x + 1 < img.width() && y + 1 < img.height()) {
                const QColor rx = img.pixelColor(x + 1, y);
                const QColor by = img.pixelColor(x, y + 1);
                edgeSum += std::abs(lum - relativeLuminance(rx)) + std::abs(lum - relativeLuminance(by));
            }

            float h = 0.f, s = 0.f, v = 0.f;
            px.getHsvF(&h, &s, &v);
            if (h < 0.f || s < 0.14f || v < 0.14f || v > 0.98f) continue;

            const int bi = qBound(0, static_cast<int>(h * 12.0f) % 12, 11);
            const double w = static_cast<double>(s) * (0.45 + 0.55 * std::sin(static_cast<double>(v) * 3.14159));
            buckets[static_cast<std::size_t>(bi)].weight += w;
            buckets[static_cast<std::size_t>(bi)].r += px.redF() * w;
            buckets[static_cast<std::size_t>(bi)].g += px.greenF() * w;
            buckets[static_cast<std::size_t>(bi)].b += px.blueF() * w;
        }
    }

    sig.valid = true;
    sig.avgLuminance = totalPx > 0 ? (lumSum / totalPx) : 0.5;
    sig.warmth = qBound(-1.0, (totalPx > 0 ? (warmSum / totalPx) : 0.0) * 2.2, 1.0);
    sig.edgeEnergy = qBound(0.0, (totalPx > 0 ? (edgeSum / totalPx) : 0.1) * 4.2, 1.0);

    std::vector<int> orderIdx(12);
    for (int i = 0; i < 12; ++i) orderIdx[static_cast<std::size_t>(i)] = i;
    std::sort(orderIdx.begin(), orderIdx.end(), [&](int a, int b) {
        return buckets[static_cast<std::size_t>(a)].weight > buckets[static_cast<std::size_t>(b)].weight;
    });
    for (int bi : orderIdx) {
        const auto& bk = buckets[static_cast<std::size_t>(bi)];
        if (bk.weight <= 0.02) break;
        const QColor sw = QColor::fromRgbF(bk.r / bk.weight, bk.g / bk.weight, bk.b / bk.weight);
        sig.paletteSwatches.append(sw.name(QColor::HexRgb));
        if (sig.paletteSwatches.size() >= 5) break;
    }
    int bestIdx = (!orderIdx.empty() && buckets[static_cast<std::size_t>(orderIdx[0])].weight > 0.01) ? orderIdx[0] : -1;
    double bestW = (bestIdx >= 0) ? buckets[static_cast<std::size_t>(bestIdx)].weight : 0.0;

    if (bestIdx >= 0 && bestW > 0.01) {
        const auto& b = buckets[static_cast<std::size_t>(bestIdx)];
        sig.primaryAccent = QColor::fromRgbF(b.r / b.weight, b.g / b.weight, b.b / b.weight);
    }

    int secIdx = -1;
    double secW = 0.0;
    for (int i = 0; i < 12; ++i) {
        const int dist = std::min(std::abs(i - bestIdx), 12 - std::abs(i - bestIdx));
        if (bestIdx >= 0 && dist < 2) continue;
        if (buckets[static_cast<std::size_t>(i)].weight > secW) {
            secW = buckets[static_cast<std::size_t>(i)].weight;
            secIdx = i;
        }
    }
    if (secIdx >= 0 && secW > 0.01) {
        const auto& b2 = buckets[static_cast<std::size_t>(secIdx)];
        sig.secondaryAccent = QColor::fromRgbF(b2.r / b2.weight, b2.g / b2.weight, b2.b / b2.weight);
    } else {
        float h = 0.f, s = 0.f, v = 0.f;
        sig.primaryAccent.getHsvF(&h, &s, &v);
        sig.secondaryAccent = QColor::fromHsvF(std::fmod(std::max(0.f, h) + 0.14f, 1.0f), qBound(0.35f, s, 0.85f), qBound(0.45f, v, 0.90f));
    }

    if (sig.avgLuminance < 0.28 && sig.warmth < 0.05 && sig.edgeEnergy > 0.34) {
        sig.suggestedPattern = QStringLiteral("circuit");
        sig.suggestedRadius = 8;
    } else if (sig.avgLuminance < 0.30) {
        sig.suggestedPattern = QStringLiteral("stardust");
        sig.suggestedRadius = 16;
    } else if (sig.warmth > 0.22) {
        sig.suggestedPattern = (sig.edgeEnergy > 0.42) ? QStringLiteral("stripes") : QStringLiteral("paper");
        sig.suggestedRadius = 22;
    } else {
        sig.suggestedPattern = (sig.edgeEnergy > 0.45) ? QStringLiteral("dots") : QStringLiteral("paper");
        sig.suggestedRadius = 18;
    }
    return sig;
}

DesignPackSpec MxPaletteSynthesizer::synthesizePack(const StudioSynthesisRecipe& r) {
    DesignPackSpec spec;
    spec.order = 85;
    spec.id = r.id.isEmpty() ? QStringLiteral("studio-draft") : r.id;
    spec.name = r.name.isEmpty() ? QStringLiteral("Eigenes Zauber-Design") : r.name;
    spec.icon = r.icon.isEmpty() ? QStringLiteral("✨") : r.icon;
    spec.fontSans = QStringLiteral("Inter");
    spec.fontMono = QStringLiteral("JetBrains Mono");

    const int rad = qBound(0, r.roundness, 28);
    spec.radiusCard = rad;
    spec.radiusBtn = (rad >= 22) ? 999 : std::max(4, rad - 2);
    spec.radiusInput = std::max(4, rad - 3);
    spec.radiusModal = std::min(30, rad + 4);
    spec.menuRadius = std::max(6, rad);
    spec.tooltipRadius = std::max(6, rad / 2 + 4);
    spec.borderWidth = 1;
    spec.hasCardGradient = (r.surfaceFeel > 0.28);
    spec.glassBlurRadius = (r.surfaceFeel > 0.55) ? static_cast<int>((r.surfaceFeel - 0.50) * 32.0) : 0;
    spec.bottomLedgeHeight = (r.surfaceFeel > 0.78 && rad >= 12) ? 2 : 0;
    spec.defaultPatternId = r.patternId;
    spec.defaultPatternOpacity = qBound(0.0, r.patternStrength, 0.35);
    spec.cardGrainOpacity = (r.surfaceFeel < 0.35) ? 0.06 : 0.0;

    float h1 = 0.f, s1 = 0.f, v1 = 0.f;
    r.primary.getHsvF(&h1, &s1, &v1);
    const float hueShift = static_cast<float>(r.warmth * -0.035);
    const float baseH = std::fmod(std::max(0.f, h1) + hueShift + 1.0f, 1.0f);

    const QColor lightAcc = QColor::fromHsvF(baseH, qBound(0.52f, s1, 0.88f), qBound(0.42f, v1, 0.76f));
    const QColor darkAcc  = QColor::fromHsvF(baseH, qBound(0.48f, s1, 0.86f), qBound(0.68f, v1, 0.95f));
    const QColor lightAcc2 = mix(r.secondary.isValid() ? r.secondary : lightAcc, QColor(30, 41, 59), 0.15);
    const QColor darkAcc2  = mix(r.secondary.isValid() ? r.secondary : darkAcc, QColor(248, 250, 252), 0.18);

    const QColor warmPaper(252, 248, 239);
    const QColor coolStudio(244, 247, 252);
    const QColor neutralLight = mix(coolStudio, warmPaper, (r.warmth + 1.0) * 0.5);

    // ─── HELL-PALETTE ───
    auto& L = spec.light;
    L.bg = mix(neutralLight, lightAcc, 0.045);
    L.surface = mix(QColor(255, 255, 255), L.bg, 0.38);
    L.surfaceElevated = QColor(255, 255, 255);
    L.cardBg = mix(QColor(255, 255, 255), L.bg, r.surfaceFeel > 0.5 ? 0.22 : 0.12);
    L.cardBgBottom = mix(L.cardBg, L.bg, 0.35);
    L.cardBorder = withAlphaVal(mix(QColor(15, 23, 42), lightAcc, 0.28), 0.16);
    L.text = mix(QColor(15, 23, 38), lightAcc, 0.08);
    L.textMuted = mix(L.text, L.cardBg, 0.42);
    L.accent = lightAcc;
    L.accent2 = lightAcc2;
    L.btnPrimaryBg = lightAcc;
    L.btnPrimaryBgBottom = mix(lightAcc, lightAcc2, 0.32);
    L.btnPrimaryFg = ensureContrast(QColor(255, 255, 255), lightAcc, 4.6, relativeLuminance(lightAcc) < 0.44);
    L.btnPrimaryBorder = mix(lightAcc, L.btnPrimaryFg, 0.20);
    L.btnSoftBg = mix(L.surface, lightAcc, 0.08);
    L.btnSoftFg = L.text;
    L.btnSoftBorder = L.cardBorder;
    L.dangerBg = QColor(254, 226, 226); L.dangerFg = QColor(185, 28, 28); L.dangerBorder = QColor(239, 68, 68);
    L.successBg = QColor(220, 252, 231); L.successFg = QColor(21, 128, 61);
    L.warningBg = QColor(254, 243, 199); L.warningFg = QColor(146, 64, 14);
    L.inputBg = QColor(255, 255, 255); L.inputFg = L.text; L.inputBorder = withAlphaVal(L.text, 0.18);
    L.selectionBg = withAlphaVal(lightAcc, 0.22); L.selectionFg = L.text;
    L.tooltipBg = QColor(24, 32, 48); L.tooltipFg = QColor(248, 250, 252); L.tooltipBorder = withAlphaVal(lightAcc, 0.40);
    L.menuBg = QColor(255, 255, 255, 252); L.menuBorder = L.cardBorder;
    L.divider = withAlphaVal(L.text, 0.12);
    L.overlayBackdrop = QColor(15, 23, 42, 88);
    L.starColor = QColor(217, 119, 6);
    L.codeBg = mix(L.bg, QColor(226, 232, 240), 0.35); L.codeFg = L.text;
    L.codeHeaderBg = mix(L.codeBg, lightAcc, 0.08); L.codeBorder = L.cardBorder;
    L.topHighlightColor = QColor(255, 255, 255, 210);
    L.bottomLedgeColor = withAlphaVal(mix(L.text, lightAcc, 0.35), 0.16);
    L.activeItemBg = mix(L.surfaceElevated, lightAcc, 0.15);
    L.activeItemFg = L.text; L.activeItemBorder = lightAcc;
    L.treeLineColor = withAlphaVal(lightAcc, 0.28);
    L.badgeBg = mix(L.surface, lightAcc, 0.14); L.badgeFg = L.text;
    L.warmHighlightBg = L.warningBg; L.warmHighlightFg = L.warningFg; L.warmHighlightBorder = L.starColor;
    sanitizePalette(L, false);

    // ─── DUNKEL-PALETTE ───
    const QColor warmEspresso(23, 18, 15);
    const QColor coolObsidian(10, 15, 26);
    const QColor neutralDark = mix(coolObsidian, warmEspresso, (r.warmth + 1.0) * 0.5);

    auto& D = spec.dark;
    D.bg = mix(neutralDark, darkAcc, 0.06);
    D.surface = mix(D.bg, QColor(255, 255, 255), 0.055);
    D.surfaceElevated = mix(D.bg, QColor(255, 255, 255), 0.105);
    D.cardBg = mix(D.surface, darkAcc, r.surfaceFeel > 0.5 ? 0.08 : 0.03);
    D.cardBgBottom = mix(D.cardBg, D.bg, 0.45);
    D.cardBorder = withAlphaVal(mix(QColor(255, 255, 255), darkAcc, 0.35), 0.16);
    D.text = mix(QColor(243, 246, 252), darkAcc, 0.06);
    D.textMuted = mix(D.text, D.cardBg, 0.38);
    D.accent = darkAcc;
    D.accent2 = darkAcc2;
    D.btnPrimaryBg = darkAcc;
    D.btnPrimaryBgBottom = mix(darkAcc, darkAcc2, 0.35);
    D.btnPrimaryFg = ensureContrast(QColor(8, 16, 20), darkAcc, 4.6, relativeLuminance(darkAcc) < 0.44);
    D.btnPrimaryBorder = mix(darkAcc, D.btnPrimaryFg, 0.22);
    D.btnSoftBg = mix(D.surfaceElevated, darkAcc, 0.10);
    D.btnSoftFg = D.text;
    D.btnSoftBorder = D.cardBorder;
    D.dangerBg = QColor(69, 18, 24); D.dangerFg = QColor(252, 165, 165); D.dangerBorder = QColor(239, 68, 68);
    D.successBg = QColor(12, 56, 36); D.successFg = QColor(110, 231, 183);
    D.warningBg = QColor(68, 42, 12); D.warningFg = QColor(252, 211, 77);
    D.inputBg = mix(D.bg, D.surface, 0.65); D.inputFg = D.text; D.inputBorder = D.cardBorder;
    D.selectionBg = withAlphaVal(darkAcc, 0.28); D.selectionFg = D.text;
    D.tooltipBg = D.surfaceElevated; D.tooltipFg = D.text; D.tooltipBorder = withAlphaVal(darkAcc, 0.45);
    D.menuBg = withAlphaVal(D.surfaceElevated, 0.98); D.menuBorder = D.cardBorder;
    D.divider = withAlphaVal(D.text, 0.12);
    D.overlayBackdrop = QColor(3, 6, 14, 178);
    D.starColor = QColor(251, 191, 36);
    D.codeBg = mix(D.bg, QColor(0, 0, 0), 0.32); D.codeFg = D.text;
    D.codeHeaderBg = D.surface; D.codeBorder = D.cardBorder;
    D.topHighlightColor = QColor(255, 255, 255, 26);
    D.bottomLedgeColor = QColor(0, 0, 0, 120);
    D.activeItemBg = mix(D.surfaceElevated, darkAcc, 0.24);
    D.activeItemFg = D.text; D.activeItemBorder = darkAcc;
    D.treeLineColor = withAlphaVal(darkAcc, 0.34);
    D.badgeBg = mix(D.surfaceElevated, darkAcc, 0.18); D.badgeFg = D.text;
    D.warmHighlightBg = D.warningBg; D.warmHighlightFg = D.warningFg; D.warmHighlightBorder = D.starColor;
    sanitizePalette(D, true);

    DesignWallpaperPreset wpAura;
    wpAura.id = QStringLiteral("aura");
    wpAura.name = QStringLiteral("Harmonie");
    wpAura.lightStops = { L.bg.name(), mix(L.surface, lightAcc, 0.10).name(), mix(L.bg, lightAcc2, 0.12).name() };
    wpAura.darkStops  = { D.bg.name(), mix(D.surface, darkAcc, 0.16).name(), mix(D.bg, darkAcc2, 0.18).name() };

    DesignWallpaperPreset wpCalm;
    wpCalm.id = QStringLiteral("calm");
    wpCalm.name = QStringLiteral("Ruhige Tiefe");
    wpCalm.lightStops = { L.surface.name(), L.bg.name(), mix(L.bg, L.text, 0.05).name() };
    wpCalm.darkStops  = { mix(D.bg, QColor(0, 0, 0), 0.35).name(), D.bg.name(), D.surface.name() };

    DesignWallpaperPreset wpGlow;
    wpGlow.id = QStringLiteral("glow");
    wpGlow.name = QStringLiteral("Leuchten");
    wpGlow.lightStops = { mix(L.bg, lightAcc, 0.16).name(), L.surfaceElevated.name(), mix(L.bg, lightAcc2, 0.18).name() };
    wpGlow.darkStops  = { mix(D.bg, darkAcc, 0.26).name(), D.bg.name(), mix(D.bg, darkAcc2, 0.24).name() };

    spec.wallpapers = { wpAura, wpCalm, wpGlow };
    return spec;
}

} // namespace mx
