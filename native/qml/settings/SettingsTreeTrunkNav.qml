import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

Rectangle {
    id: navRoot
    width: 276
    radius: Design.radiusCard
    color: Design.surface
    border.width: 1
    border.color: Design.border

    property string centerId: "settings"
    property string activeBranch: "appearance"
    signal branchClicked(string branchId)

    readonly property bool isCockpit: SettingsEngine.settingsDepth === "cockpit"
    readonly property var branchList: {
        void(ConfigEngine.revision);
        return ConfigEngine.branchesForCenter(navRoot.centerId);
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 50
            radius: Design.radiusInput
            color: Design.cardBg
            border.width: 1
            border.color: Design.border
            RowLayout {
                anchors.fill: parent
                anchors.margins: 8
                spacing: 8
                Text { text: SettingsEngine.activeUserIcon; font.pixelSize: 27 }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1
                    Text {
                        text: SettingsEngine.greetingLine
                        color: Design.textPrimary
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                    Text {
                        text: "Lebenswelt: " + SettingsEngine.lifeWorld + " · Delta: " + ConfigEngine.modifiedCount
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
                width: Math.max(210, trunkScroll.availableWidth - 4)
                spacing: 5

                Repeater {
                    model: navRoot.branchList
                    delegate: ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 4

                        readonly property string prevGroup: index > 0 ? String(navRoot.branchList[index - 1].group || "") : ""
                        readonly property bool showHeader: String(modelData.group || "") !== prevGroup

                        Text {
                            visible: showHeader
                            text: String(modelData.group || "")
                            color: Design.textMuted
                            font.pixelSize: 10
                            font.weight: Font.Medium
                            topPadding: index === 0 ? 2 : 6
                            leftPadding: 4
                        }

                        Rectangle {
                            id: branchBtn
                            Layout.fillWidth: true
                            implicitHeight: 54
                            radius: Design.radiusBtn
                            readonly property bool selected: navRoot.activeBranch === modelData.id
                            color: selected ? Design.selectionBg : (rowHover.containsMouse ? Design.cardBg : "transparent")
                            border.width: selected ? 1.5 : 1
                            border.color: selected ? Design.accent : (rowHover.containsMouse ? Design.border : "transparent")

                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 9
                                anchors.rightMargin: 9
                                spacing: 8

                                Text { text: modelData.icon; font.pixelSize: 24 }

                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 1
                                    RowLayout {
                                        Layout.fillWidth: true
                                        spacing: 6
                                        Text {
                                            text: modelData.title
                                            color: Design.textPrimary
                                            font.pixelSize: 12
                                            font.weight: (branchBtn.selected) ? Font.Medium : Font.Normal
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                        Text {
                                            visible: navRoot.isCockpit
                                            text: modelData.hex
                                            color: Design.accent
                                            font.family: Design.fontMono
                                            font.pixelSize: 9
                                            font.weight: Font.Medium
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
                                onClicked: navRoot.branchClicked(modelData.id)
                            }
                        }
                    }
                }
            }
        }
    }
}
