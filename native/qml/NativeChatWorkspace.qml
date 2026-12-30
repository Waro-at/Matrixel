import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "chat"
import "chat/ChatMarkdownSplitter.js" as MdSplit

MxCard {
    id: chatRoot
    property bool sidebarVisible: true
    property bool embeddedInSnapDock: false
    readonly property int minimumComfortableHeight: Math.max(224, Math.ceil(composerBar.implicitHeight) + (embeddedInSnapDock ? 88 : 124))
    property string staffeleiImagePath: ""

    signal openModelSelectorRequested()
    signal openFilePickerRequested()
    signal openSketchRequested()

    function cleanAssistantDisplayContent(rawText) { return MdSplit.cleanAssistantDisplayContent(rawText); }
    function extractEmbeddedThinking(rawText, explicitReasoning) { return MdSplit.extractEmbeddedThinking(rawText, explicitReasoning); }
    function sanitizeProseSegment(raw) { return MdSplit.sanitizeProseSegment(raw); }
    function splitMarkdownBlocks(rawText) { return MdSplit.splitMarkdownBlocks(rawText); }
    function appendToPrompt(txt) { composerBar.appendToPrompt(txt); }

    Connections {
        target: VoiceTig
        function onTranscriptReady(txt) { chatRoot.appendToPrompt(txt); }
    }
    Connections {
        target: UiInspector
        function onSnippetPicked(txt) { chatRoot.appendToPrompt(txt); }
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
                pearlRail.stickToBottom = false;
                msgList.positionViewAtIndex(msgIdx, ListView.Center);
            }
        }
        function onInsertStarterPromptRequested(pTxt) {
            AiEngine.sendPrompt(pTxt);
            pearlRail.jumpToAbsoluteEnd();
        }
        function onAssistantReplyCompleted(cleanTxt) {
            if (AiEngine.autoReadAloud && cleanTxt.length > 0) VoiceTig.speakText(cleanTxt);
        }
        function onBoardActionReceived(actType, catName, titleTxt, descTxt) {
            if (catName && catName.length > 0) NotesSync.selectCategoryByName(catName);
            if (actType === "add_todo" && titleTxt.length > 0) NotesSync.addTodo(titleTxt, descTxt, false);
            else if (actType === "add_note" && titleTxt.length > 0) NotesSync.addNote(titleTxt, descTxt, "amber");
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

        Item {
            id: rightChatColumnHost
            Layout.fillWidth: true
            Layout.fillHeight: true

            ColumnLayout {
                anchors.top: parent.top
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: composerBar.top
                anchors.bottomMargin: 8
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

                MxVectorIcon {
                    width: 18; height: 18
                    shape: "winAi"; strokeColor: Design.accent
                }
                Text {
                    text: AiEngine.activeConversationTitle
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 14
                    font.weight: Font.Medium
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
                            font.weight: Font.Medium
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
                Layout.minimumHeight: 28
                Layout.preferredHeight: 1
                spacing: 6

                ListView {
                    id: msgList
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Layout.minimumHeight: 28
                    clip: true
                    spacing: 10
                    boundsBehavior: Flickable.StopAtBounds
                    model: AiEngine.messages
                    footer: Item {
                        width: 1
                        height: Math.round(76 * SettingsEngine.uiScale)
                    }
                    cacheBuffer: 1600
                    ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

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
                                font.weight: Font.Medium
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
                        readonly property bool isNotice: model.role === "notice"
                        readonly property bool isUser: model.role === "user"
                        readonly property bool isTerminalLog: isUser && String(model.content || "").trim().indexOf("[Terminal ") === 0
                        readonly property string cleanText: isUser ? String(model.content || "") : chatRoot.cleanAssistantDisplayContent(model.content)
                        readonly property string mergedThoughts: isUser ? "" : chatRoot.extractEmbeddedThinking(model.content, model.reasoning)
                        readonly property bool isLiveGenerating: !isUser && !isNotice && AiEngine.generating && (index === msgList.count - 1)
                        property bool showThoughts: false
                        readonly property real effListW: msgList.width > 140 ? msgList.width : 680
                        readonly property real corridorW: Math.max(200, Math.min(effListW - 12, 840))
                        readonly property real bubbleW: isUser ? Math.max(180, Math.min(corridorW * 0.84, 640)) : corridorW
                        readonly property int bubblePad: isUser ? 11 : 14
                        readonly property real bubbleInnerW: Math.max(140, bubbleW - bubblePad * 2)
                        height: isNotice ? noticePill.implicitHeight : corridorBox.implicitHeight

                        ListModel { id: segModel }

                        function syncSegModel() {
                            var parts = (isNotice || isTerminalLog || cleanText.length === 0)
                                        ? [] : chatRoot.splitMarkdownBlocks(cleanText);
                            var common = Math.min(segModel.count, parts.length);
                            for (var i = 0; i < common; ++i) {
                                var p = parts[i];
                                var hj = p.kind === "table" ? JSON.stringify(p.headers || []) : "";
                                var rj = p.kind === "table" ? JSON.stringify(p.rows || []) : "";
                                var cur = segModel.get(i);
                                if (cur.kind !== p.kind) segModel.setProperty(i, "kind", p.kind);
                                if (cur.lang !== (p.lang || "")) segModel.setProperty(i, "lang", p.lang || "");
                                if (cur.content !== (p.content || "")) segModel.setProperty(i, "content", p.content || "");
                                if (cur.headersJson !== hj) segModel.setProperty(i, "headersJson", hj);
                                if (cur.rowsJson !== rj) segModel.setProperty(i, "rowsJson", rj);
                            }
                            for (var j = common; j < parts.length; ++j) {
                                var np = parts[j];
                                segModel.append({
                                    kind: np.kind,
                                    lang: np.lang || "",
                                    content: np.content || "",
                                    headersJson: np.kind === "table" ? JSON.stringify(np.headers || []) : "",
                                    rowsJson: np.kind === "table" ? JSON.stringify(np.rows || []) : ""
                                });
                            }
                            if (segModel.count > parts.length) {
                                segModel.remove(parts.length, segModel.count - parts.length);
                            }
                        }

                        onCleanTextChanged: syncSegModel()
                        onIsNoticeChanged: syncSegModel()
                        onIsTerminalLogChanged: syncSegModel()
                        Component.onCompleted: syncSegModel()

                        Item {
                            id: corridorBox
                            width: msgRow.corridorW
                            anchors.horizontalCenter: parent.horizontalCenter
                            implicitHeight: msgRow.isTerminalLog ? termCapsule.implicitHeight : bubbleCard.implicitHeight

                            ChatTerminalLogCapsule {
                                id: termCapsule
                                visible: msgRow.isTerminalLog
                                width: msgRow.corridorW
                                rawContent: msgRow.cleanText
                            }

                            MxCard {
                                id: bubbleCard
                                visible: !msgRow.isNotice && !msgRow.isTerminalLog
                                width: msgRow.bubbleW
                                implicitHeight: bubbleCol.implicitHeight + padding * 2 + (tintRole === "studio" ? 0 : Design.bottomLedgeHeight)
                                anchors.right: msgRow.isUser ? parent.right : undefined
                                anchors.left: msgRow.isUser ? undefined : parent.left
                                tintRole: msgRow.isUser ? "emerald" : "none"
                                surfaceRole: !msgRow.isUser
                                padding: msgRow.bubblePad

                                ColumnLayout {
                                    id: bubbleCol
                                    width: msgRow.bubbleInnerW
                                    spacing: 8

                                    RowLayout {
                                        Layout.fillWidth: true
                                        spacing: 7

                                        MxAvatarBadge {
                                            id: userMsgAvatarBadge
                                            visible: msgRow.isUser
                                            badgeSize: 24
                                            avatarPath: AiEngine.activeChatUserAvatar.length > 0
                                                        ? AiEngine.activeChatUserAvatar
                                                        : ((model.senderAvatar && model.senderAvatar.length > 0) ? model.senderAvatar : SettingsEngine.activeUserAvatar)
                                            fallbackIcon: SettingsEngine.activeUserIcon
                                            interactive: true
                                            tooltipText: I18n.t("prof.editIdentityTip")
                                            onClicked: function(anchorItem) {
                                                var effName = AiEngine.activeChatUserName.length > 0
                                                    ? AiEngine.activeChatUserName
                                                    : ((model.modelLabel && model.modelLabel.length > 0) ? model.modelLabel : SettingsEngine.activeUserName);
                                                var effAvatar = AiEngine.activeChatUserAvatar.length > 0
                                                    ? AiEngine.activeChatUserAvatar
                                                    : ((model.senderAvatar && model.senderAvatar.length > 0) ? model.senderAvatar : SettingsEngine.activeUserAvatar);
                                                var hasOvr = AiEngine.activeChatUserName.length > 0 || AiEngine.activeChatUserAvatar.length > 0;
                                                chatIdentityPop.openForAnchor(anchorItem, true, effName, effAvatar, hasOvr);
                                            }
                                        }

                                        MxVectorIcon {
                                            visible: !msgRow.isUser
                                            width: 18; height: 18
                                            shape: String(model.modelLabel || "").toLowerCase().indexOf("ollama") >= 0
                                                   || String(model.modelLabel || "").toLowerCase().indexOf("lokal") >= 0
                                                   ? "localAi" : "sparkles"
                                            strokeColor: Design.accent
                                        }

                                        Text {
                                            text: msgRow.isUser
                                                  ? (AiEngine.activeChatUserName.length > 0
                                                     ? AiEngine.activeChatUserName
                                                     : ((model.modelLabel && model.modelLabel.length > 0) ? model.modelLabel : SettingsEngine.activeUserLabel))
                                                  : ((model.modelLabel.length > 0 ? model.modelLabel : AiEngine.activeModelLabel)
                                                     + (model.durationLabel.length > 0 ? " · " + model.durationLabel : ""))
                                            color: msgRow.isUser ? Design.accent : Design.textMuted
                                            font.family: Design.fontSans
                                            font.pixelSize: Design.fontSizeCaption
                                            font.weight: Font.Medium
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true

                                            MouseArea {
                                                anchors.fill: parent
                                                enabled: msgRow.isUser
                                                acceptedButtons: Qt.LeftButton | Qt.RightButton
                                                cursorShape: msgRow.isUser ? Qt.PointingHandCursor : Qt.ArrowCursor
                                                onClicked: {
                                                    var effName = AiEngine.activeChatUserName.length > 0
                                                        ? AiEngine.activeChatUserName
                                                        : ((model.modelLabel && model.modelLabel.length > 0) ? model.modelLabel : SettingsEngine.activeUserName);
                                                    var effAvatar = AiEngine.activeChatUserAvatar.length > 0
                                                        ? AiEngine.activeChatUserAvatar
                                                        : ((model.senderAvatar && model.senderAvatar.length > 0) ? model.senderAvatar : SettingsEngine.activeUserAvatar);
                                                    var hasOvr = AiEngine.activeChatUserName.length > 0 || AiEngine.activeChatUserAvatar.length > 0;
                                                    chatIdentityPop.openForAnchor(userMsgAvatarBadge, true, effName, effAvatar, hasOvr);
                                                }
                                            }
                                        }

                                        MxButton {
                                            visible: !msgRow.isUser && msgRow.mergedThoughts.length > 0
                                            compact: true
                                            variant: "soft"
                                            vectorShape: "brain"
                                            text: (msgRow.showThoughts || (msgRow.isLiveGenerating && msgRow.cleanText.length === 0)) ? "Denken ▴" : "Denken ▾"
                                            tooltip: "Deutsches Denk-Protokoll ein-/ausklappen"
                                            onClicked: msgRow.showThoughts = !msgRow.showThoughts
                                        }
                                    }

                                    // Live-Status & faltbarer Denk-Block (ruhig gekapselt, damit beim 1. Antwortwort kein 300px-Kollaps entsteht!)
                                    MxCard {
                                        id: thinkCard
                                        readonly property bool compactLivePreview: !msgRow.showThoughts && msgRow.isLiveGenerating && msgRow.cleanText.length === 0
                                        visible: !msgRow.isUser && ((msgRow.mergedThoughts.length > 0 && (msgRow.showThoughts || compactLivePreview))
                                                 || compactLivePreview)
                                        Layout.fillWidth: true
                                        Layout.maximumHeight: compactLivePreview ? 96 : 16000
                                        implicitHeight: compactLivePreview
                                                        ? Math.min(96, thinkEdit.implicitHeight + 16)
                                                        : (thinkEdit.implicitHeight + 16)
                                        tintRole: "violet"
                                        padding: 8

                                        Flickable {
                                            id: thinkFlick
                                            anchors.fill: parent
                                            clip: true
                                            contentWidth: width
                                            contentHeight: thinkEdit.implicitHeight
                                            interactive: !thinkCard.compactLivePreview
                                            onContentHeightChanged: {
                                                if (thinkCard.compactLivePreview)
                                                    contentY = Math.max(0, contentHeight - height);
                                            }

                                            TextEdit {
                                                id: thinkEdit
                                                width: Math.max(120, msgRow.bubbleInnerW - 16)
                                                readOnly: true
                                                selectByMouse: !thinkCard.compactLivePreview
                                                wrapMode: TextEdit.Wrap
                                                text: !thinkCard.visible ? ""
                                                      : (msgRow.mergedThoughts.length > 0
                                                         ? msgRow.mergedThoughts
                                                         : "Verbindet & denkt nach …")
                                                color: Design.textMuted
                                                font.family: Design.fontSans
                                                font.pixelSize: 12
                                            }
                                        }
                                    }

                                    ChatMessageFooterAndMedia {
                                        Layout.fillWidth: true
                                        aboveProse: true
                                        boardReceipt: model.boardReceipt || ""
                                        imagePath: model.imagePath || ""
                                        imagePaths: model.imagePaths || []
                                        docAttachments: model.docAttachments || []
                                        onOpenStaffeleiRequested: function(p) { chatRoot.staffeleiImagePath = p; }
                                    }

                                    // Gerenderte Blöcke: Persistentes ListModel (0 Loader-Abriss beim Streaming -> 0 Schluckauf!)
                                    Repeater {
                                        model: segModel
                                        delegate: Loader {
                                            width: msgRow.bubbleInnerW
                                            Layout.fillWidth: true
                                            Layout.preferredWidth: msgRow.bubbleInnerW
                                            Layout.preferredHeight: item ? item.implicitHeight : 0
                                            readonly property string segKind: model.kind
                                            readonly property string segContent: model.content
                                            readonly property string segLang: model.lang
                                            readonly property var segHeaders: (model.headersJson && model.headersJson.length > 2) ? JSON.parse(model.headersJson) : []
                                            readonly property var segRows: (model.rowsJson && model.rowsJson.length > 2) ? JSON.parse(model.rowsJson) : []
                                            sourceComponent: segKind === "code" ? codeComp
                                                           : (segKind === "table" ? tableComp : proseComp)
                                        }
                                    }

                                    ChatMessageFooterAndMedia {
                                        visible: !msgRow.isLiveGenerating || msgRow.cleanText.length > 0
                                        Layout.fillWidth: true
                                        aboveProse: false
                                        isUser: msgRow.isUser
                                        msgId: model.msgId || ""
                                        contentText: msgRow.cleanText
                                        timeLabel: model.timeLabel || ""
                                        modelLabel: model.modelLabel || ""
                                        tokenStats: model.tokenStats || ""
                                        tokPerSec: model.tokPerSec || ""
                                        durationSec: model.durationSec || ""
                                        onSecondOpinionRequested: function(txt) {
                                            secondOpinionBanner.replyText = "";
                                            secondOpinionBanner.waitingReply = true;
                                            Orchester.delegateScoreSheet("baumeister",
                                                "Prüfe diese Antwort kritisch in 4 Stichpunkten auf Deutsch:", txt);
                                        }
                                    }
                                }
                            }
                        }

                        ChatStatusNoticePill {
                            id: noticePill
                            visible: msgRow.isNotice
                            width: Math.min(msgRow.width - 12, 840)
                            anchors.horizontalCenter: parent.horizontalCenter
                            noticeText: model.content
                            noticeKind: model.modelLabel
                        }

                        Component {
                            id: proseComp
                            TextEdit {
                                width: (parent && parent.width > 80) ? parent.width : msgRow.bubbleInnerW
                                readOnly: true
                                selectByMouse: true
                                textFormat: TextEdit.MarkdownText
                                wrapMode: TextEdit.Wrap
                                text: chatRoot.sanitizeProseSegment(segContent)
                                color: Design.textPrimary
                                selectionColor: Design.selectionBg
                                selectedTextColor: Design.selectionFg
                                font.family: Design.fontSans
                                font.pixelSize: Math.round((msgRow.isUser ? 13.5 : 14.5) * SettingsEngine.uiScale)
                            }
                        }

                        Component {
                            id: tableComp
                            MxMarkdownTable {
                                width: (parent && parent.width > 80) ? parent.width : msgRow.bubbleInnerW
                                headers: segHeaders
                                rows: segRows
                            }
                        }

                        Component {
                            id: codeComp
                            MxCodeBlock {
                                width: (parent && parent.width > 80) ? parent.width : msgRow.bubbleInnerW
                                language: segLang
                                codeText: segContent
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

                // EINHEITLICHE RECHTE PERLEN- & NAVIGATIONSSÄULE (0 Überlappungen!)
                ChatPearlRail {
                    id: pearlRail
                    visible: msgList.count > 0
                    Layout.fillHeight: true
                    Layout.topMargin: 8
                    Layout.bottomMargin: 8
                    targetList: msgList
                    messagesModel: AiEngine.messages
                }
            }

            }

            ChatComposerPanel {
                id: composerBar
                onPromptSubmitted: Qt.callLater(pearlRail.jumpToAbsoluteEnd)
                compactDock: chatRoot.embeddedInSnapDock
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: Math.min(composerBar.implicitHeight, Math.max(124, rightChatColumnHost.height - 44))
                onOpenModelSelectorRequested: chatRoot.openModelSelectorRequested()
                onOpenFilePickerRequested: chatRoot.openFilePickerRequested()
                onOpenSketchRequested: chatRoot.openSketchRequested()
                onOpenStaffeleiRequested: function(p) { chatRoot.staffeleiImagePath = p; }
                onOpenMemoryRequested: {
                    if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.58) StageCtrl.chatSnapRatio = 0.45;
                    DesktopGrid.spawnCapsule("memory", "KI-Gedächtnis", "🧠", "", false);
                }
                onOpenArchiveRequested: {
                    AiEngine.sidebarViewMode = "archive";
                    DesktopGrid.summonOrToggleChatMenuLeft();
                }
            }
        }
    }

    MxUserIdentityPopover {
        id: chatIdentityPop
        onIdentityApplied: function(uName, uAvatar) {
            AiEngine.setActiveChatUserIdentity(uName, uAvatar);
        }
        onResetToDefaultRequested: {
            AiEngine.setActiveChatUserIdentity("", "");
        }
    }

    ChatStaffeleiOverlay {
        imagePath: chatRoot.staffeleiImagePath
        onCloseRequested: chatRoot.staffeleiImagePath = ""
    }
}
