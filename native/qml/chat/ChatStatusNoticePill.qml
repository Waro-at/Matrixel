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
        width: Math.min(pillRoot.width * 0.88, row.implicitWidth + 28)
        implicitHeight: Math.max(24, row.implicitHeight + 8)
        radius: Math.min(height * 0.5, Design.radiusChip)
        color: Design.withAlpha(Design.surfaceElevated, 0.72)
        border.width: 1
        border.color: Design.divider

        RowLayout {
            id: row
            anchors.centerIn: parent
            width: Math.min(parent.width - 20, implicitWidth)
            spacing: 8

            MxVectorIcon {
                Layout.preferredWidth: 14
                Layout.preferredHeight: 14
                width: 14
                height: 14
                shape: pillRoot.noticeKind === "model_switch" ? "🔀" : "ℹ️"
                strokeColor: pillRoot.noticeKind === "model_switch" ? Design.accent : Design.textMuted
            }

            Text {
                Layout.fillWidth: true
                text: pillRoot.noticeText
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
                font.weight: (pillRoot.noticeKind === "model_switch") ? Font.Medium : Font.Normal
                wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignLeft
            }
        }
    }
}
