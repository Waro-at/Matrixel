import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: galRoot
    property string viewMode: "polaroid"   // polaroid | lighttable | darkroom
    property string folderScope: "all"     // all | screenshots | pictures | studio | sketches
    property string moodFilter: "original" // original | gold | 1984 | noir | cyber
    property var items: []
    property int selectedIndex: 0
    property real zoomFactor: 1.0
    property int shuffleSalt: 1

    function reloadGallery() {
        items = FileMgr.scanGalleryImages(folderScope);
        if (selectedIndex >= items.length) selectedIndex = Math.max(0, items.length - 1);
    }

    Component.onCompleted: reloadGallery()
    onFolderScopeChanged: reloadGallery()

    readonly property color tintOverlay: {
        if (moodFilter === "gold")  return Qt.rgba(0.96, 0.72, 0.22, 0.18);
        if (moodFilter === "1984")  return Qt.rgba(0.62, 0.48, 0.30, 0.24);
        if (moodFilter === "noir")  return Qt.rgba(0.05, 0.07, 0.10, 0.36);
        if (moodFilter === "cyber") return Qt.rgba(0.18, 0.82, 0.96, 0.18);
        return "transparent";
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        // Oberste Steuerleiste (Polaroid-Tisch | Leuchttisch | Dunkelkammer + Ordner-Filter)
        MxCard {
            Layout.fillWidth: true
            padding: 8

            Flow {
                width: parent.width
                spacing: 6

                RowLayout {
                    spacing: 6
                    MxVectorIcon { shape: "camera"; strokeColor: Design.accent; fillColor: Design.accent }
                    Text {
                        text: "Foto-Galerie (" + galRoot.items.length + ")"
                        color: Design.textPrimary
                        font.pixelSize: 14; font.weight: Font.Medium
                    }
                }

                MxButton {
                    compact: true; vectorShape: "image"
                    primary: galRoot.viewMode === "polaroid"
                    text: "Polaroid-Tisch"
                    tooltip: "Lebendige Polaroid-Ansicht mit Stimmungsfiltern"
                    onClicked: galRoot.viewMode = "polaroid"
                }
                MxButton {
                    compact: true; vectorShape: "grid"
                    primary: galRoot.viewMode === "lighttable"
                    text: "Leuchttisch"
                    tooltip: "Klares OS-Raster inklusive animierter GIF-Vorschau"
                    onClicked: galRoot.viewMode = "lighttable"
                }
                MxButton {
                    compact: true; vectorShape: "eye"
                    primary: galRoot.viewMode === "darkroom"
                    text: "Dunkelkammer"
                    tooltip: "Große Einzelbild-Prüfbühne mit Zoom & Direkt-Übergabe"
                    onClicked: galRoot.viewMode = "darkroom"
                }

                Repeater {
                    model: [
                        { id: "all",         label: "ALLE" },
                        { id: "screenshots", label: "Screenshots" },
                        { id: "pictures",    label: "Bilder" },
                        { id: "studio",      label: "KI-Bildstudio" },
                        { id: "sketches",    label: "Skizzen" }
                    ]
                    delegate: MxButton {
                        compact: true; vectorShape: "folder"
                        primary: galRoot.folderScope === modelData.id
                        text: modelData.label
                        onClicked: galRoot.folderScope = modelData.id
                    }
                }

                MxButton {
                    compact: true; vectorShape: "refresh"
                    tooltip: "Ordner neu einlesen"
                    onClicked: galRoot.reloadGallery()
                }
            }
        }

        // Zweite Zeile: Stimmungsfilter (Original | Gold | 1984 | Noir | Cyber) + Neu mischen
        RowLayout {
            Layout.fillWidth: true
            visible: galRoot.viewMode !== "darkroom"
            spacing: 6

            Repeater {
                model: [
                    { id: "original", label: "Original" },
                    { id: "gold",     label: "Gold" },
                    { id: "1984",     label: "1984" },
                    { id: "noir",     label: "Noir" },
                    { id: "cyber",    label: "Cyber" }
                ]
                delegate: MxButton {
                    compact: true; vectorShape: "sparkles"
                    primary: galRoot.moodFilter === modelData.id
                    text: modelData.label
                    onClicked: galRoot.moodFilter = modelData.id
                }
            }
            Item { Layout.fillWidth: true }
            MxButton {
                visible: galRoot.viewMode === "polaroid"
                compact: true; vectorShape: "refresh"
                text: "Neu mischen"
                tooltip: "Polaroid-Winkel auf dem Tisch neu anordnen"
                onClicked: galRoot.shuffleSalt = (galRoot.shuffleSalt + 3) % 17
            }
        }

        // Hauptbühne: Raster (Polaroid / Leuchttisch) ODER Dunkelkammer-Vollansicht
        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true

            Text {
                anchors.centerIn: parent
                visible: galRoot.items.length === 0
                text: "Keine Bilder oder GIFs in diesem Bereich gefunden."
                color: Design.textMuted; font.pixelSize: 13
            }

            GridView {
                id: galGrid
                anchors.fill: parent
                visible: galRoot.items.length > 0 && galRoot.viewMode !== "darkroom"
                clip: true
                cellWidth: Math.max(185, Math.floor((width - 8) / Math.max(2, Math.floor(width / 215))))
                cellHeight: galRoot.viewMode === "polaroid" ? 196 : 168
                model: galRoot.items
                ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                delegate: Item {
                    width: galGrid.cellWidth
                    height: galGrid.cellHeight

                    Rectangle {
                        id: photoFrame
                        anchors.fill: parent
                        anchors.margins: galRoot.viewMode === "polaroid" ? 11 : 6
                        radius: galRoot.viewMode === "polaroid" ? Math.min(10, Design.radiusCard) : Design.radiusCard
                        color: galRoot.viewMode === "polaroid" ? (Design.darkMode ? "#1E2532" : "#FFFFFF") : Design.cardBg
                        border.width: itemHover.containsMouse ? 2 : 1
                        border.color: itemHover.containsMouse ? Design.accent : Design.borderSubtle
                        rotation: galRoot.viewMode === "polaroid"
                                  ? (((index * 7 + galRoot.shuffleSalt) % 7) - 3) * 0.9
                                  : 0

                        ColumnLayout {
                            anchors.fill: parent
                            anchors.margins: galRoot.viewMode === "polaroid" ? 8 : 6
                            spacing: 5

                            Rectangle {
                                Layout.fillWidth: true
                                Layout.fillHeight: true
                                radius: Design.radiusCard
                                color: Design.surface
                                clip: true

                                AnimatedImage {
                                    anchors.fill: parent
                                    visible: Boolean(modelData.isGif)
                                    source: modelData.isGif ? ("file://" + modelData.path) : ""
                                    fillMode: Image.PreserveAspectCrop
                                    playing: visible
                                }
                                Image {
                                    anchors.fill: parent
                                    visible: !modelData.isGif
                                    source: !modelData.isGif ? ("file://" + modelData.path) : ""
                                    fillMode: Image.PreserveAspectCrop
                                    asynchronous: true
                                    sourceSize.width: 360
                                }
                                Rectangle {
                                    anchors.fill: parent
                                    color: galRoot.tintOverlay
                                    visible: galRoot.moodFilter !== "original"
                                }
                                Rectangle {
                                    anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 5
                                    visible: Boolean(modelData.isGif)
                                    width: 34; height: 18; radius: Math.min(9, Design.radiusChip)
                                    color: Design.accent
                                    Text {
                                        anchors.centerIn: parent
                                        text: "GIF"
                                        color: Design.btnPrimaryFg
                                        font.pixelSize: 10; font.weight: Font.Medium
                                    }
                                }
                            }

                            Text {
                                Layout.fillWidth: true
                                text: modelData.name
                                color: galRoot.viewMode === "polaroid" && !Design.darkMode ? "#0F172A" : Design.textPrimary
                                font.pixelSize: 11; font.weight: Font.Medium
                                elide: Text.ElideMiddle
                            }
                        }

                        MouseArea {
                            id: itemHover
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                galRoot.selectedIndex = index;
                                galRoot.zoomFactor = 1.0;
                                galRoot.viewMode = "darkroom";
                            }
                        }
                    }
                }
            }

            // Dunkelkammer-Einzelbühne
            ColumnLayout {
                anchors.fill: parent
                visible: galRoot.viewMode === "darkroom" && galRoot.items.length > 0
                spacing: 8

                readonly property var curItem: (galRoot.selectedIndex >= 0 && galRoot.selectedIndex < galRoot.items.length)
                                               ? galRoot.items[galRoot.selectedIndex] : ({ name: "", path: "", isGif: false, sizeKb: 0, dateLabel: "" })

                Rectangle {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    radius: Design.radiusCard
                    color: "#0B0F17"
                    border.width: 1; border.color: Design.borderSubtle
                    clip: true

                    Flickable {
                        anchors.fill: parent
                        contentWidth: Math.max(width, width * galRoot.zoomFactor)
                        contentHeight: Math.max(height, height * galRoot.zoomFactor)
                        clip: true

                        AnimatedImage {
                            width: parent.width; height: parent.height
                            visible: Boolean(parent.parent.parent.curItem.isGif)
                            source: visible ? ("file://" + parent.parent.parent.curItem.path) : ""
                            fillMode: Image.PreserveAspectFit
                            playing: visible
                        }
                        Image {
                            width: parent.width; height: parent.height
                            visible: !parent.parent.parent.curItem.isGif
                            source: visible && parent.parent.parent.curItem.path ? ("file://" + parent.parent.parent.curItem.path) : ""
                            fillMode: Image.PreserveAspectFit
                            asynchronous: true
                        }
                    }

                    WheelHandler {
                        onWheel: function(ev) {
                            var step = ev.angleDelta.y > 0 ? 0.15 : -0.15;
                            galRoot.zoomFactor = Math.max(0.5, Math.min(4.0, galRoot.zoomFactor + step));
                        }
                    }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 6

                    MxButton {
                        compact: true; vectorShape: "grid"; text: "Zur Übersicht"
                        onClicked: galRoot.viewMode = "polaroid"
                    }
                    MxButton {
                        compact: true; text: "← Vorheriges"
                        enabled: galRoot.selectedIndex > 0
                        onClicked: { galRoot.selectedIndex--; galRoot.zoomFactor = 1.0; }
                    }
                    MxButton {
                        compact: true; text: "Nächstes →"
                        enabled: galRoot.selectedIndex + 1 < galRoot.items.length
                        onClicked: { galRoot.selectedIndex++; galRoot.zoomFactor = 1.0; }
                    }
                    MxButton {
                        compact: true; primary: true; vectorShape: "send"; text: "In Chat"
                        onClicked: AiEngine.attachFileForContext(parent.parent.curItem.path, false)
                    }
                    MxButton {
                        compact: true; vectorShape: "pen"; text: "Ins Skizzen-Brett"
                        onClicked: DesktopGrid.spawnCapsule("sketch", "Skizzen-Brett", "pen", parent.parent.curItem.path, false)
                    }
                    MxButton {
                        compact: true; vectorShape: "checkSquare"; text: "An Aufgabe heften"
                        onClicked: {
                            NotesEngine.attachImageToNewTodo(parent.parent.curItem.name, parent.parent.curItem.path);
                            DesktopGrid.spawnCapsule("todos", "Aufgaben & To-Do", "checkSquare", "", false);
                        }
                    }
                    MxButton {
                        compact: true; vectorShape: "trash"; variant: "danger"; text: "Papierkorb"
                        onClicked: {
                            if (FileMgr.moveToTrash(parent.parent.curItem.path)) galRoot.reloadGallery();
                        }
                    }
                }
            }
        }
    }
}
