import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: visRoot
    spacing: 14

    readonly property var accentSwatches: [
        { hex: "#10b981", name: "Smaragd" },
        { hex: "#0ea5e9", name: "Himmelblau" },
        { hex: "#2563eb", name: "Kobalt" },
        { hex: "#6366f1", name: "Indigo" },
        { hex: "#8b5cf6", name: "Violett" },
        { hex: "#ec4899", name: "Himbeere" },
        { hex: "#f43f5e", name: "Koralle" },
        { hex: "#f97316", name: "Mandarine" },
        { hex: "#eab308", name: "Sonnengelb" },
        { hex: "#65a30d", name: "Wiesengrün" },
        { hex: "#14b8a6", name: "Türkis" },
        { hex: "#b45309", name: "Warmes Holz" },
        { hex: "#475569", name: "Schiefer" }
    ]

    // 1. Lichtstimmung, Akzentfarben & Design-Welten (100 % ruhig, 0 Hover-Gezucke!)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    text: "🎨 Erscheinungsbild, Lieblingsfarbe & Grundstil"
                    color: Design.text
                    font.pixelSize: 15
                    font.bold: true
                    Layout.fillWidth: true
                }
                Repeater {
                    model: [
                        { id: "light",  label: "☀️ Hell" },
                        { id: "dark",   label: "🌙 Dunkel" },
                        { id: "system", label: "🖥️ System" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: SettingsEngine.lightMood === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: SettingsEngine.lightMood = modelData.id
                    }
                }
            }

            // Große, treffsichere Farbpunkte (auch für 1-Taster / Verweil-Klick / Tremor)
            Flow {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: "Akzentfarbe:"
                    color: Design.textMuted
                    font.pixelSize: 12
                    font.bold: true
                    height: 30
                    verticalAlignment: Text.AlignVCenter
                }

                Repeater {
                    model: visRoot.accentSwatches
                    delegate: Rectangle {
                        readonly property bool isCur: Design.customAccentHex().toLowerCase() === String(modelData.hex).toLowerCase()
                        width: 30; height: 30; radius: 15
                        color: modelData.hex
                        border.width: isCur ? 3 : (swMa.containsMouse ? 2 : 1)
                        border.color: isCur ? Design.text : (swMa.containsMouse ? "#ffffff" : Design.cardBorder)

                        Rectangle {
                            visible: parent.isCur
                            anchors.centerIn: parent
                            width: 8; height: 8; radius: 4
                            color: "#ffffff"
                        }

                        MouseArea {
                            id: swMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                Design.setCustomAccentHex(modelData.hex);
                                SettingsEngine.recordExternalChange("Akzentfarbe: " + modelData.name);
                            }
                        }
                    }
                }

                MxButton {
                    visible: Design.chameleonActive
                    compact: true
                    variant: "soft"
                    label: "↺ Originalfarbe"
                    onClicked: Design.setCustomAccentHex("")
                }
            }

            // Ruhige Design-Karten (keine scale-Verformung, kein Hover-Preview-Flackern!)
            GridLayout {
                Layout.fillWidth: true
                columns: 3
                columnSpacing: 8
                rowSpacing: 8
                Repeater {
                    model: Design.availableThemes
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        height: 60
                        readonly property bool isAct: Design.activeId === modelData.id
                        radius: Math.min(18, Math.max(4, modelData.radiusCard || Design.radiusCard))
                        color: modelData.cardBg || Design.surface
                        border.width: isAct ? 2 : 1
                        border.color: isAct ? Design.accent : (thMa.containsMouse ? (modelData.accent || Design.accent) : Design.cardBorder)

                        RowLayout {
                            anchors.fill: parent
                            anchors.margins: 10
                            spacing: 10

                            Rectangle {
                                width: 32; height: 32
                                radius: Math.min(16, Math.max(4, modelData.radiusCard || 12))
                                color: modelData.bg || Design.bg
                                border.width: 2
                                border.color: modelData.accent || Design.accent
                                Text {
                                    anchors.centerIn: parent
                                    text: modelData.icon || "🎨"
                                    font.pixelSize: 14
                                    color: modelData.text || Design.text
                                }
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 1
                                Text {
                                    text: modelData.name || modelData.id
                                    color: modelData.text || Design.text
                                    font.pixelSize: 12; font.bold: true
                                    elide: Text.ElideRight; Layout.fillWidth: true
                                }
                                Text {
                                    text: parent.parent.parent.isAct ? "✓ Aktiv" : "Anklicken zum Aktivieren"
                                    color: parent.parent.parent.isAct ? Design.accent : (modelData.textMuted || Design.textMuted)
                                    font.pixelSize: 10; font.bold: parent.parent.parent.isAct
                                    elide: Text.ElideRight; Layout.fillWidth: true
                                }
                            }
                        }

                        MouseArea {
                            id: thMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                Design.setActiveId(modelData.id);
                                SettingsEngine.recordExternalChange("Design-Welt: " + modelData.name);
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Schreibtisch-Hintergrund, dezente Muster & Ecken-Rundung (aus dem alten Rechtsklick-Popup hierher aufgeräumt!)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10

            Text {
                text: "🏞️ Schreibtisch-Hintergrund & Ecken"
                color: Design.text
                font.pixelSize: 14
                font.bold: true
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6

                Repeater {
                    model: Design.currentWallpapers
                    delegate: MxButton {
                        compact: true
                        variant: Boolean(modelData.active) ? "primary" : "soft"
                        label: modelData.name
                        onClicked: Design.setActiveWallpaperPreset(modelData.id)
                    }
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    label: "🎨 Letztes Atelier-Bild"
                    onClicked: Design.applyLatestAtelierWallpaper(true)
                }

                MxButton {
                    visible: Design.customWallpaperPath.length > 0 || Design.chameleonActive
                    compact: true
                    variant: "soft"
                    label: "↺ Standard-Hintergrund"
                    onClicked: {
                        Design.clearCustomWallpaper();
                        Design.resetDesignCustomizations();
                    }
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6

                Text {
                    text: "Hintergrund-Struktur:"
                    color: Design.textMuted; font.pixelSize: 12; height: 28; verticalAlignment: Text.AlignVCenter
                }
                Repeater {
                    model: [
                        { id: "none", label: "Ohne" },
                        { id: "paper", label: "Papier" },
                        { id: "linen", label: "Leinen" },
                        { id: "stripes", label: "Sanfte Streifen" },
                        { id: "stardust", label: "Sterne" },
                        { id: "circuit", label: "Platine" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: Design.activePatternId === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: Design.setActivePatternId(modelData.id)
                    }
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 12
                Text { text: "Abdunkelung:"; color: Design.textMuted; font.pixelSize: 12 }
                Slider {
                    Layout.fillWidth: true; from: 0.0; to: 0.80; stepSize: 0.02
                    value: Design.wallpaperDimming
                    onMoved: Design.setWallpaperDimming(value)
                }
                Text { text: Math.round(Design.wallpaperDimming * 100) + " %"; color: Design.text; font.pixelSize: 11 }

                Item { width: 12 }
                Text { text: "Ecken-Rundung:"; color: Design.textMuted; font.pixelSize: 12 }
                Slider {
                    Layout.fillWidth: true; from: 0; to: 26; stepSize: 2
                    value: Design.radiusCard
                    onMoved: Design.setCustomCornerRadius(Math.round(value))
                }
                Text { text: Design.radiusCard + " px"; color: Design.text; font.pixelSize: 11 }
            }
        }
    }

    // 3. Die 4 mitwachsenden OS-Lebenswelten
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "🌍 Mitwachsende Matrixel-Lebenswelt"; color: Design.text; font.pixelSize: 14; font.bold: true }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: [
                        { id: "kinder",        label: "🖍️ Kinder-Welt" },
                        { id: "wohnzimmer",    label: "🏠 Wohnzimmer" },
                        { id: "cockpit",       label: "🎛️ Cockpit / Fokus" },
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

    // 4. Oberflächen-Umfang, UI-Zoom (80 % – 140 %) & 3 Kosten-Warner
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text { text: "🔍 Oberflächen-Umfang, UI-Zoom & Kosten-Warner"; color: Design.text; font.pixelSize: 14; font.bold: true }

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
                    from: 0.80; to: 1.40; stepSize: 0.05
                    value: SettingsEngine.uiScale
                    onMoved: SettingsEngine.uiScale = value
                }
                Text {
                    text: Math.round(SettingsEngine.uiScale * 100) + " %"
                    color: Design.accent; font.pixelSize: 12; font.bold: true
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
