#include "ui/MxDesignTokens.hpp"
#include "ui/MxPaletteSynthesizer.hpp"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>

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

QColor mixCol(const QColor& a, const QColor& b, qreal ratio) {
    const qreal inv = 1.0 - ratio;
    QColor out;
    out.setRedF(a.redF() * inv + b.redF() * ratio);
    out.setGreenF(a.greenF() * inv + b.greenF() * ratio);
    out.setBlueF(a.blueF() * inv + b.blueF() * ratio);
    out.setAlphaF(a.alphaF());
    return out;
}

QJsonObject mergeJsonObjects(const QJsonObject& base, const QJsonObject& over) {
    QJsonObject res = base;
    for (auto it = over.begin(); it != over.end(); ++it) {
        if (it.value().isObject() && res.value(it.key()).isObject()) {
            res.insert(it.key(), mergeJsonObjects(res.value(it.key()).toObject(), it.value().toObject()));
        } else if (!it.value().isUndefined() && !it.value().isNull()) {
            res.insert(it.key(), it.value());
        }
    }
    return res;
}

DesignPaletteVariant parsePalette(const QJsonObject& o) {
    DesignPaletteVariant v;
    v.bg = readColor(o, QStringLiteral("bg"));
    v.surface = readColor(o, QStringLiteral("surface"), v.bg);
    v.surfaceElevated = readColor(o, QStringLiteral("surfaceElevated"), v.surface);
    v.cardBg = readColor(o, QStringLiteral("cardBg"), v.surface);
    v.cardBgBottom = readColor(o, QStringLiteral("cardBgBottom"), v.cardBg);
    v.cardBorder = readColor(o, QStringLiteral("cardBorder"));
    v.text = readColor(o, QStringLiteral("text"));
    v.textMuted = readColor(o, QStringLiteral("textMuted"), v.text);
    v.accent = readColor(o, QStringLiteral("accent"));
    v.accent2 = readColor(o, QStringLiteral("accent2"), v.accent);

    v.btnPrimaryBg = readColor(o, QStringLiteral("btnPrimaryBg"), v.accent);
    v.btnPrimaryBgBottom = readColor(o, QStringLiteral("btnPrimaryBgBottom"), v.btnPrimaryBg);
    v.btnPrimaryFg = readColor(o, QStringLiteral("btnPrimaryFg"), v.text);
    v.btnPrimaryBorder = readColor(o, QStringLiteral("btnPrimaryBorder"), v.accent);

    v.btnSoftBg = readColor(o, QStringLiteral("btnSoftBg"), v.surface);
    v.btnSoftFg = readColor(o, QStringLiteral("btnSoftFg"), v.text);
    v.btnSoftBorder = readColor(o, QStringLiteral("btnSoftBorder"), v.cardBorder);

    v.dangerBg = readColor(o, QStringLiteral("dangerBg"));
    v.dangerFg = readColor(o, QStringLiteral("dangerFg"));
    v.dangerBorder = readColor(o, QStringLiteral("dangerBorder"));
    v.successBg = readColor(o, QStringLiteral("successBg"));
    v.successFg = readColor(o, QStringLiteral("successFg"));
    v.warningBg = readColor(o, QStringLiteral("warningBg"));
    v.warningFg = readColor(o, QStringLiteral("warningFg"));

    v.inputBg = readColor(o, QStringLiteral("inputBg"), v.surface);
    v.inputFg = readColor(o, QStringLiteral("inputFg"), v.text);
    v.inputBorder = readColor(o, QStringLiteral("inputBorder"), v.cardBorder);
    v.selectionBg = readColor(o, QStringLiteral("selectionBg"));
    v.selectionFg = readColor(o, QStringLiteral("selectionFg"), v.text);

    v.tooltipBg = readColor(o, QStringLiteral("tooltipBg"), v.surface);
    v.tooltipFg = readColor(o, QStringLiteral("tooltipFg"), v.text);
    v.tooltipBorder = readColor(o, QStringLiteral("tooltipBorder"), v.cardBorder);

    v.menuBg = readColor(o, QStringLiteral("menuBg"), v.surface);
    v.menuBorder = readColor(o, QStringLiteral("menuBorder"), v.cardBorder);
    v.divider = readColor(o, QStringLiteral("divider"), v.cardBorder);
    v.overlayBackdrop = readColor(o, QStringLiteral("overlayBackdrop"));
    v.starColor = readColor(o, QStringLiteral("starColor"), v.accent2);

    v.codeBg = readColor(o, QStringLiteral("codeBg"), v.bg);
    v.codeFg = readColor(o, QStringLiteral("codeFg"), v.text);
    v.codeHeaderBg = readColor(o, QStringLiteral("codeHeaderBg"), v.surface);
    v.codeBorder = readColor(o, QStringLiteral("codeBorder"), v.cardBorder);

    v.bevelTopLeft = readColor(o, QStringLiteral("bevelTopLeft"));
    v.bevelBottomRight = readColor(o, QStringLiteral("bevelBottomRight"));
    v.inputBevelTopLeft = readColor(o, QStringLiteral("inputBevelTopLeft"));
    v.inputBevelBottomRight = readColor(o, QStringLiteral("inputBevelBottomRight"));
    v.bottomLedgeColor = readColor(o, QStringLiteral("bottomLedgeColor"));
    v.topHighlightColor = readColor(o, QStringLiteral("topHighlightColor"));

    const QColor defActiveBg = v.selectionBg.isValid() ? v.selectionBg : mixCol(v.surfaceElevated, v.accent, 0.24);
    v.activeItemBg = readColor(o, QStringLiteral("activeItemBg"), defActiveBg);
    v.activeItemFg = readColor(o, QStringLiteral("activeItemFg"), v.text);
    v.activeItemBorder = readColor(o, QStringLiteral("activeItemBorder"), v.accent);
    v.treeLineColor = readColor(o, QStringLiteral("treeLineColor"), v.divider.isValid() ? v.divider : v.cardBorder);
    v.badgeBg = readColor(o, QStringLiteral("badgeBg"), v.btnSoftBg);
    v.badgeFg = readColor(o, QStringLiteral("badgeFg"), v.textMuted);
    v.warmHighlightBg = readColor(o, QStringLiteral("warmHighlightBg"), v.warningBg);
    v.warmHighlightFg = readColor(o, QStringLiteral("warmHighlightFg"), v.warningFg);
    v.warmHighlightBorder = readColor(o, QStringLiteral("warmHighlightBorder"), v.starColor);
    return v;
}

