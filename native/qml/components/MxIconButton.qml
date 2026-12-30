import QtQuick
import "MxVectorPaths.js" as VecPaths

Item {
    id: iconBtn
    property string iconText: ""
    property string vectorShape: ""
    property string tooltip: ""
    property alias tooltipText: iconBtn.tooltip
    property bool active: false
    property bool compact: true
    signal clicked()

    readonly property string resolvedShape: vectorShape.length > 0 ? vectorShape : VecPaths.mapTokenToShape(iconText)
    readonly property bool isHovered: ma.containsMouse && iconBtn.enabled

    implicitWidth: compact ? 36 : 40
    implicitHeight: compact ? 36 : 40

    onIsHoveredChanged: {
        var t = tooltip.trim();
        if (isHovered && t.length > 0) {
            var p = iconBtn.mapToGlobal(width * 0.5, height);
            Design.showGlobalTooltip(t, p.x, p.y);
        } else if (!isHovered && t.length > 0) {
            Design.hideGlobalTooltip(t);
        }
    }

    Rectangle {
        anchors.fill: parent
        radius: Math.min(height * 0.5, Design.radiusControl)
        color: iconBtn.active ? Design.accentSoft : (iconBtn.isHovered ? Design.btnSoftBg : "transparent")
        border.width: (iconBtn.active || iconBtn.isHovered) ? 1 : 0
        border.color: iconBtn.active ? Design.accent : Design.btnSoftBorder

        MxVectorIcon {
            anchors.centerIn: parent
            visible: iconBtn.resolvedShape.length > 0
            shape: iconBtn.resolvedShape
            width: 23; height: 23; implicitWidth: 23; implicitHeight: 23
            strokeColor: iconBtn.active ? Design.accent : Design.textPrimary
            fillColor: strokeColor
            lineWidth: 1.5
        }
        Text {
            anchors.centerIn: parent
            visible: iconBtn.resolvedShape.length === 0
            text: iconBtn.iconText
            color: iconBtn.active ? Design.accent : Design.textPrimary
            font.pixelSize: 20
        }
    }

    MouseArea {
        id: ma
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: iconBtn.clicked()
    }
}
