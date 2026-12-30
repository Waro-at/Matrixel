import QtQuick

MxSurface {
    id: badge
    role: "chip"
    property string avatarPath: ""
    property string fallbackIcon: "🦊"
    property int badgeSize: 28
    property bool interactive: false
    property bool highlighted: false
    property string tooltipText: ""

    signal clicked(Item anchorItem, real localX, real localY)

    readonly property bool hasImagePath: avatarPath.length > 0 && (avatarPath.indexOf("/avatars/") === 0 || avatarPath.indexOf("avatars/") === 0)
    readonly property string resolvedSource: hasImagePath ? ("image://mxmedia/" + avatarPath) : ""

    width: badgeSize
    height: badgeSize
    color: Design.surfaceAlt
    border.width: highlighted ? Math.max(2, Design.borderWidth * 2) : (hov.hovered && interactive ? Math.max(1.5, Design.borderWidth) : Math.max(1, Design.borderWidth))
    border.color: highlighted || (hov.hovered && interactive) ? Design.accent : Design.border
    clip: true

    Image {
        id: img
        visible: badge.hasImagePath && status === Image.Ready
        anchors.fill: parent
        anchors.margins: 1
        source: badge.resolvedSource
        fillMode: Image.PreserveAspectCrop
        smooth: true
        mipmap: true
        asynchronous: true
        sourceSize: Qt.size(badge.badgeSize * 2, badge.badgeSize * 2)
    }

    Text {
        visible: !img.visible
        anchors.centerIn: parent
        text: badge.fallbackIcon
        font.pixelSize: Math.round(badge.badgeSize * 0.54)
    }

    HoverHandler {
        id: hov
        enabled: badge.interactive
        onHoveredChanged: {
            if (hovered && badge.tooltipText.length > 0) {
                var g = badge.mapToGlobal(badge.width * 0.5, badge.height);
                Design.showGlobalTooltip(badge.tooltipText, g.x, g.y);
            } else if (!hovered) {
                Design.hideGlobalTooltip();
            }
        }
    }

    MouseArea {
        anchors.fill: parent
        enabled: badge.interactive
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: badge.interactive ? Qt.PointingHandCursor : Qt.ArrowCursor
        onClicked: function(mouse) {
            Design.hideGlobalTooltip();
            badge.clicked(badge, mouse.x, mouse.y);
        }
    }
}
