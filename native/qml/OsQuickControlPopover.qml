import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: popOverlay
    visible: false
    anchors.fill: parent
    z: 920
    color: Design.withAlpha(Design.overlayBackdrop, 0.35)

    signal openFullSettingsRequested()
    signal openDesignGalleryRequested()

    MouseArea {
        anchors.fill: parent
        onClicked: popOverlay.visible = false
    }

    MxCard {
        width: 368
        anchors.top: parent.top
        anchors.right: parent.right
        anchors.topMargin: 58
        anchors.rightMargin: 12
        padding: 14
        activeHighlight: true

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            width: 340
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: SettingsEngine.greetingLine
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 13
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                }
                MxButton { compact: true; variant: "icon"; iconText: "✕"; onClicked: popOverlay.visible = false }
            }

            // 1) 1-Klick Profil-Umschalter (Walter / Romana / Kind / Gast)
            Text { text: "Aktives Haus-Profil"; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10; font.weight: Font.Medium }
            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: [
                        { n: "Walter", ic: "🦊" },
                        { n: "Romana", ic: "🌸" },
                        { n: "Kind",   ic: "🐯" },
                        { n: "Gast",   ic: "👤" }
                    ]
                    delegate: MxButton {
                        Layout.fillWidth: true
                        compact: true
                        activeState: SettingsEngine.activeUserName === modelData.n
                        iconText: modelData.ic
                        text: modelData.n
                        onClicked: {
                            SettingsEngine.switchUserProfile(modelData.n);
                            StageCtrl.showOsToast(modelData.ic + " Profil aktiv: " + modelData.n);
                        }
                    }
                }
            }

            // 2) Lebenswelten-Schnellwahl
            Text { text: "OS-Lebenswelt"; color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10; font.weight: Font.Medium }
            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: [
                        { id: "wohnzimmer", lbl: "Wohnzimmer", ic: "🏠" },
                        { id: "hacker",     lbl: "Hacker",     ic: "💻" },
                        { id: "barrierefrei", lbl: "Barrierefrei", ic: "🐯" }
                    ]
                    delegate: MxButton {
                        Layout.fillWidth: true
                        compact: true
                        activeState: SettingsEngine.lifeWorld === modelData.id
                        iconText: modelData.ic
                        text: modelData.lbl
                        onClicked: {
                            SettingsEngine.lifeWorld = modelData.id;
                            if (modelData.id === "hacker") StageCtrl.focusMode = 1;
                            if (modelData.id === "barrierefrei") VoiceTig.tigerenteActive = true;
                            StageCtrl.showOsToast(modelData.ic + " Lebenswelt: " + modelData.lbl);
                        }
                    }
                }
            }

            // 3) PipeWire Lautstärke-Regler
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxButton {
                    compact: true
                    variant: Cockpit.audioMuted ? "danger" : "soft"
                    iconText: Cockpit.audioMuted ? "🔇" : "🔊"
                    onClicked: Cockpit.toggleAudioMute()
                }
                Slider {
                    Layout.fillWidth: true
                    from: 0; to: 130; stepSize: 5
                    value: Cockpit.audioVolume
                    onMoved: Cockpit.setAudioVolume(Math.round(value))
                }
                Text {
                    text: Cockpit.audioVolume + "%"
                    color: Design.textPrimary
                    font.family: Design.fontMono
                    font.pixelSize: 11
                }
            }

            // 4) Schnellkacheln (Hell/Dunkel, Zöllner, Tigerente, Design)
            GridLayout {
                Layout.fillWidth: true
                columns: 2
                rowSpacing: 6
                columnSpacing: 6

                MxButton {
                    Layout.fillWidth: true
                    variant: "soft"
                    iconText: Design.darkMode ? "🌙" : "☀️"
                    text: Design.modeLabel
                    onClicked: Design.toggleDarkMode()
                }
                MxButton {
                    Layout.fillWidth: true
                    variant: "soft"
                    iconText: Design.activeIcon
                    text: Design.activeName
                    onClicked: { popOverlay.visible = false; popOverlay.openDesignGalleryRequested(); }
                }
                MxButton {
                    Layout.fillWidth: true
                    variant: Orchester.zoellnerEnabled ? "success" : "soft"
                    iconText: "🛡️"
                    text: Orchester.zoellnerEnabled ? "Zöllner AN" : "Zöllner AUS"
                    onClicked: Orchester.zoellnerEnabled = !Orchester.zoellnerEnabled
                }
                MxButton {
                    Layout.fillWidth: true
                    variant: VoiceTig.tigerenteActive ? "warning" : "soft"
                    iconText: "🐯"
                    text: VoiceTig.tigerenteActive ? "Tigerente AN" : "Tigerente AUS"
                    onClicked: VoiceTig.tigerenteActive = !VoiceTig.tigerenteActive
                }
            }

            Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

            MxButton {
                Layout.fillWidth: true
                variant: "primary"
                iconText: "⚙️"
                text: "Alle System- & KI-Einstellungen öffnen (Strg+,)"
                onClicked: {
                    popOverlay.visible = false;
                    popOverlay.openFullSettingsRequested();
                }
            }
        }
    }
}
