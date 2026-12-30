import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: voiceRoot
    spacing: 14

    // 1. Alle 13 Oberflächen-Sprachen (live aus src/i18n/locales/*.json)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🌍 Oberflächen-Sprache (13 Sprachen · Live-Umschaltung)"; color: Design.text; font.pixelSize: 15; font.weight: Font.Medium; Layout.fillWidth: true }
                Text { text: I18n.loadedKeyCount + " Sprachschlüssel aktiv"; color: Design.accent; font.pixelSize: 11; font.weight: Font.Medium }
            }
            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: I18n.availableLanguages
                    delegate: MxButton {
                        compact: true
                        variant: I18n.currentLang === modelData.code ? "primary" : "soft"
                        label: (modelData.flag || "🌐") + " " + (modelData.name || modelData.code)
                        onClicked: {
                            I18n.currentLang = modelData.code;
                            SettingsEngine.recordExternalChange("Sprache: " + (modelData.name || modelData.code));
                        }
                    }
                }
            }
        }
    }

    // 2. Lokale Sprach-Autarkie (Piper TTS & Whisper STT)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "🎙️🔊 Lokale Sprach-Autarkie (0 € Offline · Piper TTS & Whisper STT)"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxButton {
                    variant: SettingsEngine.autoReadAloud ? "primary" : "soft"
                    label: SettingsEngine.autoReadAloud ? "🔊 KI-Antworten automatisch vorlesen: AN" : "🔇 Automatisches Vorlesen: AUS"
                    onClicked: SettingsEngine.autoReadAloud = !SettingsEngine.autoReadAloud
                }
                MxButton {
                    variant: SettingsEngine.startupChime ? "primary" : "soft"
                    label: SettingsEngine.startupChime ? "🔔 Begrüßungsklang: AN" : "🔕 Begrüßungsklang: AUS"
                    onClicked: SettingsEngine.startupChime = !SettingsEngine.startupChime
                }
                MxButton {
                    variant: "soft"
                    label: VoiceTig.speaking ? "⏹️ Stopp" : "🔊 Stimmprobe abspielen"
                    onClicked: {
                        if (VoiceTig.speaking) VoiceTig.stopSpeaking();
                        else VoiceTig.previewVoice(VoiceTig.activeVoiceId);
                    }
                }
                MxButton {
                    id: settingsVoiceStudioBtn
                    variant: "soft"
                    label: "🎙️ OS-Stimmen & Stimmprobe (" + VoiceTig.activeVoiceLabel + ")"
                    onClicked: settingsVoiceStudioPop.toggleAbove(settingsVoiceStudioBtn)
                }
            }

            MxVoiceStudioPopover { id: settingsVoiceStudioPop }

            RowLayout {
                Layout.fillWidth: true
                spacing: 12
                Text { text: "Vorlese-Motor (TTS):"; color: Design.textMuted; font.pixelSize: 12 }
                MxSelect {
                    currentId: SettingsEngine.ttsVoiceEngine
                    options: [
                        { id: "piper-local", name: "Piper TTS (100 % lokal offline)" },
                        { id: "speechd",     name: "Linux Speech-Dispatcher" }
                    ]
                    onSelected: function(id) { SettingsEngine.ttsVoiceEngine = id; }
                }
                Text { text: "Spracherkennung (STT):"; color: Design.textMuted; font.pixelSize: 12 }
                MxSelect {
                    currentId: SettingsEngine.sttEngine
                    options: [
                        { id: "whisper-local", name: "Faster-Whisper (100 % lokal)" },
                        { id: "cloud-stt",     name: "Cloud-Transkription (Fallback)" }
                    ]
                    onSelected: function(id) { SettingsEngine.sttEngine = id; }
                }
            }
        }
    }

    // 3. Standard-Denktiefe & Persönlicher KI-Charakter (System-Prompt)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🧠 Standard-Denktiefe & Persönlicher KI-Charakter"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium; Layout.fillWidth: true }
                Repeater {
                    model: [
                        { id: "low",    label: "🟢 Schnell (Grün)" },
                        { id: "medium", label: "🟡 Mittel (Gelb)" },
                        { id: "high",   label: "🔴 Tief (Rot)" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: SettingsEngine.defaultThinkingMode === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: SettingsEngine.defaultThinkingMode = modelData.id
                    }
                }
            }

            TextArea {
                id: sysPromptArea
                Layout.fillWidth: true
                Layout.preferredHeight: 120
                text: SettingsEngine.customSystemPrompt
                placeholderText: "Eigene dauerhafte Arbeitsanweisung / KI-Charakter für deine Gespräche…"
                color: Design.inputFg
                font.family: Design.fontSans
                font.pixelSize: 12
                wrapMode: TextEdit.Wrap
                background: Rectangle {
                    radius: Design.radiusInput
                    color: Design.inputBg
                    border.width: 1
                    border.color: Design.inputBorder
                }
            }

            RowLayout {
                Layout.fillWidth: true
                MxButton {
                    variant: "ghost"
                    label: "↺ Auf Standard zurücksetzen"
                    onClicked: {
                        SettingsEngine.resetSystemPrompt();
                        sysPromptArea.text = SettingsEngine.customSystemPrompt;
                    }
                }
                Item { Layout.fillWidth: true }
                MxButton {
                    variant: "primary"
                    label: "💾 KI-Charakter speichern"
                    onClicked: SettingsEngine.customSystemPrompt = sysPromptArea.text
                }
            }
        }
    }
}
