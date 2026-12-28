#include <QQuickItem>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSaveFile>
#include <QUuid>
#include "ui/MxDesignEngine.hpp"
#include "ui/MxPaletteSynthesizer.hpp"
#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QImage>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QUrl>
#include <QVariantMap>

namespace mx {
namespace {
QColor blendColors(const QColor& a, const QColor& b, qreal ratio) {
    const qreal inv = 1.0 - ratio;
    QColor c;
    c.setRedF(a.redF() * inv + b.redF() * ratio);
    c.setGreenF(a.greenF() * inv + b.greenF() * ratio);
    c.setBlueF(a.blueF() * inv + b.blueF() * ratio);
    c.setAlphaF(a.alphaF());
    return c;
}
} // namespace

bool MxDesignEngine::applyLatestAtelierWallpaper(bool autoChameleon) {
    const QStringList searchDirs = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/easel"),
        QDir::homePath() + QStringLiteral("/Matrixel-Heimat"),
        QDir::homePath() + QStringLiteral("/Bilder")
    };
    QFileInfo newest;
    for (const QString& dir : searchDirs) {
        if (!QDir(dir).exists()) continue;
        QDirIterator it(dir, {QStringLiteral("*.png"), QStringLiteral("*.webp"), QStringLiteral("*.jpg")},
                        QDir::Files, QDirIterator::Subdirectories);
        while (it.hasNext()) {
            it.next();
            const QFileInfo fi = it.fileInfo();
            if (!newest.exists() || fi.lastModified() > newest.lastModified()) newest = fi;
        }
        if (newest.exists()) break;
    }
    if (!newest.exists()) return false;
    setCustomWallpaperFile(newest.absoluteFilePath(), autoChameleon);
    return true;
}

void MxDesignEngine::clearCustomWallpaper() {
    PerThemeBackdropState st = currentBackdropState();
    st.customFile.clear();
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

bool MxDesignEngine::applyChameleonFromCurrentWallpaper() {
    const QString p = customWallpaperPath();
    if (p.isEmpty()) return false;
    const QColor vib = extractVibrantColorFromImage(p);
    if (!vib.isValid()) return false;
    PerThemeBackdropState st = currentBackdropState();
    st.customAccent = vib;
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    rebuildActiveAdjustedPalette();
    emit themeChanged();
    return true;
}

void MxDesignEngine::setCustomAccentColor(const QString& hexColor) {
    const QColor c(hexColor.trimmed());
    if (!c.isValid()) return;
    PerThemeBackdropState st = currentBackdropState();
    st.customAccent = c;
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}

void MxDesignEngine::setCustomCornerRadius(int radiusPx) {
    PerThemeBackdropState st = currentBackdropState();
    st.customRadius = qBound(0, radiusPx, 32);
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    emit themeChanged();
}

void MxDesignEngine::resetDesignCustomizations() {
    m_hasTransientPack = false;
    PerThemeBackdropState st = currentBackdropState();
    st.customAccent = QColor();
    st.customRadius = -1;
    st.patternId.clear();
    st.patternOpacity = -1.0;
    m_backdropByTheme.insert(committedPack().id, st);
    saveBackdropStates();
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}

QString MxDesignEngine::saveAsCustomDesign(const QString& customName, const QString& customIcon) {
    const QString cleanName = customName.trimmed();
    if (cleanName.isEmpty()) return {};

    QString slug = cleanName.toLower();
    slug.replace(QRegularExpression(QStringLiteral("[^a-z0-9]+")), QStringLiteral("-"));
    slug.remove(QRegularExpression(QStringLiteral("^-+|-+$")));
    if (slug.isEmpty()) slug = QStringLiteral("eigenes-design");

    DesignPackSpec copy = committedPack();
    copy.order = 90;
    copy.id = QStringLiteral("custom-") + slug;
    copy.name = cleanName;
    if (!customIcon.trimmed().isEmpty()) copy.icon = customIcon.trimmed();
    copy.radiusCard = radiusCard();
    copy.radiusBtn = radiusBtn();
    copy.light = m_effectiveLight;
    copy.dark = m_effectiveDark;

    const QString targetFile = QDir::homePath() + QStringLiteral("/.local/share/matrixel/designs/90-") + copy.id + QStringLiteral(".json");
    if (!MxDesignCatalog::savePackToJsonFile(copy, targetFile)) return {};
    reloadUserDesigns();
    setActiveId(copy.id);
    return copy.id;
}

void MxDesignEngine::setDarkMode(bool dark) {
    if (m_darkMode == dark) return;
    m_darkMode = dark;
    emit catalogChanged();
    emit themeChanged();
}

void MxDesignEngine::toggleDarkMode() { setDarkMode(!m_darkMode); }

void MxDesignEngine::nextTheme() {
    if (m_packs.empty()) return;
    m_previewIndex = -1;
    m_activeIndex = (m_activeIndex + 1) % m_packs.size();
    rebuildActiveAdjustedPalette();
    emit themeChanged();
}

QColor MxDesignEngine::resolveCardTintBg(const QString& tintRole, bool bottomStop) const {
    if (tintRole == QLatin1String("studio")) return bottomStop ? QColor(244, 247, 251) : studioIslandBg();
    const QColor base = bottomStop ? pal().cardBgBottom : pal().cardBg;
    QColor anchor;
    if (tintRole == QLatin1String("rose"))    anchor = pal().dangerBorder;
    if (tintRole == QLatin1String("amber"))   anchor = pal().warningFg;
    if (tintRole == QLatin1String("emerald")) anchor = pal().successFg;
    if (tintRole == QLatin1String("sky"))     anchor = pal().accent;
    if (tintRole == QLatin1String("violet"))  anchor = pal().accent2;
    return anchor.isValid() ? blendColors(base, anchor, 0.20) : base;
}

QColor MxDesignEngine::resolveCardTintBorder(const QString& tintRole) const {
    if (tintRole == QLatin1String("studio")) return studioIslandBorder();
    QColor anchor;
    if (tintRole == QLatin1String("rose"))    anchor = pal().dangerBorder;
    if (tintRole == QLatin1String("amber"))   anchor = pal().warningFg;
    if (tintRole == QLatin1String("emerald")) anchor = pal().successFg;
    if (tintRole == QLatin1String("sky"))     anchor = pal().accent;
    if (tintRole == QLatin1String("violet"))  anchor = pal().accent2;
    return anchor.isValid() ? blendColors(pal().cardBorder, anchor, 0.50) : pal().cardBorder;
}

QColor MxDesignEngine::resolveCardTintFg(const QString& tintRole) const {
    return (tintRole == QLatin1String("studio")) ? studioIslandFg() : pal().text;
}

QColor MxDesignEngine::withAlpha(const QColor& c, qreal alpha) const {
    QColor copy = c;
    copy.setAlphaF(qBound(0.0, alpha, 1.0));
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

void MxDesignEngine::hideGlobalTooltip(QObject*) {
    hideGlobalTooltip();
}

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
    m_customSurface = QColor(); m_customAccentOverride = QColor(); m_customAccent2 = QColor();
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
            m_savedColorTrios.removeAt(i); persistSavedColorTrios(); emit savedColorTriosChanged(); return;
        }
    }
}
} // namespace mx
