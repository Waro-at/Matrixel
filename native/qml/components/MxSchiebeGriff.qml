import QtQuick

/**
 * Einheitlicher, gut sichtbarer Matrixel-Schiebegriff (OOP Einmal-Bauteil):
 *  • orientation: Qt.Vertical  -> senkrechter Griff (Tresor, Seitenleisten links/rechts, links/rechts-Rollo)
 *  • orientation: Qt.Horizontal -> waagrechter Griff (oben/unten-Rollo, Teiler zwischen 2 Spalten-Fenstern)
 */
Item {
    id: grip
    property int orientation: Qt.Vertical
    property string tooltipText: ""

    readonly property bool vertical: orientation === Qt.Vertical
    readonly property bool activeHover: gripMouse.containsMouse || gripMouse.pressed

    implicitWidth: vertical ? 12 : Math.max(80, parent ? parent.width : 120)
    implicitHeight: vertical ? Math.max(80, parent ? parent.height : 120) : 12
    z: 90

    signal dragStarted(real globalX, real globalY)
    signal dragMoved(real globalX, real globalY, real deltaFromStartX, real deltaFromStartY)
    signal dragFinished()
    signal doubleClickedGrip()

    // Sanfter Leuchtstreifen über die volle Kante beim Überfahren / Ziehen
    Rectangle {
        anchors.fill: parent
        color: grip.activeHover
               ? Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, gripMouse.pressed ? 0.28 : 0.14)
               : "transparent"
    }

    // Gut sichtbare Griff-Kapsel in der Mitte (wie im orangen Rahmen auf Walters Screenshot!)
    Rectangle {
        anchors.centerIn: parent
        width: grip.vertical ? 10 : (grip.activeHover ? 108 : 68)
        height: grip.vertical ? (grip.activeHover ? 108 : 68) : 10
        radius: Math.min(height * 0.5, Design.radiusControl)
        color: grip.activeHover
               ? Qt.rgba(Design.surface.r, Design.surface.g, Design.surface.b, 0.96)
               : Qt.rgba(Design.cardBg.r, Design.cardBg.g, Design.cardBg.b, 0.88)
        border.width: 1
        border.color: grip.activeHover ? Design.accent : Design.cardBorder

        Behavior on width { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
        Behavior on height { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }

        // Leuchtender Kern-Strich im Griff
        Rectangle {
            anchors.centerIn: parent
            width: grip.vertical ? 3 : (grip.activeHover ? 84 : 44)
            height: grip.vertical ? (grip.activeHover ? 84 : 44) : 3
            radius: Math.min(1.5, Design.radiusTrack)
            color: grip.activeHover ? Design.accent : Design.textMuted

            Behavior on width { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
            Behavior on height { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
        }
    }

    MouseArea {
        id: gripMouse
        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        cursorShape: pressed
                     ? Qt.ClosedHandCursor
                     : (grip.vertical ? Qt.SplitHCursor : Qt.SplitVCursor)

        property real startGlobalX: 0
        property real startGlobalY: 0

        onPressed: function(mouse) {
            const g = gripMouse.mapToGlobal(mouse.x, mouse.y)
            startGlobalX = g.x
            startGlobalY = g.y
            grip.dragStarted(g.x, g.y)
        }
        onPositionChanged: function(mouse) {
            if (!pressed) return
            const g = gripMouse.mapToGlobal(mouse.x, mouse.y)
            grip.dragMoved(g.x, g.y, g.x - startGlobalX, g.y - startGlobalY)
        }
        onReleased: grip.dragFinished()
        onDoubleClicked: grip.doubleClickedGrip()
    }
}
