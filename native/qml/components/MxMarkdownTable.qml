import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

MxCard {
    id: tblCard
    property var headers: []
    property var rows: []

    role: "table"
    padding: 0
    surfaceRole: true
    implicitHeight: tblCol.implicitHeight + 2

    ColumnLayout {
        id: tblCol
        width: parent.width
        spacing: 0

        // Tabellen-Kopfzeile
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: hdrRow.implicitHeight + 14
            color: Design.selectionBg
            radius: Math.max(0, Design.radiusTable - 1)

            RowLayout {
                id: hdrRow
                anchors.fill: parent
                anchors.leftMargin: 10
                anchors.rightMargin: 10
                spacing: 8

                Repeater {
                    model: tblCard.headers
                    delegate: Text {
                        Layout.fillWidth: true
                        Layout.preferredWidth: 100
                        text: modelData
                        color: Design.accent
                        font.family: Design.fontSans
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        wrapMode: Text.WordWrap
                    }
                }
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.cardBorder }

        // Tabellen-Daten-Zeilen mit sanftem Zebra-Kontrast
        Repeater {
            model: tblCard.rows
            delegate: ColumnLayout {
                id: dataRowWrap
                required property var modelData
                required property int index
                Layout.fillWidth: true
                spacing: 0

                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: cellsRow.implicitHeight + 12
                    color: (dataRowWrap.index % 2 === 1) ? Design.surfaceElevated : "transparent"

                    RowLayout {
                        id: cellsRow
                        anchors.fill: parent
                        anchors.leftMargin: 10
                        anchors.rightMargin: 10
                        spacing: 8

                        Repeater {
                            model: dataRowWrap.modelData
                            delegate: TextEdit {
                                Layout.fillWidth: true
                                Layout.preferredWidth: 100
                                readOnly: true
                                selectByMouse: true
                                textFormat: TextEdit.MarkdownText
                                text: modelData
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                wrapMode: TextEdit.Wrap
                            }
                        }
                    }
                }

                Rectangle {
                    visible: dataRowWrap.index < tblCard.rows.length - 1
                    Layout.fillWidth: true
                    height: 1
                    color: Design.divider
                }
            }
        }
    }
}
