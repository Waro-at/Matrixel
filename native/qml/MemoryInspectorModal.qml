import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: memRoot
    anchors.fill: parent
    visible: false
    z: 920
    color: Qt.rgba(0, 0, 0, 0.58)

    MouseArea { anchors.fill: parent; onClicked: memRoot.visible = false }

    Rectangle {
        width: Math.min(parent.width - 60, 820)
        height: Math.min(parent.height - 60, 600)
        anchors.centerIn: parent
        radius: Design.radiusCard
        color: Design.surface
        border.color: Design.accent
        border.width: 1

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 16
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: "🧠 Matrixel Zwei-Ebenen- & Über-Gedächtnis-Inspektor"
                    color: Design.textPrimary
                    font.pixelSize: 16
                    font.weight: Font.Medium
                }
                Item { Layout.fillWidth: true }
                MxBadge { text: Vault.conversationCount + " Chats · " + Vault.knowledgeCount + " Ü-DB Karten" }
                MxIconButton { iconText: "✕"; tooltipText: "Schließen"; onClicked: memRoot.visible = false }
            }

            TextField {
                id: memSearch
                Layout.fillWidth: true
                placeholderText: "🔍 In allen 105 Über-Gedächtnis-Wissenskarten suchen..."
                color: Design.textPrimary
                background: Rectangle { radius: Design.radiusInput; color: Design.inputBg; border.color: Design.cardBorder }
                onTextChanged: Vault.knowledgeSearch = text
            }

            ListView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 6
                model: Vault.knowledgeCards
                delegate: MxCard {
                    width: ListView.view.width
                    implicitHeight: cardCol.implicitHeight + 16
                    ColumnLayout {
                        id: cardCol
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 4
                        RowLayout {
                            Layout.fillWidth: true
                            Text { text: (modelData.locked ? "🔒 " : "🧠 ") + (modelData.title || ""); color: Design.accent; font.weight: Font.Medium; font.pixelSize: 13; Layout.fillWidth: true; elide: Text.ElideRight }
                            MxBadge { text: modelData.category || "wissen" }
                        }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.summary || modelData.content || ""
                            color: Design.textPrimary
                            font.pixelSize: 12
                            wrapMode: Text.WordWrap
                        }
                    }
                }
            }
        }
    }
}
