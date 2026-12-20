#include "sketch/MxSketchStudio.hpp"

#include <QDateTime>
#include <QDir>
#include <QFont>
#include <QPainterPath>
#include <QRegularExpression>
#include <cmath>

namespace mx {

MxSketchCanvasItem::MxSketchCanvasItem(QQuickItem* parent)
    : QQuickPaintedItem(parent) {
    setAntialiasing(true);
    setRenderTarget(QQuickPaintedItem::FramebufferObject);
}

void MxSketchCanvasItem::setStudioMode(const QString& m) {
    if (m_studioMode == m) return;
    m_studioMode = m;
    if (m == QStringLiteral("technik")) {
        m_paperStyle = QStringLiteral("grid");
        m_snapGrid = true;
    } else if (m == QStringLiteral("kind")) {
        m_paperStyle = QStringLiteral("blank");
        m_snapGrid = false;
        if (m_strokeWidth < 6.0) m_strokeWidth = 8.0;
    } else if (m == QStringLiteral("philosoph")) {
        m_paperStyle = QStringLiteral("dots");
        m_snapGrid = false;
    }
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::setPaperStyle(const QString& s) {
    if (m_paperStyle == s) return;
    m_paperStyle = s;
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::setSnapGrid(bool on) {
    if (m_snapGrid == on) return;
    m_snapGrid = on;
    emit stateChanged();
}

void MxSketchCanvasItem::setActiveStamp(const QString& st) {
    if (m_activeStamp == st) return;
    m_activeStamp = st;
    m_activeTool = QStringLiteral("stamp");
    emit stateChanged();
}

void MxSketchCanvasItem::setActiveTool(const QString& t) {
    if (m_activeTool == t) return;
    m_activeTool = t;
    emit stateChanged();
}

void MxSketchCanvasItem::setStrokeColor(const QColor& c) {
    if (m_strokeColor == c) return;
    m_strokeColor = c;
    emit stateChanged();
}

void MxSketchCanvasItem::setStrokeWidth(qreal w) {
    if (qFuzzyCompare(m_strokeWidth, w)) return;
    m_strokeWidth = qBound(1.0, w, 46.0);
    emit stateChanged();
}

void MxSketchCanvasItem::setPaperColor(const QColor& c) {
    if (m_paperColor == c) return;
    m_paperColor = c;
    update();
    emit stateChanged();
}

QPointF MxSketchCanvasItem::snapPoint(qreal x, qreal y) const {
    if (!m_snapGrid || m_activeTool == QStringLiteral("pen") || m_activeTool == QStringLiteral("eraser")) {
        return QPointF(x, y);
    }
    constexpr qreal step = 20.0;
    return QPointF(std::round(x / step) * step, std::round(y / step) * step);
}

void MxSketchCanvasItem::beginStroke(qreal x, qreal y) {
    const QPointF pt = snapPoint(x, y);
    SketchStroke s;
    s.tool = m_activeTool;
    s.color = m_activeTool == QStringLiteral("eraser") ? m_paperColor : m_strokeColor;
    if (m_activeTool == QStringLiteral("marker")) s.color.setAlpha(95);
    s.width = m_activeTool == QStringLiteral("marker") ? m_strokeWidth * 3.0
            : (m_activeTool == QStringLiteral("eraser") ? m_strokeWidth * 3.5 : m_strokeWidth);
    if (m_activeTool == QStringLiteral("stamp")) {
        s.stampText = m_activeStamp;
        s.width = 42.0;
    }
    s.points.push_back(pt);
    m_strokes.push_back(std::move(s));
    m_redoStack.clear();
    m_drawing = (m_activeTool != QStringLiteral("stamp"));
    m_liveMeasureText.clear();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::moveStroke(qreal x, qreal y) {
    if (!m_drawing || m_strokes.empty()) return;
    const QPointF pt = snapPoint(x, y);
    auto& cur = m_strokes.back();
    const bool twoPointShape = (cur.tool == QStringLiteral("line")
        || cur.tool == QStringLiteral("rect")
        || cur.tool == QStringLiteral("circle")
        || cur.tool == QStringLiteral("arrow"));
    if (twoPointShape) {
        if (cur.points.size() < 2) cur.points.push_back(pt);
        else cur.points.back() = pt;
        const qreal dx = pt.x() - cur.points.front().x();
        const qreal dy = pt.y() - cur.points.front().y();
        const int dist = static_cast<int>(std::round(std::hypot(dx, dy)));
        m_liveMeasureText = QStringLiteral("📏 %1 × %2 px (Länge %3 px)")
            .arg(static_cast<int>(std::abs(dx)))
            .arg(static_cast<int>(std::abs(dy)))
            .arg(dist);
        emit stateChanged();
    } else {
        cur.points.push_back(pt);
    }
    update();
}

void MxSketchCanvasItem::endStroke() {
    m_drawing = false;
    m_liveMeasureText.clear();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::placePhilosophyTemplate(const QString& kind) {
    const qreal w = qMax(360.0, width());
    const qreal h = qMax(260.0, height());
    const QColor guideCol(79, 70, 229, 195);

    auto addShape = [&](const QString& tool, QPointF a, QPointF b, const QString& label = QString()) {
        SketchStroke s;
        s.tool = tool;
        s.color = guideCol;
        s.width = 2.6;
        s.stampText = label;
        s.points = {a, b};
        m_strokes.push_back(std::move(s));
    };

    if (kind == QStringLiteral("polarity")) {
        addShape(QStringLiteral("circle"), QPointF(w * 0.14, h * 0.28), QPointF(w * 0.42, h * 0.72));
        addShape(QStringLiteral("circle"), QPointF(w * 0.58, h * 0.28), QPointF(w * 0.86, h * 0.72));
        addShape(QStringLiteral("arrow"),  QPointF(w * 0.43, h * 0.50), QPointF(w * 0.57, h * 0.50));
        addShape(QStringLiteral("stamp"),  QPointF(w * 0.28, h * 0.22), QPointF(), QStringLiteral("Pol A"));
        addShape(QStringLiteral("stamp"),  QPointF(w * 0.72, h * 0.22), QPointF(), QStringLiteral("Pol B"));
    } else if (kind == QStringLiteral("triad")) {
        const QPointF top(w * 0.50, h * 0.20);
        const QPointF bl(w * 0.24, h * 0.76);
        const QPointF br(w * 0.76, h * 0.76);
        addShape(QStringLiteral("line"), top, bl);
        addShape(QStringLiteral("line"), bl, br);
        addShape(QStringLiteral("line"), br, top);
        addShape(QStringLiteral("stamp"), QPointF(top.x(), top.y() - 18), QPointF(), QStringLiteral("Synthese"));
        addShape(QStringLiteral("stamp"), QPointF(bl.x(), bl.y() + 24),   QPointF(), QStringLiteral("These"));
        addShape(QStringLiteral("stamp"), QPointF(br.x(), br.y() + 24),   QPointF(), QStringLiteral("Antithese"));
    } else {
        addShape(QStringLiteral("rect"),  QPointF(w * 0.10, h * 0.36), QPointF(w * 0.34, h * 0.64));
        addShape(QStringLiteral("arrow"), QPointF(w * 0.36, h * 0.50), QPointF(w * 0.62, h * 0.50));
        addShape(QStringLiteral("circle"),QPointF(w * 0.64, h * 0.32), QPointF(w * 0.90, h * 0.68));
        addShape(QStringLiteral("stamp"), QPointF(w * 0.22, h * 0.30), QPointF(), QStringLiteral("🌱 Ursprung"));
        addShape(QStringLiteral("stamp"), QPointF(w * 0.77, h * 0.26), QPointF(), QStringLiteral("🌸 Frucht"));
    }
    m_redoStack.clear();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::undo() {
    if (m_strokes.empty()) return;
    m_redoStack.push_back(std::move(m_strokes.back()));
    m_strokes.pop_back();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::redo() {
    if (m_redoStack.empty()) return;
    m_strokes.push_back(std::move(m_redoStack.back()));
    m_redoStack.pop_back();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::clearCanvas() {
    m_strokes.clear();
    m_redoStack.clear();
    m_bgImage = QImage();
    update();
    emit stateChanged();
}

bool MxSketchCanvasItem::loadBackgroundImage(const QString& filePath) {
    QImage img(filePath);
    if (img.isNull()) return false;
    m_bgImage = img;
    update();
    emit stateChanged();
    return true;
}

void MxSketchCanvasItem::renderScene(QPainter* p, const QSizeF& targetSize) const {
    p->setRenderHint(QPainter::Antialiasing, true);
    p->setRenderHint(QPainter::SmoothPixmapTransform, true);
    p->fillRect(QRectF(QPointF(0, 0), targetSize), m_paperColor);

    if (m_paperStyle == QStringLiteral("dots")) {
        p->setPen(QPen(QColor(128, 138, 150, 55), 1.4));
        for (qreal gx = 24; gx < targetSize.width(); gx += 26)
            for (qreal gy = 24; gy < targetSize.height(); gy += 26)
                p->drawPoint(QPointF(gx, gy));
    } else if (m_paperStyle == QStringLiteral("grid")) {
        p->setPen(QPen(QColor(59, 130, 246, 38), 1.0));
        for (qreal gx = 20; gx < targetSize.width(); gx += 20)
            p->drawLine(QPointF(gx, 0), QPointF(gx, targetSize.height()));
        for (qreal gy = 20; gy < targetSize.height(); gy += 20)
            p->drawLine(QPointF(0, gy), QPointF(targetSize.width(), gy));
    } else if (m_paperStyle == QStringLiteral("lined")) {
        p->setPen(QPen(QColor(100, 116, 139, 48), 1.0));
        for (qreal gy = 32; gy < targetSize.height(); gy += 28)
            p->drawLine(QPointF(18, gy), QPointF(targetSize.width() - 18, gy));
    }

    if (!m_bgImage.isNull()) {
        const QImage scaled = m_bgImage.scaled(targetSize.toSize(), Qt::KeepAspectRatio, Qt::SmoothTransformation);
        const QPointF pos((targetSize.width() - scaled.width()) * 0.5, (targetSize.height() - scaled.height()) * 0.5);
        p->drawImage(pos, scaled);
    }

    for (const auto& s : m_strokes) {
        if (s.points.empty()) continue;
        if (s.tool == QStringLiteral("stamp")) {
            QFont f = p->font();
            const bool isEmoji = s.stampText.size() <= 4;
            f.setPixelSize(isEmoji ? 38 : 15);
            f.setBold(!isEmoji);
            p->setFont(f);
            p->setPen(isEmoji ? QColor(15, 23, 42) : s.color);
            const QRectF box(s.points.front().x() - 90, s.points.front().y() - 26, 180, 52);
            p->drawText(box, Qt::AlignCenter, s.stampText);
            continue;
        }

        QColor drawCol = (s.tool == QStringLiteral("eraser")) ? m_paperColor : s.color;
        QPen pen(drawCol, s.width, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin);
        p->setPen(pen);
        p->setBrush(Qt::NoBrush);

        if (s.tool == QStringLiteral("line") && s.points.size() >= 2) {
            p->drawLine(s.points.front(), s.points.back());
        } else if (s.tool == QStringLiteral("arrow") && s.points.size() >= 2) {
            const QPointF a = s.points.front();
            const QPointF b = s.points.back();
            p->drawLine(a, b);
            const double ang = std::atan2(b.y() - a.y(), b.x() - a.x());
            const qreal head = 13.0;
            p->drawLine(b, QPointF(b.x() - head * std::cos(ang - 0.45), b.y() - head * std::sin(ang - 0.45)));
            p->drawLine(b, QPointF(b.x() - head * std::cos(ang + 0.45), b.y() - head * std::sin(ang + 0.45)));
        } else if (s.tool == QStringLiteral("rect") && s.points.size() >= 2) {
            p->drawRoundedRect(QRectF(s.points.front(), s.points.back()).normalized(), 6.0, 6.0);
        } else if (s.tool == QStringLiteral("circle") && s.points.size() >= 2) {
            p->drawEllipse(QRectF(s.points.front(), s.points.back()).normalized());
        } else if (s.points.size() == 1) {
            p->drawPoint(s.points.front());
        } else {
            QPainterPath path(s.points.front());
            for (std::size_t i = 1; i < s.points.size(); ++i) {
                const QPointF mid = (s.points[i - 1] + s.points[i]) * 0.5;
                path.quadTo(s.points[i - 1], mid);
            }
            path.lineTo(s.points.back());
            p->drawPath(path);
        }
    }
}

void MxSketchCanvasItem::paint(QPainter* painter) {
    renderScene(painter, boundingRect().size());
}

QString MxSketchCanvasItem::saveToHeimat(const QString& titleHint) {
    const QSize imgSize(qMax(680, static_cast<int>(width())), qMax(440, static_cast<int>(height())));
    QImage out(imgSize, QImage::Format_ARGB32_Premultiplied);
    QPainter p(&out);
    renderScene(&p, imgSize);
    p.end();

    const QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Atelier");
    QDir().mkpath(outDir);
    QString cleanHint = titleHint.trimmed();
    cleanHint.replace(QRegularExpression(QStringLiteral("[^A-Za-z0-9_-]+")), QStringLiteral("-"));
    if (cleanHint.isEmpty()) cleanHint = QStringLiteral("blatt");

    const QString path = outDir + QStringLiteral("/") + cleanHint + QStringLiteral("-")
        + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")) + QStringLiteral(".webp");
    if (!out.save(path, "WEBP", 92)) {
        const QString pngPath = path.left(path.size() - 5) + QStringLiteral(".png");
        if (!out.save(pngPath, "PNG")) return QString();
        m_lastSavedPath = pngPath;
    } else {
        m_lastSavedPath = path;
    }
    emit stateChanged();
    return m_lastSavedPath;
}

} // namespace mx
