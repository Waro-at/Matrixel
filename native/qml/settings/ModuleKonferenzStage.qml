import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: root
    spacing: 14
    property string activeBranch: "modules"
    signal openModelSelectorForSeat(int seatIndex, string currentModelId)

    MxCard {
        Layout.fillWidth: true
        visible: root.activeBranch === "modules"
        ColumnLayout {
            width: parent.width; spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🧩 OS-Bühnen & Steckdosen-Apps (~/Matrixel/apps/*.mxapp)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "🔄 Apps neu einlesen"; variant: "secondary"; onClicked: SettingsEngine.scanMxAppCapsules() }
            }
            Flow {
                Layout.fillWidth: true; spacing: 8
                Repeater {
                    model: [
                        { id: "atelier", label: "🎨 Bild-Atelier" },
                        { id: "sketch", label: "✏️ 4-Welten-Skizzenatelier" },
                        { id: "notes", label: "📋 Notizen & To-Do" },
                        { id: "bibliothekar", label: "📚 Haus-Bibliothekar" },
                        { id: "conference", label: "🏛️ KI-Konferenz" },
                        { id: "tools", label: "🧰 Alltags-Werkzeuge" }
                    ]
                    delegate: MxButton {
                        readonly property bool on: SettingsEngine.stageToggles[modelData.id] !== false
                        label: (on ? "✅ " : "⏸️ ") + modelData.label
                        variant: on ? "primary" : "secondary"
                        onClicked: SettingsEngine.setStageEnabled(modelData.id, !on)
                    }
                }
            }
            Repeater {
                model: SettingsEngine.mxAppCapsules
                delegate: Rectangle {
                    Layout.fillWidth: true; implicitHeight: cRow.implicitHeight + 14
                    radius: Design.radiusBtn; color: Design.surfaceElevated; border.width: 1; border.color: Design.border
                    RowLayout {
                        id: cRow; anchors.fill: parent; anchors.margins: 7; spacing: 10
                        Text { text: modelData.icon || "🔌"; font.pixelSize: 20 }
                        ColumnLayout {
                            Layout.fillWidth: true; spacing: 2
                            Text { text: (modelData.title || modelData.id) + "  ·  v" + (modelData.version || "1.0.0"); color: Design.text; font.pixelSize: 13; font.weight: Font.Medium }
                            Text { text: modelData.description || modelData.path || ""; color: Design.textMuted; font.pixelSize: 11; wrapMode: Text.WordWrap; Layout.fillWidth: true }
                        }
                        CheckBox {
                            checked: modelData.enabled !== false
                            text: checked ? "Aktiv" : "Aus"
                            onToggled: SettingsEngine.toggleMxAppCapsule(modelData.id, checked)
                            palette.windowText: Design.text
                        }
                    }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        visible: root.activeBranch === "conference"
        ColumnLayout {
            width: parent.width; spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🏛️ Multi-KI- & P2P-Konferenzraum (" + SettingsEngine.conferenceRoomCode + ")"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "🎲 Neuer Raumcode"; variant: "secondary"; onClicked: SettingsEngine.setConferenceRoomCode("MX-" + Math.floor(1000 + Math.random() * 9000)) }
            }
            GridLayout {
                Layout.fillWidth: true; columns: 2; columnSpacing: 10; rowSpacing: 8
                Text { text: "Raum-Codewort:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; text: SettingsEngine.conferencePassphrase; placeholderText: "Gemeinsames Raum-Codewort…"; onEditingFinished: SettingsEngine.setConferencePassphrase(text) }
                Text { text: "Heim/P2P-Relay:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; text: SettingsEngine.piLanUrl; placeholderText: "http://192.168.0.145:3000"; onEditingFinished: SettingsEngine.setPiLanUrl(text) }
            }
            Text { text: "Konferenz-Stühle & KI-Personas (Im Raum · Whisper · Auf @Zuruf):"; color: Design.textMuted; font.pixelSize: 12 }
            Repeater {
                model: Conference.seats
                delegate: Rectangle {
                    Layout.fillWidth: true; implicitHeight: sRow.implicitHeight + 14
                    radius: Design.radiusBtn; color: Design.surfaceElevated; border.width: 1; border.color: Design.border
                    RowLayout {
                        id: sRow; anchors.fill: parent; anchors.margins: 7; spacing: 8
                        CheckBox {
                            checked: true
                            enabled: false
                        }
                        Text { text: (modelData.emoji || "🤖") + " " + (modelData.name || ("Stuhl " + (index + 1))); color: Design.text; font.pixelSize: 13; font.weight: Font.Medium; Layout.preferredWidth: 150 }
                        MxButton {
                            Layout.fillWidth: true
                            label: "🧠 " + (modelData.modelId && modelData.modelId.length > 0 ? modelData.modelId : "Modell wählen…")
                            variant: "secondary"
                            onClicked: root.openModelSelectorForSeat(index, modelData.modelId || "")
                        }
                        MxSelect {
                            Layout.preferredWidth: 150
                            model: ["room", "whisper", "mention"]
                            currentIndex: Math.max(0, ["room", "whisper", "mention"].indexOf(modelData.mode || "room"))
                            onActivated: function(mi) {}
                        }
                    }
                }
            }
        }
    }
}
