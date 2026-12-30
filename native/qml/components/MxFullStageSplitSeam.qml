import QtQuick
import "."

// ─── 1-PIXEL SCHWEISSNAHT FÜR GEKOPPELTE HAUPTBÜHNEN-FENSTER (0px Zwischenrahmen!) ───
Item {
    id: fsSeamRoot
    property Item stageItem: null
    readonly property bool activeSplit: DesktopGrid.activeFullStageId !== "" && DesktopGrid.activeFullStagePartnerId !== ""
    readonly property bool isVert: DesktopGrid.activeFullStageSplitOrientation === "vertical"
    readonly property real ratio: DesktopGrid.fullStageSplitRatio

    visible: activeSplit && stageItem !== null
    z: 85

    x: !stageItem ? 0 : (isVert ? Math.round(stageItem.width * ratio) - 7 : 0)
    y: !stageItem ? 0 : (isVert ? 0 : Math.round(stageItem.height * ratio) - 7)
    width: !stageItem ? 0 : (isVert ? 14 : stageItem.width)
    height: !stageItem ? 0 : (isVert ? stageItem.height : 14)

    // Durchgehende 1-Pixel-Trennlinie (oder 3px Smaragd beim Ziehen) – wirkt wie EIN verschweißtes Fenster
    Rectangle {
        anchors.centerIn: parent
        width: fsSeamRoot.isVert ? ((seamMa.containsMouse || seamMa.pressed) ? 3 : 1) : parent.width
        height: fsSeamRoot.isVert ? parent.height : ((seamMa.containsMouse || seamMa.pressed) ? 3 : 1)
        color: (seamMa.containsMouse || seamMa.pressed) ? Design.emerald : Design.withAlpha(Design.cardBorder, 0.85)
    }

    MouseArea {
        id: seamMa
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: fsSeamRoot.isVert ? Qt.SplitHCursor : Qt.SplitVCursor

        onEntered: { var _gp = seamMa.mapToGlobal(seamMa.width * 0.5, seamMa.height); Design.showGlobalTooltip("Verschweißter Bühnen-Verbund · Ziehen verschiebt die Teilung", _gp.x, _gp.y); }
        onExited: Design.hideGlobalTooltip()

        onPositionChanged: function(m) {
            if (!pressed || !fsSeamRoot.stageItem) return;
            const p = seamMa.mapToItem(fsSeamRoot.stageItem, m.x, m.y);
            const r = fsSeamRoot.isVert
                      ? (p.x / Math.max(1, fsSeamRoot.stageItem.width))
                      : (p.y / Math.max(1, fsSeamRoot.stageItem.height));
            DesktopGrid.setFullStageSplitRatio(r);
        }
    }

    // Einzige dezente Verbund-Klammer direkt auf der Naht (Klick löst Kopplung)
    Rectangle {
        id: unbondPill
        anchors.centerIn: parent
        width: fsSeamRoot.isVert ? 20 : 32
        height: fsSeamRoot.isVert ? 32 : 20
        radius: Math.min(height * 0.5, Design.radiusControl)
        color: unbondMa.containsMouse ? Design.danger : Design.surfaceElevated
        border.width: 1
        border.color: unbondMa.containsMouse ? Design.danger : Design.accent

        Text {
            anchors.centerIn: parent
            text: unbondMa.containsMouse ? "✕" : "🔗"
            font.pixelSize: 10
            color: unbondMa.containsMouse ? "#FFFFFF" : Design.textPrimary
        }

        MouseArea {
            id: unbondMa
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onEntered: { var _gp = unbondPill.mapToGlobal(unbondPill.width * 0.5, unbondPill.height); Design.showGlobalTooltip("Bühnen-Kopplung lösen", _gp.x, _gp.y); }
            onExited: Design.hideGlobalTooltip()
            onClicked: DesktopGrid.unbondAndKeepFullStage(DesktopGrid.activeFullStageId)
        }
    }
}
