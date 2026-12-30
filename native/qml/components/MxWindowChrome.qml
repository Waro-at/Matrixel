import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

/**
 * Einzige visuelle Fensterschale für ALLE MxWindowBase-Unterklassen im Betriebssystem:
 *  - Schwebende 1-Reihen-Perle oben (MxIconRow)
 *  - Geclippter, design-treuer Rahmenkörper (keine fremden weißen Kästen, keine Überlappung)
 *  - 4 dynamisch skalierbare Kanten-Pfeilpillen (MxEdgeArrowPill)
 */
Item {
    id: chromeRoot
    property var winRoot: null

    readonly property bool frameHovered: winHover.hovered || (winBeadActions.popoverOpen)
    readonly property string resolvedIcon: !winRoot ? ""
                                           : (winRoot.windowIconText.length > 0 ? winRoot.windowIconText : Design.icon(winRoot.windowIconKey))
    readonly property string resolvedTitle: !winRoot ? ""
                                            : (winRoot.windowTitle.length > 0 ? winRoot.windowTitle : I18n.t("window.defaultTitle"))
    readonly property int effBeadH: winRoot ? winRoot.effectiveBeadHeight : WinCfg.beadHeight
    readonly property int effTopOff: winRoot ? winRoot.effectiveTopOffset : WinCfg.topFrameOffset
    readonly property real pillScale: winRoot ? winRoot.effectiveEdgePillScale : 1.0
    readonly property real maxBeadW: Math.max(WinCfg.beadMinWidth, width - 12)
    readonly property real titleNaturalW: Math.min(Math.max(WinCfg.beadTitleMinWidth, titleInnerRow.implicitWidth + 8), Math.max(96, maxBeadW * 0.52))

    transform: Translate {
        x: winRoot ? winRoot.dragOffsetX : 0
        y: winRoot ? winRoot.dragOffsetY : 0
    }

    HoverHandler { id: winHover }

    readonly property bool isFullStage: !!(winRoot && (winRoot.fullStageMode || winRoot.windowRealm === "full-stage"))

    // 1. SCHWEBENDE 1-REIHEN-TITELPERLE (verschwindet in Modus 3 Hauptbühne Voll restlos!)
    Rectangle {
        id: windowBead
        visible: !chromeRoot.isFullStage
        z: 20
        x: Math.round((parent.width - width) * 0.5)
        y: 0
        height: chromeRoot.effBeadH
        width: Math.round(Math.min(chromeRoot.maxBeadW,
                        Math.max(WinCfg.beadMinWidth, chromeRoot.titleNaturalW + winBeadActions.implicitWidth + 28)))
        radius: Math.min(height * 0.5, Design.radiusBead)
        color: Design.beadGlassBg
        border.width: beadMagnet.magnetActive ? 2.5 : 1
        border.color: (beadDragHandler.active || bodyDragHandler.active || (winRoot && (winRoot.draggingActive || winRoot.highlightDropBorder)))
                      ? Design.accent
                      : (chromeRoot.frameHovered ? Design.activeItemBorder : Design.withAlpha(Design.cardBorder, 0.82))

        Rectangle {
            visible: !Design.hasBevel && width > 4
            anchors.top: parent.top
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.leftMargin: Math.max(10, Math.ceil(parent.radius) + 1)
            anchors.rightMargin: Math.max(10, Math.ceil(parent.radius) + 1)
            anchors.topMargin: Math.max(1, Math.ceil(parent.border.width))
            height: 1
            color: Design.topHighlightColor
        }

        MxLauflichtMagnet {
            id: beadMagnet
            anchors.fill: parent
            magnetId: winRoot ? ("bead:" + winRoot.windowId) : "bead"
            zoneId: {
                if (!winRoot) return "center-stage";
                if (winRoot.windowRealm === "left-column") return "left-dock";
                if (winRoot.windowRealm === "right-column") return "right-dock";
                return "center-stage";
            }
            magnetKind: "bead"
            label: chromeRoot.resolvedTitle
            orientationDeg: 0
            onTriggered: if (winRoot) winRoot.triggerPrimaryBeadMagnet()
        }

        RowLayout {
            id: beadRow
            anchors.fill: parent
            anchors.leftMargin: 10
            anchors.rightMargin: 7
            spacing: 5

            Item {
                Layout.fillWidth: true
                Layout.minimumWidth: WinCfg.beadTitleMinWidth
                Layout.fillHeight: true
                implicitWidth: titleInnerRow.implicitWidth

                RowLayout {
                    id: titleInnerRow
                    anchors.fill: parent
                    spacing: 5
                    Text {
                        text: chromeRoot.resolvedIcon
                        color: Design.textPrimary
                        font.pixelSize: Math.max(17, Math.round(chromeRoot.effBeadH * 0.58))
                    }
                    Text {
                        Layout.fillWidth: true
                        text: chromeRoot.resolvedTitle
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: Math.max(11, Math.round(chromeRoot.effBeadH * 0.44))
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                    }
                    Text {
                        visible: !!(winRoot && winRoot.kiLocked)
                        text: Design.icon("windowBead.lock")
                        color: Design.warningFg
                        font.pixelSize: 15
                    }
                }

                HoverHandler {
                    cursorShape: !(winRoot && winRoot.dragEnabled)
                                 ? Qt.ArrowCursor
                                 : (beadDragHandler.active ? Qt.ClosedHandCursor : Qt.OpenHandCursor)
                }

                TapHandler {
                    acceptedButtons: Qt.LeftButton
                    onTapped: if (winRoot) winRoot.triggerPrimaryBeadMagnet()
                }

                DragHandler {
                    id: beadDragHandler
                    enabled: !!(winRoot && winRoot.dragEnabled)
                    target: null
                    dragThreshold: Math.max(4, WinCfg.dragThresholdPx)
                    acceptedButtons: Qt.LeftButton

                    onActiveChanged: {
                        if (!winRoot) return;
                        if (active) {
                            const pressSc = beadDragHandler.centroid.scenePressPosition;
                            const curSc = beadDragHandler.centroid.scenePosition;
                            winRoot.beginSceneDrag(pressSc.x, pressSc.y);
                            winRoot.updateSceneDrag(curSc.x, curSc.y);
                        } else {
                            winRoot.commitBeadDrag();
                        }
                    }
                    onCentroidChanged: {
                        if (active && winRoot) {
                            const curSc = beadDragHandler.centroid.scenePosition;
                            winRoot.updateSceneDrag(curSc.x, curSc.y);
                        }
                    }
                }
            }

            // ALLE FENSTER-SYMBOLE STRIKT IN EINER REIHE (MxIconRow)
            MxIconRow {
                id: winBeadActions
                Layout.alignment: Qt.AlignVCenter
                availableWidth: Math.max(48, chromeRoot.maxBeadW - chromeRoot.titleNaturalW - 28)
                Layout.preferredWidth: implicitWidth
                items: winRoot ? winRoot.beadButtons : []
                opacity: (chromeRoot.frameHovered || (winRoot && winRoot.forceShowBeadIcons))
                         ? 1.0
                         : WinCfg.calmIdleOpacity
                Behavior on opacity { NumberAnimation { duration: WinCfg.animFastMs } }
                onActionTriggered: function(actId) {
                    if (winRoot) winRoot.triggerBeadAction(actId);
                }
            }
        }
    }

    // 2. GECLIPPTER FENSTERKÖRPER
    Rectangle {
        id: frameBody
        anchors.fill: parent
        anchors.topMargin: chromeRoot.effTopOff
        radius: chromeRoot.isFullStage ? 0 : Design.radiusWindow
        color: chromeRoot.isFullStage ? Design.surface : ((winRoot && winRoot.surfaceRole === "sidebar") ? Design.sidebarBg : Design.surface)
        border.width: chromeRoot.isFullStage ? 0
                      : (((winRoot && (winRoot.draggingActive || winRoot.highlightDropBorder)) || bodyDragHandler.active)
                         ? Math.max(2, Design.borderWidth + 1) : Math.max(1, Design.borderWidth))
        border.color: (winRoot && winRoot.highlightDropBorder)
                      ? Design.emerald
                      : (((winRoot && winRoot.draggingActive) || bodyDragHandler.active)
                         ? Design.accent
                         : (chromeRoot.frameHovered ? Design.activeItemBorder : Design.withAlpha(Design.cardBorder, 0.78)))
        clip: true
        opacity: ((winRoot && winRoot.draggingActive) || bodyDragHandler.active) ? 0.88 : 1.0

        Behavior on opacity { NumberAnimation { duration: WinCfg.animFastMs } }

        HoverHandler {
            enabled: bodyDragHandler.active
            cursorShape: Qt.ClosedHandCursor
        }

        DragHandler {
            id: bodyDragHandler
            enabled: !!(winRoot && winRoot.dragEnabled && winRoot.bodyDragEnabled && !winRoot.fullStageMode)
            target: null
            dragThreshold: Math.max(10, WinCfg.dragThresholdPx * 2)
            acceptedButtons: Qt.LeftButton

            onActiveChanged: {
                if (!winRoot) return;
                if (active) {
                    const pressSc = bodyDragHandler.centroid.scenePressPosition;
                    const curSc = bodyDragHandler.centroid.scenePosition;
                    winRoot.beginSceneDrag(pressSc.x, pressSc.y);
                    winRoot.updateSceneDrag(curSc.x, curSc.y);
                } else {
                    winRoot.commitBeadDrag();
                }
            }
            onCentroidChanged: {
                if (active && winRoot) {
                    const curSc = bodyDragHandler.centroid.scenePosition;
                    winRoot.updateSceneDrag(curSc.x, curSc.y);
                }
            }
        }

        // Verschweißte Nahtkanten bei gekoppelten Fenstern (entfernt innere Eckenrundung & Doppelrahmen!)
        Rectangle {
            visible: !chromeRoot.isFullStage && !!(winRoot && winRoot.bondRight)
            anchors.right: parent.right; anchors.top: parent.top; anchors.bottom: parent.bottom
            width: Math.max(2, frameBody.radius); color: frameBody.color; z: -1
            Rectangle { anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; height: frameBody.border.width; color: frameBody.border.color }
            Rectangle { anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right; height: frameBody.border.width; color: frameBody.border.color }
        }
        Rectangle {
            visible: !chromeRoot.isFullStage && !!(winRoot && winRoot.bondLeft)
            anchors.left: parent.left; anchors.top: parent.top; anchors.bottom: parent.bottom
            width: Math.max(2, frameBody.radius); color: frameBody.color; z: -1
            Rectangle { anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; height: frameBody.border.width; color: frameBody.border.color }
            Rectangle { anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right; height: frameBody.border.width; color: frameBody.border.color }
        }
        Rectangle {
            visible: !chromeRoot.isFullStage && !!(winRoot && winRoot.bondBottom)
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right
            height: Math.max(2, frameBody.radius); color: frameBody.color; z: -1
            Rectangle { anchors.left: parent.left; anchors.top: parent.top; anchors.bottom: parent.bottom; width: frameBody.border.width; color: frameBody.border.color }
            Rectangle { anchors.right: parent.right; anchors.top: parent.top; anchors.bottom: parent.bottom; width: frameBody.border.width; color: frameBody.border.color }
        }
        Rectangle {
            visible: !chromeRoot.isFullStage && !!(winRoot && winRoot.bondTop)
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: Math.max(2, frameBody.radius); color: frameBody.color; z: -1
            Rectangle { anchors.left: parent.left; anchors.top: parent.top; anchors.bottom: parent.bottom; width: frameBody.border.width; color: frameBody.border.color }
            Rectangle { anchors.right: parent.right; anchors.top: parent.top; anchors.bottom: parent.bottom; width: frameBody.border.width; color: frameBody.border.color }
        }

        Item {
            id: contentSlot
            objectName: "mxWindowContentSlot"
            anchors.fill: parent
        }
    }

    // 3. VIER MAGNETISCHE KANTEN-PFEILPILLEN (skalierbar für Spastik / Tremor)
    readonly property int hitThick: Math.round(WinCfg.edgeHitThickness * chromeRoot.pillScale)

    MxEdgeArrowPill {
        visible: !!(winRoot && winRoot.edgePillsVisible && !winRoot.fullStageMode && !winRoot.bondLeft)
        pillEnabled: !!(winRoot && winRoot.edgePillsEnabled)
        pillScale: chromeRoot.pillScale
        z: 24; edgeDir: "west"; instanceId: winRoot ? winRoot.windowId : ""
        stageSpaceItem: winRoot ? winRoot.stageSpaceItem : null
        chatDropX: winRoot ? winRoot.chatDropX : -9999
        chatDropY: winRoot ? winRoot.chatDropY : -9999
        frameHovered: chromeRoot.frameHovered
        x: -width * 0.5 + 0.5; y: frameBody.y + (frameBody.height - height) * 0.5
        width: chromeRoot.hitThick
        height: Math.min(120, Math.max(Math.round(44 * chromeRoot.pillScale), frameBody.height * 0.34))
    }
    MxEdgeArrowPill {
        visible: !!(winRoot && winRoot.edgePillsVisible && !winRoot.fullStageMode && !winRoot.bondRight)
        pillEnabled: !!(winRoot && winRoot.edgePillsEnabled)
        pillScale: chromeRoot.pillScale
        z: 24; edgeDir: "east"; instanceId: winRoot ? winRoot.windowId : ""
        stageSpaceItem: winRoot ? winRoot.stageSpaceItem : null
        chatDropX: winRoot ? winRoot.chatDropX : -9999
        chatDropY: winRoot ? winRoot.chatDropY : -9999
        frameHovered: chromeRoot.frameHovered
        x: parent.width - width * 0.5 - 0.5; y: frameBody.y + (frameBody.height - height) * 0.5
        width: chromeRoot.hitThick
        height: Math.min(120, Math.max(Math.round(44 * chromeRoot.pillScale), frameBody.height * 0.34))
    }
    MxEdgeArrowPill {
        visible: !!(winRoot && winRoot.edgePillsVisible && !winRoot.fullStageMode && !winRoot.bondTop)
        pillEnabled: !!(winRoot && winRoot.edgePillsEnabled)
        pillScale: chromeRoot.pillScale
        z: 24; edgeDir: "north"; instanceId: winRoot ? winRoot.windowId : ""
        stageSpaceItem: winRoot ? winRoot.stageSpaceItem : null
        chatDropX: winRoot ? winRoot.chatDropX : -9999
        chatDropY: winRoot ? winRoot.chatDropY : -9999
        frameHovered: chromeRoot.frameHovered
        x: (parent.width - width) * 0.5; y: frameBody.y - height * 0.5 + 0.5
        width: Math.min(136, Math.max(Math.round(48 * chromeRoot.pillScale), parent.width * 0.36))
        height: chromeRoot.hitThick
    }
    MxEdgeArrowPill {
        visible: !!(winRoot && winRoot.edgePillsVisible && !winRoot.fullStageMode && !winRoot.bondBottom)
        pillEnabled: !!(winRoot && winRoot.edgePillsEnabled)
        pillScale: chromeRoot.pillScale
        z: 24; edgeDir: "south"; instanceId: winRoot ? winRoot.windowId : ""
        stageSpaceItem: winRoot ? winRoot.stageSpaceItem : null
        chatDropX: winRoot ? winRoot.chatDropX : -9999
        chatDropY: winRoot ? winRoot.chatDropY : -9999
        frameHovered: chromeRoot.frameHovered
        x: (parent.width - width) * 0.5; y: parent.height - height * 0.5 - 0.5
        width: Math.min(136, Math.max(Math.round(48 * chromeRoot.pillScale), parent.width * 0.36))
        height: chromeRoot.hitThick
    }
}
