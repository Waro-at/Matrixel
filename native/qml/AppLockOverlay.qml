import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: lockLayer
    anchors.fill: parent
    z: 950
    visible: OsTools.appLocked || OsTools.alarmRinging || OsTools.magnifierActive

    // 1. WOHNZIMMER-WECKER BANNER
    Rectangle {
        visible: OsTools.alarmRinging && !OsTools.appLocked
        anchors.top: parent.top
        anchors.topMargin: 18
        anchors.horizontalCenter: parent.horizontalCenter
        width: 440
        height: 68
        radius: Design.radiusCard
        color: Design.cardBg
        border.color: Design.accent
        border.width: 2

        RowLayout {
            anchors.fill: parent
            anchors.margins: 12
            spacing: 10
            Text {
                text: "🔔 " + I18n.t("os.alarm.ringing", "Matrixel-Alarm aktiv") + ": " + OsTools.timerLabel
                color: Design.textPrimary
                font.pixelSize: 14
                font.weight: Font.Medium
                Layout.fillWidth: true
            }
            MxButton {
                text: I18n.t("os.alarm.snooze5", "+5 Min. Schlummern")
                onClicked: OsTools.snoozeAlarm5Min()
            }
            MxButton {
                primary: true
                text: I18n.t("os.alarm.dismiss", "Ausschalten")
                onClicked: OsTools.dismissAlarm()
            }
        }
    }

    // 2. WOHNZIMMER-FOKUS-LUPE LEISTE (Alt+L)
    Rectangle {
        visible: OsTools.magnifierActive && !OsTools.appLocked
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 16
        anchors.right: parent.right
        anchors.rightMargin: 16
        width: 310
        height: 48
        radius: Math.min(24, Design.radiusPanel)
        color: Design.glassBg
        border.color: Design.accent
        border.width: 1

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 14
            anchors.rightMargin: 10
            spacing: 8
            Text {
                text: "🔍 Sofa-Zoom " + Math.round(OsTools.magnifierScale * 100) + "%"
                color: Design.textPrimary
                font.pixelSize: 12
                font.weight: Font.Medium
                Layout.fillWidth: true
            }
            MxButton {
                text: "−"
                onClicked: OsTools.magnifierScale = Math.max(1.0, OsTools.magnifierScale - 0.15)
            }
            MxButton {
                text: "+"
                onClicked: OsTools.magnifierScale = Math.min(2.0, OsTools.magnifierScale + 0.15)
            }
            MxButton {
                text: "✕"
                onClicked: OsTools.magnifierActive = false
            }
        }
    }

    // 3. VOLLFLÄCHEN APP-SPERRE (SHA-256 PIN / PASSWORT)
    Rectangle {
        visible: OsTools.appLocked
        anchors.fill: parent
        color: Design.appBg

        MouseArea { anchors.fill: parent }

        MxCard {
            anchors.centerIn: parent
            width: 390
            height: 250

            ColumnLayout {
                anchors.fill: parent
                anchors.margins: 22
                spacing: 12

                Text {
                    Layout.alignment: Qt.AlignHCenter
                    text: "🔐 Matrixel-OS gesperrt"
                    color: Design.textPrimary
                    font.pixelSize: 20
                    font.weight: Font.Medium
                }
                Text {
                    Layout.alignment: Qt.AlignHCenter
                    text: OsTools.hasPinConfigured
                          ? I18n.t("appLock.placeholder", "Passwort oder PIN eingeben…")
                          : "Klicke auf Entsperren (in den Einstellungen kannst du eine PIN hinterlegen)."
                    color: Design.textMuted
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }
                MxInput {
                    id: unlockInput
                    visible: OsTools.hasPinConfigured
                    Layout.fillWidth: true
                    echoMode: TextInput.Password
                    placeholderText: I18n.t("appLock.secretInputPlaceholder", "PIN oder Passwort eingeben…")
                    onAccepted: unlockBtn.clicked()
                }
                Text {
                    id: unlockErr
                    visible: false
                    text: "Falsche PIN / falsches Passwort."
                    color: Design.danger
                    font.pixelSize: 12
                    Layout.alignment: Qt.AlignHCenter
                }
                MxButton {
                    id: unlockBtn
                    Layout.fillWidth: true
                    primary: true
                    text: "🔓 " + I18n.t("appLock.unlockButton", "Entsperren")
                    onClicked: {
                        if (OsTools.unlockWithSecret(unlockInput.text)) {
                            unlockInput.text = ""
                            unlockErr.visible = false
                        } else {
                            unlockErr.visible = true
                        }
                    }
                }
            }
        }
    }
}
