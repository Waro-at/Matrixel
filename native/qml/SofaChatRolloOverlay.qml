import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: rolloHost
    anchors.fill: parent
    z: 60

    property string contextTitle: ""
    property bool centeredMode: false
    property real centerWidthRatio: 0.76
    property real centerHeightRatio: 0.74

    signal openModelSelectorRequested()
    signal openFilePickerRequested()

    readonly property bool isHorizontalEdge: StageCtrl.chatPillEdge === "top" || StageCtrl.chatPillEdge === "bottom"
    readonly property bool windowDragActive: DesktopGrid.draggingInstanceId.length > 0
    readonly property bool windowDropHovered: windowDragActive
                                              && DesktopGrid.activeDragOutcome
                                              && String(DesktopGrid.activeDragOutcome.kind || "") === "chat-drop"

    readonly property real pillCenterX: collapsedPill.visible
                                        ? (collapsedPill.x + collapsedPill.width * 0.5)
                                        : (rolloWin.x + rolloWin.width * 0.5)
    readonly property real pillCenterY: collapsedPill.visible
                                        ? (collapsedPill.y + collapsedPill.height * 0.5)
                                        : (rolloWin.y + WinCfg.beadHeight * 0.5)

    function applyRolloWindowMove(globalX, globalY) {
        const pt = rolloHost.mapFromGlobal(globalX, globalY);
        const rx = Math.max(0.0, Math.min(1.0, pt.x / Math.max(1, rolloHost.width)));
        const ry = Math.max(0.0, Math.min(1.0, pt.y / Math.max(1, rolloHost.height)));

        if (rx > 0.26 && rx < 0.74 && ry > 0.22 && ry < 0.76) {
            rolloHost.centeredMode = true;
            return;
        }
        rolloHost.centeredMode = false;
        StageCtrl.snapChatPillToNearestEdge(rx, ry);
    }

    function applyRolloEdgeResize(globalX, globalY) {
        const pt = rolloHost.mapFromGlobal(globalX, globalY);
        if (rolloHost.centeredMode) {
            const dx = Math.abs(pt.x - rolloHost.width * 0.5) * 2.0 / Math.max(1, rolloHost.width);
            const dy = Math.abs(pt.y - rolloHost.height * 0.5) * 2.0 / Math.max(1, rolloHost.height);
            rolloHost.centerWidthRatio = Math.max(0.46, Math.min(0.94, dx));
            rolloHost.centerHeightRatio = Math.max(0.42, Math.min(0.92, dy));
            return;
        }
        let newRatio = StageCtrl.chatSnapRatio;
        if (StageCtrl.chatPillEdge === "bottom") newRatio = (rolloHost.height - pt.y) / Math.max(1, rolloHost.height);
        else if (StageCtrl.chatPillEdge === "top") newRatio = pt.y / Math.max(1, rolloHost.height);
        else if (StageCtrl.chatPillEdge === "left") newRatio = pt.x / Math.max(1, rolloHost.width);
        else newRatio = (rolloHost.width - pt.x) / Math.max(1, rolloHost.width);

        if (newRatio < WinCfg.rolloCollapseRatio) {
            StageCtrl.chatSheetCollapsed = true;
        } else {
            StageCtrl.chatSnapRatio = Math.max(WinCfg.rolloMinRatio, Math.min(WinCfg.rolloMaxRatio, newRatio));
        }
    }

    Item {
        id: collapsedPill
        visible: StageCtrl.chatSheetCollapsed
        readonly property bool expandForDropHint: rolloHost.windowDragActive
        readonly property real stScale: PersonalOs.stripScale

        width: expandForDropHint ? 300 : (rolloHost.isHorizontalEdge ? Math.round(WinCfg.stripLength * stScale) : Math.round((WinCfg.stripHoverThickness + 34) * stScale))
        height: expandForDropHint ? 42 : (rolloHost.isHorizontalEdge ? Math.round((WinCfg.stripHoverThickness + 34) * stScale) : Math.round(WinCfg.stripLength * stScale))

        x: {
            if (pillDragArea.dragging) return pillDragArea.dragX;
            if (StageCtrl.chatPillEdge === "left") return 2;
            if (StageCtrl.chatPillEdge === "right") return Math.max(2, rolloHost.width - width - 2);
            return Math.max(10, Math.min(rolloHost.width - width - 10, StageCtrl.chatPillRatio * rolloHost.width - width * 0.5));
        }
        y: {
            if (pillDragArea.dragging) return pillDragArea.dragY;
            if (StageCtrl.chatPillEdge === "top") return 2;
            if (StageCtrl.chatPillEdge === "bottom") return Math.max(2, rolloHost.height - height - 2);
            return Math.max(10, Math.min(rolloHost.height - height - 10, StageCtrl.chatPillRatio * rolloHost.height - height * 0.5));
        }

        // Schmaler Wand-Leuchtstrich (oder Drop-Ziel beim aktiven Fenster-Ziehen)
        Rectangle {
            visible: !collapsedPill.expandForDropHint
            width: rolloHost.isHorizontalEdge
                   ? collapsedPill.width
                   : Math.round((pillDragArea.containsMouse ? WinCfg.stripHoverThickness : WinCfg.stripThickness) * collapsedPill.stScale)
            height: rolloHost.isHorizontalEdge
                    ? Math.round((pillDragArea.containsMouse ? WinCfg.stripHoverThickness : WinCfg.stripThickness) * collapsedPill.stScale)
                    : collapsedPill.height
            radius: Math.min(width, height) * 0.5
            color: Design.accent
            opacity: pillDragArea.containsMouse ? 1.0 : 0.88
            anchors.left: StageCtrl.chatPillEdge === "left" ? parent.left : undefined
            anchors.right: StageCtrl.chatPillEdge === "right" ? parent.right : undefined
            anchors.top: StageCtrl.chatPillEdge === "top" ? parent.top : undefined
            anchors.bottom: StageCtrl.chatPillEdge === "bottom" ? parent.bottom : undefined
            anchors.horizontalCenter: rolloHost.isHorizontalEdge ? parent.horizontalCenter : undefined
            anchors.verticalCenter: rolloHost.isHorizontalEdge ? undefined : parent.verticalCenter
        }

        // Freischwebendes Chat-Symbol (+50 % größer, OHNE Ring & ohne Bindungsschleife!)
        MxVectorIcon {
            visible: !collapsedPill.expandForDropHint
            width: Math.round(21 * collapsedPill.stScale)
            height: Math.round(21 * collapsedPill.stScale)
            shape: "winAi"
            lineWidth: 1.7
            strokeColor: pillDragArea.containsMouse ? Design.accent : Design.textPrimary
            x: StageCtrl.chatPillEdge === "left" ? Math.round((WinCfg.stripHoverThickness + 7) * collapsedPill.stScale)
               : (StageCtrl.chatPillEdge === "right" ? (collapsedPill.width - width - Math.round((WinCfg.stripHoverThickness + 7) * collapsedPill.stScale))
                  : Math.round((collapsedPill.width - width) * 0.5))
            y: StageCtrl.chatPillEdge === "top" ? Math.round((WinCfg.stripHoverThickness + 5) * collapsedPill.stScale)
               : (StageCtrl.chatPillEdge === "bottom" ? (collapsedPill.height - height - Math.round((WinCfg.stripHoverThickness + 5) * collapsedPill.stScale))
                  : Math.round((collapsedPill.height - height) * 0.5))
        }

        // Nur während ein Fenster aktiv zur KI gezogen wird: deutliche grüne Drop-Zone
        Rectangle {
            visible: collapsedPill.expandForDropHint
            anchors.fill: parent
            radius: height * 0.5
            color: rolloHost.windowDropHovered ? Design.activeItemBg : Design.beadGlassBg
            border.width: 1.5
            border.color: rolloHost.windowDropHovered ? Design.emerald : Design.accent
            RowLayout {
                anchors.centerIn: parent
                spacing: 6
                MxVectorIcon { width: 14; height: 14; shape: "winAi"; strokeColor: Design.emerald }
                Text {
                    text: rolloHost.windowDropHovered ? I18n.t("rollo.dropRelease") : I18n.t("rollo.dropDragHere")
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.bold: true
                }
            }
        }

        MxLauflichtMagnet {
            anchors.fill: parent
            magnetId: "strip:chat-rollo"
            zoneId: StageCtrl.chatPillEdge === "bottom" ? "bottom-strip" : "center-stage"
            magnetKind: "folded-strip"
            label: "💬 KI-Chat öffnen"
            orientationDeg: rolloHost.isHorizontalEdge ? 0 : 90
            onTriggered: StageCtrl.chatSheetCollapsed = false
        }

        MouseArea {
            id: pillDragArea
            anchors.fill: parent
            hoverEnabled: true
            enabled: !rolloHost.windowDragActive
            cursorShape: pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
            property bool dragging: false
            property point pressHost: Qt.point(0, 0)
            property real dragX: 0
            property real dragY: 0

            onPressed: function(m) {
                dragging = false;
                pressHost = pillDragArea.mapToItem(rolloHost, m.x, m.y);
                dragX = collapsedPill.x;
                dragY = collapsedPill.y;
            }
            onPositionChanged: function(m) {
                if (!pressed) return;
                const cur = pillDragArea.mapToItem(rolloHost, m.x, m.y);
                if (!dragging && (Math.abs(cur.x - pressHost.x) > WinCfg.dragThresholdPx || Math.abs(cur.y - pressHost.y) > WinCfg.dragThresholdPx))
                    dragging = true;
                if (dragging) {
                    dragX = Math.max(4, Math.min(rolloHost.width - collapsedPill.width - 4, cur.x - collapsedPill.width * 0.5));
                    dragY = Math.max(4, Math.min(rolloHost.height - collapsedPill.height - 4, cur.y - collapsedPill.height * 0.5));
                }
            }
            onReleased: function(m) {
                if (dragging) {
                    const cur = pillDragArea.mapToItem(rolloHost, m.x, m.y);
                    const rx = cur.x / Math.max(1, rolloHost.width);
                    const ry = cur.y / Math.max(1, rolloHost.height);
                    if (rx > 0.28 && rx < 0.72 && ry > 0.24 && ry < 0.74) {
                        rolloHost.centeredMode = true;
                        StageCtrl.chatSheetCollapsed = false;
                    } else {
                        rolloHost.centeredMode = false;
                        StageCtrl.snapChatPillToNearestEdge(rx, ry);
                    }
                    dragging = false;
                } else {
                    StageCtrl.chatSheetCollapsed = false;
                }
            }
        }
    }

    MxChatRolloWindow {
        id: rolloWin
        visible: !StageCtrl.chatSheetCollapsed
        readonly property real ratio: Math.max(WinCfg.rolloMinRatio, Math.min(WinCfg.rolloMaxRatio, StageCtrl.chatSnapRatio))

        width: rolloHost.centeredMode
               ? Math.round(rolloHost.width * rolloHost.centerWidthRatio)
               : (rolloHost.isHorizontalEdge ? (rolloHost.width - 12) : Math.round(rolloHost.width * ratio))
        height: rolloHost.centeredMode
                ? Math.round(rolloHost.height * rolloHost.centerHeightRatio)
                : (rolloHost.isHorizontalEdge ? Math.round(rolloHost.height * ratio) : (rolloHost.height - 8))
        x: rolloHost.centeredMode
           ? Math.round((rolloHost.width - width) * 0.5)
           : (StageCtrl.chatPillEdge === "right" ? (rolloHost.width - width - 6) : 6)
        y: rolloHost.centeredMode
           ? Math.round((rolloHost.height - height) * 0.5)
           : (StageCtrl.chatPillEdge === "bottom" ? (rolloHost.height - height - 4) : 4)

        Behavior on x { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }
        Behavior on y { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }
        Behavior on width { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }
        Behavior on height { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }

        windowId: "chat-rollo"
        windowTitle: AiEngine.welcomeDraftActive ? I18n.t("sidebar.newChat") : AiEngine.activeConversationTitle
        windowIconKey: "window.sendToAi"
        centeredMode: rolloHost.centeredMode
        activeSnapRatio: StageCtrl.chatSnapRatio
        highlightDropBorder: rolloHost.windowDropHovered

        gridManaged: false
        windowPreset: "rollo"

        onFoldRequested: StageCtrl.chatSheetCollapsed = true
        onToggleCenterRequested: { rolloHost.centeredMode = !rolloHost.centeredMode; }
        onSnapRatioSelected: function(r) { rolloHost.centeredMode = false; StageCtrl.chatSnapRatio = r; }
        onCustomBeadDragged: function(gx, gy) { rolloHost.applyRolloWindowMove(gx, gy); }

        NativeChatWorkspace {
            anchors.fill: parent
            embeddedInSnapDock: true
            onOpenModelSelectorRequested: rolloHost.openModelSelectorRequested()
            onOpenFilePickerRequested: rolloHost.openFilePickerRequested()
            onOpenSketchRequested: DesktopGrid.spawnCapsule("sketch", "Skizzenbrett", "✒️", "", false)
        }

        MxSchiebeGriff {
            visible: rolloHost.centeredMode || StageCtrl.chatPillEdge === "left"
            orientation: Qt.Vertical
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.right: parent.right; anchors.rightMargin: -5
            onDragMoved: function(gx, gy) { rolloHost.applyRolloEdgeResize(gx, gy); }
            onDoubleClickedGrip: StageCtrl.chatSheetCollapsed = true
        }
        MxSchiebeGriff {
            visible: rolloHost.centeredMode || StageCtrl.chatPillEdge === "right"
            orientation: Qt.Vertical
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.leftMargin: -5
            onDragMoved: function(gx, gy) { rolloHost.applyRolloEdgeResize(gx, gy); }
            onDoubleClickedGrip: StageCtrl.chatSheetCollapsed = true
        }
        MxSchiebeGriff {
            visible: rolloHost.centeredMode || StageCtrl.chatPillEdge === "top"
            orientation: Qt.Horizontal
            anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.bottomMargin: -5
            onDragMoved: function(gx, gy) { rolloHost.applyRolloEdgeResize(gx, gy); }
            onDoubleClickedGrip: StageCtrl.chatSheetCollapsed = true
        }
        MxSchiebeGriff {
            visible: rolloHost.centeredMode || StageCtrl.chatPillEdge === "bottom"
            orientation: Qt.Horizontal
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top; anchors.topMargin: -5
            onDragMoved: function(gx, gy) { rolloHost.applyRolloEdgeResize(gx, gy); }
            onDoubleClickedGrip: StageCtrl.chatSheetCollapsed = true
        }
    }
}
