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
    readonly property var personalEval: {
        void(SettingsEngine.piSealRevision);
        return SettingsEngine.evaluatePersonalKeyState(accRoot.personalPass);
    }
    readonly property var sharedEval: {
        void(SettingsEngine.piSealRevision);
        return SettingsEngine.evaluateSharedKeyState(accRoot.sharedPass);
    }
    Component.onCompleted: SettingsEngine.refreshPiRoomSeals()

    MxUserIdentityPopover {
        id: defaultIdentityPop
        onIdentityApplied: function(uName, uAvatar) {
            SettingsEngine.activeUserName = uName;
            SettingsEngine.activeUserAvatar = uAvatar;
        }
    }

    // 1. Profil & Standard-Identität
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "👤 Mein Konto & Standard-Identität"; color: Design.text; font.pixelSize: Design.fontSizeTitle; font.weight: Font.Medium }
            RowLayout {
                Layout.fillWidth: true
                spacing: 12

                MxAvatarBadge {
                    id: settingsAvatarBadge
                    badgeSize: 48
                    avatarPath: SettingsEngine.activeUserAvatar
                    fallbackIcon: SettingsEngine.activeUserIcon
                    interactive: true
                    highlighted: true
                    tooltipText: I18n.t("prof.editIdentityTip")
                    onClicked: function(anchorItem) {
                        defaultIdentityPop.openForAnchor(anchorItem, false, SettingsEngine.activeUserName, SettingsEngine.activeUserAvatar, false);
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 4
                    Text { text: I18n.t("prof.nameLabel"); color: Design.textMuted; font.pixelSize: Design.fontSizeCaption }
                    MxInput {
                        Layout.fillWidth: true
                        text: SettingsEngine.activeUserName
                        onEditingFinished: SettingsEngine.activeUserName = text
                    }
                }

                MxButton {
                    compact: false
                    variant: "soft"
                    label: "🖼️ " + I18n.t("prof.galleryTitle")
                    onClicked: defaultIdentityPop.openForAnchor(settingsAvatarBadge, false, SettingsEngine.activeUserName, SettingsEngine.activeUserAvatar, false)
                }
            }
            Text {
                text: "Aktive Linux-OS-Rolle: " + SettingsEngine.activeUserRole + " · Konto-ID: " + SettingsEngine.activeUserId
                color: Design.accent
                font.pixelSize: Design.fontSizeCaption
                font.weight: Font.Medium
            }
        }
    }

    // 2. Persönlicher E2EE-Tresor (mit 4-stelliger Prüf-ID #XXXX)
    MxCard {
        Layout.fillWidth: true
        tintRole: "sky"
        ColumnLayout {
            width: parent.width
            spacing: 12
            Text { text: "🔐 Persönlicher E2EE-Tresor (AES-256-GCM · PBKDF2-SHA256)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium }
            Text {
                text: "Dein persönlicher E2EE-Benutzerschlüssel verschlüsselt deinen gesamten Tresor Ende-zu-Ende. Anhand der 4-stelligen Prüf-ID (#XXXX) siehst du sofort, ob auf PC, 1-TB-Pi und Tablet dasselbe Passwort aktiv ist. Teilen mit anderen läuft direkt per Einladung (WhatsApp-Prinzip) – ganz ohne Räume."
                color: Design.textMuted
                font.pixelSize: 12
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: "👁️ Klick auf das Auge im Eingabefeld zeigt das Passwort kurz im Klartext · #XXXX ist auf Web, C++20 & 1-TB-Pi identisch."
                    color: Design.textMuted
                    font.pixelSize: 11
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                }
                MxButton {
                    compact: true
                    variant: "soft"
                    label: "🍓 Pi-Siegel prüfen"
                    onClicked: SettingsEngine.refreshPiRoomSeals()
                }
            }

            // Schlüssel 1: Persönlich
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 98
                radius: Design.radiusInput
                color: Design.bg
                border.width: 1
                border.color: accRoot.personalEval.tone === "err" ? Design.dangerFg : Design.border
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 8
                    spacing: 4
                    RowLayout {
                        Layout.fillWidth: true
                        Text { text: "🔐 Persönlicher E2EE-Benutzerschlüssel"; color: Design.text; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                        Text {
                            text: accRoot.personalPass.length > 0
                                ? ("Entwurf: " + SettingsEngine.previewKeyCheckId(accRoot.personalPass) + " · Aktiv: " + SettingsEngine.personalE2eeKeyId)
                                : ("🔑 Aktiv: " + SettingsEngine.personalE2eeKeyId)
                            color: Design.accent
                            font.family: Design.fontMono
                            font.pixelSize: 12
                            font.weight: Font.Medium
                        }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 8
                        MxInput {
                            Layout.fillWidth: true
                            echoMode: TextInput.Password
                            placeholderText: "Persönliches Tresor-Passwort eingeben (👁️ rechts prüft Klartext)…"
                            text: accRoot.personalPass
                            onTextEdited: accRoot.personalPass = text
                        }
                        MxButton {
                            variant: accRoot.personalEval.mismatch ? "danger" : "primary"
                            label: accRoot.personalEval.mismatch ? "⚠️ Trotzdem überschreiben" : "🔑 Schlüssel setzen"
                            enabled: accRoot.personalPass.length >= 4
                            onClicked: {
                                if (SettingsEngine.setPersonalE2eePassphrase(accRoot.personalPass, Boolean(accRoot.personalEval.mismatch))) {
                                    accRoot.personalPass = "";
                                }
                            }
                        }
                    }
                    Text {
                        text: accRoot.personalEval.text || ""
                        font.pixelSize: 11
                        font.weight: (accRoot.personalEval.tone === "err" || accRoot.personalEval.tone === "ok") ? Font.Medium : Font.Normal
                        color: accRoot.personalEval.tone === "ok" ? Design.successFg
                             : accRoot.personalEval.tone === "err" ? Design.dangerFg
                             : accRoot.personalEval.tone === "warn" ? Design.warningFg
                             : Design.textMuted
                    }
                }
            }

            // Schlüssel 2: Gemeinsamer Familienschlüssel
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 98
                radius: Design.radiusInput
                color: Design.bg
                border.width: 1
                border.color: accRoot.sharedEval.tone === "err" ? Design.dangerFg : Design.border
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 8
                    spacing: 4
                    RowLayout {
                        Layout.fillWidth: true
                        Text { text: "🏠 2. Gemeinsamer Familienschlüssel (Wohnzimmer & Heim-Sync)"; color: Design.text; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                        Text {
                            text: accRoot.sharedPass.length > 0
                                ? ("Entwurf: " + SettingsEngine.previewKeyCheckId(accRoot.sharedPass) + " · Aktiv: " + SettingsEngine.sharedE2eeKeyId)
                                : ("🔑 Aktiv: " + SettingsEngine.sharedE2eeKeyId)
                            color: Design.successFg
                            font.family: Design.fontMono
                            font.pixelSize: 12
                            font.weight: Font.Medium
                        }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 8
                        MxInput {
                            Layout.fillWidth: true
                            echoMode: TextInput.Password
                            placeholderText: "Gemeinsames Familien-Passwort eingeben (👁️ rechts prüft Klartext)…"
                            text: accRoot.sharedPass
                            onTextEdited: accRoot.sharedPass = text
                        }
                        MxButton {
                            variant: accRoot.sharedEval.mismatch ? "danger" : "primary"
                            label: accRoot.sharedEval.mismatch ? "⚠️ Trotzdem überschreiben" : "🏠 Familienschlüssel setzen"
                            enabled: accRoot.sharedPass.length >= 4
                            onClicked: {
                                if (SettingsEngine.setSharedE2eePassphrase(accRoot.sharedPass, Boolean(accRoot.sharedEval.mismatch))) {
                                    accRoot.sharedPass = "";
                                }
                            }
                        }
                    }
                    Text {
                        text: accRoot.sharedEval.text || ""
                        font.pixelSize: 11
                        font.weight: (accRoot.sharedEval.tone === "err" || accRoot.sharedEval.tone === "ok") ? Font.Medium : Font.Normal
                        color: accRoot.sharedEval.tone === "ok" ? Design.successFg
                             : accRoot.sharedEval.tone === "err" ? Design.dangerFg
                             : accRoot.sharedEval.tone === "warn" ? Design.warningFg
                             : Design.textMuted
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
                Text { text: "🔒 Lokale App-PIN-Sperre & Auto-Sperr-Timer"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium; Layout.fillWidth: true }
                Text {
                    text: OsTools.hasPinConfigured ? "✅ PIN ist aktiv hinterlegt" : "⚪ Noch keine PIN gesetzt"
                    color: OsTools.hasPinConfigured ? Design.successFg : Design.textMuted
                    font.pixelSize: 12
                    font.weight: Font.Medium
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
