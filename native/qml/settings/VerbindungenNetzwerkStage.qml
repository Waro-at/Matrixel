import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: root
    spacing: 14
    property string pairInput: ""
    property string wolLabel: ""
    property string wolMac: ""
    property string wolIp: ""

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                Text { text: "🍓 1-TB-Raspberry-Pi Heim-Sync & Tailscale-Fallback"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton {
                    label: NotesSync.syncPaused ? "⏸ Auto-Sync PAUSIERT (Einschalten)" : "▶ Auto-Sync AKTIV (Pausieren)"
                    variant: NotesSync.syncPaused ? "secondary" : "primary"
                    onClicked: NotesSync.syncPaused = !NotesSync.syncPaused
                }
                MxButton {
                    label: NotesSync.syncIntervalSec <= 30 ? "⏱ 30 s" : (NotesSync.syncIntervalSec <= 60 ? "⏱ 60 s" : "⏱ 5 Min")
                    variant: "secondary"
                    onClicked: NotesSync.syncIntervalSec = (NotesSync.syncIntervalSec <= 30 ? 60 : (NotesSync.syncIntervalSec <= 60 ? 300 : 30))
                }
                MxButton { label: "📡 Dual-Ping"; variant: "secondary"; onClicked: SettingsEngine.pingHeimServers() }
                MxButton { label: "🔄 Einmal-Sync"; variant: "primary"; onClicked: NotesSync.probeAndFetchPiConversations() }
            }
            Text {
                visible: SettingsEngine.statusBanner.length > 0
                text: SettingsEngine.statusBanner
                color: Design.accent; font.pixelSize: 12; font.weight: Font.Medium; wrapMode: Text.WordWrap; Layout.fillWidth: true
            }
            GridLayout {
                Layout.fillWidth: true; columns: 2; columnSpacing: 10; rowSpacing: 8
                Text { text: "Feld 1 · Heim-LAN URL:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; text: SettingsEngine.piLanUrl; placeholderText: "http://192.168.0.145:3000"; onEditingFinished: SettingsEngine.setPiLanUrl(text) }
                Text { text: "Feld 2 · Tailscale-Fallback:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; text: SettingsEngine.piTailscaleUrl; placeholderText: "http://100.122.208.56:3000"; onEditingFinished: SettingsEngine.setPiTailscaleUrl(text) }
                Text { text: "Sync-Modus: 🔒 Benutzer-SQLite v3 (matrixel-chats.sqlite)"; color: Design.textMuted; font.pixelSize: 12 }
                CheckBox {
                    text: "Echtzeit-SSE (/api/home-sync/events)"
                    checked: SettingsEngine.syncAutoSse
                    onToggled: SettingsEngine.setSyncAutoSse(checked)
                    palette.windowText: Design.text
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
                Text { text: "🔗 1-Klick Haus-Kopplungscode (MX-HAUS-1:…)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "✨ Code erzeugen & kopieren"; variant: "primary"; onClicked: SettingsEngine.generateHouseCouplingCode() }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput { Layout.fillWidth: true; text: root.pairInput; placeholderText: "MX-HAUS-1:… hier einfügen zum Koppeln"; onTextEdited: root.pairInput = text }
                MxButton { label: "Übernehmen"; variant: "secondary"; onClicked: { if (SettingsEngine.applyHouseCouplingCode(root.pairInput)) root.pairInput = "" } }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            Text { text: "⚡ Multi-PC Wake-on-LAN (Direkt-UDP + 1-TB-Pi Relay /api/wake-pc)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium }
            Repeater {
                model: SettingsEngine.wakeOnLanDevices
                delegate: Rectangle {
                    Layout.fillWidth: true; implicitHeight: wRow.implicitHeight + 14
                    radius: Design.radiusBtn; color: Design.surfaceElevated; border.width: 1; border.color: Design.border
                    RowLayout {
                        id: wRow; anchors.fill: parent; anchors.margins: 7; spacing: 10
                        Text { text: "🖥️ " + (modelData.label || modelData.id); color: Design.text; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                        Text { text: (modelData.mac || "") + (modelData.ip ? (" · " + modelData.ip) : ""); color: Design.textMuted; font.pixelSize: 12; font.family: "monospace" }
                        MxButton { label: "⚡ Aufwecken"; variant: "primary"; onClicked: SettingsEngine.wakeDeviceNow(modelData.id) }
                        MxButton { label: "✕"; variant: "danger"; onClicked: SettingsEngine.removeWakeDevice(modelData.id) }
                    }
                }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput { Layout.fillWidth: true; text: root.wolLabel; placeholderText: "Gerätename (z. B. Wohnzimmer-PC)"; onTextEdited: root.wolLabel = text }
                MxInput { Layout.preferredWidth: 170; text: root.wolMac; placeholderText: "AA:BB:CC:DD:EE:FF"; onTextEdited: root.wolMac = text }
                MxInput { Layout.preferredWidth: 140; text: root.wolIp; placeholderText: "IP (optional)"; onTextEdited: root.wolIp = text }
                MxButton {
                    label: "➕ PC"
                    variant: "secondary"
                    onClicked: {
                        if (root.wolLabel.trim().length > 0 && root.wolMac.trim().length > 0) {
                            SettingsEngine.saveWakeDevice("", root.wolLabel.trim(), root.wolMac.trim(), root.wolIp.trim())
                            root.wolLabel = ""; root.wolMac = ""; root.wolIp = ""
                        }
                    }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        visible: SettingsEngine.settingsDepth === "cockpit"
        ColumnLayout {
            width: parent.width; spacing: 8
            Text { text: "🛰️ Experten: SSH-Brücke & Optionaler Cloud-Relay (Supabase)"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium }
            GridLayout {
                Layout.fillWidth: true; columns: 2; columnSpacing: 10; rowSpacing: 8
                Text { text: "Pi SSH-Ziel:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; text: SettingsEngine.sshTarget; placeholderText: "matrixel@192.168.0.145"; onEditingFinished: SettingsEngine.setSshTarget(text) }
                Text { text: "Supabase URL:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; text: SettingsEngine.supabaseUrl; placeholderText: "https://….supabase.co"; onEditingFinished: SettingsEngine.setSupabaseUrl(text) }
                Text { text: "Supabase Anon-Key:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput { Layout.fillWidth: true; echoMode: TextInput.Password; text: SettingsEngine.supabaseMaskedKey; placeholderText: "eyJ…"; onEditingFinished: SettingsEngine.saveSupabaseSecret(text) }
            }
            CheckBox {
                text: "Optionalen externen Cloud-Sync aktivieren"
                checked: (SettingsEngine.networkMode === "cloud")
                onToggled: SettingsEngine.setNetworkMode(checked ? "cloud" : "heim")
                palette.windowText: Design.text
            }
        }
    }
}
