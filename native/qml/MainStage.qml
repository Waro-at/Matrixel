import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtQuick.Window
import QtWayland.Compositor
import QtWayland.Compositor.XdgShell
import "components"

WaylandCompositor {
    id: compositor
    socketName: StageCtrl.waylandSocketName
    Component.onCompleted: { defaultSeat.keymap.layout = SystemKeymapLayout }

    WaylandOutput {
        sizeFollowsWindow: true
        window: Window {
            id: root
            objectName: "mxMainWindow"
            width: 1740
            height: 1010
            visible: true
            color: Design.bg
            title: "Matrixel Native OS v" + Qt.application.version + " — " + SettingsEngine.activeUserName + " (" + Design.activeName + " · " + Design.modeLabel + ")"

            function tabMeta(tabId) {
                return topHeaderBar.tabMeta(tabId)
            }

            function openMainTab(tabId) {
                if (!tabId || tabId === "") {
                    DesktopGrid.activateFullStageCapsule("")
                    return
                }
                var meta = root.tabMeta(tabId)
                DesktopGrid.spawnFullStageCapsule(meta.appType, meta.title, meta.icon, "")
            }

            function closeMainTab(tabId) {
                var meta = root.tabMeta(tabId)
                var list = DesktopGrid.fullStageCapsules || []
                for (var i = 0; i < list.length; ++i) {
                    if (list[i].appType === meta.appType) {
                        DesktopGrid.closeCapsule(list[i].instanceId)
                        return
                    }
                }
            }

            function spawnOrFocusApp(appType, title, icon, targetPath) {
                DesktopGrid.spawnCapsule(appType, title, icon, targetPath || "", false)
            }

            Connections {
                target: DesktopGrid
                function onToastRequested(msg) { StageCtrl.showOsToast(msg) }
                function onWindowDroppedToChat(md) {
                    StageCtrl.chatSheetCollapsed = false
                    AiEngine.attachWindowContext("🪟 Fenster", md)
                    StageCtrl.showOsToast("💬 Fenster-Inhalt an KI-Chat übergeben")
                }
            }

            Connections {
                target: MiniSdk
                function onSdkToastRequested(msg) { StageCtrl.showOsToast(msg) }
            }

            Connections {
                target: StageCtrl
                function onFocusModeChanged() {
                    if (StageCtrl.focusMode === 1) root.openMainTab("atelier")
                    else if (StageCtrl.focusMode === 4) root.openMainTab("settings")
                }
            }

            Shortcut { sequence: "Ctrl+K"; onActivated: SuperDeck.openAndFocusSearch() }
            Shortcut { sequence: "Ctrl+N"; onActivated: { AiEngine.startWelcomeDraft(""); StageCtrl.chatSheetCollapsed = false } }
            Shortcut { sequence: "Ctrl+Tab"; onActivated: { AiEngine.swapWithPreviousConversation(); StageCtrl.chatSheetCollapsed = false } }
            Shortcut { sequence: "Ctrl+M"; onActivated: modelSelector.visible = true }
            Shortcut { sequence: "F3"; onActivated: { root.spawnOrFocusApp("files", "Dateien (Split)", "📁", ""); FileMgr.splitView = !FileMgr.splitView } }
            Shortcut { sequence: "Ctrl+,"; onActivated: { if (DesktopGrid.activeFullStageAppType === "settings") DesktopGrid.activateFullStageCapsule(""); else root.openMainTab("settings") } }
            Shortcut { sequence: "F11"; onActivated: DisplayPolkit.toggleFullscreenKiosk() }

            Connections {
                target: AiEngine
                function onPtySwitchedRequested() { root.spawnOrFocusApp("terminal", "Kernel-Terminal", "💻", "") }
            }

            ColumnLayout {
                anchors.fill: parent
                spacing: 0

                // OBERE HAUPTBEREICH-UMSCHALTLEISTE
                OsTopStageHeaderBar {
                    id: topHeaderBar
                    quickPopoverOpen: quickControlPopover.visible
                    onOpenMainTabRequested: function(tid) { root.openMainTab(tid) }
                    onSpawnDesktopAppRequested: function(at, t, ic, tp) { root.spawnOrFocusApp(at, t, ic, tp) }
                    onOpenModelSelectorRequested: topHeaderBar.openPrimaryModelPopup()
                    onOpenDesignSwitcherRequested: { SettingsEngine.activeBranch = "appearance"; root.openMainTab("settings"); }
                    appsPopoverOpen: appsLauncherPopover.visible
                    onToggleAppsPopoverRequested: function(btn) { appsLauncherPopover.toggleAtItem(btn) }
                    onOpenMemoryInspectorRequested: root.spawnOrFocusApp("memory", "KI-Gedächtnis", "🧠", "")
                    onOpenConferenceRequested: root.spawnOrFocusApp("conference", "KI-Konferenz", "🎙️", "")
                    onOpenTigerenteRequested: tigerentenOverlay.visible = true
                    onOpenPersonalOsRequested: function(btn) { if (personalOsPopover.visible) personalOsPopover.close(); else personalOsPopover.openBelow(btn, 0, 6); }
                    onOpenCommandPaletteRequested: SuperDeck.openAndFocusSearch()
                    onToggleQuickPopoverRequested: quickControlPopover.visible = !quickControlPopover.visible
                }

                // HAUPTBÜHNE (TRESOR | LINKE SPALTE | HAUPTBILDSCHIRM | RECHTE SPALTE & ZWEI-TEILE-ATELIER)
                Item {
                    id: stageContainer
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Layout.leftMargin: Math.round(root.width * PersonalOs.safeLeftRatio)
                    Layout.rightMargin: Math.round(root.width * PersonalOs.safeRightRatio)
                    Layout.topMargin: Math.round(root.height * PersonalOs.safeTopRatio)
                    Layout.bottomMargin: Math.round(root.height * PersonalOs.safeBottomRatio)
                    clip: true

                    property real leftDockCustomWidth: SuperDeck.defaultLeftColumnWidth
                    property real rightDockCustomWidth: 345
                    property real atelierRailCustomWidth: 390

                    readonly property bool showChatSidebar: false
                    readonly property bool sidebarDockedRight: AiEngine.sidebarDockSide === "right"
                    readonly property int activeSidebarW: showChatSidebar ? StageCtrl.sidebarWidth : 0
                    readonly property int sidebarSplitterW: showChatSidebar ? WinCfg.splitterThickness : 0
                    readonly property int arenaX: (!sidebarDockedRight && showChatSidebar) ? (activeSidebarW + sidebarSplitterW) : 0
                    readonly property int arenaWidth: Math.max(360, width - activeSidebarW - sidebarSplitterW)

                    // 0) DURCHGEHENDE BÜHNEN-ATMOSPHÄRE ÜBER ALLE SPALTEN (macht den Luftspalt neben jeder Titelperle sichtbar!)
                    Rectangle {
                        id: stageAtmoRect
                        anchors.fill: parent
                        z: -10
                        readonly property var wpStops: {
                            const list = Design.currentWallpapers || [];
                            const cur = Design.activeWallpaperPreset;
                            for (let i = 0; i < list.length; ++i) {
                                if (list[i].id === cur) return [list[i].c0, list[i].c1, list[i].c2];
                            }
                            return list.length > 0 ? [list[0].c0, list[0].c1, list[0].c2] : [Design.bg, Design.surface, Design.bg];
                        }
                        gradient: Gradient {
                            orientation: Gradient.Vertical
                            GradientStop { position: 0.0; color: stageAtmoRect.wpStops[0] }
                            GradientStop { position: 0.52; color: stageAtmoRect.wpStops[1] }
                            GradientStop { position: 1.0; color: stageAtmoRect.wpStops[2] }
                        }
                    }

                    // 1) CHATMENÜ-FENSTER (Links oder Rechts andockbar + schwebende Pille + MxSchiebeGriff)
                    NativeVaultSidebar {
                        id: leftVaultSidebar
                        visible: stageContainer.showChatSidebar
                        x: stageContainer.sidebarDockedRight ? (stageContainer.width - stageContainer.activeSidebarW + 2) : 6
                        y: 6
                        width: Math.max(0, stageContainer.activeSidebarW - 8)
                        height: parent.height - 12
                        onCollapseRequested: StageCtrl.sidebarOpen = false
                        onChatSelected: StageCtrl.chatSheetCollapsed = false
                    }

                    MxSchiebeGriff {
                        visible: stageContainer.showChatSidebar
                        orientation: Qt.Vertical
                        x: stageContainer.sidebarDockedRight
                           ? (stageContainer.width - stageContainer.activeSidebarW - stageContainer.sidebarSplitterW + 1)
                           : (stageContainer.activeSidebarW - 1)
                        y: 0
                        width: stageContainer.sidebarSplitterW
                        height: parent.height
                        onDragMoved: function(gx, gy) {
                            const lx = stageContainer.mapFromGlobal(gx, gy).x
                            const cand = stageContainer.sidebarDockedRight ? (stageContainer.width - lx) : lx
                            if (cand < WinCfg.sidebarCollapseWidth) {
                                StageCtrl.sidebarOpen = false
                            } else {
                                StageCtrl.sidebarWidth = Math.max(WinCfg.sidebarMinWidth, Math.min(WinCfg.sidebarMaxWidth, Math.round(cand)))
                            }
                        }
                        onDoubleClickedGrip: StageCtrl.sidebarOpen = false
                    }

                    // 2) GESAMTE OS-ARBEITSARENA
                    Item {
                        id: arenaSpace
                        x: stageContainer.arenaX
                        y: 0
                        width: stageContainer.arenaWidth
                        height: parent.height

                        readonly property bool hasLeftCol: DesktopGrid.leftColumnOpenCount > 0
                        readonly property bool hasRightCol: DesktopGrid.rightColumnOpenCount > 0

                        readonly property real leftColW: hasLeftCol ? stageContainer.leftDockCustomWidth : 0
                        readonly property real rightColW: hasRightCol ? stageContainer.rightDockCustomWidth : 0

                        readonly property real centerX: leftColW
                        readonly property real centerW: Math.max(280, width - leftColW - rightColW)

                        readonly property real globalChatDropX: centralSofaRollo.pillCenterX
                        readonly property real globalChatDropY: centralSofaRollo.pillCenterY

                        // 2a) LINKE OS-SEITENLEISTE (mit integriertem MxSchiebeGriff!)
                        OsSideDockColumn {
                            visible: arenaSpace.hasLeftCol
                            z: activeDragInside ? 760 : 10
                            x: 0; y: 0
                            width: arenaSpace.leftColW
                            height: parent.height
                            columnRealm: "left-column"
                            stageSpaceItem: mainCenterStage
                            totalArenaWidth: arenaSpace.width
                            chatDropX: arenaSpace.globalChatDropX
                            chatDropY: arenaSpace.globalChatDropY
                            onResizeColumnWidthRequested: function(nw) { stageContainer.leftDockCustomWidth = nw }
                            onLaunchWaylandAppRequested: function(cmd, args) { AppLauncher.launchApp(cmd, args) }
                            onOpenConferenceRequested: root.spawnOrFocusApp("conference", "KI-Konferenz", "🎙️", "")
                            onOpenSettingsRequested: root.openMainTab("settings")
                        }

                        // 2c) MITTLERER HAUPTBILDSCHIRM (Schreibtisch | Atelier-Hauptbühne | Skizzenbrett | Notizen | Werkzeuge | Einstellungen)
                        Item {
                            id: mainCenterStage
                            z: (DesktopGrid.draggingInstanceId !== "") ? 700 : 1
                            readonly property int stripPadL: leftStripWall.occupiedSpan
                            readonly property int stripPadR: rightStripWall.occupiedSpan
                            readonly property int stripPadT: topStripWall.occupiedSpan
                            readonly property int stripPadB: bottomStripWall.occupiedSpan
                            x: arenaSpace.centerX + stripPadL
                            y: stripPadT
                            width: Math.max(220, arenaSpace.centerW - stripPadL - stripPadR)
                            height: Math.max(180, parent.height - stripPadT - stripPadB)
                            Behavior on x { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
                            Behavior on y { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
                            Behavior on width { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
                            Behavior on height { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }

                            // MODUS 1: SCHREIBTISCH + VERSCHIEBBARE RASTER-FENSTER (nur aktiv, wenn kein Modus-3-Fenster die Bühne besetzt!)
                            OsDesktopWorkspace {
                                onPickWallpaperImageRequested: { filePicker.pickerTarget = "wallpaper"; filePicker.visible = true }
                                onOpenDesignGalleryRequested: { SettingsEngine.activeBranch = "appearance"; root.openMainTab("settings"); }
                                visible: DesktopGrid.activeFullStageId === ""
                                anchors.fill: parent
                                globalStageItem: mainCenterStage
                                chatDropX: arenaSpace.globalChatDropX
                                chatDropY: arenaSpace.globalChatDropY
                                onOpenSpecialWorkspaceRequested: function(tid) { root.openMainTab(tid) }
                                onOpenConferenceRequested: root.spawnOrFocusApp("conference", "KI-Konferenz", "🎙️", "")
                                onOpenSettingsRequested: root.openMainTab("settings")
                                onLaunchWaylandAppRequested: function(cmd, args) {
                                    AppLauncher.launchApp(cmd, args)
                                    StageCtrl.showOsToast("🪟 " + cmd + " gestartet")
                                }
                            }

                            // MODUS 3: HAUPTBÜHNE VOLL (beliebig viele Fenster ohne Titelpille, restlos & 100 % blickdicht, Umschalten oben!)
                            Repeater {
                                model: DesktopGrid.fullStageCapsules
                                delegate: Loader {
                                    active: true
                                    visible: DesktopGrid.activeFullStageId === modelData.instanceId
                                    anchors.fill: parent
                                    z: 40
                                    sourceComponent: OsDockSnapFrame {
                                        capsuleData: modelData
                                        stageSpaceItem: mainCenterStage
                                        chatDropX: arenaSpace.globalChatDropX
                                        chatDropY: arenaSpace.globalChatDropY
                                        inFullStage: true
                                        onLaunchWaylandAppRequested: function(c, a) { AppLauncher.launchApp(c, a) }
                                        onOpenConferenceRequested: root.spawnOrFocusApp("conference", "KI-Konferenz", "🎙️", "")
                                        onOpenSettingsRequested: root.openMainTab("settings")
                                        onOpenModelSelectorRequested: topHeaderBar.openPrimaryModelPopup()
                                        onOpenMemoryInspectorRequested: root.spawnOrFocusApp("memory", "KI-Gedächtnis", "🧠", "")
                                        onOpenPhotoPickerRequested: function(tgt) { filePicker.pickerTarget = tgt; filePicker.openPicker("images") }
                                        onRequestChatAboutWindow: function(iid) { DesktopGrid.sendCapsuleToChat(iid) }
                                    }
                                }
                            }
                        }

                        // 2d) RECHTE OS-SEITENLEISTE (mit integriertem MxSchiebeGriff links an der Innenkante!)
                        OsSideDockColumn {
                            visible: arenaSpace.hasRightCol
                            z: activeDragInside ? 760 : 10
                            x: arenaSpace.centerX + arenaSpace.centerW
                            y: 0
                            width: arenaSpace.rightColW
                            height: parent.height
                            columnRealm: "right-column"
                            stageSpaceItem: mainCenterStage
                            totalArenaWidth: arenaSpace.width
                            chatDropX: arenaSpace.globalChatDropX
                            chatDropY: arenaSpace.globalChatDropY
                            onResizeColumnWidthRequested: function(nw) { stageContainer.rightDockCustomWidth = nw }
                            onLaunchWaylandAppRequested: function(cmd, args) { AppLauncher.launchApp(cmd, args) }
                            onOpenConferenceRequested: root.spawnOrFocusApp("conference", "KI-Konferenz", "🎙️", "")
                            onOpenSettingsRequested: root.openMainTab("settings")
                        }

                        // 2f) ZENTRALES SOFA-CHAT-ROLLO (deckt mit z: 690 alle zusammengefalteten Randfenster dahinter ab!)
                        Item {
                            id: centralRolloBounds
                            x: arenaSpace.centerX
                            y: 0
                            width: arenaSpace.centerW
                            height: parent.height
                            z: (DesktopGrid.draggingInstanceId !== "") ? 320 : 690

                            SofaChatRolloOverlay {
                                id: centralSofaRollo
                                anchors.fill: parent
                                contextTitle: DesktopGrid.activeFullStageId === "" ? "Matrixel-Schreibtisch" : DesktopGrid.activeFullStageTitle
                                onOpenModelSelectorRequested: topHeaderBar.openPrimaryModelPopup()
                                onOpenFilePickerRequested: { filePicker.pickerTarget = "chat"; filePicker.openPicker("all") }
                            }
                        }

                        // 2g) 4 EINGEFALTETE LEUCHTSTREIFEN-WÄNDE (inkl. kollisionsfreiem Slot für eingefaltetes Chatmenü!)
                        readonly property var chatMenuFoldStrip: false
                            ? [{ instanceId: "chat-menu", title: I18n.t("sidebar.brand") + " Chatmenü", icon: "💬",
                                 collapseWall: AiEngine.sidebarDockSide === "right" ? "center-right" : "center-left", posRatio: 0.16 }]
                            : []

                        function ensureExpandedCapsuleVisible() {
                            
                            if (!StageCtrl.chatSheetCollapsed && StageCtrl.chatSnapRatio > 0.62) {
                                StageCtrl.chatSnapRatio = 0.45;
                            }
                        }

                        // 2g+2h) MITWANDERNDE BÜHNEN-RÄNDER (Walters Gesetz: heften immer exakt am Rand der Hauptbühne!)
                        Item {
                            id: stageEdgeLayer
                            x: arenaSpace.centerX
                            y: 0
                            width: arenaSpace.centerW
                            height: parent.height
                            z: (DesktopGrid.draggingInstanceId !== "") ? 745 : 650
                            Behavior on x { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }
                            Behavior on width { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }

                            OsDockStripWall {
                                id: leftStripWall
                                x: 0; y: 0; width: 36; height: parent.height
                                wall: "center-left"; allCapsules: DesktopGrid.capsules
                                onCapsuleStripExpanded: arenaSpace.ensureExpandedCapsuleVisible()
                            }
                            OsDockStripWall {
                                id: rightStripWall
                                x: parent.width - 36; y: 0; width: 36; height: parent.height
                                wall: "center-right"; allCapsules: DesktopGrid.capsules
                                onCapsuleStripExpanded: arenaSpace.ensureExpandedCapsuleVisible()
                            }
                            OsDockStripWall {
                                id: topStripWall
                                x: 36; y: 0; width: Math.max(80, parent.width - 72); height: 34
                                wall: "center-top"; allCapsules: DesktopGrid.capsules
                                onCapsuleStripExpanded: arenaSpace.ensureExpandedCapsuleVisible()
                            }
                            OsDockStripWall {
                                id: bottomStripWall
                                x: 36; y: parent.height - 34; width: Math.max(80, parent.width - 72); height: 34
                                wall: "center-bottom"; allCapsules: DesktopGrid.capsules
                                onCapsuleStripExpanded: arenaSpace.ensureExpandedCapsuleVisible()
                            }

                            OsFensterDragOverlay {
                            z: 960
                                anchors.fill: parent
                            }
                        }
                    }

                    // 3) FOKUS-LESELUPE & OS-TOAST
                    Rectangle {
                        visible: OsTools.magnifierActive
                        anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 14
                        z: 860; width: 230; height: 40; radius: 20
                        color: Design.surface; border.color: Design.accent
                        RowLayout {
                            anchors.fill: parent; anchors.margins: 8
                            Text { text: "🔍 Zoom " + Math.round(SettingsEngine.uiScale * 100) + "%"; color: Design.accent; font.pixelSize: 12; font.bold: true }
                            MxButton { compact: true; text: "−"; onClicked: SettingsEngine.uiScale = Math.max(0.85, SettingsEngine.uiScale - 0.1) }
                            MxButton { compact: true; text: "+"; onClicked: SettingsEngine.uiScale = Math.min(1.6, SettingsEngine.uiScale + 0.1) }
                            MxIconButton { iconText: "✕"; tooltipText: "Lupe schließen"; onClicked: OsTools.magnifierActive = false }
                        }
                    }

                    Rectangle {
                        visible: StageCtrl.osToastMessage.length > 0
                        z: 880
                        anchors.top: parent.top; anchors.topMargin: 12
                        anchors.horizontalCenter: parent.horizontalCenter
                        height: 34; width: toastLbl.implicitWidth + 28; radius: 17
                        color: Design.cardBg; border.color: Design.accent; border.width: 1
                        Text {
                            id: toastLbl; anchors.centerIn: parent
                            text: StageCtrl.osToastMessage
                            color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.bold: true
                        }
                    }
                }
            }

            // GLOBALE OVERLAYS
            OsAppsLauncherPopover {
                id: appsLauncherPopover
            }
            OsQuickControlPopover {
                id: quickControlPopover
                onOpenFullSettingsRequested: root.openMainTab("settings")
                onOpenDesignGalleryRequested: { SettingsEngine.activeBranch = "appearance"; root.openMainTab("settings"); }
            }

            MxPersonalOsPopover { id: personalOsPopover }
            MemoryInspectorModal { id: memInspector }
            OsVirtualKeyboardOverlay {}
            OsAppLockOverlay {}

            OrchesterOverlay {
                id: orchesterOverlay
                onInsertIntoChatRequested: function(txt) { StageCtrl.chatSheetCollapsed = false; AiEngine.attachWindowContext("🎻 Orchester", txt) }
            }
            ConferenceOverlay {
                id: conferenceOverlay
                onTransferToChatRequested: function(txt) { StageCtrl.chatSheetCollapsed = false; AiEngine.attachWindowContext("🎙️ Konferenz", txt) }
            }
            GlasSnakeOverlay { id: snakeOverlay }
            TigerentenOverlay { id: tigerentenOverlay; targetWindow: root }
            OsLauflichtOverlay {
                topBarRect: Qt.rect(0, 0, stageContainer.width, topHeaderBar.height)
                leftDockRect: Qt.rect(0, topHeaderBar.height, arenaSpace.centerX, arenaSpace.height)
                centerStageRect: Qt.rect(arenaSpace.centerX, topHeaderBar.height, arenaSpace.centerW, arenaSpace.height)
                rightDockRect: Qt.rect(arenaSpace.centerX + arenaSpace.centerW, topHeaderBar.height,
                                       stageContainer.width - (arenaSpace.centerX + arenaSpace.centerW), arenaSpace.height)
            }
            Shortcut { sequence: "F6"; onActivated: ZoneNav.toggleScanner() }
            Shortcut { enabled: ZoneNav.scannerEnabled; sequence: "Space"; onActivated: ZoneNav.stepNext() }
            Shortcut { enabled: ZoneNav.scannerEnabled; sequence: "Return"; onActivated: ZoneNav.confirmCurrent() }
            Shortcut { enabled: ZoneNav.scannerEnabled; sequence: "Backspace"; onActivated: ZoneNav.exitFineTrack() }
            MxModelSelectorOverlay { id: modelSelector }

            MxNativeFileDialogOverlay {
                id: filePicker
                property string pickerTarget: "chat"
                onFileChosen: function(filePath, kiLocked) {
                    if (filePicker.pickerTarget === "studio") {
                        if (!kiLocked) Easel.importPhotoToAtelier(filePath)

                    } else if (filePicker.pickerTarget === "wallpaper") {
                        Design.setCustomWallpaperFile(filePath, true)
                    } else {
                        AiEngine.attachFileForContext(filePath, kiLocked)
                    }
                }
            }

            OsCommandPalette {
                id: cmdPalette
                onOpenModelSelectorRequested: topHeaderBar.openPrimaryModelPopup()
                onOpenDesignSwitcherRequested: { SettingsEngine.activeBranch = "appearance"; root.openMainTab("settings"); }
                onOpenConferenceRequested: root.spawnOrFocusApp("conference", "KI-Konferenz", "🎙️", "")
                onOpenSnakeRequested: root.spawnOrFocusApp("snake", "2P Glas-Snake", "🐍", "")
                onJumpRightTabRequested: function(tabIdx) {
                    if (tabIdx === 0) root.spawnOrFocusApp("terminal", "Kernel-Terminal", "💻", "")
                    else if (tabIdx === 1) root.spawnOrFocusApp("cockpit", "System & 1-TB-Pi", "🍓", "")
                    else if (tabIdx === 2) root.spawnOrFocusApp("files", "Dateimanager", "📁", "")
                    else if (tabIdx === 3) root.openMainTab("atelier")
                    else if (tabIdx === 4) root.openMainTab("notes")
                }
                onToggleFileSplitRequested: FileMgr.splitView = !FileMgr.splitView
            }

            MxGlobalTooltip {}
        }
    }

    XdgShell {
        onToplevelCreated: function(toplevel, xdgSurface) {
            WaylandHub.registerXdgSurface(toplevel, xdgSurface)
        }
    }
}
