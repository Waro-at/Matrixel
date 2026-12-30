import Matrixel.Native 1.0
import QtQuick
import QtQuick.Layouts
import "components"

MxCard {
    id: compassCard
    property var openWindowsList: []
    property var recentFilesList: []
    padding: 10

    ColumnLayout {
        anchors.fill: parent
        spacing: 8

        Text {
            text: "🧭 Jetzt im Haus aktiv"
            color: Design.textPrimary
            font.family: Design.fontSans
            font.pixelSize: 13
            font.weight: Font.Medium
        }

        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 58
            radius: Design.radiusInput
            color: Design.withAlpha(Design.bg, 0.55)
            border.width: 1
            border.color: Design.cardBorder

            ColumnLayout {
                anchors.fill: parent
                anchors.margins: 8
                spacing: 5

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: "CPU " + Cockpit.cpuPercent + "% · RAM " + Cockpit.ramPercent + "% · GPU " + Cockpit.gpuTempC + "°C"
                        color: Design.textPrimary
                        font.family: Design.fontMono
                        font.pixelSize: 10
                        Layout.fillWidth: true
                    }
                    Text {
                        text: Cockpit.piLanOnline ? "🍓 1-TB-Pi LAN" : (Cockpit.piTailscaleOnline ? "🌍 Pi Tailscale" : "💻 Lokal")
                        color: Design.accent
                        font.family: Design.fontMono
                        font.pixelSize: 10
                        font.weight: Font.Medium
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8

                    MxButton {
                        compact: true
                        variant: "ghost"
                        text: Cockpit.audioMuted ? "🔇 Stumm" : ("🔊 " + Cockpit.audioVolume + "%")
                        onClicked: Cockpit.toggleAudioMute()
                    }

                    Item {
                        id: slimVolSlider
                        Layout.fillWidth: true
                        height: 18
                        readonly property real ratio: Math.max(0, Math.min(1, Cockpit.audioVolume / 100.0))

                        Rectangle {
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            height: 6
                            radius: Math.min(3, Design.radiusTrack)
                            color: Design.withAlpha(Design.border, 0.85)

                            Rectangle {
                                width: Math.round(parent.width * slimVolSlider.ratio)
                                height: parent.height
                                radius: Math.min(3, Design.radiusTrack)
                                color: Cockpit.audioMuted ? Design.textMuted : Design.accent
                            }
                        }

                        Rectangle {
                            width: 12
                            height: 12
                            radius: Math.min(6, Design.radiusTrack)
                            x: Math.round((slimVolSlider.width - width) * slimVolSlider.ratio)
                            anchors.verticalCenter: parent.verticalCenter
                            color: Cockpit.audioMuted ? Design.textMuted : Design.accent
                            border.width: 1.5
                            border.color: Design.cardBg
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            function updateVol(mx) {
                                const pct = Math.round(Math.max(0, Math.min(1, mx / Math.max(1, width))) * 100);
                                Cockpit.setAudioVolume(pct);
                            }
                            onPressed: function(m) { updateVol(m.x) }
                            onPositionChanged: function(m) { if (pressed) updateVol(m.x) }
                            onWheel: function(w) {
                                const step = w.angleDelta.y > 0 ? 5 : -5;
                                Cockpit.setAudioVolume(Math.max(0, Math.min(100, Cockpit.audioVolume + step)));
                            }
                        }
                    }
                }
            }
        }

        Text {
            text: "🪟 Offene Fenster (" + compassCard.openWindowsList.length + ")"
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 11
            font.weight: Font.Medium
        }

        ListView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 4
            model: compassCard.openWindowsList

            delegate: Rectangle {
                width: ListView.view.width
                height: 34
                radius: Design.radiusInput
                color: Design.withAlpha(Design.cardBg, 0.65)
                border.width: 1
                border.color: Design.cardBorder

                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 8
                    anchors.rightMargin: 6
                    spacing: 6
                    Text { text: modelData.icon || "🪟"; font.pixelSize: 13 }
                    Text {
                        text: modelData.title || ""
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                    Text {
                        text: modelData.realmLabel || ""
                        color: Design.textMuted
                        font.family: Design.fontMono
                        font.pixelSize: 9
                    }
                    MxButton {
                        compact: true
                        variant: "ghost"
                        text: "✕"
                        tooltip: "Fenster schließen"
                        onClicked: Qt.callLater(function() { DesktopGrid.closeCapsule(modelData.instanceId) })
                    }
                }
            }
        }

        Text {
            visible: compassCard.recentFilesList.length > 0
            text: "🕘 Zuletzt in deiner Heimat"
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 11
            font.weight: Font.Medium
        }

        Repeater {
            model: compassCard.recentFilesList
            delegate: Rectangle {
                Layout.fillWidth: true
                height: 26
                radius: Design.radiusInput
                color: recMa.containsMouse ? Design.withAlpha(Design.accent, 0.14) : "transparent"

                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 6
                    anchors.rightMargin: 6
                    spacing: 6
                    Text { text: modelData.kiLocked ? "🔒" : "📄"; font.pixelSize: 11 }
                    Text {
                        text: modelData.name || ""
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        elide: Text.ElideMiddle
                        Layout.fillWidth: true
                    }
                    Text {
                        text: modelData.timeLabel || ""
                        color: Design.textMuted
                        font.family: Design.fontMono
                        font.pixelSize: 9
                    }
                }

                MouseArea {
                    id: recMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: FileMgr.openQuickLook(modelData.path)
                }
            }
        }
    }
}
