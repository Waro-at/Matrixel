import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: pickerOverlay
    anchors.fill: parent
    visible: false
    color: Design.overlayBackdrop
    z: 9600

    property string currentDir: "/home/matrixel/Matrixel-Heimat"
    property string filterMode: "all"
    property bool saveMode: false
    property string saveSourcePath: ""
    property string saveFileName: ""
    property var entries: []
    signal fileChosen(string filePath, bool kiLocked)

    function openPicker(mode) {
        pickerOverlay.saveMode = false;
        pickerOverlay.saveSourcePath = "";
        pickerOverlay.filterMode = mode || "all";
        var places = AiEngine.pickerQuickPlaces();
        if (places.length > 0 && pickerOverlay.currentDir.length === 0) {
            pickerOverlay.currentDir = places[0].path;
        }
        refreshDir();
        pickerOverlay.visible = true;
    }

    function openSaveDialog(srcFilePath, suggestedName) {
        pickerOverlay.saveMode = true;
        pickerOverlay.saveSourcePath = srcFilePath;
        pickerOverlay.saveFileName = suggestedName || "chat-bild.png";
        pickerOverlay.filterMode = "images";
        var places = AiEngine.pickerQuickPlaces();
        var bestDir = "";
        for (var i = 0; i < places.length; ++i) {
            var lbl = String(places[i].label || "").toLowerCase();
            if (lbl.indexOf("bild") >= 0 || lbl.indexOf("picture") >= 0) {
                bestDir = places[i].path;
                break;
            }
        }
        if (bestDir.length === 0 && places.length > 0) bestDir = places[0].path;
        if (bestDir.length > 0) pickerOverlay.currentDir = bestDir;
        refreshDir();
        pickerOverlay.visible = true;
    }

    function confirmSaveNow() {
        var name = pickerOverlay.saveFileName.trim();
        if (name.length === 0) name = "chat-bild.png";
        var dirClean = pickerOverlay.currentDir.endsWith("/")
                     ? pickerOverlay.currentDir.slice(0, -1)
                     : pickerOverlay.currentDir;
        var dst = dirClean + "/" + name;
        if (AiEngine.saveChatImageToPath(pickerOverlay.saveSourcePath, dst)) {
            pickerOverlay.visible = false;
            StageCtrl.showOsToast("💾 Bild gespeichert: " + dst);
        } else {
            StageCtrl.showOsToast("⚠️ Speichern fehlgeschlagen: " + dst);
        }
    }

    function refreshDir() {
        pickerOverlay.entries = AiEngine.browsePickerEntries(pickerOverlay.currentDir, pickerOverlay.filterMode);
    }

    MouseArea { anchors.fill: parent; onClicked: pickerOverlay.visible = false }

    MxCard {
        width: Math.min(parent.width - 60, 740)
        height: Math.min(parent.height - 60, 540)
        anchors.centerIn: parent
        activeHighlight: true
        padding: 16

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            anchors.fill: parent; spacing: 10

            RowLayout {
                Layout.fillWidth: true; spacing: 8
                Text {
                    text: pickerOverlay.saveMode
                          ? "💾 Bild speichern unter (Ordner & Dateiname frei wählbar)"
                          : "📁 Matrixel Datei- & Bildwähler (0 GTK-Fenster · prüft 🔒 KI-Schloss)"
                    color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 14; font.weight: Font.Medium; Layout.fillWidth: true
                }
                MxButton { compact: true; variant: "danger"; text: "✕"; onClicked: pickerOverlay.visible = false }
            }

            Flow {
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: AiEngine.pickerQuickPlaces()
                    delegate: MxButton {
                        compact: true
                        activeState: pickerOverlay.currentDir === modelData.path
                        text: modelData.label
                        onClicked: { pickerOverlay.currentDir = modelData.path; pickerOverlay.refreshDir(); }
                    }
                }
            }

            RowLayout {
                Layout.fillWidth: true; spacing: 6
                MxButton {
                    compact: true; iconText: "⬆️"
                    onClicked: {
                        var idx = pickerOverlay.currentDir.lastIndexOf("/");
                        pickerOverlay.currentDir = idx > 0 ? pickerOverlay.currentDir.slice(0, idx) : "/";
                        pickerOverlay.refreshDir();
                    }
                }
                MxInput {
                    Layout.fillWidth: true; font.family: Design.fontMono
                    text: pickerOverlay.currentDir
                    onAccepted: { pickerOverlay.currentDir = text; pickerOverlay.refreshDir(); }
                }
            }

            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true; spacing: 4
                model: pickerOverlay.entries
                delegate: MxCard {
                    width: ListView.view.width; height: 40; clickable: true; padding: 7
                    tintRole: modelData.kiLocked ? "rose" : "none"
                    onClicked: {
                        if (modelData.isDir) {
                            pickerOverlay.currentDir = modelData.path;
                            pickerOverlay.refreshDir();
                        } else if (pickerOverlay.saveMode) {
                            pickerOverlay.saveFileName = modelData.name;
                        } else {
                            pickerOverlay.visible = false;
                            pickerOverlay.fileChosen(modelData.path, modelData.kiLocked);
                        }
                    }
                    RowLayout {
                        anchors.fill: parent; spacing: 8
                        Text { text: modelData.isDir ? "📁" : (modelData.kiLocked ? "🔒" : "🖼️"); font.pixelSize: 14 }
                        Text {
                            Layout.fillWidth: true; text: modelData.name
                            color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: (modelData.isDir) ? Font.Medium : Font.Normal; elide: Text.ElideMiddle
                        }
                        Text { text: modelData.sizeLabel || ""; color: Design.textMuted; font.family: Design.fontMono; font.pixelSize: 10 }
                    }
                }
            }

            RowLayout {
                visible: pickerOverlay.saveMode
                Layout.fillWidth: true; spacing: 8
                Text {
                    text: "Dateiname:"
                    color: Design.textSecondary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
                }
                MxInput {
                    Layout.fillWidth: true
                    text: pickerOverlay.saveFileName
                    onTextChanged: pickerOverlay.saveFileName = text
                    onAccepted: pickerOverlay.confirmSaveNow()
                }
                MxButton {
                    variant: "primary"
                    text: "💾 Hier speichern"
                    onClicked: pickerOverlay.confirmSaveNow()
                }
            }
        }
    }
}
