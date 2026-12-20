import QtQuick
import "components"

/**
 * Schreibtisch-Hauptbereich (mit dynamisch berechnetem Block-Raster & 15er-Schiebepuzzle).
 * Die linke & rechte Seitenleiste liegen global in MainStage, damit sie auch bei Atelier & Skizzenbrett offen bleiben!
 */
Rectangle {
    id: deskWs
    color: "transparent"

    property real chatDropX: width * 0.5
    property real chatDropY: height - 24
    property Item globalStageItem: null

    signal openSpecialWorkspaceRequested(string tabId)
    signal launchWaylandAppRequested(string cmd, var args)
    signal openConferenceRequested()
    signal openSettingsRequested()
    signal pickWallpaperImageRequested()
    signal openDesignGalleryRequested()

    OsDesktopGridHost {
        anchors.fill: parent
        stageSpaceItem: deskWs.globalStageItem ? deskWs.globalStageItem : deskWs
        chatDropX: deskWs.chatDropX
        chatDropY: deskWs.chatDropY
        onOpenSpecialWorkspaceRequested: function(tabId) { deskWs.openSpecialWorkspaceRequested(tabId) }
        onLaunchWaylandAppRequested: function(cmd, args) { deskWs.launchWaylandAppRequested(cmd, args) }
        onOpenConferenceRequested: deskWs.openConferenceRequested()
        onOpenSettingsRequested: deskWs.openSettingsRequested()
        onPickWallpaperImageRequested: deskWs.pickWallpaperImageRequested()
        onOpenDesignGalleryRequested: deskWs.openDesignGalleryRequested()
    }
}
