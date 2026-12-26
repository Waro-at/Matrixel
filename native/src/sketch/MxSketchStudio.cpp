#include "MxSketchStudio.hpp"

#include <QDateTime>
#include <QPainterPath>
#include <QUuid>
#include <algorithm>
#include <cmath>

namespace mx {

MxSketchCanvasItem::MxSketchCanvasItem(QQuickItem* parent)
    : QQuickPaintedItem(parent) {
    setAntialiasing(true);
    setRenderTarget(QQuickPaintedItem::FramebufferObject);
    m_activePageId = QStringLiteral("pg-") + QString::number(QDateTime::currentMSecsSinceEpoch());
    m_holdSnapTimer.setSingleShot(true);
    m_holdSnapTimer.setInterval(410);
    connect(&m_holdSnapTimer, &QTimer::timeout, this, &MxSketchCanvasItem::tryHoldShapeSnap);
}

void MxSketchCanvasItem::setStudioMode(const QString& m) {
    const QString clean = m.trimmed().isEmpty() ? QStringLiteral("kritzel") : m.trimmed();
    if (m_studioMode == clean) return;
    m_studioMode = clean;
    if (clean == QStringLiteral("technik")) {
        m_paperColor = QColor(QStringLiteral("#0D243C"));
        m_paperStyle = QStringLiteral("grid");
        m_strokeColor = QColor(QStringLiteral("#38BDF8"));
    } else if (clean == QStringLiteral("philosoph")) {
        m_paperColor = QColor(QStringLiteral("#FAF6EE"));
        m_paperStyle = QStringLiteral("dots");
        m_strokeColor = QColor(QStringLiteral("#1E293B"));
    } else if (clean == QStringLiteral("kind")) {
        m_paperColor = QColor(QStringLiteral("#FFFDF7"));
        m_paperStyle = QStringLiteral("blank");
        m_strokeWidth = std::max<qreal>(6.0, m_strokeWidth);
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
    emit stateChanged();
}
void MxSketchCanvasItem::setActiveTool(const QString& t) {
    if (m_activeTool == t) return;
    m_activeTool = t;
    if (t != QStringLiteral("crop")) m_cropRect = QRectF();
    update();
    emit stateChanged();
}
void MxSketchCanvasItem::setStrokeColor(const QColor& c) {
    if (!c.isValid() || m_strokeColor == c) return;
    m_strokeColor = c;
    emit stateChanged();
}
void MxSketchCanvasItem::setStrokeOpacity(qreal o) {
    const qreal cl = std::clamp(o, 0.08, 1.0);
    if (qFuzzyCompare(m_strokeOpacity, cl)) return;
    m_strokeOpacity = cl;
    emit stateChanged();
}
void MxSketchCanvasItem::setStrokeWidth(qreal w) {
    const qreal cl = std::clamp(w, 1.0, 48.0);
    if (qFuzzyCompare(m_strokeWidth, cl)) return;
    m_strokeWidth = cl;
    emit stateChanged();
}
void MxSketchCanvasItem::setShapeFilled(bool f) {
    if (m_shapeFilled == f) return;
    m_shapeFilled = f;
    emit stateChanged();
}
void MxSketchCanvasItem::setPaperColor(const QColor& c) {
    if (!c.isValid() || m_paperColor == c) return;
    m_paperColor = c;
    update();
    emit stateChanged();
}
void MxSketchCanvasItem::setActiveLayer(int idx) {
    const int cl = std::clamp(idx, 0, 2);
    if (m_activeLayer == cl) return;
    m_activeLayer = cl;
    emit stateChanged();
}
void MxSketchCanvasItem::setLayer0Visible(bool v) { m_layerVisible[0] = v; update(); emit stateChanged(); }
void MxSketchCanvasItem::setLayer1Visible(bool v) { m_layerVisible[1] = v; update(); emit stateChanged(); }
void MxSketchCanvasItem::setLayer2Visible(bool v) { m_layerVisible[2] = v; update(); emit stateChanged(); }
void MxSketchCanvasItem::setActiveFolder(const QString& f) {
    if (f.trimmed().isEmpty() || m_activeFolder == f.trimmed()) return;
    m_activeFolder = f.trimmed();
    emit stateChanged();
}
void MxSketchCanvasItem::setActivePageTitle(const QString& t) {
    if (t.trimmed().isEmpty() || m_activePageTitle == t.trimmed()) return;
    m_activePageTitle = t.trimmed();
    emit stateChanged();
}

QPointF MxSketchCanvasItem::snapPoint(qreal x, qreal y) const {
    if (m_snapGrid && m_activeTool != QStringLiteral("pen") && m_activeTool != QStringLiteral("eraser")) {
        return QPointF(std::round(x / 24.0) * 24.0, std::round(y / 24.0) * 24.0);
    }
    return QPointF(x, y);
}

QPointF MxSketchCanvasItem::snapAngle(const QPointF& a, const QPointF& b) const {
    const qreal dx = b.x() - a.x();
    const qreal dy = b.y() - a.y();
    const qreal dist = std::hypot(dx, dy);
    if (dist < 2.0) return b;
    const qreal step = M_PI / 4.0; // 45 Grad Rasterung (0, 45, 90, 135, 180...)
    const qreal snapped = std::round(std::atan2(dy, dx) / step) * step;
    return QPointF(a.x() + std::cos(snapped) * dist, a.y() + std::sin(snapped) * dist);
}

void MxSketchCanvasItem::tryHoldShapeSnap() {
    if (!m_drawing || m_draft.tool != QStringLiteral("pen") || m_draft.points.size() < 12) return;
    const auto& pts = m_draft.points;
    qreal minX = pts[0].x(), maxX = pts[0].x(), minY = pts[0].y(), maxY = pts[0].y(), pathLen = 0.0;
    for (size_t i = 0; i < pts.size(); ++i) {
        minX = std::min(minX, pts[i].x()); maxX = std::max(maxX, pts[i].x());
        minY = std::min(minY, pts[i].y()); maxY = std::max(maxY, pts[i].y());
        if (i > 0) pathLen += std::hypot(pts[i].x() - pts[i - 1].x(), pts[i].y() - pts[i - 1].y());
    }
    const qreal bw = maxX - minX, bh = maxY - minY, diag = std::hypot(bw, bh);
    if (diag < 28.0) return;
    const qreal direct = std::hypot(pts.back().x() - pts.front().x(), pts.back().y() - pts.front().y());
    if (direct / std::max(1.0, pathLen) > 0.88) {
        m_draft.tool = QStringLiteral("line");
        m_draft.points = {pts.front(), pts.back()};
        update();
        return;
    }
    if (direct < diag * 0.35 && bw > 22.0 && bh > 22.0) {
        const qreal cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
        const qreal rx = bw * 0.5, ry = bh * 0.5;
        qreal err = 0.0;
        for (const auto& p : pts) err += std::abs(std::hypot((p.x() - cx) / rx, (p.y() - cy) / ry) - 1.0);
        m_draft.tool = (err / pts.size() < 0.23) ? QStringLiteral("circle") : QStringLiteral("rect");
        m_draft.points = {QPointF(minX, minY), QPointF(maxX, maxY)};
        update();
    }
}

void MxSketchCanvasItem::beginPointer(qreal x, qreal y, bool /*shiftHeld*/) {
    const QPointF raw(x, y);
    m_holdSnapTimer.stop();

    if (m_activeTool == QStringLiteral("pipette")) {
        const QColor c = pickColorAt(x, y);
        if (c.isValid()) {
            m_strokeColor = c;
            m_activeTool = QStringLiteral("pen");
            emit colorPicked(c);
            emit stateChanged();
        }
        return;
    }

    if (!m_selectedId.isEmpty()) {
        for (int i = 0; i < static_cast<int>(m_elements.size()); ++i) {
            if (m_elements[i].id == m_selectedId) {
                const QRectF b = elementBounds(m_elements[i]);
                const int h = hitTestHandle(b, raw);
                if (h >= 0) {
                    m_movingIdx = i;
                    m_resizeHandle = h;
                    m_dragStart = raw;
                    m_origBox = b;
                    return;
                }
            }
        }
    }

    if (m_activeTool == QStringLiteral("crop")) {
        m_cropping = true;
        m_cropStart = raw;
        m_cropRect = QRectF(raw, QSizeF(1, 1));
        m_selectedId.clear();
        update();
        emit stateChanged();
        return;
    }

    if (m_activeTool == QStringLiteral("select") || m_activeTool == QStringLiteral("text") || m_activeTool == QStringLiteral("card")) {
        const int hit = hitTestElement(raw);
        if (hit >= 0) {
            const auto& el = m_elements[hit];
            if ((m_activeTool == QStringLiteral("text") || m_activeTool == QStringLiteral("card")) &&
                (el.tool == QStringLiteral("text") || el.tool == QStringLiteral("card"))) {
                emit textEditRequested(el.points[0].x(), el.points[0].y(), el.text, el.fontSize, el.tool == QStringLiteral("card"), el.id);
                return;
            }
            if (m_activeTool == QStringLiteral("select")) {
                m_selectedId = el.id;
                m_movingIdx = hit;
                m_resizeHandle = -1;
                m_dragStart = raw;
                m_origPoints = el.points;
                update();
                emit stateChanged();
                return;
            }
        }
        if (m_activeTool == QStringLiteral("select")) {
            m_selectedId.clear();
            update();
            emit stateChanged();
            return;
        }
        // Neues Text- oder Gedanken-Kärtchen anlegen
        emit textEditRequested(x, y, QString(), 22, m_activeTool == QStringLiteral("card"), QString());
        return;
    }

    m_selectedId.clear();
    const QPointF pt = snapPoint(x, y);

    if (m_activeTool == QStringLiteral("stamp")) {
        SketchElement st;
        st.id = QStringLiteral("st-") + QUuid::createUuid().toString(QUuid::Id128).left(8);
        st.layer = 2;
        st.tool = QStringLiteral("stamp");
        st.color = m_strokeColor;
        st.fontSize = (m_studioMode == QStringLiteral("kind")) ? 50 : 34;
        st.text = m_activeStamp;
        st.points = {pt};
        m_elements.push_back(st);
        m_redoStack.clear();
        update();
        emit stateChanged();
        return;
    }

    m_draft = SketchElement{};
    m_draft.id = QStringLiteral("el-") + QUuid::createUuid().toString(QUuid::Id128).left(8);
    m_draft.layer = m_activeLayer;
    m_draft.tool = m_activeTool;
    m_draft.color = m_strokeColor;
    m_draft.opacity = (m_activeTool == QStringLiteral("marker")) ? std::min(0.38, m_strokeOpacity) : m_strokeOpacity;
    m_draft.width = (m_activeTool == QStringLiteral("marker")) ? std::max(14.0, m_strokeWidth * 2.6) : m_strokeWidth;
    m_draft.filled = m_shapeFilled;
    m_draft.points = {pt};
    m_drawing = true;
    update();
}

void MxSketchCanvasItem::movePointer(qreal x, qreal y, bool shiftHeld) {
    const QPointF raw(x, y);

    if (m_cropping) {
        m_cropRect = QRectF(m_cropStart, raw).normalized();
        m_liveMeasureText = QStringLiteral("%1 × %2 px").arg(qRound(m_cropRect.width())).arg(qRound(m_cropRect.height()));
        update();
        emit stateChanged();
        return;
    }

    if (m_movingIdx >= 0 && m_movingIdx < static_cast<int>(m_elements.size())) {
        const qreal dx = raw.x() - m_dragStart.x();
        const qreal dy = raw.y() - m_dragStart.y();
        auto& el = m_elements[m_movingIdx];
        if (m_resizeHandle >= 0) {
            QRectF nb = m_origBox;
            const int h = m_resizeHandle;
            if (h == 0 || h == 6 || h == 7) nb.setLeft(std::min(nb.right() - 16.0, m_origBox.left() + dx));
            if (h == 2 || h == 3 || h == 4) nb.setRight(std::max(nb.left() + 16.0, m_origBox.right() + dx));
            if (h == 0 || h == 1 || h == 2) nb.setTop(std::min(nb.bottom() - 16.0, m_origBox.top() + dy));
            if (h == 4 || h == 5 || h == 6) nb.setBottom(std::max(nb.top() + 16.0, m_origBox.bottom() + dy));
            el.points = {nb.topLeft(), nb.bottomRight()};
        } else {
            el.points.resize(m_origPoints.size());
            for (size_t i = 0; i < m_origPoints.size(); ++i) {
                el.points[i] = QPointF(m_origPoints[i].x() + dx, m_origPoints[i].y() + dy);
            }
        }
        update();
        return;
    }

    if (!m_drawing || m_draft.points.empty()) return;
    QPointF pt = snapPoint(x, y);
    if (shiftHeld && (m_draft.tool == QStringLiteral("line") || m_draft.tool == QStringLiteral("arrow"))) {
        pt = snapAngle(m_draft.points.front(), pt);
    }

    if (m_draft.tool == QStringLiteral("pen") || m_draft.tool == QStringLiteral("marker") ||
        m_draft.tool == QStringLiteral("brush") || m_draft.tool == QStringLiteral("eraser")) {
        if (std::hypot(pt.x() - m_draft.points.back().x(), pt.y() - m_draft.points.back().y()) >= 1.8) {
            m_draft.points.push_back(pt);
        }
        if (m_draft.tool == QStringLiteral("pen") && m_draft.points.size() > 12) {
            m_holdSnapTimer.start();
        }
    } else {
        if (shiftHeld && (m_draft.tool == QStringLiteral("rect") || m_draft.tool == QStringLiteral("circle"))) {
            const qreal dx = pt.x() - m_draft.points[0].x();
            const qreal dy = pt.y() - m_draft.points[0].y();
            const qreal side = std::max(std::abs(dx), std::abs(dy));
            pt = QPointF(m_draft.points[0].x() + (dx < 0 ? -side : side),
                         m_draft.points[0].y() + (dy < 0 ? -side : side));
        }
        m_draft.points = {m_draft.points[0], pt};
        const qreal dx = pt.x() - m_draft.points[0].x();
        const qreal dy = pt.y() - m_draft.points[0].y();
        if (m_draft.tool == QStringLiteral("line") || m_draft.tool == QStringLiteral("arrow")) {
            m_liveMeasureText = QStringLiteral("%1 px · %2°")
                                    .arg(qRound(std::hypot(dx, dy)))
                                    .arg(qRound(std::atan2(dy, dx) * 180.0 / M_PI));
        } else {
            m_liveMeasureText = QStringLiteral("%1 × %2 px").arg(qRound(std::abs(dx))).arg(qRound(std::abs(dy)));
        }
        emit stateChanged();
    }
    update();
}

void MxSketchCanvasItem::endPointer() {
    m_holdSnapTimer.stop();
    if (m_cropping) {
        m_cropping = false;
        if (m_cropRect.width() < 10 || m_cropRect.height() < 10) m_cropRect = QRectF();
        m_liveMeasureText.clear();
        update();
        emit stateChanged();
        return;
    }
    if (m_movingIdx >= 0) {
        m_movingIdx = -1;
        m_resizeHandle = -1;
        saveToHeimat();
        emit stateChanged();
        return;
    }
    if (!m_drawing) return;
    m_drawing = false;
    m_liveMeasureText.clear();
    if (!m_draft.points.empty()) {
        m_elements.push_back(m_draft);
        m_redoStack.clear();
    }
    m_draft = SketchElement{};
    saveToHeimat();
    update();
    emit stateChanged();
}

void MxSketchCanvasItem::drawSingleElement(QPainter* p, const SketchElement& el, bool isDarkPaper) const {
    if (el.points.empty()) return;
    p->save();
    p->setRenderHint(QPainter::Antialiasing, true);
    p->setRenderHint(QPainter::SmoothPixmapTransform, true);

    if (el.tool == QStringLiteral("eraser")) {
        p->setCompositionMode(QPainter::CompositionMode_Clear);
        QPen ep(Qt::transparent, el.width * 3.0, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin);
        p->setPen(ep);
        QPainterPath path(el.points[0]);
        for (size_t i = 1; i < el.points.size(); ++i) path.lineTo(el.points[i]);
        p->drawPath(path);
        p->restore();
        return;
    }

    if (el.tool == QStringLiteral("fillRect") && el.points.size() >= 2) {
        p->setCompositionMode(QPainter::CompositionMode_Clear);
        p->fillRect(QRectF(el.points[0], el.points[1]).normalized(), Qt::transparent);
        p->restore();
        return;
    }

    QColor col = el.color;
    col.setAlphaF(std::clamp(el.opacity, 0.05, 1.0));
    QPen pen(col, el.width, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin);
    p->setPen(pen);
    p->setBrush(el.filled ? QBrush(col) : Qt::NoBrush);

    if (el.tool == QStringLiteral("image") && el.points.size() >= 2 && !el.image.isNull()) {
        p->drawImage(QRectF(el.points[0], el.points[1]).normalized(), el.image);
    } else if (el.tool == QStringLiteral("pen") || el.tool == QStringLiteral("marker") || el.tool == QStringLiteral("brush")) {
        if (el.tool == QStringLiteral("brush")) {
            QColor glow = col;
            glow.setAlphaF(col.alphaF() * 0.28);
            p->setPen(QPen(glow, el.width * 1.75, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin));
        }
        auto drawSmooth = [&](const QPen& usePen) {
            p->setPen(usePen);
            if (el.points.size() == 1) {
                p->setBrush(usePen.color());
                p->setPen(Qt::NoPen);
                p->drawEllipse(el.points[0], usePen.widthF() * 0.5, usePen.widthF() * 0.5);
                return;
            }
            QPainterPath path(el.points[0]);
            for (size_t i = 1; i + 1 < el.points.size(); ++i) {
                const QPointF mid((el.points[i].x() + el.points[i + 1].x()) * 0.5,
                                  (el.points[i].y() + el.points[i + 1].y()) * 0.5);
                path.quadTo(el.points[i], mid);
            }
            path.lineTo(el.points.back());
            p->setBrush(Qt::NoBrush);
            p->drawPath(path);
        };
        if (el.tool == QStringLiteral("brush")) {
            QColor glow = col; glow.setAlphaF(col.alphaF() * 0.25);
            drawSmooth(QPen(glow, el.width * 1.7, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin));
        }
        drawSmooth(pen);
    } else if (el.tool == QStringLiteral("line") && el.points.size() >= 2) {
        p->drawLine(el.points[0], el.points.back());
    } else if (el.tool == QStringLiteral("arrow") && el.points.size() >= 2) {
        const QPointF p0 = el.points[0], p1 = el.points.back();
        p->drawLine(p0, p1);
        const qreal ang = std::atan2(p1.y() - p0.y(), p1.x() - p0.x());
        const qreal hl = std::max(14.0, el.width * 3.2);
        QPolygonF head;
        head << p1
             << QPointF(p1.x() - hl * std::cos(ang - M_PI / 6.0), p1.y() - hl * std::sin(ang - M_PI / 6.0))
             << QPointF(p1.x() - hl * std::cos(ang + M_PI / 6.0), p1.y() - hl * std::sin(ang + M_PI / 6.0));
        p->setBrush(col);
        p->drawPolygon(head);
    } else if (el.tool == QStringLiteral("rect") && el.points.size() >= 2) {
        p->drawRoundedRect(QRectF(el.points[0], el.points.back()).normalized(), 3, 3);
    } else if (el.tool == QStringLiteral("circle") && el.points.size() >= 2) {
        p->drawEllipse(QRectF(el.points[0], el.points.back()).normalized());
    } else if ((el.tool == QStringLiteral("text") || el.tool == QStringLiteral("card") || el.tool == QStringLiteral("stamp")) && !el.text.isEmpty()) {
        QFont f(QStringLiteral("Sans Serif"), el.fontSize, QFont::Bold);
        f.setPixelSize(std::max(14, el.fontSize));
        p->setFont(f);
        const QRectF b = elementBounds(el);
        if (el.tool == QStringLiteral("card")) {
            p->setBrush(isDarkPaper ? QColor(30, 41, 59, 238) : QColor(255, 252, 240, 244));
            p->setPen(QPen(col, 2.0));
            p->drawRoundedRect(b, 12, 12);
        }
        p->setPen(col);
        p->drawText(b.adjusted(10, 6, -10, -6), Qt::AlignLeft | Qt::AlignVCenter | Qt::TextWordWrap, el.text);
    }
    p->restore();
}

void MxSketchCanvasItem::renderComposite(QPainter* p, const QSizeF& sz, bool includeGridAndSelection) const {
    const int w = std::max(1, qRound(sz.width()));
    const int h = std::max(1, qRound(sz.height()));
    p->fillRect(QRectF(0, 0, w, h), m_paperColor);
    const bool darkPaper = m_paperColor.lightness() < 110;

    if (includeGridAndSelection && m_paperStyle != QStringLiteral("blank")) {
        const QColor gc = darkPaper ? QColor(255, 255, 255, 34) : QColor(15, 23, 42, 28);
        p->save();
        if (m_paperStyle == QStringLiteral("dots")) {
            p->setPen(Qt::NoPen);
            p->setBrush(gc);
            for (int gx = 24; gx < w; gx += 24)
                for (int gy = 24; gy < h; gy += 24)
                    p->drawEllipse(QPointF(gx, gy), 1.3, 1.3);
        } else if (m_paperStyle == QStringLiteral("grid")) {
            p->setPen(QPen(gc, 1.0));
            for (int gx = 24; gx < w; gx += 24) p->drawLine(gx, 0, gx, h);
            for (int gy = 24; gy < h; gy += 24) p->drawLine(0, gy, w, gy);
        } else if (m_paperStyle == QStringLiteral("lined")) {
            p->setPen(QPen(gc, 1.0));
            for (int gy = 32; gy < h; gy += 32) p->drawLine(0, gy, w, gy);
        }
        p->restore();
    }

    // 3 echte transparente Ebenen rendern -> Radierer löscht NUR auf seiner Ebene!
    for (int layerIdx = 0; layerIdx < 3; ++layerIdx) {
        if (!m_layerVisible[layerIdx]) continue;
        QImage layerImg(w, h, QImage::Format_ARGB32_Premultiplied);
        layerImg.fill(Qt::transparent);
        QPainter lp(&layerImg);
        for (const auto& el : m_elements) {
            if (el.layer == layerIdx) drawSingleElement(&lp, el, darkPaper);
        }
        if (m_drawing && m_draft.layer == layerIdx) {
            drawSingleElement(&lp, m_draft, darkPaper);
        }
        lp.end();
        p->drawImage(0, 0, layerImg);
    }

    if (!includeGridAndSelection) return;

    if (!m_selectedId.isEmpty()) {
        for (const auto& el : m_elements) {
            if (el.id == m_selectedId) {
                const QRectF b = elementBounds(el);
                p->save();
                p->setPen(QPen(QColor(QStringLiteral("#0284C7")), 2.0, Qt::DashLine));
                p->setBrush(Qt::NoBrush);
                p->drawRoundedRect(b.adjusted(-4, -4, 4, 4), 6, 6);
                if (el.tool == QStringLiteral("image") || el.tool == QStringLiteral("rect") || el.tool == QStringLiteral("circle")) {
                    const QPointF pts[8] = {
                        b.topLeft(), QPointF(b.center().x(), b.top()), b.topRight(),
                        QPointF(b.right(), b.center().y()), b.bottomRight(),
                        QPointF(b.center().x(), b.bottom()), b.bottomLeft(),
                        QPointF(b.left(), b.center().y())
                    };
                    p->setPen(QPen(QColor(QStringLiteral("#0284C7")), 2.0));
                    p->setBrush(Qt::white);
                    for (const auto& hp : pts) p->drawRect(QRectF(hp.x() - 5, hp.y() - 5, 10, 10));
                }
                p->restore();
                break;
            }
        }
    }

    if (m_cropRect.width() >= 4 && m_cropRect.height() >= 4) {
        p->save();
        p->fillRect(m_cropRect, QColor(14, 165, 233, 32));
        p->setPen(QPen(QColor(QStringLiteral("#0284C7")), 2.0, Qt::DashLine));
        p->drawRect(m_cropRect);
        p->restore();
    }
}

void MxSketchCanvasItem::paint(QPainter* painter) {
    renderComposite(painter, boundingRect().size(), true);
}

} // namespace mx
