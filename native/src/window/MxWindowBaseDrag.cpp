#include "window/MxWindowBase.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include "window/MxWindowConfig.hpp"

#include <QPointer>
#include <QQuickWindow>
#include <QTimer>
#include <cmath>

namespace mx {

void MxWindowBase::triggerBeadAction(const QString& actionId) {
    if (actionId == QLatin1String("clone")) {
        if (!m_cloneEnabled) return;
        QPointer<MxWindowBase> self(this);
        const QString wid = m_windowId;
        QTimer::singleShot(0, this, [self, wid]() {
            if (!self) return;
            self->handleCloneAction();
            emit self->cloneRequested(wid);
        });
    } else if (actionId == QLatin1String("chat")) {
        if (!aiEnabled()) return;
        handleSendToAiAction();
        emit sendToAiRequested(m_windowId);
    } else if (actionId == QLatin1String("left-column") || actionId == QLatin1String("grid") || actionId == QLatin1String("right-column")) {
        if (!m_dockEnabled) return;
        QPointer<MxWindowBase> self(this);
        QTimer::singleShot(0, this, [self, actionId]() {
            if (!self) return;
            self->handleSwitchRealmAction(actionId);
            if (self) emit self->realmRequested(actionId);
        });
    } else if (actionId == QLatin1String("full-stage")) {
        if (!m_maximizeEnabled) return;
        QPointer<MxWindowBase> self(this);
        QTimer::singleShot(0, this, [self]() {
            if (!self) return;
            self->handleMaximizeAction();
            if (self) emit self->maximizeRequested();
        });
    } else if (actionId == QLatin1String("fold")) {
        if (!m_foldEnabled) return;
        QPointer<MxWindowBase> self(this);
        QTimer::singleShot(0, this, [self]() {
            if (!self) return;
            self->handleFoldAction();
            if (self) emit self->foldRequested();
        });
    } else if (actionId == QLatin1String("close")) {
        if (!m_closeEnabled) return;
        QPointer<MxWindowBase> self(this);
        QTimer::singleShot(0, this, [self]() {
            if (!self) return;
            self->handleCloseAction();
            if (self) emit self->closeRequested();
        });
    } else {
        handleExtraBeadAction(actionId);
        emit extraActionTriggered(actionId);
    }
}

void MxWindowBase::triggerPrimaryBeadMagnet() {
    if (m_maximizeVisible && m_maximizeEnabled) {
        triggerBeadAction(QStringLiteral("full-stage"));
    } else if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        const QString wid = m_windowId;
        QPointer<MxWindowBase> self(this);
        QTimer::singleShot(0, this, [self, wid]() {
            if (s_grid) s_grid->toggleMaximizeCapsule(wid);
            if (self) emit self->maximizeRequested();
        });
    } else if (m_foldVisible && m_foldEnabled) {
        triggerBeadAction(QStringLiteral("fold"));
    }
}

void MxWindowBase::triggerBeadDoubleClick() {
    if (!m_maximizeVisible && !m_gridManaged && m_foldVisible && m_foldEnabled) {
        triggerBeadAction(QStringLiteral("fold"));
    }
}

void MxWindowBase::beginSceneDrag(qreal sceneX, qreal sceneY) {
    if (!m_dragEnabled) return;
    if (m_gridManaged && s_grid && !s_grid->draggingInstanceId().isEmpty()
        && s_grid->draggingInstanceId() != m_windowId) {
        return;
    }
    m_pressScene = QPointF(sceneX, sceneY);
    if (m_dragOffsetX != 0.0 || m_dragOffsetY != 0.0) {
        m_dragOffsetX = 0.0;
        m_dragOffsetY = 0.0;
        emit dragOffsetChanged();
    }
    m_pointerPressed = true;
    m_dragStarted = false;
}

