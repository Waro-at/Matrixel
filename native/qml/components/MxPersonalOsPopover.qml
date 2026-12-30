import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

/**
 * Persönlicher KI-OS-Umbau (Unversehrt -> Leicht versehrt -> Schwer versehrt):
 * Ändert live über MxPersonalOsAdapter alle MxWindowBase-Erben, MxIconRow-Reihen und Magnet-Kacheln.
 */
MxPopover {
    id: adaptPop
    preferredWidth: 420
    padding: 12

    ColumnLayout {
        width: parent.width
        spacing: 9

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                Layout.fillWidth: true
                text: "🧬 Betriebssystem persönlich anpassen"
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 14
                font.weight: Font.Medium
            }
            MxButton {
                visible: PersonalOs.canUndo
                compact: true
                variant: "soft"
                text: "↩ Zurück"
                onClicked: PersonalOs.undoLastAdaptation()
            }
            MxButton {
                visible: PersonalOs.isAdapted
                compact: true
                variant: "ghost"
                text: "Normal"
                onClicked: PersonalOs.resetToStandard()
            }
        }

        Text {
            Layout.fillWidth: true
            wrapMode: Text.WordWrap
            text: "Aktives Profil: " + PersonalOs.profileLabel
                  + (PersonalOs.lastAiExplanation.length > 0 ? "\n" + PersonalOs.lastAiExplanation : "")
            color: Design.accent
            font.family: Design.fontSans
            font.pixelSize: 11
        }

        Repeater {
            model: PersonalOs.availablePresets()
            delegate: Rectangle {
                id: presetCard
                required property var modelData
                readonly property bool isSel: PersonalOs.profileId === modelData.id
                Layout.fillWidth: true
                implicitHeight: pCol.implicitHeight + 14
                radius: Design.radiusBtn
                color: isSel ? Design.selectionBg : (pMa.containsMouse ? Design.surfaceElevated : Design.cardBg)
                border.width: isSel ? 1.5 : 1
                border.color: isSel ? Design.accent : Design.cardBorder

                ColumnLayout {
                    id: pCol
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.margins: 7
                    spacing: 2

                    Text {
                        Layout.fillWidth: true
                        text: modelData.icon + "  " + modelData.title
                        color: presetCard.isSel ? Design.accent : Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 12
                        font.weight: Font.Medium
                    }
                    Text {
                        Layout.fillWidth: true
                        wrapMode: Text.WordWrap
                        text: modelData.desc
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 11
                    }
                }

                MouseArea {
                    id: pMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: PersonalOs.applyPreset(String(presetCard.modelData.id))
                }
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

        Text {
            Layout.fillWidth: true
            text: "💬 Oder schildere der KI die Einschränkung in eigenen Worten:"
            color: Design.textSecondary
            font.family: Design.fontSans
            font.pixelSize: 11
            font.weight: Font.Medium
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            TextField {
                id: freeDescField
                Layout.fillWidth: true
                placeholderText: "z. B. Hand zittert, links nach Schlaganfall blind, keine Fehlklicks…"
                color: Design.textPrimary
                placeholderTextColor: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 12
                background: Rectangle {
                    radius: Design.radiusInput
                    color: Design.inputBg
                    border.width: 1
                    border.color: freeDescField.activeFocus ? Design.accent : Design.border
                }
                onAccepted: {
                    if (text.trim().length > 0) {
                        PersonalOs.adaptFromDescription(text.trim());
                        text = "";
                    }
                }
            }

            MxButton {
                variant: "primary"
                compact: true
                text: "Umbauen"
                onClicked: {
                    if (freeDescField.text.trim().length > 0) {
                        PersonalOs.adaptFromDescription(freeDescField.text.trim());
                        freeDescField.text = "";
                    }
                }
            }
        }
    }
}
