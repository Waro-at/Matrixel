import QtQuick
import QtQuick.Controls
import Matrixel.Native 1.0

Rectangle {
    id: areaRoot
    property alias text: editor.text
    property string placeholderText: ""
    property bool submitOnEnter: true
    property int minEditorHeight: 58
    property int maxEditorHeight: 168
    property int rightInset: 0
    property alias cursorPosition: editor.cursorPosition
    property alias textDocument: editor.textDocument
    property alias editorActiveFocus: editor.activeFocus
    readonly property int desiredHeight: Math.max(minEditorHeight, Math.ceil(editor.contentHeight) + 18)
    readonly property bool needsScroll: desiredHeight > maxEditorHeight
    signal submitPressed()
    signal pasteImageIntercepted()
    signal historyUpPressed()
    signal historyDownPressed()

    function focusAndPasteText() {
        editor.forceActiveFocus();
        editor.paste();
    }

    function focusEnd() {
        editor.forceActiveFocus();
        editor.cursorPosition = editor.length;
    }

    implicitWidth: 320
    implicitHeight: Math.min(maxEditorHeight, desiredHeight)
    radius: Design.radiusInput
    color: Design.inputBg
    border.width: editor.activeFocus ? 2 : 1
    border.color: editor.activeFocus ? Design.accent : Design.borderSubtle
    clip: true

    function ensureCursorVisible() {
        if (!flick || !editor) return;
        if (!areaRoot.needsScroll) {
            if (flick.contentY !== 0) flick.contentY = 0;
            return;
        }
        const cr = editor.cursorRectangle;
        if (!cr || cr.height <= 0) return;
        const viewH = flick.height;
        if (viewH <= 0) return;
        const curTop = cr.y;
        const curBottom = cr.y + cr.height + 10;
        if (curBottom > flick.contentY + viewH) {
            flick.contentY = Math.max(0, curBottom - viewH);
        } else if (curTop < flick.contentY) {
            flick.contentY = Math.max(0, curTop - 4);
        }
    }

    Flickable {
        id: flick
        anchors.fill: parent
        anchors.margins: 2
        boundsBehavior: Flickable.StopAtBounds
        interactive: areaRoot.needsScroll
        clip: true
        onContentYChanged: {
            if (!areaRoot.needsScroll && contentY !== 0) contentY = 0;
        }
        onHeightChanged: {
            if (!areaRoot.needsScroll && contentY !== 0) contentY = 0;
            else Qt.callLater(areaRoot.ensureCursorVisible);
        }

        ScrollBar.vertical: MxScrollBar {
            policy: areaRoot.needsScroll ? ScrollBar.AsNeeded : ScrollBar.AlwaysOff
        }

        TextArea.flickable: TextArea {
            id: editor
            width: flick.width
            color: Design.textPrimary
            selectionColor: Design.selectionBg
            selectedTextColor: Design.selectionFg
            placeholderText: areaRoot.placeholderText
            placeholderTextColor: Design.textMuted
            wrapMode: TextArea.Wrap
            selectByMouse: true
            font.family: Design.fontSans
            font.pixelSize: Math.round(13 * SettingsEngine.uiScale)
            leftPadding: 10
            rightPadding: 12 + areaRoot.rightInset
            topPadding: 7
            bottomPadding: 7
            background: null
            onCursorRectangleChanged: Qt.callLater(areaRoot.ensureCursorVisible)
            onTextChanged: Qt.callLater(areaRoot.ensureCursorVisible)

            Keys.onShortcutOverride: function(event) {
                if (event.matches(StandardKey.Paste) && AiEngine.clipboardHasImage()) {
                    event.accepted = true;
                }
            }

            Keys.onPressed: function(event) {
                if (event.matches(StandardKey.Paste)
                        || ((event.modifiers & Qt.ControlModifier) && event.key === Qt.Key_V)) {
                    if (AiEngine.pasteClipboardImage()) {
                        areaRoot.pasteImageIntercepted();
                        event.accepted = true;
                        return;
                    }
                }
                if ((event.modifiers & Qt.AltModifier) && event.key === Qt.Key_Up) {
                    areaRoot.historyUpPressed();
                    event.accepted = true;
                    return;
                }
                if ((event.modifiers & Qt.AltModifier) && event.key === Qt.Key_Down) {
                    areaRoot.historyDownPressed();
                    event.accepted = true;
                    return;
                }
                if (areaRoot.submitOnEnter
                        && (event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
                        && !(event.modifiers & Qt.ShiftModifier)) {
                    event.accepted = true;
                    areaRoot.submitPressed();
                }
            }
        }
    }
}
