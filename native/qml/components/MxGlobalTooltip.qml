import QtQuick

Item {
    id: tipOverlay
    anchors.fill: parent
    z: 9999
    enabled: false
    visible: Design.tooltipVisible && Design.tooltipText.length > 0

    Rectangle {
        id: bubble
        width: Math.min(340, tipTxt.implicitWidth + 18)
        height: tipTxt.implicitHeight + 12
        x: Math.max(8, Math.min(tipOverlay.width - width - 8, Design.tooltipX - width * 0.5))
        y: Math.max(8, Math.min(tipOverlay.height - height - 8, Design.tooltipY))
        radius: Math.min(Design.radiusTooltip, height * 0.5)
        color: Design.tooltipBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: Design.tooltipBorder

        Text {
            id: tipTxt
            anchors.centerIn: parent
            width: Math.min(320, implicitWidth)
            wrapMode: Text.WordWrap
            horizontalAlignment: Text.AlignHCenter
            text: Design.tooltipText
            color: Design.tooltipFg
            font.family: Design.fontSans
            font.pixelSize: 11
            font.weight: Font.Medium
        }
    }
}
