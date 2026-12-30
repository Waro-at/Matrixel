import QtQuick
import "."

Item {
    id: seamsRoot
    anchors.fill: parent
    z: 620

    property real pad: 12
    property real cellGap: 10
    property real cellW: 240
    property real cellH: 180
    property var activeOutcome: ({})
    property bool anyDragging: false

    readonly property bool isDockPreview: anyDragging && String(activeOutcome.kind || "") === "window-dock"

    // ─── 1. LIVE MAGNET-ANDOCK-GRAFIK BEIM ZIEHEN (Leuchtfläche + 5px Magnet-Naht + Badge) ───
    Rectangle {
        id: dockTargetPreview
        visible: seamsRoot.isDockPreview
        readonly property int dc: activeOutcome.col || 0
        readonly property int dr: activeOutcome.row || 0
        readonly property int dcs: Math.max(1, activeOutcome.colSpan || 1)
        readonly property int drs: Math.max(1, activeOutcome.rowSpan || 1)
        readonly property string side: String(activeOutcome.dockSide || "right")

        x: seamsRoot.pad + dc * (seamsRoot.cellW + seamsRoot.cellGap)
        y: seamsRoot.pad + dr * (seamsRoot.cellH + seamsRoot.cellGap)
        width: dcs * seamsRoot.cellW + (dcs - 1) * seamsRoot.cellGap
        height: drs * seamsRoot.cellH + (drs - 1) * seamsRoot.cellGap
        radius: Design.radiusWindow
        color: Design.withAlpha(Design.emerald, 0.20)
        border.width: 2.5
        border.color: Design.emerald

        Behavior on x { NumberAnimation { duration: 80; easing.type: Easing.OutCubic } }
        Behavior on y { NumberAnimation { duration: 80; easing.type: Easing.OutCubic } }
        Behavior on width { NumberAnimation { duration: 80; easing.type: Easing.OutCubic } }
        Behavior on height { NumberAnimation { duration: 80; easing.type: Easing.OutCubic } }

        // Glühende Magnet-Kante an der gemeinsamen Naht zum Zielfenster!
        Rectangle {
            readonly property bool vert: parent.side === "left" || parent.side === "right"
            width: vert ? 6 : parent.width - 12
            height: vert ? parent.height - 12 : 6
            radius: Design.radiusTrack
            x: parent.side === "left" ? parent.width - 3 : (parent.side === "right" ? -3 : 6)
            y: parent.side === "top" ? parent.height - 3 : (parent.side === "bottom" ? -3 : 6)
            color: Design.emerald

            SequentialAnimation on opacity {
                running: dockTargetPreview.visible
                loops: Animation.Infinite
                NumberAnimation { from: 0.55; to: 1.0; duration: 380 }
                NumberAnimation { from: 1.0; to: 0.55; duration: 380 }
            }
        }

        // Klares Magnet-Schild mitten in der neuen Andock-Hälfte
        Rectangle {
            anchors.centerIn: parent
            width: Math.min(parent.width - 16, dockLbl.implicitWidth + 24)
            height: 30
            radius: Math.min(height * 0.5, Design.radiusChip)
            color: Design.surfaceElevated
            border.width: 1.5
            border.color: Design.emerald

            Text {
                id: dockLbl
                anchors.centerIn: parent
                width: Math.min(implicitWidth, parent.width - 16)
                elide: Text.ElideRight
                text: String(seamsRoot.activeOutcome.label || "🧲 Andocken")
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 12
                font.weight: Font.Medium
            }
        }
    }

    // ─── 2. AKTIVE VERBUND-NÄHTE ZWISCHEN ANGEDOCKTEN FENSTERN (Ziehbarer Split-Teiler + 🔗 Lösen) ───
    Repeater {
        model: DesktopGrid.dockedSeams
        delegate: Item {
            id: seamItem
            readonly property bool isVert: modelData.orientation === "vertical"
            readonly property int sCol: modelData.seamCol || 0
            readonly property int sRow: modelData.seamRow || 0
            readonly property int sSpan: Math.max(1, modelData.spanBlocks || 1)

            x: isVert
               ? Math.round(seamsRoot.pad + sCol * (seamsRoot.cellW + seamsRoot.cellGap) - seamsRoot.cellGap * 0.5 - 9)
               : Math.round(seamsRoot.pad + sCol * (seamsRoot.cellW + seamsRoot.cellGap))
            y: isVert
               ? Math.round(seamsRoot.pad + sRow * (seamsRoot.cellH + seamsRoot.cellGap))
               : Math.round(seamsRoot.pad + sRow * (seamsRoot.cellH + seamsRoot.cellGap) - seamsRoot.cellGap * 0.5 - 9)
            width: isVert ? 18 : (sSpan * seamsRoot.cellW + (sSpan - 1) * seamsRoot.cellGap)
            height: isVert ? (sSpan * seamsRoot.cellH + (sSpan - 1) * seamsRoot.cellGap) : 18

            // Dezente leuchtende Verbindungs-Ader im Spalt
            Rectangle {
                anchors.centerIn: parent
                width: seamItem.isVert ? (seamDragMa.containsMouse || seamDragMa.pressed ? 3 : 1) : parent.width
                height: seamItem.isVert ? parent.height : (seamDragMa.containsMouse || seamDragMa.pressed ? 3 : 1)
                radius: Math.min(2, Design.radiusTrack)
                color: (seamDragMa.containsMouse || seamDragMa.pressed)
                       ? Design.emerald
                       : Design.withAlpha(Design.accent, 0.52)
            }

            // Zieh-MouseArea zum Verschieben des Splitscreen-Verhältnisses zwischen beiden Fenstern
            MouseArea {
                id: seamDragMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: seamItem.isVert ? Qt.SplitHCursor : Qt.SplitVCursor
                property real startCoord: 0

                onEntered: Design.showGlobalTooltip(seamDragMa, "Angedocktes Fensterpaar · Ziehen teilt um · Klick auf Ketten-Pille löst Verbund")
                onExited: Design.hideGlobalTooltip()

                onPressed: function(m) {
                    const g = seamDragMa.mapToGlobal(m.x, m.y);
                    startCoord = seamItem.isVert ? g.x : g.y;
                }
                onPositionChanged: function(m) {
                    if (!pressed) return;
                    const g = seamDragMa.mapToGlobal(m.x, m.y);
                    const cur = seamItem.isVert ? g.x : g.y;
                    const stepPx = (seamItem.isVert ? seamsRoot.cellW : seamsRoot.cellH) * 0.55;
                    if (Math.abs(cur - startCoord) >= stepPx) {
                        const dir = (cur > startCoord) ? 1 : -1;
                        DesktopGrid.stepDockedSeam(modelData.firstId, modelData.secondId, modelData.orientation, dir);
                        startCoord = cur;
                    }
                }
            }

            // Mittige Verbund-Klammer (🔗 Klick = Verbund wieder lösen!)
            Rectangle {
                id: bondBadge
                anchors.centerIn: parent
                width: seamItem.isVert ? 20 : 34
                height: seamItem.isVert ? 34 : 20
                radius: Math.min(height * 0.5, Design.radiusControl)
                color: unbondMa.containsMouse ? Design.activeItemBg : Design.surfaceElevated
                border.width: 1.5
                border.color: unbondMa.containsMouse ? Design.emerald : Design.accent

                Text {
                    anchors.centerIn: parent
                    text: "🔗"
                    font.pixelSize: 11
                }

                MouseArea {
                    id: unbondMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onEntered: Design.showGlobalTooltip(bondBadge, "Fenster-Verbund lösen (wieder einzeln bewegen)")
                    onExited: Design.hideGlobalTooltip()
                    onClicked: DesktopGrid.unbondCapsule(modelData.firstId)
                }
            }
        }
    }
}
