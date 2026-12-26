import QtQuick
import QtQuick.Controls

ScrollView {
    id: areaRoot
    property alias text: editor.text
    property alias placeholderText: editor.placeholderText
    property alias readOnly: editor.readOnly
    property alias textArea: editor
    property bool submitOnEnter: true
    signal submitPressed()
    signal pasteImageIntercepted()

    implicitHeight: Math.min(150, Math.max(40, editor.contentHeight + 16))
    clip: true

    background: Rectangle {
        radius: Design.radiusInput
        color: Design.inputBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: editor.activeFocus ? Design.accent : Design.inputBorder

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

    TextArea {
        id: editor
        font.family: Design.fontSans
        font.pixelSize: 13
        color: Design.inputFg
        placeholderTextColor: Design.textMuted
        selectionColor: Design.selectionBg
        selectedTextColor: Design.selectionFg
        selectByMouse: true
        wrapMode: TextArea.Wrap
        leftPadding: 11
        rightPadding: 11
        topPadding: 8
        bottomPadding: 8
        background: null

        Keys.onPressed: function(event) {
                if (event.matches(StandardKey.Paste) && AiEngine.pasteClipboardImage()) {
                    root.pasteImageIntercepted();
                    event.accepted = true;
                    return;
                }
            if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
                && !(event.modifiers & Qt.ShiftModifier) && root.submitOnEnter) {
                event.accepted = true;
                areaRoot.submitPressed();
            }
        }
    }
}
