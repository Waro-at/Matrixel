import QtQuick
import QtQuick.Layouts
import "../components"

Rectangle {
    id: rowCard
    property var chatData: ({})
    property bool compact: false

    // Volle Kompatibilität für Einzel-Properties (ChatFoldersPanel & NativeVaultSidebar) UND chatData-Map
    property string convId: chatData.convId || chatData.id || ""
    property string titleText: chatData.title || ""
    property string folderName: chatData.folderName || ""
    property string parentId: chatData.parentId || ""
    property string timeLabel: chatData.timeLabel || chatData.updatedLabel || ""
    property int msgCount: chatData.msgCount !== undefined ? chatData.msgCount : (chatData.messageCount || 0)
    property bool pinned: Boolean(chatData.pinned)
    property bool archived: Boolean(chatData.archived)
    property string matchSnippet: chatData.matchSnippet || ""
    property int matchMsgIndex: chatData.matchMsgIndex !== undefined ? chatData.matchMsgIndex : -1
    property bool showFolderChip: true
    property bool isSelected: Boolean(chatData.active) || (!AiEngine.welcomeDraftActive && convId.length > 0 && convId === AiEngine.activeConversationId)
    property bool isStreaming: convId.length > 0 && convId === AiEngine.streamingConversationId
    property bool isReadyDone: convId.length > 0 && convId === AiEngine.readyFinishedConvId
    property bool isRenaming: convId.length > 0 && AiEngine.renamingChatId === convId

    signal activated(string cid, int jumpIdx)
    signal pinToggled(string cid)
    signal renamedInline(string cid, string newTitle)
    signal jumpParentRequested(string pcid)
    signal openMenuRequested(Item anchorItem, var a2, var a3)

    width: parent ? parent.width : 280
    implicitHeight: mainCol.implicitHeight + (compact ? 14 : 16)
    height: implicitHeight
    radius: Math.min(10, Design.radiusSm)
    color: isSelected ? Design.activeItemBg : (rowHov.hovered ? Design.btnSoftBg : "transparent")
    border.width: isSelected ? 1.5 : 0
    border.color: isSelected ? Design.activeItemBorder : "transparent"

    HoverHandler { id: rowHov }

    // Feine Trennlinie unten (verschwindet bei aktivem/gehovertem Chat)
    Rectangle {
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.leftMargin: 10
        anchors.rightMargin: 10
        height: 1
        visible: !rowCard.isSelected && !rowHov.hovered
        color: Design.withAlpha(Design.divider, 0.55)
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.PointingHandCursor
        onClicked: function(mouse) {
            if (mouse.button === Qt.RightButton) {
                rowCard.openMenuRequested(moreBtn, rowCard.chatData.id ? rowCard.chatData : { id: rowCard.convId, convId: rowCard.convId, title: rowCard.titleText, pinned: rowCard.pinned, archived: rowCard.archived }, mouse.y)
            } else {
                if (rowCard.matchMsgIndex >= 0) AiEngine.selectConversationAndJump(rowCard.convId, rowCard.matchMsgIndex)
                else AiEngine.selectConversation(rowCard.convId)
                rowCard.activated(rowCard.convId, rowCard.matchMsgIndex)
            }
        }
    }

    ColumnLayout {
        id: mainCol
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        anchors.leftMargin: 10
        anchors.rightMargin: 8
        spacing: 3

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Rectangle {
                visible: rowCard.isStreaming || rowCard.isReadyDone
                width: 7; height: 7; radius: 4
                color: rowCard.isStreaming ? Design.accent : Design.emerald
            }

            MxInput {
                visible: rowCard.isRenaming
                Layout.fillWidth: true
                text: rowCard.titleText
                onAccepted: {
                    AiEngine.renameConversation(rowCard.convId, text)
                    rowCard.renamedInline(rowCard.convId, text)
                }
            }

            Text {
                visible: !rowCard.isRenaming
                Layout.fillWidth: true
                text: rowCard.titleText.length > 0 ? rowCard.titleText : "Neues Gespräch"
                color: rowCard.isSelected ? Design.activeItemFg : Design.textPrimary
                font.pixelSize: 13
                font.weight: rowCard.isSelected ? Font.DemiBold : Font.Medium
                elide: Text.ElideRight
            }

            // Feste Aktions-Spalte rechts -> 0 Springen des Titels beim Hover!
            Row {
                spacing: 2
                opacity: (rowHov.hovered || rowCard.pinned || rowCard.isSelected) ? 1.0 : 0.0
                Behavior on opacity { NumberAnimation { duration: 110 } }

                Rectangle {
                    width: 22; height: 22; radius: 6
                    color: pinMa.containsMouse ? Design.accentSoft : "transparent"
                    MxVectorIcon {
                        anchors.centerIn: parent
                        width: 13; height: 13
                        shape: "pin"
                        strokeColor: rowCard.pinned ? Design.starColor : Design.textMuted
                    }
                    MouseArea {
                        id: pinMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onClicked: { AiEngine.togglePinConversation(rowCard.convId); rowCard.pinToggled(rowCard.convId) }
                    }
                }
                Rectangle {
                    id: moreBtn
                    width: 22; height: 22; radius: 6
                    color: moreMa.containsMouse ? Design.accentSoft : "transparent"
                    MxVectorIcon {
                        anchors.centerIn: parent
                        width: 13; height: 13
                        shape: "dots"
                        strokeColor: Design.textMuted
                    }
                    MouseArea {
                        id: moreMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onClicked: function(m) {
                            var obj = rowCard.chatData && rowCard.chatData.id ? rowCard.chatData : { id: rowCard.convId, convId: rowCard.convId, title: rowCard.titleText, pinned: rowCard.pinned, archived: rowCard.archived }
                            rowCard.openMenuRequested(moreBtn, obj, m.y)
                        }
                    }
                }
            }
        }

        // Ruhige Meta-Zeile: links optional Ordner/Abspaltung, rechts Zeilen-/Nachrichtenzahl direkt bei der Uhrzeit!
        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Text {
                visible: rowCard.showFolderChip && rowCard.folderName.length > 0
                text: rowCard.folderName
                color: Design.textMuted
                font.pixelSize: 11
                elide: Text.ElideRight
                Layout.maximumWidth: 110
            }

            Item { Layout.fillWidth: true }

            Text {
                visible: rowCard.msgCount > 0
                text: rowCard.msgCount + " Beitr."
                color: rowCard.isSelected ? Design.withAlpha(Design.activeItemFg, 0.78) : Design.textMuted
                font.pixelSize: 10
            }

            Text {
                visible: rowCard.msgCount > 0 && rowCard.timeLabel.length > 0
                text: "·"
                color: Design.textMuted
                font.pixelSize: 10
            }

            Text {
                visible: rowCard.timeLabel.length > 0
                text: rowCard.timeLabel
                color: rowCard.isSelected ? Design.withAlpha(Design.activeItemFg, 0.82) : Design.textMuted
                font.pixelSize: 10
            }
        }

        Text {
            visible: rowCard.matchSnippet.length > 0
            Layout.fillWidth: true
            text: (rowCard.matchMsgIndex >= 0 ? ("#" + (rowCard.matchMsgIndex + 1) + " ") : "") + rowCard.matchSnippet
            color: Design.accent
            font.pixelSize: 11
            elide: Text.ElideRight
        }
    }
}
