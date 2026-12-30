import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

/**
 * ZWEI-TEILE-ATELIER · TEIL 1 (Hauptbildschirm):
 * Zeigt die große Arbeitsfläche (Leinwand / Leuchttisch / Studio-Skizze),
 * solange "Atelier" den Hauptbildschirm besitzt. Übernimmt Skizzenbrett oder Schreibtisch
 * den Hauptbildschirm, schrumpft diese Bühne automatisch in EaselSideRail hinein!
 */
Rectangle {
    id: stageRoot
    color: Design.bg
    clip: true

    signal openModelSelectorRequested()
    signal openStudioPhotoPickerRequested()

    property real canvasZoom: 1.0
    property bool saveWithPrompts: true
    property string activeTool: "brush"

    // MODUS A: LEUCHTTISCH
    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 10
        visible: Easel.viewTab === "lighttable"

        MxCard {
            Layout.fillWidth: true
            implicitHeight: 46
            RowLayout {
                anchors.fill: parent
                anchors.margins: 8
                spacing: 8
                Text {
                    text: "✨ Leuchttisch (" + Easel.lightTableCount + " Bilder)"
                    color: Design.accent
                    font.pixelSize: Math.round(13 * SettingsEngine.uiScale)
                    font.weight: Font.Medium
                }
                MxButton {
                    label: "Auswahl aufheben"
                    compact: true
                    onClicked: Easel.clearLightTableSelection()
                }
                Item { Layout.fillWidth: true }
                MxButton {
                    label: stageRoot.saveWithPrompts ? "☑ Prompts mit-speichern" : "☐ Nur Bilder"
                    compact: true
                    variant: "soft"
                    onClicked: stageRoot.saveWithPrompts = !stageRoot.saveWithPrompts
                }
                MxButton {
                    label: "💾 Speichern (" + Easel.lightTableCount + ")"
                    compact: true
                    primary: true
                    enabled: Easel.lightTableCount > 0
                    onClicked: {
                        const msg = Easel.exportLightTableSelection(stageRoot.saveWithPrompts);
                        StageCtrl.showOsToast("✨ " + msg);
                    }
                }
            }
        }

        GridView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            cellWidth: 236
            cellHeight: 276
            clip: true
            model: Easel.threads
            delegate: Item {
                width: 226
                height: 266
                MxCard {
                    anchors.fill: parent
                    clickable: true
                    onClicked: {
                        Easel.activeThreadId = modelData.threadId;
                        Easel.viewTab = "canvas";
                    }
                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 6
                        Rectangle {
                            Layout.fillWidth: true
                            Layout.fillHeight: true
                            radius: Design.radiusBtn
                            color: Design.surface
                            clip: true
                            Image {
                                anchors.fill: parent
                                fillMode: Image.PreserveAspectCrop
                                source: modelData.thumbUrl || ""
                                asynchronous: true
                            }
                            MxButton {
                                anchors.right: parent.right
                                anchors.top: parent.top
                                anchors.margins: 6
                                compact: true
                                primary: modelData.onLightTable === true
                                label: modelData.onLightTable ? "✓" : "+"
                                tooltip: "Auf den Leuchttisch legen / entfernen"
                                onClicked: Easel.toggleLightTableSelection(modelData.threadId)
                            }
                        }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.title || "Atelier-Blatt"
                            color: Design.textPrimary
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            elide: Text.ElideRight
                        }
                    }
                }
            }
        }
    }

    // MODUS B: SKIZZE IM ATELIER (Studio-Insel-Schutz, lazy geladen damit kein unsichtbarer Hintergrund-Listener lauscht!)
    Loader {
        anchors.fill: parent
        anchors.margins: 8
        active: stageRoot.visible && Easel.viewTab === "sketch"
        visible: active
        sourceComponent: SketchStudioView {}
    }

    // MODUS C: GROSSE HAUPT-BILDLEINWAND (wie Walters Screenshot 1)
    Item {
        anchors.fill: parent
        visible: Easel.viewTab === "canvas"

        Rectangle {
            anchors.fill: parent
            anchors.margins: 12
            anchors.bottomMargin: 52
            radius: Design.radiusCard
            color: Design.surface
            border.width: 1
            border.color: Design.cardBorder
            clip: true

            Image {
                id: mainArtwork
                anchors.centerIn: parent
                width: Math.max(120, (parent.width - 28) * stageRoot.canvasZoom)
                height: Math.max(120, (parent.height - 28) * stageRoot.canvasZoom)
                fillMode: Image.PreserveAspectFit
                source: Easel.activeVersionData.imageUrl || ""
                asynchronous: true
                smooth: true
            }

            ColumnLayout {
                anchors.centerIn: parent
                spacing: 10
                visible: !Easel.activeVersionData.imageUrl
                Text {
                    Layout.alignment: Qt.AlignHCenter
                    text: "🎨 Bilder-Atelier & Leuchttisch"
                    color: Design.textPrimary
                    font.pixelSize: 18
                    font.weight: Font.Medium
                }
                Text {
                    Layout.alignment: Qt.AlignHCenter
                    text: "Wähle in der Atelier-Seitenleiste ein Blatt, lade ein Foto oder beschreibe dein Wunschbild."
                    color: Design.textSecondary
                    font.pixelSize: 12
                }
                MxButton {
                    Layout.alignment: Qt.AlignHCenter
                    label: "📷 Foto ins Atelier laden"
                    primary: true
                    onClicked: stageRoot.openStudioPhotoPickerRequested()
                }
            }

            // Schwebende Zoom-Pille links unten im Bildrahmen (wie Screenshot 1)
            Rectangle {
                anchors.left: parent.left
                anchors.bottom: parent.bottom
                anchors.margins: 12
                height: 30
                width: zoomRow.implicitWidth + 18
                radius: Math.min(15, Design.radiusChip)
                color: Qt.rgba(Design.surfaceElevated.r, Design.surfaceElevated.g, Design.surfaceElevated.b, 0.92)
                border.width: 1
                border.color: Design.cardBorder

                RowLayout {
                    id: zoomRow
                    anchors.centerIn: parent
                    spacing: 6
                    MxButton {
                        label: "🔍 " + Math.round(stageRoot.canvasZoom * 100) + "%"
                        compact: true
                        variant: "ghost"
                        tooltip: "Zoom auf 100 % zurücksetzen"
                        onClicked: stageRoot.canvasZoom = 1.0
                    }
                    MxButton {
                        label: "−"; compact: true; variant: "ghost"
                        tooltip: "Verkleinern"
                        onClicked: stageRoot.canvasZoom = Math.max(0.4, stageRoot.canvasZoom - 0.15)
                    }
                    MxButton {
                        label: "+"; compact: true; variant: "ghost"
                        tooltip: "Vergrößern"
                        onClicked: stageRoot.canvasZoom = Math.min(3.0, stageRoot.canvasZoom + 0.15)
                    }
                }
            }
        }

        // Untere Atelier-Werkzeugleiste (🖌️ Pinsel · T Text · 🎚️ Feinschliff · ✂️ Freistellen & Umbau)
        RowLayout {
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            anchors.leftMargin: 14
            anchors.bottomMargin: 10
            spacing: 6

            Repeater {
                model: [
                    { id: "brush", label: "🖌️ Pinsel" },
                    { id: "text",  label: "T Text" },
                    { id: "tune",  label: "🎚️ Feinschliff" },
                    { id: "crop",  label: "✂️ Freistellen & Umbau" }
                ]
                delegate: MxButton {
                    compact: true
                    primary: stageRoot.activeTool === modelData.id
                    variant: stageRoot.activeTool === modelData.id ? "primary" : "soft"
                    label: modelData.label
                    onClicked: {
                        stageRoot.activeTool = modelData.id;
                        if (modelData.id === "brush") Easel.viewTab = "sketch";
                    }
                }
            }
        }
    }
}
