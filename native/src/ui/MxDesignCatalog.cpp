#include "ui/MxIconRegistry.hpp"
#include "ui/MxDesignTokens.hpp"
#include "ui/MxPaletteSynthesizer.hpp"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>
#include <cmath>

namespace mx {

namespace {

QColor readColor(const QJsonObject& o, const QString& key, const QColor& fallback = Qt::transparent) {
    const QString s = o.value(key).toString().trimmed();
    if (s.isEmpty()) return fallback;
    const QColor c(s);
    return c.isValid() ? c : fallback;
}

QString colorToJsonHex(const QColor& c) {
    if (!c.isValid()) return QStringLiteral("#00000000");
    return (c.alpha() < 255) ? c.name(QColor::HexArgb) : c.name(QColor::HexRgb);
}

double clampUnit(double v) {
    if (!std::isfinite(v)) return 0.0;
    return std::clamp(v, 0.0, 1.0);
}

QColor compositeOver(const QColor& top, const QColor& bottom) {
    if (!top.isValid()) return bottom;
    if (!bottom.isValid()) return top;
    const double a = clampUnit(top.alphaF());
    if (a >= 0.999) return top;
    const double r = clampUnit(top.redF() * a + bottom.redF() * (1.0 - a));
    const double g = clampUnit(top.greenF() * a + bottom.greenF() * (1.0 - a));
    const double b = clampUnit(top.blueF() * a + bottom.blueF() * (1.0 - a));
    return QColor::fromRgbF(r, g, b, 1.0);
}

double relLum(const QColor& c) {
    if (!c.isValid()) return 0.0;
    // IEC 61966-2-1 exakter Schwellenwert 0.04045 + NaN/Clamping-Schutz
    auto lin = [](double v) {
        const double cv = clampUnit(v);
        return (cv <= 0.04045) ? (cv / 12.92) : std::pow((cv + 0.055) / 1.055, 2.4);
    };
    const double lum = 0.2126 * lin(c.redF()) + 0.7152 * lin(c.greenF()) + 0.0722 * lin(c.blueF());
    return clampUnit(lum);
}

double contrastRatio(const QColor& fgOrA, const QColor& bgOrB) {
    const QColor effB = bgOrB.isValid() ? QColor(bgOrB.red(), bgOrB.green(), bgOrB.blue(), 255) : QColor(0, 0, 0);
    const QColor effA = (fgOrA.isValid() && fgOrA.alphaF() < 0.999) ? compositeOver(fgOrA, effB) : fgOrA;
    const double l1 = relLum(effA);
    const double l2 = relLum(effB);
    const double denom = std::max(0.05, std::min(l1, l2) + 0.05);
    const double ratio = (std::max(l1, l2) + 0.05) / denom;
    return std::isfinite(ratio) ? ratio : 1.0;
}

QColor ensureOpaqueReadableSurface(const QColor& card, const QColor& pageBg, const QColor& fg, double minRatio) {
    if (!card.isValid()) return pageBg;
    if (card.alphaF() >= 0.995) return card;
    QColor cur = card;
    cur.setAlphaF(clampUnit(cur.alphaF()));
    const QColor opaqueCard(cur.red(), cur.green(), cur.blue(), 255);
    const bool raiseAlphaHelps = contrastRatio(fg, opaqueCard) >= contrastRatio(fg, pageBg);
    // Deterministischer Einmal-Durchlauf in max. 12 Schritten (streng geclampt in [0.04, 1.0], 0 Update-Loop)
    for (int step = 0; step < 12; ++step) {
        const QColor eff = compositeOver(cur, pageBg);
        if (contrastRatio(fg, eff) >= minRatio) return cur;
        const double nextA = raiseAlphaHelps ? std::clamp(cur.alphaF() + 0.08, 0.04, 1.0)
                                             : std::clamp(cur.alphaF() - 0.07, 0.04, 1.0);
        if (std::abs(nextA - cur.alphaF()) < 1e-4) break;
        cur.setAlphaF(nextA);
    }
    return cur;
}

QColor enforceContrast(const QColor& fg, const QColor& bg, double minRatio, bool darkBg) {
    if (!fg.isValid() || !bg.isValid()) return darkBg ? QColor(QStringLiteral("#f1f5f9")) : QColor(QStringLiteral("#0f172a"));
    if (contrastRatio(fg, bg) >= minRatio) return fg;
    const QColor opaqueFg = (fg.alphaF() < 0.999) ? compositeOver(fg, bg) : fg;
    const bool bgIsDark = (relLum(bg) < 0.45);
    const QColor pole = bgIsDark ? QColor(QStringLiteral("#ffffff")) : QColor(QStringLiteral("#090d16"));
    for (int step = 1; step <= 16; ++step) {
        const double t = step / 16.0;
        const QColor mixed = QColor::fromRgbF(
            clampUnit(opaqueFg.redF() * (1.0 - t) + pole.redF() * t),
            clampUnit(opaqueFg.greenF() * (1.0 - t) + pole.greenF() * t),
            clampUnit(opaqueFg.blueF() * (1.0 - t) + pole.blueF() * t), 1.0);
        if (contrastRatio(mixed, bg) >= minRatio) return mixed;
    }
    return pole;
}

QJsonObject mergeJsonObjects(const QJsonObject& base, const QJsonObject& over) {
    QJsonObject res = base;
    const bool overDefinesShape = over.contains(QStringLiteral("cornerStyle"))
                               || over.contains(QStringLiteral("radiusCard"))
                               || over.contains(QStringLiteral("radiusWindow"))
                               || over.contains(QStringLiteral("radiusModal"))
                               || over.contains(QStringLiteral("geometry"));
    if (overDefinesShape) {
        for (const QString& rk : {
                 QStringLiteral("radiusWindow"), QStringLiteral("radiusPanel"),
                 QStringLiteral("radiusCard"),   QStringLiteral("radiusControl"),
                 QStringLiteral("radiusBtn"),    QStringLiteral("radiusInput"),
                 QStringLiteral("radiusChip"),   QStringLiteral("radiusTable"),
                 QStringLiteral("radiusTooltip"),QStringLiteral("tooltipRadius"),
                 QStringLiteral("radiusModal"),  QStringLiteral("menuRadius"),
                 QStringLiteral("radiusBead"),   QStringLiteral("radiusTrack"),
                 QStringLiteral("radiusIndicator")}) {
            if (!over.contains(rk)) res.remove(rk);
        }
    }
    for (auto it = over.begin(); it != over.end(); ++it) {
        if ((it.key() == QLatin1String("light") || it.key() == QLatin1String("dark")) && it.value().isObject()) {
            // Eigene Paket-Paletten NICHT mit Studio-Blau aus design.default.json kontaminieren;
            // fehlende Akzent-Folgefarben synthetisiert parsePalette() sauber über MxPaletteSynthesizer!
            res.insert(it.key(), it.value().toObject());
        } else if (it.value().isObject() && res.value(it.key()).isObject()) {
            res.insert(it.key(), mergeJsonObjects(res.value(it.key()).toObject(), it.value().toObject()));
        } else if (!it.value().isUndefined() && !it.value().isNull()) {
            res.insert(it.key(), it.value());
        }
    }
    return res;
}

DesignPaletteVariant parsePalette(const QJsonObject& o, bool isDark) {
    StudioSynthesisRecipe seedRecipe;
    seedRecipe.primary = readColor(o, QStringLiteral("accent"), QColor(QStringLiteral("#3b82f6")));
    seedRecipe.secondary = readColor(o, QStringLiteral("accent2"), seedRecipe.primary);
    const DesignPackSpec synth = MxPaletteSynthesizer::synthesizePack(seedRecipe);
    DesignPaletteVariant v = isDark ? synth.dark : synth.light;

    v.bg = readColor(o, QStringLiteral("bg"), v.bg);
    v.surface = readColor(o, QStringLiteral("surface"), v.surface);
    v.surfaceElevated = readColor(o, QStringLiteral("surfaceElevated"), v.surfaceElevated);
    v.cardBg = readColor(o, QStringLiteral("cardBg"), v.cardBg);
    const QColor rawText = readColor(o, QStringLiteral("text"), v.text);
    v.cardBg = ensureOpaqueReadableSurface(v.cardBg, v.bg, rawText, 4.5);
    const QColor effCard = compositeOver(v.cardBg, v.bg);
    v.cardBgBottom = readColor(o, QStringLiteral("cardBgBottom"), v.cardBg);
    v.cardBorder = readColor(o, QStringLiteral("cardBorder"), v.cardBorder);
    v.text = enforceContrast(rawText, effCard, 4.5, relLum(effCard) < 0.45);
    v.textMuted = enforceContrast(readColor(o, QStringLiteral("textMuted"), v.textMuted), effCard, 3.1, relLum(effCard) < 0.45);
    v.accent = readColor(o, QStringLiteral("accent"), v.accent);
    v.accent2 = readColor(o, QStringLiteral("accent2"), v.accent);

    v.btnPrimaryBg = readColor(o, QStringLiteral("btnPrimaryBg"), v.accent);
    v.btnPrimaryBgBottom = readColor(o, QStringLiteral("btnPrimaryBgBottom"), v.btnPrimaryBg);
    const QColor effBtnPrimary = compositeOver(v.btnPrimaryBg, effCard);
    v.btnPrimaryFg = enforceContrast(readColor(o, QStringLiteral("btnPrimaryFg"), v.btnPrimaryFg), effBtnPrimary, 4.0, relLum(effBtnPrimary) < 0.42);
    v.btnPrimaryBorder = readColor(o, QStringLiteral("btnPrimaryBorder"), v.accent);

    v.btnSoftBg = readColor(o, QStringLiteral("btnSoftBg"), v.surface);
    const QColor effBtnSoft = compositeOver(v.btnSoftBg, effCard);
    v.btnSoftFg = enforceContrast(readColor(o, QStringLiteral("btnSoftFg"), v.text), effBtnSoft, 4.0, relLum(effBtnSoft) < 0.45);
    v.btnSoftBorder = readColor(o, QStringLiteral("btnSoftBorder"), v.cardBorder);

    v.dangerBg = readColor(o, QStringLiteral("dangerBg"), v.dangerBg);
    v.dangerFg = readColor(o, QStringLiteral("dangerFg"), v.dangerFg);
    v.dangerBorder = readColor(o, QStringLiteral("dangerBorder"), v.dangerBorder);
    v.successBg = readColor(o, QStringLiteral("successBg"), v.successBg);
    v.successFg = readColor(o, QStringLiteral("successFg"), v.successFg);
    v.warningBg = readColor(o, QStringLiteral("warningBg"), v.warningBg);
    v.warningFg = readColor(o, QStringLiteral("warningFg"), v.warningFg);

    v.inputBg = readColor(o, QStringLiteral("inputBg"), v.inputBg);
    const QColor effInput = compositeOver(v.inputBg, effCard);
    v.inputFg = enforceContrast(readColor(o, QStringLiteral("inputFg"), v.text), effInput, 4.3, relLum(effInput) < 0.45);
    v.inputBorder = readColor(o, QStringLiteral("inputBorder"), v.cardBorder);
    v.selectionBg = readColor(o, QStringLiteral("selectionBg"), v.selectionBg);
    v.selectionFg = readColor(o, QStringLiteral("selectionFg"), v.text);

    v.tooltipBg = readColor(o, QStringLiteral("tooltipBg"), v.tooltipBg);
    const QColor effTooltip = compositeOver(v.tooltipBg, effCard);
    v.tooltipFg = enforceContrast(readColor(o, QStringLiteral("tooltipFg"), v.text), effTooltip, 4.3, relLum(effTooltip) < 0.45);
    v.tooltipBorder = readColor(o, QStringLiteral("tooltipBorder"), v.cardBorder);

    v.menuBg = readColor(o, QStringLiteral("menuBg"), v.menuBg);
    v.menuBg = ensureOpaqueReadableSurface(v.menuBg, v.bg, v.text, 4.2);
    v.menuBorder = readColor(o, QStringLiteral("menuBorder"), v.cardBorder);
    v.divider = readColor(o, QStringLiteral("divider"), v.divider);
    v.overlayBackdrop = readColor(o, QStringLiteral("overlayBackdrop"), v.overlayBackdrop);
    v.starColor = readColor(o, QStringLiteral("starColor"), v.starColor);

    v.codeBg = readColor(o, QStringLiteral("codeBg"), v.codeBg);
    const QColor effCode = compositeOver(v.codeBg, effCard);
    v.codeFg = enforceContrast(readColor(o, QStringLiteral("codeFg"), v.codeFg), effCode, 4.2, relLum(effCode) < 0.42);
    v.codeHeaderBg = readColor(o, QStringLiteral("codeHeaderBg"), v.codeHeaderBg);
    v.codeBorder = readColor(o, QStringLiteral("codeBorder"), v.codeBorder);

    v.bevelTopLeft = readColor(o, QStringLiteral("bevelTopLeft"), v.bevelTopLeft);
    v.bevelBottomRight = readColor(o, QStringLiteral("bevelBottomRight"), v.bevelBottomRight);
    v.inputBevelTopLeft = readColor(o, QStringLiteral("inputBevelTopLeft"), v.inputBevelTopLeft);
    v.inputBevelBottomRight = readColor(o, QStringLiteral("inputBevelBottomRight"), v.inputBevelBottomRight);
    v.bottomLedgeColor = readColor(o, QStringLiteral("bottomLedgeColor"), v.bottomLedgeColor);
    v.topHighlightColor = readColor(o, QStringLiteral("topHighlightColor"), v.topHighlightColor);

    v.activeItemBg = readColor(o, QStringLiteral("activeItemBg"), v.activeItemBg);
    const QColor effActiveItem = compositeOver(v.activeItemBg, effCard);
    v.activeItemFg = enforceContrast(readColor(o, QStringLiteral("activeItemFg"), v.text), effActiveItem, 4.2, relLum(effActiveItem) < 0.45);
    v.activeItemBorder = readColor(o, QStringLiteral("activeItemBorder"), v.accent);
    v.treeLineColor = readColor(o, QStringLiteral("treeLineColor"), v.treeLineColor);
    v.badgeBg = readColor(o, QStringLiteral("badgeBg"), v.badgeBg);
    v.badgeFg = readColor(o, QStringLiteral("badgeFg"), v.badgeFg);
    v.warmHighlightBg = readColor(o, QStringLiteral("warmHighlightBg"), v.warmHighlightBg);
    v.warmHighlightFg = readColor(o, QStringLiteral("warmHighlightFg"), v.warmHighlightFg);
    v.warmHighlightBorder = readColor(o, QStringLiteral("warmHighlightBorder"), v.warmHighlightBorder);
    return v;
}

QJsonObject paletteToJson(const DesignPaletteVariant& v) {
    QJsonObject o;
    o.insert(QStringLiteral("bg"), colorToJsonHex(v.bg));
    o.insert(QStringLiteral("surface"), colorToJsonHex(v.surface));
    o.insert(QStringLiteral("surfaceElevated"), colorToJsonHex(v.surfaceElevated));
    o.insert(QStringLiteral("cardBg"), colorToJsonHex(v.cardBg));
    o.insert(QStringLiteral("cardBgBottom"), colorToJsonHex(v.cardBgBottom));
    o.insert(QStringLiteral("cardBorder"), colorToJsonHex(v.cardBorder));
    o.insert(QStringLiteral("text"), colorToJsonHex(v.text));
    o.insert(QStringLiteral("textMuted"), colorToJsonHex(v.textMuted));
    o.insert(QStringLiteral("accent"), colorToJsonHex(v.accent));
    o.insert(QStringLiteral("accent2"), colorToJsonHex(v.accent2));
    o.insert(QStringLiteral("btnPrimaryBg"), colorToJsonHex(v.btnPrimaryBg));
    o.insert(QStringLiteral("btnPrimaryBgBottom"), colorToJsonHex(v.btnPrimaryBgBottom));
    o.insert(QStringLiteral("btnPrimaryFg"), colorToJsonHex(v.btnPrimaryFg));
    o.insert(QStringLiteral("btnPrimaryBorder"), colorToJsonHex(v.btnPrimaryBorder));
    o.insert(QStringLiteral("btnSoftBg"), colorToJsonHex(v.btnSoftBg));
    o.insert(QStringLiteral("btnSoftFg"), colorToJsonHex(v.btnSoftFg));
    o.insert(QStringLiteral("btnSoftBorder"), colorToJsonHex(v.btnSoftBorder));
    o.insert(QStringLiteral("inputBg"), colorToJsonHex(v.inputBg));
    o.insert(QStringLiteral("inputFg"), colorToJsonHex(v.inputFg));
    o.insert(QStringLiteral("inputBorder"), colorToJsonHex(v.inputBorder));
    o.insert(QStringLiteral("selectionBg"), colorToJsonHex(v.selectionBg));
    o.insert(QStringLiteral("selectionFg"), colorToJsonHex(v.selectionFg));
    o.insert(QStringLiteral("menuBg"), colorToJsonHex(v.menuBg));
    o.insert(QStringLiteral("menuBorder"), colorToJsonHex(v.menuBorder));
    o.insert(QStringLiteral("codeBg"), colorToJsonHex(v.codeBg));
    o.insert(QStringLiteral("codeFg"), colorToJsonHex(v.codeFg));
    o.insert(QStringLiteral("codeHeaderBg"), colorToJsonHex(v.codeHeaderBg));
    o.insert(QStringLiteral("codeBorder"), colorToJsonHex(v.codeBorder));
    o.insert(QStringLiteral("bevelTopLeft"), colorToJsonHex(v.bevelTopLeft));
    o.insert(QStringLiteral("bevelBottomRight"), colorToJsonHex(v.bevelBottomRight));
    o.insert(QStringLiteral("bottomLedgeColor"), colorToJsonHex(v.bottomLedgeColor));
    o.insert(QStringLiteral("topHighlightColor"), colorToJsonHex(v.topHighlightColor));
    o.insert(QStringLiteral("activeItemBg"), colorToJsonHex(v.activeItemBg));
    o.insert(QStringLiteral("activeItemFg"), colorToJsonHex(v.activeItemFg));
    o.insert(QStringLiteral("activeItemBorder"), colorToJsonHex(v.activeItemBorder));
    return o;
}

} // namespace

DesignPackSpec MxDesignCatalog::parsePackFromJsonObject(const QJsonObject& o, const QString& fallbackId) {
    DesignPackSpec p;
    p.order = o.value(QStringLiteral("order")).toInt(99);
    p.id = o.value(QStringLiteral("id")).toString(fallbackId).trimmed();
    p.name = o.value(QStringLiteral("name")).toString(p.id);
    p.subtitle = o.value(QStringLiteral("subtitle")).toString();
    p.icon = o.value(QStringLiteral("icon")).toString(QStringLiteral("🎨"));
    QString rawCat = o.value(QStringLiteral("category")).toString().trimmed().toLower();
    if (rawCat != QLatin1String("classic") && rawCat != QLatin1String("youth") && rawCat != QLatin1String("custom")) {
        rawCat = (p.order > 12 && p.order < 90) ? QStringLiteral("youth") : QStringLiteral("classic");
    }
    p.category = rawCat;
    p.defaultMood = o.value(QStringLiteral("defaultMood")).toString(QStringLiteral("auto")).trimmed().toLower();
    p.surfaceStyle = o.value(QStringLiteral("surfaceStyle")).toString(QStringLiteral("flat")).trimmed().toLower();
    const QString rawIconSet = !o.value(QStringLiteral("iconSet")).toString().trimmed().isEmpty()
        ? o.value(QStringLiteral("iconSet")).toString().trimmed()
        : o.value(QStringLiteral("iconSetId")).toString().trimmed();
    p.iconSetId = MxIconRegistry::normalizeSetId(rawIconSet, p.id);
    const QString rawSoundPack = o.value(QStringLiteral("soundPack")).toString().trimmed();
    const QString rawSoundProf = o.value(QStringLiteral("soundProfile")).toString().trimmed();
    p.soundProfile = !rawSoundPack.isEmpty() ? rawSoundPack : (!rawSoundProf.isEmpty() ? rawSoundProf : QStringLiteral("soft-wood"));

    const QJsonObject geom = o.value(QStringLiteral("geometry")).toObject();
    auto gi = [&](const QString& key, int defVal) {
        if (geom.contains(key)) return geom.value(key).toInt(defVal);
        return o.value(key).toInt(defVal);
    };
    auto gb = [&](const QString& key, bool defVal) {
        if (geom.contains(key)) return geom.value(key).toBool(defVal);
        return o.value(key).toBool(defVal);
    };
    auto gd = [&](const QString& key, double defVal) {
        if (geom.contains(key)) return geom.value(key).toDouble(defVal);
        return o.value(key).toDouble(defVal);
    };

    const QJsonObject typo = o.value(QStringLiteral("typography")).toObject();
    auto pickStr = [](const QJsonValue& a, const QJsonValue& b, const QString& def) {
        const QString sa = a.toString().trimmed(); if (!sa.isEmpty()) return sa;
        const QString sb = b.toString().trimmed(); return sb.isEmpty() ? def : sb;
    };
    p.fontSans = pickStr(typo.value(QStringLiteral("sans")), o.value(QStringLiteral("fontSans")), QStringLiteral("Inter"));
    p.fontReading = pickStr(o.value(QStringLiteral("fontReading")), QJsonValue(), p.fontSans);
    p.fontMono = pickStr(typo.value(QStringLiteral("mono")), o.value(QStringLiteral("fontMono")), QStringLiteral("JetBrains Mono"));
    p.fontHeading = pickStr(typo.value(QStringLiteral("heading")), o.value(QStringLiteral("fontHeading")), p.fontSans);
    const double rawLs = typo.contains(QStringLiteral("letterSpacing")) ? typo.value(QStringLiteral("letterSpacing")).toDouble(0.0) : o.value(QStringLiteral("letterSpacing")).toDouble(0.0);
    const double rawLh = typo.contains(QStringLiteral("lineHeight")) ? typo.value(QStringLiteral("lineHeight")).toDouble(1.35) : o.value(QStringLiteral("lineHeight")).toDouble(1.35);
    p.letterSpacing = std::isfinite(rawLs) ? std::clamp(rawLs, -1.5, 4.0) : 0.0;
    p.lineHeight = std::isfinite(rawLh) ? std::clamp(rawLh, 1.0, 2.0) : 1.35;
    p.fontSizeTitle = gi(QStringLiteral("fontSizeTitle"), 16);
    p.fontSizeBody = gi(QStringLiteral("fontSizeBody"), 13);
    p.fontSizeCaption = gi(QStringLiteral("fontSizeCaption"), 11);
    p.fontSizeMicro = gi(QStringLiteral("fontSizeMicro"), 10);

    auto hasKey = [&](const QString& key) { return geom.contains(key) || o.contains(key); };
    QString cStyle = (geom.contains(QStringLiteral("cornerStyle"))
                      ? geom.value(QStringLiteral("cornerStyle")).toString()
                      : o.value(QStringLiteral("cornerStyle")).toString()).trimmed().toLower();
    const double rawScale = gd(QStringLiteral("radiusScale"), 1.0);
    p.radiusScale = std::isfinite(rawScale) ? std::clamp(rawScale, 0.0, 2.0) : 1.0;

    const int fallbackCard = (cStyle == QLatin1String("sharp")) ? 0
                           : (cStyle == QLatin1String("matrix")) ? 2
                           : (cStyle == QLatin1String("pill")) ? 18 : 14;
    p.radiusCard = qBound(0, gi(QStringLiteral("radiusCard"), fallbackCard), 40);

    if (cStyle.isEmpty()) {
        if (p.radiusCard == 0) cStyle = QStringLiteral("sharp");
        else if (p.id == QLatin1String("matrix") || p.radiusCard <= 3) cStyle = QStringLiteral("matrix");
        else if (gi(QStringLiteral("radiusBtn"), 12) >= 100 || gi(QStringLiteral("radiusControl"), 12) >= 100) cStyle = QStringLiteral("pill");
        else cStyle = QStringLiteral("soft");
    }
    if (cStyle != QLatin1String("sharp") && cStyle != QLatin1String("matrix")
        && cStyle != QLatin1String("pill")) {
        cStyle = QStringLiteral("soft");
    }
    p.cornerStyle = cStyle;

    const bool isSharp = (cStyle == QLatin1String("sharp"));
    const bool isMatrix = (cStyle == QLatin1String("matrix"));
    const bool isPill = (cStyle == QLatin1String("pill"));

    const int defWin = isSharp ? 0 : (isMatrix ? p.radiusCard : std::min(40, p.radiusCard + 4));
    const int defPanel = isSharp ? 0 : p.radiusCard;
    const int defCtrl = isSharp ? 0 : (isMatrix ? p.radiusCard : (isPill ? 999 : std::max(0, p.radiusCard - 2)));
    const int defInp = isSharp ? 0 : (isMatrix ? p.radiusCard : std::max(0, p.radiusCard - 3));
    const int defChip = isSharp ? 0 : (isMatrix ? p.radiusCard : (isPill ? 999 : std::max(0, p.radiusCard - 4)));
    const int defTbl = isSharp ? 0 : (isMatrix ? p.radiusCard : std::max(0, p.radiusCard - 4));
    const int defMenu = isSharp ? 0 : (isMatrix ? p.radiusCard : std::min(36, p.radiusCard + 2));
    const int defTip = isSharp ? 0 : (isMatrix ? p.radiusCard : std::max(0, p.radiusCard - 4));
    const int defBead = isSharp ? 0 : (isMatrix ? p.radiusCard : 999);

    p.radiusWindow = qBound(0, hasKey(QStringLiteral("radiusWindow"))
                               ? gi(QStringLiteral("radiusWindow"), defWin)
                               : gi(QStringLiteral("radiusModal"), defWin), 44);
    p.radiusModal = p.radiusWindow;
    p.radiusPanel = qBound(0, gi(QStringLiteral("radiusPanel"), defPanel), 40);
    p.radiusControl = qBound(0, hasKey(QStringLiteral("radiusControl"))
                                ? gi(QStringLiteral("radiusControl"), defCtrl)
                                : gi(QStringLiteral("radiusBtn"), defCtrl), 999);
    p.radiusBtn = p.radiusControl;
    p.radiusInput = qBound(0, gi(QStringLiteral("radiusInput"), defInp), 36);
    p.radiusChip = qBound(0, gi(QStringLiteral("radiusChip"), defChip), 999);
    p.radiusTable = qBound(0, gi(QStringLiteral("radiusTable"), defTbl), 36);
    p.menuRadius = qBound(0, gi(QStringLiteral("menuRadius"), defMenu), 36);
    p.radiusTooltip = qBound(0, hasKey(QStringLiteral("radiusTooltip"))
                                ? gi(QStringLiteral("radiusTooltip"), defTip)
                                : gi(QStringLiteral("tooltipRadius"), defTip), 999);
    p.tooltipRadius = p.radiusTooltip;
    p.radiusBead = qBound(0, gi(QStringLiteral("radiusBead"), defBead), 999);
    p.radiusTrack = qBound(0, gi(QStringLiteral("radiusTrack"), isSharp ? 0 : (isMatrix ? 1 : 3)), 16);
    p.radiusIndicator = qBound(0, gi(QStringLiteral("radiusIndicator"), isSharp ? 0 : (isMatrix ? 1 : 999)), 999);
    p.borderWidth = qBound(0, gi(QStringLiteral("borderWidth"), 1), 5);
    p.iconStrokeWidth = qBound(0.9, gd(QStringLiteral("iconStrokeWidth"), 1.45), 2.8);

    p.hasBevel = gb(QStringLiteral("hasBevel"), p.surfaceStyle == QLatin1String("bevel"));
    p.bottomLedgeHeight = qBound(0, gi(QStringLiteral("bottomLedgeHeight"), 0), 8);
    p.glassBlurRadius = qBound(0, gi(QStringLiteral("glassBlurRadius"), 0), 32);
    p.glowStrength = qBound(0, gi(QStringLiteral("glowStrength"), p.surfaceStyle == QLatin1String("wire") ? 12 : 0), 24);
    p.hasCardGradient = gb(QStringLiteral("hasCardGradient"), p.surfaceStyle == QLatin1String("relief") || p.surfaceStyle == QLatin1String("glass"));
    p.pressOffsetY = qBound(0, gi(QStringLiteral("pressOffsetY"), p.bottomLedgeHeight > 0 ? 2 : 0), 6);

    p.defaultPatternId = o.value(QStringLiteral("defaultPatternId")).toString(QStringLiteral("none"));
    p.defaultPatternOpacity = qBound(0.0, o.value(QStringLiteral("defaultPatternOpacity")).toDouble(0.0), 0.75);
    p.cardGrainOpacity = qBound(0.0, o.value(QStringLiteral("cardGrainOpacity")).toDouble(0.0), 0.35);

    const QJsonObject icObj = o.value(QStringLiteral("icons")).toObject();
    for (auto it = icObj.begin(); it != icObj.end(); ++it) {
        p.iconOverrides.insert(it.key(), it.value().toString());
    }

    const QJsonArray wpArr = o.value(QStringLiteral("wallpapers")).toArray();
    for (const QJsonValue& wv : wpArr) {
        const QJsonObject wo = wv.toObject();
        DesignWallpaperPreset wp;
        wp.id = wo.value(QStringLiteral("id")).toString();
        wp.name = wo.value(QStringLiteral("name")).toString(wp.id);
        for (const auto& s : wo.value(QStringLiteral("lightStops")).toArray()) wp.lightStops.append(s.toString());
        for (const auto& s : wo.value(QStringLiteral("darkStops")).toArray()) wp.darkStops.append(s.toString());
        if (!wp.id.isEmpty()) p.wallpapers.push_back(std::move(wp));
    }

    p.light = parsePalette(o.value(QStringLiteral("light")).toObject(), false);
    p.dark = parsePalette(o.value(QStringLiteral("dark")).toObject(), true);
    return p;
}

QJsonObject MxDesignCatalog::packToJsonObject(const DesignPackSpec& p) {
    const QString head = p.fontHeading.isEmpty() ? p.fontSans : p.fontHeading;
    return QJsonObject{
        {QStringLiteral("order"), p.order}, {QStringLiteral("id"), p.id},
        {QStringLiteral("name"), p.name}, {QStringLiteral("subtitle"), p.subtitle},
        {QStringLiteral("icon"), p.icon}, {QStringLiteral("category"), p.category},
        {QStringLiteral("defaultMood"), p.defaultMood}, {QStringLiteral("surfaceStyle"), p.surfaceStyle},
        {QStringLiteral("iconSet"), p.iconSetId}, {QStringLiteral("soundPack"), p.soundProfile}, {QStringLiteral("soundProfile"), p.soundProfile},
        {QStringLiteral("fontSans"), p.fontSans}, {QStringLiteral("fontReading"), p.fontReading},
        {QStringLiteral("fontMono"), p.fontMono}, {QStringLiteral("fontHeading"), head},
        {QStringLiteral("letterSpacing"), p.letterSpacing}, {QStringLiteral("lineHeight"), p.lineHeight},
        {QStringLiteral("typography"), QJsonObject{
            {QStringLiteral("sans"), p.fontSans}, {QStringLiteral("mono"), p.fontMono},
            {QStringLiteral("heading"), head},
            {QStringLiteral("letterSpacing"), p.letterSpacing}, {QStringLiteral("lineHeight"), p.lineHeight}
        }},
        {QStringLiteral("cornerStyle"), p.cornerStyle}, {QStringLiteral("radiusScale"), p.radiusScale},
        {QStringLiteral("radiusWindow"), p.radiusWindow}, {QStringLiteral("radiusPanel"), p.radiusPanel},
        {QStringLiteral("radiusCard"), p.radiusCard}, {QStringLiteral("radiusControl"), p.radiusControl},
        {QStringLiteral("radiusInput"), p.radiusInput}, {QStringLiteral("radiusChip"), p.radiusChip},
        {QStringLiteral("radiusTable"), p.radiusTable}, {QStringLiteral("radiusTooltip"), p.radiusTooltip},
        {QStringLiteral("radiusTrack"), p.radiusTrack}, {QStringLiteral("radiusIndicator"), p.radiusIndicator},
        {QStringLiteral("radiusBtn"), p.radiusControl}, {QStringLiteral("radiusModal"), p.radiusWindow},
        {QStringLiteral("radiusBead"), p.radiusBead}, {QStringLiteral("menuRadius"), p.menuRadius},
        {QStringLiteral("tooltipRadius"), p.radiusTooltip}, {QStringLiteral("borderWidth"), p.borderWidth},
        {QStringLiteral("iconStrokeWidth"), p.iconStrokeWidth}, {QStringLiteral("hasBevel"), p.hasBevel},
        {QStringLiteral("bottomLedgeHeight"), p.bottomLedgeHeight}, {QStringLiteral("glassBlurRadius"), p.glassBlurRadius},
        {QStringLiteral("glowStrength"), p.glowStrength}, {QStringLiteral("hasCardGradient"), p.hasCardGradient},
        {QStringLiteral("pressOffsetY"), p.pressOffsetY}, {QStringLiteral("defaultPatternId"), p.defaultPatternId},
        {QStringLiteral("defaultPatternOpacity"), p.defaultPatternOpacity}, {QStringLiteral("cardGrainOpacity"), p.cardGrainOpacity},
        {QStringLiteral("light"), paletteToJson(p.light)}, {QStringLiteral("dark"), paletteToJson(p.dark)}
    };
}

std::vector<DesignPackSpec> MxDesignCatalog::loadPacksFromDirectories(const QStringList& dirs,
                                                                      const QStringList& defaultJsonPaths,
                                                                      DesignPackSpec* outDefaultSpec,
                                                                      QStringList* watchedFiles) {
    QJsonObject defaultJson;
    for (const QString& dp : defaultJsonPaths) {
        QFile df(dp);
        if (df.exists() && df.open(QIODevice::ReadOnly)) {
            defaultJson = QJsonDocument::fromJson(df.readAll()).object();
            if (!defaultJson.isEmpty()) {
                if (watchedFiles) watchedFiles->append(dp);
                break;
            }
        }
    }
    if (outDefaultSpec) {
        *outDefaultSpec = parsePackFromJsonObject(defaultJson, QStringLiteral("studio"));
    }

    QHash<QString, DesignPackSpec> byId;
    for (int di = dirs.size() - 1; di >= 0; --di) {
        QDir dir(dirs.at(di));
        if (!dir.exists()) continue;

        const QFileInfoList jsonFiles = dir.entryInfoList({QStringLiteral("*.json")}, QDir::Files, QDir::Name);
        for (const QFileInfo& fi : jsonFiles) {
            QFile f(fi.absoluteFilePath());
            if (!f.open(QIODevice::ReadOnly)) continue;
            const QJsonObject raw = QJsonDocument::fromJson(f.readAll()).object();
            if (raw.isEmpty()) continue;
            if (watchedFiles) watchedFiles->append(fi.absoluteFilePath());
            DesignPackSpec spec = parsePackFromJsonObject(mergeJsonObjects(defaultJson, raw), fi.baseName());
            if (!spec.id.isEmpty()) byId.insert(spec.id, std::move(spec));
        }

        const QFileInfoList subDirs = dir.entryInfoList(QDir::Dirs | QDir::NoDotAndDotDot, QDir::Name);
        for (const QFileInfo& sdi : subDirs) {
            const QString manifestPath = sdi.absoluteFilePath() + QStringLiteral("/manifest.json");
            QFile mf(manifestPath);
            if (!mf.exists() || !mf.open(QIODevice::ReadOnly)) continue;
            const QJsonObject raw = QJsonDocument::fromJson(mf.readAll()).object();
            if (raw.isEmpty()) continue;
            if (watchedFiles) watchedFiles->append(manifestPath);
            QString folderId = sdi.fileName();
            if (folderId.endsWith(QLatin1String(".mxpack"))) folderId.chop(7);
            DesignPackSpec spec = parsePackFromJsonObject(mergeJsonObjects(defaultJson, raw), folderId);
            if (!spec.id.isEmpty()) byId.insert(spec.id, std::move(spec));
        }
    }

    std::vector<DesignPackSpec> out;
    out.reserve(static_cast<std::size_t>(byId.size()));
    for (auto it = byId.cbegin(); it != byId.cend(); ++it) out.push_back(it.value());
    std::sort(out.begin(), out.end(), [](const DesignPackSpec& a, const DesignPackSpec& b) {
        if (a.order != b.order) return a.order < b.order;
        return a.name.localeAwareCompare(b.name) < 0;
    });
    return out;
}

void MxDesignCatalog::appendUserDesignsFromJson(std::vector<DesignPackSpec>& target,
                                                const QString& jsonPath,
                                                const QStringList& defaultJsonPaths) {
    QFile f(jsonPath);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) return;
    QJsonObject defaultJson;
    for (const QString& dp : defaultJsonPaths) {
        QFile df(dp);
        if (df.exists() && df.open(QIODevice::ReadOnly)) {
            defaultJson = QJsonDocument::fromJson(df.readAll()).object();
            if (!defaultJson.isEmpty()) break;
        }
    }
    const QJsonArray arr = QJsonDocument::fromJson(f.readAll()).array();
    for (const QJsonValue& val : arr) {
        const QJsonObject raw = val.toObject();
        if (raw.isEmpty()) continue;
        DesignPackSpec spec = parsePackFromJsonObject(mergeJsonObjects(defaultJson, raw));
        if (spec.id.isEmpty()) continue;
        if (!raw.contains(QStringLiteral("category")) && spec.category != QLatin1String("youth")) {
            spec.category = QStringLiteral("custom");
        }
        auto it = std::find_if(target.begin(), target.end(), [&](const DesignPackSpec& ex) { return ex.id == spec.id; });
        if (it != target.end()) *it = std::move(spec);
        else target.push_back(std::move(spec));
    }
    std::sort(target.begin(), target.end(), [](const DesignPackSpec& a, const DesignPackSpec& b) {
        if (a.order != b.order) return a.order < b.order;
        return a.name.localeAwareCompare(b.name) < 0;
    });
}

