import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: profRoot
    spacing: 12

    property string diffSnapshotId: ""
    property string diffSnapshotName: ""
    property var diffRows: []

    readonly property var modifiedRows: {
        void(ConfigEngine.revision);
        return ConfigEngine.allModifiedSettings();
    }

    MxCard {
        Layout.fillWidth: true
        tintRole: "sky"
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    text: "📸 Neues Einstellungs-Profil / Schnappschuss anlegen"
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 14
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }
                Text {
                    text: "Persönliche Delta-Datei (0700): " + ConfigEngine.modifiedCount + " Abweichungen"
                    color: Design.accent
                    font.family: Design.fontMono
                    font.pixelSize: 11
                    font.weight: Font.Medium
                }
            }

            Text {
                text: "Speichert deinen aktuellen Zustand über alle 3 Zentralen hinweg (KI-Zentrale, Haus & Netzwerk, System) als benanntes Profil."
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                MxInput {
                    id: snapNameField
                    Layout.preferredWidth: 240
                    placeholderText: "Profilname (z. B. Abend-Modus, Büro, Vor Test)…"
                }
                MxInput {
                    id: snapNoteField
                    Layout.fillWidth: true
                    placeholderText: "Optionale Kurznotiz…"
                }
                MxButton {
                    variant: "primary"
                    label: "📸 Schnappschuss sichern"
                    onClicked: {
                        const nm = snapNameField.text.trim().length > 0 ? snapNameField.text.trim() : "Schnappschuss";
                        if (ConfigEngine.createSnapshot(nm, snapNoteField.text.trim())) {
                            snapNameField.text = "";
                            snapNoteField.text = "";
                        }
                    }
                }
            }
        }
    }

    // Gespeicherte Profile + Live-Diff-Vorschau
    MxCard {
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                text: "🗂️ Gespeicherte Profile & Schnappschüsse (" + ConfigEngine.snapshots.length + ")"
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 13
                font.weight: Font.Medium
            }

            Text {
                visible: ConfigEngine.snapshots.length === 0
                text: "Noch kein Schnappschuss angelegt. Vor jedem Profilwechsel oder Komplett-Reset legt Matrixel zusätzlich ein Auto-Backup an."
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
            }

            Repeater {
                model: ConfigEngine.snapshots
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 46
                    radius: Design.radiusInput
                    color: Design.cardBg
                    border.width: 1
                    border.color: profRoot.diffSnapshotId === modelData.id ? Design.accent : Design.border

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 8

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 1
                            Text {
                                text: "📸 " + modelData.name + "  ·  " + modelData.createdAt
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            Text {
                                text: (modelData.note && modelData.note.length > 0 ? modelData.note + " · " : "") + modelData.deltaCount + " gespeicherte Delta-Schlüssel"
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                        }

                        MxButton {
                            compact: true
                            variant: "soft"
                            label: "🔍 Diff prüfen"
                            onClicked: {
                                profRoot.diffSnapshotId = modelData.id;
                                profRoot.diffSnapshotName = modelData.name;
                                profRoot.diffRows = ConfigEngine.previewSnapshotDiff(modelData.id);
                            }
                        }

                        MxButton {
                            compact: true
                            variant: "primary"
                            label: "▶️ Aktivieren"
                            onClicked: ConfigEngine.applySnapshot(modelData.id)
                        }

                        MxButton {
                            compact: true
                            variant: "danger"
                            label: "🗑️"
                            onClicked: {
                                if (profRoot.diffSnapshotId === modelData.id) {
                                    profRoot.diffSnapshotId = "";
                                    profRoot.diffRows = [];
                                }
                                ConfigEngine.deleteSnapshot(modelData.id);
                            }
                        }
                    }
                }
            }

            // Diff-Vorschau-Box
            Rectangle {
                visible: profRoot.diffSnapshotId.length > 0
                Layout.fillWidth: true
                implicitHeight: diffCol.implicitHeight + 16
                radius: Design.radiusInput
                color: Design.bg
                border.width: 1
                border.color: Design.accent

                ColumnLayout {
                    id: diffCol
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 8
                    spacing: 4

                    RowLayout {
                        Layout.fillWidth: true
                        Text {
                            text: "🔍 Abweichungen zu „" + profRoot.diffSnapshotName + "“ (" + profRoot.diffRows.length + ")"
                            color: Design.accent
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            font.weight: Font.Medium
                            Layout.fillWidth: true
                        }
                        MxButton {
                            compact: true
                            variant: "ghost"
                            label: "✕"
                            onClicked: { profRoot.diffSnapshotId = ""; profRoot.diffRows = []; }
                        }
                    }

                    Text {
                        visible: profRoot.diffRows.length === 0
                        text: "✓ Dein aktueller Stand stimmt bereits exakt mit diesem Profil überein."
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 11
                    }

                    Repeater {
                        model: profRoot.diffRows
                        delegate: Text {
                            text: "• " + modelData.title + ":  aktuell „" + modelData.currentValue + "“  →  Profil „" + modelData.snapshotValue + "“"
                            color: Design.textPrimary
                            font.family: Design.fontMono
                            font.pixelSize: 11
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }
                    }
                }
            }
        }
    }

    // Reines Delta: Alle aktuell vom Standard abweichenden Werte
    MxCard {
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2
                    Text {
                        text: "● Meine verstellten Einstellungen (Reines Delta: " + profRoot.modifiedRows.length + ")"
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 13
                        font.weight: Font.Medium
                    }
                    Text {
                        text: "Datei: " + ConfigEngine.userOverridesPath
                        color: Design.textMuted
                        font.family: Design.fontMono
                        font.pixelSize: 10
                        elide: Text.ElideMiddle
                        Layout.fillWidth: true
                    }
                }

                MxButton {
                    visible: profRoot.modifiedRows.length > 0
                    compact: true
                    variant: "warning"
                    label: "↺ Alle persönlichen Abweichungen zurückstellen"
                    onClicked: ConfigEngine.resetAllUserOverrides()
                }
            }

            Text {
                visible: profRoot.modifiedRows.length === 0
                text: "✨ Sauberer Werks-/Lebenswelt-Stand: Keine unnötigen Überschreibungen in deiner overrides.json."
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
            }

            Repeater {
                model: profRoot.modifiedRows
                delegate: MxSettingRow {
                    itemData: modelData
                }
            }
        }
    }
}
