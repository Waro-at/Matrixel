import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

/**
 * ZWEI-TEILE-ATELIER · TEIL 2 (Gekoppelte Seitenleiste Links oder Rechts):
 *  • Wenn ownsMainStage === true (Tab "🎨 Atelier" aktiv): Zeigt nur das Steuerpult.
 *  • Wenn ownsMainStage === false (z. B. "✒️ Skizzenbrett" oder "🖥️ Schreibtisch" hat den Hauptbildschirm übernommen):
 *    Alles vom Hauptbildschirm wird klein und schiebt sich automatisch hier oben in die Seitenleiste hinein!
 */
MxSidebarPanelWindow {
    id: railRoot
    surfaceRole: "sidebar"
    windowId: "atelier-rail"
    windowTitle: Easel.activePortfolioName
    windowIconKey: "os.atelier"
    windowRealm: MiniSdk.atelierRailSide === "left" ? "left-column" : "right-column"
    windowPreset: "atelier"
    gridManaged: false
    bodyDragEnabled: false
    contentMargins: 8

    property bool ownsMainStage: false
    property real compactZoom: 1.0
    property string compactTool: "brush"

    signal requestClaimMainStage()
    signal requestCloseAtelier()
    signal openModelSelectorRequested()
    signal openStudioPhotoPickerRequested()

    extraBeadActions: [
        {
            act: "claim-stage",
            iconKey: "windowBead.fullscreen",
            visible: !railRoot.ownsMainStage,
            enabled: true,
            tipKey: "window.tipFullscreen",
            priority: 85
        },
        {
            act: "toggle-side",
            iconKey: MiniSdk.atelierRailSide === "left" ? "windowBead.dockRight" : "windowBead.dockLeft",
            visible: true,
            enabled: true,
            tipKey: "sidebar.dockSideTooltip",
            priority: 80
        }
    ]

    onCloseRequested: railRoot.requestCloseAtelier()
    onExtraActionTriggered: function(actId) {
        if (actId === "claim-stage") railRoot.requestClaimMainStage();
        else if (actId === "toggle-side") MiniSdk.toggleAtelierRailSide();
    }
    onCustomBeadDragged: function(gx, gy) {
        if (railRoot.parent) {
            const lx = railRoot.parent.mapFromGlobal(gx, gy).x;
            if ((lx < railRoot.parent.width * 0.5) !== (MiniSdk.atelierRailSide === "left"))
                MiniSdk.toggleAtelierRailSide();
        }
    }

    ScrollView {
        id: railScroll
        anchors.fill: parent
        clip: true
        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

        ColumnLayout {
            width: Math.max(210, railRoot.width - 22)
            spacing: 8

            // 2) WERKZEUG-PILLEN (+ Blatt · Skizze · Foto · Atelier) + Bild-Modellwähler
            Flow {
                Layout.fillWidth: true
                spacing: 5
                MxButton { label: "+ Blatt"; compact: true; onClicked: Easel.createNewSheet() }
                MxButton {
                    label: "✏️ Skizze"; compact: true
                    primary: Easel.viewTab === "sketch"
                    onClicked: {
                        Easel.viewTab = (Easel.viewTab === "sketch" ? "canvas" : "sketch");
                        if (!railRoot.ownsMainStage && Easel.viewTab === "sketch") railRoot.requestClaimMainStage();
                    }
                }
                MxButton { label: "📷 Foto"; compact: true; onClicked: railRoot.openStudioPhotoPickerRequested() }
                MxButton {
                    label: "🖼️ Atelier"; compact: true
                    primary: railRoot.ownsMainStage && Easel.viewTab === "canvas"
                    onClicked: {
                        Easel.viewTab = "canvas";
                        railRoot.requestClaimMainStage();
                    }
                }
                MxModelSelector {
                    slotId: "atelier.bild"
                    capability: "image"
                    selectorPreset: "atelierImage"
                    onOpenEnginesSettingsRequested: railRoot.openModelSelectorRequested()
                }
            }

            // 3) HORIZONTALER BLÄTTER-STREIFEN
            ListView {
                Layout.fillWidth: true
                Layout.preferredHeight: 58
                orientation: ListView.Horizontal
                spacing: 6
                clip: true
                model: Easel.threads
                delegate: Rectangle {
                    width: 54; height: 54
                    radius: Design.radiusCard
                    color: Design.bg
                    border.width: modelData.threadId === Easel.activeThreadId ? 2 : 1
                    border.color: modelData.threadId === Easel.activeThreadId ? Design.accent : Design.cardBorder
                    clip: true
                    Image {
                        anchors.fill: parent
                        anchors.margins: 2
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

            // 4) VERSION · LEUCHTTISCH · IN CHAT
            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                MxBadge { text: "v" + ((Easel.activeVersionData.versionIndex || 0) + 1) }
                MxButton {
                    label: "✨ Leuchttisch (" + Easel.lightTableCount + ")"
                    compact: true
                    primary: Easel.viewTab === "lighttable"
                    onClicked: {
                        Easel.viewTab = (Easel.viewTab === "lighttable" ? "canvas" : "lighttable");
                        if (Easel.viewTab === "lighttable") railRoot.requestClaimMainStage();
                    }
                }
                Item { Layout.fillWidth: true }
                MxButton {
                    label: "💬 In Chat"
                    compact: true
                    onClicked: {
                        Easel.sendActiveImageToChat();
                        StageCtrl.chatSheetCollapsed = false;
                        StageCtrl.showOsToast("🖼️ Atelier-Bild in den KI-Rucksack gelegt!");
                    }
                }
            }

            // 5) ZWEI-TEILE-MAGIE (Screenshots 2, 4 & 5!):
            // Sobald Skizzenbrett oder Schreibtisch den Hauptbildschirm übernimmt (!ownsMainStage),
            // erscheint die komplette Hauptbildschirm-Leinwand verkleinert direkt hier in der Seitenleiste!
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 6
                visible: !railRoot.ownsMainStage

                Rectangle {
                    Layout.fillWidth: true
                    Layout.preferredHeight: Math.round(Math.min(310, Math.max(190, railRoot.width * 0.72)))
                    radius: Design.radiusCard
                    color: Design.bg
                    border.width: 1
                    border.color: Design.accent
                    clip: true

                    Image {
                        anchors.centerIn: parent
                        width: (parent.width - 12) * railRoot.compactZoom
                        height: (parent.height - 12) * railRoot.compactZoom
                        fillMode: Image.PreserveAspectFit
                        source: Easel.activeVersionData.imageUrl || ""
                        asynchronous: true
                    }

                    Text {
                        anchors.centerIn: parent
                        visible: !Easel.activeVersionData.imageUrl
                        text: "🎨 Kompakt-Leinwand\n(Klick = Groß im Hauptbereich)"
                        horizontalAlignment: Text.AlignHCenter
                        color: Design.textMuted
                        font.pixelSize: 11
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onDoubleClicked: railRoot.requestClaimMainStage()
                    }

                    // Kompakt-Zoom links unten wie auf Screenshot 2 & 5
                    Rectangle {
                        anchors.left: parent.left
                        anchors.bottom: parent.bottom
                        anchors.margins: 6
                        height: 24
                        width: cZoomRow.implicitWidth + 12
                        radius: Math.min(12, Design.radiusChip)
                        color: Qt.rgba(Design.surfaceElevated.r, Design.surfaceElevated.g, Design.surfaceElevated.b, 0.9)
                        border.width: 1
                        border.color: Design.cardBorder
                        RowLayout {
                            id: cZoomRow
                            anchors.centerIn: parent
                            spacing: 4
                            Text {
                                text: "🔍 " + Math.round(railRoot.compactZoom * 100) + "%"
                                color: Design.textPrimary
                                font.pixelSize: 10
                            }
                            MxButton { label: "⛶"; compact: true; variant: "ghost"; tooltip: "Groß auf Hauptbildschirm"; onClicked: railRoot.requestClaimMainStage() }
                        }
                    }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 4
                    Repeater {
                        model: [
                            { id: "brush", label: "🖌️ Pinsel" },
                            { id: "text",  label: "T Text" },
                            { id: "tune",  label: "🎚️ Feinschliff" },
                            { id: "crop",  label: "✂️ Freistellen & Umbau" }
                        ]
                        delegate: MxButton {
                            compact: true
                            variant: railRoot.compactTool === modelData.id ? "primary" : "soft"
                            label: modelData.label
                            onClicked: railRoot.compactTool = modelData.id
                        }
                    }
                }
            }

            // 6) DEIN BILDWUNSCH & MAL-KNOPF
            Text {
                text: "✨ Dein Bildwunsch"
                color: Design.accent
                font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                font.weight: Font.Medium
            }

            TextArea {
                id: wishField
                Layout.fillWidth: true
                Layout.preferredHeight: 74
                wrapMode: TextEdit.Wrap
                placeholderText: "Beschreibe auf Deutsch, was du sehen oder am aktuellen Bild verändern möchtest…"
                color: Design.textPrimary
                font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                background: Rectangle {
                    radius: Design.radiusBtn
                    color: Design.surfaceElevated
                    border.width: wishField.activeFocus ? 2 : 1
                    border.color: wishField.activeFocus ? Design.accent : Design.cardBorder
                }
            }

            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: Easel.continueFromVisible ? "soft" : "ghost"
                label: (Easel.continueFromVisible ? "☑ " : "☐ ") + "🖼️ Am sichtbaren Bild weiterarbeiten"
                onClicked: Easel.continueFromVisible = !Easel.continueFromVisible
            }

            MxButton {
                Layout.fillWidth: true
                primary: true
                enabled: !Easel.generating
                label: Easel.generating
                       ? "⏳ KI malt dein Bild…"
                       : (Easel.continueFromVisible && Easel.activeVersionData.imageUrl
                          ? "✨ Änderung ins Bild malen"
                          : "✨ Neues Bild erschaffen")
                onClicked: {
                    if (wishField.text.trim().length > 0) {
                        Easel.generateOrPaintImage(wishField.text.trim());
                    } else {
                        StageCtrl.showOsToast("💡 Bitte gib zuerst oben deinen Bildwunsch ein.");
                    }
                }
            }

            // 7) FORMAT, QUALITÄT & STIL-VORLAGEN
            Flow {
                Layout.fillWidth: true
                spacing: 4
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
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: [
                        { id: "draft",  label: "⚡ Entwurf" },
                        { id: "master", label: "💎 Meister" }
                    ]
                    delegate: MxButton {
                        Layout.fillWidth: true
                        compact: true
                        primary: Easel.qualityTier === modelData.id
                        label: modelData.label
                        onClicked: Easel.qualityTier = modelData.id
                    }
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 4
                Repeater {
                    model: [
                        { id: "photo",  label: "📷 Foto & Echt" },
                        { id: "cinema", label: "🎬 Kino & Welt" },
                        { id: "art",    label: "🎨 Malerei & Buch" },
                        { id: "anime",  label: "✏️ Skizze & Anime" }
                    ]
                    delegate: MxButton {
                        compact: true
                        primary: Easel.styleCategory === modelData.id
                        label: modelData.label
                        onClicked: Easel.styleCategory = modelData.id
                    }
                }
            }

            // 8) FIGUREN-, STIL- & SKIZZEN-TRESOR
            MxCard {
                Layout.fillWidth: true
                padding: 8
                ColumnLayout {
                    width: parent.width
                    spacing: 6
                    Text {
                        text: "🗂️ Figuren-, Stil- & Skizzen-Tresor (" + Easel.referenceCards.length + ")"
                        color: Design.textPrimary
                        font.pixelSize: 11
                        font.weight: Font.Medium
                    }
                    MxButton {
                        Layout.fillWidth: true
                        compact: true
                        variant: "soft"
                        label: "+ Neue Figur, Stil-Vorlage oder Skizze merken"
                        onClicked: railRoot.openStudioPhotoPickerRequested()
                    }
                }
            }
        }
    }
}