void MxWindowBase::updateSceneDrag(qreal sceneX, qreal sceneY) {
    if (!m_pointerPressed || !m_dragEnabled) return;
    const int thresh = s_cfg ? s_cfg->dragThresholdPx() : 6;
    const qreal dx = sceneX - m_pressScene.x();
    const qreal dy = sceneY - m_pressScene.y();
    if (!m_dragStarted) {
        if (std::hypot(dx, dy) < thresh) return;
        m_dragStarted = true;
        if (m_gridManaged && s_grid && m_stageSpaceItem && !m_windowId.isEmpty()) {
            const QPointF pt = m_stageSpaceItem->mapFromScene(QPointF(sceneX, sceneY));
            s_grid->beginWindowDrag(m_windowId, QStringLiteral("move"), pt.x(), pt.y(),
                                    m_stageSpaceItem->width(), m_stageSpaceItem->height());
        }
        emit draggingStateChanged();
    }
    if (m_dragStarted) {
        m_dragOffsetX = dx;
        m_dragOffsetY = dy;
        emit dragOffsetChanged();
        if (m_gridManaged && s_grid && m_stageSpaceItem && !m_windowId.isEmpty()) {
            const QPointF pt = m_stageSpaceItem->mapFromScene(QPointF(sceneX, sceneY));
            s_grid->updateWindowMoveDrag(pt.x(), pt.y(), m_stageSpaceItem->width(), m_stageSpaceItem->height(),
                                         m_chatDropX, m_chatDropY);
        } else if (window()) {
            const QPointF g = window()->mapToGlobal(QPointF(sceneX, sceneY));
            emit customBeadDragged(g.x(), g.y());
        }
    }
}

void MxWindowBase::beginBeadDrag(qreal localX, qreal localY, QQuickItem* sourceItem) {
    m_pressLocal = QPointF(localX, localY);
    const QPointF sc = sourceItem ? sourceItem->mapToScene(QPointF(localX, localY)) : QPointF(localX, localY);
    beginSceneDrag(sc.x(), sc.y());
}

void MxWindowBase::updateBeadDrag(qreal localX, qreal localY, QQuickItem* sourceItem) {
    if (!sourceItem) return;
    // Wichtig: mapToScene VOR dem Ändern von m_dragOffsetX/Y aufrufen -> 0 Rückkopplung, 1:1 präzise Szenenposition!
    const QPointF sc = sourceItem->mapToScene(QPointF(localX, localY));
    updateSceneDrag(sc.x(), sc.y());
}

void MxWindowBase::commitBeadDrag() {
    const bool wasPressed = m_pointerPressed;
    const bool hadDrag = m_dragStarted;
    m_pointerPressed = false;
    m_dragStarted = false;

    if (!hadDrag) {
        if (m_dragOffsetX != 0.0 || m_dragOffsetY != 0.0) {
            m_dragOffsetX = 0.0;
            m_dragOffsetY = 0.0;
            emit dragOffsetChanged();
        }
        if (wasPressed) {
            triggerPrimaryBeadMagnet();
        }
        return;
    }

    const QString wid = m_windowId;
    const bool managed = m_gridManaged;
    QPointer<MxWindowBase> self(this);
    QTimer::singleShot(0, this, [self, wid, managed]() {
        if (self) {
            self->m_dragOffsetX = 0.0;
            self->m_dragOffsetY = 0.0;
            emit self->dragOffsetChanged();
            emit self->draggingStateChanged();
        }
        if (managed && s_grid && !wid.isEmpty()) {
            s_grid->commitActiveDrag(wid);
        }
    });
}

void MxWindowBase::cancelBeadDrag() {
    m_pointerPressed = false;
    const bool hadDrag = m_dragStarted;
    m_dragStarted = false;
    if (m_dragOffsetX != 0.0 || m_dragOffsetY != 0.0) {
        m_dragOffsetX = 0.0;
        m_dragOffsetY = 0.0;
        emit dragOffsetChanged();
    }
    if (!hadDrag) return;
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) s_grid->cancelActiveDrag();
    emit draggingStateChanged();
}

} // namespace mx
