import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0
import "components"
import "sketch"

Rectangle {
    id: studioRoot
    property string externalImagePath: ""
    property string queuedExternalImage: ""
    property string lastImportedImage: ""
    property double lastImportMs: 0
    signal openBgImagePickerRequested()
    signal transferToAtelierRequested(string imgPath)
    onExternalImagePathChanged: if (externalImagePath.length > 0) studioRoot.importExternalImage(externalImagePath)

    // STUDIO-INSEL-SCHUTZ: 100 % unabhängig vom OS-Design! Randloses Papier bis zum letzten Pixel!
    color: sketchArea.paperColor
    clip: true
    focus: true

    property bool toolbarCollapsed: false
    property bool settingsRowOpen: false
    property bool sammelmappeOpen: false
    property bool gedankenOpen: false
    property bool layersOpen: false
    property string gedankenText: ""

    property real editTxtX: 80
    property real editTxtY: 80
    property int editTxtSize: 22
    property bool editTxtCard: false
    property string editTxtId: ""

    // Sauber in 3 Malgruppen geordnet: 1) Malen & Farbe · 2) Formen & Text · 3) Greifen & Zuschnitt
    readonly property var studioTools: [
        { id: "pen",     grp: 1, label: "Stift",      tip: "Freihand zeichnen · 0,4 Sek. halten glättet Linie, Rechteck & Kreis" },
        { id: "marker",  grp: 1, label: "Marker",     tip: "Weicher halbtransparenter Textmarker / Aquarell-Lasur" },
        { id: "brush",   grp: 1, label: "Pinsel",     tip: "Weicher Malpinsel mit sanfter Kante" },
        { id: "eraser",  grp: 1, label: "Radierer",   tip: "Radiert sauber nur auf der aktiven Ebene (schont Fotos darunter)" },
        { id: "pipette", grp: 1, label: "Pipette",    tip: "Farbe direkt vom Blatt oder aus einem Foto aufnehmen" },
        { id: "line",    grp: 2, label: "Linie",      tip: "Gerade Linie ziehen (mit Shift exakt 0° / 45° / 90°)", sepBefore: true },
        { id: "arrow",   grp: 2, label: "Pfeil",      tip: "Pfeil ziehen (mit Shift winkelgerastet)" },
        { id: "rect",    grp: 2, label: "Rechteck",   tip: "Rechteck zeichnen (Shift = Quadrat)" },
        { id: "circle",  grp: 2, label: "Kreis",      tip: "Kreis oder Ellipse zeichnen" },
        { id: "text",    grp: 2, label: "Text",       tip: "Freien Text aufs Blatt setzen oder anklicken zum Ändern" },
        { id: "card",    grp: 2, label: "Kärtchen",   tip: "Umrahmtes Gedanken-Kärtchen aufs Blatt setzen" },
        { id: "select",  grp: 3, label: "Auswahl",    tip: "Bilder, Formen & Striche greifen, verschieben & an 8 Griffen skalieren", sepBefore: true },
        { id: "crop",    grp: 3, label: "Ausschnitt", tip: "Bereich aufziehen zum Kopieren (Strg+C) oder Ausschneiden (Strg+X)" }
    ]

    Keys.onPressed: function(ev) {
        if (actionOverlays.textEditorVisible) return;
        if (ev.key === Qt.Key_Tab) {
            studioRoot.toolbarCollapsed = !studioRoot.toolbarCollapsed;
            ev.accepted = true;
        } else if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_Z) {
            sketchArea.undo(); ev.accepted = true;
        } else if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_Y) {
            sketchArea.redo(); ev.accepted = true;
        } else if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_V) {
            sketchArea.pasteImageFromClipboard(); ev.accepted = true;
        } else if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_C && sketchArea.hasCropRect) {
            sketchArea.copyCropSelection(); ev.accepted = true;
        } else if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_X && sketchArea.hasCropRect) {
            sketchArea.cutCropSelection(); ev.accepted = true;
        } else if ((ev.modifiers & Qt.ControlModifier) && ev.key === Qt.Key_D && sketchArea.hasSelection) {
            sketchArea.duplicateSelected(); ev.accepted = true;
        } else if ((ev.key === Qt.Key_Delete || ev.key === Qt.Key_Backspace) && sketchArea.hasSelection) {
            sketchArea.deleteSelected(); ev.accepted = true;
        } else if (ev.key === Qt.Key_Escape) {
            sketchArea.clearSelection(); colorWheel.visible = false; ev.accepted = true;
        }
    }

    // RANDLOSE HAUPTLEINWAND (100 % Fläche!)
    MxSketchCanvas {
        id: sketchArea
        anchors.fill: parent

        onTextEditRequested: function(tx, ty, existing, fsize, isCard, elId) {
            actionOverlays.openTextEditor(tx, ty, existing, fsize, isCard, elId);
        }
    }

    // Drag & Drop von Bildern direkt aufs Blatt
    DropArea {
        anchors.fill: parent
        onDropped: function(drop) {
            if (drop.hasUrls) {
                for (var i = 0; i < drop.urls.length; ++i) {
                    sketchArea.insertImageFile(drop.urls[i].toString());
                }
            }
        }
    }

    // Zeichen- & Rechtsklick-Farbrad-Fläche
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        hoverEnabled: true
        cursorShape: sketchArea.activeTool === "select" ? Qt.OpenHandCursor
                   : (sketchArea.activeTool === "crop" || sketchArea.activeTool === "pipette" ? Qt.CrossCursor : Qt.ArrowCursor)
        onPressed: function(m) {
            studioRoot.forceActiveFocus();
            if (colorWheel.visible) { colorWheel.visible = false; return; }
            if (m.button === Qt.RightButton) {
                colorWheel.openAt(m.x, m.y, studioRoot.width, studioRoot.height, sketchArea.strokeColor);
                return;
            }
            sketchArea.beginPointer(m.x, m.y, (m.modifiers & Qt.ShiftModifier) !== 0);
        }
        onPositionChanged: function(m) {
            if (pressed && (m.buttons & Qt.LeftButton)) {
                sketchArea.movePointer(m.x, m.y, (m.modifiers & Qt.ShiftModifier) !== 0);
            }
        }
        onReleased: function(m) {
            if (m.button === Qt.LeftButton) sketchArea.endPointer();
        }
    }

    // Live-Maßband-Pille (beim Ziehen von Linie, Pfeil, Rechteck, Kreis & Ausschnitt)
    Rectangle {
        visible: sketchArea.liveMeasureText.length > 0
        anchors.top: studioToolbar.visible ? studioToolbar.bottom : parent.top
        anchors.topMargin: 10
        anchors.horizontalCenter: parent.horizontalCenter
        height: 26; width: measTxt.implicitWidth + 20; radius: Math.min(13, Design.radiusChip)
        color: "#E6111827"; border.color: "#38BDF8"; border.width: 1
        z: 40
        Text { id: measTxt; anchors.centerIn: parent; text: "📐 " + sketchArea.liveMeasureText; color: "#E0F2FE"; font.pixelSize: 11; font.weight: Font.Medium }
    }

    // EDLES MILCHGLAS-SCHWEBEDOCK (durchscheinend über der Zeichnung + sanft vom Untergrund abgehoben!)
    Rectangle {
        visible: studioToolbar.visible
        x: studioToolbar.x + 1; y: studioToolbar.y + 4
        width: studioToolbar.width - 2; height: studioToolbar.height
        radius: Design.radiusPanel + 1; color: "#220F172A"; z: 34
    }
    Rectangle {
        visible: studioToolbar.visible
        x: studioToolbar.x - 2; y: studioToolbar.y + 7
        width: studioToolbar.width + 4; height: studioToolbar.height + 2
        radius: Design.radiusPanel + 2; color: "#120F172A"; z: 33
    }

    Rectangle {
        id: studioToolbar
        visible: !studioRoot.toolbarCollapsed && !studioRoot.sammelmappeOpen
        anchors.top: parent.top; anchors.topMargin: 10
        anchors.left: parent.left; anchors.leftMargin: 12
        anchors.right: parent.right; anchors.rightMargin: 12
        height: barCol.implicitHeight + 16
        radius: Design.radiusPanel
        color: "#DCF8FAFC"          // Milchig-warmes Frosted-Studio-Glas (lässt die Zeichnung sanft durchschimmern!)
        border.color: "#F8FFFFFF"   // Feine Lichtkante
        border.width: 1
        z: 35

        // Äußere haarfeine Konturkante für klaren Halt auch auf reinweißem Papier
        Rectangle {
            anchors.fill: parent; radius: parent.radius // Abgeleitet von parent (Design.radiusControl)
            color: "transparent"; border.color: "#2E0F172A"; border.width: 1
        }

        ColumnLayout {
            id: barCol
            anchors.fill: parent
            anchors.margins: 8
            spacing: 6

            // OBEN (ausklappbar): Alle Blatt-, Welt-, Papier- & Ebenen-Einstellungen sauber getrennt!
            SketchSettingsBar {
                visible: studioRoot.settingsRowOpen
                sketchArea: sketchArea
                studioRoot: studioRoot
                mappenDrawer: mappenDrawer
            }

            Rectangle {
                visible: studioRoot.settingsRowOpen
                Layout.fillWidth: true; height: 1; color: "#260F172A"
            }

            // HAUPTZEILE: Gruppierte Malwerkzeuge · Palette (ohne Text) · +Bild · Aktionen · ⚙ Blatt · ▴ Einklappen
            Flow {
                Layout.fillWidth: true
                spacing: 5

                // Gruppe 1–3: Malwerkzeuge mit feinen vertikalen Glastrennern
                Repeater {
                    model: studioRoot.studioTools
                    delegate: Row {
                        spacing: 5
                        Rectangle {
                            visible: !!modelData.sepBefore
                            width: 1; height: 24; color: "#2E0F172A"
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Rectangle {
                            id: toolBtn
                            readonly property bool act: sketchArea.activeTool === modelData.id
                            height: 34; width: tRow.implicitWidth + 12; radius: Math.min(17, Design.radiusControl)
                            color: act ? "#FFFFFF" : (tMa.containsMouse ? "#F1F5F9" : "#88FFFFFF")
                            border.color: act ? "#D97706" : "#300F172A"
                            border.width: act ? 2 : 1
                            Row {
                                id: tRow; anchors.centerIn: parent; spacing: 5
                                MxRasterIcon { name: modelData.id; iconSize: 22; anchors.verticalCenter: parent.verticalCenter }
                                Text {
                                    text: modelData.label
                                    color: toolBtn.act ? "#0F172A" : "#334155"
                                    font.pixelSize: 11; font.weight: (toolBtn.act) ? Font.Medium : Font.Normal
                                    anchors.verticalCenter: parent.verticalCenter
                                }
                            }
                            MouseArea {
                                id: tMa
                                anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                                onEntered: { var _gp = toolBtn.mapToGlobal(toolBtn.width * 0.5, toolBtn.height); Design.showGlobalTooltip(modelData.tip, _gp.x, _gp.y); }
                                onExited: Design.hideGlobalTooltip()
                                onClicked: sketchArea.activeTool = modelData.id
                            }
                        }
                    }
                }

                // Kontur / Gefüllt bei Rechteck & Kreis
                Rectangle {
                    visible: sketchArea.activeTool === "rect" || sketchArea.activeTool === "circle"
                    height: 34; width: flTxt.implicitWidth + 14; radius: Math.min(17, Design.radiusControl)
                    color: sketchArea.shapeFilled ? "#0284C7" : "#FFFFFF"
                    border.color: sketchArea.shapeFilled ? "#0369A1" : "#CBD5E1"; border.width: 1
                    Text { id: flTxt; anchors.centerIn: parent; text: sketchArea.shapeFilled ? "■ Gefüllt" : "□ Kontur"; color: sketchArea.shapeFilled ? "#FFFFFF" : "#1E293B"; font.pixelSize: 11; font.weight: Font.Medium }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: sketchArea.shapeFilled = !sketchArea.shapeFilled }
                }

                Rectangle { width: 1; height: 24; color: "#2E0F172A" }

                // KOMPAKTE PALETTE & STÄRKE (ohne Text "Farbrad" – spart ordentlich Platz!)
                Rectangle {
                    id: wheelTrigger
                    height: 34; width: wheelRow.implicitWidth + 14; radius: Math.min(17, Design.radiusControl)
                    color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
                    Row {
                        id: wheelRow; anchors.centerIn: parent; spacing: 5
                        MxRasterIcon { name: "palette"; iconSize: 22; anchors.verticalCenter: parent.verticalCenter }
                        Rectangle { width: 15; height: 15; radius: Math.min(7.5, Design.radiusIndicator); color: sketchArea.strokeColor; border.color: "#0F172A"; border.width: 1; anchors.verticalCenter: parent.verticalCenter }
                        Text { text: Math.round(sketchArea.strokeWidth) + "px"; color: "#1E293B"; font.pixelSize: 11; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea {
                        anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onEntered: { var _gp = wheelTrigger.mapToGlobal(wheelTrigger.width * 0.5, wheelTrigger.height); Design.showGlobalTooltip("Farbe & Strichstärke wählen (Rechtsklick am Blatt öffnet das Farbrad direkt unter dem Stift)", _gp.x, _gp.y); }
                        onExited: Design.hideGlobalTooltip()
                        onClicked: {
                            var gp = wheelTrigger.mapToItem(studioRoot, wheelTrigger.width * 0.5, wheelTrigger.height + 24);
                            colorWheel.openAt(gp.x, gp.y, studioRoot.width, studioRoot.height, sketchArea.strokeColor);
                        }
                    }
                }

                // +Bild aufs Blatt legen
                Rectangle {
                    id: addImgBtn
                    height: 34; width: imgRow.implicitWidth + 12; radius: Math.min(17, Design.radiusControl)
                    color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
                    Row {
                        id: imgRow; anchors.centerIn: parent; spacing: 5
                        MxRasterIcon { name: "add-image"; iconSize: 22; anchors.verticalCenter: parent.verticalCenter }
                        Text { text: "+Bild"; color: "#1E293B"; font.pixelSize: 11; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea {
                        anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onEntered: { var _gp = addImgBtn.mapToGlobal(addImgBtn.width * 0.5, addImgBtn.height); Design.showGlobalTooltip("Bild oder Foto aufs Blatt legen", _gp.x, _gp.y); }
                        onExited: Design.hideGlobalTooltip()
                        onClicked: studioRoot.openBgImagePickerRequested()
                    }
                }

                Rectangle { width: 1; height: 24; color: "#2E0F172A" }

                // Undo / Redo / Blatt leeren
                Rectangle {
                    height: 34; width: 32; radius: Math.min(16, Design.radiusControl); color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
                    opacity: sketchArea.canUndo ? 1.0 : 0.4
                    MxVectorIcon { anchors.centerIn: parent; shape: "undo"; width: 15; height: 15; strokeColor: "#1E293B" }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: sketchArea.undo() }
                }
                Rectangle {
                    height: 34; width: 32; radius: Math.min(16, Design.radiusControl); color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
                    opacity: sketchArea.canRedo ? 1.0 : 0.4
                    MxVectorIcon { anchors.centerIn: parent; shape: "redo"; width: 15; height: 15; strokeColor: "#1E293B" }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: sketchArea.redo() }
                }
                Rectangle {
                    height: 34; width: 32; radius: Math.min(16, Design.radiusControl); color: "#FFF1F2"; border.color: "#FECDD3"; border.width: 1
                    MxVectorIcon { anchors.centerIn: parent; shape: "trash"; width: 14; height: 14; strokeColor: "#BE123C" }
                    MouseArea {
                        anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onEntered: { var _gp = parent.mapToGlobal(parent.width * 0.5, parent.height); Design.showGlobalTooltip("Blatt leeren", _gp.x, _gp.y); }
                        onExited: Design.hideGlobalTooltip()
                        onClicked: sketchArea.clearCanvas()
                    }
                }

                // Blatt- & Studio-Einstellungen auf-/zuklappen (trennt Einstellungen sauber von Malwerkzeugen!)
                Rectangle {
                    id: cfgToggleBtn
                    height: 34; width: cfgRow.implicitWidth + 14; radius: Math.min(17, Design.radiusControl)
                    color: studioRoot.settingsRowOpen ? "#1E293B" : "#FFFFFF"
                    border.color: studioRoot.settingsRowOpen ? "#0F172A" : "#CBD5E1"; border.width: 1
                    Row {
                        id: cfgRow; anchors.centerIn: parent; spacing: 5
                        MxVectorIcon { shape: "sliders"; width: 14; height: 14; strokeColor: studioRoot.settingsRowOpen ? "#FFFFFF" : "#334155"; anchors.verticalCenter: parent.verticalCenter }
                        Text { text: "Blatt & Ebenen"; color: studioRoot.settingsRowOpen ? "#FFFFFF" : "#1E293B"; font.pixelSize: 11; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea {
                        anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onEntered: { var _gp = cfgToggleBtn.mapToGlobal(cfgToggleBtn.width * 0.5, cfgToggleBtn.height); Design.showGlobalTooltip("Mappe, Atelier-Welt, Papier, Ebenen & Bild-Sichtbarkeit ein-/ausblenden", _gp.x, _gp.y); }
                        onExited: Design.hideGlobalTooltip()
                        onClicked: studioRoot.settingsRowOpen = !studioRoot.settingsRowOpen
                    }
                }

                // Direkt in KI-Chat übergeben
                Rectangle {
                    height: 34; width: chatSendTxt.implicitWidth + 16; radius: Math.min(17, Design.radiusControl); color: "#D97706"
                    Text { id: chatSendTxt; anchors.centerIn: parent; text: "In Chat"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            var p = sketchArea.saveToHeimat();
                            AiEngine.attachFileForContext(p);
                            StageCtrl.chatSheetCollapsed = false;
                            StageCtrl.showOsToast("Zeichnung an den KI-Chat angehängt");
                        }
                    }
                }

                // KOMPAKTER PFEIL NACH OBEN ("^"): Blendet die gesamte Werkzeugleiste nach oben aus!
                Rectangle {
                    id: collapseUpBtn
                    height: 34; width: 34; radius: Math.min(17, Design.radiusControl)
                    color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
                    MxVectorIcon { anchors.centerIn: parent; shape: "chevronUp"; width: 16; height: 16; strokeColor: "#0F172A" }
                    MouseArea {
                        anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onEntered: { var _gp = collapseUpBtn.mapToGlobal(collapseUpBtn.width * 0.5, collapseUpBtn.height); Design.showGlobalTooltip("Werkzeugleiste nach oben ausblenden (Tab)", _gp.x, _gp.y); }
                        onExited: Design.hideGlobalTooltip()
                        onClicked: studioRoot.toolbarCollapsed = true
                    }
                }
            }

            // Zeile 3 (optional): 3-Ebenen-Leiste ODER Kinder-Zauberstempel ODER Philosophie-Denkbühnen
            RowLayout {
                visible: studioRoot.layersOpen
                Layout.fillWidth: true; spacing: 8
                Text { text: "Ebenen (Radierer wirkt nur auf aktive Ebene):"; color: "#334155"; font.pixelSize: 11; font.weight: Font.Medium }
                Repeater {
                    model: [
                        { idx: 0, name: "1 · Hintergrund & Fotos", vis: sketchArea.layer0Visible },
                        { idx: 1, name: "2 · Skizze & Formen",     vis: sketchArea.layer1Visible },
                        { idx: 2, name: "3 · Text & Stempel",      vis: sketchArea.layer2Visible }
                    ]
                    delegate: Rectangle {
                        height: 26; width: lRow.implicitWidth + 18; radius: Math.min(13, Design.radiusChip)
                        color: sketchArea.activeLayer === modelData.idx ? "#0284C7" : "#2A3140"
                        Row {
                            id: lRow; anchors.centerIn: parent; spacing: 6
                            Text {
                                text: modelData.vis ? "👁" : "🚫"
                                font.pixelSize: 11
                                MouseArea {
                                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                    onClicked: {
                                        if (modelData.idx === 0) sketchArea.layer0Visible = !sketchArea.layer0Visible;
                                        else if (modelData.idx === 1) sketchArea.layer1Visible = !sketchArea.layer1Visible;
                                        else sketchArea.layer2Visible = !sketchArea.layer2Visible;
                                    }
                                }
                            }
                            Text { text: modelData.name; color: "#FFFFFF"; font.pixelSize: 11; font.weight: (sketchArea.activeLayer === modelData.idx) ? Font.Medium : Font.Normal}
                        }
                        MouseArea {
                            anchors.fill: parent; z: -1; cursorShape: Qt.PointingHandCursor
                            onClicked: sketchArea.activeLayer = modelData.idx
                        }
                    }
                }
            }

            Flow {
                visible: sketchArea.studioMode === "kind"
                Layout.fillWidth: true; spacing: 6
                Text { text: "Zauberstempel:"; color: "#FDE68A"; font.pixelSize: 11; font.weight: Font.Medium }
                Repeater {
                    model: ["☀️", "🦋", "🚀", "🐱", "🌈", "❤️", "👑", "🦕"]
                    delegate: Rectangle {
                        width: 30; height: 28; radius: Math.min(14, Design.radiusControl)
                        color: (sketchArea.activeTool === "stamp" && sketchArea.activeStamp === modelData) ? "#F59E0B" : "#2A3140"
                        Text { anchors.centerIn: parent; text: modelData; font.pixelSize: 16 }
                        MouseArea {
                            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                            onClicked: { sketchArea.activeStamp = modelData; sketchArea.activeTool = "stamp"; }
                        }
                    }
                }
                Rectangle {
                    height: 28; width: storyTxt.implicitWidth + 18; radius: Math.min(14, Design.radiusChip); color: "#EC4899"
                    Text { id: storyTxt; anchors.centerIn: parent; text: "🧚 Geschichte erzählen!"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            var sp = sketchArea.saveToHeimat();
                            AiEngine.attachFileForContext(sp);
                            StageCtrl.chatSheetCollapsed = false;
                            AiEngine.sendPrompt("Bestaune dieses Kinder-Bild liebevoll und erzähle eine warme Vorlese-Geschichte dazu!");
                        }
                    }
                }
            }

            Flow {
                visible: sketchArea.studioMode === "philosoph"
                Layout.fillWidth: true; spacing: 6
                Text { text: "🌿 Denkbühnen:"; color: "#FDE68A"; font.pixelSize: 11; font.weight: Font.Medium }
                Repeater {
                    model: [
                        { id: "polarity", label: "⚖️ Polarität & Mitte" },
                        { id: "triad",    label: "🔺 Dreiheit (Geist · Seele · Leib)" },
                        { id: "fruit",    label: "🌀 Ursprung → Verwandlung → Frucht" }
                    ]
                    delegate: Rectangle {
                        height: 26; width: phTxt.implicitWidth + 16; radius: Math.min(13, Design.radiusChip); color: "#2A3140"
                        Text { id: phTxt; anchors.centerIn: parent; text: modelData.label; color: "#E2E8F0"; font.pixelSize: 11 }
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: sketchArea.placePhilosophyTemplate(modelData.id) }
                    }
                }
            }
        }
    }

    // SCHLANKE MILCHGLAS-LASCHE MIT PFEIL NACH UNTEN ("▾") ZUM WIEDEREINBLENDEN (ohne Farbrad-Text!)
    Rectangle {
        id: expandDownPill
        visible: studioRoot.toolbarCollapsed && !studioRoot.sammelmappeOpen
        anchors.top: parent.top; anchors.topMargin: 10
        anchors.right: parent.right; anchors.rightMargin: 12
        height: 32; width: 38; radius: Math.min(16, Design.radiusControl)
        color: "#DCF8FAFC"; border.color: "#380F172A"; border.width: 1
        z: 45
        MxVectorIcon { anchors.centerIn: parent; shape: "chevronDown"; width: 16; height: 16; strokeColor: "#0F172A" }
        MouseArea {
            anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
            onEntered: { var _gp = expandDownPill.mapToGlobal(expandDownPill.width * 0.5, expandDownPill.height); Design.showGlobalTooltip("Werkzeuge wieder einblenden (Tab)", _gp.x, _gp.y); }
            onExited: Design.hideGlobalTooltip()
            onClicked: studioRoot.toolbarCollapsed = false
        }
    }

    SketchActionOverlays {
        id: actionOverlays
        sketchItem: sketchArea
        gedankenOpen: studioRoot.gedankenOpen
        sammelmappeOpen: studioRoot.sammelmappeOpen
        topAnchorY: studioToolbar.visible ? (studioToolbar.y + studioToolbar.height + 8) : 48
        onCloseGedankenRequested: studioRoot.gedankenOpen = false
    }

    // RUNDES 360° FARBENRAD (Rechtsklick oder Farbrad-Knopf)
    SketchColorWheelPopup {
        id: colorWheel
        currentColor: sketchArea.strokeColor
        currentWidth: sketchArea.strokeWidth
        currentOpacity: sketchArea.strokeOpacity
        onColorSelected: function(col) {
            sketchArea.strokeColor = col;
            if (sketchArea.activeTool === "eraser" || sketchArea.activeTool === "select" || sketchArea.activeTool === "crop") {
                sketchArea.activeTool = "pen";
            }
        }
        onWidthSelected: function(w) { sketchArea.strokeWidth = w }
        onOpacitySelected: function(op) { sketchArea.strokeOpacity = op }
        onPipetteRequested: sketchArea.activeTool = "pipette"
    }

    // SAMMELMAPPEN-SCHUBLADE
    SketchMappenDrawer {
        id: mappenDrawer
        visible: studioRoot.sammelmappeOpen
        anchors.fill: parent
        sketchItem: sketchArea
        onPageChosen: function(fp) {
            sketchArea.loadSketchPage(fp);
            studioRoot.sammelmappeOpen = false;
        }
        onSendPageToChat: function(fp) {
            AiEngine.attachFileForContext(fp);
            StageCtrl.chatSheetCollapsed = false;
            studioRoot.sammelmappeOpen = false;
        }
        onCloseRequested: studioRoot.sammelmappeOpen = false
    }

    Timer {
        id: deferredImportTimer
        interval: 35; repeat: true
        running: studioRoot.queuedExternalImage.length > 0
        onTriggered: {
            if (sketchArea.width >= 80 && sketchArea.height >= 80) {
                var fp = studioRoot.queuedExternalImage;
                studioRoot.queuedExternalImage = "";
                sketchArea.insertImageFile(fp);
            }
        }
    }

    function importExternalImage(fp) {
        if (!fp || fp.length === 0) return;
        var now = Date.now();
        if (fp === studioRoot.lastImportedImage && (now - studioRoot.lastImportMs) < 450) return;
        studioRoot.lastImportedImage = fp;
        studioRoot.lastImportMs = now;
        if (sketchArea.width >= 80 && sketchArea.height >= 80) sketchArea.insertImageFile(fp);
        else studioRoot.queuedExternalImage = fp;
    }

    Connections {
        target: AiEngine
        enabled: studioRoot.visible
        function onSketchExternalImageRequested(localFilePath) {
            var p = AiEngine.takePendingSketchImagePath();
            var usePath = (p && p.length > 0) ? p : localFilePath;
            if (usePath && usePath.length > 0) studioRoot.importExternalImage(usePath);
        }
    }

    Component.onCompleted: {
        var pending = AiEngine.takePendingSketchImagePath();
        var startImg = (pending && pending.length > 0) ? pending : studioRoot.externalImagePath;
        if (startImg && startImg.length > 0) studioRoot.importExternalImage(startImg);
    }
}
