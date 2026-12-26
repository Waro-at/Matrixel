#include "window/MxWindowTypes.hpp"
#include "window/MxWindowConfig.hpp"

#include <QVariantMap>
#include <cmath>

namespace mx {

MxAppCapsuleWindow::MxAppCapsuleWindow(QQuickItem* parent) : MxWindowBase(parent) {
    setGridManaged(true);
    setSurfaceRole(QStringLiteral("surface"));
    setWindowPreset(QStringLiteral("standard"));
    configureCapabilitiesForAppType(m_appType);
}

void MxAppCapsuleWindow::setAppType(const QString& type) {
    const QString norm = type.isEmpty() ? QStringLiteral("files") : type;
    if (m_appType == norm) return;
    m_appType = norm;
    configureCapabilitiesForAppType(m_appType);
    emit appTypeChanged();
}

MxBlockSpan MxAppCapsuleWindow::optimalBlockSpan() const {
    if (m_appType == QLatin1String("calculator") || m_appType == QLatin1String("alarm") || m_appType == QLatin1String("snake")) {
        return {1, 1};
    }
    return {2, 2};
}

MxBlockSpan MxAppCapsuleWindow::minimumBlockSpan() const {
    return {1, 1};
}

QVariantList MxAppCapsuleWindow::virtualExtraBeadActions() const {
    if (m_appType != QLatin1String("chat-menu")) return {};
    return {
        QVariantMap{
            {QStringLiteral("act"), QStringLiteral("swap-prev")},
            {QStringLiteral("iconKey"), QStringLiteral("windowBead.swap")},
            {QStringLiteral("visible"), true},
            {QStringLiteral("enabled"), true},
            {QStringLiteral("tipKey"), QStringLiteral("sidebar.swapPrevTooltip")},
            {QStringLiteral("group"), QStringLiteral("nav")},
            {QStringLiteral("priority"), 82}
        }
    };
}

bool MxAppCapsuleWindow::handleExtraBeadAction(const QString& actionId) {
    Q_UNUSED(actionId);
    return false;
}

void MxAppCapsuleWindow::configureCapabilitiesForAppType(const QString& type) {
    if (type == QLatin1String("chat-menu")) {
        setWindowPreset(QStringLiteral("standard"));
        setCloneVisible(false);
        setAiVisible(false);
        setCloseVisible(true);
        setBodyDragEnabled(false);
        return;
    }
    if (type == QLatin1String("wayland")) {
        setWindowPreset(QStringLiteral("wayland"));
        setBodyDragEnabled(false);
        return;
    }
    if (type == QLatin1String("calculator") || type == QLatin1String("alarm")) {
        setWindowPreset(QStringLiteral("compact"));
        setMaximizeVisible(false);
        setMaximizeEnabled(false);
        setBodyDragEnabled(true);
        return;
    }
    setWindowPreset(QStringLiteral("standard"));
    const QStringList noFullscreenTypes = {
        QStringLiteral("calculator"), QStringLiteral("alarm"), QStringLiteral("cockpit"),
        QStringLiteral("snake"), QStringLiteral("tigerente"), QStringLiteral("system-menu"),
        QStringLiteral("chat-menu")
    };
    const bool allowFull = !noFullscreenTypes.contains(type);
    setMaximizeVisible(allowFull);
    setMaximizeEnabled(allowFull);
    const bool canvasInteractive = (type == QLatin1String("sketch") || type == QLatin1String("easel") || type == QLatin1String("atelier"));
    setBodyDragEnabled(!canvasInteractive);
}

MxCompactToolWindow::MxCompactToolWindow(QQuickItem* parent) : MxAppCapsuleWindow(parent) {
    setWindowPreset(QStringLiteral("compact"));
}

MxWaylandAppWindow::MxWaylandAppWindow(QQuickItem* parent) : MxAppCapsuleWindow(parent) {
    setAppType(QStringLiteral("wayland"));
}

MxSidebarPanelWindow::MxSidebarPanelWindow(QQuickItem* parent) : MxWindowBase(parent) {
    setGridManaged(false);
    setSurfaceRole(QStringLiteral("sidebar"));
    setWindowPreset(QStringLiteral("sidebar"));
    setContentMargins(0);
}

MxChatRolloWindow::MxChatRolloWindow(QQuickItem* parent) : MxWindowBase(parent) {
    setGridManaged(false);
    setSurfaceRole(QStringLiteral("rollo"));
    setWindowPreset(QStringLiteral("rollo"));
}

void MxChatRolloWindow::setCenteredMode(bool v) {
    if (m_centeredMode != v) {
        m_centeredMode = v;
        setWindowRealm(m_centeredMode ? QStringLiteral("grid") : QStringLiteral("dock-sheet"));
        notifyCaps();
        emit rolloStateChanged();
    }
}

void MxChatRolloWindow::setActiveSnapRatio(double r) {
    if (!qFuzzyCompare(m_activeSnapRatio, r)) {
        m_activeSnapRatio = r;
        notifyCaps();
        emit rolloStateChanged();
    }
}

QVariantList MxChatRolloWindow::virtualExtraBeadActions() const {
    QVariantList out;
    out.append(QVariantMap{
        {QStringLiteral("act"), QStringLiteral("toggle-center")},
        {QStringLiteral("iconKey"), QStringLiteral("windowBead.dockGrid")},
        {QStringLiteral("vectorShape"), QStringLiteral("winDockGrid")},
        {QStringLiteral("visible"), true},
        {QStringLiteral("enabled"), true},
        {QStringLiteral("tipKey"), QStringLiteral("window.tipDockGrid")},
        {QStringLiteral("active"), m_centeredMode},
        {QStringLiteral("group"), QStringLiteral("dock")},
        {QStringLiteral("priority"), 85}
    });

    const QVariantList presets = windowConfigService() ? windowConfigService()->rolloSnapPresets() : QVariantList{0.38, 0.62, 0.88};
    for (const QVariant& pv : presets) {
        const double p = pv.toDouble();
        out.append(QVariantMap{
            {QStringLiteral("act"), QStringLiteral("snap:%1").arg(p, 0, 'f', 2)},
            {QStringLiteral("label"), QStringLiteral("%1%").arg(static_cast<int>(std::lround(p * 100.0)))},
            {QStringLiteral("visible"), !m_centeredMode},
            {QStringLiteral("enabled"), true},
            {QStringLiteral("active"), !m_centeredMode && std::abs(m_activeSnapRatio - p) < 0.03},
            {QStringLiteral("group"), QStringLiteral("size")},
            {QStringLiteral("priority"), 55}
        });
    }
    return out;
}

bool MxChatRolloWindow::handleExtraBeadAction(const QString& actionId) {
    if (actionId == QLatin1String("toggle-center")) {
        emit toggleCenterRequested();
        return true;
    }
    if (actionId.startsWith(QLatin1String("snap:"))) {
        bool ok = false;
        const double ratio = actionId.mid(5).toDouble(&ok);
        if (ok) emit snapRatioSelected(ratio);
        return ok;
    }
    return false;
}

} // namespace mx
