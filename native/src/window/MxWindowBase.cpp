#include <QPointer>
#include <QTimer>
#include "window/MxWindowBase.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include "os/MxPersonalOsAdapter.hpp"
#include "window/MxWindowConfig.hpp"

#include <QQmlComponent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QVariantMap>
#include <algorithm>
#include <cmath>

namespace mx {

OsDesktopGridEngine* MxWindowBase::s_grid = nullptr;
MxWindowConfig* MxWindowBase::s_cfg = nullptr;
MxPersonalOsAdapter* MxWindowBase::s_personal = nullptr;

void MxWindowBase::attachSystemServices(OsDesktopGridEngine* grid, MxWindowConfig* cfg, MxPersonalOsAdapter* personal) {
    s_grid = grid;
    s_cfg = cfg;
    s_personal = personal;
}

MxWindowBase::MxWindowBase(QQuickItem* parent) : QQuickItem(parent) {
    m_contentHost = new QQuickItem(this);
    m_contentHost->setClip(true);
    if (s_cfg) m_contentMargins = s_cfg->contentPadding();

    if (s_grid) {
        connect(s_grid, &OsDesktopGridEngine::dragStateChanged, this, &MxWindowBase::draggingStateChanged);
    }
    if (s_cfg) {
        connect(s_cfg, &MxWindowConfig::configChanged, this, [this]() {
            notifyCaps();
            syncChromeGeometry();
        });
    }
    if (s_personal) {
        connect(s_personal, &MxPersonalOsAdapter::profileChanged, this, [this]() {
            notifyCaps();
            syncChromeGeometry();
        });
    }
}

QQmlListProperty<QObject> MxWindowBase::windowContent() {
    return QQmlListProperty<QObject>(this, nullptr,
                                     &MxWindowBase::appendContentObj,
                                     &MxWindowBase::countContentObj,
                                     &MxWindowBase::atContentObj,
                                     &MxWindowBase::clearContentObj);
}

void MxWindowBase::appendContentObj(QQmlListProperty<QObject>* list, QObject* obj) {
    auto* self = static_cast<MxWindowBase*>(list->object);
    if (!self || !obj) return;
    self->m_declaredObjects.append(obj);
    if (auto* item = qobject_cast<QQuickItem*>(obj)) {
        item->setParentItem(self->m_contentHost);
    } else if (!obj->parent()) {
        obj->setParent(self);
    }
}

qsizetype MxWindowBase::countContentObj(QQmlListProperty<QObject>* list) {
    auto* self = static_cast<MxWindowBase*>(list->object);
    return self ? self->m_declaredObjects.size() : 0;
}

QObject* MxWindowBase::atContentObj(QQmlListProperty<QObject>* list, qsizetype index) {
    auto* self = static_cast<MxWindowBase*>(list->object);
    return (self && index >= 0 && index < self->m_declaredObjects.size()) ? self->m_declaredObjects.at(index) : nullptr;
}

void MxWindowBase::clearContentObj(QQmlListProperty<QObject>* list) {
    auto* self = static_cast<MxWindowBase*>(list->object);
    if (!self) return;
    for (QObject* obj : self->m_declaredObjects) {
        if (auto* item = qobject_cast<QQuickItem*>(obj)) item->setParentItem(nullptr);
    }
    self->m_declaredObjects.clear();
}

void MxWindowBase::componentComplete() {
    QQuickItem::componentComplete();
    ensureChromeInstantiated();
    syncChromeGeometry();
}

void MxWindowBase::ensureChromeInstantiated() {
    if (m_chromeItem) return;
    QQmlEngine* eng = qmlEngine(this);
    if (!eng) return;

    static QQmlComponent* s_chromeComp = nullptr;
    static QQmlEngine* s_compEngine = nullptr;
    if (!s_chromeComp || s_compEngine != eng) {
        delete s_chromeComp;
        s_compEngine = eng;
        s_chromeComp = new QQmlComponent(eng, QUrl(QStringLiteral("qrc:/components/MxWindowChrome.qml")), eng);
    }
    if (s_chromeComp->isError()) return;

    QQmlContext* ctx = qmlContext(this);
    QObject* rawObj = s_chromeComp->beginCreate(ctx ? ctx : eng->rootContext());
    m_chromeItem = qobject_cast<QQuickItem*>(rawObj);
    if (!m_chromeItem) {
        delete rawObj;
        return;
    }
    m_chromeItem->setParent(this);
    m_chromeItem->setParentItem(this);
    m_chromeItem->setProperty("winRoot", QVariant::fromValue(static_cast<QObject*>(this)));
    s_chromeComp->completeCreate();

    m_chromeSlot = m_chromeItem->findChild<QQuickItem*>(QStringLiteral("mxWindowContentSlot"));
    if (m_chromeSlot) {
        m_contentHost->setParentItem(m_chromeSlot);
    }
}

void MxWindowBase::syncChromeGeometry() {
    const qreal w = width();
    const qreal h = height();
    if (m_chromeItem) {
        m_chromeItem->setPosition(QPointF(0.0, 0.0));
        m_chromeItem->setSize(QSizeF(w, h));
    }
    const qreal topOff = effectiveTopOffset();
    const qreal bodyH = std::max(0.0, h - topOff);
    const qreal m = std::max(0, m_contentMargins);
    if (m_chromeSlot) {
        m_contentHost->setPosition(QPointF(m, m));
        m_contentHost->setSize(QSizeF(std::max(0.0, w - m * 2.0), std::max(0.0, bodyH - m * 2.0)));
    } else {
        m_contentHost->setPosition(QPointF(m, topOff + m));
        m_contentHost->setSize(QSizeF(std::max(0.0, w - m * 2.0), std::max(0.0, bodyH - m * 2.0)));
    }
}

void MxWindowBase::notifyCaps() {
    emit capabilitiesChanged();
    emit beadLayoutChanged();
}

void MxWindowBase::geometryChange(const QRectF& newGeometry, const QRectF& oldGeometry) {
    QQuickItem::geometryChange(newGeometry, oldGeometry);
    syncChromeGeometry();
    if (std::abs(newGeometry.width() - oldGeometry.width()) >= 4.0) {
        emit beadLayoutChanged();
    }
    const bool nowNarrow = newGeometry.width() > 10.0 && newGeometry.width() < 360.0;
    if (nowNarrow != m_narrowMode) {
        m_narrowMode = nowNarrow;
        onNarrowModeChanged(m_narrowMode);
        emit narrowModeChanged();
    }
}

int MxWindowBase::effectiveBeadHeight() const {
    const int base = s_cfg ? s_cfg->beadHeight() : 25;
    const double scale = s_personal ? s_personal->iconScale() : 1.0;
    return std::max(24, static_cast<int>(std::lround(base * scale)));
}

int MxWindowBase::effectiveTopOffset() const {
    if (m_fullStageMode || m_windowRealm == QLatin1String("full-stage")) return 0;
    const int gap = s_cfg ? s_cfg->beadGap() : 4;
    return effectiveBeadHeight() + gap;
}

double MxWindowBase::effectiveEdgePillScale() const {
    return s_personal ? s_personal->edgePillScale() : 1.0;
}

bool MxWindowBase::forceShowBeadIcons() const {
    return s_personal && s_personal->alwaysShowBeadIcons();
}

void MxWindowBase::setWindowId(const QString& v) { if (m_windowId != v) { m_windowId = v; emit windowMetaChanged(); } }
void MxWindowBase::setWindowTitle(const QString& v) { if (m_windowTitle != v) { m_windowTitle = v; emit windowMetaChanged(); } }
void MxWindowBase::setWindowIconKey(const QString& v) { if (m_windowIconKey != v) { m_windowIconKey = v; emit windowMetaChanged(); } }
void MxWindowBase::setWindowIconText(const QString& v) { if (m_windowIconText != v) { m_windowIconText = v; emit windowMetaChanged(); } }
void MxWindowBase::setWindowRealm(const QString& v) {
    if (m_windowRealm != v) { m_windowRealm = v; emit windowMetaChanged(); notifyCaps(); }
}
void MxWindowBase::setSurfaceRole(const QString& v) { if (m_surfaceRole != v) { m_surfaceRole = v; emit windowMetaChanged(); } }

void MxWindowBase::setWindowPreset(const QString& presetName) {
    m_windowPreset = presetName;
    if (s_cfg && !presetName.isEmpty()) {
        const QVariantMap pm = s_cfg->presetMap(presetName);
        if (!pm.isEmpty()) {
            m_dragEnabled = pm.value(QStringLiteral("dragEnabled"), m_dragEnabled).toBool();
            m_cloneVisible = pm.value(QStringLiteral("cloneVisible"), m_cloneVisible).toBool();
            m_cloneEnabled = pm.value(QStringLiteral("cloneEnabled"), m_cloneEnabled).toBool();
            m_aiVisible = pm.value(QStringLiteral("aiVisible"), m_aiVisible).toBool();
            m_aiEnabled = pm.value(QStringLiteral("aiEnabled"), m_aiEnabled).toBool();
            m_dockVisible = pm.value(QStringLiteral("dockVisible"), m_dockVisible).toBool();
            m_dockEnabled = pm.value(QStringLiteral("dockEnabled"), m_dockEnabled).toBool();
            m_maximizeVisible = pm.value(QStringLiteral("maximizeVisible"), m_maximizeVisible).toBool();
            m_maximizeEnabled = pm.value(QStringLiteral("maximizeEnabled"), m_maximizeEnabled).toBool();
            m_foldVisible = pm.value(QStringLiteral("foldVisible"), m_foldVisible).toBool();
            m_foldEnabled = pm.value(QStringLiteral("foldEnabled"), m_foldEnabled).toBool();
            m_closeVisible = pm.value(QStringLiteral("closeVisible"), m_closeVisible).toBool();
            m_closeEnabled = pm.value(QStringLiteral("closeEnabled"), m_closeEnabled).toBool();
            m_edgePillsVisible = pm.value(QStringLiteral("edgePillsVisible"), m_edgePillsVisible).toBool();
            m_edgePillsEnabled = pm.value(QStringLiteral("edgePillsEnabled"), m_edgePillsEnabled).toBool();
        }
    }
    notifyCaps();
}

void MxWindowBase::setKiLocked(bool v) { if (m_kiLocked != v) { m_kiLocked = v; notifyCaps(); } }
void MxWindowBase::setContentMargins(int v) { if (m_contentMargins != v) { m_contentMargins = v; syncChromeGeometry(); emit chromePropsChanged(); } }
void MxWindowBase::setHighlightDropBorder(bool v) { if (m_highlightDropBorder != v) { m_highlightDropBorder = v; emit chromePropsChanged(); } }
void MxWindowBase::setBodyDragEnabled(bool v) { if (m_bodyDragEnabled != v) { m_bodyDragEnabled = v; emit chromePropsChanged(); } }

void MxWindowBase::setDragEnabled(bool v) { if (m_dragEnabled != v) { m_dragEnabled = v; notifyCaps(); } }
void MxWindowBase::setCloneVisible(bool v) { if (m_cloneVisible != v) { m_cloneVisible = v; notifyCaps(); } }
void MxWindowBase::setCloneEnabled(bool v) { if (m_cloneEnabled != v) { m_cloneEnabled = v; notifyCaps(); } }
void MxWindowBase::setAiVisible(bool v) { if (m_aiVisible != v) { m_aiVisible = v; notifyCaps(); } }
void MxWindowBase::setAiEnabled(bool v) { if (m_aiEnabled != v) { m_aiEnabled = v; notifyCaps(); } }
void MxWindowBase::setDockVisible(bool v) { if (m_dockVisible != v) { m_dockVisible = v; notifyCaps(); } }
void MxWindowBase::setDockEnabled(bool v) { if (m_dockEnabled != v) { m_dockEnabled = v; notifyCaps(); } }
void MxWindowBase::setMaximizeVisible(bool v) { if (m_maximizeVisible != v) { m_maximizeVisible = v; notifyCaps(); } }
void MxWindowBase::setMaximizeEnabled(bool v) { if (m_maximizeEnabled != v) { m_maximizeEnabled = v; notifyCaps(); } }
void MxWindowBase::setFoldVisible(bool v) { if (m_foldVisible != v) { m_foldVisible = v; notifyCaps(); } }
void MxWindowBase::setFoldEnabled(bool v) { if (m_foldEnabled != v) { m_foldEnabled = v; notifyCaps(); } }
void MxWindowBase::setCloseVisible(bool v) { if (m_closeVisible != v) { m_closeVisible = v; notifyCaps(); } }
void MxWindowBase::setCloseEnabled(bool v) { if (m_closeEnabled != v) { m_closeEnabled = v; notifyCaps(); } }
void MxWindowBase::setEdgePillsVisible(bool v) { if (m_edgePillsVisible != v) { m_edgePillsVisible = v; notifyCaps(); } }
void MxWindowBase::setEdgePillsEnabled(bool v) { if (m_edgePillsEnabled != v) { m_edgePillsEnabled = v; notifyCaps(); } }

void MxWindowBase::setFullStageMode(bool v) { if (m_fullStageMode != v) { m_fullStageMode = v; notifyCaps(); } }
void MxWindowBase::setGridManaged(bool v) { if (m_gridManaged != v) { m_gridManaged = v; notifyCaps(); } }

void MxWindowBase::setRotationProfiles(const QStringList& profiles) {
    if (m_rotationProfiles != profiles) {
        m_rotationProfiles = profiles;
        notifyCaps();
    }
}

void MxWindowBase::setExtraBeadActions(const QVariantList& list) {
    m_extraBeadActions = list;
    notifyCaps();
}

void MxWindowBase::setStageSpaceItem(QQuickItem* item) {
    if (m_stageSpaceItem != item) { m_stageSpaceItem = item; emit stageTargetChanged(); }
}
void MxWindowBase::setChatDropX(qreal v) { if (!qFuzzyCompare(m_chatDropX, v)) { m_chatDropX = v; emit stageTargetChanged(); } }
void MxWindowBase::setChatDropY(qreal v) { if (!qFuzzyCompare(m_chatDropY, v)) { m_chatDropY = v; emit stageTargetChanged(); } }

bool MxWindowBase::draggingActive() const {
    if (m_dragStarted) return true;
    return m_gridManaged && s_grid && !m_windowId.isEmpty() && s_grid->draggingInstanceId() == m_windowId;
}

QVariantList MxWindowBase::beadButtons() const {
    QVariantList out;

    auto appendExtras = [&](const QVariantList& src) {
        for (const QVariant& ev : src) {
            QVariantMap em = ev.toMap();
            if (!em.value(QStringLiteral("visible"), true).toBool()) continue;
            em.insert(QStringLiteral("enabled"), em.value(QStringLiteral("enabled"), true).toBool());
            em.insert(QStringLiteral("group"), em.value(QStringLiteral("group"), QStringLiteral("extra")).toString());
            em.insert(QStringLiteral("priority"), em.value(QStringLiteral("priority"), 60).toInt());
            out.append(em);
        }
    };
    appendExtras(virtualExtraBeadActions());
    appendExtras(m_extraBeadActions);

    auto pushBtn = [&](const QString& act, const QString& iconKey, const QString& vectorShape,
                       const QString& tipKey, bool enabled, const QString& disabledTipKey,
                       const QString& group, int priority, bool active = false, bool danger = false) {
        out.append(QVariantMap{
            {QStringLiteral("act"), act},
            {QStringLiteral("iconKey"), iconKey},
            {QStringLiteral("vectorShape"), vectorShape},
            {QStringLiteral("tipKey"), enabled ? tipKey : disabledTipKey},
            {QStringLiteral("enabled"), enabled},
            {QStringLiteral("visible"), true},
            {QStringLiteral("group"), group},
            {QStringLiteral("priority"), priority},
            {QStringLiteral("active"), active},
            {QStringLiteral("danger"), danger}
        });
    };

    if (m_cloneVisible) {
        pushBtn(QStringLiteral("clone"), QStringLiteral("windowBead.clone"), QStringLiteral("winClone"),
                QStringLiteral("window.tipClone"), m_cloneEnabled, QStringLiteral("window.tipCloneDisabled"),
                QStringLiteral("tools"), 45);
    }
    if (m_aiVisible) {
        const bool effAi = aiEnabled();
        pushBtn(QStringLiteral("chat"), QStringLiteral("windowBead.ai"), QStringLiteral("winAi"),
                QStringLiteral("window.tipSendToAi"), effAi,
                m_kiLocked ? QStringLiteral("window.tipAiLocked") : QStringLiteral("window.tipAiDisabled"),
                QStringLiteral("tools"), 55);
    }
    const bool isSideDocked = (m_windowRealm == QLatin1String("left-column")
                               || m_windowRealm == QLatin1String("right-column"));
    if (m_dockVisible) {
        if (!isSideDocked) {
            pushBtn(QStringLiteral("left-column"), QStringLiteral("windowBead.dockLeft"), QStringLiteral("winDockLeft"),
                    QStringLiteral("window.tipDockLeft"), m_dockEnabled, QStringLiteral("window.tipDockDisabled"),
                    QStringLiteral("dock"), 72, false);
        }
        if (m_windowRealm != QLatin1String("grid")) {
            pushBtn(QStringLiteral("grid"), QStringLiteral("windowBead.dockGrid"), QStringLiteral("winDockGrid"),
                    QStringLiteral("window.tipDockGrid"), m_dockEnabled, QStringLiteral("window.tipDockDisabled"),
                    QStringLiteral("dock"), 74, false);
        }
        if (!isSideDocked) {
            pushBtn(QStringLiteral("right-column"), QStringLiteral("windowBead.dockRight"), QStringLiteral("winDockRight"),
                    QStringLiteral("window.tipDockRight"), m_dockEnabled, QStringLiteral("window.tipDockDisabled"),
                    QStringLiteral("dock"), 72, false);
        }
    }
    if (m_maximizeVisible) {
        pushBtn(QStringLiteral("full-stage"), QStringLiteral("windowBead.maximize"), QStringLiteral("winMaximize"),
                QStringLiteral("window.tipMaximize"), m_maximizeEnabled, QStringLiteral("window.tipMaximizeDisabled"),
                QStringLiteral("stage"), 35, m_fullStageMode);
    }
    if (m_foldVisible) {
        const QString foldShape = (m_windowRealm == QLatin1String("left-column"))
                                  ? QStringLiteral("winFoldLeft")
                                  : ((m_windowRealm == QLatin1String("right-column"))
                                     ? QStringLiteral("winFoldRight")
                                     : QStringLiteral("winFold"));
        pushBtn(QStringLiteral("fold"), QStringLiteral("windowBead.fold"), foldShape,
                QStringLiteral("window.tipFold"), m_foldEnabled, QStringLiteral("window.tipFoldDisabled"),
                QStringLiteral("life"), 92);
    }
    if (m_closeVisible) {
        pushBtn(QStringLiteral("close"), QStringLiteral("windowBead.close"), QStringLiteral("winClose"),
                QStringLiteral("window.tipClose"), m_closeEnabled, QStringLiteral("window.tipCloseDisabled"),
                QStringLiteral("life"), 100, false, true);
    }
    return out;
}

int MxWindowBase::maxInlineSlotCount() const {
    const double scale = s_personal ? s_personal->iconScale() : 1.0;
    const int btnW = std::max(20, static_cast<int>(std::lround((s_cfg ? s_cfg->beadBtnWidth() : 21) * scale)))
                   + (s_personal ? s_personal->iconSpacingPx() : 2);
    const int minTitle = s_cfg ? s_cfg->beadTitleMinWidth() : 96;
    const int avail = static_cast<int>(width()) - minTitle - 34;
    if (avail <= 0) return 2;
    return std::clamp(avail / std::max(18, btnW), 2, 12);
}

QVariantList MxWindowBase::visibleBeadButtons() const {
    const QVariantList all = beadButtons();
    const int maxSlots = maxInlineSlotCount();
    if (all.size() <= maxSlots) return all;

    const int keep = std::max(1, maxSlots - 1);
    struct Entry { int idx; int prio; };
    std::vector<Entry> ranked;
    ranked.reserve(static_cast<size_t>(all.size()));
    for (int i = 0; i < all.size(); ++i) {
        ranked.push_back({i, all[i].toMap().value(QStringLiteral("priority"), 50).toInt()});
    }
    std::stable_sort(ranked.begin(), ranked.end(), [](const Entry& a, const Entry& b) { return a.prio > b.prio; });

    std::vector<bool> chosen(static_cast<size_t>(all.size()), false);
    for (int k = 0; k < keep && k < static_cast<int>(ranked.size()); ++k) {
        chosen[static_cast<size_t>(ranked[static_cast<size_t>(k)].idx)] = true;
    }

    QVariantList out;
    for (int i = 0; i < all.size(); ++i) {
        if (chosen[static_cast<size_t>(i)]) out.append(all[i]);
    }
    return out;
}

QVariantList MxWindowBase::overflowBeadButtons() const {
    const QVariantList all = beadButtons();
    const QVariantList vis = visibleBeadButtons();
    if (vis.size() >= all.size()) return {};
    QStringList visActs;
    for (const QVariant& v : vis) visActs.append(v.toMap().value(QStringLiteral("act")).toString());

    QVariantList out;
    for (const QVariant& v : all) {
        if (!visActs.contains(v.toMap().value(QStringLiteral("act")).toString())) out.append(v);
    }
    return out;
}

bool MxWindowBase::handleCloneAction() {
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        s_grid->cloneCapsule(m_windowId);
        return true;
    }
    return false;
}

