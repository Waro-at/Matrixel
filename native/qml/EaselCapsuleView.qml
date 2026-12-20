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
    readonly property bool wideSplitMode: width >= 680

    signal openModelSelectorRequested()
    signal openStudioPhotoPickerRequested()
    signal claimFullStageRequested()

    RowLayout {
        anchors.fill: parent
        spacing: 0

        // GROSSE LEINWAND LINKS (sobald das Atelier-Fenster breit ist oder die Hauptbühne besetzt)
        EaselMainStage {
            visible: atelierCap.wideSplitMode
            Layout.fillWidth: true
            Layout.fillHeight: true
            onOpenModelSelectorRequested: atelierCap.openModelSelectorRequested()
            onOpenStudioPhotoPickerRequested: atelierCap.openStudioPhotoPickerRequested()
        }

        Rectangle {
            visible: atelierCap.wideSplitMode
            Layout.fillHeight: true
            width: 1
            color: Design.border
        }

        // STEUERPULT (in schmaler Kachel/Seitenleiste volle Breite inkl. Kompakt-Leinwand; breit rechts 356 px)
        ScrollView {
            id: railScroll
            Layout.fillWidth: !atelierCap.wideSplitMode
            Layout.preferredWidth: atelierCap.wideSplitMode ? 356 : -1
            Layout.fillHeight: true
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
                        primary: Easel.viewTab === "sketch"
                        onClicked: {
                            Easel.viewTab = (Easel.viewTab === "sketch" ? "canvas" : "sketch");
                            if (!atelierCap.wideSplitMode && Easel.viewTab === "sketch")
                                atelierCap.claimFullStageRequested();
                        }
                    }
                    MxButton {
                        label: Design.icon("os.screenshot", "📷") + " Foto"
                        compact: true
                        onClicked: atelierCap.openStudioPhotoPickerRequested()
                    }
                    MxButton {
                        visible: !atelierCap.wideSplitMode
                        label: Design.icon("windowBead.fullscreen", "⛶") + " Hauptbühne"
                        compact: true
                        onClicked: {
                            Easel.viewTab = "canvas";
                            atelierCap.claimFullStageRequested();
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
                        width: 54; height: 54; radius: 8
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
                        onClicked: {
                            Easel.viewTab = (Easel.viewTab === "lighttable" ? "canvas" : "lighttable");
                            if (!atelierCap.wideSplitMode && Easel.viewTab === "lighttable")
                                atelierCap.claimFullStageRequested();
                        }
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

                // KOMPAKT-LEINWAND (erscheint automatisch, sobald das Atelier als Kachel oder Seitenleiste schmal läuft!)
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    visible: !atelierCap.wideSplitMode

                    Rectangle {
                        Layout.fillWidth: true
                        Layout.preferredHeight: Math.round(Math.min(290, Math.max(170, railScroll.width * 0.68)))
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
                            text: "Kompakt-Leinwand\n(Doppelklick = Hauptbühne)"
                            horizontalAlignment: Text.AlignHCenter
                            color: Design.textMuted
                            font.pixelSize: 11
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onDoubleClicked: atelierCap.claimFullStageRequested()
                        }

                        Rectangle {
                            anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: 6
                            height: 24; width: cZoomRow.implicitWidth + 12; radius: 12
                            color: Design.withAlpha(Design.surfaceElevated, 0.92)
                            border.width: 1; border.color: Design.cardBorder
                            RowLayout {
                                id: cZoomRow; anchors.centerIn: parent; spacing: 4
                                Text { text: Math.round(atelierCap.compactZoom * 100) + "%"; color: Design.textPrimary; font.pixelSize: 10 }
                                MxButton {
                                    label: Design.icon("windowBead.fullscreen", "⛶")
                                    compact: true; variant: "ghost"
                                    tooltip: "Groß auf Hauptbühne"
                                    onClicked: atelierCap.claimFullStageRequested()
                                }
                            }
                        }
                    }

                    Flow {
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
                                onClicked: atelierCap.compactTool = modelData.id
                            }
                        }
                    }
                }

                Text {
                    text: Design.icon("ui.sparkle", "✦") + " Dein Bildwunsch"
                    color: Design.accent
                    font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                    font.bold: true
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
                            color: Design.textPrimary; font.pixelSize: 11; font.bold: true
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
}
