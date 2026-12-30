import Matrixel.Native 1.0
import QtQuick
import "components"

/**
 * System- & App-Kapsel-Fenster — ERBT DIREKT VOM GRUNDFENSTER MxWindow!
 * Keine eigene Pille, kein eigenes Rahmen-Rectangle, keine eigenen Kanten-Pillen mehr.
 */
MxAppCapsuleWindow {
    id: snapWin
    appType: capsuleData.appType || "files"
    property var capsuleData: ({})
    property bool inSideColumn: false
    property bool inFullStage: false
    property bool bondLeft: false
    property bool bondRight: false
    property bool bondTop: false
    property bool bondBottom: false
    property string joinedEdge: capsuleData.joinedEdge || ""

    signal launchWaylandAppRequested(string cmd, var args)
    signal openConferenceRequested()
    signal openSettingsRequested()
    signal openModelSelectorRequested()
    signal openMemoryInspectorRequested()
    signal openPhotoPickerRequested(string target)
    signal requestChatAboutWindow(string instanceId)

    windowId: capsuleData.instanceId || ""
    opacity: (DesktopGrid.partnerSessionActive && DesktopGrid.partnerCallerId === windowId) ? 0.68 : 1.0
    Behavior on opacity { NumberAnimation { duration: 150 } }
    windowTitle: capsuleData.title || ""
    windowIconKey: "chat.folderClosed"
    windowIconText: capsuleData.icon || ""
    windowRealm: capsuleData.realm || "grid"
    surfaceRole: "surface"

    gridManaged: true
    windowPreset: {
        const t = capsuleData.appType || "files";
        if (t === "wayland") return "wayland";
        if (t === "calculator" || t === "alarm") return "compact";
        return "standard";
    }
    kiLocked: !!capsuleData.kiLocked
    fullStageMode: inFullStage
    bodyDragEnabled: (capsuleData.appType !== "system-menu" && capsuleData.appType !== "chat-menu" && capsuleData.appType !== "sketch" && capsuleData.appType !== "easel" && capsuleData.appType !== "easel-stage" && capsuleData.appType !== "atelier" && capsuleData.appType !== "wayland")

    onSendToAiRequested: function(wid) { snapWin.requestChatAboutWindow(wid); }
    onExtraActionTriggered: function(actId) {
        if (actId === "swap-prev") {
            AiEngine.swapWithPreviousConversation();
            StageCtrl.chatSheetCollapsed = false;
        }
    }

    Loader {
        anchors.fill: parent
        sourceComponent: {
            const t = snapWin.capsuleData.appType || "files";
            if (t === "system-menu") return systemMenuComp;
            if (t === "chat-menu") return chatMenuComp;
            if (t === "wayland") return waylandComp;
            if (t === "terminal") return termComp;
            if (t === "cockpit") return cockpitComp;
            if (t === "todos") return todosComp;
            if (t === "notes") return notesComp;
            if (t === "sketch" || t === "sketch-studio") return sketchComp;
            if (t === "easel-stage") return easelStageComp;
            if (t === "easel" || t === "atelier") return easelComp;
            if (t === "librarian" || t === "bibliothekar") return libComp;
            if (t === "calendar") return calComp;
            if (t === "notepad") return padComp;
            if (t === "calculator") return calcComp;
            if (t === "alarm") return alarmComp;
            if (t === "snake") return snakeComp;
            if (t === "conference") return confComp;
            if (t === "orchester") return orchComp;
            if (t === "memory") return memoryComp;
            if (t === "tools") return toolsComp;
            if (t === "trash") return trashComp;
            if (t === "tigerente") return tigComp;
            if (t === "apps") return appsComp;
            if (t === "ai-center") return aiCenterComp;
            if (t === "network-center") return networkCenterComp;
            if (t === "heimat" || t === "companion") return heimatComp;
            if (t === "manual") return manualComp;
            if (t === "settings") return settingsComp;
            return filesComp;
        }
    }

    Component {
        id: filesComp
        FileManagerCapsuleView {
            instanceId: snapWin.windowId
            Component.onCompleted: {
                if (snapWin.capsuleData.targetPath && snapWin.capsuleData.targetPath.length > 0)
                    reloadDir(snapWin.capsuleData.targetPath);
                else
                    reloadDir(DesktopGrid.heimatRoot);
            }
        }
    }
    Component { id: waylandComp; WaylandClientCapsuleView { capsuleId: snapWin.windowId } }
    Component { id: termComp; PtyTerminalView {} }
    Component { id: cockpitComp; SystemCockpitView {} }
    Component { id: todosComp; TodosCapsuleView {} }
    Component { id: notesComp; PinwandCapsuleView {} }
    Component {
        id: sketchComp
        SketchStudioView {
            externalImagePath: (snapWin.capsuleData && snapWin.capsuleData.targetPath) ? snapWin.capsuleData.targetPath : ""
            onOpenBgImagePickerRequested: snapWin.openPhotoPickerRequested("sketch")
            onTransferToAtelierRequested: function(imgPath) {
                Easel.importPhotoToAtelier(imgPath);
                DesktopGrid.openAtelierWorkspace(Easel.activePortfolioName, Design.icon("os.atelier", "🎨"));
                StageCtrl.showOsToast("Skizze direkt ans Atelier-Fenster übergeben!");
            }
        }
    }
    Component {
        id: easelComp
        EaselCapsuleView {
            instanceId: snapWin.windowId
            onOpenModelSelectorRequested: snapWin.openModelSelectorRequested()
            onOpenStudioPhotoPickerRequested: snapWin.openPhotoPickerRequested("studio")
        }
    }
    Component {
        id: easelStageComp
        EaselMainStage {
            onOpenModelSelectorRequested: snapWin.openModelSelectorRequested()
            onOpenStudioPhotoPickerRequested: snapWin.openPhotoPickerRequested("studio")
        }
    }
    Component { id: manualComp; ManualCapsuleView {} }
    Component { id: heimatComp; HeimatCompanionCapsuleView {} }
    Component { id: libComp; HausBibliothekarCapsuleView {} }
    Component { id: calComp; KalenderCapsuleView {} }
    Component { id: padComp; NotepadCapsuleView { instanceId: snapWin.windowId; initialPath: snapWin.capsuleData.targetPath || "" } }
    Component { id: toolsComp; OsToolsCapsuleView {} }
    Component { id: trashComp; TrashCapsuleView {} }
    Component { id: tigComp; TigerentenCapsuleView {} }
    Component { id: appsComp; PluggedAppsCapsuleView {} }
    Component {
        id: aiCenterComp
        NativeSettingsWorkspace {
            centerId: "ai-center"
            initialBranch: snapWin.capsuleData.targetPath || ""
            onBackToDesktopRequested: DesktopGrid.activateFullStageCapsule("")
            onOpenModelSelectorRequested: snapWin.openModelSelectorRequested()
            onOpenMemoryInspectorRequested: snapWin.openMemoryInspectorRequested()
        }
    }
    Component {
        id: networkCenterComp
        NativeSettingsWorkspace {
            centerId: "network-center"
            initialBranch: snapWin.capsuleData.targetPath || ""
            onBackToDesktopRequested: DesktopGrid.activateFullStageCapsule("")
            onOpenModelSelectorRequested: snapWin.openModelSelectorRequested()
            onOpenMemoryInspectorRequested: snapWin.openMemoryInspectorRequested()
        }
    }
    Component {
        id: settingsComp
        NativeSettingsWorkspace {
            centerId: "settings"
            initialBranch: snapWin.capsuleData.targetPath || ""
            onBackToDesktopRequested: DesktopGrid.activateFullStageCapsule("")
            onOpenModelSelectorRequested: snapWin.openModelSelectorRequested()
            onOpenMemoryInspectorRequested: snapWin.openMemoryInspectorRequested()
            onLaunchSpecialAppRequested: function(appId) {
                DesktopGrid.spawnCapsule("tigerente", "🐯 " + appId, "🐯", appId, false);
            }
        }
    }
    Component { id: calcComp; OsToolsCapsuleView { activeTab: "calc"; singleToolMode: true } }
    Component { id: alarmComp; OsToolsCapsuleView { activeTab: "timer"; singleToolMode: true } }
    Component { id: snakeComp; GlasSnakeOverlay { embeddedInCapsule: true } }
    Component {
        id: confComp
        ConferenceOverlay {
            embeddedInCapsule: true
            onTransferToChatRequested: function(txt) { StageCtrl.chatSheetCollapsed = false; AiEngine.attachWindowContext("KI-Konferenz", txt); }
        }
    }
    Component {
        id: orchComp
        OrchesterOverlay {
            embeddedInCapsule: true
            onInsertIntoChatRequested: function(txt) { StageCtrl.chatSheetCollapsed = false; AiEngine.attachWindowContext("Orchester", txt); }
        }
    }
    Component {
        id: chatMenuComp
        ChatMenuCapsuleView {
            onChatSelected: StageCtrl.chatSheetCollapsed = false
        }
    }
    Component { id: systemMenuComp; SystemMenuCapsuleView {} }
    Component { id: memoryComp; MemoryCapsuleView {} }
}
