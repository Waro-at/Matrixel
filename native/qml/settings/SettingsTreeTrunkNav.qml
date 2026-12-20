import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

Rectangle {
    id: navRoot
    width: 286
    radius: Design.radiusCard
    color: Design.surface
    border.width: 1
    border.color: Design.border

    readonly property bool isCockpit: SettingsEngine.settingsDepth === "cockpit"

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 44
            radius: Design.radiusInput
            color: Design.cardBg
            border.width: 1
            border.color: Design.border
            RowLayout {
                anchors.fill: parent
                anchors.margins: 8
                spacing: 8
                Text { text: SettingsEngine.activeUserIcon; font.pixelSize: 18 }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1
                    Text {
                        text: SettingsEngine.greetingLine
                        color: Design.text
                        font.pixelSize: 12
                        font.bold: true
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                    Text {
                        text: "Lebenswelt: " + SettingsEngine.lifeWorld + " · Raum: " + SettingsEngine.activeWorkspaceRealm
                        color: Design.textMuted
                        font.pixelSize: 10
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                }
            }
        }

        ScrollView {
            id: trunkScroll
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

            ColumnLayout {
                width: Math.max(220, trunkScroll.availableWidth - 4)
                spacing: 5

                Repeater {
                    model: SettingsEngine.orderedBranches()
                    delegate: ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 4

                        // Dezente Gruppen-Zwischenüberschriften wie im Original-Stammbaum
                        Text {
                            visible: modelData.id === "account" || modelData.id === "users" || modelData.id === "modules"
                            text: modelData.id === "account"
                                  ? "ICH & MEINE KI"
                                  : (modelData.id === "users" ? "HAUS, NETZ & LINUX-OS" : "MODULE, KONFERENZ & HILFE")
                            color: Design.textMuted
                            font.pixelSize: 10
                            font.bold: true
                            topPadding: 6
                            leftPadding: 4
                        }

                        Rectangle {
                            id: branchBtn
                            Layout.fillWidth: true
                            implicitHeight: 50
                            radius: Design.radiusBtn
                            readonly property bool selected: SettingsEngine.activeBranch === modelData.id
                            color: selected ? Design.selectionBg : (rowHover.containsMouse ? Design.cardBg : "transparent")
                            border.width: selected ? 1.5 : 1
                            border.color: selected ? Design.accent : (rowHover.containsMouse ? Design.border : "transparent")

                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 9
                                anchors.rightMargin: 9
                                spacing: 8

                                Text { text: modelData.icon; font.pixelSize: 17 }

                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 1
                                    RowLayout {
                                        Layout.fillWidth: true
                                        spacing: 6
                                        Text {
                                            text: modelData.title
                                            color: Design.text
                                            font.pixelSize: 12
                                            font.bold: branchBtn.selected || index === 0
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                        Text {
                                            visible: navRoot.isCockpit
                                            text: modelData.hex
                                            color: Design.accent
                                            font.family: Design.fontMono
                                            font.pixelSize: 9
                                            font.bold: true
                                        }
                                    }
                                    Text {
                                        text: modelData.sub
                                        color: Design.textMuted
                                        font.pixelSize: 10
                                        elide: Text.ElideRight
                                        Layout.fillWidth: true
                                    }
                                }
                            }

                            MouseArea {
                                id: rowHover
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: SettingsEngine.activeBranch = modelData.id
                            }
                        }
                    }
                }
            }
        }
    }
}
