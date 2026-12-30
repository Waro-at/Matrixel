import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: orchRoot
    anchors.fill: parent
    property bool embeddedInCapsule: false
    visible: embeddedInCapsule
    color: embeddedInCapsule ? Design.surface : Design.overlayBackdrop
    z: embeddedInCapsule ? 1 : 920

    property string selectedRole: "hausgeist"
    signal insertIntoChatRequested(string resultText)

    MouseArea { visible: !orchRoot.embeddedInCapsule; anchors.fill: parent; onClicked: orchRoot.visible = false }

    MxCard {
        width: orchRoot.embeddedInCapsule ? parent.width - 8 : Math.min(parent.width - 60, 760)
        height: orchRoot.embeddedInCapsule ? parent.height - 8 : Math.min(parent.height - 60, 560)
        anchors.centerIn: parent
        activeHighlight: true
        padding: 16

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            anchors.fill: parent; spacing: 10

            RowLayout {
                Layout.fillWidth: true; spacing: 8
                Text {
                    text: "🎻 Lokales 0-€-KI-Orchester & 🛡️ C++20 Datenschutz-Zöllner"
                    color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true
                }
                MxButton { compact: true; iconText: "🔄"; text: "Stimmbuch laden"; onClicked: Orchester.reloadMusicians() }
                MxButton { compact: true; variant: "danger"; text: "✕"; onClicked: orchRoot.visible = false }
            }

            MxCard {
                Layout.fillWidth: true
                tintRole: Orchester.zoellnerEnabled ? "emerald" : "none"
                padding: 10
                implicitHeight: zRow.implicitHeight + 20
                RowLayout {
                    id: zRow; width: parent.width; spacing: 10
                    ColumnLayout {
                        Layout.fillWidth: true; spacing: 2
                        Text {
                            text: "🛡️ 0-ms Lokaler C++20 Datenschutz-Zöllner (Geschützt bisher: " + Orchester.maskedTotal + ")"
                            color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
                        }
                        Text {
                            text: Orchester.lastZoellnerNote + " · Lokale Ollama-Modelle bleiben immer ungekürzt im Haus."
                            color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10; wrapMode: Text.WordWrap; Layout.fillWidth: true
                        }
                    }
                    MxButton {
                        variant: Orchester.zoellnerEnabled ? "success" : "soft"
                        text: Orchester.zoellnerEnabled ? "🛡️ Zöllner AN" : "Aus"
                        onClicked: Orchester.zoellnerEnabled = !Orchester.zoellnerEnabled
                    }
                }
            }

            Flow {
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: Orchester.musicians
                    delegate: MxButton {
                        compact: true
                        activeState: orchRoot.selectedRole === modelData.role
                        text: modelData.label + " (" + modelData.model + ")"
                        onClicked: orchRoot.selectedRole = modelData.role
                    }
                }
            }

            MxInput {
                id: scoreInput; Layout.fillWidth: true
                placeholderText: "Mini-Notenblatt an den lokalen Musiker (z.B. 'Fasse diesen Code in 5 Stichpunkten zusammen')…"
            }

            MxTextArea {
                id: rawMaterialInput; Layout.fillWidth: true
                placeholderText: "Optionaler Rohtext / Codeblock zur lokalen 0-€-Verarbeitung…"
            }

            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxButton {
                    variant: "primary"
                    enabled: !Orchester.busy && scoreInput.text.trim().length > 0
                    text: Orchester.busy ? "🎻 Spielt lokal…" : "🎻 Lokal für 0,00 € abspielen"
                    onClicked: Orchester.delegateScoreSheet(orchRoot.selectedRole, scoreInput.text, rawMaterialInput.text)
                }
                MxButton {
                    visible: Orchester.lastResult.length > 0 && !Orchester.busy
                    iconText: "📥"; text: "In Haupt-Chat übernehmen"
                    onClicked: { orchRoot.insertIntoChatRequested(Orchester.lastResult); orchRoot.visible = false; }
                }
                Item { Layout.fillWidth: true }
            }

            MxCard {
                Layout.fillWidth: true; Layout.fillHeight: true; surfaceRole: true; padding: 10
                ScrollView {
                    anchors.fill: parent; clip: true
                    TextArea {
                        readOnly: true; selectByMouse: true; wrapMode: TextEdit.Wrap
                        text: Orchester.lastResult.length > 0 ? Orchester.lastResult : "Bereit — wähle oben einen lokalen Musiker und gib ein kurzes Notenblatt ein."
                        color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; background: null
                    }
                }
            }
        }
    }
}
