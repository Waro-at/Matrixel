#include "compositor/MxWaylandSurfaceHub.hpp"
#include "desktop/OsDesktopGridEngine.hpp"

#include <QVariantMap>

namespace mx {

MxWaylandSurfaceHub::MxWaylandSurfaceHub(OsDesktopGridEngine* grid, QObject* parent)
    : QObject(parent), m_grid(grid) {}

void MxWaylandSurfaceHub::registerXdgSurface(QObject* toplevel, QObject* xdgSurface) {
    if (!xdgSurface || !m_grid) return;
    const QString title = toplevel ? toplevel->property("title").toString().trimmed() : QString();
    const QString cleanTitle = title.isEmpty() ? QStringLiteral("Linux-Programm") : title;
    const QString instId = m_grid->spawnCapsule(QStringLiteral("wayland"), cleanTitle, QString(), QString(), true);

    QVariantMap entry{
        {QStringLiteral("capsuleId"), instId},
        {QStringLiteral("xdgSurface"), QVariant::fromValue(xdgSurface)},
        {QStringLiteral("toplevel"), QVariant::fromValue(toplevel)}
    };
    m_surfaces.append(entry);
    emit surfacesChanged();

    connect(xdgSurface, &QObject::destroyed, this, [this, instId]() {
        for (int i = m_surfaces.size() - 1; i >= 0; --i) {
            if (m_surfaces[i].toMap().value(QStringLiteral("capsuleId")).toString() == instId) {
                m_surfaces.removeAt(i);
            }
        }
        if (m_grid) m_grid->closeCapsule(instId);
        emit surfacesChanged();
    });
}

QObject* MxWaylandSurfaceHub::surfaceForCapsule(const QString& capsuleId) const {
    for (const QVariant& v : m_surfaces) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("capsuleId")).toString() == capsuleId) {
            return m.value(QStringLiteral("xdgSurface")).value<QObject*>();
        }
    }
    return nullptr;
}

} // namespace mx