QJsonObject serializePalette(const DesignPaletteVariant& v) {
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
    o.insert(QStringLiteral("dangerBg"), colorToJsonHex(v.dangerBg));
    o.insert(QStringLiteral("dangerFg"), colorToJsonHex(v.dangerFg));
    o.insert(QStringLiteral("dangerBorder"), colorToJsonHex(v.dangerBorder));
    o.insert(QStringLiteral("successBg"), colorToJsonHex(v.successBg));
    o.insert(QStringLiteral("successFg"), colorToJsonHex(v.successFg));
    o.insert(QStringLiteral("warningBg"), colorToJsonHex(v.warningBg));
    o.insert(QStringLiteral("warningFg"), colorToJsonHex(v.warningFg));
    o.insert(QStringLiteral("inputBg"), colorToJsonHex(v.inputBg));
    o.insert(QStringLiteral("inputFg"), colorToJsonHex(v.inputFg));
    o.insert(QStringLiteral("inputBorder"), colorToJsonHex(v.inputBorder));
    o.insert(QStringLiteral("selectionBg"), colorToJsonHex(v.selectionBg));
    o.insert(QStringLiteral("selectionFg"), colorToJsonHex(v.selectionFg));
    o.insert(QStringLiteral("tooltipBg"), colorToJsonHex(v.tooltipBg));
    o.insert(QStringLiteral("tooltipFg"), colorToJsonHex(v.tooltipFg));
    o.insert(QStringLiteral("tooltipBorder"), colorToJsonHex(v.tooltipBorder));
    o.insert(QStringLiteral("menuBg"), colorToJsonHex(v.menuBg));
    o.insert(QStringLiteral("menuBorder"), colorToJsonHex(v.menuBorder));
    o.insert(QStringLiteral("divider"), colorToJsonHex(v.divider));
    o.insert(QStringLiteral("overlayBackdrop"), colorToJsonHex(v.overlayBackdrop));
    o.insert(QStringLiteral("starColor"), colorToJsonHex(v.starColor));
    o.insert(QStringLiteral("codeBg"), colorToJsonHex(v.codeBg));
    o.insert(QStringLiteral("codeFg"), colorToJsonHex(v.codeFg));
    o.insert(QStringLiteral("codeHeaderBg"), colorToJsonHex(v.codeHeaderBg));
    o.insert(QStringLiteral("codeBorder"), colorToJsonHex(v.codeBorder));
    o.insert(QStringLiteral("bevelTopLeft"), colorToJsonHex(v.bevelTopLeft));
    o.insert(QStringLiteral("bevelBottomRight"), colorToJsonHex(v.bevelBottomRight));
    o.insert(QStringLiteral("inputBevelTopLeft"), colorToJsonHex(v.inputBevelTopLeft));
    o.insert(QStringLiteral("inputBevelBottomRight"), colorToJsonHex(v.inputBevelBottomRight));
    o.insert(QStringLiteral("bottomLedgeColor"), colorToJsonHex(v.bottomLedgeColor));
    o.insert(QStringLiteral("topHighlightColor"), colorToJsonHex(v.topHighlightColor));
    o.insert(QStringLiteral("activeItemBg"), colorToJsonHex(v.activeItemBg));
    o.insert(QStringLiteral("activeItemFg"), colorToJsonHex(v.activeItemFg));
    o.insert(QStringLiteral("activeItemBorder"), colorToJsonHex(v.activeItemBorder));
    o.insert(QStringLiteral("treeLineColor"), colorToJsonHex(v.treeLineColor));
    o.insert(QStringLiteral("badgeBg"), colorToJsonHex(v.badgeBg));
    o.insert(QStringLiteral("badgeFg"), colorToJsonHex(v.badgeFg));
    o.insert(QStringLiteral("warmHighlightBg"), colorToJsonHex(v.warmHighlightBg));
    o.insert(QStringLiteral("warmHighlightFg"), colorToJsonHex(v.warmHighlightFg));
    o.insert(QStringLiteral("warmHighlightBorder"), colorToJsonHex(v.warmHighlightBorder));
    return o;
}

