import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: atelierCap
    property string instanceId: ""
    property real compactZoom: 1.0
    property string compactTool: "brush"

    readonly property bool stageWindowOpen: DesktopGrid.activeFullStageAppType === "easel-stage"

    signal openModelSelectorRequested()
    signal openStudioPhotoPickerRequested()

    function openDetachedAtelierStage() {
        DesktopGrid.spawnFullStageCapsule("easel-stage", "Atelier", Design.icon("os.atelier", "🎨"), "");
    }

    ScrollView {
        id: railScroll
        anchors.fill: parent
        clip: true
        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

        ColumnLayout {
            width: Math.max(210, railScroll.width - 20)
            x: 10
            y: 8
            spacing: 8

            Flow {
                Layout.fillWidth: true
                spacing: 5
                MxButton { label: "+ Blatt"; compact: true; onClicked: Easel.createNewSheet() }
                MxButton {
                    label: Design.icon("os.sketch", "✒") + " Skizze"
                    compact: true
                    primary: Easel.viewTab === "sketch" && atelierCap.stageWindowOpen
                    onClicked: {
                        Easel.viewTab = "sketch";
                        atelierCap.openDetachedAtelierStage();
                    }
                }
                MxButton {
                    label: Design.icon("os.screenshot", "📷") + " Foto"
                    compact: true
                    onClicked: atelierCap.openStudioPhotoPickerRequested()
                }
                MxButton {
                    label: Design.icon("os.atelier", "🎨") + " Atelier"
                    compact: true
                    primary: atelierCap.stageWindowOpen && Easel.viewTab === "canvas"
                    tooltip: "Abgetrenntes Hauptfenster an die Hauptbühne andocken"
                    onClicked: {
                        Easel.viewTab = "canvas";
                        atelierCap.openDetachedAtelierStage();
                    }
                }
                MxModelSelector {
                    slotId: "atelier.bild"
                    capability: "image"
                    selectorPreset: "atelierImage"
                    onOpenEnginesSettingsRequested: atelierCap.openModelSelectorRequested()
                }
            }

            ListView {
                Layout.fillWidth: true
                Layout.preferredHeight: 58
                orientation: ListView.Horizontal
                spacing: 6
                clip: true
                model: Easel.threads
                delegate: Rectangle {
                    width: 54; height: 54; radius: Design.radiusCard
                    color: Design.bg
                    border.width: modelData.threadId === Easel.activeThreadId ? 2 : 1
                    border.color: modelData.threadId === Easel.activeThreadId ? Design.accent : Design.cardBorder
                    clip: true
                    Image {
                        anchors.fill: parent; anchors.margins: 2
                        fillMode: Image.PreserveAspectCrop
                        source: modelData.thumbUrl || ""
                        asynchronous: true
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: Easel.activeThreadId = modelData.threadId
                    }
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                MxBadge { text: "v" + ((Easel.activeVersionData.versionIndex || 0) + 1) }
                MxButton {
                    label: Design.icon("ui.sparkle", "✦") + " Leuchttisch (" + Easel.lightTableCount + ")"
                    compact: true
                    primary: Easel.viewTab === "lighttable"
                    onClicked: Easel.viewTab = (Easel.viewTab === "lighttable" ? "canvas" : "lighttable")
                }
                Item { Layout.fillWidth: true }
                MxButton {
                    label: Design.icon("windowBead.ai", "✦") + " In Chat"
                    compact: true
                    onClicked: {
                        Easel.sendActiveImageToChat();
                        StageCtrl.chatSheetCollapsed = false;
                        StageCtrl.showOsToast("Atelier-Bild in den KI-Rucksack gelegt!");
                    }
                }
            }

            // KLEINES BILD ODER KLEINER LEUCHTTISCH (erscheint sofort, sobald das 2. Hauptfenster geschlossen ist!)
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 6
                visible: !atelierCap.stageWindowOpen

                Rectangle {
                    visible: Easel.viewTab === "lighttable"
                    Layout.fillWidth: true
                    Layout.preferredHeight: 236
                    radius: Design.radiusCard
                    color: Design.bg
                    border.width: 1
                    border.color: Design.accent
                    clip: true

                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 6

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 6
                            Text {
                                text: "Leuchttisch (" + Easel.lightTableCount + ")"
                                color: Design.accent
                                font.pixelSize: 11
                                font.weight: Font.Medium
                                Layout.fillWidth: true
                            }
                            MxButton {
                                compact: true; primary: true
                                enabled: Easel.lightTableCount > 0
                                label: "Speichern (" + Easel.lightTableCount + ")"
                                onClicked: StageCtrl.showOsToast(Easel.exportLightTableSelection(true))
                            }
                            MxButton {
                                compact: true; variant: "ghost"
                                label: Design.icon("windowBead.fullscreen", "⛶")
                                tooltip: "Leuchttisch groß am Hauptfenster öffnen"
                                onClicked: atelierCap.openDetachedAtelierStage()
                            }
                        }

                        GridView {
                            Layout.fillWidth: true
                            Layout.fillHeight: true
                            cellWidth: Math.max(96, Math.floor((parent.width - 8) * 0.5))
                            cellHeight: 112
                            clip: true
                            model: Easel.threads
                            delegate: Item {
                                width: GridView.view.cellWidth - 6
                                height: 106
                                Rectangle {
                                    anchors.fill: parent
                                    radius: Design.radiusInput
                                    color: Design.surface
                                    border.width: modelData.onLightTable ? 2 : 1
                                    border.color: modelData.onLightTable ? Design.accent : Design.cardBorder
                                    clip: true

                                    Image {
                                        anchors.fill: parent; anchors.margins: 2
                                        fillMode: Image.PreserveAspectCrop
                                        source: modelData.thumbUrl || ""
                                        asynchronous: true
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: {
                                            Easel.activeThreadId = modelData.threadId;
                                            Easel.viewTab = "canvas";
                                        }
                                        onDoubleClicked: atelierCap.openDetachedAtelierStage()
                                    }

                                    MxButton {
                                        anchors.right: parent.right; anchors.top: parent.top; anchors.margins: 4
                                        compact: true
                                        primary: modelData.onLightTable === true
                                        label: modelData.onLightTable ? "✓" : "+"
                                        onClicked: Easel.toggleLightTableSelection(modelData.threadId)
                                    }
                                }
                            }
                        }
                    }
                }

                Rectangle {
                    visible: Easel.viewTab !== "lighttable"
                    Layout.fillWidth: true
                    Layout.preferredHeight: Math.round(Math.min(280, Math.max(176, railScroll.width * 0.68)))
                    radius: Design.radiusCard
                    color: Design.bg
                    border.width: 1
                    border.color: Design.accent
                    clip: true

                    Image {
                        anchors.centerIn: parent
                        width: (parent.width - 12) * atelierCap.compactZoom
                        height: (parent.height - 12) * atelierCap.compactZoom
                        fillMode: Image.PreserveAspectFit
                        source: Easel.activeVersionData.imageUrl || ""
                        asynchronous: true
                    }

                    Text {
                        anchors.centerIn: parent
                        visible: !Easel.activeVersionData.imageUrl
                        text: "Kompakt-Leinwand\n(Doppelklick = Groß im Hauptfenster)"
                        horizontalAlignment: Text.AlignHCenter
                        color: Design.textMuted
                        font.pixelSize: 11
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onDoubleClicked: atelierCap.openDetachedAtelierStage()
                    }

                    Rectangle {
                        anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: 6
                        height: 24; width: cZoomRow.implicitWidth + 12; radius: Math.min(12, Design.radiusChip)
                        color: Design.withAlpha(Design.surfaceElevated, 0.92)
                        border.width: 1; border.color: Design.cardBorder
                        RowLayout {
                            id: cZoomRow; anchors.centerIn: parent; spacing: 4
                            Text { text: Math.round(atelierCap.compactZoom * 100) + "%"; color: Design.textPrimary; font.pixelSize: 10 }
                            MxButton {
                                label: Design.icon("windowBead.fullscreen", "⛶")
                                compact: true; variant: "ghost"
                                tooltip: "Abgetrenntes Atelier-Hauptfenster öffnen"
                                onClicked: atelierCap.openDetachedAtelierStage()
                            }
                        }
                    }
                }

                Flow {
                    visible: Easel.viewTab !== "lighttable"
                    Layout.fillWidth: true; spacing: 4
                    Repeater {
                        model: [
                            { id: "brush", label: "Pinsel" },
                            { id: "text",  label: "T Text" },
                            { id: "tune",  label: "Feinschliff" },
                            { id: "crop",  label: "Freistellen & Umbau" }
                        ]
                        delegate: MxButton {
                            compact: true
                            variant: atelierCap.compactTool === modelData.id ? "primary" : "soft"
                            label: modelData.label
                            onClicked: {
                                atelierCap.compactTool = modelData.id;
                                if (modelData.id === "brush") {
                                    Easel.viewTab = "sketch";
                                    atelierCap.openDetachedAtelierStage();
                                }
                            }
                        }
                    }
                }
            }

            Text {
                text: Design.icon("ui.sparkle", "✦") + " Dein Bildwunsch"
                color: Design.accent
                font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                font.weight: Font.Medium
            }

            MxTextArea {
                id: wishField
                Layout.fillWidth: true
                Layout.preferredHeight: 74
                placeholderText: "Beschreibe auf Deutsch, was du sehen oder am aktuellen Bild verändern möchtest…"
            }

            MxButton {
                Layout.fillWidth: true; compact: true
                variant: Easel.continueFromVisible ? "soft" : "ghost"
                label: (Easel.continueFromVisible ? "☑ " : "☐ ") + "Am sichtbaren Bild weiterarbeiten"
                onClicked: Easel.continueFromVisible = !Easel.continueFromVisible
            }

            MxButton {
                Layout.fillWidth: true; primary: true
                enabled: !Easel.generating
                label: Easel.generating
                       ? "KI malt dein Bild…"
                       : (Easel.continueFromVisible && Easel.activeVersionData.imageUrl
                          ? "Änderung ins Bild malen"
                          : "Neues Bild erschaffen")
                onClicked: {
                    if (wishField.text.trim().length > 0) Easel.generateOrPaintImage(wishField.text.trim());
                    else StageCtrl.showOsToast("Bitte gib zuerst deinen Bildwunsch ein.");
                }
            }

            Flow {
                Layout.fillWidth: true; spacing: 4
                Repeater {
                    model: ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"]
                    delegate: MxButton {
                        compact: true
                        primary: Easel.aspectRatio === modelData
                        label: modelData
                        onClicked: Easel.aspectRatio = modelData
                    }
                }
            }

            RowLayout {
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: [{ id: "draft", label: "Entwurf" }, { id: "master", label: "Meister" }]
                    delegate: MxButton {
                        Layout.fillWidth: true; compact: true
                        primary: Easel.qualityTier === modelData.id
                        label: modelData.label
                        onClicked: Easel.qualityTier = modelData.id
                    }
                }
            }

            Flow {
                Layout.fillWidth: true; spacing: 4
                Repeater {
                    model: [
                        { id: "photo",  label: "Foto & Echt" },
                        { id: "cinema", label: "Kino & Welt" },
                        { id: "art",    label: "Malerei & Buch" },
                        { id: "anime",  label: "Skizze & Anime" }
                    ]
                    delegate: MxButton {
                        compact: true
                        primary: Easel.styleCategory === modelData.id
                        label: modelData.label
                        onClicked: Easel.styleCategory = modelData.id
                    }
                }
            }

            MxCard {
                Layout.fillWidth: true; padding: 8
                ColumnLayout {
                    width: parent.width; spacing: 6
                    Text {
                        text: "Figuren-, Stil- & Skizzen-Tresor (" + Easel.referenceCards.length + ")"
                        color: Design.textPrimary; font.pixelSize: 11; font.weight: Font.Medium
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "soft"
                        label: "+ Neue Figur, Stil-Vorlage oder Skizze merken"
                        onClicked: atelierCap.openStudioPhotoPickerRequested()
                    }
                }
            }
        }
    }
}
