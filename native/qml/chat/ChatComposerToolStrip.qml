import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

RowLayout {
    id: stripBar
    property color fadeBaseColor: Design.surface
    property bool showSlashMenu: false

    signal openFilePickerRequested()
    signal openSketchRequested()
    signal openArchiveRequested()
    signal openLibrarianRequested()
    signal openWebPopoverRequested(Item anchorBtn)
    signal toggleSlashMenuRequested()
    signal openEmojiPopoverRequested(Item anchorBtn)
    signal openVoiceStudioRequested(Item anchorBtn)

    spacing: 6

    Item {
        id: toolStripHost
        Layout.fillWidth: true
        Layout.preferredHeight: 34
        readonly property real maxScrollX: Math.max(0, toolScroll.contentWidth - toolScroll.width)

        Flickable {
            id: toolScroll
            anchors.fill: parent
            clip: true
            contentWidth: toolRow.implicitWidth + 8
            contentHeight: height
            flickableDirection: Flickable.HorizontalFlick
            boundsBehavior: Flickable.StopAtBounds
            Behavior on contentX { NumberAnimation { duration: 95; easing.type: Easing.OutCubic } }

            WheelHandler {
                acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
                onWheel: function(event) {
                    var maxX = toolStripHost.maxScrollX;
                    if (maxX <= 0) return;
                    var delta = (Math.abs(event.angleDelta.x) > Math.abs(event.angleDelta.y))
                                ? event.angleDelta.x : event.angleDelta.y;
                    if (delta === 0) return;
                    toolScroll.contentX = Math.max(0, Math.min(maxX, toolScroll.contentX - (delta / 120.0) * 72));
                    event.accepted = true;
                }
            }

            Row {
                id: toolRow
                x: 3
                height: parent.height
                spacing: 4

                // ─── GRUPPE 1: EINGABE, SPRACHE & ATELIER ───
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true; variant: "ghost"
                    vectorShape: "paperclip"
                    tooltip: "Datei, Dokument, Bild oder animiertes GIF anhängen"
                    onClicked: stripBar.openFilePickerRequested()
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: AiEngine.hasAttachment && !AiEngine.attachedIsImage
                    compact: true; variant: "secondary"
                    vectorShape: "pin"
                    label: "Anker"
                    tooltip: "Aktuelle Datei dauerhaft an dieses Gespräch heften (immer frisch von SSD gelesen)"
                    onClicked: {
                        AiEngine.pinContextFile(AiEngine.attachedFilePath);
                        AiEngine.clearAttachment();
                    }
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: VoiceTig.recording ? "primary" : "ghost"
                    vectorShape: VoiceTig.recording ? "stop" : "mic"
                    label: VoiceTig.recording ? "Hört zu…" : ""
                    tooltip: VoiceTig.recording
                             ? "Aufnahme beenden & Text ins Eingabefeld übernehmen"
                             : "Lokale Offline-Spracheingabe starten (Whisper)"
                    onClicked: VoiceTig.toggleRecording()
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true; variant: "ghost"
                    vectorShape: "palette"
                    tooltip: "Skizzenbrett & Sammelmappe öffnen"
                    onClicked: stripBar.openSketchRequested()
                }
                MxButton {
                    id: emojiBtn
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true; variant: "ghost"
                    vectorShape: "smile"
                    tooltip: "Smileys & Emojis einfügen"
                    onClicked: stripBar.openEmojiPopoverRequested(emojiBtn)
                }

                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 1; height: 18
                    color: Design.withAlpha(Design.divider, 0.65)
                }

                // ─── GRUPPE 2: BÜCHER, HAUS-BIBLIOTHEKAR, ARCHIV & DENKEN ───
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: MemoryEngine.archiveRecallEnabled ? "secondary" : "ghost"
                    vectorShape: MemoryEngine.archiveRecallEnabled ? "bookOpen" : "book"
                    label: MemoryEngine.archiveRecallEnabled ? "Tiefe EIN" : ""
                    tooltip: MemoryEngine.archiveRecallEnabled
                        ? "Tiefe Erinnerung AKTIV (offenes Buch): KI darf Original-Nachrichten im Gesprächsarchiv nachschlagen (Klick = Schließen)"
                        : "Tiefe Erinnerung AUS (geschlossenes Buch): Nur kompaktes Gedächtnis & Kurzzeit-Fenster aktiv (Klick = Aufschlagen)"
                    onClicked: {
                        MemoryEngine.toggleArchiveRecall();
                        StageCtrl.showOsToast(MemoryEngine.archiveRecallEnabled
                            ? "📖 Tiefe Erinnerung EIN (Gesprächsarchiv aufgeschlagen)"
                            : "📕 Tiefe Erinnerung AUS (kompaktes Gedächtnis aktiv)");
                    }
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true; variant: "ghost"
                    vectorShape: "library"
                    tooltip: "Haus-Bibliothekar öffnen (Volltext über alle Chats, PDFs, Dateien & Notizen)"
                    onClicked: stripBar.openLibrarianRequested()
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true; variant: "ghost"
                    vectorShape: "archive"
                    tooltip: "Chat-Archiv in der Gesprächsleiste öffnen"
                    onClicked: stripBar.openArchiveRequested()
                }
                MxButton {
                    id: webBtn
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: AiEngine.webSearchMode === "off" ? "ghost" : "secondary"
                    vectorShape: "globe"
                    label: AiEngine.webSearchMode === "off" ? ""
                         : (AiEngine.webSearchMode === "fast" ? "Schnell"
                         : (AiEngine.webSearchMode === "thorough" ? "Gründlich" : "Tief"))
                    tooltip: "Live-Internet-Suche wählen (versorgt auch lokale 0-€-Modelle mit Web-Quellen)"
                    onClicked: stripBar.openWebPopoverRequested(webBtn)
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: (AiEngine.thinkingDepth === "off") ? "ghost" : "secondary"
                    vectorShape: "brain"
                    label: {
                        var d = AiEngine.thinkingDepth;
                        if (d === "auto") {
                            var r = AiEngine.resolvedAutoDepth;
                            var rl = (r === "high" || r === "max") ? "Hoch" : (r === "low" || r === "minimal") ? "Niedrig" : "Mittel";
                            return "Auto · " + rl;
                        }
                        if (d === "off") return "";
                        if (d === "minimal") return "Min";
                        if (d === "low") return "Niedrig";
                        if (d === "medium") return "Mittel";
                        if (d === "high") return "Hoch";
                        return "Max";
                    }
                    tooltip: "Denktiefe umschalten: Auto → Aus → Minimal → Niedrig → Mittel → Hoch → Maximal"
                    onClicked: {
                        var order = ["auto", "off", "minimal", "low", "medium", "high", "max"];
                        var idx = order.indexOf(AiEngine.thinkingDepth);
                        AiEngine.thinkingDepth = order[(idx + 1) % order.length];
                    }
                }

                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 1; height: 18
                    color: Design.withAlpha(Design.divider, 0.65)
                }

                // ─── GRUPPE 3: VORLESEN, BEFEHLE, RECHTSCHREIBUNG & HANDBUCH ───
                MxButton {
                    id: ttsBtn
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: (VoiceTig.speaking || VoiceTig.recordingClip) ? "primary" : (AiEngine.autoReadAloud ? "secondary" : "ghost")
                    vectorShape: (VoiceTig.speaking || VoiceTig.recordingClip) ? "stop" : ((AiEngine.autoReadAloud) ? "volume" : "volumeOff")
                    label: VoiceTig.recordingClip ? "REC" : (VoiceTig.speaking ? "Liest…" : (AiEngine.autoReadAloud ? "Auto" : ""))
                    tooltip: "Vorlesen (" + VoiceTig.activeVoiceLabel + ") · Klick: Auto-Vorlesen EIN/AUS · Rechtsklick: Stimmen-Studio"
                    onClicked: {
                        if (VoiceTig.recordingClip) { VoiceTig.toggleAudioClipRecording(VoiceTig.recordingClipSource); return; }
                        if (VoiceTig.speaking) { VoiceTig.stopSpeaking(); StageCtrl.showOsToast("Vorlesen gestoppt"); return; }
                        var nextOn = !AiEngine.autoReadAloud;
                        AiEngine.autoReadAloud = nextOn;
                        if (nextOn) {
                            if (Cockpit.audioMuted) Cockpit.toggleAudioMute();
                            var latest = AiEngine.latestAssistantText();
                            VoiceTig.speakText(latest.length > 0 ? latest : ("Hallo " + SettingsEngine.activeUserName + ", deine Stimme " + VoiceTig.activeVoiceLabel + " ist bereit."));
                            StageCtrl.showOsToast("Auto-Vorlesen EIN (" + VoiceTig.activeVoiceLabel + ")");
                        } else {
                            VoiceTig.stopSpeaking();
                            StageCtrl.showOsToast("Auto-Vorlesen AUS");
                        }
                    }
                    onRightClicked: stripBar.openVoiceStudioRequested(ttsBtn)
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: stripBar.showSlashMenu ? "secondary" : "ghost"
                    vectorShape: "bolt"
                    tooltip: "Schnellbefehle ein-/ausblenden (/verdichten, /abspalten, /prüfe, /zusammenfassen)"
                    onClicked: stripBar.toggleSlashMenuRequested()
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true
                    variant: SpellChecker.mode === "auto" ? "secondary" : "ghost"
                    vectorShape: "spellcheck"
                    tooltip: "Rechtschreibprüfung (" + (SpellChecker.mode === "off" ? "Aus" : (SpellChecker.mode === "auto" ? "Auto-Korrektur" : "Vorschläge")) + ") — Klick öffnet Einstellungen"
                    onClicked: {
                        if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.45;
                        DesktopGrid.spawnCapsule("settings", "System-Einstellungen", "⚙️", "spelling", false);
                    }
                }
                MxButton {
                    anchors.verticalCenter: parent.verticalCenter
                    compact: true; variant: "ghost"
                    vectorShape: "help"
                    tooltip: "Starthilfe & Matrixel-Handbuch öffnen"
                    onClicked: {
                        if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.45;
                        DesktopGrid.spawnCapsule("manual", "Starthilfe & Handbuch", "📘", "", false);
                    }
                }
            }
        }

        // Weiche Ausblendkante LINKS
        Rectangle {
            z: 10
            visible: toolScroll.contentX > 1.5
            opacity: Math.min(1.0, toolScroll.contentX / 20.0)
            anchors.left: parent.left; anchors.top: parent.top; anchors.bottom: parent.bottom
            width: 24
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0.0; color: stripBar.fadeBaseColor }
                GradientStop { position: 1.0; color: "transparent" }
            }
        }

        // Weiche Ausblendkante RECHTS
        Rectangle {
            z: 10
            readonly property real remainRight: toolStripHost.maxScrollX - toolScroll.contentX
            visible: remainRight > 1.5
            opacity: Math.min(1.0, remainRight / 20.0)
            anchors.right: parent.right; anchors.top: parent.top; anchors.bottom: parent.bottom
            width: 26
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0.0; color: "transparent" }
                GradientStop { position: 1.0; color: stripBar.fadeBaseColor }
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