bool parsePackObject(const QJsonObject& o, DesignPackSpec& out) {
    out.id = o.value(QStringLiteral("id")).toString().trimmed();
    out.name = o.value(QStringLiteral("name")).toString().trimmed();
    if (out.id.isEmpty() || out.name.isEmpty()) return false;

    out.order = o.value(QStringLiteral("order")).toInt(99);
    out.icon = o.value(QStringLiteral("icon")).toString();
    out.fontSans = o.value(QStringLiteral("fontSans")).toString();
    out.fontMono = o.value(QStringLiteral("fontMono")).toString();

    out.radiusCard = o.value(QStringLiteral("radiusCard")).toInt(14);
    out.radiusBtn = o.value(QStringLiteral("radiusBtn")).toInt(12);
    out.radiusInput = o.value(QStringLiteral("radiusInput")).toInt(10);
    out.radiusModal = o.value(QStringLiteral("radiusModal")).toInt(18);
    out.menuRadius = o.value(QStringLiteral("menuRadius")).toInt(14);
    out.tooltipRadius = o.value(QStringLiteral("tooltipRadius")).toInt(8);
    out.borderWidth = o.value(QStringLiteral("borderWidth")).toInt(1);

    out.hasBevel = o.value(QStringLiteral("hasBevel")).toBool(false);
    out.bottomLedgeHeight = o.value(QStringLiteral("bottomLedgeHeight")).toInt(0);
    out.glassBlurRadius = o.value(QStringLiteral("glassBlurRadius")).toInt(0);
    out.hasCardGradient = o.value(QStringLiteral("hasCardGradient")).toBool(false);
    out.pressOffsetY = o.value(QStringLiteral("pressOffsetY")).toInt(0);
    out.defaultPatternId = o.value(QStringLiteral("defaultPatternId")).toString(QStringLiteral("none"));
    out.defaultPatternOpacity = o.value(QStringLiteral("defaultPatternOpacity")).toDouble(0.0);
    out.cardGrainOpacity = o.value(QStringLiteral("cardGrainOpacity")).toDouble(0.0);

    out.iconOverrides.clear();
    const QJsonObject ov = o.value(QStringLiteral("iconOverrides")).toObject();
    for (auto it = ov.begin(); it != ov.end(); ++it) {
        if (it.value().isString()) out.iconOverrides.insert(it.key(), it.value().toString());
    }

    out.wallpapers.clear();
    for (const QJsonValue& wv : o.value(QStringLiteral("wallpapers")).toArray()) {
        const QJsonObject wo = wv.toObject();
        DesignWallpaperPreset wp;
        wp.id = wo.value(QStringLiteral("id")).toString();
        wp.name = wo.value(QStringLiteral("name")).toString(wp.id);
        for (const QJsonValue& sv : wo.value(QStringLiteral("lightStops")).toArray()) wp.lightStops.append(sv.toString());
        for (const QJsonValue& sv : wo.value(QStringLiteral("darkStops")).toArray()) wp.darkStops.append(sv.toString());
        if (!wp.id.isEmpty()) out.wallpapers.push_back(std::move(wp));
    }

    out.light = parsePalette(o.value(QStringLiteral("light")).toObject());
    out.dark = parsePalette(o.value(QStringLiteral("dark")).toObject());
    MxPaletteSynthesizer::sanitizePalette(out.light, false);
    MxPaletteSynthesizer::sanitizePalette(out.dark, true);
    return true;
}

