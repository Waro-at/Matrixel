import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: rootStage
    spacing: 12
    property string filterCenter: "settings"
    property string filterBranch: "linux-root"

    readonly property var rootSchemaRows: {
        void(ConfigEngine.revision);
        return ConfigEngine.settingsForBranch(rootStage.filterCenter, rootStage.filterBranch);
    }

    // 1) mlock-Sudo-RAM-Tresor
    MxCard {
        Layout.fillWidth: true
        tintRole: RootBroker.unlocked ? "emerald" : "amber"
        padding: 12

        ColumnLayout {
            width: parent.width
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: RootBroker.unlocked
                          ? ("🔓 Linux-Root-Tresor im mlock-RAM aktiv (noch " + Math.floor(RootBroker.remainingSeconds / 60) + "m " + (RootBroker.remainingSeconds % 60) + "s)")
                          : "🔒 Linux-Root-Steuerung (mlock-RAM-Tresor · 0 Bytes Passwort auf SSD)"
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 14
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    label: "🔄 Live-Werte lesen"
                    onClicked: RootBroker.refreshSystemState()
                }

                MxButton {
                    visible: RootBroker.unlocked
                    compact: true
                    variant: "danger"
                    label: "🔒 Sofort sperren (Zero-Wipe)"
                    onClicked: RootBroker.lockRootNow()
                }
            }

            Text {
                text: RootBroker.statusText + "  ·  Kernel " + RootBroker.kernelRelease + "  ·  Laufzeit " + RootBroker.uptimeText
                color: Design.textMuted
                font.family: Design.fontMono
                font.pixelSize: 11
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            RowLayout {
                visible: !RootBroker.unlocked
                Layout.fillWidth: true
                spacing: 8

                MxInput {
                    id: sudoPassField
                    Layout.fillWidth: true
                    echoMode: TextInput.Password
                    placeholderText: "Sudo-Passwort für zeitbegrenzte RAM-Freigabe eingeben…"
                    onAccepted: {
                        const mins = Number(ConfigEngine.getValue("linux.rootSessionMinutes") || 10);
                        if (RootBroker.unlockRoot(text, mins)) text = "";
                    }
                }

                MxButton {
                    variant: "primary"
                    label: "🔓 Für " + String(ConfigEngine.getValue("linux.rootSessionMinutes") || 10) + " Min. entsperren"
                    onClicked: {
                        const mins = Number(ConfigEngine.getValue("linux.rootSessionMinutes") || 10);
                        if (RootBroker.unlockRoot(sudoPassField.text, mins)) sudoPassField.text = "";
                    }
                }
            }
        }
    }

    // 2) Deklarative Kernel-/System-Schalter aus linux-root.schema.json
    Repeater {
        model: rootStage.rootSchemaRows
        delegate: MxSettingRow {
            itemData: modelData
        }
    }

    // 3) Systemd-Dienste live verwalten
    MxCard {
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                text: "⚙️ Linux-Systemdienste (systemd live)"
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 13
                font.weight: Font.Medium
            }

            Repeater {
                model: RootBroker.managedServices
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 42
                    radius: Design.radiusInput
                    color: Design.cardBg
                    border.width: 1
                    border.color: Design.border

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 8

                        Text { text: modelData.icon; font.pixelSize: 15 }

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 1
                            Text {
                                text: modelData.title + " (" + modelData.unit + ")"
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            Text {
                                text: "Status: " + modelData.stateText + (modelData.autostart ? " · Autostart aktiv" : " · manuell")
                                color: modelData.running ? Design.accent : Design.textMuted
                                font.family: Design.fontMono
                                font.pixelSize: 10
                            }
                        }

                        MxButton {
                            compact: true
                            variant: modelData.running ? "primary" : "soft"
                            label: modelData.running ? "⏹ Stopp" : "▶ Starten"
                            onClicked: RootBroker.setSystemdServiceState(modelData.unit, !modelData.running, modelData.autostart)
                        }

                        MxButton {
                            compact: true
                            variant: modelData.autostart ? "success" : "soft"
                            label: modelData.autostart ? "✓ Boot" : "Boot aus"
                            onClicked: RootBroker.setSystemdServiceState(modelData.unit, modelData.running, !modelData.autostart)
                        }
                    }
                }
            }
        }
    }

    // 4) Automatische /etc-Backups mit 1-Klick-Wiederherstellung
    MxCard {
        visible: RootBroker.rootBackups.length > 0
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 6

            Text {
                text: "🛡️ Automatische Systemdatei-Sicherungen vor Root-Änderungen (" + RootBroker.rootBackups.length + ")"
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 13
                font.weight: Font.Medium
            }

            Repeater {
                model: RootBroker.rootBackups
                delegate: RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: modelData.createdAt + " · " + modelData.targetPath + " (" + modelData.reason + ")"
                        color: Design.textMuted
                        font.family: Design.fontMono
                        font.pixelSize: 11
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                    MxButton {
                        compact: true
                        variant: "soft"
                        label: "⏪ Wiederherstellen"
                        onClicked: RootBroker.restoreRootBackup(modelData.id)
                    }
                }
            }
        }
    }
}
