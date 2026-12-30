import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: lockRoot
    anchors.fill: parent
    visible: OsTools.appLocked
    z: 995
    color: Design.bg

    MouseArea { anchors.fill: parent }

    MxCard {
        width: 360
        implicitHeight: 220
        anchors.centerIn: parent
        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 18
            spacing: 12
            Text { Layout.alignment: Qt.AlignHCenter; text: "🔒 Matrixel App-Sperre"; color: Design.accent; font.pixelSize: 18; font.weight: Font.Medium }
            TextField {
                id: pinInput
                Layout.fillWidth: true
                echoMode: TextInput.Password
                placeholderText: "PIN / Passwort eingeben..."
                color: Design.textPrimary
                onAccepted: unlockBtn.clicked()
            }
            Text { id: errTxt; visible: false; text: "Falscher Code"; color: Design.dangerBg; font.pixelSize: 12; Layout.alignment: Qt.AlignHCenter }
            MxButton {
                id: unlockBtn
                Layout.fillWidth: true
                primary: true
                text: "🔓 Entsperren"
                onClicked: {
                    if (OsTools.unlockWithPin(pinInput.text)) { pinInput.text = ""; errTxt.visible = false; }
                    else errTxt.visible = true;
                }
            }
        }
    }
}
