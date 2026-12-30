import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: enginesRoot
    spacing: 14

    property string customProv: "openrouter"
    property string customModelId: ""
    property string customLabel: ""

    property string profName: ""
    property string profKind: "ollama"
    property string profLan: "http://127.0.0.1:11434"
    property string profTail: ""
    property int profCtx: 32768

    // 1. Alle 5 Cloud-Provider (0-Geister-Modelle-Gesetz)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text {
                text: "🔑 Die 5 Cloud-Provider (0-Geister-Modelle-Gesetz · Speicherung 0600)"
                color: Design.text
                font.pixelSize: 15
                font.weight: Font.Medium
            }
            Text {
                text: "Im Auswahlmenü erscheinen ausschließlich Modelle von Anbietern, für die wirklich ein gültiger Schlüssel hinterlegt ist (oder die lokal auf Ollama laufen)."
                color: Design.textMuted
                font.pixelSize: 12
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            Repeater {
                model: SettingsEngine.cloudProviders
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 54
                    radius: Design.radiusInput
                    color: Design.bg
                    border.width: 1
                    border.color: modelData.hasKey ? Design.successFg : Design.border

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 8
                        Text { text: modelData.icon; font.pixelSize: 18 }
                        ColumnLayout {
                            Layout.preferredWidth: 210
                            spacing: 1
                            Text { text: modelData.title; color: Design.text; font.pixelSize: 12; font.weight: Font.Medium; elide: Text.ElideRight; Layout.fillWidth: true }
                            Text {
                                text: modelData.hasKey ? ("Aktiv: " + modelData.masked) : "Kein Schlüssel gesetzt"
                                color: modelData.hasKey ? Design.successFg : Design.textMuted
                                font.pixelSize: 10
                            }
                        }
                        MxInput {
                            id: keyInput
                            Layout.fillWidth: true
                            echoMode: TextInput.Password
                            placeholderText: modelData.hint + " eingeben…"
                        }
                        MxButton {
                            compact: true
                            variant: "primary"
                            label: "💾 Speichern"
                            onClicked: {
                                SettingsEngine.saveApiKey(modelData.keyName, keyInput.text);
                                keyInput.text = "";
                            }
                        }
                        MxButton {
                            compact: true
                            variant: "soft"
                            label: "📡 Live-Test"
                            enabled: modelData.hasKey
                            onClicked: SettingsEngine.testCloudProvider(modelData.id)
                        }
                    }
                }
            }
        }
    }

    // 2. Lokale Engine-Profile (Ollama, LM Studio, llama.cpp mit Dual-URL LAN + Tailscale)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: "🖥️ Lokale GPU-Engine-Profile (Ollama · LM Studio · llama.cpp · Dual-URL)"
                    color: Design.text
                    font.pixelSize: 14
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }
                Text {
                    text: SettingsEngine.localOllamaCount + " lokale Modelle live"
                    color: Design.accent
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text { text: "Primäre Ollama-URL:"; color: Design.textMuted; font.pixelSize: 12 }
                MxInput {
                    Layout.fillWidth: true
                    text: SettingsEngine.ollamaUrl
                    placeholderText: "http://127.0.0.1:11434"
                    onEditingFinished: SettingsEngine.ollamaUrl = text
                }
                MxButton {
                    label: "🔄 Katalog prüfen"
                    onClicked: AiEngine.catalog.refreshCatalog()
                }
            }

            Repeater {
                model: SettingsEngine.localEngineProfiles
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 46
                    radius: Design.radiusInput
                    color: Design.bg
                    border.width: 1
                    border.color: SettingsEngine.activeLocalProfileId === modelData.id ? Design.accent : Design.border
                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 8
                        Text {
                            text: "⚡ " + (modelData.name || modelData.id) + " [" + (modelData.kind || "ollama") + "]"
                            color: Design.text
                            font.pixelSize: 12
                            font.weight: Font.Medium
                        }
                        Text {
                            text: (modelData.lanUrl || "") + ((modelData.tailscaleUrl || "").length > 0 ? (" · Fallback: " + modelData.tailscaleUrl) : "")
                            color: Design.textMuted
                            font.pixelSize: 11
                            Layout.fillWidth: true
                            elide: Text.ElideRight
                        }
                        Text { text: "ctx " + (modelData.numCtx || 32768); color: Design.accent; font.pixelSize: 11 }
                        MxButton {
                            compact: true
                            variant: SettingsEngine.activeLocalProfileId === modelData.id ? "primary" : "soft"
                            label: SettingsEngine.activeLocalProfileId === modelData.id ? "Aktiv" : "Wählen"
                            onClicked: SettingsEngine.activeLocalProfileId = modelData.id
                        }
                        MxButton {
                            visible: modelData.id !== "default-local"
                            compact: true
                            variant: "danger"
                            label: "🗑️"
                            onClicked: SettingsEngine.removeLocalEngineProfile(modelData.id)
                        }
                    }
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                MxInput { Layout.preferredWidth: 150; placeholderText: "Profilname (z. B. Wohnzimmer-GPU)"; text: enginesRoot.profName; onTextEdited: enginesRoot.profName = text }
                MxSelect {
                    currentId: enginesRoot.profKind
                    options: [
                        { id: "ollama", name: "Ollama" },
                        { id: "lmstudio", name: "LM Studio" },
                        { id: "llamacpp", name: "llama.cpp" }
                    ]
                    onSelected: function(id) { enginesRoot.profKind = id; }
                }
                MxInput { Layout.fillWidth: true; placeholderText: "1. Heim-LAN URL"; text: enginesRoot.profLan; onTextEdited: enginesRoot.profLan = text }
                MxInput { Layout.fillWidth: true; placeholderText: "2. Tailscale-Fallback URL"; text: enginesRoot.profTail; onTextEdited: enginesRoot.profTail = text }
                MxButton {
                    variant: "primary"
                    label: "➕ Profil speichern"
                    enabled: enginesRoot.profName.trim().length > 0 && enginesRoot.profLan.trim().length > 0
                    onClicked: {
                        SettingsEngine.saveLocalEngineProfile("", enginesRoot.profName, enginesRoot.profKind, enginesRoot.profLan, enginesRoot.profTail, enginesRoot.profCtx, 0.4, "15m");
                        enginesRoot.profName = "";
                    }
                }
            }
        }
    }

    // 3. Lokaler Bild-Atelier-Server (ComfyUI / Forge + VRAM-Freigabe)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 8
            Text {
                text: "🎨 Lokaler Bild-Atelier-Server (ComfyUI :8188 / Forge :7860 auf Heim-GPU)"
                color: Design.text
                font.pixelSize: 14
                font.weight: Font.Medium
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxSelect {
                    currentId: SettingsEngine.easelServerType
                    options: [
                        { id: "none", name: "Deaktiviert (Cloud-Atelier)" },
                        { id: "comfyui", name: "ComfyUI (:8188)" },
                        { id: "forge", name: "WebUI Forge / A1111 (:7860)" }
                    ]
                    onSelected: function(id) { SettingsEngine.easelServerType = id; }
                }
                MxInput {
                    Layout.fillWidth: true
                    text: SettingsEngine.easelServerUrl
                    placeholderText: "http://127.0.0.1:8188"
                    onEditingFinished: SettingsEngine.easelServerUrl = text
                }
                MxButton {
                    label: "📡 Bild-Server testen"
                    onClicked: SettingsEngine.testEaselServer()
                }
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxButton {
                    variant: SettingsEngine.easelFreeOllamaVram ? "primary" : "soft"
                    label: SettingsEngine.easelFreeOllamaVram ? "✅ Vor dem Malen Ollama-VRAM automatisch freigeben" : "⬜ Ollama-VRAM behalten"
                    onClicked: SettingsEngine.easelFreeOllamaVram = !SettingsEngine.easelFreeOllamaVram
                }
                MxButton {
                    variant: SettingsEngine.easelLocalUpscale ? "primary" : "soft"
                    label: SettingsEngine.easelLocalUpscale ? "✅ Lokaler 2×/4× Upscaler aktiv" : "⬜ Upscaler aus"
                    onClicked: SettingsEngine.easelLocalUpscale = !SettingsEngine.easelLocalUpscale
                }
            }
        }
    }

    // 4. Eigene Modell-IDs ergänzen (Cockpit)
    MxCard {
        visible: SettingsEngine.settingsDepth === "cockpit"
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 8
            Text { text: "➕ Eigene Cloud-/OpenRouter-Modell-ID registrieren"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxSelect {
                    currentId: enginesRoot.customProv
                    options: [
                        { id: "openrouter", name: "OpenRouter" },
                        { id: "gemini", name: "Gemini" },
                        { id: "openai", name: "OpenAI" },
                        { id: "anthropic", name: "Anthropic" },
                        { id: "mistral", name: "Mistral" }
                    ]
                    onSelected: function(id) { enginesRoot.customProv = id; }
                }
                MxInput { Layout.fillWidth: true; placeholderText: "Modell-ID (z. B. anthropic/claude-sonnet-4)"; text: enginesRoot.customModelId; onTextEdited: enginesRoot.customModelId = text }
                MxInput { Layout.preferredWidth: 180; placeholderText: "Anzeigename"; text: enginesRoot.customLabel; onTextEdited: enginesRoot.customLabel = text }
                MxButton {
                    variant: "primary"
                    label: "➕ Hinzufügen"
                    enabled: enginesRoot.customModelId.trim().length > 0
                    onClicked: {
                        SettingsEngine.addCustomCloudModel(enginesRoot.customProv, enginesRoot.customModelId, enginesRoot.customLabel);
                        enginesRoot.customModelId = "";
                        enginesRoot.customLabel = "";
                    }
                }
            }
            Repeater {
                model: SettingsEngine.customCloudModels
                delegate: RowLayout {
                    Layout.fillWidth: true
                    Text { text: "• " + (modelData.label || modelData.id) + " (" + modelData.fullId + ")"; color: Design.text; font.pixelSize: 12; Layout.fillWidth: true }
                    MxButton { compact: true; variant: "danger"; label: "Entfernen"; onClicked: SettingsEngine.removeCustomCloudModel(modelData.fullId) }
                }
            }
        }
    }
}
