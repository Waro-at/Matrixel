import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: root
    spacing: 14
    signal openMemoryInspectorRequested()
    property string mountLabel: ""
    property string mountPath: ""
    property string mountType: "local"

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            Text { text: "🔒 KI-Grundregel für deine Heimat-Dateien"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium }
            RowLayout {
                Layout.fillWidth: true; spacing: 10
                MxButton {
                    Layout.fillWidth: true
                    label: "🌿 Gemüsegarten (Frei außer 🔒 Privat & Schloss)"
                    variant: SettingsEngine.aiDefaultPolicy === "garden" ? "primary" : "secondary"
                    onClicked: SettingsEngine.setAiDefaultPolicy("garden")
                }
                MxButton {
                    Layout.fillWidth: true
                    label: "🛡️ Zero-Trust (Alles für KI gesperrt außer Freigabe)"
                    variant: SettingsEngine.aiDefaultPolicy === "zerotrust" ? "primary" : "secondary"
                    onClicked: SettingsEngine.setAiDefaultPolicy("zerotrust")
                }
            }
            Text { text: "Zimmer-Schlösser (physisch auf C++20-Ebene vor KI-Lesen geschützt):"; color: Design.textMuted; font.pixelSize: 12 }
            Flow {
                Layout.fillWidth: true; spacing: 8
                Repeater {
                    model: SettingsEngine.linuxRooms
                    delegate: MxButton {
                        readonly property bool locked: modelData.aiLocked === true
                        label: (locked ? "🔒 " : "🔓 ") + (modelData.title || modelData.name || "Raum")
                        variant: locked ? "danger" : "secondary"
                        onClicked: SettingsEngine.toggleRoomAiLock(modelData.name || modelData.title)
                    }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "💿 Wechselmedien & Zusatz-Mounts (udisksctl / SSHFS)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "🔄 Laufwerke scannen"; variant: "secondary"; onClicked: SettingsEngine.refreshRoomsAndKeys() }
            }
            Repeater {
                model: []
                delegate: Rectangle {
                    Layout.fillWidth: true; implicitHeight: 38; radius: Design.radiusBtn; color: Design.surfaceElevated; border.width: 1; border.color: Design.border
                    RowLayout {
                        anchors.fill: parent; anchors.margins: 6; spacing: 8
                        Text { text: "🔌 " + (modelData.name || "") + " (" + (modelData.size || "") + ") · " + (modelData.mountpoint || "nicht eingehängt"); color: Design.text; font.pixelSize: 12; Layout.fillWidth: true }
                        MxButton {
                            label: (modelData.mountpoint && modelData.mountpoint.length > 0) ? "Auswerfen" : "Einhängen"
                            variant: "secondary"
                            onClicked: (modelData.mountpoint && modelData.mountpoint.length > 0) ? SettingsEngine.unmountDrive(modelData.device) : SettingsEngine.mountDrive(modelData.device)
                        }
                    }
                }
            }
            Repeater {
                model: SettingsEngine.extraMounts
                delegate: RowLayout {
                    Layout.fillWidth: true; spacing: 8
                    Text { text: "📂 " + (modelData.label || "") + " → " + (modelData.path || "") + " [" + (modelData.type || "local") + "]"; color: Design.text; font.pixelSize: 12; Layout.fillWidth: true }
                    MxButton { label: "✕"; variant: "danger"; onClicked: SettingsEngine.removeExtraMount(modelData.path) }
                }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput { Layout.preferredWidth: 150; text: root.mountLabel; placeholderText: "Bezeichnung"; onTextEdited: root.mountLabel = text }
                MxInput { Layout.fillWidth: true; text: root.mountPath; placeholderText: "/mnt/nas oder user@host:/pfad"; onTextEdited: root.mountPath = text }
                MxSelect {
                    Layout.preferredWidth: 110
                    model: ["local", "sshfs", "smb"]
                    currentIndex: ["local", "sshfs", "smb"].indexOf(root.mountType)
                    onActivated: function(i) { root.mountType = ["local", "sshfs", "smb"][i] }
                }
                MxButton {
                    label: "➕ Mount"
                    variant: "secondary"
                    onClicked: {
                        if (root.mountLabel.trim().length > 0 && root.mountPath.trim().length > 0) {
                            SettingsEngine.addExtraMount(root.mountLabel.trim(), root.mountPath.trim(), true)
                            root.mountLabel = ""; root.mountPath = ""
                        }
                    }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 8
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🧠 Über-Gedächtnis-Datenbank (Ebene 3 · " + Vault.knowledgeCount + " Wissens-Karten)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "🧠 Gedächtnis-Inspektor öffnen"; variant: "primary"; onClicked: root.openMemoryInspectorRequested() }
            }
            Text {
                text: "Speichert dauerhafte System-Fakten in ~/Matrixel-Tresor/ueber-gedaechtnis-db.json (1-Zeilen-Essenzen im Prompt, Volltext per lookup_knowledge)."
                color: Design.textMuted; font.pixelSize: 12; wrapMode: Text.WordWrap; Layout.fillWidth: true
            }
        }
    }
}
