import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: root
    spacing: 14

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 8
            RowLayout {
                Layout.fillWidth: true
                Text { text: "🐯🦆 Tigerenten-Edition · Barrierefreies Mitwachs-OS"; color: Design.text; font.pixelSize: 16; font.weight: Font.Medium; Layout.fillWidth: true }
                MxBadge { text: "⚠️ Experimentell · Freie Lebenshilfe-Schenkung" }
            }
            Text {
                text: "100 % lokale Verarbeitung (DSGVO Art. 9 geschützt): Magnetische Einrast-Glasscheibe, Verweil-Klick ohne Tastendruck, 1-Taster-Scanning & 6-sprachige Stimme."
                color: Design.textMuted; font.pixelSize: 12; wrapMode: Text.WordWrap; Layout.fillWidth: true
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 10
                MxButton {
                    label: VoiceTig.tigerenteActive ? "🐯 Tigerenten-Glas AKTIV (Ausschalten)" : "🐯 Tigerenten-Glas jetzt einschalten"
                    variant: VoiceTig.tigerenteActive ? "primary" : "secondary"
                    onClicked: VoiceTig.tigerenteActive = !VoiceTig.tigerenteActive
                }
                MxSelect {
                    Layout.preferredWidth: 210
                    model: ["🌱 Kinder-Schutzraum", "🌿 Jugend-Brücke", "🌳 Voller Normal-Modus"]
                    currentIndex: {
                        var s = SettingsEngine.tigGrowthStage || "child"
                        return s === "teen" ? 1 : (s === "adult" ? 2 : 0)
                    }
                    onActivated: function(i) { SettingsEngine.setTigGrowthStage(["kinder", "jugend", "normal"][i]) }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            Text { text: "✨ 1-Klick Start-Rezepte"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium }
            Flow {
                Layout.fillWidth: true; spacing: 8
                Repeater {
                    model: SettingsEngine.tigerentenRecipes
                    delegate: MxButton {
                        label: (modelData.icon || "🐯") + " " + (modelData.title || modelData.id)
                        variant: "secondary"
                        onClicked: SettingsEngine.applyTigerentenRecipe(modelData.id)
                    }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width; spacing: 10
            Text { text: "🎯 Feinjustierung: Magnet-Einrasten, Verweil-Ring (Dwell) & 1-Taster-Scanning"; color: Design.text; font.pixelSize: 14; font.weight: Font.Medium }
            GridLayout {
                Layout.fillWidth: true; columns: 2; columnSpacing: 12; rowSpacing: 8
                Text { text: "Magnet-Radius (" + SettingsEngine.tigSnapRadiusPx + " px):"; color: Design.textMuted; font.pixelSize: 12 }
                Slider { Layout.fillWidth: true; from: 16; to: 140; stepSize: 4; value: SettingsEngine.tigSnapRadiusPx; onMoved: SettingsEngine.setTigSnapRadiusPx(Math.round(value)) }
                Text { text: "Verweil-Klick (" + VoiceTig.dwellMs + " ms):"; color: Design.textMuted; font.pixelSize: 12 }
                Slider { Layout.fillWidth: true; from: 500; to: 3000; stepSize: 100; value: VoiceTig.dwellMs; onMoved: VoiceTig.dwellMs = Math.round(value) }
                Text { text: "Tremor-Glättung (" + SettingsEngine.tigTremorStrength + " %):"; color: Design.textMuted; font.pixelSize: 12 }
                Slider { Layout.fillWidth: true; from: 0; to: 95; stepSize: 5; value: SettingsEngine.tigTremorStrength; onMoved: SettingsEngine.setTigTremorStrength(Math.round(value)) }
                Text { text: "1-Taster-Takt (" + SettingsEngine.tigScanIntervalMs + " ms):"; color: Design.textMuted; font.pixelSize: 12 }
                Slider { Layout.fillWidth: true; from: 600; to: 4000; stepSize: 100; value: SettingsEngine.tigScanIntervalMs; onMoved: SettingsEngine.setTigScanIntervalMs(Math.round(value)) }
                Text { text: "Muttersprache (Meine Stimme):"; color: Design.textMuted; font.pixelSize: 12 }
                MxSelect {
                    Layout.fillWidth: true
                    model: ["DE · Deutsch", "TR · Türkçe", "UK · Українська", "HR · Hrvatski", "AR · العربية", "EN · English"]
                    currentIndex: Math.max(0, ["de", "tr", "uk", "hr", "ar", "en"].indexOf(SettingsEngine.tigMotherTongue || "de"))
                    onActivated: function(i) { SettingsEngine.setTigMotherTongue(["de", "tr", "uk", "hr", "ar", "en"][i]) }
                }
            }
            RowLayout {
                spacing: 14
                CheckBox {
                    text: "1-Taster-Wanderlicht (Leertaste / Gamepad)"
                    checked: SettingsEngine.tigScanMode
                    onToggled: SettingsEngine.setTigScanMode(checked)
                    palette.windowText: Design.text
                }
                CheckBox {
                    text: "Akustischer Einrast- & Klick-Ton"
                    checked: SettingsEngine.tigClickSound
                    onToggled: SettingsEngine.setTigClickSound(checked)
                    palette.windowText: Design.text
                }
            }
        }
    }
}
