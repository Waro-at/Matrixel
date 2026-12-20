import QtQuick
import QtQuick.Controls

TextField {
    id: field
    font.family: Design.fontSans
    font.pixelSize: 12
    color: Design.inputFg
    placeholderTextColor: Design.textMuted
    selectionColor: Design.selectionBg
    selectedTextColor: Design.selectionFg
    selectByMouse: true
    leftPadding: 11
    rightPadding: 11
    topPadding: 7
    bottomPadding: 7

    background: Rectangle {
        radius: Design.radiusInput
        color: Design.inputBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: field.activeFocus ? Design.accent : Design.inputBorder

        // Retro95 invertierte 3D-Vertiefung (oben/links dunkel #404040, unten/rechts hell #ffffff)
        Rectangle {
            visible: Design.hasBevel
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; height: 2
            color: Design.inputBevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.left: parent.left; width: 2
            color: Design.inputBevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right; height: 2
            color: Design.inputBevelBottomRightColor
        }
        Rectangle {
            visible: Design.hasBevel
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.right: parent.right; width: 2
            color: Design.inputBevelBottomRightColor
        }
    }
}
