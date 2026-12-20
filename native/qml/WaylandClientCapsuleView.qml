import QtQuick
import QtQuick.Layouts
import QtWayland.Compositor

/**
 * Bettet echte externe Linux-/Wayland-Programme (LibreOffice, PDF-Viewer, GIMP usw.)
 * nahtlos als Inhalt in das einheitliche Matrixel-Grundfenster (MxWindow) ein.
 */
Item {
    id: wlHost
    property string capsuleId: ""
    readonly property QtObject boundSurface: {
        var _ = WaylandHub.surfaces;
        return WaylandHub.surfaceForCapsule(wlHost.capsuleId);
    }

    ShellSurfaceItem {
        visible: wlHost.boundSurface !== null
        anchors.fill: parent
        shellSurface: wlHost.boundSurface
        autoCreatePopupItems: true
        onSurfaceDestroyed: DesktopGrid.closeCapsule(wlHost.capsuleId)
    }

    Text {
        visible: wlHost.boundSurface === null
        anchors.centerIn: parent
        width: parent.width - 24
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.WordWrap
        text: Design.icon("window.wayland") + "  " + I18n.t("window.waylandReady")
        color: Design.textMuted
        font.family: Design.fontSans
        font.pixelSize: 12
    }
}
