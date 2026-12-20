import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0
import "components"

ColumnLayout {
    id: studioRoot
    spacing: 6
    signal openBgImagePickerRequested()
    signal transferToAtelierRequested(string imgPath)

    property bool showThoughtBook: false
    readonly property var inkPalette: [
        "#0f172a", "#ef4444", "#f59e0b", "#10b981", "#0ea5e9", "#6366f1", "#ec4899", "#8b5cf6"
    ]
    readonly property var magicStamps: ["🌟", "🦋", "🚀", "🐱", "🌈", "❤️", "👑", "🦖"]

    function loadBgFromPath(path) {
        sketchCanvas.loadBackgroundImage(path);
    }

    // 1) WELTEN-UMSCHALTER (Kind · Philosoph · Technik · Kritzel) + Gedanken-Buch
    MxCard {
        Layout.fillWidth: true
        surfaceRole: true
        padding: 6
        implicitHeight: topBarRow.implicitHeight + 12

        RowLayout {
            id: topBarRow
            anchors.fill: parent
            spacing: 5

            Repeater {
                model: [
                    { id: "kind",      lbl: "🖍️ Kind" },
                    { id: "philosoph", lbl: "🌿 Philosoph" },
                    { id: "technik",   lbl: "🛠️ Technik" },
                    { id: "kritzel",   lbl: "✏️ Kritzel" }
                ]
                delegate: MxButton {
                    compact: true
                    activeState: sketchCanvas.studioMode === modelData.id
                    text: modelData.lbl
                    onClicked: {
                        sketchCanvas.studioMode = modelData.id;
                        if (modelData.id !== "philosoph") studioRoot.showThoughtBook = false;
                    }
                }
            }

            Item { Layout.fillWidth: true }

            MxButton {
                visible: sketchCanvas.studioMode === "kind"
                compact: true
                variant: "primary"
                text: "🧚 Geschichte erzählen!"
                onClicked: {
                    var p = sketchCanvas.saveToHeimat("kinder-zauberbild");
                    if (p.length > 0) {
                        AiEngine.attachFileForContext(p, false);
                        AiEngine.sendPrompt("Bestaune bitte liebevoll dieses selbstgemalte Bild und erfinde eine warme, fantasievolle Vorlese-Geschichte dazu! 🌸✨");
                        StageCtrl.showOsToast("🧚 Zauberbild übergeben – die KI erzählt jetzt eine Geschichte im Chat!");
                    }
                }
            }

            MxButton {
                visible: sketchCanvas.studioMode === "philosoph"
                compact: true
                activeState: studioRoot.showThoughtBook
                text: studioRoot.showThoughtBook ? "🎨 Zurück zum Blatt" : "📖 Gedanken-Buch"
                onClicked: studioRoot.showThoughtBook = !studioRoot.showThoughtBook
            }

            Repeater {
                model: [
                    { id: "dots",  lbl: "⠿ Punkte" },
                    { id: "grid",  lbl: "⊞ Karo" },
                    { id: "lined", lbl: "☰ Linien" },
                    { id: "blank", lbl: "⬜ Blanko" }
                ]
                delegate: MxButton {
                    compact: true
                    activeState: sketchCanvas.paperStyle === modelData.id
                    text: modelData.lbl
                    onClicked: sketchCanvas.paperStyle = modelData.id
                }
            }
        }
    }

    // 2) WERKZEUG- & SPEZIAL-LEISTE JE NACH ATELIER-WELT
    MxCard {
        Layout.fillWidth: true
        surfaceRole: true
        padding: 6
        implicitHeight: toolFlow.implicitHeight + 12

        Flow {
            id: toolFlow
            width: parent.width
            spacing: 5

            Repeater {
                model: [
                    { id: "pen",    lbl: "✏️ Stift" },
                    { id: "marker", lbl: "🖍️ Marker" },
                    { id: "line",   lbl: "📏 Linie" },
                    { id: "arrow",  lbl: "↗ Pfeil" },
                    { id: "rect",   lbl: "▭ Kasten" },
                    { id: "circle", lbl: "◯ Kreis" },
                    { id: "eraser", lbl: "🧽 Radierer" }
                ]
                delegate: MxButton {
                    compact: true
                    activeState: sketchCanvas.activeTool === modelData.id
                    text: modelData.lbl
                    onClicked: sketchCanvas.activeTool = modelData.id
                }
            }

            // KINDER-ZAUBERSTEMPEL
            Repeater {
                model: sketchCanvas.studioMode === "kind" ? studioRoot.magicStamps : []
                delegate: MxButton {
                    compact: true
                    activeState: sketchCanvas.activeTool === "stamp" && sketchCanvas.activeStamp === modelData
                    text: modelData
                    tooltipText: "Zauberstempel aufs Blatt tupfen"
                    onClicked: sketchCanvas.activeStamp = modelData
                }
            }

            // PHILOSOPHIE-DENKBÜHNEN
            Repeater {
                model: sketchCanvas.studioMode === "philosoph" ? [
                    { k: "polarity",     lbl: "⚖️ Polarität" },
                    { k: "triad",        lbl: "🔺 Dreiheit" },
                    { k: "origin_fruit", lbl: "🌱 Ursprung→Frucht" }
                ] : []
                delegate: MxButton {
                    compact: true
                    text: modelData.lbl
                    tooltipText: "Denkbühne auf dem Blatt vorzeichnen"
                    onClicked: sketchCanvas.placePhilosophyTemplate(modelData.k)
                }
            }

            MxButton {
                visible: sketchCanvas.studioMode === "technik"
                compact: true
                activeState: sketchCanvas.snapGrid
                text: "🧲 Fang-Raster"
                onClicked: sketchCanvas.snapGrid = !sketchCanvas.snapGrid
            }

            Repeater {
                model: studioRoot.inkPalette
                delegate: Rectangle {
                    width: 22; height: 22; radius: 11
                    color: modelData
                    border.color: sketchCanvas.strokeColor == modelData ? Design.accent : Design.border
                    border.width: sketchCanvas.strokeColor == modelData ? 3 : 1
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            sketchCanvas.strokeColor = modelData;
                            if (sketchCanvas.activeTool === "eraser" || sketchCanvas.activeTool === "stamp")
                                sketchCanvas.activeTool = "pen";
                        }
                    }
                }
            }

            MxButton { compact: true; enabled: sketchCanvas.canUndo; text: "⏪"; tooltipText: "Rückgängig"; onClicked: sketchCanvas.undo() }
            MxButton { compact: true; enabled: sketchCanvas.canRedo; text: "⏩"; tooltipText: "Wiederholen"; onClicked: sketchCanvas.redo() }
            MxButton { compact: true; text: "🗑️"; variant: "danger"; tooltipText: "Blatt leeren"; onClicked: sketchCanvas.clearCanvas() }
            MxButton {
                compact: true; text: "💾 Speichern"
                onClicked: {
                    var s = sketchCanvas.saveToHeimat(sketchCanvas.studioMode);
                    if (s.length > 0) statusLbl.text = "💾 Gespeichert in Atelier: " + s;
                }
            }
            MxButton {
                compact: true; variant: "primary"; text: "📎 In KI-Chat"
                onClicked: {
                    var s = sketchCanvas.saveToHeimat("skizze");
                    if (s.length > 0 && AiEngine.attachFileForContext(s, false)) {
                        statusLbl.text = "📎 Skizze liegt im KI-Rucksack bereit!";
                        StageCtrl.showOsToast("📎 Skizze für KI-Chat angehängt");
                    }
                }
            }
            MxButton {
                compact: true
                text: "🎨 Ans Atelier"
                tooltipText: "Skizze speichern und direkt in die rechte Zwei-Teile-Atelier-Seitenleiste übergeben"
                onClicked: {
                    var s = sketchCanvas.saveToHeimat("skizze");
                    if (s.length > 0) studioRoot.transferToAtelierRequested(s);
                }
            }
        }
    }

    // 3) HAUPTFLÄCHE: STUDIO-GESCHÜTZTES ZEICHENBLATT ODER GEDANKEN-BUCH (BLATT-RÜCKSEITE)
    StackLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        currentIndex: studioRoot.showThoughtBook ? 1 : 0

        // SEITE 0: STUDIO-INSEL-GESCHÜTZTES BLATT (immer #fbfdff!)
        MxCard {
            tintRole: "studio"
            padding: 2

            MxSketchCanvas {
                id: sketchCanvas
                anchors.fill: parent
                Component.onCompleted: sketchCanvas.paperColor = Design.studioIslandBg

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.CrossCursor
                    onPressed: function(mouse) { sketchCanvas.beginStroke(mouse.x, mouse.y); }
                    onPositionChanged: function(mouse) { if (pressed) sketchCanvas.moveStroke(mouse.x, mouse.y); }
                    onReleased: sketchCanvas.endStroke()
                }

                // Live-Maßband im Technik-/Formen-Modus
                Rectangle {
                    visible: sketchCanvas.liveMeasureText.length > 0
                    anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 10
                    height: 26; width: measTxt.implicitWidth + 18; radius: 13
                    color: Design.surfaceElevated; border.width: 1; border.color: Design.accent
                    Text {
                        id: measTxt
                        anchors.centerIn: parent
                        text: sketchCanvas.liveMeasureText
                        color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 11; font.bold: true
                    }
                }
            }
        }

        // SEITE 1: ROMANAS GEDANKEN-BUCH (BLATT-RÜCKSEITE MIT MIKROFON & KI-SPIEGELUNG)
        MxCard {
            surfaceRole: true
            padding: 12

            ColumnLayout {
                anchors.fill: parent
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        Layout.fillWidth: true
                        text: "📖 Blatt-Rückseite: Meine Gedanken & philosophische Spiegelung"
                        color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.bold: true
                    }
                    SprachEingabeKnopf {
                        onTranscribed: function(txt) {
                            thoughtArea.text = (thoughtArea.text.length > 0 ? thoughtArea.text + " " : "") + txt;
                        }
                    }
                    MxButton {
                        compact: true; variant: "primary"
                        text: "🔮 KI-Spiegelung & Geistesverwandte"
                        onClicked: {
                            var img = sketchCanvas.saveToHeimat("philosophie-blatt");
                            if (img.length > 0) AiEngine.attachFileForContext(img, false);
                            AiEngine.sendPrompt("🌿 Philosophische Blatt-Spiegelung:\nMeine Gedanken zur Skizze:\n\"" + thoughtArea.text + "\"\n\nBitte spiegle meine Skizze und Gedanken klar und tiefgründig und zeige verständlich passende Geistesverwandte aus Philosophie, Kunst oder Naturwissenschaft!");
                            StageCtrl.showOsToast("🔮 Skizze + Gedanken an KI zur Spiegelung übergeben!");
                        }
                    }
                }

                ScrollView {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    TextArea {
                        id: thoughtArea
                        placeholderText: "Schreibe oder sprich hier deine Gedanken, Fragen oder Beobachtungen zur Skizze auf…"
                        wrapMode: TextEdit.Wrap
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 13
                        background: Rectangle {
                            radius: Design.radiusInput
                            color: Design.inputBg
                            border.width: 1
                            border.color: Design.inputBorder
                        }
                    }
                }
            }
        }
    }

    Text {
        id: statusLbl
        Layout.fillWidth: true
        elide: Text.ElideMiddle
        text: "🌸 Studio-Insel-Schutz aktiv · Welt: " + sketchCanvas.studioMode + " (" + sketchCanvas.strokeCount + " Elemente) · ~/Matrixel-Heimat/Atelier"
        color: Design.textMuted
        font.family: Design.fontSans
        font.pixelSize: 10
    }
}
