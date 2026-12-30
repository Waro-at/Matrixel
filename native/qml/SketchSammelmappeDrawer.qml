import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

MxCard {
    id: mappeRoot
    property var canvasRef: null
    property string activeCat: "alle"
    property var sheets: []

    signal sheetSelected(string filePath)
    signal newBlankRequested()
    signal closeRequested()

    padding: 10
    activeHighlight: true

    function refreshSheets() {
        if (!canvasRef) return;
        sheets = canvasRef.listSavedSketches(activeCat);
    }

    onVisibleChanged: if (visible) refreshSheets()
    Component.onCompleted: refreshSheets()

    ColumnLayout {
        width: parent.width
        height: parent.height
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Text {
                Layout.fillWidth: true
                text: "🗂️ Sammelmappe & Leuchttisch (" + mappeRoot.sheets.length + " Blätter)"
                color: Design.accent
                font.pixelSize: 13
                font.weight: Font.Medium
                elide: Text.ElideRight
            }
            MxButton {
                compact: true; primary: true
                iconText: "＋"
                text: "Neues Blatt"
                tooltipText: "Aktuelles Blatt sichern und ein frisches leeres Blatt auflegen"
                onClicked: mappeRoot.newBlankRequested()
            }
            MxButton {
                compact: true
                iconText: "🔄"
                tooltipText: "Sammelmappe neu einlesen"
                onClicked: mappeRoot.refreshSheets()
            }
            MxButton {
                compact: true
                iconText: "✕"
                text: "Zum Zeichenblatt"
                tooltipText: "Sammelmappe schließen und weiterzeichnen"
                onClicked: mappeRoot.closeRequested()
            }
        }

        Flow {
            Layout.fillWidth: true
            spacing: 5
            Repeater {
                model: [
                    { id: "alle",      lbl: "Alle Mappen" },
                    { id: "kind",      lbl: "🖍️ Kinder-Mappe" },
                    { id: "philosoph", lbl: "🌿 Philosophie" },
                    { id: "technik",   lbl: "🛠️ Technik" },
                    { id: "kritzel",   lbl: "✏️ Kritzel & Skizzen" }
                ]
                delegate: MxButton {
                    compact: true
                    primary: mappeRoot.activeCat === modelData.id
                    text: modelData.lbl
                    onClicked: { mappeRoot.activeCat = modelData.id; mappeRoot.refreshSheets(); }
                }
            }
        }

        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true

            Text {
                anchors.centerIn: parent
                visible: mappeRoot.sheets.length === 0
                text: "Noch keine Blätter in dieser Mappe gespeichert.\nKlicke oben im Skizzenbrett auf '💾 Speichern', um Blätter auf dem Leuchttisch zu sammeln!"
                horizontalAlignment: Text.AlignHCenter
                color: Design.textMuted
                font.pixelSize: 12
            }

            GridView {
                id: lightGrid
                anchors.fill: parent
                visible: mappeRoot.sheets.length > 0
                clip: true
                cellWidth: Math.max(155, Math.floor((width - 8) / Math.max(2, Math.floor(width / 175))))
                cellHeight: 152
                model: mappeRoot.sheets
                ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                delegate: Item {
                    width: lightGrid.cellWidth
                    height: lightGrid.cellHeight

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: 5
                        radius: Design.radiusSm
                        color: cardHover.containsMouse ? Design.surfaceAlt : Design.surfaceElevated
                        border.width: cardHover.containsMouse ? 2 : 1
                        border.color: cardHover.containsMouse ? Design.accent : Design.borderSubtle

                        ColumnLayout {
                            anchors.fill: parent
                            anchors.margins: 6
                            spacing: 4

                            Rectangle {
                                Layout.fillWidth: true
                                Layout.fillHeight: true
                                radius: Design.radiusSm
                                color: "#ffffff"
                                clip: true

                                Image {
                                    anchors.fill: parent
                                    anchors.margins: 2
                                    source: "file://" + modelData.path
                                    fillMode: Image.PreserveAspectFit
                                    asynchronous: true
                                    cache: false
                                }

                                MouseArea {
                                    id: cardHover
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: mappeRoot.sheetSelected(modelData.path)
                                }
                            }

                            Text {
                                Layout.fillWidth: true
                                text: modelData.name
                                color: Design.textPrimary
                                font.pixelSize: 11
                                font.weight: Font.Medium
                                elide: Text.ElideMiddle
                            }

                            RowLayout {
                                Layout.fillWidth: true
                                spacing: 4
                                Text {
                                    Layout.fillWidth: true
                                    text: modelData.dateLabel + " · " + modelData.sizeKb + " KB"
                                    color: Design.textMuted
                                    font.pixelSize: 10
                                    elide: Text.ElideRight
                                }
                                MxButton {
                                    compact: true
                                    iconText: "📎"
                                    tooltipText: "Dieses Blatt direkt an den KI-Chat anhängen"
                                    onClicked: {
                                        AiEngine.attachFileForContext(modelData.path, false);
                                        StageCtrl.showOsToast("📎 Blatt in den KI-Chat gelegt: " + modelData.name);
                                    }
                                }
                                MxButton {
                                    compact: true
                                    variant: "danger"
                                    iconText: "🗑️"
                                    tooltipText: "Blatt aus der Sammelmappe löschen"
                                    onClicked: {
                                        if (mappeRoot.canvasRef && mappeRoot.canvasRef.deleteSavedSketch(modelData.path)) {
                                            mappeRoot.refreshSheets();
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
