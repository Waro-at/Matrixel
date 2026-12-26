#include "MxSketchStudio.hpp"

#include <QBuffer>
#include <QClipboard>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QFontMetricsF>
#include <QGuiApplication>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QUrl>
#include <QUuid>
#include <algorithm>
#include <cmath>

namespace mx {

QRectF MxSketchCanvasItem::elementBounds(const SketchElement& el) const {
    if (el.points.empty()) return QRectF();
    if ((el.tool == QStringLiteral("text") || el.tool == QStringLiteral("card") || el.tool == QStringLiteral("stamp")) && !el.text.isEmpty()) {
        QFont f(QStringLiteral("Sans Serif"), el.fontSize, QFont::Bold);
        f.setPixelSize(std::max(14, el.fontSize));
        QFontMetricsF fm(f);
        const QStringList lines = el.text.split(QLatin1Char('\n'));
        qreal maxW = 34.0;
        for (const QString& ln : lines) maxW = std::max(maxW, fm.horizontalAdvance(ln.isEmpty() ? QStringLiteral(" ") : ln));
        const qreal totalH = lines.size() * fm.lineSpacing() + 16.0;
        return QRectF(el.points[0].x() - 8.0, el.points[0].y() - el.fontSize, maxW + 24.0, totalH);
    }
    qreal minX = el.points[0].x(), maxX = el.points[0].x(), minY = el.points[0].y(), maxY = el.points[0].y();
    for (const auto& p : el.points) {
        minX = std::min(minX, p.x()); maxX = std::max(maxX, p.x());
        minY = std::min(minY, p.y()); maxY = std::max(maxY, p.y());
    }
    return QRectF(QPointF(minX, minY), QPointF(std::max(minX + 14.0, maxX), std::max(minY + 14.0, maxY)));
}

int MxSketchCanvasItem::hitTestHandle(const QRectF& b, const QPointF& pt) const {
    const QPointF pts[8] = {
        b.topLeft(), QPointF(b.center().x(), b.top()), b.topRight(),
        QPointF(b.right(), b.center().y()), b.bottomRight(),
        QPointF(b.center().x(), b.bottom()), b.bottomLeft(),
        QPointF(b.left(), b.center().y())
    };
    for (int i = 0; i < 8; ++i) {
        if (std::hypot(pt.x() - pts[i].x(), pt.y() - pts[i].y()) <= 12.0) return i;
    }
    return -1;
}

int MxSketchCanvasItem::hitTestElement(const QPointF& pt) const {
    for (int i = static_cast<int>(m_elements.size()) - 1; i >= 0; --i) {
        const auto& el = m_elements[i];
        if (!m_layerVisible[std::clamp(el.layer, 0, 2)]) continue;
        if (el.tool == QStringLiteral("eraser") || el.tool == QStringLiteral("fillRect")) continue;
        const QRectF b = elementBounds(el).adjusted(-8, -8, 8, 8);
        if (b.contains(pt)) return i;
    }
    return -1;
}

void MxSketchCanvasItem::addOrUpdateTextElement(qreal x, qreal y, const QString& txt, int fontSize, bool asCard, const QString& editId) {
    const QString clean = txt.trimmed();
    if (clean.isEmpty()) return;
    if (!editId.isEmpty()) {
        for (auto& el : m_elements) {
            if (el.id == editId) {
                el.text = clean;
                el.fontSize = fontSize;
                el.color = m_strokeColor;
                saveToHeimat();
                update();
                emit stateChanged();
                return;
            }
        }
    }
    SketchElement el;
    el.id = QStringLiteral("txt-") + QUuid::createUuid().toString(QUuid::Id128).left(8);
    el.layer = 2;
    el.tool = asCard ? QStringLiteral("card") : QStringLiteral("text");
    el.color = m_strokeColor;
    el.fontSize = std::clamp(fontSize, 14, 56);
    el.text = clean;
    el.points = {QPointF(x, y)};
    m_elements.push_back(el);
    m_redoStack.clear();
    saveToHeimat();
    update();
    emit stateChanged();
}

QColor MxSketchCanvasItem::pickColorAt(qreal x, qreal y) {
    const int w = std::max(1, qRound(width()));
    const int h = std::max(1, qRound(height()));
    QImage snap(w, h, QImage::Format_ARGB32_Premultiplied);
    QPainter p(&snap);
    renderComposite(&p, QSizeF(w, h), false);
    p.end();
    const int px = std::clamp(qRound(x), 0, w - 1);
    const int py = std::clamp(qRound(y), 0, h - 1);
    return snap.pixelColor(px, py);
}

bool MxSketchCanvasItem::insertImageFile(const QString& filePath) {
    QString clean = filePath.trimmed();
    if (clean.startsWith(QStringLiteral("file://"))) clean = QUrl(clean).toLocalFile();
    QImage img(clean);
    if (img.isNull()) return false;
    if (std::max(img.width(), img.height()) > 1600) {
        img = img.scaled(1600, 1600, Qt::KeepAspectRatio, Qt::SmoothTransformation);
    }
    const qreal maxW = std::max(260.0, width() * 0.62);
    const qreal maxH = std::max(200.0, height() * 0.62);
    const qreal sc = std::min({1.0, maxW / std::max(1, img.width()), maxH / std::max(1, img.height())});
    const qreal iw = std::round(img.width() * sc);
    const qreal ih = std::round(img.height() * sc);
    const qreal ox = std::max(24.0, (width() - iw) * 0.5);
    const qreal oy = std::max(44.0, (height() - ih) * 0.5);

    SketchElement el;
    el.id = QStringLiteral("img-") + QUuid::createUuid().toString(QUuid::Id128).left(8);
    el.layer = 0; // landet sauber auf der Foto-/Hintergrundebene, bleibt aber frei verschieb- & skalierbar!
    el.tool = QStringLiteral("image");
    el.image = img;
    el.imagePath = clean;
    el.points = {QPointF(ox, oy), QPointF(ox + iw, oy + ih)};
    m_elements.push_back(el);
    m_selectedId = el.id;
    m_activeTool = QStringLiteral("select");
    m_redoStack.clear();
    saveToHeimat();
    update();
    emit stateChanged();
    return true;
}

bool MxSketchCanvasItem::pasteImageFromClipboard() {
    const QClipboard* cb = QGuiApplication::clipboard();
    if (!cb) return false;
    QImage img = cb->image();
    if (img.isNull()) return false;
    const QString tmp = sketchesRootDir() + QStringLiteral("/clip-") + QString::number(QDateTime::currentMSecsSinceEpoch()) + QStringLiteral(".png");
    QDir().mkpath(sketchesRootDir());
    if (!img.save(tmp, "PNG")) return false;
    return insertImageFile(tmp);
}

void MxSketchCanvasItem::duplicateSelected() {
    if (m_selectedId.isEmpty()) return;
    for (const auto& el : m_elements) {
        if (el.id == m_selectedId) {
            SketchElement cp = el;
            cp.id = el.id + QStringLiteral("-dup-") + QUuid::createUuid().toString(QUuid::Id128).left(4);
            for (auto& pt : cp.points) pt += QPointF(24, 24);
            m_elements.push_back(cp);
            m_selectedId = cp.id;
            saveToHeimat();
            update();
            emit stateChanged();
            return;
        }
    }
}

void MxSketchCanvasItem::deleteSelected() {
    if (m_selectedId.isEmpty()) return;
    for (auto it = m_elements.begin(); it != m_elements.end(); ++it) {
        if (it->id == m_selectedId) {
            m_redoStack.push_back(*it);
            m_elements.erase(it);
            m_selectedId.clear();
            saveToHeimat();
            update();
            emit stateChanged();
            return;
        }
    }
}

void MxSketchCanvasItem::clearSelection() {
    m_selectedId.clear();
    m_cropRect = QRectF();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::cancelCropSelection() {
    m_cropRect = QRectF();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::executeCrop(bool cutOriginal) {
    if (m_cropRect.width() < 10 || m_cropRect.height() < 10) return;
    const int w = std::max(1, qRound(width()));
    const int h = std::max(1, qRound(height()));
    QImage full(w, h, QImage::Format_ARGB32_Premultiplied);
    QPainter p(&full);
    renderComposite(&p, QSizeF(w, h), false);
    p.end();

    const QRect r = m_cropRect.toRect().intersected(QRect(0, 0, w, h));
    if (r.width() < 6 || r.height() < 6) return;
    const QImage piece = full.copy(r);

    if (cutOriginal) {
        for (int l = 0; l < 3; ++l) {
            SketchElement cut;
            cut.id = QStringLiteral("cut-") + QUuid::createUuid().toString(QUuid::Id128).left(6);
            cut.layer = l;
            cut.tool = QStringLiteral("fillRect");
            cut.points = {QPointF(r.topLeft()), QPointF(r.bottomRight())};
            m_elements.push_back(cut);
        }
    }

    SketchElement stamped;
    stamped.id = QStringLiteral("crop-") + QUuid::createUuid().toString(QUuid::Id128).left(8);
    stamped.layer = 1;
    stamped.tool = QStringLiteral("image");
    stamped.image = piece;
    stamped.points = {QPointF(r.left() + 22, r.top() + 22), QPointF(r.right() + 22, r.bottom() + 22)};
    m_elements.push_back(stamped);

    m_cropRect = QRectF();
    m_selectedId = stamped.id;
    m_activeTool = QStringLiteral("select");
    saveToHeimat();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::placePhilosophyTemplate(const QString& kind) {
    const qreal cx = std::max(360.0, width() * 0.5);
    const qreal cy = std::max(260.0, height() * 0.52);
    auto addCard = [&](qreal x, qreal y, const QString& t, const QString& hex) {
        SketchElement c;
        c.id = QStringLiteral("tpl-") + QUuid::createUuid().toString(QUuid::Id128).left(6);
        c.layer = 2; c.tool = QStringLiteral("card");
        c.color = QColor(hex); c.fontSize = 20; c.text = t;
        c.points = {QPointF(x, y)};
        m_elements.push_back(c);
    };
    if (kind == QStringLiteral("polarity")) {
        addCard(cx - 290, cy, QStringLiteral("Pol A"), QStringLiteral("#0284C7"));
        addCard(cx - 55,  cy, QStringLiteral("⚖️ Mitte"), QStringLiteral("#D97706"));
        addCard(cx + 185, cy, QStringLiteral("Pol B"), QStringLiteral("#DC2626"));
    } else if (kind == QStringLiteral("triad")) {
        addCard(cx - 60,  cy - 140, QStringLiteral("Geist / Idee"), QStringLiteral("#7C3AED"));
        addCard(cx - 240, cy + 100, QStringLiteral("Seele / Beziehung"), QStringLiteral("#D97706"));
        addCard(cx + 120, cy + 100, QStringLiteral("Leib / Tat"), QStringLiteral("#059669"));
    } else {
        addCard(cx - 300, cy, QStringLiteral("🌱 Ursprung"), QStringLiteral("#059669"));
        addCard(cx - 60,  cy, QStringLiteral("🔥 Verwandlung"), QStringLiteral("#D97706"));
        addCard(cx + 190, cy, QStringLiteral("🍎 Frucht"), QStringLiteral("#E11D48"));
    }
    saveToHeimat();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::undo() {
    if (m_elements.empty()) return;
    m_redoStack.push_back(m_elements.back());
    m_elements.pop_back();
    m_selectedId.clear();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::redo() {
    if (m_redoStack.empty()) return;
    m_elements.push_back(m_redoStack.back());
    m_redoStack.pop_back();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::clearCanvas() {
    m_elements.clear();
    m_redoStack.clear();
    m_selectedId.clear();
    m_cropRect = QRectF();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::newBlankPage(const QString& titleHint) {
    if (!m_elements.empty()) saveToHeimat();
    m_elements.clear();
    m_redoStack.clear();
    m_selectedId.clear();
    m_cropRect = QRectF();
    m_activePageId = QStringLiteral("pg-") + QString::number(QDateTime::currentMSecsSinceEpoch());
    m_activePageTitle = titleHint.trimmed().isEmpty()
        ? QStringLiteral("Blatt ") + QDateTime::currentDateTime().toString(QStringLiteral("HH:mm"))
        : titleHint.trimmed();
    update();
    emit stateChanged();
}

QString MxSketchCanvasItem::sketchesRootDir() const {
    return QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Skizzen");
}

QStringList MxSketchCanvasItem::listFolders() const {
    QDir root(sketchesRootDir());
    QStringList defaults {QStringLiteral("Allgemein"), QStringLiteral("Romanas Atelier"), QStringLiteral("Philosophie"), QStringLiteral("Technik & Ideen")};
    if (root.exists()) {
        for (const QString& sub : root.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
            if (!defaults.contains(sub)) defaults.append(sub);
        }
    }
    return defaults;
}

void MxSketchCanvasItem::createFolder(const QString& folderName) {
    QString clean = folderName.trimmed();
    clean.replace(QLatin1Char('/'), QLatin1Char('-'));
    if (clean.isEmpty()) return;
    QDir().mkpath(sketchesRootDir() + QLatin1Char('/') + clean);
    m_activeFolder = clean;
    emit stateChanged();
}

QString MxSketchCanvasItem::saveToHeimat(const QString& titleHint) {
    if (!titleHint.trimmed().isEmpty()) m_activePageTitle = titleHint.trimmed();
    const QString folderDir = sketchesRootDir() + QLatin1Char('/') + (m_activeFolder.isEmpty() ? QStringLiteral("Allgemein") : m_activeFolder);
    QDir().mkpath(folderDir);

    if (m_activePageId.isEmpty()) m_activePageId = QStringLiteral("pg-") + QString::number(QDateTime::currentMSecsSinceEpoch());
    const QString pngPath = folderDir + QLatin1Char('/') + m_activePageId + QStringLiteral(".png");
    const QString jsonPath = folderDir + QLatin1Char('/') + m_activePageId + QStringLiteral(".mxsketch.json");

    const int w = std::max(800, qRound(width()));
    const int h = std::max(540, qRound(height()));
    QImage out(w, h, QImage::Format_ARGB32_Premultiplied);
    QPainter p(&out);
    renderComposite(&p, QSizeF(w, h), false);
    p.end();
    out.save(pngPath, "PNG");

    QJsonArray arr;
    for (const auto& el : m_elements) {
        QJsonObject o;
        o[QStringLiteral("id")] = el.id;
        o[QStringLiteral("layer")] = el.layer;
        o[QStringLiteral("tool")] = el.tool;
        o[QStringLiteral("color")] = el.color.name(QColor::HexArgb);
        o[QStringLiteral("opacity")] = el.opacity;
        o[QStringLiteral("width")] = el.width;
        o[QStringLiteral("filled")] = el.filled;
        o[QStringLiteral("fontSize")] = el.fontSize;
        o[QStringLiteral("text")] = el.text;
        if (!el.image.isNull()) {
            QByteArray ba; QBuffer buf(&ba); buf.open(QIODevice::WriteOnly);
            el.image.save(&buf, "WEBP", 86);
            o[QStringLiteral("imageB64")] = QString::fromLatin1(ba.toBase64());
        }
        QJsonArray pts;
        for (const auto& pt : el.points) {
            QJsonObject po; po[QStringLiteral("x")] = pt.x(); po[QStringLiteral("y")] = pt.y();
            pts.append(po);
        }
        o[QStringLiteral("points")] = pts;
        arr.append(o);
    }
    QJsonObject doc;
    doc[QStringLiteral("id")] = m_activePageId;
    doc[QStringLiteral("title")] = m_activePageTitle;
    doc[QStringLiteral("folder")] = m_activeFolder;
    doc[QStringLiteral("mode")] = m_studioMode;
    doc[QStringLiteral("paperColor")] = m_paperColor.name();
    doc[QStringLiteral("paperStyle")] = m_paperStyle;
    doc[QStringLiteral("updatedAt")] = QDateTime::currentMSecsSinceEpoch();
    doc[QStringLiteral("elements")] = arr;

    QFile jf(jsonPath);
    if (jf.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        jf.write(QJsonDocument(doc).toJson(QJsonDocument::Compact));
    }

    m_lastSavedPath = pngPath;
    emit stateChanged();
    return pngPath;
}

QVariantList MxSketchCanvasItem::listSavedSketches(const QString& filterFolder) const {
    QVariantList out;
    QDir root(sketchesRootDir());
    if (!root.exists()) return out;

    const QStringList folders = filterFolder.trimmed().isEmpty() || filterFolder == QStringLiteral("alle")
        ? listFolders() : QStringList{filterFolder.trimmed()};

    for (const QString& fld : folders) {
        QDir fd(sketchesRootDir() + QLatin1Char('/') + fld);
        if (!fd.exists()) continue;
        for (const QFileInfo& fi : fd.entryInfoList({QStringLiteral("*.png")}, QDir::Files, QDir::Time)) {
            QVariantMap m;
            const QString base = fi.completeBaseName();
            const QString jfPath = fd.filePath(base + QStringLiteral(".mxsketch.json"));
            QString title = base;
            if (QFile::exists(jfPath)) {
                QFile jf(jfPath);
                if (jf.open(QIODevice::ReadOnly)) {
                    const QJsonObject o = QJsonDocument::fromJson(jf.readAll()).object();
                    if (!o[QStringLiteral("title")].toString().isEmpty()) title = o[QStringLiteral("title")].toString();
                }
            }
            m[QStringLiteral("filePath")] = fi.absoluteFilePath();
            m[QStringLiteral("jsonPath")] = jfPath;
            m[QStringLiteral("title")] = title;
            m[QStringLiteral("folder")] = fld;
            m[QStringLiteral("updatedLabel")] = fi.lastModified().toString(QStringLiteral("dd.MM. HH:mm"));
            out.append(m);
        }
    }
    return out;
}

bool MxSketchCanvasItem::loadSketchPage(const QString& path) {
    QFileInfo fi(path);
    const QString jfPath = path.endsWith(QStringLiteral(".json"))
        ? path : (fi.absolutePath() + QLatin1Char('/') + fi.completeBaseName() + QStringLiteral(".mxsketch.json"));
    if (!QFile::exists(jfPath)) {
        clearCanvas();
        return insertImageFile(path);
    }
    QFile jf(jfPath);
    if (!jf.open(QIODevice::ReadOnly)) return false;
    const QJsonObject doc = QJsonDocument::fromJson(jf.readAll()).object();
    m_activePageId = doc[QStringLiteral("id")].toString(fi.completeBaseName());
    m_activePageTitle = doc[QStringLiteral("title")].toString(fi.completeBaseName());
    m_activeFolder = doc[QStringLiteral("folder")].toString(QStringLiteral("Allgemein"));
    m_studioMode = doc[QStringLiteral("mode")].toString(QStringLiteral("kritzel"));
    m_paperColor = QColor(doc[QStringLiteral("paperColor")].toString(QStringLiteral("#FAF6EE")));
    m_paperStyle = doc[QStringLiteral("paperStyle")].toString(QStringLiteral("dots"));
    m_elements.clear();
    for (const QJsonValue& v : doc[QStringLiteral("elements")].toArray()) {
        const QJsonObject o = v.toObject();
        SketchElement el;
        el.id = o[QStringLiteral("id")].toString();
        el.layer = o[QStringLiteral("layer")].toInt(1);
        el.tool = o[QStringLiteral("tool")].toString();
        el.color = QColor(o[QStringLiteral("color")].toString());
        el.opacity = o[QStringLiteral("opacity")].toDouble(1.0);
        el.width = o[QStringLiteral("width")].toDouble(4.0);
        el.filled = o[QStringLiteral("filled")].toBool(false);
        el.fontSize = o[QStringLiteral("fontSize")].toInt(22);
        el.text = o[QStringLiteral("text")].toString();
        const QString b64 = o[QStringLiteral("imageB64")].toString();
        if (!b64.isEmpty()) el.image.loadFromData(QByteArray::fromBase64(b64.toLatin1()));
        for (const QJsonValue& pv : o[QStringLiteral("points")].toArray()) {
            const QJsonObject po = pv.toObject();
            el.points.emplace_back(po[QStringLiteral("x")].toDouble(), po[QStringLiteral("y")].toDouble());
        }
        m_elements.push_back(el);
    }
    m_selectedId.clear();
    m_redoStack.clear();
    update();
    emit stateChanged();
    return true;
}

bool MxSketchCanvasItem::duplicateSavedSketch(const QString& path) {
    if (!loadSketchPage(path)) return false;
    m_activePageId = QStringLiteral("pg-") + QString::number(QDateTime::currentMSecsSinceEpoch());
    m_activePageTitle += QStringLiteral(" (Kopie)");
    saveToHeimat();
    return true;
}

bool MxSketchCanvasItem::deleteSavedSketch(const QString& filePath) {
    QFileInfo fi(filePath);
    const QString jf = fi.absolutePath() + QLatin1Char('/') + fi.completeBaseName() + QStringLiteral(".mxsketch.json");
    QFile::remove(jf);
    const bool ok = QFile::remove(filePath);
    emit stateChanged();
    return ok;
}

} // namespace mx