void flattenIconsJson(const QString& prefix, const QJsonObject& obj, QHash<QString, QString>& target) {
    for (auto it = obj.begin(); it != obj.end(); ++it) {
        if (it.key() == QLatin1String("version")) continue;
        const QString fullKey = prefix.isEmpty() ? it.key() : (prefix + QLatin1Char('.') + it.key());
        if (it.value().isString()) {
            target.insert(fullKey, it.value().toString());
        } else if (it.value().isObject()) {
            flattenIconsJson(fullKey, it.value().toObject(), target);
        }
    }
}

} // namespace

void MxDesignCatalog::applyAccentOverride(DesignPaletteVariant& pal, const QColor& accent, bool dark) {
    if (!accent.isValid()) return;
    pal.accent = accent;
    pal.accent2 = mixCol(accent, dark ? QColor(255, 255, 255) : QColor(15, 23, 42), 0.24);
    const double lum = 0.299 * accent.redF() + 0.587 * accent.greenF() + 0.114 * accent.blueF();
    pal.btnPrimaryBg = accent;
    pal.btnPrimaryBgBottom = mixCol(accent, pal.accent2, 0.35);
    pal.btnPrimaryFg = (lum > 0.54) ? QColor(4, 19, 10) : QColor(255, 255, 255);
    pal.btnPrimaryBorder = mixCol(accent, pal.btnPrimaryFg, 0.22);
    QColor sel = accent;
    sel.setAlphaF(0.30);
    pal.selectionBg = sel;
    QColor actBg = mixCol(pal.surfaceElevated, accent, dark ? 0.28 : 0.16);
    actBg.setAlphaF(dark ? 0.92 : 0.96);
    pal.activeItemBg = actBg;
    pal.activeItemFg = pal.text;
    pal.activeItemBorder = accent;
    QColor tl = accent;
    tl.setAlphaF(dark ? 0.34 : 0.28);
    pal.treeLineColor = tl;
}

