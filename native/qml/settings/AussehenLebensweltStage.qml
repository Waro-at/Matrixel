import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: visRoot
    spacing: 14

    // 1. Lichtstimmung & die 12 Design-Welten
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text { text: "🎨 Lichtstimmung & die 12 Matrixel-Design-Welten"; color: Design.text; font.pixelSize: 15; font.bold: true; Layout.fillWidth: true }
                Repeater {
                    model: [
                        { id: "system", label: "🖥️ System" },
                        { id: "light",  label: "☀️ Hell" },
                        { id: "dark",   label: "🌙 Dunkel" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: SettingsEngine.lightMood === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: SettingsEngine.lightMood = modelData.id
                    }
                }
            }

            GridLayout {
                Layout.fillWidth: true
                columns: 3
                columnSpacing: 8
                rowSpacing: 8
                Repeater {
                    model: Design.availableThemes
                    delegate: MxCard {
                        Layout.fillWidth: true
                        clickable: true
                        activeHighlight: Design.activeId === modelData.id
                        padding: 9
                        onClicked: {
                            Design.setActiveId(modelData.id);
                            SettingsEngine.recordExternalChange("Design-Welt: " + modelData.name);
                        }
                        RowLayout {
                            width: parent.width
                            spacing: 8
                            Rectangle {
                                width: 18; height: 18; radius: 9
                                color: modelData.accent || Design.accent
                                border.width: 1; border.color: Design.border
                            }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 1
                                Text { text: modelData.name || modelData.id; color: Design.text; font.pixelSize: 12; font.bold: true; elide: Text.ElideRight; Layout.fillWidth: true }
                                Text { text: modelData.subtitle || "Hell & Dunkel"; color: Design.textMuted; font.pixelSize: 10; elide: Text.ElideRight; Layout.fillWidth: true }
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Die 4 OS-Lebenswelten (pro Benutzer getrennt vom Einstellungs-Schalter!)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "🌍 Meine Matrixel-OS-Lebenswelt (getrennt vom Einstellungs-Schalter!)"; color: Design.text; font.pixelSize: 14; font.bold: true }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: [
                        { id: "kinder",        label: "🖍️ Kinder-Welt" },
                        { id: "wohnzimmer",    label: "🏠 Wohnzimmer" },
                        { id: "cockpit",       label: "🎛️ Cockpit / Hacker" },
                        { id: "barrierefrei",  label: "🐯 Barrierefrei (#1)" }
                    ]
                    delegate: MxButton {
                        Layout.fillWidth: true
                        variant: SettingsEngine.lifeWorld === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: SettingsEngine.lifeWorld = modelData.id
                    }
                }
            }
        }
    }

    // 3. Oberflächen-Umfang, UI-Zoom (80 % – 140 %) & 3 Kosten-/Token-Warner
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "🔍 Oberflächen-Umfang, UI-Zoom & 3 Kosten-Warner am Eingabefeld"; color: Design.text; font.pixelSize: 14; font.bold: true }

            RowLayout {
                Layout.fillWidth: true
                spacing: 10
                MxButton {
                    variant: SettingsEngine.uiMode === "full" ? "primary" : "soft"
                    label: "🎛️ Volle Ausstattung"
                    onClicked: SettingsEngine.uiMode = "full"
                }
                MxButton {
                    variant: SettingsEngine.uiMode === "calm" ? "primary" : "soft"
                    label: "🌿 Ruhiger Einfach-Modus"
                    onClicked: SettingsEngine.uiMode = "calm"
                }
                Item { width: 16 }
                Text { text: "UI-Zoom:"; color: Design.text; font.pixelSize: 12 }
                Slider {
                    Layout.fillWidth: true
                    from: 0.80
                    to: 1.40
                    stepSize: 0.05
                    value: SettingsEngine.uiScale
                    onMoved: SettingsEngine.uiScale = value
                }
                Text {
                    text: Math.round(SettingsEngine.uiScale * 100) + " %"
                    color: Design.accent
                    font.pixelSize: 12
                    font.bold: true
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxButton {
                    Layout.fillWidth: true
                    variant: SettingsEngine.warnArchive ? "primary" : "soft"
                    label: (SettingsEngine.warnArchive ? "✅ " : "⬜ ") + "🗄️ Archiv-Token-Warnhinweis"
                    onClicked: SettingsEngine.warnArchive = !SettingsEngine.warnArchive
                }
                MxButton {
                    Layout.fillWidth: true
                    variant: SettingsEngine.warnWebSearch ? "primary" : "soft"
                    label: (SettingsEngine.warnWebSearch ? "✅ " : "⬜ ") + "🌐 Web-Suche-Kostenhinweis"
                    onClicked: SettingsEngine.warnWebSearch = !SettingsEngine.warnWebSearch
                }
                MxButton {
                    Layout.fillWidth: true
                    variant: SettingsEngine.warnThinking ? "primary" : "soft"
                    label: (SettingsEngine.warnThinking ? "✅ " : "⬜ ") + "🧠 Tiefes-Denken-Tokenhinweis"
                    onClicked: SettingsEngine.warnThinking = !SettingsEngine.warnThinking
                }
            }
        }
    }
}
