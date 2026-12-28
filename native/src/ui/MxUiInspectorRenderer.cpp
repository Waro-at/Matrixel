#include "MxUiInspector.hpp"
#include "../core/MxUmschichtungsController.hpp"
#include "../ai/MxNativeAiEngine.hpp"

#include <QColor>
#include <QDateTime>
#include <QDir>
#include <QFont>
#include <QFontMetrics>
#include <QPainter>
#include <QPen>
#include <QQuickItem>
#include <QQuickItemGrabResult>
#include <QQuickWindow>
#include <QSharedPointer>
#include <QTimer>
#include <algorithm>
#include <cmath>
#include <memory>

namespace mx {

QString MxUiInspector::renderAnnotatedScreenshot(const QImage& fullGrab,
                                                 const QSize& winLogicalSize,
                                                 const std::vector<MxInspectedNode>& nodes,
                                                 int selectedLayerIdx,
                                                 bool isArea,
                                                 const QRectF& areaRect) {
    if (fullGrab.isNull() || nodes.empty() || winLogicalSize.width() <= 0 || winLogicalSize.height() <= 0) {
        return {};
    }

    const double dpr = std::max(1.0, static_cast<double>(fullGrab.width()) / std::max(1, winLogicalSize.width()));
    const QRectF winLogical(0.0, 0.0, winLogicalSize.width(), winLogicalSize.height());

    QRectF focusBounds;
    if (isArea && areaRect.width() >= 4.0) {
        focusBounds = areaRect.normalized();
    } else if (selectedLayerIdx >= 0 && selectedLayerIdx < static_cast<int>(nodes.size())) {
        focusBounds = nodes[static_cast<size_t>(selectedLayerIdx)].sceneRect;
    } else {
        focusBounds = nodes.back().sceneRect;
    }

    const double maxSurroundExtraW = isArea ? 340.0 : 780.0;
    const double maxSurroundExtraH = isArea ? 240.0 : 340.0;
    for (const auto& n : nodes) {
        if (!n.isSurround) {
            focusBounds = focusBounds.united(n.sceneRect);
        } else if (n.sceneRect.width() <= focusBounds.width() + maxSurroundExtraW
                   && n.sceneRect.height() <= focusBounds.height() + maxSurroundExtraH) {
            focusBounds = focusBounds.united(n.sceneRect);
        }
    }

    QRectF cropLogical = focusBounds.adjusted(-72.0, -72.0, 72.0, 72.0).intersected(winLogical);
    if (cropLogical.width() < 32.0 || cropLogical.height() < 32.0) cropLogical = winLogical;

    const QRect srcPx(
        static_cast<int>(std::floor(cropLogical.x() * dpr)),
        static_cast<int>(std::floor(cropLogical.y() * dpr)),
        std::max(1, static_cast<int>(std::round(cropLogical.width() * dpr))),
        std::max(1, static_cast<int>(std::round(cropLogical.height() * dpr)))
    );
    const QImage cropped = fullGrab.copy(srcPx.intersected(fullGrab.rect()))
                                   .scaled(static_cast<int>(std::round(cropLogical.width())),
                                           static_cast<int>(std::round(cropLogical.height())),
                                           Qt::IgnoreAspectRatio, Qt::SmoothTransformation);

    const int outW = std::max(600, cropped.width());
    const int cols = (outW >= 720 && nodes.size() >= 4) ? 2 : 1;
    const int rows = static_cast<int>((nodes.size() + static_cast<size_t>(cols) - 1) / static_cast<size_t>(cols));
    const int rowH = 20;
    const int legendHeaderH = 28;
    const int legendPad = 10;
    const int legendH = legendHeaderH + rows * rowH + legendPad * 2;
    const int imgOffsetX = (outW - cropped.width()) / 2;

    QImage canvas(outW, cropped.height() + legendH, QImage::Format_ARGB32_Premultiplied);
    canvas.fill(QColor(QStringLiteral("#0b101b")));

    QPainter p(&canvas);
    p.setRenderHint(QPainter::Antialiasing, true);
    p.setRenderHint(QPainter::TextAntialiasing, true);
    p.drawImage(imgOffsetX, 0, cropped);

    auto toCanvasRect = [&](const QRectF& sceneR) -> QRectF {
        return QRectF(sceneR.x() - cropLogical.x() + imgOffsetX,
                      sceneR.y() - cropLogical.y(),
                      sceneR.width(),
                      sceneR.height());
    };

    if (isArea && areaRect.width() >= 4.0) {
        QPen lassoPen(QColor(255, 255, 255, 195), 1.4, Qt::DashDotLine);
        p.setPen(lassoPen);
        p.setBrush(Qt::NoBrush);
        p.drawRect(toCanvasRect(areaRect.normalized()));
    }

    QFont badgeFont(QStringLiteral("Sans Serif"), 8, QFont::Bold);
    QFontMetrics fmBadge(badgeFont);
    const QRectF uiAreaRect(imgOffsetX, 0, cropped.width(), cropped.height());

    std::vector<QRectF> rawSceneRects;
    rawSceneRects.reserve(nodes.size());
    bool hasPrecomputedOnions = true;
    for (const auto& n : nodes) {
        rawSceneRects.push_back(n.sceneRect);
        if (n.onionRect.width() < 1.0) hasPrecomputedOnions = false;
    }
    const std::vector<QRectF> fallbackOnions = hasPrecomputedOnions
        ? std::vector<QRectF>()
        : computeOnionRects(rawSceneRects);

    std::vector<QRectF> canvasOnionRects;
    std::vector<QSizeF> badgeSizes;
    canvasOnionRects.reserve(nodes.size());
    badgeSizes.reserve(nodes.size());

    // PASS 1 (Zwiebelschalen-Ebene): Alle farbigen Zwiebel-Rahmen + zarte Tönung von außen nach innen
    for (size_t i = 0; i < nodes.size(); ++i) {
        const auto& n = nodes[i];
        const QColor col(n.colorHex);
        const QRectF srcOnion = hasPrecomputedOnions ? n.onionRect : fallbackOnions[i];
        const QRectF r = toCanvasRect(srcOnion).intersected(uiAreaRect.adjusted(1.5, 1.5, -1.5, -1.5));
        const QString tag = QStringLiteral("#%1").arg(n.badgeNr);
        const int bw = std::max(21, fmBadge.horizontalAdvance(tag) + 9);
        const int bh = 16;

        if (r.width() < 2.0 || r.height() < 2.0) {
            canvasOnionRects.emplace_back(0.0, 0.0, 0.0, 0.0);
            badgeSizes.emplace_back(bw, bh);
            continue;
        }

        canvasOnionRects.push_back(r);
        badgeSizes.emplace_back(bw, bh);

        const double lineW = n.isFocused ? 2.6 : (n.isSurround ? 1.5 : 1.9);
        const Qt::PenStyle penStyle = n.isSurround ? Qt::DashLine : Qt::SolidLine;

        // Dezenter dunkler Kontrastsaum unter der Farblinie (macht helle Farben auch auf hellen Designs scharf)
        p.setPen(QPen(QColor(6, 10, 17, 155), lineW + 1.3, penStyle));
        p.setBrush(Qt::NoBrush);
        p.drawRoundedRect(r, 3.0, 3.0);

        const double area = r.width() * r.height();
        const int fillAlpha = n.isFocused ? 38 : ((!n.isSurround && area < 85000.0) ? 18 : 0);
        p.setPen(QPen(col, lineW, penStyle));
        p.setBrush(fillAlpha > 0 ? QBrush(QColor(col.red(), col.green(), col.blue(), fillAlpha)) : Qt::NoBrush);
        p.drawRoundedRect(r, 3.0, 3.0);
    }

    // PASS 2a (Verbindungs-Stiele für versetzte / außerhalb kleiner Knöpfe sitzende Schilder)
    const std::vector<QRectF> placedBadges = computeBadgePlacements(canvasOnionRects, badgeSizes, uiAreaRect);
    for (size_t i = 0; i < nodes.size(); ++i) {
        const QRectF& badgeR = placedBadges[i];
        const QRectF& boxR = canvasOnionRects[i];
        if (badgeR.width() < 2.0 || boxR.width() < 2.0) continue;
        if (boxR.adjusted(-1.0, -1.0, 1.0, 1.0).intersects(badgeR)) continue;

        const QColor col(nodes[i].colorHex);
        const QPointF bc = badgeR.center();
        const QPointF anchor(std::clamp(bc.x(), boxR.left(), boxR.right()),
                             std::clamp(bc.y(), boxR.top(), boxR.bottom()));

        p.setPen(QPen(QColor(6, 10, 17, 210), 3.0));
        p.drawLine(bc, anchor);
        p.setPen(QPen(col, 1.5));
        p.drawLine(bc, anchor);

        p.setPen(QPen(QColor(6, 10, 17, 230), 1.0));
        p.setBrush(col);
        p.drawEllipse(anchor, 2.5, 2.5);
    }

    // PASS 2b (Alleroberste Zahlen-Ebene): Kein Rahmen und kein Stiel kann je eine Zahl übermalen
    p.setFont(badgeFont);
    for (size_t i = 0; i < nodes.size(); ++i) {
        const QRectF& badgeR = placedBadges[i];
        if (badgeR.width() < 2.0) continue;

        const auto& n = nodes[i];
        const QColor col(n.colorHex);
        const QString tag = QStringLiteral("#%1").arg(n.badgeNr);

        p.setPen(QPen(QColor(6, 10, 17, 245), 2.2));
        p.setBrush(col);
        p.drawRoundedRect(badgeR, 4.0, 4.0);

        p.setPen(QColor(QStringLiteral("#060a11")));
        p.drawText(badgeR, Qt::AlignCenter, tag);
    }

    const int legTop = cropped.height();
    p.fillRect(QRect(0, legTop, outW, legendH), QColor(QStringLiteral("#0f172a")));
    p.setPen(QPen(QColor(QStringLiteral("#334155")), 1.0));
    p.drawLine(0, legTop, outW, legTop);

    QFont hdrFont(QStringLiteral("Sans Serif"), 9, QFont::Bold);
    p.setFont(hdrFont);
    p.setPen(QColor(QStringLiteral("#38bdf8")));
    const QString hdrTitle = isArea
        ? QStringLiteral("🧅 MATRIXEL ZWIEBEL-RÖNTGEN (ÜBERSICHT %1×%2 px • %3 SCHICHTEN • ECHTE PX IN KLAMMERN)")
              .arg(static_cast<int>(std::round(areaRect.width())))
              .arg(static_cast<int>(std::round(areaRect.height())))
              .arg(nodes.size())
        : QStringLiteral("🧅 MATRIXEL ZWIEBEL-RÖNTGEN (UMFELD & %1 SCHICHTEN • ECHTE PX IN KLAMMERN)").arg(nodes.size());
    p.drawText(QRect(12, legTop + 6, outW - 24, 20), Qt::AlignVCenter | Qt::AlignLeft, hdrTitle);

    QFont rowFont(QStringLiteral("Monospace"), 8);
    p.setFont(rowFont);
    QFontMetrics fmRow(rowFont);
    const int colW = (outW - 24) / cols;

    for (size_t i = 0; i < nodes.size(); ++i) {
        const auto& n = nodes[i];
        const int c = static_cast<int>(i) % cols;
        const int rIdx = static_cast<int>(i) / cols;
        const int rx = 12 + c * colW;
        const int ry = legTop + legendHeaderH + legendPad / 2 + rIdx * rowH;

        const QColor col(n.colorHex);
        p.setPen(QPen(col, 1.0));
        p.setBrush(QColor(col.red(), col.green(), col.blue(), 48));
        const QRect pillR(rx, ry + 2, 24, 15);
        p.drawRoundedRect(pillR, 4.0, 4.0);
        p.setPen(col.lighter(130));
        p.drawText(pillR, Qt::AlignCenter, QString::number(n.badgeNr));

        const int w = static_cast<int>(std::round(n.sceneRect.width()));
        const int h = static_cast<int>(std::round(n.sceneRect.height()));
        const int ih = static_cast<int>(std::round(n.impH));
        const QString rolePrefix = n.plainRole.isEmpty() ? QString() : (n.plainRole + QStringLiteral(" · "));
        QString desc = QStringLiteral("%1%2%3 > %4")
                           .arg(n.isFocused ? QStringLiteral("★ ") : (n.isSurround ? QStringLiteral("[Umfeld] ") : QString()))
                           .arg(rolePrefix, n.qmlFile, n.typeName);
        if (!n.label.isEmpty()) desc += QStringLiteral(" ") + n.label;
        desc += QStringLiteral(" (%1×%2").arg(w).arg(h);
        if (ih > 4 && std::abs(ih - h) > 2) desc += QStringLiteral("≠imp%1").arg(ih);
        if (n.clips) desc += QStringLiteral(",clip");
        desc += QLatin1Char(')');

        p.setPen(n.isFocused ? QColor(QStringLiteral("#fef08a"))
                             : (n.isSurround ? QColor(QStringLiteral("#93c5fd")) : QColor(QStringLiteral("#e2e8f0"))));
        const QString elided = fmRow.elidedText(desc, Qt::ElideRight, colW - 34);
        p.drawText(QRect(rx + 30, ry, colW - 34, rowH), Qt::AlignVCenter | Qt::AlignLeft, elided);
    }
    p.end();

    QDir dir(QStringLiteral("/tmp/mx-xray"));
    if (!dir.exists()) dir.mkpath(QStringLiteral("."));
    const QString outPath = dir.filePath(
        QStringLiteral("mx-xray-%1.png").arg(QDateTime::currentMSecsSinceEpoch()));
    return canvas.save(outPath, "PNG") ? outPath : QString();
}

QString MxUiInspector::formatInspectionReport(const std::vector<MxInspectedNode>& nodes,
                                              const QPointF& cursorPos,
                                              bool isArea,
                                              const QRectF& areaRect,
                                              const QString& imagePath) {
    QStringList lines;
    if (isArea) {
        lines << QStringLiteral("🔬 [UI-Röntgen Fläche %1×%2 @ %3,%4 | %5 Teile%6]")
                     .arg(static_cast<int>(std::round(areaRect.width())))
                     .arg(static_cast<int>(std::round(areaRect.height())))
                     .arg(static_cast<int>(std::round(areaRect.x())))
                     .arg(static_cast<int>(std::round(areaRect.y())))
                     .arg(nodes.size())
                     .arg(imagePath.isEmpty() ? QString() : QStringLiteral(" | Bild #1..#%1 angehängt").arg(nodes.size()));
    } else {
        lines << QStringLiteral("🔬 [UI-Röntgen Pipette @ %1,%2 | %3 Ebenen von Drumherum → Drinnen%4]")
                     .arg(static_cast<int>(std::round(cursorPos.x())))
                     .arg(static_cast<int>(std::round(cursorPos.y())))
                     .arg(nodes.size())
                     .arg(imagePath.isEmpty() ? QString() : QStringLiteral(" | Bild #1..#%1 angehängt").arg(nodes.size()));
    }

    for (const auto& n : nodes) {
        const int x = static_cast<int>(std::round(n.sceneRect.x()));
        const int y = static_cast<int>(std::round(n.sceneRect.y()));
        const int w = static_cast<int>(std::round(n.sceneRect.width()));
        const int h = static_cast<int>(std::round(n.sceneRect.height()));
        const int ih = static_cast<int>(std::round(n.impH));
        const QString indent = QString(std::min(6, n.depth) * 2, QLatin1Char(' '));
        const QString roleTag = n.isFocused ? QStringLiteral("★ ")
                              : (n.isSurround ? QStringLiteral("[Drumherum] ") : QString());
        const QString plainTag = n.plainRole.isEmpty() ? QString() : QStringLiteral("(%1) ").arg(n.plainRole);
        QString extras;
        if (ih > 4 && std::abs(ih - h) > 2) extras += QStringLiteral(" | ⚠️impH=%1").arg(ih);
        if (n.clips) extras += QStringLiteral(" | clip");

        lines << QStringLiteral("%1#%2 %3%4%5 > %6%7 [%8,%9 %10×%11%12]")
                     .arg(indent)
                     .arg(n.badgeNr)
                     .arg(roleTag, plainTag, n.qmlFile, n.typeName)
                     .arg(n.label.isEmpty() ? QString() : (QStringLiteral(" ") + n.label))
                     .arg(x).arg(y).arg(w).arg(h)
                     .arg(extras);
    }
    return lines.join(QLatin1Char('\n'));
}

void MxUiInspector::commitCurrentInspection(QQuickWindow* win, bool isArea) {
    if (m_nodes.empty()) {
        cancelInspection();
        return;
    }

    const std::vector<MxInspectedNode> snapNodes = m_nodes;
    const int snapSelected = m_selectedLayerIdx;
    const QRectF snapAreaRect = m_currentDragRect;
    const QPointF snapCursor = m_cursorPos;
    const QRectF targetRect = isArea
        ? snapAreaRect
        : ((snapSelected >= 0 && snapSelected < static_cast<int>(snapNodes.size()))
               ? snapNodes[static_cast<size_t>(snapSelected)].sceneRect
               : snapNodes.back().sceneRect);

    m_suppressOverlay = true;
    cancelInspection();
    if (win) win->update();

    auto finished = std::make_shared<bool>(false);
    auto finalizeWithImage = [this, finished, snapNodes, snapSelected, snapAreaRect, snapCursor, targetRect, isArea](
                                 const QImage& img, const QSize& winSize) {
        if (*finished) return;
        *finished = true;
        m_suppressOverlay = false;
        emit overlayChanged();

        const QString pngPath = renderAnnotatedScreenshot(img, winSize, snapNodes, snapSelected, isArea, snapAreaRect);
        const QString report = formatInspectionReport(snapNodes, snapCursor, isArea, snapAreaRect, pngPath);
        if (m_stageCtrl && m_stageCtrl->chatSheetCollapsed()) {
            m_stageCtrl->setChatSheetCollapsed(false);
        }
        if (!pngPath.isEmpty() && m_aiEngine) {
            m_aiEngine->attachFileForContext(pngPath, false);
        }
        showFlash(targetRect, QStringLiteral("✓ Zwiebel-Röntgen #1..#%1 + Screenshot im Chat").arg(snapNodes.size()));
        emit snippetPicked(report);
    };

    QPointer<QQuickWindow> safeWin(win);
    QTimer::singleShot(18, this, [safeWin, finished, finalizeWithImage]() {
        if (!safeWin || !safeWin->contentItem()) {
            finalizeWithImage(QImage(), QSize());
            return;
        }
        const QSize winSize(safeWin->width(), safeWin->height());
        QSharedPointer<QQuickItemGrabResult> grab = safeWin->contentItem()->grabToImage();
        if (!grab) {
            finalizeWithImage(safeWin->grabWindow(), winSize);
            return;
        }
        QObject::connect(grab.data(), &QQuickItemGrabResult::ready, safeWin.data(), [grab, winSize, finalizeWithImage]() {
            finalizeWithImage(grab->image(), winSize);
        });
        QTimer::singleShot(280, safeWin.data(), [safeWin, winSize, finished, finalizeWithImage]() {
            if (!*finished) {
                finalizeWithImage(safeWin ? safeWin->grabWindow() : QImage(), winSize);
            }
        });
    });
}


void MxUiInspector::syncVariantModels() {
    m_liveBoxes.clear();
    m_layerStack.clear();
    m_focusedSummary.clear();

    const QRectF winBounds(0.0, 0.0,
                           m_activeWin ? std::max(320, m_activeWin->width()) : 1920,
                           m_activeWin ? std::max(240, m_activeWin->height()) : 1080);

    std::vector<QRectF> onionRects;
    std::vector<QSizeF> badgeSizes;
    onionRects.reserve(m_nodes.size());
    badgeSizes.reserve(m_nodes.size());

    for (const auto& n : m_nodes) {
        onionRects.push_back(n.onionRect.width() >= 1.0 ? n.onionRect : n.sceneRect);
        const int digits = QString::number(n.badgeNr).size() + (n.isFocused ? 1 : 0);
        badgeSizes.emplace_back(std::max(20, 10 + digits * 7), 16.0);
    }
    const std::vector<QRectF> placedBadges = computeBadgePlacements(onionRects, badgeSizes, winBounds);

    for (size_t idx = 0; idx < m_nodes.size(); ++idx) {
        const auto& n = m_nodes[idx];
        const QRectF& orct = onionRects[idx];
        const QRectF& br = placedBadges[idx];
        const int w = static_cast<int>(std::round(n.sceneRect.width()));
        const int h = static_cast<int>(std::round(n.sceneRect.height()));
        const int ih = static_cast<int>(std::round(n.impH));
        QString warn;
        if (ih > 4 && std::abs(ih - h) > 2) warn = QStringLiteral("impH=%1").arg(ih);
        if (n.clips) warn = warn.isEmpty() ? QStringLiteral("clip") : (warn + QStringLiteral(" • clip"));

        const QPointF bc = br.center();
        const double ax = std::clamp(bc.x(), orct.left(), orct.right());
        const double ay = std::clamp(bc.y(), orct.top(), orct.bottom());
        const bool hasLeader = !orct.adjusted(-1.0, -1.0, 1.0, 1.0).intersects(br);
        const double area = orct.width() * orct.height();
        const double tintAlpha = n.isFocused ? 0.16 : ((!n.isSurround && area < 85000.0) ? 0.075 : 0.0);

        QVariantMap box;
        box.insert(QStringLiteral("nr"), n.badgeNr);
        box.insert(QStringLiteral("x"), orct.x());
        box.insert(QStringLiteral("y"), orct.y());
        box.insert(QStringLiteral("w"), orct.width());
        box.insert(QStringLiteral("h"), orct.height());
        box.insert(QStringLiteral("badgeX"), br.x());
        box.insert(QStringLiteral("badgeY"), br.y());
        box.insert(QStringLiteral("badgeW"), br.width());
        box.insert(QStringLiteral("badgeH"), br.height());
        box.insert(QStringLiteral("anchorX"), ax);
        box.insert(QStringLiteral("anchorY"), ay);
        box.insert(QStringLiteral("hasLeader"), hasLeader);
        box.insert(QStringLiteral("tintAlpha"), tintAlpha);
        box.insert(QStringLiteral("color"), n.colorHex);
        box.insert(QStringLiteral("isSurround"), n.isSurround);
        box.insert(QStringLiteral("isFocused"), n.isFocused);
        m_liveBoxes.push_back(box);

        QVariantMap row;
        row.insert(QStringLiteral("nr"), n.badgeNr);
        row.insert(QStringLiteral("depth"), n.depth);
        row.insert(QStringLiteral("color"), n.colorHex);
        row.insert(QStringLiteral("isSurround"), n.isSurround);
        row.insert(QStringLiteral("isFocused"), n.isFocused);
        row.insert(QStringLiteral("plainRole"), n.plainRole);
        row.insert(QStringLiteral("plainWhere"), n.plainWhere);
        row.insert(QStringLiteral("qmlFile"), n.qmlFile);
        row.insert(QStringLiteral("typeName"), n.typeName);
        row.insert(QStringLiteral("label"), n.label);
        row.insert(QStringLiteral("sizeText"), QStringLiteral("%1×%2").arg(w).arg(h));
        row.insert(QStringLiteral("warnText"), warn);
        m_layerStack.push_back(row);
    }

    if (m_selectedLayerIdx >= 0 && m_selectedLayerIdx < static_cast<int>(m_nodes.size())) {
        const auto& fn = m_nodes[static_cast<size_t>(m_selectedLayerIdx)];
        QStringList chainParts;
        for (int p = m_selectedLayerIdx - 1; p >= 0 && chainParts.size() < 3; --p) {
            const auto& pn = m_nodes[static_cast<size_t>(p)];
            chainParts << QStringLiteral("#%1 %2").arg(pn.badgeNr).arg(pn.plainRole);
        }
        m_focusedSummary.insert(QStringLiteral("valid"), true);
        m_focusedSummary.insert(QStringLiteral("nr"), fn.badgeNr);
        m_focusedSummary.insert(QStringLiteral("total"), static_cast<int>(m_nodes.size()));
        m_focusedSummary.insert(QStringLiteral("color"), fn.colorHex);
        m_focusedSummary.insert(QStringLiteral("plainRole"), fn.plainRole);
        m_focusedSummary.insert(QStringLiteral("plainWhere"), fn.plainWhere);
        m_focusedSummary.insert(QStringLiteral("plainHint"), fn.plainHint);
        m_focusedSummary.insert(QStringLiteral("techPath"), QStringLiteral("%1 › %2").arg(fn.qmlFile, fn.typeName));
        m_focusedSummary.insert(QStringLiteral("label"), fn.label);
        m_focusedSummary.insert(QStringLiteral("sizeText"),
                                QStringLiteral("%1 × %2 px")
                                    .arg(static_cast<int>(std::round(fn.sceneRect.width())))
                                    .arg(static_cast<int>(std::round(fn.sceneRect.height()))));
        m_focusedSummary.insert(QStringLiteral("parentChain"), chainParts.join(QStringLiteral("  →  ")));
    }

    emit overlayChanged();
}

void MxUiInspector::showFlash(const QRectF& sceneRect, const QString& label) {
    m_flashRect = sceneRect;
    m_flashLabel = label;
    m_flashVisible = true;
    emit flashChanged();
    m_flashTimer.start();
}


} // namespace mx
