import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

Flickable {
    id: foldersFlick
    contentWidth: width
    contentHeight: foldersCol.implicitHeight + 12
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

    property bool addingFolder: false
    property string renamingFolderOld: ""

    signal chatActivated()
    signal openChatPopoverRequested(var rowCard, Item anchor, real lx, real ly, var chatData)
    signal openFolderPopoverRequested(string folderName, bool hasAi, Item anchor, real lx, real ly)

    ColumnLayout {
        id: foldersCol
        width: foldersFlick.width
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 4
            Text {
                text: I18n.t("sidebar.foldersHeader")
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 9
                font.weight: Font.Medium
                Layout.fillWidth: true
            }
            MxButton {
                compact: true
                variant: "ghost"
                text: I18n.t("sidebar.newFolderBtn")
                onClicked: {
                    foldersFlick.addingFolder = !foldersFlick.addingFolder;
                    if (foldersFlick.addingFolder) addFolderField.forceActiveFocus();
                }
            }
        }

        RowLayout {
            visible: foldersFlick.addingFolder
            Layout.fillWidth: true
            spacing: 4
            MxInput {
                id: addFolderField
                Layout.fillWidth: true
                placeholderText: I18n.t("sidebar.newFolderPlaceholder")
                onAccepted: {
                    if (text.trim().length > 0) {
                        AiEngine.createChatFolder(text.trim());
                        text = "";
                        foldersFlick.addingFolder = false;
                    }
                }
            }
            MxButton {
                compact: true
                variant: "primary"
                text: I18n.t("sidebar.ok")
                onClicked: {
                    if (addFolderField.text.trim().length > 0) {
                        AiEngine.createChatFolder(addFolderField.text.trim());
                        addFolderField.text = "";
                        foldersFlick.addingFolder = false;
                    }
                }
            }
        }

        Repeater {
            model: AiEngine.folderTree
            delegate: ColumnLayout {
                id: folderBlock
                Layout.fillWidth: true
                spacing: 2
                readonly property var fData: modelData

                Rectangle {
                    id: folderHdr
                    Layout.fillWidth: true
                    height: 30
                    radius: Design.radiusTable
                    color: fHdrMa.containsMouse ? Design.accentSoft : Design.btnSoftBg
                    border.width: 1
                    border.color: Design.cardBorder

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 8
                        anchors.rightMargin: 6
                        spacing: 6

                        Text { text: folderBlock.fData.expanded ? "▾" : "▸"; color: Design.textMuted; font.pixelSize: 11 }
                        Text {
                            text: folderBlock.fData.expanded ? Design.icon("chat.folderOpen") : Design.icon("chat.folderClosed")
                            font.pixelSize: 13
                        }

                        Text {
                            visible: foldersFlick.renamingFolderOld !== folderBlock.fData.name
                            text: folderBlock.fData.name
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }

                        TextField {
                            visible: foldersFlick.renamingFolderOld === folderBlock.fData.name
                            Layout.fillWidth: true
                            Layout.preferredHeight: 22
                            text: folderBlock.fData.name
                            color: Design.inputFg
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            onAccepted: {
                                if (text.trim().length > 0) AiEngine.renameChatFolder(folderBlock.fData.name, text.trim());
                                foldersFlick.renamingFolderOld = "";
                            }
                            Keys.onEscapePressed: foldersFlick.renamingFolderOld = ""
                        }

                        Text {
                            visible: (folderBlock.fData.defaultModelId || "").length > 0
                            text: Design.icon("chat.aiPin")
                            font.pixelSize: 11
                        }

                        Rectangle {
                            radius: Design.radiusTable
                            color: Design.badgeBg
                            implicitWidth: fCnt.implicitWidth + 8
                            implicitHeight: 16
                            Text {
                                id: fCnt
                                anchors.centerIn: parent
                                text: String(folderBlock.fData.count || 0)
                                color: Design.badgeFg
                                font.pixelSize: 9
                                font.weight: Font.Medium
                            }
                        }

                        Rectangle {
                            width: 20; height: 20; radius: Math.min(10, Design.radiusControl); z: 3
                            color: fAddMa.containsMouse ? Design.activeItemBg : "transparent"
                            Text {
                                anchors.centerIn: parent
                                text: Design.icon("chat.newChat")
                                color: Design.accent
                                font.pixelSize: 12
                                font.weight: Font.Medium
                            }
                            MouseArea {
                                id: fAddMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    AiEngine.startWelcomeDraft(folderBlock.fData.name);
                                    foldersFlick.chatActivated();
                                }
                            }
                        }
                    }

                    MouseArea {
                        id: fHdrMa
                        anchors.fill: parent
                        anchors.rightMargin: 28
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        cursorShape: Qt.PointingHandCursor
                        onClicked: function(mouse) {
                            if (mouse.button === Qt.RightButton) {
                                foldersFlick.openFolderPopoverRequested(
                                    folderBlock.fData.name,
                                    (folderBlock.fData.defaultModelId || "").length > 0,
                                    folderHdr, mouse.x, mouse.y
                                );
                            } else {
                                AiEngine.toggleChatFolderExpanded(folderBlock.fData.name);
                            }
                        }
                        onDoubleClicked: foldersFlick.renamingFolderOld = folderBlock.fData.name
                    }
                }

                RowLayout {
                    visible: !!folderBlock.fData.expanded && (folderBlock.fData.chats || []).length > 0
                    Layout.fillWidth: true
                    spacing: 6

                    Rectangle {
                        Layout.leftMargin: 14
                        Layout.fillHeight: true
                        width: 1.5
                        radius: Math.min(1, Design.radiusTrack)
                        color: Design.treeLineColor
                    }

                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 2

                        Repeater {
                            model: folderBlock.fData.chats || []
                            delegate: ChatRowCard {
                                id: fChatCard
                                Layout.fillWidth: true
                                convId: modelData.convId
                                titleText: modelData.title
                                folderName: modelData.folderName
                                parentId: modelData.parentId || ""
                                timeLabel: modelData.timeLabel
                                msgCount: modelData.msgCount
                                pinned: modelData.pinned
                                archived: false
                                matchSnippet: modelData.matchSnippet || ""
                                matchMsgIndex: modelData.matchMsgIndex !== undefined ? modelData.matchMsgIndex : -1
                                showFolderChip: false
                                isSelected: !AiEngine.welcomeDraftActive && modelData.convId === AiEngine.activeConversationId
                                isStreaming: modelData.convId === AiEngine.streamingConversationId
                                isReadyDone: modelData.convId === AiEngine.readyFinishedConvId
                                onActivated: function(cid, jIdx) { AiEngine.selectConversationAndJump(cid, jIdx); foldersFlick.chatActivated(); }
                                onPinToggled: function(cid) { AiEngine.togglePinConversation(cid); }
                                onRenamedInline: function(cid, nt) { AiEngine.renameConversation(cid, nt); }
                                onJumpParentRequested: function(pcid) { AiEngine.selectConversation(pcid); foldersFlick.chatActivated(); }
                                onOpenMenuRequested: function(anc, lx, ly) {
                                    foldersFlick.openChatPopoverRequested(fChatCard, anc, lx, ly, modelData);
                                }
                            }
                        }
                    }
                }
            }
        }

        Text {
            visible: AiEngine.unfiledChats.length > 0
            Layout.topMargin: 6
            Layout.leftMargin: 4
            text: I18n.t("sidebar.unfiledHeader") + " (" + AiEngine.unfiledChats.length + ")"
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 9
            font.weight: Font.Medium
        }

        Repeater {
            model: AiEngine.unfiledChats
            delegate: ChatRowCard {
                id: ufCard
                Layout.fillWidth: true
                convId: modelData.convId
                titleText: modelData.title
                folderName: ""
                parentId: modelData.parentId || ""
                timeLabel: modelData.timeLabel
                msgCount: modelData.msgCount
                pinned: modelData.pinned
                archived: false
                matchSnippet: modelData.matchSnippet || ""
                matchMsgIndex: modelData.matchMsgIndex !== undefined ? modelData.matchMsgIndex : -1
                showFolderChip: false
                isSelected: !AiEngine.welcomeDraftActive && modelData.convId === AiEngine.activeConversationId
                isStreaming: modelData.convId === AiEngine.streamingConversationId
                isReadyDone: modelData.convId === AiEngine.readyFinishedConvId
                onActivated: function(cid, jIdx) { AiEngine.selectConversationAndJump(cid, jIdx); foldersFlick.chatActivated(); }
                onPinToggled: function(cid) { AiEngine.togglePinConversation(cid); }
                onRenamedInline: function(cid, nt) { AiEngine.renameConversation(cid, nt); }
                onJumpParentRequested: function(pcid) { AiEngine.selectConversation(pcid); foldersFlick.chatActivated(); }
                onOpenMenuRequested: function(anc, lx, ly) {
                    foldersFlick.openChatPopoverRequested(ufCard, anc, lx, ly, modelData);
                }
            }
        }
    }
}
