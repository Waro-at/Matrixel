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
    signal promptSubmitted()

    property bool showSlashMenu: false
    signal openStaffeleiRequested(string imagePath)
    property var spellIssues: []
    property string undoAutoFixFullText: ""
    property string undoAutoFixLabel: ""
    property bool internalSpellGuard: false

    Timer {
        id: spellDebounce; interval: 180; repeat: false
        onTriggered: {
            void(SpellChecker.mode);
            void(SpellChecker.language);
            composerRoot.spellIssues = SpellChecker.inspectDraft(promptInput.text, 5);
        }
    }
    readonly property string secretWarning: AiEngine.detectSecretInDraft(promptInput.text)

    function appendToPrompt(txt) {
        if (!txt) return;
        var sep = (promptInput.text.length > 0 && !promptInput.text.endsWith("\n") && txt.indexOf("\n") >= 0) ? "\n" : " ";
        promptInput.text = promptInput.text.length > 0 ? (promptInput.text + sep + txt) : txt;
        promptInput.focusEnd();
    }

    function triggerSend() {
        var trimmed = promptInput.text.trim();
        if (trimmed.length === 0 && !AiEngine.hasAttachment) return;
        AiEngine.sendPrompt(trimmed);
        promptInput.text = "";
        composerRoot.showSlashMenu = false;
        composerRoot.promptSubmitted();
    }

    padding: composerRoot.compactDock ? 8 : 10
    implicitHeight: Math.ceil(composerCol.implicitHeight) + composerRoot.padding * 2
                    + (composerRoot.tintRole === "studio" ? 0 : Design.bottomLedgeHeight)

    ColumnLayout {
        id: composerCol
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        spacing: composerRoot.compactDock ? 4 : 6

        ChatComposerGuardBanners {
            id: guardBanners
            Layout.fillWidth: true
            draftText: promptInput.text
            onScrubbedTextReady: function(cleaned) { promptInput.text = cleaned; }
        }

        // 3) Obere Status-Leiste: Links angepinnte Anker (falls vorhanden), RECHTS OBEN KI-Rucksack & Perlen-Status!
        RowLayout {
            visible: true
            Layout.fillWidth: true
            spacing: 6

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
                        anchors.centerIn: parent; spacing: 4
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

            ChatSpellStrip {
                id: spellStrip
                Layout.fillWidth: true
                Layout.preferredHeight: 24
                Layout.alignment: Qt.AlignVCenter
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

            Item {
                visible: !spellStrip.visible
                Layout.fillWidth: true
            }

            ChatComposerStatusStrip {
                Layout.alignment: Qt.AlignRight | Qt.AlignVCenter
                draftChars: promptInput.text.length
                hasAttachment: AiEngine.hasAttachment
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

        // 7) Kompakte Multi-Anhang-Leiste (eigenes OOP-Bauteil <110Z)
        ChatAttachmentTileStrip {
            onOpenStaffeleiRequested: function(imgPath) { composerRoot.openStaffeleiRequested(imgPath); }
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
            Layout.fillHeight: false
            minEditorHeight: composerRoot.compactDock ? 50 : 56
            maxEditorHeight: composerRoot.compactDock ? 136 : 172
            Layout.minimumHeight: promptInput.implicitHeight
            Layout.preferredHeight: promptInput.implicitHeight
            Layout.maximumHeight: promptInput.implicitHeight
            rightInset: sendInsideBtn.width + 12
            placeholderText: "Nachricht eingeben … (/ für Befehle · :smile: Shortcodes · Alt+↑ letzte Eingabe · Strg+V Bild/GIF)"
            onSubmitPressed: composerRoot.triggerSend()
            onHistoryUpPressed: promptInput.text = AiEngine.stepPromptHistory(-1, promptInput.text)
            onHistoryDownPressed: promptInput.text = AiEngine.stepPromptHistory(1, promptInput.text)

            MxButton {
                id: sendInsideBtn
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                anchors.rightMargin: 8
                anchors.bottomMargin: 7
                z: 5
                compact: true
                variant: AiEngine.generating ? "danger" : "primary"
                label: AiEngine.generating ? "⏹ Stopp" : "Senden ↵"
                tooltip: AiEngine.generating ? "Laufende KI-Antwort sofort abbrechen" : "Nachricht absenden (Eingabetaste)"
                onClicked: {
                    if (AiEngine.generating) AiEngine.abortGeneration();
                    else composerRoot.triggerSend();
                }
            }
        }

        Shortcut {
            sequences: [StandardKey.Paste]
            context: Qt.WindowShortcut
            enabled: composerRoot.visible && !promptInput.editorActiveFocus
            onActivated: {
                if (!AiEngine.pasteClipboardImage()) {
                    promptInput.focusAndPasteText();
                }
            }
        }

        // 9) Einreihige Werkzeugleiste (wie im Browser-Matrixel: Mausrad-Scroll + weiches Links/Rechts-Ausblenden + feste KI-Wahl rechts)
        RowLayout {
            Layout.fillWidth: true
            Layout.preferredHeight: 32
            spacing: 6

            Item {
                id: toolStripHost
                Layout.fillWidth: true
                Layout.preferredHeight: 32
                readonly property color fadeBaseColor: Design.hasCardGradient
                    ? Qt.tint(composerRoot.bottomFill, Design.withAlpha(composerRoot.topFill, 0.28))
                    : composerRoot.topFill
                readonly property real maxScrollX: Math.max(0, toolScroll.contentWidth - toolScroll.width)

                Flickable {
                    id: toolScroll
                    anchors.fill: parent
                    clip: true
                    contentWidth: toolRow.implicitWidth + 6
                    contentHeight: height
                    flickableDirection: Flickable.HorizontalFlick
                    boundsBehavior: Flickable.StopAtBounds

                    Behavior on contentX {
                        NumberAnimation { duration: 95; easing.type: Easing.OutCubic }
                    }

                    WheelHandler {
                        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
                        onWheel: function(event) {
                            var maxX = toolStripHost.maxScrollX;
                            if (maxX <= 0) return;
                            var delta = (Math.abs(event.angleDelta.x) > Math.abs(event.angleDelta.y))
                                        ? event.angleDelta.x
                                        : event.angleDelta.y;
                            if (delta === 0) return;
                            toolScroll.contentX = Math.max(0, Math.min(maxX, toolScroll.contentX - (delta / 120.0) * 72));
                            event.accepted = true;
                        }
                    }

                    Row {
                        id: toolRow
                        x: 3
                        height: parent.height
                        spacing: 5

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: "ghost"
                            iconText: "📎"
                            tooltip: "Datei, Bild oder animiertes GIF anhängen"
                            onClicked: composerRoot.openFilePickerRequested()
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: VoiceTig.recording ? "danger" : "ghost"
                            iconText: VoiceTig.recording ? "⏹" : "🎤"
                            label: VoiceTig.recording ? "Hört zu…" : ""
                            tooltip: VoiceTig.recording ? "Aufnahme beenden & Text einfügen" : "Spracheingabe starten (Stimme in Text umwandeln)"
                            onClicked: VoiceTig.toggleRecording()
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: "ghost"
                            iconText: "🎨"
                            tooltip: "Skizzenbrett & Sammelmappe öffnen"
                            onClicked: composerRoot.openSketchRequested()
                        }

                        MxButton {
                            id: webBtn
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            variant: AiEngine.webSearchMode === "off" ? "ghost" : "primary"
                            label: AiEngine.webSearchMode === "off" ? "🌐 Web"
                                 : (AiEngine.webSearchMode === "fast" ? "🌐 Schnell"
                                 : (AiEngine.webSearchMode === "thorough" ? "🌐 Gründlich" : "🌐 Tief"))
                            tooltip: "Tiefe der Live-Internet-Suche wählen (versorgt auch lokale 0-€-Modelle mit Web-Treffern!)"
                            onClicked: guardBanners.openWebSearchPopover(webBtn)
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: AiEngine.thinkingDepth === "auto" ? "secondary" : "ghost"
                            label: {
                                var d = AiEngine.thinkingDepth;
                                if (d === "auto") return "🧠 Auto (" + AiEngine.resolvedAutoDepth + ")";
                                if (d === "minimal") return "⚡ Niedrig";
                                if (d === "medium") return "🧠 Mittel";
                                if (d === "high") return "🔬 Hoch";
                                return "🚀 Max";
                            }
                            tooltip: "Denktiefe umschalten: Auto (KI entscheidet selbst!) → Niedrig → Mittel → Hoch → Maximal"
                            onClicked: {
                                var order = ["auto", "minimal", "medium", "high", "max"];
                                var idx = order.indexOf(AiEngine.thinkingDepth);
                                AiEngine.thinkingDepth = order[(idx + 1) % order.length];
                            }
                        }

                        // ⚡ Leuchtende Terminal-Sicherheitspille (32px Flickable lässt 3px Puls-Außenring frei)
                        Rectangle {
                            id: termPill
                            anchors.verticalCenter: parent.verticalCenter
                            width: termWarnRow.implicitWidth + 14
                            height: 26
                            radius: 13
                            color: StageCtrl.terminalUnlocked ? Qt.rgba(1.0, 0.33, 0.0, 0.06) : "transparent"
                            border.width: StageCtrl.terminalUnlocked ? 2 : 1
                            border.color: StageCtrl.terminalUnlocked ? "#FF4D00" : Design.borderSubtle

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
                                anchors.centerIn: parent; spacing: 4
                                Text {
                                    text: StageCtrl.terminalUnlocked ? "💻🔓 Aktiv ×" : "💻🔒"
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
                            anchors.verticalCenter: parent.verticalCenter
                            visible: AiEngine.hasAttachment && !AiEngine.attachedIsImage
                            compact: true; variant: "ghost"
                            label: "📌 Als Anker"
                            tooltip: "Aktuelle Datei dauerhaft an dieses Gespräch heften (immer frisch von SSD gelesen)"
                            onClicked: {
                                AiEngine.pinContextFile(AiEngine.attachedFilePath);
                                AiEngine.clearAttachment();
                            }
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            variant: MemoryEngine.archiveRecallEnabled ? "soft" : "ghost"
                            activeState: MemoryEngine.archiveRecallEnabled
                            iconText: "📖"
                            tooltip: MemoryEngine.archiveRecallEnabled
                                ? "Archiv-Zugriff (Tiefe Erinnerung) EIN: Die KI darf passende Originalnachrichten im Chatverlauf nachschlagen."
                                : "Archiv-Zugriff (Tiefe Erinnerung) AUS: Die KI sieht nur das kompakte Gedächtnis und die letzten Nachrichten."
                            onClicked: {
                                MemoryEngine.toggleArchiveRecall();
                                StageCtrl.showOsToast(MemoryEngine.archiveRecallEnabled
                                    ? "📖 Archiv-Zugriff EIN (Originalnachrichten bei Bedarf abrufbar)"
                                    : "📖 Archiv-Zugriff AUS (nur kompaktes Gedächtnis + letzte Nachrichten)");
                            }
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: "ghost"
                            iconText: "🗄️"
                            tooltip: "Chat-Archiv direkt öffnen"
                            onClicked: composerRoot.openArchiveRequested()
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            variant: composerRoot.showSlashMenu ? "secondary" : "ghost"
                            label: "⚡ Befehle"
                            tooltip: "Schnellbefehle (/komprimieren, /abspalten, /prüfe, /übersetze)"
                            onClicked: composerRoot.showSlashMenu = !composerRoot.showSlashMenu
                        }

                        MxButton {
                            id: emojiBtn
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: "ghost"
                            iconText: "😊"
                            tooltip: "Emoji einfügen"
                            onClicked: emojiPop.toggleAbove(emojiBtn)
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: AiEngine.autoReadAloud || VoiceTig.speaking ? "secondary" : "ghost"
                            iconText: VoiceTig.speaking ? "🔊" : (AiEngine.autoReadAloud ? "🔊" : "🔇")
                            tooltip: VoiceTig.speaking
                                ? "Vorlesen läuft – Klicken zum Stoppen"
                                : (AiEngine.autoReadAloud ? "Automatisches Vorlesen ist EIN (Klicken zum Ausschalten)" : "Automatisches Vorlesen ist AUS (Klicken zum Einschalten)")
                            onClicked: {
                                if (VoiceTig.speaking) VoiceTig.stopSpeaking();
                                else AiEngine.autoReadAloud = !AiEngine.autoReadAloud;
                            }
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: "ghost"
                            label: SpellChecker.mode === "auto" ? "✍️ Auto" : "✍️"
                            tooltip: "Rechtschreibkorrektur (" + (SpellChecker.mode === "off" ? "Aus" : (SpellChecker.mode === "auto" ? "Auto-Korrektur" : "Vorschläge")) + ") – Klick öffnet Einstellungen"
                            onClicked: {
                                if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.45;
                                DesktopGrid.spawnCapsule("settings", "System-Einstellungen", "⚙️", "spelling", false);
                            }
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true; variant: "ghost"
                            label: "❓"
                            tooltip: "Starthilfe & ausgeliefertes Matrixel-Handbuch öffnen"
                            onClicked: {
                                if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.45;
                                DesktopGrid.spawnCapsule("manual", "Starthilfe & Handbuch", "📘", "", false);
                            }
                        }
                    }
                }

                // Weiche Ausblendkante LINKS (nur sichtbar, wenn nach rechts gescrollt wurde)
                Rectangle {
                    z: 10
                    visible: toolScroll.contentX > 1.5
                    opacity: Math.min(1.0, toolScroll.contentX / 20.0)
                    anchors.left: parent.left
                    anchors.top: parent.top
                    anchors.bottom: parent.bottom
                    width: 24
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: toolStripHost.fadeBaseColor }
                        GradientStop { position: 1.0; color: "transparent" }
                    }
                }

                // Weiche Ausblendkante RECHTS (nur sichtbar, wenn rechts noch Symbole folgen)
                Rectangle {
                    z: 10
                    readonly property real remainRight: toolStripHost.maxScrollX - toolScroll.contentX
                    visible: remainRight > 1.5
                    opacity: Math.min(1.0, remainRight / 20.0)
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.bottom: parent.bottom
                    width: 26
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: "transparent" }
                        GradientStop { position: 1.0; color: toolStripHost.fadeBaseColor }
                    }
                }

                // Sicherheits-Pin links, falls Terminal offen (🔓) und nach rechts aus dem Sichtfeld gescrollt wurde
                Rectangle {
                    z: 14
                    visible: StageCtrl.terminalUnlocked && (toolScroll.contentX > termPill.x + 12)
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    width: pinUnlockTxt.implicitWidth + 12
                    height: 24
                    radius: 12
                    color: Design.isLightMode ? "#FFF2EC" : "#2B1206"
                    border.width: 2
                    border.color: "#FF4D00"
                    Text {
                        id: pinUnlockTxt
                        anchors.centerIn: parent
                        text: "🔓×"
                        color: Design.isLightMode ? "#E63900" : "#FF7A00"
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.weight: Font.Black
                    }
                    MouseArea {
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onEntered: Design.showGlobalTooltip(parent, "Terminal-Autopilot ist aktiv (weg-gescrollt) – Klicken zum sofortigen Verriegeln")
                        onExited: Design.hideGlobalTooltip(parent)
                        onClicked: StageCtrl.terminalUnlocked = false
                    }
                }
            }

            MxModelSelector {
                Layout.alignment: Qt.AlignVCenter
                slotId: "chat.fenster"
                selectorPreset: "chatComposer"
                compact: true
            }
        }
    }

    MxPopover {
        id: emojiPop; preferredWidth: 250; desiredContentHeight: 112
        GridLayout {
            width: parent.width; columns: 7
            rowSpacing: 4; columnSpacing: 4
            Repeater {
                model: ["😊", "👍", "🎯", "🚀", "💡", "🦊", "🌸", "❤️", "😂", "🙃", "🤔", "✅", "⚠️", "🛠️"]
                delegate: MxButton {
                    compact: true; variant: "ghost"; label: modelData
                    onClicked: { promptInput.text += modelData; emojiPop.close(); }
                }
            }
        }
    }

    DropArea {
        width: composerCol.width; height: composerCol.height
        onDropped: function(drop) {
            if (!drop.hasUrls) return;
            for (var i = 0; i < drop.urls.length; ++i) {
                var p = drop.urls[i].toString().replace(/^file:\/\//, "");
                AiEngine.attachFileForContext(decodeURIComponent(p), false);
            }
        }
    }
    Connections {
        target: AiEngine
        function onInsertStarterPromptRequested(txt) {
            promptInput.text += ((promptInput.text.length > 0 && !promptInput.text.endsWith("\n")) ? "\n" : "") + txt;
            promptInput.forceActiveFocus();
        }
    }
}
