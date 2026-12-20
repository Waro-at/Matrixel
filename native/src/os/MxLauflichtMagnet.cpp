#include "os/MxLauflichtMagnet.hpp"
#include "os/MxStageZoneNavigator.hpp"

#include <QQuickWindow>

namespace mx {

MxStageZoneNavigator* MxLauflichtMagnet::s_nav = nullptr;

void MxLauflichtMagnet::attachNavigator(MxStageZoneNavigator* nav) {
    s_nav = nav;
}

MxLauflichtMagnet::MxLauflichtMagnet(QQuickItem* parent) : QQuickItem(parent) {
    setAcceptedMouseButtons(Qt::NoButton);
    if (s_nav) s_nav->registerMagnet(this);
    connect(this, &QQuickItem::visibleChanged, this, [this]() {
        if (s_nav) s_nav->notifyMagnetLayoutChanged();
    });
}

MxLauflichtMagnet::~MxLauflichtMagnet() {
    if (s_nav) s_nav->unregisterMagnet(this);
}

void MxLauflichtMagnet::setMagnetId(const QString& v) {
    if (m_magnetId == v) return;
    m_magnetId = v;
    emit magnetPropsChanged();
    if (s_nav) s_nav->notifyMagnetLayoutChanged();
}

void MxLauflichtMagnet::setZoneId(const QString& v) {
    if (m_zoneId == v) return;
    m_zoneId = v;
    emit magnetPropsChanged();
    if (s_nav) s_nav->notifyMagnetLayoutChanged();
}

void MxLauflichtMagnet::setMagnetKind(const QString& v) {
    if (m_magnetKind == v) return;
    m_magnetKind = v;
    emit magnetPropsChanged();
}

void MxLauflichtMagnet::setLabel(const QString& v) {
    if (m_label == v) return;
    m_label = v;
    emit magnetPropsChanged();
}

void MxLauflichtMagnet::setOrientationDeg(qreal deg) {
    if (qFuzzyCompare(m_orientationDeg, deg)) return;
    m_orientationDeg = deg;
    emit magnetPropsChanged();
    if (s_nav) s_nav->notifyMagnetLayoutChanged();
}

void MxLauflichtMagnet::setAllowedOrientations(const QVariantList& list) {
    m_allowedOrientations = list;
    emit magnetPropsChanged();
}

void MxLauflichtMagnet::setRotationProfiles(const QStringList& profiles) {
    if (m_rotationProfiles == profiles) return;
    m_rotationProfiles = profiles;
    emit magnetPropsChanged();
}

bool MxLauflichtMagnet::belongsToProfile(const QString& profileName) const {
    if (profileName.isEmpty() || profileName == QLatin1String("standard")) return true;
    return m_rotationProfiles.contains(profileName, Qt::CaseInsensitive);
}

void MxLauflichtMagnet::setSortPriority(int p) {
    if (m_sortPriority == p) return;
    m_sortPriority = p;
    emit magnetPropsChanged();
}

bool MxLauflichtMagnet::magnetActive() const {
    return s_nav && s_nav->scannerEnabled() && s_nav->inFineTrack() && s_nav->activeMagnet() == this;
}

bool MxLauflichtMagnet::isEffectivelyReachable() const {
    if (!window() || width() < 2.0 || height() < 2.0) return false;
    const QQuickItem* cur = this;
    while (cur) {
        if (!cur->isVisible() || cur->opacity() < 0.02) return false;
        cur = cur->parentItem();
    }
    return true;
}

QRectF MxLauflichtMagnet::sceneBoundingBox() const {
    const QPointF tl = mapToScene(QPointF(0.0, 0.0));
    return QRectF(tl.x(), tl.y(), width(), height());
}

QPointF MxLauflichtMagnet::sceneCenter() const {
    return mapToScene(QPointF(width() * 0.5, height() * 0.5));
}

void MxLauflichtMagnet::trigger() {
    emit triggered();
}

void MxLauflichtMagnet::notifyActiveStateChanged() {
    emit magnetActiveChanged();
}

} // namespace mx
