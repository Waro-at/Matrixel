import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

/**
 * Globale Linke oder Rechte Matrixel-Seitenleiste:
 *  • Bleibt bei Schreibtisch, Atelier & Skizzenbrett offen.
 *  • Trägt an ihrer freien Innenkante den einheitlichen sichtbaren MxSchiebeGriff (zieht Breite; < 195 px faltet ein!).
 *  • Stapelt bis zu 2 Fenster übereinander — inkl. waagrechtem MxSchiebeGriff zwischen oberem und unterem Fenster!
 */
Item {
    id: colRoot
    property string columnRealm: "left-column"
    property Item stageSpaceItem: null
    property real totalArenaWidth: 1400
    property real chatDropX: 600
    property real chatDropY: 700
    property real topSplitRatio: 0.52

    signal resizeColumnWidthRequested(real newWidth)
    signal launchWaylandAppRequested(string cmd, var args)
    signal openConferenceRequested()
    signal openSettingsRequested()

    readonly property bool isLeft: columnRealm === "left-column"
    readonly property bool activeDragInside: {
        const did = DesktopGrid.draggingInstanceId;
        if (!did) return false;
        for (let i = 0; i < columnItems.length; ++i) {
            if (columnItems[i].instanceId === did) return true;
        }
        return false;
    }
    readonly property var columnItems: {
        var out = []
        var all = DesktopGrid.capsules || []
        for (var i = 0; i < all.length; ++i) {
            if (!all[i].folded && all[i].realm === colRoot.columnRealm)
                out.push(all[i])
        }
        return out
    }

    // Kein eigener Spalten-Hintergrundkasten -> nur echte Fenster + Pille sichtbar!
    clip: false

    Item {
        id: innerStack
        anchors.fill: parent
        anchors.topMargin: 5
        anchors.bottomMargin: 5
        anchors.leftMargin: colRoot.isLeft ? 5 : 10
        anchors.rightMargin: colRoot.isLeft ? 10 : 5

        readonly property bool hasTwo: colRoot.columnItems.length >= 2
        readonly property real splitGap: hasTwo ? 12 : 0
        readonly property real topH: hasTwo
                                     ? Math.round((height - splitGap) * Math.max(0.24, Math.min(0.76, colRoot.topSplitRatio)))
                                     : height

        // Oberes (oder einziges) Spalten-Fenster
        Loader {
            active: colRoot.columnItems.length >= 1
            visible: active
            x: 0; y: 0
            width: parent.width
            height: innerStack.topH
            sourceComponent: OsDockSnapFrame {
                capsuleData: colRoot.columnItems[0]
                stageSpaceItem: colRoot.stageSpaceItem
                chatDropX: colRoot.chatDropX
                chatDropY: colRoot.chatDropY
                inSideColumn: true
                onLaunchWaylandAppRequested: function(c, a) { colRoot.launchWaylandAppRequested(c, a) }
                onOpenConferenceRequested: colRoot.openConferenceRequested()
                onOpenSettingsRequested: colRoot.openSettingsRequested()
                onRequestChatAboutWindow: function(iid) { DesktopGrid.sendCapsuleToChat(iid) }
            }
        }

        // Waagrechter Schiebegriff zwischen 2 gestapelten Fenstern
        MxSchiebeGriff {
            visible: innerStack.hasTwo
            orientation: Qt.Horizontal
            x: 0
            y: innerStack.topH
            width: parent.width
            height: innerStack.splitGap
            onDragMoved: function(gx, gy) {
                const localY = innerStack.mapFromGlobal(gx, gy).y
                colRoot.topSplitRatio = Math.max(0.24, Math.min(0.76, localY / Math.max(1, innerStack.height)))
            }
            onDoubleClickedGrip: colRoot.topSplitRatio = 0.5
        }

        // Zweites (unteres) Spalten-Fenster
        Loader {
            active: innerStack.hasTwo
            visible: active
            x: 0
            y: innerStack.topH + innerStack.splitGap
            width: parent.width
            height: Math.max(80, parent.height - y)
            sourceComponent: OsDockSnapFrame {
                capsuleData: colRoot.columnItems[1]
                stageSpaceItem: colRoot.stageSpaceItem
                chatDropX: colRoot.chatDropX
                chatDropY: colRoot.chatDropY
                inSideColumn: true
                onLaunchWaylandAppRequested: function(c, a) { colRoot.launchWaylandAppRequested(c, a) }
                onOpenConferenceRequested: colRoot.openConferenceRequested()
                onOpenSettingsRequested: colRoot.openSettingsRequested()
                onRequestChatAboutWindow: function(iid) { DesktopGrid.sendCapsuleToChat(iid) }
            }
        }
    }

    // Sichtbarer senkrechter MxSchiebeGriff an der freien Innenkante (Walters Bild 1!)
    MxSchiebeGriff {
        id: sideEdgeGrip
        orientation: Qt.Vertical
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        anchors.right: colRoot.isLeft ? parent.right : undefined
        anchors.left: !colRoot.isLeft ? parent.left : undefined
        anchors.rightMargin: colRoot.isLeft ? -5 : 0
        anchors.leftMargin: !colRoot.isLeft ? -5 : 0

        property real startWidthPx: 320
        onDragStarted: startWidthPx = colRoot.width
        onDragMoved: function(gx, gy, dx, dy) {
            const candidateW = colRoot.isLeft ? (startWidthPx + dx) : (startWidthPx - dx)
            if (candidateW < WinCfg.columnCollapseWidth) {
                DesktopGrid.foldColumnCapsules(colRoot.columnRealm)
                return
            }
            const maxW = Math.max(260, colRoot.totalArenaWidth * 0.44)
            colRoot.resizeColumnWidthRequested(Math.max(WinCfg.columnMinWidth, Math.min(maxW, Math.round(candidateW))))
        }
        onDoubleClickedGrip: DesktopGrid.foldColumnCapsules(colRoot.columnRealm)
    }
}
