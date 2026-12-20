#pragma once

#include <QObject>
#include <QVariantList>

namespace mx {

class OsDesktopGridEngine;

/**
 * Verbindet externe XdgShell-Wayland-Programme (LibreOffice, PDF-Viewer, GIMP usw.)
 * direkt mit dem einheitlichen Matrixel-Grundfenster (MxWindow).
 */
class MxWaylandSurfaceHub : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList surfaces READ surfaces NOTIFY surfacesChanged)

public:
    explicit MxWaylandSurfaceHub(OsDesktopGridEngine* grid, QObject* parent = nullptr);

    QVariantList surfaces() const { return m_surfaces; }

    Q_INVOKABLE void registerXdgSurface(QObject* toplevel, QObject* xdgSurface);
    Q_INVOKABLE QObject* surfaceForCapsule(const QString& capsuleId) const;

signals:
    void surfacesChanged();

private:
    OsDesktopGridEngine* m_grid {nullptr};
    QVariantList m_surfaces;
};

} // namespace mx
