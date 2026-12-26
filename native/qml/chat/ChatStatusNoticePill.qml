import QtQuick
import QtQuick.Layouts
import "../components"

Item {
    id: pillRoot
    property string noticeText: ""
    property string noticeKind: "notice"

    implicitHeight: pillBox.implicitHeight + 4

    Rectangle {
        id: pillBox
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(pillRoot.width * 0.86, row.implicitWidth + 22)
        implicitHeight: Math.max(24, row.implicitHeight + 8)
        radius: 12
        color: Design.withAlpha(Design.surfaceElevated, 0.72)
        border.width: 1
        border.color: Design.divider

        RowLayout {
            id: row
            anchors.centerIn: parent
            width: Math.min(parent.width - 18, implicitWidth)
            spacing: 6

            Text {
                text: pillRoot.noticeKind === "model_switch" ? "🔀" : "ℹ️"
                font.pixelSize: 11
            }

            Text {
                Layout.fillWidth: true
                text: pillRoot.noticeText
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
                font.bold: pillRoot.noticeKind === "model_switch"
                wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter
            }
        }
    }
}
