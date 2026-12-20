import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "settings"

Rectangle {
    id: workspaceRoot
    color: SettingsEngine.presentationMode === "rollo" ? Qt.rgba(Design.bg.r, Design.bg.g, Design.bg.b, 0.94) : Design.bg

    signal backToDesktopRequested()
    signal openModelSelectorRequested()
    signal openMemoryInspectorRequested()
    signal launchSpecialAppRequested(string appId)

    property int aiSubTab: 0

    MxModelSelectorOverlay {
        id: localSettingsModelPicker
        anchors.fill: parent
        z: 900
    }

    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.top
        anchors.topMargin: SettingsEngine.presentationMode === "stage" ? 18 : 0
        width: SettingsEngine.presentationMode === "stage" ? Math.min(parent.width - 36, 1320) : parent.width
        height: SettingsEngine.presentationMode === "stage" ? parent.height - 36 : parent.height
        radius: SettingsEngine.presentationMode === "stage" ? Design.radiusModal : 0
        color: Design.surface
        border.width: SettingsEngine.presentationMode === "stage" ? 1 : 0
        border.color: Design.border

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 14
            spacing: 12

            SettingsControlDeckBar {
                Layout.fillWidth: true
                onCloseRequested: workspaceRoot.backToDesktopRequested()
            }

            RowLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 14

                SettingsTreeTrunkNav {
                    Layout.preferredWidth: 270
                    Layout.fillHeight: true
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    spacing: 10

                    RowLayout {
                        visible: SettingsEngine.activeBranch === "intelligence"
                        Layout.fillWidth: true
                        spacing: 8
                        MxButton {
                            label: "🎻 Reiter 1: Rollen & KI-Orchester"
                            variant: workspaceRoot.aiSubTab === 0 ? "primary" : "secondary"
                            onClicked: workspaceRoot.aiSubTab = 0
                        }
                        MxButton {
                            label: "🔌 Reiter 2: Motoren, Schlüssel & GPU-Server"
                            variant: workspaceRoot.aiSubTab === 1 ? "primary" : "secondary"
                            onClicked: workspaceRoot.aiSubTab = 1
                        }
                        Item { Layout.fillWidth: true }
                    }

                    ScrollView {
                        id: stageScroll
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        clip: true
                        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

                        ColumnLayout {
                            width: Math.max(360, stageScroll.availableWidth - 10)
                            spacing: 14

                            KiOrchesterStage {
                                visible: SettingsEngine.activeBranch === "intelligence" && workspaceRoot.aiSubTab === 0
                                Layout.fillWidth: true
                                onRequestModelPicker: function(titleText, currentModel, localOnly, callbackFn) {
                                    localSettingsModelPicker.openForTarget(titleText, currentModel, localOnly, callbackFn)
                                }
                            }

                            KiEnginesStage {
                                visible: SettingsEngine.activeBranch === "intelligence" && workspaceRoot.aiSubTab === 1
                                Layout.fillWidth: true
                            }

                            KontoSicherheitStage {
                                visible: SettingsEngine.activeBranch === "account" || SettingsEngine.activeBranch === "identity"
                                Layout.fillWidth: true
                            }

                            AussehenLebensweltStage {
                                visible: SettingsEngine.activeBranch === "appearance"
                                Layout.fillWidth: true
                            }

                            SpracheStimmeStage {
                                visible: SettingsEngine.activeBranch === "voice"
                                Layout.fillWidth: true
                            }

                            BenutzerRaeumeStage {
                                visible: SettingsEngine.activeBranch === "users"
                                Layout.fillWidth: true
                            }

                            VerbindungenNetzwerkStage {
                                visible: SettingsEngine.activeBranch === "network"
                                Layout.fillWidth: true
                            }

                            SpeicherSchlossStage {
                                visible: SettingsEngine.activeBranch === "storage"
                                Layout.fillWidth: true
                                onOpenMemoryInspectorRequested: workspaceRoot.openMemoryInspectorRequested()
                            }

                            SystemBackupStage {
                                visible: SettingsEngine.activeBranch === "system"
                                Layout.fillWidth: true
                            }

                            ModuleKonferenzStage {
                                visible: SettingsEngine.activeBranch === "modules" || SettingsEngine.activeBranch === "conference"
                                activeBranch: SettingsEngine.activeBranch
                                Layout.fillWidth: true
                                onOpenModelSelectorForSeat: function(seatIdx, currentModelId) {
                                    localSettingsModelPicker.openForTarget("Konferenz-Stuhl #" + (seatIdx + 1), currentModelId, false, function(chosenId) {
                                        Conference.setSeatModel(seatIdx, chosenId)
                                    })
                                }
                            }

                            BarrierefreiheitStage {
                                visible: SettingsEngine.activeBranch === "accessibility"
                                Layout.fillWidth: true
                            }
                        }
                    }
                }
            }
        }
    }
}
