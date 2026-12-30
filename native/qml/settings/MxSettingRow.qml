import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

MxCard {
    id: rowCard
    Layout.fillWidth: true
    padding: 10
    property var itemData: ({})

    readonly property string sKey: String(itemData.key || "")
    readonly property string sType: String(itemData.type || "string")
    readonly property string sScope: String(itemData.scope || "user")
    readonly property string sOrigin: String(itemData.origin || "default")
    readonly property bool isMod: Boolean(itemData.modified)
    readonly property string unitSuffix: itemData.unit ? (" " + String(itemData.unit)) : ""

    readonly property string badgeText: {
        if (sOrigin === "airbag")    return "🛟 15s-Airbag";
        if (sScope === "root")       return RootBroker.unlocked ? "🐧 Linux-Root 🔓" : "🐧 Linux-Root 🔒";
        if (sOrigin === "user")      return "● Geändert";
        if (sOrigin === "machine")   return "🏠 Geräte-Wert";
        if (sOrigin === "lifeworld") return "🌱 Lebenswelt";
        return "Werksstandard";
    }

    ColumnLayout {
        width: parent.width
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 10

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 3

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6

                    Text {
                        text: String(rowCard.itemData.title || rowCard.sKey)
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 13
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }

                    Rectangle {
                        radius: Math.min(height * 0.5, Design.radiusChip)
                        implicitHeight: 19
                        implicitWidth: originLbl.implicitWidth + 12
                        color: rowCard.isMod
                               ? Design.withAlpha(Design.accent, 0.20)
                               : (rowCard.sScope === "root"
                                  ? Design.withAlpha(Design.warningBg, 0.65)
                                  : Design.withAlpha(Design.cardBg, 0.85))
                        border.width: 1
                        border.color: rowCard.isMod ? Design.accent : Design.border

                        Text {
                            id: originLbl
                            anchors.centerIn: parent
                            text: rowCard.badgeText
                            color: rowCard.isMod ? Design.accent : Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            font.weight: (rowCard.isMod || rowCard.sScope === "root") ? Font.Medium : Font.Normal
                        }
                    }
                }

                Text {
                    visible: Boolean(rowCard.itemData.description && String(rowCard.itemData.description).length > 0)
                    text: String(rowCard.itemData.description || "")
                    color: Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                }
            }

            // BOOL-Umschalter
            MxButton {
                visible: rowCard.sType === "bool"
                compact: true
                variant: Boolean(rowCard.itemData.value) ? "primary" : "soft"
                label: Boolean(rowCard.itemData.value) ? "✓ Aktiv" : "Aus"
                onClicked: ConfigEngine.setValue(rowCard.sKey, !Boolean(rowCard.itemData.value))
            }

            // ENUM-Auswahl
            MxSelect {
                visible: rowCard.sType === "enum"
                compact: true
                Layout.preferredWidth: 230
                options: rowCard.itemData.options || []
                currentId: String(rowCard.itemData.value !== undefined ? rowCard.itemData.value : "")
                onSelected: function(chosenId) {
                    ConfigEngine.setValue(rowCard.sKey, chosenId);
                }
            }

            // INT / DOUBLE-Schrittsteuerung
            RowLayout {
                visible: rowCard.sType === "int" || rowCard.sType === "double"
                spacing: 6

                MxButton {
                    compact: true
                    variant: "soft"
                    label: "−"
                    onClicked: {
                        const step = Number(rowCard.itemData.step || (rowCard.sType === "double" ? 0.05 : 1));
                        const cur = Number(rowCard.itemData.value || 0);
                        ConfigEngine.setValue(rowCard.sKey, cur - step);
                    }
                }

                Rectangle {
                    implicitWidth: 84
                    implicitHeight: 26
                    radius: Design.radiusInput
                    color: Design.inputBg
                    border.width: 1
                    border.color: Design.border
                    Text {
                        anchors.centerIn: parent
                        text: (rowCard.sType === "double"
                               ? Number(rowCard.itemData.value || 0).toFixed(2)
                               : String(Math.round(Number(rowCard.itemData.value || 0)))) + rowCard.unitSuffix
                        color: Design.textPrimary
                        font.family: Design.fontMono
                        font.pixelSize: 11
                        font.weight: Font.Medium
                    }
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    label: "+"
                    onClicked: {
                        const step = Number(rowCard.itemData.step || (rowCard.sType === "double" ? 0.05 : 1));
                        const cur = Number(rowCard.itemData.value || 0);
                        ConfigEngine.setValue(rowCard.sKey, cur + step);
                    }
                }
            }

            // 1-Klick-Reset auf Standard (entfernt Eintrag aus overrides.json!)
            MxButton {
                visible: rowCard.isMod
                compact: true
                variant: "ghost"
                label: "↺ Standard"
                tooltip: "Aus persönlichem Delta löschen · zurück auf: " + String(rowCard.itemData.defaultValue)
                onClicked: ConfigEngine.resetKey(rowCard.sKey)
            }
        }

        // STRING-Eingabezeile
        RowLayout {
            visible: rowCard.sType === "string"
            Layout.fillWidth: true
            spacing: 8

            MxInput {
                id: strField
                Layout.fillWidth: true
                text: String(rowCard.itemData.value !== undefined ? rowCard.itemData.value : "")
                onAccepted: ConfigEngine.setValue(rowCard.sKey, text)
            }

            MxButton {
                compact: true
                variant: "primary"
                label: rowCard.sScope === "root" ? "🐧 Setzen" : "Übernehmen"
                onClicked: ConfigEngine.setValue(rowCard.sKey, strField.text)
            }
        }
    }
}