bool MxWindowBase::handleSendToAiAction() {
    const QString customCtx = extractWindowAiContext();
    if (!customCtx.isEmpty() && s_grid) {
        emit s_grid->windowDroppedToChat(customCtx);
        return true;
    }
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        s_grid->sendCapsuleToChat(m_windowId);
        return true;
    }
    return false;
}

bool MxWindowBase::handleSwitchRealmAction(const QString& targetRealm) {
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        s_grid->setCapsuleRealm(m_windowId, targetRealm);
        return true;
    }
    return false;
}

bool MxWindowBase::handleMaximizeAction() {
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        s_grid->toggleMaximizeCapsule(m_windowId);
        return true;
    }
    return false;
}

bool MxWindowBase::handleFoldAction() {
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        const QString wall = (m_windowRealm == QLatin1String("left-column")) ? QStringLiteral("center-left")
                           : (m_windowRealm == QLatin1String("right-column") ? QStringLiteral("center-right") : QStringLiteral("center-bottom"));
        s_grid->collapseCapsuleToWall(m_windowId, wall, 0.5);
        return true;
    }
    return false;
}

bool MxWindowBase::handleCloseAction() {
    if (m_gridManaged && s_grid && !m_windowId.isEmpty()) {
        s_grid->closeCapsule(m_windowId);
        return true;
    }
    return false;
}

bool MxWindowBase::handleExtraBeadAction(const QString& /*actionId*/) {
    return false;
}

void MxWindowBase::onNarrowModeChanged(bool /*narrow*/) {}

} // namespace mx
