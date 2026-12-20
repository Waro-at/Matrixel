import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "chat"

MxCard {
    id: chatRoot
    property bool sidebarVisible: true
    property bool embeddedInSnapDock: false
    signal openModelSelectorRequested()
    signal openFilePickerRequested()
    signal openSketchRequested()

    function appendToPrompt(txt) {
        composerBar.appendToPrompt(txt);
    }

    // Zerlegt Prosa-Abschnitte zusätzlich in Markdown-Textblöcke & echte Matrixel-Tabellen
    function sanitizeProseSegment(raw) {
        if (!raw) return "";
        return String(raw)
            .replace(/background(-color)?\s*:\s*[^;"']+;?/gi, "")
            .replace(/bgcolor\s*=\s*["'][^"']*["']/gi, "")
            .replace(/color\s*:\s*#(000|000000|111|222|333)\b;?/gi, "");
    }

    function splitTablesFromProse(proseText, outList) {
        var lines = proseText.split("\n");
        var curProse = [];
        var i = 0;
        while (i < lines.length) {
            var line = lines[i].trim();
            var nextLine = (i + 1 < lines.length) ? lines[i + 1].trim() : "";
            var isTblHdr = line.startsWith("|") && line.endsWith("|") && line.length > 2;
            var isTblSep = nextLine.startsWith("|") && nextLine.indexOf("---") !== -1;

            if (isTblHdr && isTblSep) {
                if (curProse.length > 0) {
                    var flushed = curProse.join("\n").trim();
                    if (flushed.length > 0) outList.push({ kind: "prose", content: flushed, lang: "", headers: [], rows: [] });
                    curProse = [];
                }
                var hdrCells = line.slice(1, -1).split("|").map(function(c) { return c.trim(); });
                var tblRows = [];
                i += 2;
                while (i < lines.length) {
                    var rLine = lines[i].trim();
                    if (!(rLine.startsWith("|") && rLine.endsWith("|"))) break;
                    tblRows.push(rLine.slice(1, -1).split("|").map(function(c) { return c.trim(); }));
                    i++;
                }
                outList.push({ kind: "table", content: "", lang: "", headers: hdrCells, rows: tblRows });
                continue;
            }
            curProse.push(lines[i]);
            i++;
        }
        if (curProse.length > 0) {
            var tailProse = curProse.join("\n").trim();
            if (tailProse.length > 0) outList.push({ kind: "prose", content: tailProse, lang: "", headers: [], rows: [] });
        }
    }

    // Zerlegt KI-Antworten in Codeblöcke (MxCodeBlock), Tabellen (MxMarkdownTable) & GPU-Markdown
    function splitMarkdownBlocks(rawText) {
        var text = rawText || "";
        var parts = [];
        var regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
        var lastIdx = 0;
        var match;
        while ((match = regex.exec(text)) !== null) {
            if (match.index > lastIdx) {
                splitTablesFromProse(text.slice(lastIdx, match.index), parts);
            }
            parts.push({ kind: "code", lang: match[1] || "bash", content: match[2].replace(/\n$/, ""), headers: [], rows: [] });
            lastIdx = regex.lastIndex;
        }
        if (lastIdx < text.length) {
            splitTablesFromProse(text.slice(lastIdx), parts);
        }
        if (parts.length === 0) parts.push({ kind: "prose", content: text, lang: "", headers: [], rows: [] });
        return parts;
    }

    Connections {
        target: VoiceTig
        function onTranscriptReady(txt) { chatRoot.appendToPrompt(txt); }
    }

    Connections {
        target: Orchester
        function onStateChanged() {
            if (!Orchester.busy && Orchester.lastResult.length > 0 && secondOpinionBanner.waitingReply) {
                secondOpinionBanner.waitingReply = false;
                secondOpinionBanner.replyText = Orchester.lastResult;
            }
        }
    }

    Connections {
        target: AiEngine
        function onJumpToMessageRequested(msgIdx) {
            if (msgIdx >= 0 && msgIdx < msgList.count) {
                msgList.positionViewAtIndex(msgIdx, ListView.Center);
            }
        }
        function onInsertStarterPromptRequested(pTxt) {
            AiEngine.sendPrompt(pTxt);
        }
        function onStreamChunkArrived() {
            if (msgList.atYEnd || msgList.contentHeight <= msgList.height + 180) {
                msgList.positionViewAtEnd();
            }
        }
        function onActiveConversationChanged() {
            Qt.callLater(function() { msgList.positionViewAtEnd(); });
        }
    }

    padding: chatRoot.embeddedInSnapDock ? 8 : 10
    activeHighlight: !chatRoot.embeddedInSnapDock

    RowLayout {
        anchors.fill: parent
        spacing: 10

        NativeVaultSidebar {
            visible: chatRoot.sidebarVisible && !chatRoot.embeddedInSnapDock && chatRoot.width > 640
            Layout.preferredWidth: 256
            Layout.fillHeight: true
            onCollapseRequested: chatRoot.sidebarVisible = false
        }

        ColumnLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 8

            RowLayout {
                visible: !chatRoot.embeddedInSnapDock
                Layout.fillWidth: true
                spacing: 8

                MxButton {
                    visible: !chatRoot.sidebarVisible
                    compact: true
                    variant: "soft"
                    iconText: "🗄️"
                    text: "Tresor"
                    tooltip: "Gesprächs- & Über-Gedächtnis-Leiste ausklappen"
                    onClicked: chatRoot.sidebarVisible = true
                }

                Text {
                    text: "💬 " + AiEngine.activeConversationTitle
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 14
                    font.bold: true
                    elide: Text.ElideRight
                    Layout.fillWidth: true
                }


            }

            // Optionales 0-€-Orchester-Zweitmeinungs-Banner
            MxCard {
                id: secondOpinionBanner
                property bool waitingReply: false
                property string replyText: ""
                visible: waitingReply || replyText.length > 0
                Layout.fillWidth: true
                tintRole: "violet"
                padding: 9
                implicitHeight: secCol.implicitHeight + 18

                ColumnLayout {
                    id: secCol
                    width: parent.width
                    spacing: 5

                    RowLayout {
                        Layout.fillWidth: true
                        Text {
                            text: secondOpinionBanner.waitingReply
                                  ? "🎻 Lokales 0-€-Orchester formuliert gerade die Zweitmeinung…"
                                  : "🎻🤝 Lokale 0-€-Zweitmeinung (Baumeister / Ollama):"
                            color: Design.accent
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            font.bold: true
                            Layout.fillWidth: true
                        }
                        MxButton {
                            visible: secondOpinionBanner.replyText.length > 0
                            compact: true
                            variant: "soft"
                            text: "In Eingabe übernehmen"
                            onClicked: chatRoot.appendToPrompt(secondOpinionBanner.replyText)
                        }
                        MxButton {
                            compact: true
                            variant: "ghost"
                            text: "✕"
                            onClicked: { secondOpinionBanner.waitingReply = false; secondOpinionBanner.replyText = ""; }
                        }
                    }

                    TextEdit {
                        visible: secondOpinionBanner.replyText.length > 0
                        Layout.fillWidth: true
                        readOnly: true
                        selectByMouse: true
                        textFormat: TextEdit.MarkdownText
                        wrapMode: TextEdit.Wrap
                        text: secondOpinionBanner.replyText
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 12
                    }
                }
            }

            // NACHRICHTEN-BÜHNE + RECHTE PERLEN-SCHNELLNAVIGATION
            RowLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 6

                ListView {
                    id: msgList
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    spacing: 10
                    model: AiEngine.messages

                    MxCard {
                        visible: msgList.count === 0
                        anchors.centerIn: parent
                        width: Math.min(parent.width - 32, 500)
                        tintRole: "emerald"
                        padding: 16

                        ColumnLayout {
                            width: parent.width
                            spacing: 6
                            Text {
                                Layout.fillWidth: true
                                horizontalAlignment: Text.AlignHCenter
                                text: "🏔️" + SettingsEngine.activeUserIcon + " Hallo " + SettingsEngine.activeUserLabel + " — Matrixel C++20 ist bereit!"
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 15
                                font.bold: true
                            }
                            Text {
                                Layout.fillWidth: true
                                horizontalAlignment: Text.AlignHCenter
                                wrapMode: Text.WordWrap
                                text: "Echtes C++20 / Vulkan / SQLite3-WAL Betriebssystem mit Markdown- & Tabellen-Renderer, Vision-Anhängen (📎/📸), Sprache (🎙️/🔊), 0-€-Orchester und Multi-Instanz-Schreibtisch."
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 12
                            }
                        }
                    }

                    delegate: Item {
                        id: msgRow
                        width: msgList.width
                        readonly property bool isUser: model.role === "user"
                        readonly property var blocks: chatRoot.splitMarkdownBlocks(model.content)
                        property bool showThoughts: false
                        height: bubbleCard.implicitHeight

                        MxCard {
                            id: bubbleCard
                            width: Math.min(msgRow.width * 0.92, 920)
                            anchors.right: msgRow.isUser ? parent.right : undefined
                            anchors.left: msgRow.isUser ? undefined : parent.left
                            tintRole: msgRow.isUser ? "emerald" : "none"
                            surfaceRole: !msgRow.isUser
                            padding: 11

                            ColumnLayout {
                                width: parent.width
                                spacing: 7

                                RowLayout {
                                    Layout.fillWidth: true
                                    spacing: 5

                                    Text {
                                        text: msgRow.isUser
                                              ? (SettingsEngine.activeUserIcon + " " + SettingsEngine.activeUserLabel)
                                              : ("🤖 " + (model.modelLabel.length > 0 ? model.modelLabel : AiEngine.activeModelLabel)
                                                 + (model.durationLabel.length > 0 ? " · ⏱ " + model.durationLabel : ""))
                                        color: msgRow.isUser ? Design.accent : Design.textMuted
                                        font.family: Design.fontSans
                                        font.pixelSize: 11
                                        font.bold: true
                                        elide: Text.ElideRight
                                        Layout.fillWidth: true
                                    }

                                    MxButton {
                                        visible: !msgRow.isUser && model.reasoning.length > 0
                                        compact: true
                                        variant: "soft"
                                        iconText: "🧠"
                                        text: msgRow.showThoughts ? "Denken ▴" : "Denken ▾"
                                        tooltip: "Deutsches Denk-Protokoll ein-/ausklappen"
                                        onClicked: msgRow.showThoughts = !msgRow.showThoughts
                                    }

                                    MxButton {
                                        visible: !msgRow.isUser
                                        compact: true
                                        variant: "ghost"
                                        iconText: "🤝"
                                        tooltip: "Lokale 0-€-Zweitmeinung vom KI-Orchester einholen"
                                        onClicked: {
                                            secondOpinionBanner.replyText = "";
                                            secondOpinionBanner.waitingReply = true;
                                            Orchester.delegateScoreSheet("baumeister",
                                                "Prüfe diese KI-Antwort kritisch und ergänze in 4 kurzen Stichpunkten auf Deutsch mögliche Verbesserungen oder Tipps:",
                                                model.content);
                                        }
                                    }

                                    MxButton {
                                        compact: true
                                        variant: "ghost"
                                        iconText: "📋"
                                        tooltip: "Nachricht in die Zwischenablage kopieren"
                                        onClicked: AiEngine.copyToClipboard(model.content)
                                    }

                                    MxButton {
                                        visible: !msgRow.isUser
                                        compact: true
                                        variant: VoiceTig.speaking ? "danger" : "ghost"
                                        iconText: VoiceTig.speaking ? "⏹" : "🔊"
                                        tooltip: "Antwort vorlesen / stoppen"
                                        onClicked: VoiceTig.speakText(model.content)
                                    }

                                    MxButton {
                                        visible: !msgRow.isUser
                                        compact: true
                                        variant: "ghost"
                                        iconText: "📄"
                                        tooltip: "Antwort als farbiges DIN-A4-PDF in ~/Matrixel-Heimat/Dokumente speichern"
                                        onClicked: {
                                            var saved = DocExporter.exportDocument(AiEngine.activeConversationTitle, model.content, "pdf", Design.accent.toString());
                                            StageCtrl.showOsToast("📄 DIN-A4-PDF erstellt: " + saved);
                                        }
                                    }

                                    MxButton {
                                        compact: true
                                        variant: "ghost"
                                        iconText: "✂️"
                                        tooltip: "Chat bis genau hierher ohne Alt-Ballast abspalten"
                                        onClicked: {
                                            AiEngine.splitChatUpTo(model.msgId);
                                            StageCtrl.showOsToast("✂️ Frischer Zweig-Chat bis zu dieser Nachricht abgespalten!");
                                        }
                                    }
                                }

                                // Faltbarer Denk-Block
                                MxCard {
                                    visible: model.reasoning.length > 0 && msgRow.showThoughts
                                    Layout.fillWidth: true
                                    tintRole: "violet"
                                    padding: 8

                                    TextEdit {
                                        width: parent.width
                                        readOnly: true
                                        selectByMouse: true
                                        wrapMode: TextEdit.Wrap
                                        text: "💭 " + model.reasoning
                                        color: Design.textMuted
                                        font.family: Design.fontSans
                                        font.pixelSize: 11
                                    }
                                }

                                // Gerenderte Blöcke: Markdown-Prosa, Tabellen & interaktive Codeblöcke
                                Repeater {
                                    model: msgRow.blocks
                                    delegate: Loader {
                                        Layout.fillWidth: true
                                        property var seg: modelData
                                        sourceComponent: modelData.kind === "code" ? codeComp
                                                       : (modelData.kind === "table" ? tableComp : proseComp)
                                    }
                                }
                            }
                        }

                        Component {
                            id: proseComp
                            TextEdit {
                                readOnly: true
                                selectByMouse: true
                                textFormat: TextEdit.MarkdownText
                                wrapMode: TextEdit.Wrap
                                text: chatRoot.sanitizeProseSegment(seg.content)
                                color: Design.textPrimary
                                selectionColor: Design.selectionBg
                                selectedTextColor: Design.selectionFg
                                font.family: Design.fontSans
                                font.pixelSize: Math.round(13 * SettingsEngine.uiScale)
                            }
                        }

                        Component {
                            id: tableComp
                            MxMarkdownTable {
                                headers: seg.headers
                                rows: seg.rows
                            }
                        }

                        Component {
                            id: codeComp
                            MxCodeBlock {
                                language: seg.lang
                                codeText: seg.content
                                ptyUnlocked: StageCtrl.terminalUnlocked
                                onCopyRequested: function(c) { AiEngine.copyToClipboard(c); }
                                onRunInPtyRequested: function(c) { AiEngine.executeSnippetInPty(c, StageCtrl.terminalUnlocked); }
                                onRunOnPiRequested: function(c) {
                                    var escaped = c.replace(/'/g, "'\\''");
                                    AiEngine.executeSnippetInPty("ssh matrixel@192.168.0.145 '" + escaped + "'", StageCtrl.terminalUnlocked);
                                }
                            }
                        }
                    }
                }

                // RECHTE PERLEN-NAVIGATIONSLEISTE (O(1) Sprung an jede Stelle!)
                MxCard {
                    visible: msgList.count > 1
                    Layout.preferredWidth: 26
                    Layout.alignment: Qt.AlignVCenter
                    surfaceRole: true
                    padding: 4
                    implicitHeight: pearlCol.implicitHeight + 8

                    ColumnLayout {
                        id: pearlCol
                        width: parent.width
                        spacing: 5

                        MxButton {
                            compact: true
                            variant: "ghost"
                            iconText: "↑"
                            tooltip: "Zum Gesprächsanfang springen"
                            onClicked: msgList.positionViewAtBeginning()
                        }

                        Repeater {
                            model: Math.min(12, msgList.count)
                            delegate: Rectangle {
                                Layout.alignment: Qt.AlignHCenter
                                width: 8
                                height: 8
                                radius: 4
                                color: (index % 2 === 0) ? Design.accent : Design.textMuted
                                opacity: pearlMouse.containsMouse ? 1.0 : 0.65

                                MouseArea {
                                    id: pearlMouse
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: {
                                        var targetIdx = Math.min(msgList.count - 1, Math.floor((index / Math.max(1, Math.min(12, msgList.count) - 1)) * (msgList.count - 1)));
                                        msgList.positionViewAtIndex(targetIdx, ListView.Beginning);
                                    }
                                }
                            }
                        }

                        MxButton {
                            compact: true
                            variant: "ghost"
                            iconText: "↓"
                            tooltip: "Ans aktuelle Gesprächsende springen"
                            onClicked: msgList.positionViewAtEnd()
                        }
                    }
                }
            }

            ChatComposerPanel {
                id: composerBar
                Layout.fillWidth: true
                onOpenModelSelectorRequested: chatRoot.openModelSelectorRequested()
                onOpenFilePickerRequested: chatRoot.openFilePickerRequested()
                onOpenSketchRequested: chatRoot.openSketchRequested()
            }
        }
    }
}
