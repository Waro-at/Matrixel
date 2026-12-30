import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"
import ".."

// Etappe 4 (Säule 4 & .mxtheme): Icon-Sets (0-Shader CPU-SVG), SoundPack & 1-Klick .mxtheme (ZIP)
MxCard {
    id: iconThemeCard
    Layout.fillWidth: true

    signal requestThemeFilePicker()
    signal requestWallpaperFilePicker()

    readonly property var previewIconNames: [
        "settings", "search", "folder", "terminal",
        "sparkle", "palette", "shield", "sound", "brand-badge"
    ]

    readonly property var soundPacksModel: [
        { id: "",             label: "✨ Paket-Standard" },
        { id: "cosmos-chime", label: "🌌 Cosmos Chime" },
        { id: "matrix-click", label: "🟩 Matrix Click" },
        { id: "silent",       label: "🔕 Stumm (Silent)" }
    ]

    ColumnLayout {
        width: parent.width
        spacing: 12

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            MxIcon {
                name: "palette"
                iconSize: 32
                tintColor: Design.accent
            }
            MxText {
                Layout.fillWidth: true
                isHeading: true
                basePixelSize: 16
                font.weight: Font.Medium
                text: "Säule 4: Icon-Pakete, Klang & 1-Klick .mxtheme"
            }
        }

        MxText {
            Layout.fillWidth: true
            basePixelSize: 11
            color: Design.textMuted
            wrapMode: Text.WordWrap
            text: "CPU-gerenderte Vektor-Icons (0 GPU-Shader, 4-Stufen-Fallback auf studio-clean). Eigene Icon-Ordner in "
                  + IconRegistry.userIconsDir + " werden per Hot-Reload live erkannt."
        }

        // ─── ICON-SET AUSWAHL ───
        Flow {
            Layout.fillWidth: true
            spacing: 6

            Repeater {
                model: IconRegistry.availableSets
                delegate: MxButton {
                    label: (modelData.isCustom ? "🧩 " : "◈ ") + modelData.name
                    compact: true
                    activeState: Design.iconSetId === modelData.id
                    onClicked: Design.setActiveIconSetId(modelData.id)
                }
            }
        }

        // ─── LIVE-ICON-VORSCHAULEISTE (inkl. untinted brand-badge) ───
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 58
            radius: Design.radiusControl
            color: Design.surfaceElevated
            border.width: Math.max(1, Design.borderWidth)
            border.color: Design.cardBorder

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 12
                anchors.rightMargin: 12
                spacing: 12

                Repeater {
                    model: iconThemeCard.previewIconNames
                    delegate: MxIcon {
                        name: modelData
                        iconSize: 32
                        haloEnabled: true
                        tintColor: index === 0 ? Design.accent : Design.textPrimary
                    }
                }

                Item { Layout.fillWidth: true }

                MxText {
                    isMono: true
                    basePixelSize: 10
                    color: Design.textMuted
                    text: Design.iconSetId + " · v" + IconRegistry.iconSetVersion
                }
            }
        }

        // ─── SOUNDPACK (cosmos-chime | matrix-click | silent) & LAUTSTÄRKE ───
        Flow {
            Layout.fillWidth: true
            spacing: 6

            Repeater {
                model: iconThemeCard.soundPacksModel
                delegate: MxButton {
                    label: modelData.label
                    compact: true
                    activeState: modelData.id === ""
                        ? (Design.soundPack !== "cosmos-chime" && Design.soundPack !== "matrix-click" && Design.soundPack !== "silent")
                        : (Design.soundPack === modelData.id)
                    onClicked: Design.setActiveSoundPack(modelData.id)
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            MxButton {
                label: SoundEngine.muted ? "🔇 Ton aus" : "🔊 Systemklänge aktiv"
                compact: true
                activeState: !SoundEngine.muted
                onClicked: SoundEngine.muted = !SoundEngine.muted
            }
            MxSlider {
                Layout.fillWidth: true
                from: 0.0; to: 1.0; stepSize: 0.05
                value: SoundEngine.volume
                onMoved: function(val) { SoundEngine.volume = val }
            }
            MxButton {
                label: "🎵 Probeton"
                variant: "soft"
                compact: true
                onClicked: SoundEngine.playPreview()
            }
        }

        // ─── 1-KLICK .MXTHEME (ZIP) EXPORT / IMPORT & HINTERGRUNDBILD ───
        Flow {
            Layout.fillWidth: true
            spacing: 8

            MxButton {
                label: "📦 1-Klick .mxtheme exportieren (ZIP)"
                variant: "primary"
                compact: true
                onClicked: Design.exportActiveTheme()
            }
            MxButton {
                label: "📥 .mxtheme / Paket importieren …"
                variant: "soft"
                compact: true
                onClicked: iconThemeCard.requestThemeFilePicker()
            }
            MxButton {
                label: "🖼️ Hintergrundbild wählen …"
                variant: "soft"
                compact: true
                onClicked: iconThemeCard.requestWallpaperFilePicker()
            }
            MxButton {
                visible: Design.customWallpaperPath.length > 0
                label: "✕ Bild entfernen"
                variant: "ghost"
                compact: true
                onClicked: Design.clearCustomWallpaper()
            }
            MxButton {
                label: "↺ Paket-Werkszustand"
                variant: "ghost"
                compact: true
                onClicked: Design.resetDesignCustomizations()
            }
        }
    }
}
