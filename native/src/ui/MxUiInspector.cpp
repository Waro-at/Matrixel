#include "MxUiInspector.hpp"
#include "../core/MxUmschichtungsController.hpp"
#include "../ai/MxNativeAiEngine.hpp"

#include <QCoreApplication>
#include <QCursor>
#include <QGuiApplication>
#include <QInputMethodEvent>
#include <QKeyEvent>
#include <QQuickItem>
#include <QQuickWindow>
#include <algorithm>
#include <cmath>

namespace mx {

MxUiInspector::MxUiInspector(MxUmschichtungsController* stageCtrl,
                             MxNativeAiEngine* aiEngine,
                             QObject* parent)
    : QObject(parent), m_stageCtrl(stageCtrl), m_aiEngine(aiEngine)
{
    m_flashTimer.setSingleShot(true);
    m_flashTimer.setInterval(1400);
    connect(&m_flashTimer, &QTimer::timeout, this, [this]() {
        m_flashVisible = false;
        emit flashChanged();
    });

    m_loupeHoldTimer.setSingleShot(true);
    m_loupeHoldTimer.setInterval(200);
    connect(&m_loupeHoldTimer, &QTimer::timeout, this, [this]() {
        if (!m_pressing || m_pressButton != Qt::MiddleButton || m_draggingRect) return;
        m_loupeLocked = true;
    });

    m_lessHoldTimer.setSingleShot(true);
    m_lessHoldTimer.setInterval(175);
    connect(&m_lessHoldTimer, &QTimer::timeout, this, [this]() {
        if (!m_lessKeyHeld) return;
        m_lessDeferredInsert = false;
        openDolmetscherLoupe(true, false);
    });

    m_lessReleaseTimer.setSingleShot(true);
    m_lessReleaseTimer.setInterval(30);
    connect(&m_lessReleaseTimer, &QTimer::timeout, this, [this]() {
        const bool shouldTypeLess = m_lessDeferredInsert && !m_keyLoupeActive;
        m_lessKeyHeld = false;
        m_lessDeferredInsert = false;
        m_keyLoupeScanCode = 0;
        if (shouldTypeLess) {
            insertDeferredLessChar();
            return;
        }
        if (m_keyLoupeActive && !m_freehandLoupe) {
            cancelInspection();
        }
    });

    if (qApp) qApp->installEventFilter(this);
}

void MxUiInspector::setMiddleClickEnabled(bool enabled) {
    if (m_middleClickEnabled == enabled) return;
    m_middleClickEnabled = enabled;
    if (!enabled) cancelInspection();
    emit middleClickEnabledChanged();
}

void MxUiInspector::setPipetteActive(bool active) {
    if (m_pipetteActive == active) return;
    m_pipetteActive = active;
    if (active) {
        m_freehandLoupe = false;
        m_loupeActive = false;
        if (QQuickWindow* win = resolveBestWindow(m_activeWin)) {
            m_activeWin = win;
            m_cursorPos = win->mapFromGlobal(QCursor::pos());
            rebuildPointInspection(win, m_cursorPos, true);
        }
    } else if (!m_loupeActive) {
        m_nodes.clear();
        m_liveBoxes.clear();
        m_layerStack.clear();
        m_focusedSummary.clear();
        m_selectedLayerIdx = -1;
    }
    emit overlayChanged();
}

void MxUiInspector::toggleFreehandLoupe() {
    if (m_freehandLoupe || m_loupeActive || m_pipetteActive) {
        cancelInspection();
        return;
    }
    openDolmetscherLoupe(false, true);
}

void MxUiInspector::cancelInspection() {
    m_loupeHoldTimer.stop();
    m_lessHoldTimer.stop();
    m_lessReleaseTimer.stop();
    m_pressing = false;
    m_draggingRect = false;
    m_loupeActive = false;
    m_loupeLocked = false;
    m_keyLoupeActive = false;
    m_freehandLoupe = false;
    m_lessKeyHeld = false;
    m_lessDeferredInsert = false;
    m_lessEditorItem = nullptr;
    m_lastPickedLeaf = nullptr;
    m_keyLoupeScanCode = 0;
    m_instantCtrlCommit = false;
    m_pipetteActive = false;
    m_nodes.clear();
    m_liveBoxes.clear();
    m_layerStack.clear();
    m_focusedSummary.clear();
    m_selectedLayerIdx = -1;
    emit overlayChanged();
}

void MxUiInspector::openDolmetscherLoupe(bool viaKey, bool freehand) {
    QQuickWindow* win = resolveBestWindow(m_activeWin);
    if (!win) return;
    m_activeWin = win;
    m_pipetteActive = false;
    m_draggingRect = false;
    m_keyLoupeActive = viaKey;
    m_freehandLoupe = freehand;
    m_loupeActive = true;
    m_loupeLocked = true;

    const QPointF mapped = win->mapFromGlobal(QCursor::pos());
    if (mapped.x() >= 0.0 && mapped.y() >= 0.0 && mapped.x() <= win->width() && mapped.y() <= win->height()) {
        m_cursorPos = mapped;
    }
    rebuildPointInspection(win, m_cursorPos, true);
}

void MxUiInspector::insertDeferredLessChar() {
    QQuickWindow* win = resolveBestWindow(m_activeWin);
    QQuickItem* target = m_lessEditorItem ? m_lessEditorItem.data() : (win ? win->activeFocusItem() : nullptr);
    m_lessEditorItem = nullptr;
    if (!target) return;

    m_sendingCleanupKey = true;
    QInputMethodEvent ev;
    ev.setCommitString(QStringLiteral("<"));
    QCoreApplication::sendEvent(target, &ev);
    m_sendingCleanupKey = false;
}

void MxUiInspector::rebuildPointInspection(QQuickWindow* win, const QPointF& scenePt, bool resetFocusToInnermost) {
    m_nodes.clear();
    if (!win || !win->contentItem()) {
        syncVariantModels();
        return;
    }
    QQuickItem* leaf = pickDeepestItem(win->contentItem(), scenePt);
    if (!leaf) leaf = pickFallbackItem(win->contentItem(), scenePt);
    if (!leaf) {
        syncVariantModels();
        return;
    }

    std::vector<QQuickItem*> chain;
    for (QQuickItem* cur = leaf; cur && cur != win->contentItem(); cur = cur->parentItem()) {
        chain.push_back(cur);
    }
    if (chain.empty()) chain.push_back(leaf);
    std::reverse(chain.begin(), chain.end());

    const double winW = win->width();
    const double winH = win->height();
    QString prevQml;
    QRectF prevRect;
    int depth = 0;

    for (QQuickItem* it : chain) {
        const QRectF sr(it->mapToScene(QPointF(0, 0)), QSizeF(it->width(), it->height()));
        const QString cls = cleanClassName(it);

        if (it != leaf && cls == QLatin1String("Item") && !it->clip()
            && sr.width() >= winW - 4.0 && sr.height() >= winH - 4.0
            && extractReadableLabel(it).isEmpty()) {
            continue;
        }
        if (!isMeaningfulLayer(it, prevQml, prevRect) && it != leaf) continue;

        MxInspectedNode node;
        node.depth = depth++;
        node.clips = it->clip();
        node.qmlFile = qmlSourceForItem(it);
        node.typeName = cls;
        node.label = extractReadableLabel(it);
        node.sceneRect = sr;
        node.impW = it->implicitWidth();
        node.impH = it->implicitHeight();
        populateDolmetscherFields(node);

        if (!m_nodes.empty()) {
            const auto& back = m_nodes.back();
            if (back.qmlFile == node.qmlFile && back.typeName == node.typeName
                && node.label.isEmpty() && std::abs(back.sceneRect.height() - sr.height()) < 2.0) {
                continue;
            }
        }
        m_nodes.push_back(std::move(node));
        prevQml = qmlSourceForItem(it);
        prevRect = sr;
    }

    const bool sameLeaf = (leaf == m_lastPickedLeaf);
    m_lastPickedLeaf = leaf;
    const int n = static_cast<int>(m_nodes.size());
    if (n == 0) {
        m_selectedLayerIdx = -1;
    } else if ((resetFocusToInnermost && !sameLeaf) || m_selectedLayerIdx < 0 || m_selectedLayerIdx >= n) {
        m_selectedLayerIdx = n - 1;
    }

    std::vector<QRectF> rawRects;
    rawRects.reserve(m_nodes.size());
    for (const auto& nd : m_nodes) rawRects.push_back(nd.sceneRect);
    const std::vector<QRectF> onions = computeOnionRects(rawRects);

    for (int i = 0; i < n; ++i) {
        m_nodes[i].badgeNr = i + 1;
        m_nodes[i].onionRect = onions[static_cast<size_t>(i)];
        m_nodes[i].isFocused = (i == m_selectedLayerIdx);
        m_nodes[i].isSurround = (i < m_selectedLayerIdx);
        m_nodes[i].colorHex = paletteColorAt(i, m_nodes[i].isSurround);
    }
    syncVariantModels();
}

void MxUiInspector::rebuildAreaInspection(QQuickWindow* win, const QRectF& rawRect) {
    m_nodes.clear();
    m_currentDragRect = rawRect.normalized();
    if (!win || !win->contentItem() || m_currentDragRect.width() < 4.0 || m_currentDragRect.height() < 4.0) {
        syncVariantModels();
        return;
    }

    struct RawCandidate {
        QQuickItem* item {nullptr};
        QRectF rect;
        int depth {0};
        int order {0};
        int score {0};
        bool surround {false};
    };

    std::vector<RawCandidate> surrounds;
    std::vector<RawCandidate> insides;
    int orderCounter = 0;
    const QRectF sel = m_currentDragRect;
    const double selArea = std::max(1.0, sel.width() * sel.height());
    const double winW = win->width();
    const double winH = win->height();

    auto visit = [&](auto& self, QQuickItem* item, int depth, const QString& parentQml, const QRectF& parentRect) -> void {
        if (!item || !item->isVisible() || item->opacity() <= 0.01 || isIgnoredOverlayBranch(item)) return;

        const QRectF sr(item->mapToScene(QPointF(0, 0)), QSizeF(item->width(), item->height()));
        const QRectF inter = sr.intersected(sel);
        if (item->clip() && inter.isEmpty()) return;

        const QString qml = qmlSourceForItem(item);
        const QString cls = cleanClassName(item);
        const bool emptyFullscreenShell = (cls == QLatin1String("Item") && !item->clip()
                                           && sr.width() >= winW - 4.0 && sr.height() >= winH - 4.0
                                           && extractReadableLabel(item).isEmpty());

        if (item != win->contentItem() && !emptyFullscreenShell && !inter.isEmpty()
            && isMeaningfulLayer(item, parentQml, parentRect)) {

            const double itemArea = std::max(1.0, sr.width() * sr.height());
            const double interArea = inter.width() * inter.height();
            const bool isSur = (sr.contains(sel) && itemArea > selArea * 1.15)
                            || (itemArea > selArea * 2.2 && interArea >= selArea * 0.45);

            int sc = 10;
            if (!extractReadableLabel(item).isEmpty()) sc += 40;
            if (qml != parentQml) sc += 30;
            if (item->clip() || std::abs(item->implicitHeight() - item->height()) > 2.5) sc += 25;
            if (cls.contains(QLatin1String("TextArea")) || cls.contains(QLatin1String("TextField"))
                || cls.contains(QLatin1String("Button")) || cls.contains(QLatin1String("Layout"))) sc += 20;

            RawCandidate rc{item, sr, depth, orderCounter++, sc, isSur};
            if (isSur) surrounds.push_back(rc);
            else insides.push_back(rc);
        }

        const auto children = item->childItems();
        for (QQuickItem* ch : children) {
            self(self, ch, depth + 1, qml, sr);
        }
    };

    visit(visit, win->contentItem(), 0, QString(), QRectF());

    std::sort(surrounds.begin(), surrounds.end(), [](const RawCandidate& a, const RawCandidate& b) {
        return (a.rect.width() * a.rect.height()) < (b.rect.width() * b.rect.height());
    });
    if (surrounds.size() > 5) surrounds.resize(5);
    std::reverse(surrounds.begin(), surrounds.end());

    std::sort(insides.begin(), insides.end(), [](const RawCandidate& a, const RawCandidate& b) {
        if (a.score != b.score) return a.score > b.score;
        return a.depth < b.depth;
    });
    if (insides.size() > 19) insides.resize(19);
    std::sort(insides.begin(), insides.end(), [](const RawCandidate& a, const RawCandidate& b) {
        return a.order < b.order;
    });

    auto appendCandidate = [&](const RawCandidate& rc) {
        const QString qml = qmlSourceForItem(rc.item);
        const QString cls = cleanClassName(rc.item);
        const QString lbl = extractReadableLabel(rc.item);

        for (const auto& ex : m_nodes) {
            const bool sameRect = std::abs(ex.sceneRect.x() - rc.rect.x()) < 1.5
                               && std::abs(ex.sceneRect.y() - rc.rect.y()) < 1.5
                               && std::abs(ex.sceneRect.width() - rc.rect.width()) < 2.0
                               && std::abs(ex.sceneRect.height() - rc.rect.height()) < 2.0;
            if (sameRect && ex.qmlFile == qml && ex.typeName == cls && lbl.isEmpty()) return;
        }

        MxInspectedNode n;
        n.depth = rc.depth;
        n.isSurround = rc.surround;
        n.clips = rc.item->clip();
        n.qmlFile = qml;
        n.typeName = cls;
        n.label = lbl;
        n.sceneRect = rc.rect;
        n.impW = rc.item->implicitWidth();
        n.impH = rc.item->implicitHeight();
        populateDolmetscherFields(n);
        m_nodes.push_back(std::move(n));
    };

    for (const auto& s : surrounds) appendCandidate(s);
    for (const auto& in : insides) appendCandidate(in);

    std::vector<QRectF> rawRects;
    rawRects.reserve(m_nodes.size());
    for (const auto& nd : m_nodes) rawRects.push_back(nd.sceneRect);
    const std::vector<QRectF> onions = computeOnionRects(rawRects);

    int colorIdx = 0;
    for (size_t i = 0; i < m_nodes.size(); ++i) {
        m_nodes[i].badgeNr = static_cast<int>(i) + 1;
        m_nodes[i].onionRect = onions[i];
        m_nodes[i].isFocused = false;
        m_nodes[i].colorHex = paletteColorAt(colorIdx++, m_nodes[i].isSurround);
    }
    m_selectedLayerIdx = m_nodes.empty() ? -1 : static_cast<int>(m_nodes.size()) - 1;
    syncVariantModels();
}

void MxUiInspector::stepSelectedLayer(int delta) {
    if (m_nodes.empty()) return;
    const int n = static_cast<int>(m_nodes.size());
    const int next = std::clamp(m_selectedLayerIdx + delta, 0, n - 1);
    if (next == m_selectedLayerIdx) return;
    m_selectedLayerIdx = next;
    for (int i = 0; i < n; ++i) {
        m_nodes[i].isFocused = (i == m_selectedLayerIdx);
        m_nodes[i].isSurround = (i < m_selectedLayerIdx);
        m_nodes[i].colorHex = paletteColorAt(i, m_nodes[i].isSurround);
    }
    syncVariantModels();
}

} // namespace mx
