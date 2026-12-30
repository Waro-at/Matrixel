import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: vkbd
    visible: OsTools.virtualKeyboardVisible
    height: visible ? 208 : 0
    color: Design.glassBg
    border.color: Design.accent
    border.width: 1
    radius: Design.radiusCard

    property bool upperCase: false

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            Text {
                text: "⌨️ " + I18n.t("os.vkbd.title", "Matrixel Wohnzimmer-Bildschirmtastatur")
                color: Design.textPrimary
                font.pixelSize: 12
                font.weight: Font.Medium
                Layout.fillWidth: true
            }
            MxButton {
                text: vkbd.upperCase ? "⇧ GROSS" : "⇧ klein"
                primary: vkbd.upperCase
                onClicked: vkbd.upperCase = !vkbd.upperCase
            }
            MxButton {
                text: "✕ Einklappen"
                onClicked: OsTools.virtualKeyboardVisible = false
            }
        }

        Repeater {
            model: [
                ["1","2","3","4","5","6","7","8","9","0","ß","?"],
                ["q","w","e","r","t","z","u","i","o","p","ü","+"],
                ["a","s","d","f","g","h","j","k","l","ö","ä","#"],
                ["y","x","c","v","b","n","m",",",".","-","!"]
            ]
            delegate: RowLayout {
                Layout.fillWidth: true
                spacing: 4
                Repeater {
                    model: modelData
                    delegate: MxButton {
                        Layout.fillWidth: true
                        implicitHeight: 32
                        text: vkbd.upperCase ? modelData.toUpperCase() : modelData
                        onClicked: OsTools.sendVirtualKey(vkbd.upperCase ? modelData.toUpperCase() : modelData)
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            MxButton {
                Layout.fillWidth: true
                Layout.preferredWidth: 320
                text: "␣ " + I18n.t("os.vkbd.space", "Leertaste")
                onClicked: OsTools.sendVirtualKey("SPACE")
            }
            MxButton {
                text: "⌫ Löschen"
                onClicked: OsTools.sendVirtualKey("BACKSPACE")
            }
            MxButton {
                primary: true
                text: "⏎ Eingabe"
                onClicked: OsTools.sendVirtualKey("RETURN")
            }
        }
    }
}
