import QtQuick
import QtQuick.Layouts
import "../components"

MxCard {
    visible: ConfigEngine.airbagActive
    Layout.fillWidth: true
    tintRole: "amber"
    padding: 10

    RowLayout {
        width: parent.width
        spacing: 10

        Text {
            text: "🛟"
            font.pixelSize: 20
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 2
            Text {
                text: "Sicherheits-Airbag aktiv (" + ConfigEngine.airbagSecondsLeft + " s): " + ConfigEngine.airbagTitle
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 13
                font.weight: Font.Medium
                elide: Text.ElideRight
                Layout.fillWidth: true
            }
            Text {
                text: "Ist alles gut lesbar und bedienbar? Ohne Bestätigung stellt Matrixel den vorherigen sicheren Wert automatisch wieder her."
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }
        }

        MxButton {
            variant: "success"
            label: "✅ Dauerhaft behalten"
            onClicked: ConfigEngine.confirmAirbag()
        }

        MxButton {
            variant: "danger"
            label: "↺ Sofort zurück"
            onClicked: ConfigEngine.cancelAirbag()
        }
    }
}
