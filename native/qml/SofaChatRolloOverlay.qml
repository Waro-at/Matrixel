import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: rolloHost
    anchors.fill: parent

    property string contextTitle: ""
    property Item backdropBlurSource: null
    property bool gripDragging: false
    property real liveDragRatio: StageCtrl.chatSnapRatio
    property bool collapsedProzenteOffen: false

    signal openModelSelectorRequested()
    signal openFilePickerRequested()

    Connections {
        target: AiEngine
        function onAttachmentChanged() {
            if (AiEngine.hasAttachment && StageCtrl.chatSheetCollapsed) {
                StageCtrl.chatSheetCollapsed = false;
            }
        }
    }

    readonly property string edge: StageCtrl.chatPillEdge
    readonly property bool isHorizontalEdge: edge === "top" || edge === "bottom"
    readonly property bool windowDragActive: DesktopGrid.draggingInstanceId.length > 0
    readonly property bool windowDropHovered: windowDragActive
                                              && DesktopGrid.activeDragOutcome
                                              && String(DesktopGrid.activeDragOutcome.kind || "") === "chat-drop"
    readonly property bool sheetVisible: !StageCtrl.chatSheetCollapsed || gripDragging
    readonly property var collapsedPresets: [0.35, 0.55, 0.80, 1.00]
    readonly property var quickSnapSteps: [0.0, 0.35, 0.55, 0.80, 1.00]

    readonly property real pillCenterX: !sheetVisible
                                        ? (collapsedPill.x + collapsedPill.width * 0.5)
                                        : (rolloSheet.x + rolloGripBar.x + rolloGripBar.width * 0.5)
    readonly property real pillCenterY: !sheetVisible
                                        ? (collapsedPill.y + collapsedPill.height * 0.5)
                                        : (rolloSheet.y + rolloGripBar.y + rolloGripBar.height * 0.5)

    function computeRatioFromGlobal(globalX, globalY) {
        const pt = rolloHost.mapFromGlobal(globalX, globalY);
        if (edge === "bottom") return (rolloHost.height - pt.y) / Math.max(1, rolloHost.height);
        if (edge === "top") return pt.y / Math.max(1, rolloHost.height);
        if (edge === "left") return pt.x / Math.max(1, rolloHost.width);
        return (rolloHost.width - pt.x) / Math.max(1, rolloHost.width);
    }

    function stepRolloByThird(upward) {
        const steps = [0.34, 0.67, 1.0];
        if (StageCtrl.chatSheetCollapsed) {
            StageCtrl.chatSnapRatio = upward ? 0.34 : 1.0;
            StageCtrl.chatSheetCollapsed = false;
            collapsedProzenteOffen = false;
            return;
        }
        const cur = StageCtrl.chatSnapRatio;
        if (upward) {
            for (let i = 0; i < steps.length; ++i) {
                if (steps[i] > cur + 0.08) {
                    StageCtrl.chatSnapRatio = steps[i];
                    return;
                }
            }
            StageCtrl.chatSheetCollapsed = true;
        } else {
            for (let i = steps.length - 1; i >= 0; --i) {
                if (steps[i] < cur - 0.08) {
                    StageCtrl.chatSnapRatio = steps[i];
                    return;
                }
            }
            StageCtrl.chatSheetCollapsed = true;
        }
    }

    function beginLivePull() {
        liveDragRatio = StageCtrl.chatSheetCollapsed ? 0.08 : StageCtrl.chatSnapRatio;
        StageCtrl.chatSheetCollapsed = false;
        gripDragging = true;
    }

    function updateLivePull(globalX, globalY) {
        const rawR = computeRatioFromGlobal(globalX, globalY);
        const r = rawR >= 0.985 ? 1.0 : rawR;
        liveDragRatio = Math.max(0.04, Math.min(1.0, r));
        if (r >= 0.22) StageCtrl.chatSnapRatio = Math.min(1.0, r);
    }

    function finishLivePull() {
        const finalR = liveDragRatio;
        gripDragging = false;
        if (finalR < 0.16) {
            StageCtrl.chatSheetCollapsed = true;
            collapsedProzenteOffen = false;
        } else {
            StageCtrl.chatSnapRatio = Math.max(0.24, Math.min(1.0, finalR));
            StageCtrl.chatSheetCollapsed = false;
        }
    }

    function acceptExternalDrop(drop) {
        let attached = false;
        if (drop.hasUrls && drop.urls.length > 0) {
            for (let i = 0; i < drop.urls.length; ++i) {
                let p = String(drop.urls[i]).replace(/^file:\/\//, "");
                if (p.length > 0) {
                    AiEngine.attachFileForContext(decodeURIComponent(p), false);
                    attached = true;
                }
            }
        } else if (drop.hasText && String(drop.text).trim().length > 0) {
            AiEngine.attachWindowContext("Ablage", String(drop.text));
            attached = true;
        }
        if (attached) {
            StageCtrl.chatSheetCollapsed = false;
            StageCtrl.showOsToast("In Chateingabe übernommen");
        }
    }

    // ─── 1. MITTIGE EINGEKLAPPTE CHAT-LASCHE (0% Zustand) ───
    Rectangle {
        id: collapsedPill
        visible: !rolloHost.sheetVisible
        readonly property bool dropMode: rolloHost.windowDragActive || extPillDrop.containsDrag
        readonly property bool showPcts: !dropMode && rolloHost.collapsedProzenteOffen
        readonly property bool inFullStageSlim: false // Chat-Ei ragt bewusst auch im Bühnenmodus greifbar unten rein!

        width: dropMode
               ? 268
               : (rolloHost.isHorizontalEdge
                  ? (showPcts ? (collapsedRow.implicitWidth + 24) : (inFullStageSlim ? 92 : 68))
                  : (inFullStageSlim ? 4 : 32))
        height: dropMode
                ? 34
                : (rolloHost.isHorizontalEdge
                   ? (inFullStageSlim ? 4 : 28)
                   : (showPcts ? (collapsedCol.implicitHeight + 24) : (inFullStageSlim ? 92 : 68)))
        radius: inFullStageSlim ? Math.min(2, Design.radiusTrack) : Math.min(Math.min(width, height) * 0.5, Design.radiusPanel)

        x: {
            if (collapsedDragMa.edgeMoving) return collapsedDragMa.dragX;
            if (rolloHost.edge === "left") return inFullStageSlim ? 0 : 6;
            if (rolloHost.edge === "right") return Math.max(0, rolloHost.width - width - (inFullStageSlim ? 0 : 6));
            return Math.round((rolloHost.width - width) * 0.5);
        }
        y: {
            if (collapsedDragMa.edgeMoving) return collapsedDragMa.dragY;
            if (rolloHost.edge === "top") return inFullStageSlim ? 0 : 6;
            if (rolloHost.edge === "bottom") return Math.max(0, rolloHost.height - height - (inFullStageSlim ? 0 : 4));
            return Math.round((rolloHost.height - height) * 0.5);
        }

        Behavior on width { NumberAnimation { duration: 130; easing.type: Easing.OutCubic } }
        Behavior on height { NumberAnimation { duration: 130; easing.type: Easing.OutCubic } }

        color: (rolloHost.windowDropHovered || extPillDrop.containsDrag)
               ? Design.activeItemBg
               : (collapsedDragMa.containsMouse || showPcts ? Design.surfaceElevated : Design.surface)
        border.width: (rolloHost.windowDropHovered || extPillDrop.containsDrag || collapsedDragMa.containsMouse || showPcts) ? 1.5 : 1
        border.color: (rolloHost.windowDropHovered || extPillDrop.containsDrag)
                      ? Design.emerald
                      : (collapsedDragMa.containsMouse || showPcts ? Design.accent : Design.border)

        DropArea {
            id: extPillDrop
            anchors.fill: parent
            onDropped: function(drop) { rolloHost.acceptExternalDrop(drop); }
        }

        MouseArea {
            id: collapsedDragMa
            anchors.fill: parent
            hoverEnabled: true
            preventStealing: true
            acceptedButtons: Qt.AllButtons
            enabled: !rolloHost.windowDragActive
            cursorShape: pressed ? Qt.ClosedHandCursor : Qt.PointingHandCursor
            property point pressG: Qt.point(0, 0)
            property bool edgeMoving: false
            property real dragX: 0
            property real dragY: 0

            onWheel: function(w) { w.accepted = true; }
            onPressed: function(m) {
                pressG = collapsedDragMa.mapToGlobal(m.x, m.y);
                edgeMoving = false;
                dragX = collapsedPill.x;
                dragY = collapsedPill.y;
            }
            onPositionChanged: function(m) {
                if (!pressed) return;
                const g = collapsedDragMa.mapToGlobal(m.x, m.y);
                const dx = g.x - pressG.x;
                const dy = g.y - pressG.y;
                if (!edgeMoving && !rolloHost.gripDragging && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
                    const pullInward = (rolloHost.edge === "bottom" && dy < -8 && Math.abs(dy) > Math.abs(dx))
                                       || (rolloHost.edge === "top" && dy > 8 && Math.abs(dy) > Math.abs(dx))
                                       || (rolloHost.edge === "left" && dx > 8 && Math.abs(dx) > Math.abs(dy))
                                       || (rolloHost.edge === "right" && dx < -8 && Math.abs(dx) > Math.abs(dy));
                    if (pullInward) rolloHost.beginLivePull();
                    else edgeMoving = true;
                }
                if (rolloHost.gripDragging) {
                    rolloHost.updateLivePull(g.x, g.y);
                } else if (edgeMoving) {
                    const cur = rolloHost.mapFromGlobal(g.x, g.y);
                    dragX = Math.max(4, Math.min(rolloHost.width - collapsedPill.width - 4, cur.x - collapsedPill.width * 0.5));
                    dragY = Math.max(4, Math.min(rolloHost.height - collapsedPill.height - 4, cur.y - collapsedPill.height * 0.5));
                }
            }
            onReleased: function(m) {
                if (rolloHost.gripDragging) {
                    rolloHost.finishLivePull();
                } else if (edgeMoving) {
                    const g = collapsedDragMa.mapToGlobal(m.x, m.y);
                    const cur = rolloHost.mapFromGlobal(g.x, g.y);
                    StageCtrl.snapChatPillToNearestEdge(cur.x / Math.max(1, rolloHost.width), cur.y / Math.max(1, rolloHost.height));
                    edgeMoving = false;
                } else if (m.button === Qt.LeftButton) {
                    rolloHost.stepRolloByThird(true);
                } else {
                    rolloHost.collapsedProzenteOffen = !rolloHost.collapsedProzenteOffen;
                }
            }
        }

        Row {
            visible: collapsedPill.dropMode
            anchors.centerIn: parent
            spacing: 6
            MxVectorIcon { y: 2; width: 15; height: 15; shape: "winAi"; strokeColor: Design.emerald }
            Text {
                text: (rolloHost.windowDropHovered || extPillDrop.containsDrag)
                      ? "Loslassen → In Chateingabe"
                      : "Hierher ziehen → In Chateingabe"
                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
            }
        }

        Row {
            id: collapsedRow
            visible: !collapsedPill.dropMode && !collapsedPill.inFullStageSlim && rolloHost.isHorizontalEdge
            x: Math.round((parent.width - width) * 0.5)
            y: Math.round((parent.height - height) * 0.5)
            height: 20
            spacing: 6

            MxVectorIcon {
                y: 2; width: 16; height: 16; shape: "winAi"; lineWidth: 1.6; strokeColor: Design.accent
            }

            Repeater {
                model: collapsedPill.showPcts ? rolloHost.collapsedPresets : []
                delegate: Rectangle {
                    readonly property bool act: Math.abs(StageCtrl.chatSnapRatio - modelData) < 0.04
                    width: cpTxt.implicitWidth + 10; height: 20; radius: Math.min(10, Design.radiusChip)
                    color: act ? Design.withAlpha(Design.accent, 0.22) : (cpMa.containsMouse ? Design.withAlpha(Design.accent, 0.12) : "transparent")
                    Text {
                        id: cpTxt; anchors.centerIn: parent
                        text: Math.round(modelData * 100) + "%"
                        color: parent.act ? Design.accent : Design.textPrimary
                        font.family: Design.fontMono; font.pixelSize: 11; font.weight: (parent.act) ? Font.Medium : Font.Normal
                    }
                    MouseArea {
                        id: cpMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            StageCtrl.chatSnapRatio = modelData;
                            StageCtrl.chatSheetCollapsed = false;
                            rolloHost.collapsedProzenteOffen = false;
                        }
                    }
                }
            }
        }

        Column {
            id: collapsedCol
            visible: !collapsedPill.dropMode && !collapsedPill.inFullStageSlim && !rolloHost.isHorizontalEdge
            x: Math.round((parent.width - width) * 0.5)
            y: Math.round((parent.height - height) * 0.5)
            spacing: 5
            MxVectorIcon {
                x: Math.round((parent.width - width) * 0.5)
                width: 16; height: 16; shape: "winAi"; lineWidth: 1.6; strokeColor: Design.accent
            }
            Repeater {
                model: collapsedPill.showPcts ? rolloHost.collapsedPresets : []
                delegate: Rectangle {
                    width: 24; height: 18; radius: Math.min(9, Design.radiusChip)
                    color: Math.abs(StageCtrl.chatSnapRatio - modelData) < 0.04 ? Design.withAlpha(Design.accent, 0.22) : "transparent"
                    Text {
                        anchors.centerIn: parent; text: Math.round(modelData * 100)
                        color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 9
                    }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            StageCtrl.chatSnapRatio = modelData;
                            StageCtrl.chatSheetCollapsed = false;
                            rolloHost.collapsedProzenteOffen = false;
                        }
                    }
                }
            }
        }

        MxLauflichtMagnet {
            anchors.fill: parent
            magnetId: "strip:chat-rollo"
            zoneId: rolloHost.edge === "bottom" ? "bottom-strip" : "center-stage"
            magnetKind: "folded-strip"
            label: "KI-Chat öffnen"
            orientationDeg: rolloHost.isHorizontalEdge ? 0 : 90
            onTriggered: StageCtrl.chatSheetCollapsed = false
        }
    }

    // ─── 2. AUFGEZOGENES ROLLO (Durchgehende, 100 % klickdichte Griffkante OHNE störende Prozent-Pille!) ───
    Rectangle {
        id: rolloSheet
        visible: rolloHost.sheetVisible
        readonly property real ratio: rolloHost.gripDragging
                                      ? rolloHost.liveDragRatio
                                      : Math.max(0.22, Math.min(1.0, StageCtrl.chatSnapRatio))

        readonly property int minSheetH: rolloGripBar.height
                                         + (rolloHost.edge === "bottom" ? rolloChatWs.minimumComfortableHeight : 224)
        x: rolloHost.edge === "right" ? Math.round(rolloHost.width - width) : 0
        y: rolloHost.edge === "bottom" ? Math.round(rolloHost.height - height) : 0
        width: rolloHost.isHorizontalEdge ? rolloHost.width : Math.max(36, Math.round(rolloHost.width * ratio))
        height: rolloHost.isHorizontalEdge
                ? Math.max(34, Math.min(rolloHost.height,
                    Math.max(Math.round(rolloHost.height * ratio), minSheetH)))
                : rolloHost.height
        clip: true

        Behavior on width { enabled: !rolloHost.gripDragging; NumberAnimation { duration: Math.max(60, Math.round(140 * MxHardware.motionScale)); easing.type: Easing.OutCubic } }
        Behavior on height { enabled: !rolloHost.gripDragging; NumberAnimation { duration: Math.max(55, Math.round(110 * MxHardware.motionScale)); easing.type: Easing.OutCubic } }

        radius: ratio >= 0.99 ? 0 : Design.radiusPanel
        opacity: (MxHardware.tierIndex > 0 && rolloHost.gripDragging && ratio < 0.16) ? Math.max(0.45, ratio / 0.16) : 1.0
        color: Design.hasBevel ? Design.surface : "transparent"
        border.width: rolloHost.windowDropHovered ? 2 : (Design.hasBevel ? 1 : 0)
        border.color: rolloHost.windowDropHovered ? Design.emerald : Design.border

        MxGlassPanel {
            visible: !Design.hasBevel
            anchors.fill: parent
            blurSource: rolloHost.backdropBlurSource
            cornerRadius: rolloSheet.radius // Abgeleitet von rolloSheet (Design.radiusWindow)
            surfaceColor: Design.surface
            baseOpacity: Math.max(0.84, Design.glassOpacity)
            topRimColor: rolloHost.windowDropHovered ? Design.emerald : Design.topRimColor
            bottomRimColor: rolloHost.windowDropHovered ? Design.emerald : Design.bottomRimColor
            rimWidth: rolloHost.windowDropHovered ? 2 : Math.max(1, Design.borderWidth)
        }

        // Fängt sämtliche Klicks & Mausräder im Rollo-Körper ab -> 0% Durchgreifen auf darunterliegende Fenster!
        MouseArea {
            anchors.fill: parent
            preventStealing: true
            acceptedButtons: Qt.AllButtons
            onWheel: function(w) { w.accepted = true; }
        }

        DropArea {
            anchors.fill: parent
            onDropped: function(drop) { rolloHost.acceptExternalDrop(drop); }
        }

        Item {
            anchors.fill: parent
            anchors.topMargin: rolloHost.edge === "bottom" ? rolloGripBar.height : 0
            anchors.bottomMargin: rolloHost.edge === "top" ? rolloGripBar.height : 0
            anchors.leftMargin: rolloHost.edge === "right" ? rolloGripBar.width : 0
            anchors.rightMargin: rolloHost.edge === "left" ? rolloGripBar.width : 0

            NativeChatWorkspace {
                id: rolloChatWs
                anchors.fill: parent
                embeddedInSnapDock: true
                onOpenModelSelectorRequested: rolloHost.openModelSelectorRequested()
                onOpenFilePickerRequested: rolloHost.openFilePickerRequested()
                onOpenSketchRequested: {
                    if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.45;
                    DesktopGrid.spawnCapsule("sketch", "Skizzenbrett", "✒️", "", false);
                }
            }
        }

        // Ruhige, durchgehende Zieh-Kante über die volle Breite/Höhe (ersetzt die alte Prozent-Pille komplett)
        Rectangle {
            id: rolloGripBar
            z: 30
            readonly property bool horiz: rolloHost.isHorizontalEdge
            x: rolloHost.edge === "left" ? (parent.width - width) : 0
            y: rolloHost.edge === "top" ? (parent.height - height) : 0
            width: horiz ? parent.width : 22
            height: horiz ? 20 : parent.height
            color: gripMa.containsMouse || rolloHost.gripDragging
                   ? Design.surfaceElevated
                   : Design.surface

            Rectangle {
                visible: parent.horiz
                anchors.bottom: rolloHost.edge === "bottom" ? parent.bottom : undefined
                anchors.top: rolloHost.edge === "top" ? parent.top : undefined
                anchors.left: parent.left
                anchors.right: parent.right
                height: 1
                color: Design.divider
            }

            // Dezente Zieh-Rille in der Mitte (wie bei einer echten Schublade)
            Rectangle {
                anchors.centerIn: parent
                width: rolloGripBar.horiz ? (gripMa.containsMouse || rolloHost.gripDragging ? 64 : 44) : 4
                height: rolloGripBar.horiz ? 4 : (gripMa.containsMouse || rolloHost.gripDragging ? 64 : 44)
                radius: Math.min(2, Design.radiusTrack)
                color: (gripMa.containsMouse || rolloHost.gripDragging)
                       ? Design.accent
                       : Design.withAlpha(Design.textMuted, 0.42)
                Behavior on width { NumberAnimation { duration: 110 } }
                Behavior on height { NumberAnimation { duration: 110 } }
            }

            MouseArea {
                id: gripMa
                anchors.fill: parent
                hoverEnabled: true
                preventStealing: true
                acceptedButtons: Qt.AllButtons
                cursorShape: rolloGripBar.horiz ? Qt.SplitVCursor : Qt.SplitHCursor
                property point startG: Qt.point(0, 0)
                property bool movedEnough: false

                onWheel: function(w) { w.accepted = true; }
                onPressed: function(m) {
                    if (m.button !== Qt.LeftButton) return;
                    startG = gripMa.mapToGlobal(m.x, m.y);
                    movedEnough = false;
                }
                onPositionChanged: function(m) {
                    if (!(m.buttons & Qt.LeftButton)) return;
                    const g = gripMa.mapToGlobal(m.x, m.y);
                    const delta = rolloGripBar.horiz ? Math.abs(g.y - startG.y) : Math.abs(g.x - startG.x);
                    if (!movedEnough && delta > 3) {
                        movedEnough = true;
                        rolloHost.beginLivePull();
                    }
                    if (movedEnough) {
                        rolloHost.updateLivePull(g.x, g.y);
                    }
                }
                onReleased: function(m) {
                    if (movedEnough || rolloHost.gripDragging) {
                        rolloHost.finishLivePull();
                    } else if (m.button === Qt.LeftButton) {
                        rolloHost.stepRolloByThird(true);
                    } else if (m.button === Qt.RightButton) {
                        rolloHost.stepRolloByThird(false);
                    }
                    movedEnough = false;
                }
                onDoubleClicked: {
                    StageCtrl.chatSheetCollapsed = true;
                }
            }

            // Dezente Einklapp-Taste rechts außen auf der Griffleiste (nur bei Hover sichtbar, 0 Zahlenlärm!)
            Rectangle {
                visible: rolloGripBar.horiz && (gripMa.containsMouse || foldBtnMa.containsMouse)
                anchors.right: parent.right
                anchors.rightMargin: 10
                anchors.verticalCenter: parent.verticalCenter
                width: 24; height: 16; radius: Math.min(8, Design.radiusControl)
                color: foldBtnMa.containsMouse ? Design.withAlpha(Design.accent, 0.22) : "transparent"
                Text {
                    anchors.centerIn: parent
                    text: rolloHost.edge === "bottom" ? "▾" : "▴"
                    color: foldBtnMa.containsMouse ? Design.accent : Design.textMuted
                    font.pixelSize: 11; font.weight: Font.Medium
                }
                MouseArea {
                    id: foldBtnMa
                    anchors.fill: parent
                    hoverEnabled: true
                    preventStealing: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: StageCtrl.chatSheetCollapsed = true
                }
            }
        }
    }
}
