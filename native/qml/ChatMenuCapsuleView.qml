import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "chat"

/**
 * Voller Inhalt der Matrixel-Chatliste (Verlauf | Ordner | Archiv + Volltextsuche + Popovers),
 * eingebettet in jedes abzieh- & einrastbare MxAppCapsuleWindow ("chat-menu").
 */
Item {
    id: sidebarWin
    signal chatSelected()
    property string viewMode: "folders"

    function groupHeaderTitle(grp) {
        if (grp === "pinned") return Design.icon("chat.pin") + "  " + I18n.t("sidebar.groupPinned");
        if (grp === "today") return I18n.t("sidebar.groupToday");
        if (grp === "last7") return I18n.t("sidebar.groupLast7Days");
        return I18n.t("sidebar.groupOlder");
    }

    ColumnLayout {
        anchors.fill: parent
        spacing: 8

        // 1. Primärer Verlaufsbutton "+ Neuer Chat"
        Rectangle {
            Layout.fillWidth: true
            height: 36
            radius: Design.radiusControl
            gradient: Gradient {
                GradientStop { position: 0.0; color: newBtnMa.containsMouse ? Qt.lighter(Design.btnPrimaryBg, 1.08) : Design.btnPrimaryBg }
                GradientStop { position: 1.0; color: Design.btnPrimaryBgBottom }
            }
            border.width: 1
            border.color: Design.activeItemBorder

            RowLayout {
                anchors.centerIn: parent
                spacing: 7
                Text { text: Design.icon("chat.newChat"); color: Design.btnPrimaryFg; font.pixelSize: 15; font.weight: Font.Medium }
                Text { text: I18n.t("sidebar.newChat"); color: Design.btnPrimaryFg; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium }
            }

            MouseArea {
                id: newBtnMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: { AiEngine.createNewChat(); sidebarWin.chatSelected(); }
            }
        }

        // 2. SQLite-Volltextsuche
        Rectangle {
            Layout.fillWidth: true
            height: 32
            radius: Design.radiusInput
            color: Design.inputBg
            border.width: 1
            border.color: searchEdit.activeFocus ? Design.accent : Design.inputBorder

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 9
                anchors.rightMargin: 7
                spacing: 6

                Text { text: Design.icon("chat.search"); font.pixelSize: 12; opacity: 0.72 }
                TextInput {
                    id: searchEdit
                    Layout.fillWidth: true
                    color: Design.inputFg
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    selectByMouse: true
                    clip: true
                    onTextChanged: AiEngine.filterConversations(text)
                    Text {
                        visible: searchEdit.text.length === 0
                        text: I18n.t("sidebar.searchPlaceholder")
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 12
                    }
                }
                Text {
                    visible: searchEdit.text.length > 0
                    text: Design.icon("window.close")
                    color: Design.textMuted
                    font.pixelSize: 10
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: searchEdit.text = "" }
                }
            }
        }

        // 3. 3er-Ansichten-Pille: Verlauf | Ordner | Archiv
        Rectangle {
            Layout.fillWidth: true
            height: 28
            radius: Design.radiusTable
            color: Design.btnSoftBg
            border.width: 1
            border.color: Design.cardBorder

            RowLayout {
                anchors.fill: parent
                anchors.margins: 2
                spacing: 2

                Repeater {
                    model: [
                        { id: "folders",  lbl: Design.icon("chat.folderClosed") + " " + I18n.t("sidebar.viewFolders") },
                        { id: "timeline", lbl: Design.icon("chat.timeline") + " " + I18n.t("sidebar.viewTimeline") },
                        { id: "archive",  lbl: Design.icon("chat.archive") + " " + I18n.t("sidebar.viewArchive")
                                               + (AiEngine.archivedChats.length > 0 ? " (" + AiEngine.archivedChats.length + ")" : "") }
                    ]
                    delegate: Rectangle {
                        readonly property bool activeSeg: sidebarWin.viewMode === modelData.id
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: Design.radiusTable
                        color: activeSeg ? Design.activeItemBg : (segMa.containsMouse ? Design.accentSoft : "transparent")
                        border.width: activeSeg ? 1 : 0
                        border.color: Design.activeItemBorder

                        Text {
                            anchors.centerIn: parent
                            text: modelData.lbl
                            color: activeSeg ? Design.activeItemFg : Design.textSecondary
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            font.weight: (activeSeg) ? Font.Medium : Font.Normal
                            elide: Text.ElideRight
                        }
                        MouseArea {
                            id: segMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: sidebarWin.viewMode = modelData.id
                        }
                    }
                }
            }
        }

        // ANSICHT A: 🕒 VERLAUF
        ListView {
            id: timelineList
            visible: sidebarWin.viewMode === "timeline"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            model: AiEngine.conversations
            ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

            delegate: ColumnLayout {
                width: timelineList.width
                spacing: 2

                Text {
                    visible: model.showGroupHeader
                    Layout.fillWidth: true
                    Layout.topMargin: index === 0 ? 2 : 8
                    Layout.leftMargin: 6
                    text: sidebarWin.groupHeaderTitle(model.timeGroup)
                    color: Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: 9
                    font.weight: Font.Medium
                }

                ChatRowCard {
                    id: tlCard
                    Layout.fillWidth: true
                    convId: model.convId; titleText: model.title; folderName: model.folderName
                    parentId: model.parentId; timeLabel: model.timeLabel; msgCount: model.msgCount
                    pinned: model.pinned; archived: model.archived
                    matchSnippet: model.matchSnippet; matchMsgIndex: model.matchMsgIndex
                    showFolderChip: true
                    isSelected: !AiEngine.welcomeDraftActive && model.convId === AiEngine.activeConversationId
                    isStreaming: model.convId === AiEngine.streamingConversationId
                    isReadyDone: model.convId === AiEngine.readyFinishedConvId
                    onActivated: function(cid, jIdx) { AiEngine.selectConversationAndJump(cid, jIdx); sidebarWin.chatSelected(); }
                    onPinToggled: function(cid) { AiEngine.togglePinConversation(cid); }
                    onRenamedInline: function(cid, nt) { AiEngine.renameConversation(cid, nt); }
                    onJumpParentRequested: function(pcid) { AiEngine.selectConversation(pcid); sidebarWin.chatSelected(); }
                    onOpenMenuRequested: function(anc, lx, ly) {
                        chatMenuPopover.rowForInlineRename = tlCard;
                        chatMenuPopover.openForChat(anc, lx, ly, {
                            convId: model.convId, title: model.title, folderName: model.folderName,
                            pinned: model.pinned, archived: model.archived
                        });
                    }
                }
            }
        }

        // ANSICHT B: 📁 ORDNER
        ChatFoldersPanel {
            id: foldersPanel
            visible: sidebarWin.viewMode === "folders"
            Layout.fillWidth: true
            Layout.fillHeight: true
            onChatActivated: sidebarWin.chatSelected()
            onOpenChatPopoverRequested: function(rc, anc, lx, ly, cd) {
                chatMenuPopover.rowForInlineRename = rc;
                chatMenuPopover.openForChat(anc, lx, ly, cd);
            }
            onOpenFolderPopoverRequested: function(fname, hasAi, anc, lx, ly) {
                folderPopover.targetFolder = fname;
                folderPopover.hasDefaultAi = hasAi;
                folderPopover.openAtPoint(anc, lx, ly);
            }
        }

        // ANSICHT C: 🗄️ ARCHIV
        ListView {
            id: archiveList
            visible: sidebarWin.viewMode === "archive"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            model: AiEngine.archivedChats
            ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

            Text {
                visible: archiveList.count === 0
                anchors.centerIn: parent
                text: I18n.t("sidebar.emptyArchive")
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 12
            }

            delegate: ChatRowCard {
                id: arCard
                width: archiveList.width
                convId: modelData.convId; titleText: modelData.title
                folderName: modelData.folderName || ""; parentId: modelData.parentId || ""
                timeLabel: modelData.timeLabel; msgCount: modelData.msgCount
                pinned: false; archived: true
                matchSnippet: modelData.matchSnippet || ""
                matchMsgIndex: modelData.matchMsgIndex !== undefined ? modelData.matchMsgIndex : -1
                showFolderChip: true
                isSelected: !AiEngine.welcomeDraftActive && modelData.convId === AiEngine.activeConversationId
                onActivated: function(cid, jIdx) { AiEngine.selectConversationAndJump(cid, jIdx); sidebarWin.chatSelected(); }
                onRenamedInline: function(cid, nt) { AiEngine.renameConversation(cid, nt); }
                onOpenMenuRequested: function(anc, lx, ly) {
                    chatMenuPopover.rowForInlineRename = arCard;
                    chatMenuPopover.openForChat(anc, lx, ly, modelData);
                }
            }
        }
    }

    ChatMenuPopover {
        id: chatMenuPopover
        property var rowForInlineRename: null
        onRequestInlineRename: function(cid) {
            AiEngine.setRenamingChatId(cid);
        }
    }

    MxPopover {
        id: folderPopover
        preferredWidth: 250
        desiredContentHeight: fPopCol.implicitHeight + 6
        property string targetFolder: ""
        property bool hasDefaultAi: false

        ColumnLayout {
            id: fPopCol
            width: folderPopover.availableWidth
            spacing: 4
            MxButton {
                Layout.fillWidth: true; leftAlign: true; variant: "soft"
                text: Design.icon("chat.newChat") + "  " + I18n.t("sidebar.folderNewChat")
                onClicked: { var f = folderPopover.targetFolder; folderPopover.close(); AiEngine.startWelcomeDraft(f); sidebarWin.chatSelected(); }
            }
            MxButton {
                Layout.fillWidth: true; leftAlign: true; variant: "soft"
                text: Design.icon("chat.aiPin") + "  " + I18n.t("sidebar.folderUseActiveAi")
                onClicked: { AiEngine.setFolderPreferredModel(folderPopover.targetFolder, AiEngine.activeModelId); folderPopover.close(); }
            }
            MxButton {
                visible: folderPopover.hasDefaultAi
                Layout.fillWidth: true; leftAlign: true; variant: "ghost"
                text: Design.icon("window.close") + "  " + I18n.t("sidebar.folderClearAi")
                onClicked: { AiEngine.setFolderPreferredModel(folderPopover.targetFolder, ""); folderPopover.close(); }
            }
            MxButton {
                Layout.fillWidth: true; leftAlign: true; variant: "ghost"
                text: Design.icon("chat.rename") + "  " + I18n.t("sidebar.folderRename")
                onClicked: { foldersPanel.renamingFolderOld = folderPopover.targetFolder; folderPopover.close(); }
            }
            MxButton {
                Layout.fillWidth: true; leftAlign: true; variant: "danger"
                text: Design.icon("chat.delete") + "  " + I18n.t("sidebar.folderDissolve")
                onClicked: { AiEngine.dissolveChatFolder(folderPopover.targetFolder); folderPopover.close(); }
            }
        }
    }
}