QHash<QString, QString> MxDesignCatalog::loadIconsFromFiles(const QStringList& jsonPaths) {
    QHash<QString, QString> out;
    for (int i = jsonPaths.size() - 1; i >= 0; --i) {
        QFile f(jsonPaths.at(i));
        if (!f.exists() || !f.open(QIODevice::ReadOnly)) continue;
        const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
        for (auto it = root.begin(); it != root.end(); ++it) {
            if (it.value().isObject()) {
                const QJsonObject sub = it.value().toObject();
                for (auto sit = sub.begin(); sit != sub.end(); ++sit) {
                    out.insert(it.key() + QLatin1Char('.') + sit.key(), sit.value().toString());
                }
            } else {
                out.insert(it.key(), it.value().toString());
            }
        }
    }
    return out;
}

bool MxDesignCatalog::savePackToJsonFile(const DesignPackSpec& pack, const QString& filePath) {
    QDir().mkpath(QFileInfo(filePath).absolutePath());
    QFile f(filePath);
    if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    f.write(QJsonDocument(packToJsonObject(pack)).toJson(QJsonDocument::Indented));
    return true;
}

void MxDesignCatalog::applyAccentOverride(DesignPaletteVariant& pal, const QColor& accent, bool dark) {
    if (!accent.isValid()) return;
    pal.accent = accent;
    pal.accent2 = dark ? accent.lighter(118) : accent.darker(114);
    pal.btnPrimaryBg = accent;
    pal.btnPrimaryBgBottom = dark ? accent.darker(116) : accent.darker(112);
    pal.btnPrimaryBorder = accent;
    const bool darkBtn = relLum(accent) < 0.36;
    pal.btnPrimaryFg = enforceContrast(darkBtn ? QColor(QStringLiteral("#ffffff")) : QColor(QStringLiteral("#0f172a")),
                                       accent, 4.2, darkBtn);
    QColor sel = accent;
    sel.setAlpha(dark ? 72 : 52);
    pal.selectionBg = sel;
    QColor act = accent;
    act.setAlpha(dark ? 54 : 38);
    pal.activeItemBg = act;
    pal.activeItemBorder = accent;
}

} // namespace mx
