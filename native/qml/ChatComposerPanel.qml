import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "chat"

MxCard {
    id: composerRoot
    property bool compactDock: false
    signal openModelSelectorRequested()
    signal openFilePickerRequested()
    signal openSketchRequested()
    signal openMemoryRequested()
    signal openArchiveRequested()

    property bool showSlashMenu: false
    property bool imageLightboxOpen: false
    property var spellIssues: []
    property string undoAutoFixFullText: ""
    property string undoAutoFixLabel: ""
    property bool internalSpellGuard: false

    Timer {
        id: spellDebounce
        interval: 180
        repeat: false
        onTriggered: {
            void(SpellChecker.mode);
            void(SpellChecker.language);
            composerRoot.spellIssues = SpellChecker.inspectDraft(promptInput.text, 5);
        }
    }
    readonly property string secretWarning: AiEngine.detectSecretInDraft(promptInput.text)
    readonly property bool isFocusMode: AiEngine.composerMode === "focus"

    function appendToPrompt(txt) {
        if (!txt) return;
        promptInput.text = promptInput.text.length > 0 ? (promptInput.text + " " + txt) : txt;
    }

    function triggerSend() {
        var trimmed = promptInput.text.trim();
        if (trimmed.length === 0 && !AiEngine.hasAttachment) return;
        AiEngine.sendPrompt(trimmed);
        promptInput.text = "";
        composerRoot.showSlashMenu = false;
    }

    DropArea {
        anchors.fill: parent
        onDropped: function(drop) {
            if (drop.hasUrls && drop.urls.length > 0) {
                var p = drop.urls[0].toString().replace(/^file:\/\//, "");
                AiEngine.attachFileForContext(decodeURIComponent(p), false);
            }
        }
    }

    padding: composerRoot.compactDock ? 8 : 10

    ColumnLayout {
        width: parent.width
        spacing: 6

        ChatComposerGuardBanners {
            id: guardBanners
            Layout.fillWidth: true
            draftText: promptInput.text
            onScrubbedTextReady: function(cleaned) { promptInput.text = cleaned; }
        }

        // 3) Obere Schaltzentralen-Leiste: [🌿 Fokus | 🎛️ Zentrale] + Web-Popover + GRELLE GLAS-TERMINAL-WARNUNG
        Flow {
            Layout.fillWidth: true
            spacing: 6

            Rectangle {
                width: modeRow.implicitWidth + 6
                height: 26
                radius: 13
                color: Design.surfaceAlt
                border.width: 1
                border.color: Design.borderSubtle

                Row {
                    id: modeRow
                    anchors.centerIn: parent
                    spacing: 2
                    Repeater {
                        model: [
                            { id: "focus", lbl: "🌿 Fokus", tip: "Schlanke Eingabe-Ansicht für ruhiges Schreiben" },
                            { id: "cockpit", lbl: "🎛️ Zentrale", tip: "Volles Kommando-Deck mit Web-Tiefe, Terminal & Ankern" }
                        ]
                        delegate: Rectangle {
                            readonly property bool active: AiEngine.composerMode === modelData.id
                            width: mTxt.implicitWidth + 12
                            height: 22
                            radius: 11
                            color: active ? Design.accent : "transparent"
                            Text {
                                id: mTxt
                                anchors.centerIn: parent
                                text: modelData.lbl
                                color: parent.active ? Design.textOnAccent : Design.textSecondary
                                font.family: Design.fontSans
                                font.pixelSize: 11
                                font.weight: parent.active ? Font.Bold : Font.Medium
                            }
                            MouseArea {
                                id: modeMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onEntered: Design.showGlobalTooltip(parent, modelData.tip)
                                onExited: Design.hideGlobalTooltip(parent)
                                onClicked: AiEngine.composerMode = modelData.id
                            }
                        }
                    }
                }
            }

            // 🌐 Web-Suche mit 4-Stufen-Popover (AUS | Schnell | Gründlich | Tief)
            MxButton {
                id: webBtn
                visible: !composerRoot.isFocusMode || AiEngine.webSearchMode !== "off"
                compact: true
                variant: AiEngine.webSearchMode === "off" ? "ghost" : "primary"
                label: AiEngine.webSearchMode === "off" ? "🌐 Web: Aus"
                     : (AiEngine.webSearchMode === "fast" ? "🌐 Web: Schnell"
                     : (AiEngine.webSearchMode === "thorough" ? "🌐 Web: Gründlich" : "🌐 Web: Tief"))
                tooltip: "Tiefe der Live-Internet-Suche wählen (versorgt auch lokale 0-€-Modelle mit Web-Treffern!)"
                onClicked: guardBanners.openWebSearchPopover(webBtn)
            }

            // ⚡ GLASARTIG STARK LEUCHTENDE TERMINAL-WARNPILLE (kein Hintergrund, greller Warnrahmen & Leuchtschrift!)
            Rectangle {
                visible: !composerRoot.isFocusMode || StageCtrl.terminalUnlocked
                width: termWarnRow.implicitWidth + 16
                height: 26
                radius: 13
                color: StageCtrl.terminalUnlocked ? Qt.rgba(1.0, 0.33, 0.0, 0.04) : "transparent"
                border.width: StageCtrl.terminalUnlocked ? 2 : 1
                border.color: StageCtrl.terminalUnlocked ? "#FF4D00" : Design.borderSubtle

                // Äußerer pulsierender Leuchtring ohne Hintergrund, damit Walter es NIE übersieht!
                Rectangle {
                    visible: StageCtrl.terminalUnlocked
                    anchors.fill: parent
                    anchors.margins: -3
                    radius: 16
                    color: "transparent"
                    border.width: 2
                    border.color: "#FF6D00"
                    SequentialAnimation on opacity {
                        running: StageCtrl.terminalUnlocked
                        loops: Animation.Infinite
                        NumberAnimation { from: 0.85; to: 0.22; duration: 850 }
                        NumberAnimation { from: 0.22; to: 0.85; duration: 850 }
                    }
                }

                Row {
                    id: termWarnRow
                    anchors.centerIn: parent
                    spacing: 5
                    Text {
                        text: StageCtrl.terminalUnlocked ? "💻🔓 Terminal aktiv ×" : "💻🔒 Terminal"
                        color: StageCtrl.terminalUnlocked ? (Design.isLightMode ? "#E63900" : "#FF7A00") : Design.textSecondary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.weight: StageCtrl.terminalUnlocked ? Font.Black : Font.Medium
                    }
                }

                MouseArea {
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onEntered: Design.showGlobalTooltip(parent, StageCtrl.terminalUnlocked
                        ? "ACHTUNG: KI-Systemzugriff auf das Terminal ist aktiv! Klicken zum sofortigen Verriegeln."
                        : "Terminal-Autopilot ist sicher verriegelt (Klicken zum Freigeben)")
                    onExited: Design.hideGlobalTooltip(parent)
                    onClicked: StageCtrl.terminalUnlocked = !StageCtrl.terminalUnlocked
                }
            }

            MxButton {
                visible: !composerRoot.isFocusMode
                compact: true
                variant: composerRoot.showSlashMenu ? "secondary" : "ghost"
                label: "⚡ Befehle"
                tooltip: "Schnellbefehle (/komprimieren, /abspalten, /prüfe, /übersetze)"
                onClicked: composerRoot.showSlashMenu = !composerRoot.showSlashMenu
            }

            MxButton {
                visible: !composerRoot.isFocusMode && AiEngine.hasAttachment && !AiEngine.attachedIsImage
                compact: true
                variant: "ghost"
                label: "📌 Als Anker"
                tooltip: "Aktuelle Datei dauerhaft an dieses Gespräch heften (immer frisch von SSD gelesen)"
                onClicked: {
                    AiEngine.pinContextFile(AiEngine.attachedFilePath);
                    AiEngine.clearAttachment();
                }
            }
        }

        // 5) Angepinnte Kontext-Anker-Dateien
        Flow {
            visible: AiEngine.pinnedFiles.length > 0
            Layout.fillWidth: true
            spacing: 6
            Repeater {
                model: AiEngine.pinnedFiles
                delegate: Rectangle {
                    width: pinRow.implicitWidth + 14
                    height: 22
                    radius: 11
                    color: Design.accentSoft
                    border.width: 1
                    border.color: Design.accent
                    Row {
                        id: pinRow
                        anchors.centerIn: parent
                        spacing: 4
                        Text {
                            text: "📌 " + String(modelData).split("/").pop()
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 11
                        }
                        Text {
                            text: "✕"
                            color: Design.textMuted
                            font.pixelSize: 11
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: AiEngine.unpinContextFile(modelData)
                            }
                        }
                    }
                }
            }
        }

        // 6) Slash-Schnellbefehle
        Flow {
            visible: composerRoot.showSlashMenu
            Layout.fillWidth: true
            spacing: 6
            Repeater {
                model: [
                    { lbl: "🗜️ Verlauf verdichten", act: "compress" },
                    { lbl: "✂️ Frischer Zweig-Chat", act: "split" },
                    { lbl: "🔍 Code & Architektur prüfen", txt: "Prüfe den aktuellen Stand kritisch auf Bugs, Zeilenlimits (<600Z) und OOP-Sauberkeit: " },
                    { lbl: "🌍 Auf Deutsch zusammenfassen", txt: "Fasse die wichtigsten Punkte klar strukturiert auf Deutsch zusammen: " }
                ]
                delegate: MxButton {
                    compact: true
                    variant: "secondary"
                    label: modelData.lbl
                    onClicked: {
                        composerRoot.showSlashMenu = false;
                        if (modelData.act === "compress") {
                            composerRoot.openMemoryRequested();
                        } else if (modelData.act === "split") {
                            AiEngine.createNewConversation();
                        } else {
                            promptInput.text = modelData.txt;
                        }
                    }
                }
            }
        }

        // 7) Bild-Vorschaukarte mit Sperr-Pille & Originalgrößen-Pille
        Rectangle {
            visible: AiEngine.hasAttachment
            Layout.fillWidth: true
            implicitHeight: AiEngine.attachedIsImage ? 92 : 34
            radius: Math.min(Design.radiusSm, 12)
            color: Design.surfaceAlt
            border.width: 1
            border.color: AiEngine.attachedKiLocked ? "#FF5252" : Design.accent

            RowLayout {
                anchors.fill: parent
                anchors.margins: 6
                spacing: 10

                Rectangle {
                    visible: AiEngine.attachedIsImage
                    Layout.preferredWidth: 80
                    Layout.preferredHeight: 78
                    radius: 8
                    color: Design.surface
                    border.width: 1
                    border.color: Design.borderSubtle
                    clip: true

                    Image {
                        anchors.fill: parent
                        anchors.margins: 2
                        fillMode: Image.PreserveAspectCrop
                        source: AiEngine.attachedIsImage && AiEngine.attachedFilePath.length > 0 ? ("file://" + AiEngine.attachedFilePath) : ""
                        asynchronous: true
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: composerRoot.imageLightboxOpen = !composerRoot.imageLightboxOpen
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 4
                    Text {
                        Layout.fillWidth: true
                        text: AiEngine.attachedFileLabel
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                        elide: Text.ElideMiddle
                    }
                    RowLayout {
                        visible: AiEngine.attachedIsImage
                        spacing: 6
                        MxButton {
                            compact: true
                            variant: AiEngine.attachedKiLocked ? "danger" : "primary"
                            label: AiEngine.attachedKiLocked ? "🔒 Gesperrt (nicht an KI)" : "🔓 Freigegeben"
                            tooltip: "Schaltet um, ob dieses Bild an das KI-Modell übertragen werden darf"
                            onClicked: AiEngine.toggleAttachedKiLock()
                        }
                        MxButton {
                            compact: true
                            variant: AiEngine.attachedOriginalSize ? "secondary" : "ghost"
                            label: AiEngine.attachedOriginalSize ? "💎 Originalgröße" : "⚡ KI-komprimiert"
                            tooltip: "Zwischen schneller 1600px-WebP-Kompression und 1:1-Originalauflösung wechseln"
                            onClicked: AiEngine.toggleAttachedOriginalSize()
                        }
                    }
                }

                MxButton {
                    compact: true
                    variant: "ghost"
                    iconText: "✕"
                    tooltip: "Anhang entfernen"
                    onClicked: AiEngine.clearAttachment()
                }
            }
        }

        // 8) Mehrzeiliges Eingabefeld (Strg+V Bild, Alt+↑/↓ Prompt-Historie, `/` öffnet Befehle)
        MxTextArea {
            id: promptInput
            onTextChanged: {
                if (composerRoot.internalSpellGuard) return;
                if (SpellChecker.mode === "auto" && text.length >= 4) {
                    var res = SpellChecker.applySpaceAutoFix(text, cursorPosition);
                    if (res && res.changed) {
                        composerRoot.internalSpellGuard = true;
                        composerRoot.undoAutoFixFullText = text;
                        composerRoot.undoAutoFixLabel = res.originalWord + " → " + res.replacedWord;
                        text = res.text;
                        cursorPosition = res.cursor;
                        composerRoot.internalSpellGuard = false;
                    }
                }
                if (text === "/") composerRoot.showSlashMenu = true;
                spellDebounce.restart();
            }
            Layout.fillWidth: true
            Layout.preferredHeight: composerRoot.compactDock ? 66 : 80
            placeholderText: "Nachricht eingeben … (/ für Befehle · :smile: Shortcodes · Alt+↑ letzte Eingabe · Strg+V Bild)"
            onSubmitPressed: composerRoot.triggerSend()
            onPasteImageIntercepted: function() { return AiEngine.pasteClipboardImage(); }
            Keys.onPressed: function(ev) {
                if ((ev.modifiers & Qt.AltModifier) && ev.key === Qt.Key_Up) {
                    promptInput.text = AiEngine.stepPromptHistory(-1, promptInput.text);
                    ev.accepted = true;
                } else if ((ev.modifiers & Qt.AltModifier) && ev.key === Qt.Key_Down) {
                    promptInput.text = AiEngine.stepPromptHistory(1, promptInput.text);
                    ev.accepted = true;
                }
            }
        }

        // 9) Untere Aktions- & Komfortleiste (Bild 4 komplett: 📎 🎨 😊 🎤 🔊 📖 🗄️ + Denktiefe + Modell + Senden!)
        RowLayout {
            Layout.fillWidth: true
            spacing: 4

            MxButton {
                compact: true
                variant: "ghost"
                iconText: "📎"
                tooltip: "Datei oder Bild anhängen"
                onClicked: composerRoot.openFilePickerRequested()
            }

            MxButton {
                compact: true
                variant: "ghost"
                iconText: "🎨"
                tooltip: "Skizzenbrett & Sammelmappe öffnen"
                onClicked: composerRoot.openSketchRequested()
            }

            MxButton {
                id: emojiBtn
                compact: true
                variant: "ghost"
                iconText: "😊"
                tooltip: "Emoji einfügen"
                onClicked: emojiPop.toggleAbove(emojiBtn)
            }

            // 🎤 Schnelles natives Mikrofon (Stimme -> Text ohne Browser-Trägheit!)
            MxButton {
                compact: true
                variant: VoiceTig.recording ? "danger" : "ghost"
                iconText: VoiceTig.recording ? "⏹" : "🎤"
                label: VoiceTig.recording ? "Hört zu…" : ""
                tooltip: VoiceTig.recording ? "Aufnahme beenden & Text einfügen" : "Spracheingabe starten (Stimme in Text umwandeln)"
                onClicked: VoiceTig.toggleRecording()
            }

            // 🔊 / 🔇 Auto-Vorlesen neuer KI-Antworten
            MxButton {
                compact: true
                variant: AiEngine.autoReadAloud || VoiceTig.speaking ? "secondary" : "ghost"
                iconText: VoiceTig.speaking ? "🔊" : (AiEngine.autoReadAloud ? "🔊" : "🔇")
                tooltip: VoiceTig.speaking
                    ? "Vorlesen läuft – Klicken zum Stoppen"
                    : (AiEngine.autoReadAloud ? "Automatisches Vorlesen ist EIN (Klicken zum Ausschalten)" : "Automatisches Vorlesen ist AUS (Klicken zum Einschalten)")
                onClicked: {
                    if (VoiceTig.speaking) VoiceTig.stopSpeaking();
                    else AiEngine.autoReadAloud = !AiEngine.autoReadAloud;
                }
            }

            // 📖 Buch = KI-Gedächtnis & Logbuch-Blöcke (mit Direkt-Sprung in den echten Chat!)
            MxButton {
                compact: true
                variant: "ghost"
                iconText: "📖"
                tooltip: "KI-Gedächtnis, Gesprächs-Blöcke (mit Sprung in den echten Chat) & Handbuch-Wissens-DB öffnen"
                onClicked: composerRoot.openMemoryRequested()
            }

            // 🗄️ Archiv direkt öffnen
            MxButton {
                visible: !composerRoot.isFocusMode
                compact: true
                variant: "ghost"
                iconText: "🗄️"
                tooltip: "Chat-Archiv direkt öffnen"
                onClicked: composerRoot.openArchiveRequested()
            }

            // Denktiefen-Wähler inkl. "Auto (KI)"
            MxButton {
                compact: true
                variant: AiEngine.thinkingDepth === "auto" ? "secondary" : "ghost"
                label: {
                    var d = AiEngine.thinkingDepth;
                    if (d === "auto") return "🧠 Auto (" + AiEngine.resolvedAutoDepth + ")";
                    if (d === "minimal") return "⚡ Niedrig";
                    if (d === "medium") return "🧠 Mittel";
                    if (d === "high") return "🔬 Hoch";
                    return "🚀 Maximal";
                }
                tooltip: "Denktiefe umschalten: Auto (KI entscheidet selbst!) → Niedrig → Mittel → Hoch → Maximal"
                onClicked: {
                    var order = ["auto", "minimal", "medium", "high", "max"];
                    var idx = order.indexOf(AiEngine.thinkingDepth);
                    AiEngine.thinkingDepth = order[(idx + 1) % order.length];
                }
            }

            Item { Layout.fillWidth: true }

            MxModelSelector {
                slotId: "chat.fenster"
                selectorPreset: "chatComposer"
                compact: true
            }

            MxButton {
                compact: true
                variant: "ghost"
                label: SpellChecker.mode === "auto" ? "✍️ Auto" : "✍️"
                tooltip: "Rechtschreibkorrektur (" + (SpellChecker.mode === "off" ? "Aus" : (SpellChecker.mode === "auto" ? "Auto-Korrektur" : "Vorschläge")) + ") – Klick öffnet Einstellungen"
                onClicked: DesktopGrid.spawnCapsule("settings", "System-Einstellungen", "⚙️", "spelling", false)
            }

            MxButton {
                compact: true
                variant: "ghost"
                label: "❓"
                tooltip: "Starthilfe & ausgeliefertes Matrixel-Handbuch öffnen"
                onClicked: DesktopGrid.spawnCapsule("manual", "Starthilfe & Handbuch", "📘", "", false)
            }

            MxButton {
                visible: AiEngine.generating
                compact: true
                variant: "danger"
                label: "⏹ Stopp"
                tooltip: "Laufende KI-Antwort sofort abbrechen"
                onClicked: AiEngine.abortGeneration()
            }

            MxButton {
                visible: !AiEngine.generating
                compact: true
                variant: "primary"
                label: "Senden ↵"
                tooltip: "Nachricht absenden (Eingabetaste)"
                onClicked: composerRoot.triggerSend()
            }
        }

        ChatSpellStrip {
            Layout.fillWidth: true
            spellIssues: composerRoot.spellIssues
            undoLabel: composerRoot.undoAutoFixLabel
            onUndoRequested: {
                composerRoot.internalSpellGuard = true;
                promptInput.text = composerRoot.undoAutoFixFullText;
                composerRoot.undoAutoFixLabel = "";
                composerRoot.undoAutoFixFullText = "";
                composerRoot.internalSpellGuard = false;
            }
            onApplyReplacement: function(sPos, len, repl) {
                composerRoot.internalSpellGuard = true;
                promptInput.text = SpellChecker.replaceWordAt(promptInput.text, sPos, len, repl);
                composerRoot.internalSpellGuard = false;
                spellDebounce.restart();
            }
            onWordLearned: spellDebounce.restart()
        }

        // 😊 Schnelles Emoji-Popover
        MxPopover {
            id: emojiPop
            preferredWidth: 250
            desiredContentHeight: 112

            GridLayout {
                width: parent.width
                columns: 7
                rowSpacing: 4; columnSpacing: 4
                Repeater {
                    model: ["😊", "👍", "🎯", "🚀", "💡", "🦊", "🌸", "❤️", "😂", "🙃", "🤔", "✅", "⚠️", "🛠️"]
                    delegate: MxButton {
                        compact: true
                        variant: "ghost"
                        label: modelData
                        onClicked: {
                            promptInput.text += modelData;
                            emojiPop.close();
                        }
                    }
                }
            }
        }
    }
}
