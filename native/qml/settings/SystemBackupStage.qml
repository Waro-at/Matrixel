import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: root
    spacing: 14
    property string encPassword: ""
    property string encFilePath: SettingsEngine.heimatBasePath + "/users/" + SettingsEngine.activeUser + "/Dokumente/matrixel-settings.enc.json"
    property string chatJsonPath: SettingsEngine.heimatBasePath + "/users/" + SettingsEngine.activeUser + "/Dokumente/matrixel-chats-backup.json"
    property string pendingPowerAction: ""

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "📊 Live-Hardware & SSD-Wächter"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                MxButton { label: "🔄 Sensoren messen"; variant: "secondary"; onClicked: SystemVault.refreshHardwareTelemetry() }
            }
            GridLayout {
                Layout.fillWidth: true; columns: 4; columnSpacing: 8; rowSpacing: 8
                Rectangle { Layout.fillWidth: true; implicitHeight: 54; radius: Design.radiusBtn; color: Design.surfaceElevated; ColumnLayout { anchors.centerIn: parent; spacing: 2; Text { text: "CPU"; color: Design.textMuted; font.pixelSize: 10 } Text { text: Cockpit.gpuLabel + " · CPU " + Cockpit.cpuPercent + "%"; color: Design.text; font.pixelSize: 11; font.weight: Font.Medium; elide: Text.ElideRight } } }
                Rectangle { Layout.fillWidth: true; implicitHeight: 54; radius: Design.radiusBtn; color: Design.surfaceElevated; ColumnLayout { anchors.centerIn: parent; spacing: 2; Text { text: "KERN-TEMP"; color: Design.textMuted; font.pixelSize: 10 } Text { text: SystemVault.cpuTempC + " °C (GPU " + Cockpit.gpuTempC + " °C)"; color: Design.accent; font.pixelSize: 13; font.weight: Font.Medium } } }
                Rectangle { Layout.fillWidth: true; implicitHeight: 54; radius: Design.radiusBtn; color: Design.surfaceElevated; ColumnLayout { anchors.centerIn: parent; spacing: 2; Text { text: "ARBEITSSPEICHER"; color: Design.textMuted; font.pixelSize: 10 } Text { text: Cockpit.ramUsedGb.toFixed(1) + " / " + Cockpit.ramTotalGb.toFixed(1) + " GB"; color: Design.text; font.pixelSize: 12; font.weight: Font.Medium } } }
                Rectangle { Layout.fillWidth: true; implicitHeight: 54; radius: Design.radiusBtn; color: Design.surfaceElevated; ColumnLayout { anchors.centerIn: parent; spacing: 2; Text { text: "SSD /BOOT-GUARD"; color: Design.textMuted; font.pixelSize: 10 } Text { text: SystemVault.ssdFreeGb.toFixed(0) + " GB frei (" + SystemVault.ssdUsedPercent + "%)"; color: SystemVault.airbagReady ? Design.successFg : Design.text; font.pixelSize: 11; font.weight: Font.Medium } } }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            Text { text: "🛟 Dogfooding-Airbag & System-Steuerung (0 Datenverlust)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium }
            Text {
                text: "Der grüne Airbag sichert deinen aktuellen Stand zuerst nach ~/Matrixel-Tresor/Sicherheitskopien/vor-notfall-reset-* und stellt ~/Matrixel-Stabil wieder her."
                color: Design.textMuted; font.pixelSize: 12; wrapMode: Text.WordWrap; Layout.fillWidth: true
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxButton { label: "🛟 Auf stabile Version zurücksetzen"; variant: "primary"; onClicked: root.pendingPowerAction = "airbag" }
                MxButton { label: "🔄 Dienst neu starten"; variant: "secondary"; onClicked: root.pendingPowerAction = "service" }
                MxButton { label: "⚡ Rechner neu starten"; variant: "secondary"; onClicked: root.pendingPowerAction = "reboot" }
                MxButton { label: "⏻ Ausschalten"; variant: "danger"; onClicked: root.pendingPowerAction = "poweroff" }
            }
            Rectangle {
                visible: root.pendingPowerAction.length > 0
                Layout.fillWidth: true; implicitHeight: 46; radius: Design.radiusBtn; color: Design.selectionBg; border.width: 1; border.color: Design.warningFg
                RowLayout {
                    anchors.fill: parent; anchors.margins: 8; spacing: 10
                    Text { text: "⚠️ Sicherheits-Bestätigung für '" + root.pendingPowerAction + "' wirklich ausführen?"; color: Design.text; font.pixelSize: 12; font.weight: Font.Medium; Layout.fillWidth: true }
                    MxButton {
                        label: "Ja, jetzt ausführen"
                        variant: "danger"
                        onClicked: {
                            if (root.pendingPowerAction === "airbag") SystemVault.triggerEmergencyAirbagBackupAndReset()
                            else if (root.pendingPowerAction === "service") SystemVault.restartMatrixelServerService()
                            else if (root.pendingPowerAction === "reboot") SystemVault.requestSystemRestart()
                            else if (root.pendingPowerAction === "poweroff") SystemVault.requestSystemPowerOff()
                            root.pendingPowerAction = ""
                        }
                    }
                    MxButton { label: "Abbrechen"; variant: "secondary"; onClicked: root.pendingPowerAction = "" }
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
                Text { text: "📦 7-Tage-Auto-Backup, SQLite-Snapshot & 1-Klick-Linux-Umzug (.tar.gz + SHA-256)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                CheckBox {
                    text: "7d-Auto-Backup"
                    checked: Boolean(SettingsEngine.autoBackup7dEnabled)
                    onToggled: SettingsEngine.autoBackup7dEnabled = checked
                    palette.windowText: Design.text
                }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxButton { label: "📸 SQLite-WAL Snapshot"; variant: "secondary"; onClicked: SystemVault.createSqliteSnapshotNow() }
                MxButton { label: "🐧 1-Klick Linux-Umzugspaket schnüren"; variant: "primary"; onClicked: SystemVault.createLinuxMigrationPackage() }
            }
            Text {
                visible: SystemVault.lastVaultMessage.length > 0
                text: SystemVault.lastVaultMessage + (SystemVault.lastMigrationSha256.length > 0 ? ("\nSHA-256: " + SystemVault.lastMigrationSha256) : "")
                color: Design.successFg; font.pixelSize: 11; font.family: "monospace"; wrapMode: Text.WrapAnywhere; Layout.fillWidth: true
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            Text { text: "🔐 OpenSSL-Einstellungs-Tresor (.enc.json · AES-256-CBC PBKDF2) & Chat-JSON"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput { Layout.preferredWidth: 200; echoMode: TextInput.Password; text: root.encPassword; placeholderText: "Backup-Passwort…"; onTextEdited: root.encPassword = text }
                MxInput { Layout.fillWidth: true; text: root.encFilePath; placeholderText: "Zielpfad .enc.json"; onTextEdited: root.encFilePath = text }
                MxButton { label: "💾 Verschlüsselt sichern"; variant: "primary"; onClicked: SystemVault.exportEncryptedSettings(root.encPassword) }
                MxButton { label: "📂 Entschlüsseln"; variant: "secondary"; onClicked: SystemVault.importEncryptedSettings(root.encFilePath, root.encPassword) }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput { Layout.fillWidth: true; text: root.chatJsonPath; placeholderText: "Pfad für Chat-JSON Export/Import"; onTextEdited: root.chatJsonPath = text }
                MxButton { label: "📤 Chats exportieren"; variant: "secondary"; onClicked: SystemVault.exportAllChatsJson() }
                MxButton { label: "📥 Chats importieren"; variant: "secondary"; onClicked: SystemVault.importChatsJson(root.chatJsonPath) }
            }
        }
    }
}
