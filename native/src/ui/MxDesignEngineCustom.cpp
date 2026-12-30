#include "ui/MxDesignEngine.hpp"
#include "ui/MxFontRegistry.hpp"
#include "ui/MxIconRegistry.hpp"
#include "ui/MxSoundEngine.hpp"

#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QProcess>
#include <QQuickItem>
#include <QRegularExpression>
#include <QSaveFile>
#include <QStandardPaths>
#include <QUrl>
#include <QUuid>

namespace mx {

namespace {

QColor blendColors(const QColor& base, const QColor& tint, qreal ratio) {
    QColor out;
    out.setRedF(base.redF() * (1.0 - ratio) + tint.redF() * ratio);
    out.setGreenF(base.greenF() * (1.0 - ratio) + tint.greenF() * ratio);
    out.setBlueF(base.blueF() * (1.0 - ratio) + tint.blueF() * ratio);
    out.setAlphaF(base.alphaF());
    return out;
}

QString sanitizeSlug(const QString& raw) {
    QString s = raw.trimmed().toLower();
    s.replace(QRegularExpression(QStringLiteral("[^a-z0-9_-]+")), QStringLiteral("-"));
    s.remove(QRegularExpression(QStringLiteral("^-+|-+$")));
    return s.isEmpty() ? QStringLiteral("custom-pack") : s.left(48);
}

void copyDirectoryRecursively(const QString& srcPath, const QString& dstPath) {
    QDir src(srcPath);
    if (!src.exists()) return;
    QDir().mkpath(dstPath);
    for (const QFileInfo& fi : src.entryInfoList(QDir::Files | QDir::Dirs | QDir::NoDotAndDotDot)) {
        const QString target = dstPath + QLatin1Char('/') + fi.fileName();
        if (fi.isDir()) {
            copyDirectoryRecursively(fi.absoluteFilePath(), target);
        } else {
            QFile::remove(target);
            QFile::copy(fi.absoluteFilePath(), target);
        }
    }
}

} // namespace

void MxDesignEngine::setPackStatus(const QString& msg) {
    m_packStatusMsg = msg;
    emit packStatusChanged();
}

bool MxDesignEngine::applyLatestAtelierWallpaper(bool autoChameleon) {
    const QString studioDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Atelier");
    QDir d(studioDir);
    if (!d.exists()) return false;
    const QFileInfoList files = d.entryInfoList({QStringLiteral("*.png"), QStringLiteral("*.webp"), QStringLiteral("*.jpg")},
                                                QDir::Files, QDir::Time);
    if (files.isEmpty()) return false;
    setCustomWallpaperFile(files.front().absoluteFilePath(), autoChameleon);
    return true;
}

void MxDesignEngine::clearCustomWallpaper() {
    PerThemeBackdropState st = currentBackdropState();
    st.customFile.clear();
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    m_wallpaperSwatches.clear();
    emit themeChanged();
}

bool MxDesignEngine::applyChameleonFromCurrentWallpaper() {
    const QString fp = customWallpaperPath();
    if (fp.isEmpty()) return false;
    const QColor vib = extractVibrantColorFromImage(fp);
    if (!vib.isValid()) return false;
    setCustomAccentHex(vib.name(QColor::HexRgb));
    return true;
}

void MxDesignEngine::setCustomCornerRadius(int radiusPx) {
    PerThemeBackdropState st = currentBackdropState();
    st.customRadius = (radiusPx < 0) ? -1 : qBound(0, radiusPx, 32);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::resetDesignCustomizations() {
    m_customSurface = QColor();
    m_customAccentOverride = QColor();
    m_customAccent2 = QColor();
    m_backdropByTheme.remove(committedPack().id);
    saveBackdropStates();
    if (m_fontRegistry) m_fontRegistry->resetToPackDefaults();
    syncIconRegistryCurrentPack();
    syncSoundAndPersistSelection();
    m_wallpaperSwatches.clear();
    rebuildActiveAdjustedPalette();
    emit catalogChanged();
    emit themeChanged();
}

QString MxDesignEngine::saveAsCustomDesign(const QString& customName, const QString& customIcon) {
    DesignPackSpec copy = buildEffectiveExportSpec();
    copy.name = customName.trimmed().isEmpty() ? (copy.name + QStringLiteral(" (Kopie)")) : customName.trimmed();
    copy.icon = customIcon.trimmed().isEmpty() ? copy.icon : customIcon.trimmed();
    copy.id = QStringLiteral("user-") + sanitizeSlug(copy.name);
    copy.order = 80;
    copy.light = m_effectiveLight;
    copy.dark = m_effectiveDark;
    if (cornerRadiusOverride() >= 0) {
        copy.radiusCard = radiusCard();
        copy.radiusBtn = radiusBtn();
        copy.radiusInput = radiusInput();
        copy.radiusModal = radiusModal();
    }
    copy.defaultPatternId = activePatternId();
    copy.defaultPatternOpacity = activePatternOpacity();
    if (m_fontRegistry) {
        copy.fontSans = m_fontRegistry->requestedSans();
        copy.fontMono = m_fontRegistry->requestedMono();
        copy.fontHeading = m_fontRegistry->requestedHeading();
        copy.fontReading = copy.fontSans;
        copy.letterSpacing = m_fontRegistry->letterSpacing();
        copy.lineHeight = m_fontRegistry->lineHeight();
    }

    const QString packFolder = userPacksDir() + QLatin1Char('/') + copy.id + QStringLiteral(".mxpack");
    QDir().mkpath(packFolder);
    for (const QString& fam : {copy.fontSans, copy.fontMono, copy.fontHeading}) {
        const QString localFont = MxFontRegistry::findLocalFontFileForFamily(fam);
        if (!localFont.isEmpty() && localFont.startsWith(MxFontRegistry::userFontsDirectoryPath())) {
            QDir().mkpath(packFolder + QStringLiteral("/fonts"));
            const QString dstFont = packFolder + QStringLiteral("/fonts/") + QFileInfo(localFont).fileName();
            if (!QFileInfo::exists(dstFont)) QFile::copy(localFont, dstFont);
        }
    }
    if (!MxDesignCatalog::savePackToJsonFile(copy, packFolder + QStringLiteral("/manifest.json"))) return {};
    if (!m_watcher.directories().contains(userPacksDir())) m_watcher.addPath(userPacksDir());
    reloadUserDesigns();
    setActiveId(copy.id);
    setPackStatus(QStringLiteral("✅ Design gespeichert: %1").arg(copy.name));
    return copy.id;
}

bool MxDesignEngine::applyAiDesignActionJson(const QString& jsonPayload) {
    const QJsonObject obj = QJsonDocument::fromJson(jsonPayload.toUtf8()).object();
    if (obj.isEmpty()) return false;

    // 1) Einfacher Wechsel auf vorhandenes Paket (erst Preset aktivieren, danach optionalen darkMode-Override setzen)
    if (obj.contains(QStringLiteral("activateId")) && !obj.contains(QStringLiteral("manifest"))) {
        setActiveId(obj.value(QStringLiteral("activateId")).toString());
        if (obj.contains(QStringLiteral("darkMode"))) setDarkMode(obj.value(QStringLiteral("darkMode")).toBool());
        return true;
    }

    // 2) Komplettes neues kompilierfreies .mxpack aus KI-JSON (inkl. optionaler SVG-Patterns/Icons/Sounds)
    const QJsonObject manifest = obj.contains(QStringLiteral("manifest"))
                                     ? obj.value(QStringLiteral("manifest")).toObject()
                                     : obj;
    const QString id = sanitizeSlug(manifest.value(QStringLiteral("id")).toString(
        manifest.value(QStringLiteral("name")).toString(QStringLiteral("ki-design"))));
    const QString dstDir = userPacksDir() + QLatin1Char('/') + id + QStringLiteral(".mxpack");
    QDir().mkpath(dstDir);

    QJsonObject cleanManifest = manifest;
    cleanManifest.insert(QStringLiteral("id"), id);
    if (!cleanManifest.contains(QStringLiteral("order"))) cleanManifest.insert(QStringLiteral("order"), 25);

    // Optionale eingebettete SVG-Muster: "patterns": { "mein-muster": "<svg ...>...</svg>" }
    const QJsonObject patternsObj = obj.value(QStringLiteral("patterns")).toObject();
    if (!patternsObj.isEmpty()) {
        QDir().mkpath(dstDir + QStringLiteral("/patterns"));
        for (auto it = patternsObj.begin(); it != patternsObj.end(); ++it) {
            QFile pf(dstDir + QStringLiteral("/patterns/") + sanitizeSlug(it.key()) + QStringLiteral(".svg"));
            if (pf.open(QIODevice::WriteOnly | QIODevice::Truncate)) pf.write(it.value().toString().toUtf8());
        }
    }

    // Optionale eingebettete SVG-Icons: "svgIcons": { "send": "<svg ...>...</svg>" }
    const QJsonObject iconsObj = obj.value(QStringLiteral("svgIcons")).toObject();
    if (!iconsObj.isEmpty()) {
        QDir().mkpath(dstDir + QStringLiteral("/icons"));
        for (auto it = iconsObj.begin(); it != iconsObj.end(); ++it) {
            QFile icf(dstDir + QStringLiteral("/icons/") + sanitizeSlug(it.key()) + QStringLiteral(".svg"));
            if (icf.open(QIODevice::WriteOnly | QIODevice::Truncate)) icf.write(it.value().toString().toUtf8());
        }
    }

    // Optionales eingebettetes Soundpack: "soundpack": { "events": { ... } }
    const QJsonObject soundObj = obj.value(QStringLiteral("soundpack")).toObject();
    if (!soundObj.isEmpty()) {
        QDir().mkpath(dstDir + QStringLiteral("/sounds"));
        QFile sf(dstDir + QStringLiteral("/sounds/soundpack.json"));
        if (sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            sf.write(QJsonDocument(soundObj).toJson(QJsonDocument::Indented));
        }
    }

    QFile mf(dstDir + QStringLiteral("/manifest.json"));
    if (!mf.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    mf.write(QJsonDocument(cleanManifest).toJson(QJsonDocument::Indented));
    mf.close();

    reloadUserDesigns();
    setActiveId(id);
    if (obj.contains(QStringLiteral("darkMode"))) setDarkMode(obj.value(QStringLiteral("darkMode")).toBool());
    setPackStatus(QStringLiteral("✨ KI-Design aktiviert: %1").arg(activeName()));
    return true;
}

bool MxDesignEngine::deleteUserPack(const QString& packId) {
    if (packId.trimmed().isEmpty()) return false;
    bool removed = false;
    for (const QString& cand : {
             userPacksDir() + QLatin1Char('/') + packId + QStringLiteral(".mxpack"),
             userPacksDir() + QLatin1Char('/') + packId}) {
        if (QDir(cand).exists()) removed = QDir(cand).removeRecursively() || removed;
    }
    const QString jf = userPacksDir() + QLatin1Char('/') + packId + QStringLiteral(".json");
    if (QFileInfo::exists(jf)) removed = QFile::remove(jf) || removed;
    if (removed) {
        reloadUserDesigns();
        setPackStatus(QStringLiteral("🗑️ Eigenes Design entfernt"));
    }
    return removed;
}

void MxDesignEngine::setDarkMode(bool dark) {
    if (m_darkMode == dark) return;
    m_darkMode = dark;
    syncSoundAndPersistSelection();
    if (m_soundEngine) m_soundEngine->playEvent(QStringLiteral("click"));
    emit catalogChanged();
    emit themeChanged();
}

void MxDesignEngine::toggleDarkMode() { setDarkMode(!m_darkMode); }

void MxDesignEngine::nextTheme() {
    if (m_packs.empty()) return;
    const std::size_t nextIdx = (m_activeIndex + 1) % m_packs.size();
    setActiveId(m_packs[nextIdx].id);
}

QColor MxDesignEngine::resolveCardTintBg(const QString& tintRole, bool bottomStop) const {
    if (tintRole == QLatin1String("studio")) return studioIslandBg();
    const QColor base = bottomStop ? pal().cardBgBottom : pal().cardBg;
    QColor anchor;
    if (tintRole == QLatin1String("rose"))         anchor = QColor(244, 63, 94);
    else if (tintRole == QLatin1String("amber"))   anchor = QColor(245, 158, 11);
    else if (tintRole == QLatin1String("emerald")) anchor = pal().successFg;
    else if (tintRole == QLatin1String("sky"))     anchor = pal().accent;
    else if (tintRole == QLatin1String("violet"))  anchor = pal().accent2;
    if (!anchor.isValid()) return base;
    return blendColors(base, anchor, darkMode() ? 0.16 : 0.11);
}

QColor MxDesignEngine::resolveCardTintBorder(const QString& tintRole) const {
    if (tintRole == QLatin1String("studio")) return studioIslandBorder();
    QColor anchor;
    if (tintRole == QLatin1String("rose"))         anchor = QColor(244, 63, 94);
    else if (tintRole == QLatin1String("amber"))   anchor = QColor(245, 158, 11);
    else if (tintRole == QLatin1String("emerald")) anchor = pal().successFg;
    else if (tintRole == QLatin1String("sky"))     anchor = pal().accent;
    else if (tintRole == QLatin1String("violet"))  anchor = pal().accent2;
    return anchor.isValid() ? blendColors(pal().cardBorder, anchor, 0.50) : pal().cardBorder;
}

QColor MxDesignEngine::resolveCardTintFg(const QString& tintRole) const {
    return (tintRole == QLatin1String("studio")) ? studioIslandFg() : pal().text;
}

QColor MxDesignEngine::withAlpha(const QColor& c, qreal alpha) const {
    if (!c.isValid()) return QColor(0, 0, 0, 0);
    QColor copy = c;
    const qreal clamped = qBound(0.0, alpha, 1.0);
    copy.setAlphaF(std::min(static_cast<qreal>(c.alphaF()), clamped));
    return copy;
}

void MxDesignEngine::showGlobalTooltip(const QString& text, qreal globalX, qreal globalY) {
    if (text.trimmed().isEmpty()) { hideGlobalTooltip(); return; }
    m_tooltipText = text;
    m_tooltipX = globalX;
    m_tooltipY = globalY;
    m_tooltipVisible = true;
    emit tooltipChanged();
}

void MxDesignEngine::showGlobalTooltip(QObject* anchorItem, const QString& text) {
    if (auto* item = qobject_cast<QQuickItem*>(anchorItem)) {
        const QPointF gp = item->mapToGlobal(QPointF(item->width() * 0.5, item->height() + 4.0));
        showGlobalTooltip(text, gp.x(), gp.y());
        return;
    }
    showGlobalTooltip(text, m_tooltipX, m_tooltipY);
}

void MxDesignEngine::hideGlobalTooltip(QObject*) { hideGlobalTooltip(); }

void MxDesignEngine::hideGlobalTooltip() {
    if (!m_tooltipVisible && m_tooltipText.isEmpty()) return;
    m_tooltipVisible = false;
    m_tooltipText.clear();
    emit tooltipChanged();
}

void MxDesignEngine::setCustomTrioColor(int slotIndex, const QString& hexColor) {
    const QColor c(hexColor.trimmed());
    if (slotIndex == 0) m_customSurface = c.isValid() ? c : QColor();
    else if (slotIndex == 1) { m_customAccentOverride = c.isValid() ? c : QColor(); setCustomAccentHex(hexColor); return; }
    else if (slotIndex == 2) m_customAccent2 = c.isValid() ? c : QColor();
    emit themeChanged();
}

void MxDesignEngine::resetCustomTrio() {
    m_customSurface = QColor();
    m_customAccentOverride = QColor();
    m_customAccent2 = QColor();
    setCustomAccentHex(QString());
    emit themeChanged();
}

static QString triosFilePath() {
    const QString dir = QDir::homePath() + QStringLiteral("/.local/share/matrixel");
    QDir().mkpath(dir);
    return dir + QStringLiteral("/custom-color-trios.json");
}

void MxDesignEngine::loadSavedColorTrios() {
    m_savedColorTrios.clear();
    QFile f(triosFilePath());
    if (!f.open(QIODevice::ReadOnly)) return;
    for (const auto& v : QJsonDocument::fromJson(f.readAll()).array()) m_savedColorTrios.append(v.toObject().toVariantMap());
}

void MxDesignEngine::persistSavedColorTrios() const {
    QJsonArray arr;
    for (const auto& v : m_savedColorTrios) arr.append(QJsonObject::fromVariantMap(v.toMap()));
    QSaveFile sf(triosFilePath());
    if (sf.open(QIODevice::WriteOnly)) { sf.write(QJsonDocument(arr).toJson(QJsonDocument::Indented)); sf.commit(); }
}

void MxDesignEngine::saveNamedColorTrio(const QString& name) {
    const QString clean = name.trimmed().isEmpty()
        ? (QStringLiteral("Mein Farb-Trio ") + QString::number(m_savedColorTrios.size() + 1)) : name.trimmed();
    QVariantMap row;
    row.insert(QStringLiteral("id"), QUuid::createUuid().toString(QUuid::WithoutBraces));
    row.insert(QStringLiteral("name"), clean);
    row.insert(QStringLiteral("surface"), bg().name());
    row.insert(QStringLiteral("accent"), accent().name());
    row.insert(QStringLiteral("accent2"), accent2().name());
    m_savedColorTrios.prepend(row);
    persistSavedColorTrios();
    emit savedColorTriosChanged();
}

void MxDesignEngine::applySavedColorTrio(const QString& id) {
    for (const auto& v : m_savedColorTrios) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == id) {
            m_customSurface = QColor(m.value(QStringLiteral("surface")).toString());
            m_customAccentOverride = QColor(m.value(QStringLiteral("accent")).toString());
            m_customAccent2 = QColor(m.value(QStringLiteral("accent2")).toString());
            setCustomAccentHex(m.value(QStringLiteral("accent")).toString());
            emit themeChanged();
            return;
        }
    }
}

void MxDesignEngine::deleteSavedColorTrio(const QString& id) {
    for (int i = 0; i < m_savedColorTrios.size(); ++i) {
        if (m_savedColorTrios.at(i).toMap().value(QStringLiteral("id")).toString() == id) {
            m_savedColorTrios.removeAt(i);
            persistSavedColorTrios();
            emit savedColorTriosChanged();
            return;
        }
    }
}

} // namespace mx