std::vector<DesignPackSpec> MxDesignCatalog::loadPacksFromDirectories(const QStringList& dirs,
                                                                      const QStringList& defaultJsonPaths,
                                                                      DesignPackSpec* outDefaultSpec,
                                                                      QStringList* watchedFiles) {
    // 1. Standard-Initialisierungsdatei (design.default.json) komplett einlesen
    QJsonObject defaultTemplate;
    for (int i = defaultJsonPaths.size() - 1; i >= 0; --i) {
        QFile df(defaultJsonPaths[i]);
        if (df.exists() && df.open(QIODevice::ReadOnly)) {
            const QJsonObject obj = QJsonDocument::fromJson(df.readAll()).object();
            if (!obj.isEmpty()) {
                defaultTemplate = mergeJsonObjects(defaultTemplate, obj);
                if (watchedFiles) watchedFiles->append(df.fileName());
            }
        }
    }
    if (outDefaultSpec && !defaultTemplate.isEmpty()) {
        parsePackObject(defaultTemplate, *outDefaultSpec);
    }

    QHash<QString, QJsonObject> rawById;

    // 2. Von niedrigster zu höchster Priorität lesen & jedes Design auf defaultTemplate mergen!
    for (int i = dirs.size() - 1; i >= 0; --i) {
        QDir d(dirs[i]);
        if (!d.exists()) continue;
        const QFileInfoList files = d.entryInfoList({QStringLiteral("*.json")}, QDir::Files, QDir::Name);
        const bool isUserDir = dirs[i].contains(QStringLiteral("/.local/share/matrixel/designs"));
        for (const QFileInfo& fi : files) {
            if (isUserDir && !fi.fileName().startsWith(QStringLiteral("9"))) continue;
            QFile f(fi.absoluteFilePath());
            if (!f.open(QIODevice::ReadOnly)) continue;
            const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
            if (!doc.isObject()) continue;
            const QJsonObject rawObj = doc.object();
            const QString id = rawObj.value(QStringLiteral("id")).toString().trimmed();
            if (id.isEmpty()) continue;

            const QJsonObject baseObj = rawById.contains(id) ? rawById.value(id) : defaultTemplate;
            QJsonObject merged = mergeJsonObjects(baseObj, rawObj);
            // Falls ein Minimal-Design nur "accent" auf oberster Ebene setzt, automatisch auf Hell & Dunkel anwenden
            const QString rootAccent = rawObj.value(QStringLiteral("accent")).toString().trimmed();
            if (!rootAccent.isEmpty()) {
                merged.insert(QStringLiteral("_rootAccent"), rootAccent);
            }
            rawById.insert(id, merged);
            if (watchedFiles) watchedFiles->append(fi.absoluteFilePath());
        }
    }

    QHash<QString, DesignPackSpec> byId;
    for (auto it = rawById.cbegin(); it != rawById.cend(); ++it) {
        DesignPackSpec spec;
        if (parsePackObject(it.value(), spec)) {
            const QColor rootAcc(it.value().value(QStringLiteral("_rootAccent")).toString());
            if (rootAcc.isValid()) {
                applyAccentOverride(spec.light, rootAcc, false);
                applyAccentOverride(spec.dark, rootAcc, true);
                MxPaletteSynthesizer::sanitizePalette(spec.light, false);
                MxPaletteSynthesizer::sanitizePalette(spec.dark, true);
            }
            byId.insert(spec.id, std::move(spec));
        }
    }

    std::vector<DesignPackSpec> result;
    result.reserve(static_cast<std::size_t>(byId.size()));
    for (auto it = byId.cbegin(); it != byId.cend(); ++it) result.push_back(it.value());

    std::sort(result.begin(), result.end(), [](const DesignPackSpec& a, const DesignPackSpec& b) {
        if (a.order != b.order) return a.order < b.order;
        return a.name.compare(b.name, Qt::CaseInsensitive) < 0;
    });
    return result;
}

