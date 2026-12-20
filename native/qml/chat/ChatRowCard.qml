import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

Rectangle {
    id: card
    property string convId: ""
    property string titleText: ""
    property string folderName: ""
    property string parentId: ""
    property string timeLabel: ""
    property int msgCount: 0
    property bool pinned: false
    property bool archived: false
    property string matchSnippet: ""
    property int matchMsgIndex: -1
    property bool showFolderChip: true
    property bool isSelected: false
    property bool isStreaming: false
    property bool isReadyDone: false

    signal activated(string cid, int jumpIndex)
    signal pinToggled(string cid)
    signal renamedInline(string cid, string newTitle)
    signal openMenuRequested(Item anchorItem, real lx, real ly)
    signal jumpParentRequested(string parentCid)

    property bool editingInline: false
    function startInlineRename() {
        renameField.text = card.titleText;
        card.editingInline = true;
        renameField.forceActiveFocus();
        renameField.selectAll();
    }

    implicitHeight: cardCol.implicitHeight + 12
    radius: Design.radiusSm
    color: card.isSelected
           ? Design.activeItemBg
           : (rowHover.hovered ? Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.08) : "transparent")
    border.width: card.isSelected ? 1 : 0
    border.color: card.isSelected ? Design.activeItemBorder : "transparent"

    HoverHandler { id: rowHover }

    // Dezenter aktiver Akzentstreifen links
    Rectangle {
        visible: card.isSelected
        width: 3
        height: Math.max(14, parent.height - 12)
        radius: 2
        anchors.left: parent.left
        anchors.leftMargin: 2
        anchors.verticalCenter: parent.verticalCenter
        color: Design.accent
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.PointingHandCursor
        onClicked: function(mouse) {
            if (card.editingInline) return;
            if (mouse.button === Qt.RightButton) {
                card.openMenuRequested(card, mouse.x, mouse.y);
            } else {
                card.activated(card.convId, card.matchMsgIndex);
            }
        }
        onDoubleClicked: function(mouse) {
            if (mouse.button === Qt.LeftButton) card.startInlineRename();
        }
    }

    ColumnLayout {
        id: cardCol
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.leftMargin: 10
        anchors.rightMargin: 7
        anchors.topMargin: 6
        spacing: 3

        RowLayout {
            Layout.fillWidth: true
            spacing: 5

            // Live-Puls (⚡) oder Fertig-Haken (✓) oder Pin (📌)
            Text {
                visible: card.isStreaming || card.isReadyDone || card.pinned
                text: card.isStreaming ? Design.icon("chat.pulse")
                      : (card.isReadyDone ? Design.icon("chat.ready") : Design.icon("chat.pin"))
                color: (card.isStreaming || card.isReadyDone) ? Design.accent : Design.textMuted
                font.pixelSize: 11
            }

            Text {
                visible: !card.editingInline
                text: card.titleText
                color: card.isSelected ? Design.activeItemFg : Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 12
                font.bold: card.isSelected
                elide: Text.ElideRight
                Layout.fillWidth: true
            }

            TextField {
                id: renameField
                visible: card.editingInline
                Layout.fillWidth: true
                Layout.preferredHeight: 22
                font.family: Design.fontSans
                font.pixelSize: 12
                color: Design.inputFg
                selectByMouse: true
                background: Rectangle {
                    radius: 5
                    color: Design.inputBg
                    border.width: 1
                    border.color: Design.accent
                }
                onAccepted: {
                    card.editingInline = false;
                    if (text.trim().length > 0 && text.trim() !== card.titleText) {
                        card.renamedInline(card.convId, text.trim());
                    }
                }
                Keys.onEscapePressed: card.editingInline = false
                onActiveFocusChanged: if (!activeFocus && card.editingInline) card.editingInline = false
            }

            // Hover-Schnellknöpfe: 📌 & ⋮
            RowLayout {
                visible: !card.editingInline && (rowHover.hovered || card.isSelected)
                spacing: 2

                Rectangle {
                    width: 20; height: 20; radius: 5
                    color: pinMa.containsMouse ? Design.btnSoftBg : "transparent"
                    visible: !card.archived
                    Text {
                        anchors.centerIn: parent
                        text: Design.icon("chat.pin")
                        font.pixelSize: 10
                        opacity: card.pinned ? 1.0 : 0.55
                    }
                    MouseArea {
                        id: pinMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: card.pinToggled(card.convId)
                    }
                }

                Rectangle {
                    id: moreBtn
                    width: 20; height: 20; radius: 5
                    color: moreMa.containsMouse ? Design.btnSoftBg : "transparent"
                    Text {
                        anchors.centerIn: parent
                        text: Design.icon("chat.more")
                        color: Design.textSecondary
                        font.pixelSize: 13
                        font.bold: true
                    }
                    MouseArea {
                        id: moreMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: card.openMenuRequested(moreBtn, 0, moreBtn.height)
                    }
                }
            }
        }

        // Untere ruhige Metazeile: Nachrichtenanzahl · Ordner-Chip · Zweig · Zeit
        RowLayout {
            Layout.fillWidth: true
            spacing: 5

            Rectangle {
                visible: card.msgCount > 0
                radius: 4
                color: Design.badgeBg
                implicitWidth: cntLbl.implicitWidth + 8
                implicitHeight: 15
                Text {
                    id: cntLbl
                    anchors.centerIn: parent
                    text: String(card.msgCount)
                    color: Design.badgeFg
                    font.family: Design.fontSans
                    font.pixelSize: 9
                    font.bold: true
                }
            }

            Rectangle {
                visible: card.showFolderChip && card.folderName.length > 0
                radius: 4
                color: Design.badgeBg
                implicitWidth: Math.min(112, fldLbl.implicitWidth + 8)
                implicitHeight: 15
                Text {
                    id: fldLbl
                    anchors.centerIn: parent
                    width: Math.min(104, implicitWidth)
                    text: Design.icon("chat.folderClosed") + " " + card.folderName
                    color: Design.badgeFg
                    font.family: Design.fontSans
                    font.pixelSize: 9
                    elide: Text.ElideRight
                }
            }

            Rectangle {
                visible: card.parentId.length > 0
                radius: 4
                color: Design.badgeBg
                implicitWidth: brLbl.implicitWidth + 8
                implicitHeight: 15
                Text {
                    id: brLbl
                    anchors.centerIn: parent
                    text: "↳ " + I18n.t("sidebar.branchBadge")
                    color: Design.accent
                    font.family: Design.fontSans
                    font.pixelSize: 9
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: card.jumpParentRequested(card.parentId)
                }
            }

            Item { Layout.fillWidth: true }

            Text {
                text: card.timeLabel
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 10
            }
        }

        // Volltext-Suchtreffer-Zeile mit direkter Nachrichtennummer (#Nr)
        Rectangle {
            visible: card.matchSnippet.length > 0
            Layout.fillWidth: true
            radius: 5
            color: Design.badgeBg
            implicitHeight: snipLbl.implicitHeight + 6

            Text {
                id: snipLbl
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: 6
                anchors.rightMargin: 6
                text: (card.matchMsgIndex >= 0 ? ("#" + (card.matchMsgIndex + 1) + " · ") : "") + card.matchSnippet
                color: Design.accent
                font.family: Design.fontSans
                font.pixelSize: 10
                elide: Text.ElideRight
            }
        }
    }
}
