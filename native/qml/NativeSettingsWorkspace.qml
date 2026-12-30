import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "settings"

Rectangle {
    id: workspaceRoot
    color: Design.bg

    property string centerId: "settings"
    property string initialBranch: ""
    property string currentBranch: ""

    signal backToDesktopRequested()
    signal openModelSelectorRequested()
    signal openMemoryInspectorRequested()
    signal launchSpecialAppRequested(string appId)

    function defaultBranchForCenter(cid) {
        const meta = ConfigEngine.centerMeta(cid);
        if (meta && meta.defaultBranch) return String(meta.defaultBranch);
        if (cid === "ai-center") return "intelligence";
        if (cid === "network-center") return "network";
        return SettingsEngine.lifeWorld === "barrierefrei" ? "accessibility" : "appearance";
    }

    function activateBranch(branchId) {
        if (!branchId || branchId.length === 0) return;
        workspaceRoot.currentBranch = branchId;
        SettingsEngine.activeBranch = branchId;
    }

    function openOrSwitchCenter(targetCenterId, targetBranchId, sideBySide) {
        const meta = ConfigEngine.centerMeta(targetCenterId);
        const appType = String(meta.appType || targetCenterId);
        const title = String(meta.title || targetCenterId);
        const icon = String(meta.fallbackIcon || "⚙️");
        const branch = (targetBranchId && targetBranchId.length > 0) ? targetBranchId : defaultBranchForCenter(targetCenterId);

        if (!sideBySide && DesktopGrid.activeFullStageId !== "") {
            DesktopGrid.spawnFullStageCapsule(appType, title, icon, branch);
        } else {
            DesktopGrid.spawnCapsule(appType, title, icon, branch, false);
        }
    }

    Component.onCompleted: {
        const startBranch = initialBranch.length > 0 ? initialBranch : defaultBranchForCenter(centerId);
        activateBranch(startBranch);
    }

    onInitialBranchChanged: {
        if (initialBranch.length > 0) activateBranch(initialBranch);
    }

    readonly property var schemaRowsForActiveBranch: {
        void(ConfigEngine.revision);
        if (workspaceRoot.currentBranch === "linux-root" || workspaceRoot.currentBranch === "linux-net" || workspaceRoot.currentBranch === "profiles")
            return [];
        return ConfigEngine.settingsForBranch(workspaceRoot.centerId, workspaceRoot.currentBranch);
    }

    MxModelSelectorOverlay {
        id: localSettingsModelPicker
        anchors.fill: parent
        z: 900
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 10

        MxAirbagBanner {}

        SettingsControlDeckBar {
            Layout.fillWidth: true
            centerId: workspaceRoot.centerId
            activeBranch: workspaceRoot.currentBranch
            onCloseRequested: workspaceRoot.backToDesktopRequested()
            onBranchSelected: function(bId) { workspaceRoot.activateBranch(bId) }
            onSwitchOrSpawnCenterRequested: function(tCenter, tBranch, sideBySide) {
                if (tCenter === workspaceRoot.centerId && !sideBySide) {
                    workspaceRoot.activateBranch(tBranch);
                } else {
                    workspaceRoot.openOrSwitchCenter(tCenter, tBranch, sideBySide);
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 12

            SettingsTreeTrunkNav {
                visible: workspaceRoot.width >= 680
                Layout.preferredWidth: 272
                Layout.fillHeight: true
                centerId: workspaceRoot.centerId
                activeBranch: workspaceRoot.currentBranch
                onBranchClicked: function(bId) { workspaceRoot.activateBranch(bId) }
            }

            ColumnLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 8

                // Kompakte Ast-Pille bei schmalem Seiten-Dock (< 680 px)
                MxSelect {
                    visible: workspaceRoot.width < 680
                    Layout.fillWidth: true
                    options: {
                        void(ConfigEngine.revision);
                        const raw = ConfigEngine.branchesForCenter(workspaceRoot.centerId);
                        const out = [];
                        for (let i = 0; i < raw.length; ++i) {
                            out.push({ id: raw[i].id, name: raw[i].icon + " " + raw[i].title });
                        }
                        return out;
                    }
                    currentId: workspaceRoot.currentBranch
                    onSelected: function(chosenId) { workspaceRoot.activateBranch(chosenId) }
                }

                ScrollView {
                    id: stageScroll
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

                    ColumnLayout {
                        width: Math.max(320, stageScroll.availableWidth - 10)
                        spacing: 12

                        // Deklarative Schema-Karten (mit ● Geändert-Punkt, Herkunft & ↺ Standard)
                        ColumnLayout {
                            visible: workspaceRoot.schemaRowsForActiveBranch.length > 0
                            Layout.fillWidth: true
                            spacing: 8

                            Text {
                                text: "⚡ SCHNELL-SCHALTER & REIN-DELTA (" + workspaceRoot.schemaRowsForActiveBranch.length + ")"
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                                font.weight: Font.Medium
                            }

                            Repeater {
                                model: workspaceRoot.schemaRowsForActiveBranch
                                delegate: MxSettingRow {
                                    itemData: modelData
                                }
                            }
                        }

                        // ─── SÄULE 1: 🎻 KI-ZENTRALE ───
                        KiOrchesterStage {
                            visible: workspaceRoot.currentBranch === "intelligence" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                            onRequestModelPicker: function(titleText, currentModel, localOnly, callbackFn) {
                                localSettingsModelPicker.openForTarget(titleText, currentModel, localOnly, callbackFn)
                            }
                        }

                        KiEnginesStage {
                            visible: workspaceRoot.currentBranch === "engines" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        SpracheStimmeStage {
                            visible: workspaceRoot.currentBranch === "voice" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        ModuleKonferenzStage {
                            visible: (workspaceRoot.currentBranch === "conference" || workspaceRoot.currentBranch === "modules") && !ConfigEngine.onlyModifiedFilter
                            activeBranch: workspaceRoot.currentBranch
                            Layout.fillWidth: true
                            onOpenModelSelectorForSeat: function(seatIdx, currentModelId) {
                                localSettingsModelPicker.openForTarget("Konferenz-Stuhl #" + (seatIdx + 1), currentModelId, false, function(chosenId) {
                                    Conference.setSeatModel(seatIdx, chosenId)
                                })
                            }
                        }

                        // ─── SÄULE 2: 🌐 HAUS & NETZWERK ───
                        VerbindungenNetzwerkStage {
                            visible: workspaceRoot.currentBranch === "network" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        SystemCockpitView {
                            visible: workspaceRoot.currentBranch === "cockpit-live" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                            implicitHeight: 560
                        }

                        LinuxRootStage {
                            visible: workspaceRoot.currentBranch === "linux-net"
                            Layout.fillWidth: true
                            filterCenter: "network-center"
                            filterBranch: "linux-net"
                        }

                        // ─── SÄULE 3: ⚙️ SYSTEM-EINSTELLUNGEN ───
                        AussehenLebensweltStage {
                            visible: workspaceRoot.currentBranch === "appearance" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        RechtschreibungStage {
                            visible: workspaceRoot.currentBranch === "spelling" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        ProfileSnapshotsStage {
                            visible: workspaceRoot.currentBranch === "profiles"
                            Layout.fillWidth: true
                        }

                        KontoSicherheitStage {
                            visible: workspaceRoot.currentBranch === "account" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        BenutzerRaeumeStage {
                            visible: workspaceRoot.currentBranch === "users" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        SpeicherSchlossStage {
                            visible: workspaceRoot.currentBranch === "storage" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                            onOpenMemoryInspectorRequested: workspaceRoot.openMemoryInspectorRequested()
                        }

                        LinuxRootStage {
                            visible: workspaceRoot.currentBranch === "linux-root"
                            Layout.fillWidth: true
                            filterCenter: "settings"
                            filterBranch: "linux-root"
                        }

                        SystemBackupStage {
                            visible: workspaceRoot.currentBranch === "system" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }

                        BarrierefreiheitStage {
                            visible: workspaceRoot.currentBranch === "accessibility" && !ConfigEngine.onlyModifiedFilter
                            Layout.fillWidth: true
                        }
                    }
                }
            }
        }
    }
}