void MxDesignCatalog::appendUserDesignsFromJson(std::vector<DesignPackSpec>& target, const QString& jsonPath) {
    if (target.empty()) return;
    QFile f(jsonPath);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) return;
    const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
    if (!doc.isArray()) return;

    for (const QJsonValue& val : doc.array()) {
        const QJsonObject o = val.toObject();
        const QString id = o.value(QStringLiteral("id")).toString().trimmed();
        const QString name = o.value(QStringLiteral("name")).toString().trimmed();
        if (id.isEmpty() || name.isEmpty()) continue;
        bool exists = false;
        for (const auto& ex : target) if (ex.id == id) { exists = true; break; }
        if (exists) continue;

        DesignPackSpec custom = target.front();
        custom.order = 90;
        custom.id = id;
        custom.name = name;
        custom.icon = o.value(QStringLiteral("icon")).toString(custom.icon);
        custom.radiusCard = o.value(QStringLiteral("radiusCard")).toInt(custom.radiusCard);
        custom.radiusBtn = o.value(QStringLiteral("radiusBtn")).toInt(custom.radiusBtn);
        const QColor acc(o.value(QStringLiteral("accent")).toString());
        applyAccentOverride(custom.light, acc, false);
        applyAccentOverride(custom.dark, acc, true);
        target.push_back(std::move(custom));
    }
}

QHash<QString, QString> MxDesignCatalog::loadIconsFromFiles(const QStringList& jsonPaths) {
    QHash<QString, QString> icons;
    for (int i = jsonPaths.size() - 1; i >= 0; --i) {
        QFile f(jsonPaths[i]);
        if (!f.exists() || !f.open(QIODevice::ReadOnly)) continue;
        const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
        flattenIconsJson(QString(), obj, icons);
    }
    return icons;
}

bool MxDesignCatalog::savePackToJsonFile(const DesignPackSpec& pack, const QString& filePath) {
    QDir().mkpath(QFileInfo(filePath).absolutePath());
    QJsonObject o;
    o.insert(QStringLiteral("order"), pack.order);
    o.insert(QStringLiteral("id"), pack.id);
    o.insert(QStringLiteral("name"), pack.name);
    o.insert(QStringLiteral("icon"), pack.icon);
    o.insert(QStringLiteral("fontSans"), pack.fontSans);
    o.insert(QStringLiteral("fontMono"), pack.fontMono);
    o.insert(QStringLiteral("radiusCard"), pack.radiusCard);
    o.insert(QStringLiteral("radiusBtn"), pack.radiusBtn);
    o.insert(QStringLiteral("radiusInput"), pack.radiusInput);
    o.insert(QStringLiteral("radiusModal"), pack.radiusModal);
    o.insert(QStringLiteral("menuRadius"), pack.menuRadius);
    o.insert(QStringLiteral("tooltipRadius"), pack.tooltipRadius);
    o.insert(QStringLiteral("borderWidth"), pack.borderWidth);
    o.insert(QStringLiteral("hasBevel"), pack.hasBevel);
    o.insert(QStringLiteral("bottomLedgeHeight"), pack.bottomLedgeHeight);
    o.insert(QStringLiteral("glassBlurRadius"), pack.glassBlurRadius);
    o.insert(QStringLiteral("hasCardGradient"), pack.hasCardGradient);
    o.insert(QStringLiteral("pressOffsetY"), pack.pressOffsetY);
    o.insert(QStringLiteral("defaultPatternId"), pack.defaultPatternId);
    o.insert(QStringLiteral("defaultPatternOpacity"), pack.defaultPatternOpacity);
    o.insert(QStringLiteral("cardGrainOpacity"), pack.cardGrainOpacity);

    QJsonObject ov;
    for (auto it = pack.iconOverrides.cbegin(); it != pack.iconOverrides.cend(); ++it) {
        ov.insert(it.key(), it.value());
    }
    o.insert(QStringLiteral("iconOverrides"), ov);

    QJsonArray wArr;
    for (const auto& wp : pack.wallpapers) {
        QJsonObject wo;
        wo.insert(QStringLiteral("id"), wp.id);
        wo.insert(QStringLiteral("name"), wp.name);
        wo.insert(QStringLiteral("lightStops"), QJsonArray::fromStringList(wp.lightStops));
        wo.insert(QStringLiteral("darkStops"), QJsonArray::fromStringList(wp.darkStops));
        wArr.append(wo);
    }
    o.insert(QStringLiteral("wallpapers"), wArr);
    o.insert(QStringLiteral("light"), serializePalette(pack.light));
    o.insert(QStringLiteral("dark"), serializePalette(pack.dark));

    QFile f(filePath);
    if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    f.write(QJsonDocument(o).toJson(QJsonDocument::Indented));
    return true;
}

} // namespace mx
