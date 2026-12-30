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
    signal openStaffeleiRequested(string imagePath)

    property bool showSlashMenu: false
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
        if (!AiEngine.sendPrompt(trimmed)) return;
        promptInput.text = "";
        composerRoot.showSlashMenu = false;
        composerRoot.promptSubmitted();
    }

    function triggerUnlockAndSend() {
        if (AiEngine.generating) return;
        StageCtrl.terminalUnlocked = true;
        var trimmed = promptInput.text.trim();
        var payload = (trimmed.length > 0 || AiEngine.hasAttachment) ? trimmed : "🔓";
        if (!AiEngine.sendPrompt(payload)) return;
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

        // Obere Status-Leiste: Links angepinnte Anker, Mitte Rechtschreib-Vorschläge, Rechts KI-Rucksack & Perlen
        RowLayout {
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
                        radius: Math.min(height * 0.5, Design.radiusChip)
                        color: Design.accentSoft
                        border.width: 1
                        border.color: Design.accent
                        Row {
                            id: pinRow
                            anchors.centerIn: parent; spacing: 5
                            MxVectorIcon {
                                anchors.verticalCenter: parent.verticalCenter
                                width: 13; height: 13
                                shape: "pin"; strokeColor: Design.accent
                            }
                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                text: String(modelData).split("/").pop()
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 11
                            }
                            MxVectorIcon {
                                anchors.verticalCenter: parent.verticalCenter
                                width: 12; height: 12
                                shape: "close"; strokeColor: Design.textMuted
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

        // Slash-Schnellbefehle
        Flow {
            visible: composerRoot.showSlashMenu
            Layout.fillWidth: true
            spacing: 6
            Repeater {
                model: [
                    { icon: "archive",  lbl: "Verlauf verdichten", act: "compress" },
                    { icon: "scissors", lbl: "Frischer Zweig-Chat", act: "split" },
                    { icon: "search",   lbl: "Code & Architektur prüfen", txt: "Prüfe den aktuellen Stand kritisch auf Bugs, Zeilenlimits (<600Z) und OOP-Sauberkeit: " },
                    { icon: "globe",    lbl: "Auf Deutsch zusammenfassen", txt: "Fasse die wichtigsten Punkte klar strukturiert auf Deutsch zusammen: " }
                ]
                delegate: MxButton {
                    compact: true
                    variant: "secondary"
                    vectorShape: modelData.icon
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

        // Multi-Anhang-Leiste
        ChatAttachmentTileStrip {
            onOpenStaffeleiRequested: function(imgPath) { composerRoot.openStaffeleiRequested(imgPath); }
        }

        // Mehrzeiliges Eingabefeld mit integriertem Atmenden-Schloss- & Sende-Cluster rechts unten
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
            rightInset: sendCluster.width + 16
            placeholderText: "Nachricht eingeben … (/ für Befehle · Alt+↑ letzte Eingabe · Strg+V Bild/GIF)"
            onSubmitPressed: composerRoot.triggerSend()
            onHistoryUpPressed: promptInput.text = AiEngine.stepPromptHistory(-1, promptInput.text)
            onHistoryDownPressed: promptInput.text = AiEngine.stepPromptHistory(1, promptInput.text)

            ChatComposerSendCluster {
                id: sendCluster
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                anchors.rightMargin: 8
                anchors.bottomMargin: 7
                z: 5
                onSendRequested: composerRoot.triggerSend()
                onUnlockAndSendRequested: composerRoot.triggerUnlockAndSend()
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

        // Gegliederte Vektor-Werkzeugleiste (ohne altes 💻🔒) + feste KI-Wahl rechts
        ChatComposerToolStrip {
            Layout.fillWidth: true
            Layout.preferredHeight: 34
            fadeBaseColor: Design.hasCardGradient
                ? Qt.tint(composerRoot.bottomFill, Design.withAlpha(composerRoot.topFill, 0.28))
                : composerRoot.topFill
            showSlashMenu: composerRoot.showSlashMenu
            onOpenFilePickerRequested: composerRoot.openFilePickerRequested()
            onOpenSketchRequested: composerRoot.openSketchRequested()
            onOpenArchiveRequested: composerRoot.openArchiveRequested()
            onOpenLibrarianRequested: {
                if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.48;
                DesktopGrid.spawnCapsule("librarian", "Haus-Bibliothekar", "📚", "", false);
            }
            onOpenWebPopoverRequested: function(btn) { guardBanners.openWebSearchPopover(btn); }
            onToggleSlashMenuRequested: composerRoot.showSlashMenu = !composerRoot.showSlashMenu
            onOpenEmojiPopoverRequested: function(btn) { emojiPop.toggleAbove(btn); }
            onOpenVoiceStudioRequested: function(btn) { voiceStudioPop.toggleAbove(btn); }
        }
    }

    MxVoiceStudioPopover { id: voiceStudioPop }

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
