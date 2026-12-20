import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ColumnLayout {
    id: padRoot
    property string instanceId: ""
    property string initialPath: ""
    property string currentFilePath: initialPath
    property string viewMode: "split"
    property bool dirty: false
    spacing: 6

    Component.onCompleted: {
        if (currentFilePath.length > 0) {
            editorArea.text = FileMgr.readTextFile(currentFilePath)
            dirty = false
        } else {
            editorArea.text = "# Neue Matrixel-Notiz\n\nHier direkt tippen oder per Mikrofon diktieren..."
            dirty = false
        }
    }

    Connections {
        target: VoiceTig
        function onTranscriptReady(spokenText) {
            if (editorArea.activeFocus && spokenText.length > 0) {
                editorArea.insert(editorArea.cursorPosition, (editorArea.text.length > 0 ? " " : "") + spokenText)
                padRoot.dirty = true
            }
        }
    }

    function saveNow() {
        var target = padRoot.currentFilePath
        if (target.length === 0) {
            target = DesktopGrid.heimatRoot + "/Schreibtisch/" + fileNameInput.text
            padRoot.currentFilePath = target
        }
        if (FileMgr.writeTextFile(target, editorArea.text)) {
            padRoot.dirty = false
            DesktopGrid.refreshDesktopItems()
            StageCtrl.showOsToast("💾 Gespeichert: " + target)
        }
    }

    MxCard {
        Layout.fillWidth: true
        implicitHeight: 40
        tintRole: "violet"

        RowLayout {
            anchors.fill: parent
            anchors.margins: 6
            spacing: 6

            MxInput {
                id: fileNameInput
                Layout.preferredWidth: 185
                text: padRoot.currentFilePath.length > 0 ? padRoot.currentFilePath.split("/").pop() : "Notiz.md"
                placeholderText: "Dateiname.md"
            }

            MxButton {
                text: padRoot.dirty ? "💾 Speichern *" : "💾 Gespeichert"
                variant: padRoot.dirty ? "primary" : "soft"
                compact: true
                tooltip: "Atomar auf SSD speichern (Strg+S)"
                onClicked: padRoot.saveNow()
            }

            MxButton { text: "✏️"; variant: padRoot.viewMode === "edit" ? "primary" : "soft"; compact: true; tooltip: "Nur Editor"; onClicked: padRoot.viewMode = "edit" }
            MxButton { text: "◫"; variant: padRoot.viewMode === "split" ? "primary" : "soft"; compact: true; tooltip: "Split: Editor + Live-Markdown"; onClicked: padRoot.viewMode = "split" }
            MxButton { text: "👁️"; variant: padRoot.viewMode === "preview" ? "primary" : "soft"; compact: true; tooltip: "Live-Markdown-Vorschau"; onClicked: padRoot.viewMode = "preview" }

            SprachEingabeKnopf { tooltip: "Direkt in diese Notiz diktieren" }

            Item { Layout.fillWidth: true }

            MxButton {
                text: "📎 An KI"
                variant: "soft"
                compact: true
                tooltip: "Notiz speichern und in den KI-Rucksack hängen"
                onClicked: {
                    padRoot.saveNow()
                    if (padRoot.currentFilePath.length > 0) {
                        AiEngine.attachFileForContext(padRoot.currentFilePath, false)
                        StageCtrl.showOsToast("📎 Notiz in den KI-Rucksack gelegt")
                    }
                }
            }
        }
    }

    RowLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        spacing: 8

        MxCard {
            visible: padRoot.viewMode !== "preview"
            Layout.fillWidth: true
            Layout.fillHeight: true

            ScrollView {
                anchors.fill: parent
                anchors.margins: 8
                clip: true

                TextArea {
                    id: editorArea
                    color: Design.inputFg
                    selectionColor: Design.selectionBg
                    selectedTextColor: Design.selectionFg
                    font.family: Design.fontMono
                    font.pixelSize: Math.round(13 * SettingsEngine.uiScale)
                    wrapMode: TextEdit.Wrap
                    background: null
                    onTextChanged: padRoot.dirty = true
                    Keys.onPressed: function(ev) {
                        if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_S) {
                            padRoot.saveNow()
                            ev.accepted = true
                        }
                    }
                }
            }
        }

        MxCard {
            visible: padRoot.viewMode !== "edit"
            Layout.fillWidth: true
            Layout.fillHeight: true

            ScrollView {
                anchors.fill: parent
                anchors.margins: 10
                clip: true

                Text {
                    width: parent.width - 8
                    text: editorArea.text
                    textFormat: Text.MarkdownText
                    wrapMode: Text.Wrap
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: Math.round(13 * SettingsEngine.uiScale)
                }
            }
        }
    }

    Text {
        Layout.fillWidth: true
        text: (padRoot.currentFilePath.length > 0 ? padRoot.currentFilePath : "Ungespeicherte Notiz")
              + " · " + editorArea.text.split("\n").length + " Zeilen · " + editorArea.text.length + " Zeichen"
        color: Design.textMuted
        font.family: Design.fontMono
        font.pixelSize: 10
        elide: Text.ElideMiddle
    }
}
