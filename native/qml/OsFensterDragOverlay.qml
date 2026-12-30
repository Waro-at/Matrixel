import QtQuick
import QtQuick.Layouts
import "components"

/**
 * Bühnenweites Andock- & Status-Overlay (Seitenleisten, Vollbühne, 4 Faltwände & KI-Chat-Drop):
 *  - Das Raster-Landeziel (grid-place) liegt direkt in OsDesktopGridHost auf z: 500 in Smaragd-Grün unter dem gezogenen Fenster.
 *  - Hier leuchten die Rand-Andockzonen (Smaragd = Andocken/Chat, Gold = Einfalten) + das obere Hinweis-Abzeichen.
 */
Item {
    id: dragOverlay
    anchors.fill: parent
    enabled: false
    visible: DesktopGrid.draggingInstanceId !== ""

    readonly property var outcome: DesktopGrid.activeDragOutcome || ({})
    readonly property string kind: outcome.kind || outcome.action || "none"
    readonly property string hintText: outcome.label || outcome.hintLabel || ""
    readonly property bool isFoldPreview: kind === "collapse"
    readonly property bool isGridPlace: kind === "grid-place"

    readonly property color zoneColor: isFoldPreview ? Design.warmHighlightBorder : Design.accent
    readonly property color zoneFill: isFoldPreview ? Design.withAlpha(Design.warmHighlightBg, 0.72) : Design.withAlpha(Design.surfaceElevated, 0.64)

    readonly property rect edgeTargetRect: {
        if (kind === "realm-switch") {
            var tr = outcome.targetRealm || "";
            if (tr === "left-column") return Qt.rect(4, 6, Math.min(320, width * 0.34), height - 12);
            if (tr === "right-column") {
                var rw = Math.min(320, width * 0.34);
                return Qt.rect(width - rw - 4, 6, rw, height - 12);
            }
            return Qt.rect(6, 6, width - 12, height - 12);
        }
        if (kind === "collapse") {
            var w = outcome.wall || "center-bottom";
            var ratio = outcome.posRatio !== undefined ? outcome.posRatio : 0.5;
            if (w === "center-left") return Qt.rect(2, height * ratio - 52, 18, 104);
            if (w === "center-right") return Qt.rect(width - 20, height * ratio - 52, 18, 104);
            if (w === "center-top") return Qt.rect(width * ratio - 52, 2, 104, 18);
            return Qt.rect(width * ratio - 52, height - 20, 104, 18);
        }
        return Qt.rect(0, 0, 0, 0);
    }

    Rectangle {
        visible: !dragOverlay.isGridPlace && dragOverlay.edgeTargetRect.width > 4 && dragOverlay.edgeTargetRect.height > 4
        x: dragOverlay.edgeTargetRect.x
        y: dragOverlay.edgeTargetRect.y
        width: dragOverlay.edgeTargetRect.width
        height: dragOverlay.edgeTargetRect.height
        radius: dragOverlay.isFoldPreview ? Math.min(9, Design.radiusPanel) : Design.radiusWindow
        color: dragOverlay.zoneFill
        border.width: 2
        border.color: Design.withAlpha(dragOverlay.zoneColor, 0.80)

        Behavior on x { NumberAnimation { duration: 65; easing.type: Easing.OutQuad } }
        Behavior on y { NumberAnimation { duration: 65; easing.type: Easing.OutQuad } }
        Behavior on width { NumberAnimation { duration: 75; easing.type: Easing.OutQuad } }
        Behavior on height { NumberAnimation { duration: 75; easing.type: Easing.OutQuad } }
    }

    Rectangle {
        visible: dragOverlay.hintText.length > 0
        anchors.horizontalCenter: parent.horizontalCenter
        y: 10
        height: 32
        width: hintTxt.implicitWidth + 28
        radius: Math.min(16, Design.radiusChip)
        color: Design.beadGlassBg
        border.width: 1.5
        border.color: Design.activeItemBorder

        Text {
            id: hintTxt
            anchors.centerIn: parent
            text: (dragOverlay.isFoldPreview ? "✨ " : "") + dragOverlay.hintText
            color: Design.textPrimary
            font.family: Design.fontSans
            font.pixelSize: 12
            font.weight: Font.Medium
        }
    }
}
