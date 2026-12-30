import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: root
    spacing: 14
    property string newUserName: ""
    property string newUserRole: "member"
    property string newUserEmoji: "🧑"

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "👥 OS-Benutzerkonten (os-users.json · 0600)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                Text { text: "Aktiv: " + SettingsEngine.activeUserLabel; color: Design.accent; font.pixelSize: 12; font.weight: Font.Medium }
            }
            Text {
                text: "Rollen: 👑 Admin · 👤 Mitglied · 🐣 Kind (startet automatisch im geschützten Kinder-Design) · 🧳 Gast (automatischer Daten-Wipe beim Abmelden)."
                color: Design.textMuted; font.pixelSize: 12; wrapMode: Text.WordWrap; Layout.fillWidth: true
            }
            Repeater {
                model: SettingsEngine.osUsers
                delegate: Rectangle {
                    Layout.fillWidth: true; implicitHeight: uRow.implicitHeight + 16
                    radius: Design.radiusBtn
                    color: modelData.id === SettingsEngine.activeUser ? Design.selectionBg : Design.surfaceElevated
                    border.width: 1
                    border.color: modelData.id === SettingsEngine.activeUser ? Design.accent : Design.border
                    RowLayout {
                        id: uRow
                        anchors.fill: parent; anchors.margins: 8; spacing: 10
                        Text { text: modelData.emoji || "👤"; font.pixelSize: 20 }
                        ColumnLayout {
                            Layout.fillWidth: true; spacing: 2
                            Text { text: (modelData.name || modelData.id) + "  [" + (modelData.role || "member") + "]"; color: Design.text; font.pixelSize: 13; font.weight: Font.Medium }
                            Text { text: "Heimat: " + (modelData.homePath || ""); color: Design.textMuted; font.pixelSize: 11; elide: Text.ElideMiddle; Layout.fillWidth: true }
                        }
                        MxButton {
                            label: modelData.id === SettingsEngine.activeUser ? "✓ Aktiv" : "Anmelden"
                            variant: modelData.id === SettingsEngine.activeUser ? "primary" : "secondary"
                            onClicked: SettingsEngine.switchUserProfile(modelData.id)
                        }
                        MxButton {
                            visible: modelData.id !== "walter" && modelData.id !== SettingsEngine.activeUser
                            label: "🗑️"
                            variant: "danger"
                            onClicked: SettingsEngine.deleteOsUser(modelData.id)
                        }
                    }
                }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput { Layout.preferredWidth: 64; text: root.newUserEmoji; placeholderText: "🧑"; onTextEdited: root.newUserEmoji = text }
                MxInput { Layout.fillWidth: true; text: root.newUserName; placeholderText: "Neuer Benutzername…"; onTextEdited: root.newUserName = text }
                MxSelect {
                    Layout.preferredWidth: 150
                    model: ["admin", "member", "child", "guest"]
                    currentIndex: ["admin", "member", "child", "guest"].indexOf(root.newUserRole)
                    onActivated: function(idx) { root.newUserRole = ["admin", "member", "child", "guest"][idx] }
                }
                MxButton {
                    label: "➕ Anlegen"
                    variant: "primary"
                    onClicked: {
                        if (root.newUserName.trim().length > 0) {
                            SettingsEngine.createOsUser(root.newUserName.trim(), root.newUserEmoji, root.newUserRole)
                            root.newUserName = ""
                        }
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
                Text { text: "🏠 Die 3 physischen Linux-Räume auf der SSD (chmod 0700 / 0770)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "🛡️ Rechte prüfen & reparieren"; variant: "primary"; onClicked: SettingsEngine.repairChmodPermissions() }
            }
            Text {
                visible: SettingsEngine.chmodStatusText.length > 0
                text: SettingsEngine.chmodStatusText
                color: Design.successFg; font.pixelSize: 12; font.weight: Font.Medium; wrapMode: Text.WordWrap; Layout.fillWidth: true
            }
            Repeater {
                model: SettingsEngine.linuxRooms
                delegate: Rectangle {
                    Layout.fillWidth: true; implicitHeight: rRow.implicitHeight + 16
                    radius: Design.radiusBtn; color: Design.surfaceElevated; border.width: 1; border.color: Design.border
                    RowLayout {
                        id: rRow
                        anchors.fill: parent; anchors.margins: 8; spacing: 10
                        Text { text: modelData.icon || "📁"; font.pixelSize: 20 }
                        ColumnLayout {
                            Layout.fillWidth: true; spacing: 2
                            Text { text: (modelData.title || "") + "  ·  Soll " + (modelData.expectedMode || "0700") + " / Ist " + (modelData.actualMode || ""); color: Design.text; font.pixelSize: 13; font.weight: Font.Medium }
                            Text { text: (modelData.path || "") + " — " + (modelData.desc || ""); color: Design.textMuted; font.pixelSize: 11; wrapMode: Text.WordWrap; Layout.fillWidth: true }
                        }
                        Text {
                            text: modelData.ok ? "✅ Sicher" : "⚠️ Prüfen"
                            color: modelData.ok ? Design.successFg : Design.warningFg
                            font.pixelSize: 12; font.weight: Font.Medium
                        }
                    }
                }
            }
        }
    }
}
