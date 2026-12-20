import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: deck
    spacing: 8
    signal closeRequested()

    property string searchQuery: ""
    property var searchHits: []

    MxCard {
        Layout.fillWidth: true
        padding: 10
        ColumnLayout {
            width: parent.width
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: "⚙️ Matrixel-OS System-Zentrale"
                    color: Design.text
                    font.pixelSize: 16
                    font.bold: true
                }

                Rectangle { width: 1; height: 22; color: Design.divider }

                // Zwei-Welten-Schalter (NUR Detailtiefe der Einstellungen!)
                MxButton {
                    label: "🏠 Wohnzimmer"
                    variant: SettingsEngine.settingsDepth === "wohnzimmer" ? "primary" : "soft"
                    tooltip: "Übersichtliche Alltagssprache · zeigt die 8 KI-Hauptberufe"
                    onClicked: SettingsEngine.settingsDepth = "wohnzimmer"
                }
                MxButton {
                    label: "🎛️ Cockpit"
                    variant: SettingsEngine.settingsDepth === "cockpit" ? "primary" : "soft"
                    tooltip: "Maschinenraum · Telemetrie-Deck + alle 28 KI-Stationen + Hex-Codes"
                    onClicked: SettingsEngine.settingsDepth = "cockpit"
                }

                // Lotsen-Volltextsuche
                MxInput {
                    id: lotseField
                    Layout.fillWidth: true
                    Layout.minimumWidth: 180
                    placeholderText: "🔍 Schalter suchen (z. B. PIN, Tailscale, Tremor, Ollama, Backup)…"
                    text: deck.searchQuery
                    onTextEdited: {
                        deck.searchQuery = text;
                        deck.searchHits = SettingsEngine.searchSettings(text);
                    }
                }

                // Angst-Bremse (SettingsChangeJournal 1-Klick-Undo)
                MxButton {
                    visible: SettingsEngine.undoHistoryCount > 0
                    variant: "success"
                    label: "↺ Zurückstellen (" + SettingsEngine.undoHistoryCount + ")"
                    tooltip: "Zuletzt geändert: " + SettingsEngine.lastChangeLabel
                    onClicked: SettingsEngine.undoLastChange()
                }

                // Rollo vs. Zentrierte Bühne
                MxButton {
                    label: SettingsEngine.presentationMode === "rollo" ? "⛶ Vollbühne" : "▼ Panorama-Rollo"
                    variant: "soft"
                    onClicked: SettingsEngine.presentationMode = (SettingsEngine.presentationMode === "rollo" ? "stage" : "rollo")
                }

                MxButton {
                    label: "🖥️ Schreibtisch"
                    variant: "primary"
                    onClicked: deck.closeRequested()
                }
            }

            // Suchtreffer-Schnellsprungleiste
            Flow {
                visible: deck.searchHits.length > 0
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: deck.searchHits
                    delegate: MxButton {
                        compact: true
                        variant: "primary"
                        label: modelData.icon + " " + modelData.title + " →"
                        onClicked: {
                            SettingsEngine.activeBranch = modelData.id;
                            deck.searchQuery = "";
                            deck.searchHits = [];
                        }
                    }
                }
            }

            // 4-Kachel-Live-Telemetrie-Deck (nur im 🎛️ Cockpit-Modus!)
            RowLayout {
                visible: SettingsEngine.settingsDepth === "cockpit"
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: SettingsEngine.cockpitTelemetry
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: 46
                        radius: Design.radiusInput
                        color: Design.bg
                        border.width: 1
                        border.color: Design.border
                        ColumnLayout {
                            anchors.fill: parent
                            anchors.margins: 6
                            spacing: 2
                            Text {
                                text: modelData.code || ""
                                color: Design.accent
                                font.family: Design.fontMono
                                font.pixelSize: 10
                                font.bold: true
                            }
                            Text {
                                text: modelData.value || ""
                                color: Design.text
                                font.pixelSize: 11
                                font.bold: true
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                        }
                    }
                }
            }
        }
    }
}
