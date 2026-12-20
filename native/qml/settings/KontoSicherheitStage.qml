import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: accRoot
    spacing: 14

    property string personalPass: ""
    property string sharedPass: ""
    property string pinDraft: ""

    // 1. Profil & Identität
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "👤 Mein Konto & Identität"; color: Design.text; font.pixelSize: 15; font.bold: true }
            RowLayout {
                Layout.fillWidth: true
                spacing: 10
                Text { text: SettingsEngine.activeUserIcon; font.pixelSize: 28 }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 4
                    Text { text: "Anzeigename:"; color: Design.textMuted; font.pixelSize: 11 }
                    MxInput {
                        Layout.fillWidth: true
                        text: SettingsEngine.activeUserName
                        onEditingFinished: SettingsEngine.activeUserName = text
                    }
                }
                ColumnLayout {
                    spacing: 4
                    Text { text: "Avatar-Emblem wählen:"; color: Design.textMuted; font.pixelSize: 11 }
                    RowLayout {
                        spacing: 4
                        Repeater {
                            model: ["🦊", "🌸", "🦉", "🏔️", "🐯", "🛠️", "🎨", "⭐"]
                            delegate: MxButton {
                                compact: true
                                variant: SettingsEngine.activeUserIcon === modelData ? "primary" : "soft"
                                label: modelData
                                onClicked: SettingsEngine.activeUserIcon = modelData
                            }
                        }
                    }
                }
            }
            Text {
                text: "Aktive Linux-OS-Rolle: " + SettingsEngine.activeUserRole + " · Konto-ID: " + SettingsEngine.activeUserId
                color: Design.accent
                font.pixelSize: 12
                font.bold: true
            }
        }
    }

    // 2. 2-Schlüssel-E2EE-Tresor (Persönlich vs. Gemeinsam mit 4-stelliger Prüf-ID #XXXX)
    MxCard {
        Layout.fillWidth: true
        tintRole: "sky"
        ColumnLayout {
            width: parent.width
            spacing: 12
            Text { text: "🔐 2-Schlüssel-E2EE-Tresor (AES-256-GCM · PBKDF2-SHA256)"; color: Design.text; font.pixelSize: 15; font.bold: true }
            Text {
                text: "Matrixel trennt deinen persönlichen Schlüssel (👤 Mein Raum) strikt vom gemeinsamen Familienschlüssel (🏠 Gemeinsam, z. B. Walter & Romana). Anhand der 4-stelligen Prüf-ID (#XXXX) könnt ihr vergleichen, ob auf PC, Pi und Tablet dasselbe Passwort aktiv ist."
                color: Design.textMuted
                font.pixelSize: 12
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            // Schlüssel 1: Persönlich
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 74
                radius: Design.radiusInput
                color: Design.bg
                border.width: 1
                border.color: Design.border
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 8
                    spacing: 4
                    RowLayout {
                        Layout.fillWidth: true
                        Text { text: "👤 1. Persönlicher Schlüssel (Mein Raum)"; color: Design.text; font.pixelSize: 13; font.bold: true; Layout.fillWidth: true }
                        Text { text: "🔑 ID: " + SettingsEngine.personalE2eeKeyId; color: Design.accent; font.family: Design.fontMono; font.pixelSize: 12; font.bold: true }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 8
                        MxInput {
                            Layout.fillWidth: true
                            echoMode: TextInput.Password
                            placeholderText: "Neues persönliches Tresor-Passwort (mind. 6 Zeichen)…"
                            text: accRoot.personalPass
                            onTextEdited: accRoot.personalPass = text
                        }
                        MxButton {
                            variant: "primary"
                            label: "🔑 Schlüssel setzen"
                            enabled: accRoot.personalPass.length >= 4
                            onClicked: {
                                if (SettingsEngine.setPersonalE2eePassphrase(accRoot.personalPass)) accRoot.personalPass = "";
                            }
                        }
                    }
                }
            }

            // Schlüssel 2: Gemeinsamer Familienschlüssel
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 74
                radius: Design.radiusInput
                color: Design.bg
                border.width: 1
                border.color: Design.border
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 8
                    spacing: 4
                    RowLayout {
                        Layout.fillWidth: true
                        Text { text: "🏠 2. Gemeinsamer Familienschlüssel (Wohnzimmer & Heim-Sync)"; color: Design.text; font.pixelSize: 13; font.bold: true; Layout.fillWidth: true }
                        Text { text: "🔑 ID: " + SettingsEngine.sharedE2eeKeyId; color: Design.successFg; font.family: Design.fontMono; font.pixelSize: 12; font.bold: true }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 8
                        MxInput {
                            Layout.fillWidth: true
                            echoMode: TextInput.Password
                            placeholderText: "Gemeinsames Familien-Passwort setzen…"
                            text: accRoot.sharedPass
                            onTextEdited: accRoot.sharedPass = text
                        }
                        MxButton {
                            variant: "primary"
                            label: "🏠 Familienschlüssel setzen"
                            enabled: accRoot.sharedPass.length >= 4
                            onClicked: {
                                if (SettingsEngine.setSharedE2eePassphrase(accRoot.sharedPass)) accRoot.sharedPass = "";
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. Lokale App-PIN-Sperre & Auto-Sperr-Timer
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🔒 Lokale App-PIN-Sperre & Auto-Sperr-Timer"; color: Design.text; font.pixelSize: 14; font.bold: true; Layout.fillWidth: true }
                Text {
                    text: OsTools.hasPinConfigured ? "✅ PIN ist aktiv hinterlegt" : "⚪ Noch keine PIN gesetzt"
                    color: OsTools.hasPinConfigured ? Design.successFg : Design.textMuted
                    font.pixelSize: 12
                    font.bold: true
                }
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxInput {
                    Layout.preferredWidth: 220
                    echoMode: TextInput.Password
                    placeholderText: "4–8-stellige PIN festlegen…"
                    text: accRoot.pinDraft
                    onTextEdited: accRoot.pinDraft = text
                }
                MxButton {
                    variant: "primary"
                    label: "PIN speichern"
                    enabled: accRoot.pinDraft.trim().length >= 4
                    onClicked: {
                        OsTools.configurePin(accRoot.pinDraft.trim());
                        SettingsEngine.recordExternalChange("App-PIN aktualisiert");
                        accRoot.pinDraft = "";
                    }
                }
                MxButton {
                    variant: "warning"
                    label: "🔒 Jetzt sofort sperren"
                    enabled: OsTools.hasPinConfigured
                    onClicked: OsTools.lockNow()
                }
                Item { Layout.fillWidth: true }
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text { text: "Automatisch sperren nach:"; color: Design.textMuted; font.pixelSize: 12 }
                Repeater {
                    model: [
                        { m: 0, label: "Nie" },
                        { m: 5, label: "5 Min" },
                        { m: 15, label: "15 Min" },
                        { m: 30, label: "30 Min" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: SettingsEngine.pinAutoLockMinutes === modelData.m ? "primary" : "soft"
                        label: modelData.label
                        onClicked: SettingsEngine.pinAutoLockMinutes = modelData.m
                    }
                }
            }
        }
    }
}
