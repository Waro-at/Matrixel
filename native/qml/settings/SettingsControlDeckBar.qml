import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: deck
    spacing: 8
    property string centerId: "settings"
    property string activeBranch: "appearance"

    signal closeRequested()
    signal branchSelected(string branchId)
    signal switchOrSpawnCenterRequested(string targetCenterId, string targetBranchId, bool sideBySide)

    property string searchQuery: ""
    property var searchHits: []

    readonly property var centerInfo: ConfigEngine.centerMeta(deck.centerId)

    MxCard {
        Layout.fillWidth: true
        padding: 10
        ColumnLayout {
            width: parent.width
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 6

                // 3-Säulen-Direktwahl (Linksklick = öffnen/wechseln · Rechtsklick = als 2. Fenster daneben!)
                Repeater {
                    model: ConfigEngine.centers()
                    delegate: MxButton {
                        compact: true
                        variant: modelData.id === deck.centerId ? "primary" : "soft"
                        label: modelData.fallbackIcon + " " + modelData.title
                        tooltip: modelData.sub + " (Rechtsklick: als eigenes Fenster daneben öffnen)"
                        onClicked: deck.switchOrSpawnCenterRequested(modelData.id, modelData.defaultBranch, false)
                        onRightClicked: deck.switchOrSpawnCenterRequested(modelData.id, modelData.defaultBranch, true)
                    }
                }

                Rectangle { width: 1; height: 20; color: Design.divider }

                MxButton {
                    compact: true
                    label: "🏠 Wohnzimmer"
                    variant: SettingsEngine.settingsDepth === "wohnzimmer" ? "primary" : "soft"
                    tooltip: "Ruhige Alltagsansicht mit den wichtigsten Schaltern"
                    onClicked: SettingsEngine.settingsDepth = "wohnzimmer"
                }
                MxButton {
                    compact: true
                    label: "🎛️ Cockpit"
                    variant: SettingsEngine.settingsDepth === "cockpit" ? "primary" : "soft"
                    tooltip: "Maschinenraum mit Telemetrie, Profi- & Kernel-Schrauben"
                    onClicked: SettingsEngine.settingsDepth = "cockpit"
                }

                // Reiner Delta-Filter
                MxButton {
                    compact: true
                    variant: ConfigEngine.onlyModifiedFilter ? "warning" : "soft"
                    label: "● Geändert (" + ConfigEngine.modifiedCount + ")"
                    tooltip: "Zeigt nur Einstellungen, die vom Standard abweichen"
                    onClicked: ConfigEngine.onlyModifiedFilter = !ConfigEngine.onlyModifiedFilter
                }

                MxInput {
                    id: lotseField
                    Layout.fillWidth: true
                    Layout.minimumWidth: 160
                    placeholderText: "🔍 Übergreifend suchen (KI, Netzwerk, Linux-Root, PIN, Zoom)…"
                    text: deck.searchQuery
                    onTextEdited: {
                        deck.searchQuery = text;
                        deck.searchHits = ConfigEngine.searchAll(text);
                    }
                }

                MxButton {
                    visible: SettingsEngine.undoHistoryCount > 0
                    compact: true
                    variant: "success"
                    label: "↺ Undo (" + SettingsEngine.undoHistoryCount + ")"
                    tooltip: "Zuletzt geändert: " + SettingsEngine.lastChangeLabel
                    onClicked: SettingsEngine.undoLastChange()
                }

                MxButton {
                    compact: true
                    label: "🖥️ Schreibtisch"
                    variant: "soft"
                    onClicked: deck.closeRequested()
                }
            }

            // Übergreifende Suchtreffer (springt bei Bedarf nahtlos in die andere Zentrale!)
            Flow {
                visible: deck.searchHits.length > 0
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: deck.searchHits
                    delegate: MxButton {
                        compact: true
                        variant: modelData.center === deck.centerId ? "primary" : "soft"
                        label: modelData.centerIcon + " " + modelData.title + (modelData.center !== deck.centerId ? (" (" + modelData.centerTitle + ") →") : " →")
                        tooltip: String(modelData.sub || "")
                        onClicked: {
                            if (modelData.center === deck.centerId) {
                                deck.branchSelected(modelData.id);
                            } else {
                                deck.switchOrSpawnCenterRequested(modelData.center, modelData.id, false);
                            }
                            deck.searchQuery = "";
                            deck.searchHits = [];
                        }
                    }
                }
            }

            // Live-Telemetrie im Cockpit-Modus
            RowLayout {
                visible: SettingsEngine.settingsDepth === "cockpit"
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: SettingsEngine.cockpitTelemetry
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: 42
                        radius: Design.radiusInput
                        color: Design.bg
                        border.width: 1
                        border.color: Design.border
                        ColumnLayout {
                            anchors.fill: parent
                            anchors.margins: 5
                            spacing: 1
                            Text {
                                text: modelData.code || ""
                                color: Design.accent
                                font.family: Design.fontMono
                                font.pixelSize: 10
                                font.weight: Font.Medium
                            }
                            Text {
                                text: modelData.value || ""
                                color: Design.textPrimary
                                font.pixelSize: 11
                                font.weight: Font.Medium
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                        }
                    }
                }
            }
        }
    }
}
