import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ScrollView {
    id: cockpitScroll
    clip: true
    contentWidth: availableWidth

    ColumnLayout {
        width: cockpitScroll.availableWidth
        spacing: 10

        // 1) CPU / RAM / RADEON RX 9070 XT TELEMETRIE
        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            MxCard {
                Layout.fillWidth: true
                tintRole: "sky"
                padding: 10
                implicitHeight: cpuCol.implicitHeight + 20
                ColumnLayout {
                    id: cpuCol; width: parent.width; spacing: 4
                    Text { text: "⚡ CPU (" + Cockpit.cpuCores + " Threads)"; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.Medium }
                    Text { text: Cockpit.cpuPercent + " %"; color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 20; font.weight: Font.Medium }
                    Text { text: Cockpit.kernelLabel; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10; elide: Text.ElideRight; Layout.fillWidth: true }
                }
            }

            MxCard {
                Layout.fillWidth: true
                tintRole: "violet"
                padding: 10
                implicitHeight: ramCol.implicitHeight + 20
                ColumnLayout {
                    id: ramCol; width: parent.width; spacing: 4
                    Text { text: "🧠 Arbeitsspeicher"; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.Medium }
                    Text { text: Cockpit.ramUsedGb.toFixed(1) + " / " + Cockpit.ramTotalGb.toFixed(0) + " GB"; color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 18; font.weight: Font.Medium }
                    Text { text: Cockpit.ramPercent + " % belegt"; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10 }
                }
            }

            MxCard {
                Layout.fillWidth: true
                tintRole: "emerald"
                padding: 10
                implicitHeight: gpuCol.implicitHeight + 20
                ColumnLayout {
                    id: gpuCol; width: parent.width; spacing: 4
                    Text { text: "🎮 " + Cockpit.gpuLabel; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.Medium; elide: Text.ElideRight; Layout.fillWidth: true }
                    Text { text: Cockpit.gpuPercent + " % · " + Cockpit.gpuTempC + " °C"; color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 18; font.weight: Font.Medium }
                    Text { text: "VRAM: " + Cockpit.vramUsedGb.toFixed(1) + " / " + Cockpit.vramTotalGb.toFixed(0) + " GB"; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10 }
                }
            }
        }

        // 2) PIPEWIRE AUDIO & ENERGIEPROFILE (Qt6::DBus)
        MxCard {
            Layout.fillWidth: true
            surfaceRole: true
            padding: 12
            implicitHeight: audioCol.implicitHeight + 24

            ColumnLayout {
                id: audioCol; width: parent.width; spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text { text: "🔊 PipeWire-Audio & Linux-Energieprofil (Qt6::DBus)"; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                    MxButton {
                        compact: true
                        variant: Cockpit.audioMuted ? "danger" : "soft"
                        text: Cockpit.audioMuted ? "🔇 Stumm" : ("🔊 " + Cockpit.audioVolume + " %")
                        onClicked: Cockpit.toggleAudioMute()
                    }
                    MxButton { compact: true; text: "−5 %"; onClicked: Cockpit.setAudioVolume(Math.max(0, Cockpit.audioVolume - 5)) }
                    MxButton { compact: true; text: "+5 %"; onClicked: Cockpit.setAudioVolume(Math.min(130, Cockpit.audioVolume + 5)) }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 6
                    Repeater {
                        model: [
                            { id: "power-saver", lbl: "🍃 Energiesparen" },
                            { id: "balanced",    lbl: "⚖️ Ausgewogen" },
                            { id: "performance", lbl: "🚀 Höchstleistung" }
                        ]
                        delegate: MxButton {
                            compact: true
                            activeState: Cockpit.powerProfile === modelData.id
                            text: modelData.lbl
                            onClicked: Cockpit.setPowerProfile(modelData.id)
                        }
                    }
                }
            }
        }

        // 3) 1-TB-PI HEIMNETZ, TAILSCALE & MULTI-PC WAKE-ON-LAN
        MxCard {
            Layout.fillWidth: true
            surfaceRole: true
            padding: 12
            implicitHeight: netCol.implicitHeight + 24

            ColumnLayout {
                id: netCol; width: parent.width; spacing: 8
                Text { text: "🍓 1-TB-Pi Heimnetz · Tailscale · Multi-PC Wake-on-LAN"; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium }
                Text {
                    text: "Netzwerk: " + Cockpit.networkStatus + " · Tailscale: " + Cockpit.tailscaleIp
                          + " · Pi-LAN: " + (Cockpit.piLanOnline ? "✅ Online" : "⚪ Offline")
                          + " · Pi-Tailscale: " + (Cockpit.piTailscaleOnline ? "✅ Online" : "⚪ Offline")
                    color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11; wrapMode: Text.WordWrap; Layout.fillWidth: true
                }

                Flow {
                    Layout.fillWidth: true; spacing: 6
                    MxButton { compact: true; variant: "primary"; iconText: "🍓"; text: "Pi-Latenz prüfen"; onClicked: Cockpit.probeHeimPi() }
                    MxButton { compact: true; iconText: "⚡"; text: "Walters PC wecken (WoL)"; onClicked: Cockpit.sendWakeOnLan("30:C5:99:CF:5F:DB", "Walters PC") }
                    MxButton { compact: true; iconText: "🌸"; text: "Romanas PC wecken (WoL)"; onClicked: Cockpit.sendWakeOnLan("9C:6B:00:C1:4C:76", "Romanas PC") }
                }

                Text {
                    visible: Cockpit.lastActionStatus.length > 0
                    text: Cockpit.lastActionStatus
                    color: Design.accent; font.family: Design.fontSans; font.pixelSize: 11
                }
            }
        }

        // 4) MULTIMONITOR & POLKIT-PRIVILEGIEN-AIRBAG
        MxCard {
            Layout.fillWidth: true
            surfaceRole: true
            padding: 12
            implicitHeight: monCol.implicitHeight + 24

            ColumnLayout {
                id: monCol; width: parent.width; spacing: 8
                RowLayout {
                    Layout.fillWidth: true
                    Text { text: "🖥️ Multimonitor (" + DisplayPolkit.screenCount + ") & 🛡️ Polkit-Privilegien-Airbag"; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                    MxButton {
                        compact: true
                        activeState: DisplayPolkit.fullscreenKiosk
                        iconText: "🖥️"
                        text: DisplayPolkit.fullscreenKiosk ? "Vollbild aktiv (F11)" : "Vollbild-Kiosk (F11)"
                        onClicked: DisplayPolkit.toggleFullscreenKiosk()
                    }
                }

                Flow {
                    Layout.fillWidth: true; spacing: 6
                    Repeater {
                        model: DisplayPolkit.screens
                        delegate: MxButton {
                            compact: true
                            iconText: "🖵"
                            text: modelData.name + " (" + modelData.geometry + ")"
                            onClicked: DisplayPolkit.moveWindowToScreen(modelData.index)
                        }
                    }
                    MxButton {
                        compact: true
                        enabled: !DisplayPolkit.polkitBusy
                        iconText: "🔑"
                        text: DisplayPolkit.polkitBusy ? "Polkit prüft…" : "Polkit-Systemcheck (pkexec)"
                        onClicked: DisplayPolkit.runPolkitSystemCheck()
                    }
                }

                Text {
                    visible: DisplayPolkit.polkitStatus.length > 0
                    text: DisplayPolkit.polkitStatus
                    color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11; wrapMode: Text.WordWrap; Layout.fillWidth: true
                }
            }
        }
    }
}
