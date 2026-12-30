import QtQuick
import QtQuick.Controls

TextField {
    id: field
    property bool passwordToggleEnabled: false
    property bool passwordRevealed: false
    function forceInputFocus() { field.forceActiveFocus(); }

    font.family: Design.fontSans
    font.pixelSize: Design.fontSizeBody
    color: Design.inputFg
    placeholderTextColor: Design.textMuted
    selectionColor: Design.selectionBg
    selectedTextColor: Design.selectionFg
    selectByMouse: true
    leftPadding: 11
    rightPadding: passwordToggleEnabled ? 40 : 11
    topPadding: 7
    bottomPadding: 7

    Component.onCompleted: {
        if (field.echoMode === TextInput.Password || field.echoMode === TextInput.PasswordEchoOnEdit) {
            field.passwordToggleEnabled = true;
        }
    }

    onVisibleChanged: {
        if (!visible && passwordToggleEnabled && passwordRevealed) {
            passwordRevealed = false;
            echoMode = TextInput.Password;
        }
    }

    Rectangle {
        visible: field.passwordToggleEnabled
        width: 30
        height: 30
        radius: Math.min(height * 0.5, Design.radiusControl)
        z: 3
        anchors.right: parent.right
        anchors.rightMargin: 5
        anchors.verticalCenter: parent.verticalCenter
        color: eyeMouse.containsMouse ? Qt.rgba(0.5, 0.5, 0.5, 0.16) : "transparent"

        MxVectorIcon {
            anchors.centerIn: parent
            width: 22
            height: 22
            shape: "eye"
            strokeColor: field.passwordRevealed ? Design.accent : Design.textMuted
        }

        // Dezente Schräglinie, solange das Passwort verborgen ist (EyeOff -> Klick öffnet Auge)
        Rectangle {
            visible: !field.passwordRevealed
            width: 22
            height: 1.6
            radius: Math.min(1, Design.radiusTrack)
            anchors.centerIn: parent
            rotation: -38
            color: Design.textMuted
        }

        MouseArea {
            id: eyeMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: {
                field.passwordRevealed = !field.passwordRevealed;
                field.echoMode = field.passwordRevealed ? TextInput.Normal : TextInput.Password;
                field.forceActiveFocus();
            }
        }
    }

    background: Rectangle {
        radius: Design.radiusInput
        color: Design.inputBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: field.activeFocus ? Design.accent : Design.inputBorder

        Rectangle {
            visible: Design.hasBevel && width > 4
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            anchors.topMargin: Design.radiusInput > 4 ? Math.max(1, parent.border.width) : 0
            anchors.leftMargin: Design.radiusInput > 4 ? (Design.radiusInput + 1) : 0
            anchors.rightMargin: Design.radiusInput > 4 ? (Design.radiusInput + 1) : 0
            height: Design.radiusInput > 4 ? 1 : 2
            color: Design.inputBevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && Design.radiusInput <= 4
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.left: parent.left; width: 2
            color: Design.inputBevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && width > 4
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right
            anchors.bottomMargin: Design.radiusInput > 4 ? Math.max(1, parent.border.width) : 0
            anchors.leftMargin: Design.radiusInput > 4 ? (Design.radiusInput + 1) : 0
            anchors.rightMargin: Design.radiusInput > 4 ? (Design.radiusInput + 1) : 0
            height: Design.radiusInput > 4 ? 1 : 2
            color: Design.inputBevelBottomRightColor
        }
        Rectangle {
            visible: Design.hasBevel && Design.radiusInput <= 4
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.right: parent.right; width: 2
            color: Design.inputBevelBottomRightColor
        }
    }
}
