import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: vkRoot
    visible: OsTools.virtualKeyboardVisible
    x: parent ? Math.round((parent.width - width) / 2) : 40
    y: parent ? (parent.height - height - 12) : 400
    width: Math.min((parent ? parent.width : 800) - 40, 820)
    height: 218
    z: 940
    radius: Design.radiusCard
    color: Design.surface
    border.color: Design.accent
    border.width: 1

    property bool upper: false

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            Text { text: "⌨️ Wohnzimmer-Sofa-Bildschirmtastatur (DE/AT)"; color: Design.textMuted; font.pixelSize: 11; font.weight: Font.Medium }
            Item { Layout.fillWidth: true }
            MxButton { compact: true; text: vkRoot.upper ? "⇧ GROSS" : "⇧ klein"; onClicked: vkRoot.upper = !vkRoot.upper }
            MxIconButton { iconText: "✕"; tooltipText: "Tastatur ausblenden"; onClicked: OsTools.virtualKeyboardVisible = false }
        }

        Repeater {
            model: [
                ["q","w","e","r","t","z","u","i","o","p","ü","⌫"],
                ["a","s","d","f","g","h","j","k","l","ö","ä","⏎"],
                ["y","x","c","v","b","n","m",",",".","-","?","!"]
            ]
            delegate: RowLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 5
                Repeater {
                    model: modelData
                    delegate: MxButton {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        text: (modelData === "⌫" || modelData === "⏎") ? modelData : (vkRoot.upper ? modelData.toUpperCase() : modelData)
                        onClicked: {
                            if (modelData === "⌫") OsTools.sendVirtualKey("BACKSPACE");
                            else if (modelData === "⏎") OsTools.sendVirtualKey("ENTER");
                            else OsTools.sendVirtualKey(vkRoot.upper ? modelData.toUpperCase() : modelData);
                        }
                    }
                }
            }
        }

        MxButton {
            Layout.fillWidth: true
            implicitHeight: 32
            text: "␣ Leertaste"
            onClicked: OsTools.sendVirtualKey("SPACE")
        }
    }
}
