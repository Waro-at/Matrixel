import Matrixel.Native 1.0
import QtQuick
import QtQuick.Layouts
import "components"

/**
 * Kollisionsfreier 4-Wände-Slot-Allocator (+50 % größere, sofort öffnende Andockstreifen):
 *  - Leuchtstrich ohne Kreis-Hintergrund + freischwebendes Symbol daneben.
 *  - Großzügige Trefferfläche + Klick öffnet zuverlässig selbst bei leichtem Maus-Wackeln (< 10 px).
 */
Item {
    id: wallRoot
    property string wall: "center-bottom"
    property var allCapsules: []
    property var extraStrips: []
    signal extraStripActivated(string stripId)
    signal capsuleStripExpanded(string instanceId)

    readonly property bool isVertical: wall === "center-left" || wall === "center-right"
    readonly property int barLength: Math.round(WinCfg.stripLength * PersonalOs.stripScale)
    readonly property int barRestThick: Math.round(WinCfg.stripThickness * PersonalOs.stripScale)
    readonly property int barHoverThick: Math.round(WinCfg.stripHoverThickness * PersonalOs.stripScale)
    readonly property int hitCrossSpan: barHoverThick + Math.round(22 * PersonalOs.stripScale)
    readonly property int occupiedSpan: resolvedSlots.length > 0 ? Math.max(36, Math.round(36 * PersonalOs.stripScale)) : 0
    readonly property int slotGap: WinCfg.wallSlotGap

    readonly property var resolvedSlots: {
        var raw = [];
        var extra = extraStrips || [];
        for (var e = 0; e < extra.length; ++e) {
            if (extra[e] && extra[e].collapseWall === wallRoot.wall) {
                raw.push({
                    instanceId: extra[e].instanceId || ("extra-" + e),
                    title: extra[e].title || I18n.t("window.defaultTitle"),
                    icon: extra[e].icon || Design.icon("window.sendToAi"),
                    posRatio: extra[e].posRatio !== undefined ? extra[e].posRatio : 0.16,
                    isExtra: true
                });
            }
        }
        var caps = allCapsules || [];
        for (var i = 0; i < caps.length; ++i) {
            var c = caps[i];
            if (c.folded && c.collapseWall === wallRoot.wall) {
                raw.push({
                    instanceId: c.instanceId,
                    title: c.title || I18n.t("window.defaultTitle"),
                    icon: (c.icon && c.icon.length > 0) ? c.icon : Design.icon("chat.folderClosed"),
                    posRatio: c.posRatio !== undefined ? c.posRatio : 0.5,
                    isExtra: false
                });
            }
        }
        if (raw.length === 0) return [];

        raw.sort(function(a, b) { return a.posRatio - b.posRatio; });
        var span = wallRoot.isVertical ? wallRoot.height : wallRoot.width;
        var margin = WinCfg.wallMargin;
        var step = wallRoot.barLength + wallRoot.slotGap;
        if (span <= wallRoot.barLength + margin * 2) {
            for (var s = 0; s < raw.length; ++s) raw[s].centerPx = span * 0.5;
            return raw;
        }
        var centers = [];
        for (var k = 0; k < raw.length; ++k) {
            var desired = span * Math.max(0.08, Math.min(0.92, raw[k].posRatio));
            centers.push(Math.max(margin + wallRoot.barLength * 0.5,
                                  Math.min(span - margin - wallRoot.barLength * 0.5, desired)));
        }
        for (var f = 1; f < centers.length; ++f) {
            if (centers[f] < centers[f - 1] + step) centers[f] = centers[f - 1] + step;
        }
        var maxCenter = span - margin - wallRoot.barLength * 0.5;
        if (centers[centers.length - 1] > maxCenter) {
            centers[centers.length - 1] = maxCenter;
            for (var b = centers.length - 2; b >= 0; --b) {
                if (centers[b] > centers[b + 1] - step) {
                    centers[b] = Math.max(margin + wallRoot.barLength * 0.5, centers[b + 1] - step);
                }
            }
        }
        for (var m = 0; m < raw.length; ++m) raw[m].centerPx = centers[m];
        return raw;
    }

    visible: resolvedSlots.length > 0
    z: 660

    Repeater {
        model: wallRoot.resolvedSlots
        delegate: Item {
            id: slotItem
            required property var modelData
            width: wallRoot.isVertical ? wallRoot.hitCrossSpan : (wallRoot.barLength + 16)
            height: wallRoot.isVertical ? (wallRoot.barLength + 16) : wallRoot.hitCrossSpan

            x: wallRoot.isVertical
               ? (wallRoot.wall === "center-left" ? 1 : wallRoot.width - width - 1)
               : Math.round(modelData.centerPx - width * 0.5)
            y: wallRoot.isVertical
               ? Math.round(modelData.centerPx - height * 0.5)
               : (wallRoot.wall === "center-top" ? 1 : wallRoot.height - height - 1)

            Rectangle {
                id: glowBar
                width: wallRoot.isVertical
                       ? (stripMouse.containsMouse ? wallRoot.barHoverThick : wallRoot.barRestThick)
                       : wallRoot.barLength
                height: wallRoot.isVertical
                        ? wallRoot.barLength
                        : (stripMouse.containsMouse ? wallRoot.barHoverThick : wallRoot.barRestThick)
                radius: Math.min(Math.min(width, height) * 0.5, Design.radiusTrack)
                color: Design.accent
                opacity: stripMouse.containsMouse ? 1.0 : 0.88

                x: wallRoot.wall === "center-left" ? 0
                   : (wallRoot.wall === "center-right" ? (slotItem.width - width) : Math.round((slotItem.width - width) * 0.5))
                y: wallRoot.wall === "center-top" ? 0
                   : (wallRoot.wall === "center-bottom" ? (slotItem.height - height) : Math.round((slotItem.height - height) * 0.5))

                Behavior on width { NumberAnimation { duration: WinCfg.animFastMs; easing.type: Easing.OutCubic } }
                Behavior on height { NumberAnimation { duration: WinCfg.animFastMs; easing.type: Easing.OutCubic } }
            }

            // Symbol eng an den Leuchtbalken geschmiegt (nur 2 px Luft, ragt nicht ins Fenster!)
            Text {
                id: floatIcon
                text: slotItem.modelData.icon
                color: stripMouse.containsMouse ? Design.accent : Design.textPrimary
                font.pixelSize: Math.round((stripMouse.containsMouse ? 16 : 14) * PersonalOs.stripScale)
                opacity: stripMouse.containsMouse ? 1.0 : 0.92

                x: wallRoot.wall === "center-left" ? (glowBar.width + 2)
                   : (wallRoot.wall === "center-right" ? (slotItem.width - glowBar.width - implicitWidth - 2)
                      : Math.round((slotItem.width - implicitWidth) * 0.5))
                y: wallRoot.wall === "center-top" ? (glowBar.height + 2)
                   : (wallRoot.wall === "center-bottom" ? (slotItem.height - glowBar.height - implicitHeight - 2)
                      : Math.round((slotItem.height - implicitHeight) * 0.5))
            }

            MxCard {
                visible: stripMouse.containsMouse
                z: 70
                padding: 7
                surfaceRole: true
                width: hoverLbl.implicitWidth + 18
                height: 30
                x: wallRoot.wall === "center-left" ? (slotItem.width + 6)
                   : (wallRoot.wall === "center-right" ? (-width - 6) : Math.round((slotItem.width - width) * 0.5))
                y: wallRoot.wall === "center-top" ? (slotItem.height + 4)
                   : (wallRoot.wall === "center-bottom" ? (-height - 4) : Math.round((slotItem.height - height) * 0.5))

                Text {
                    id: hoverLbl
                    anchors.centerIn: parent
                    text: slotItem.modelData.icon + "  " + slotItem.modelData.title
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }
            }

            MxLauflichtMagnet {
                id: stripMagnet
                anchors.fill: glowBar
                magnetId: "strip:" + slotItem.modelData.instanceId
                zoneId: wallRoot.wall === "center-bottom" ? "bottom-strip" : "center-stage"
                magnetKind: "folded-strip"
                label: slotItem.modelData.icon + " " + slotItem.modelData.title
                orientationDeg: wallRoot.isVertical ? 90 : 0
                onTriggered: {
                    const iid = slotItem.modelData.instanceId;
                    const isEx = !!slotItem.modelData.isExtra;
                    const wRoot = wallRoot;
                    Qt.callLater(function() {
                        if (isEx) wRoot.extraStripActivated(iid);
                        else { DesktopGrid.expandCapsule(iid); wRoot.capsuleStripExpanded(iid); }
                    });
                }
            }

            MouseArea {
                id: stripMouse
                anchors.fill: parent
                hoverEnabled: true
                preventStealing: true
                cursorShape: Qt.PointingHandCursor
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onReleased: function(mouse) {
                    if (!containsMouse && Math.abs(mouse.x - width * 0.5) > width && Math.abs(mouse.y - height * 0.5) > height) return;
                    const iid = slotItem.modelData.instanceId;
                    const isEx = !!slotItem.modelData.isExtra;
                    const rightBtn = (mouse.button === Qt.RightButton);
                    const wRoot = wallRoot;
                    Qt.callLater(function() {
                        if (isEx) wRoot.extraStripActivated(iid);
                        else if (rightBtn) DesktopGrid.closeCapsule(iid);
                        else { DesktopGrid.expandCapsule(iid); wRoot.capsuleStripExpanded(iid); }
                    });
                }
            }
        }
    }
}
