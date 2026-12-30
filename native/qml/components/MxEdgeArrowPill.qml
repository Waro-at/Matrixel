import QtQuick
import QtQuick.Controls

Item {
    id: root
    property string edgeDir: "east"
    property string instanceId: ""
    property Item stageSpaceItem: null
    property real chatDropX: -9999
    property real chatDropY: -9999
    property bool frameHovered: false
    property bool pillEnabled: true
    property real pillScale: 1.0

    readonly property bool horizontalEdge: edgeDir === "north" || edgeDir === "south"
    readonly property bool expanded: root.pillEnabled && (pillMa.containsMouse || pillMa.pressed)
    readonly property string arrowGlyph: edgeDir === "west" ? Design.icon("window.arrowWest")
                                       : (edgeDir === "east" ? Design.icon("window.arrowEast")
                                       : (edgeDir === "north" ? Design.icon("window.arrowNorth") : Design.icon("window.arrowSouth")))
    readonly property string tooltipText: !root.pillEnabled
        ? I18n.t("window.tipDisabledGeneric")
        : (edgeDir === "north" ? I18n.t("window.edgeTipNorth")
                               : (edgeDir === "south" ? I18n.t("window.edgeTipSouth") : I18n.t("window.edgeTipSide")))

    Rectangle {
        anchors.centerIn: parent
        width: horizontalEdge
               ? (root.expanded ? Math.round(WinCfg.edgePillExpandedLength * root.pillScale) : Math.round(WinCfg.edgePillRestLength * root.pillScale))
               : (root.expanded ? Math.round(WinCfg.edgePillExpandedThickness * root.pillScale) : Math.round(WinCfg.edgePillRestThickness * root.pillScale))
        height: horizontalEdge
                ? (root.expanded ? Math.round(WinCfg.edgePillExpandedThickness * root.pillScale) : Math.round(WinCfg.edgePillRestThickness * root.pillScale))
                : (root.expanded ? Math.round(WinCfg.edgePillExpandedLength * root.pillScale) : Math.round(WinCfg.edgePillRestLength * root.pillScale))
        radius: Math.min(Math.min(width, height) * 0.5, Design.radiusBead)
        color: root.expanded ? Design.surfaceElevated : Design.accent
        opacity: !root.pillEnabled
                 ? WinCfg.disabledIconOpacity
                 : (root.expanded ? 0.97 : (root.frameHovered ? 0.82 : 0.44))
        border.width: root.expanded ? Math.max(1, Design.borderWidth) : 0
        border.color: Design.accent

        Behavior on width  { NumberAnimation { duration: WinCfg.animFastMs; easing.type: Easing.OutCubic } }
        Behavior on height { NumberAnimation { duration: WinCfg.animFastMs; easing.type: Easing.OutCubic } }

        Text {
            anchors.centerIn: parent
            visible: root.expanded
            text: root.arrowGlyph
            font.pixelSize: horizontalEdge ? 13 : 15
            font.weight: Font.Medium
            color: Design.accent
        }
    }

    MouseArea {
        id: pillMa
        anchors.fill: parent
        hoverEnabled: true
        enabled: root.pillEnabled
        preventStealing: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: !root.pillEnabled ? Qt.ArrowCursor : (horizontalEdge ? Qt.SizeVerCursor : Qt.SizeHorCursor)

        property point pressPt: Qt.point(0, 0)
        property bool dragStarted: false

        onEntered: { if (root.tooltipText.length > 0) Design.showGlobalTooltip(root, root.tooltipText); }
        onExited: Design.hideGlobalTooltip()
        onPressed: function(mouse) { Design.hideGlobalTooltip(); pressPt = Qt.point(mouse.x, mouse.y); dragStarted = false; }
        onPositionChanged: function(mouse) {
            if (!pressed || !(mouse.buttons & Qt.LeftButton) || !root.stageSpaceItem || root.instanceId === "") return;
            const dx = mouse.x - pressPt.x;
            const dy = mouse.y - pressPt.y;
            if (!dragStarted && (Math.abs(dx) + Math.abs(dy) > WinCfg.dragThresholdPx)) {
                dragStarted = true;
                const st = mapToItem(root.stageSpaceItem, mouse.x, mouse.y);
                DesktopGrid.beginWindowDrag(root.instanceId, "edge-" + root.edgeDir, st.x, st.y,
                                            root.stageSpaceItem.width, root.stageSpaceItem.height);
            }
            if (dragStarted) {
                const cur = mapToItem(root.stageSpaceItem, mouse.x, mouse.y);
                DesktopGrid.updateEdgePullDrag(root.edgeDir, cur.x, cur.y, root.stageSpaceItem.width, root.stageSpaceItem.height,
                                               root.chatDropX, root.chatDropY);
            }
        }
        onReleased: function(mouse) {
            if (root.instanceId === "") return;
            if (mouse.button === Qt.RightButton && !dragStarted) {
                DesktopGrid.stepCapsuleEdge(root.instanceId, root.edgeDir, -1);
                return;
            }
            if (dragStarted) {
                const outcome = DesktopGrid.commitActiveDrag(root.instanceId);
                if (outcome === "chat-drop") DesktopGrid.sendCapsuleToChat(root.instanceId);
                dragStarted = false;
                return;
            }
            DesktopGrid.stepCapsuleEdge(root.instanceId, root.edgeDir, 1);
        }
        onCanceled: { if (dragStarted) { DesktopGrid.cancelActiveDrag(); dragStarted = false; } }
        onDoubleClicked: function(mouse) {
            if (mouse.button === Qt.LeftButton && root.instanceId !== "") DesktopGrid.toggleFoldCapsule(root.instanceId);
        }
    }
}
