import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: gridHost
    clip: !gridHost.anyDragging

    property Item stageSpaceItem: gridHost
    property real totalArenaWidth: width
    property real chatDropX: width * 0.5
    property real chatDropY: height - 24

    signal launchWaylandAppRequested(string cmd, var args)
    signal openSpecialWorkspaceRequested(string tabId)
    signal openSettingsRequested()
    signal openConferenceRequested()
    signal pickWallpaperImageRequested()
    signal openDesignGalleryRequested()

    readonly property real uiScaleFactor: (SettingsEngine && SettingsEngine.uiScale > 0) ? SettingsEngine.uiScale : 1.0
    readonly property int cols: Math.max(1, DesktopGrid.gridCols)
    readonly property int rows: Math.max(1, DesktopGrid.gridRows)
    readonly property real pad: 12
    readonly property real cellGap: 10
    readonly property real cellW: Math.max(120, (width - 2 * pad - (cols - 1) * cellGap) / cols)
    readonly property real cellH: Math.max(96, (height - 2 * pad - (rows - 1) * cellGap) / rows)
    readonly property bool anyDragging: DesktopGrid.draggingInstanceId.length > 0
    readonly property var activeOutcome: DesktopGrid.activeDragOutcome || ({})
    readonly property bool hasGridLanding: anyDragging && (activeOutcome.kind === "grid-place")
    readonly property var displacedList: (anyDragging && activeOutcome.displacedPreviews) ? activeOutcome.displacedPreviews : []
    readonly property var displacedMap: {
        var m = ({});
        for (var i = 0; i < displacedList.length; ++i) {
            var item = displacedList[i];
            if (item && item.instanceId) m[item.instanceId] = item;
        }
        return m;
    }

    function syncViewportGrid() {
        if (width > 80 && height > 80) {
            DesktopGrid.updateViewportMetrics(Math.round(width), Math.round(height), uiScaleFactor * PersonalOs.gridBlockScale)
        }
    }

    Timer { id: viewportSyncDebounce; interval: 16; repeat: false; onTriggered: gridHost.syncViewportGrid() }
    onWidthChanged: viewportSyncDebounce.restart()
    onHeightChanged: viewportSyncDebounce.restart()
    Component.onCompleted: Qt.callLater(syncViewportGrid)

    Connections {
        target: SettingsEngine
        function onSettingsChanged() { gridHost.syncViewportGrid() }
    }

    Rectangle {
        id: desktopBackdropRoot
        anchors.fill: parent
        color: Design.bg
        readonly property var stops: Design.activeBackdropStops

        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0.0; color: desktopBackdropRoot.stops.length > 0 ? desktopBackdropRoot.stops[0] : Design.bg }
                GradientStop { position: 0.52; color: desktopBackdropRoot.stops.length > 1 ? desktopBackdropRoot.stops[1] : Design.surface }
                GradientStop { position: 1.0; color: desktopBackdropRoot.stops.length > 2 ? desktopBackdropRoot.stops[2] : Design.bg }
            }
        }

        Image {
            visible: Design.customWallpaperUrl.length > 0 && Design.wallpaperBlur === 0
            anchors.fill: parent
            source: Design.customWallpaperUrl
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            smooth: true
        }

        Image {
            visible: Design.customWallpaperUrl.length > 0 && Design.wallpaperBlur > 0
            anchors.fill: parent
            source: Design.customWallpaperUrl
            sourceSize.width: Math.max(28, Math.round(480 / (1.0 + Design.wallpaperBlur * 0.42)))
            sourceSize.height: Math.max(18, Math.round(280 / (1.0 + Design.wallpaperBlur * 0.42)))
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            smooth: true
        }

        Image {
            visible: Design.activePatternUrl.length > 0 && Design.activePatternOpacity > 0.005
            anchors.fill: parent
            source: Design.activePatternUrl
            fillMode: Image.Tile
            opacity: Design.activePatternOpacity
        }

        Rectangle {
            anchors.fill: parent
            color: Qt.rgba(0, 0, 0, Design.wallpaperDimming)
            visible: Design.wallpaperDimming > 0.005
        }
    }

    MouseArea {
        id: desktopRightClickCatcher
        anchors.fill: parent
        z: 1
        acceptedButtons: Qt.RightButton
        onClicked: function(mouse) {
            desktopContextMenu.openAt(mouse.x, mouse.y, [
                { id: "new-folder", icon: Design.icon("os.folderNew", "📁"), label: I18n.t("desktopMenu.newFolder") },
                { id: "new-note",   icon: Design.icon("os.fileNew", "📝"),   label: I18n.t("desktopMenu.newNoteFile"), separatorAfter: true },
                { id: "terminal",   icon: "💻",                              label: "Terminal öffnen" },
                { id: "files",      icon: "📂",                              label: "Heimat-Dateien öffnen", separatorAfter: true },
                { id: "toggle-dark",icon: Design.darkMode ? "☀️" : "🌙",     label: Design.darkMode ? "Zu Hell wechseln" : "Zu Dunkel wechseln" },
                { id: "appearance", icon: "🎨",                              label: "Aussehen & Hintergrund …" },
                { id: "wallpaper",  icon: "🖼️",                              label: "Hintergrundbild wählen …", separatorAfter: true },
                { id: "settings",   icon: Design.icon("os.settings", "⚙️"),  label: "System-Einstellungen" }
            ]);
        }
    }

    MxKontextMenu {
        id: desktopContextMenu
        anchorSpace: desktopRightClickCatcher
        onTriggered: function(act) {
            if (act === "new-folder") DesktopGrid.createDesktopFolder(I18n.t("desktopMenu.newFolder"));
            else if (act === "new-note") DesktopGrid.createDesktopNote(I18n.t("os.tab.notes"));
            else if (act === "terminal") DesktopGrid.spawnCapsule("terminal", "Kernel-Terminal", "💻", "", false);
            else if (act === "files") DesktopGrid.spawnCapsule("files", "Dateimanager", "📁", "", false);
            else if (act === "toggle-dark") Design.toggleDarkMode();
            else if (act === "appearance") {
                SettingsEngine.activeBranch = "appearance";
                gridHost.openDesignGalleryRequested();
            }
            else if (act === "wallpaper") gridHost.pickWallpaperImageRequested();
            else if (act === "settings") DesktopGrid.spawnCapsule("settings", "System-Einstellungen", "⚙️", "", false);
        }
    }

    // ─── BERECHNETE RASTER-BLÖCKE: NUR BEIM SCHIEBEN ODER ZIEHEN SICHTBAR! ───
    Item {
        id: backgroundGridLayer
        anchors.fill: parent
        z: 1
        opacity: gridHost.anyDragging ? 1.0 : 0.0
        visible: opacity > 0.01
        Behavior on opacity { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }

        Repeater {
            model: gridHost.cols * gridHost.rows
            delegate: Rectangle {
                readonly property int c: index % gridHost.cols
                readonly property int r: Math.floor(index / gridHost.cols)
                x: gridHost.pad + c * (gridHost.cellW + gridHost.cellGap)
                y: gridHost.pad + r * (gridHost.cellH + gridHost.cellGap)
                width: gridHost.cellW
                height: gridHost.cellH
                radius: Design.radiusModal
                color: Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.04)
                border.width: 1.5
                border.color: Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.36)
            }
        }
    }

    // ─── SCHREIBTISCH-SYMBOLE (Ordner, echte Heimat-Dateien & Programme) ───
    Flickable {
        id: iconFlick
        z: 2
        anchors.fill: parent
        anchors.margins: 16
        contentWidth: width
        contentHeight: iconFlow.implicitHeight + 24
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Flow {
            id: iconFlow
            width: iconFlick.width
            spacing: Math.round(12 * gridHost.uiScaleFactor)

            Repeater {
                model: DesktopGrid.desktopItems
                delegate: Rectangle {
                    readonly property string itemTitle: modelData.title || modelData.name || ""
                    readonly property string itemTint: modelData.tint || ""
                    readonly property bool isLocked: modelData.kiLocked === true

                    width: Math.round(104 * gridHost.uiScaleFactor)
                    height: Math.round(92 * gridHost.uiScaleFactor)
                    radius: Design.radiusModal
                    color: iconMa.containsMouse
                           ? Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.18)
                           : Qt.rgba(Design.surface.r, Design.surface.g, Design.surface.b, 0.78)
                    border.width: iconMa.containsMouse ? 1.5 : 1
                    border.color: {
                        if (iconMa.containsMouse) return Design.accent
                        if (itemTint === "rose") return Qt.rgba(0.96, 0.38, 0.56, 0.45)
                        if (itemTint === "emerald") return Qt.rgba(0.16, 0.78, 0.52, 0.45)
                        if (itemTint === "amber") return Qt.rgba(0.95, 0.65, 0.15, 0.45)
                        if (itemTint === "sky") return Qt.rgba(0.22, 0.68, 0.96, 0.45)
                        return Design.cardBorder
                    }

                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: 7
                        spacing: 4

                        Text {
                            Layout.alignment: Qt.AlignHCenter
                            text: modelData.icon || "📁"
                            color: Design.textPrimary
                            font.pixelSize: Math.round(26 * gridHost.uiScaleFactor)
                        }

                        Text {
                            Layout.fillWidth: true
                            horizontalAlignment: Text.AlignHCenter
                            text: itemTitle
                            color: Design.textPrimary
                            font.pixelSize: Math.round(11 * gridHost.uiScaleFactor)
                            font.bold: true
                            maximumLineCount: 2
                            wrapMode: Text.Wrap
                            elide: Text.ElideRight
                        }
                    }

                    // 🔒 KI-Schloss-Abzeichen
                    Rectangle {
                        visible: isLocked
                        anchors.top: parent.top
                        anchors.right: parent.right
                        anchors.margins: 5
                        width: 18; height: 18; radius: 9
                        color: Qt.rgba(0.95, 0.62, 0.12, 0.28)
                        Text { anchors.centerIn: parent; text: "🔒"; font.pixelSize: 10 }
                    }

                    // Kleines Badge (z.B. USB / Steckdosen-Anzahl)
                    Rectangle {
                        visible: (modelData.badge || "").length > 0 && !isLocked
                        anchors.top: parent.top
                        anchors.right: parent.right
                        anchors.margins: 5
                        height: 16
                        width: Math.max(18, badgeTxt.implicitWidth + 8)
                        radius: 8
                        color: Design.selectionBg
                        border.width: 1
                        border.color: Design.accent
                        Text {
                            id: badgeTxt
                            anchors.centerIn: parent
                            text: modelData.badge || ""
                            color: Design.accent
                            font.pixelSize: 9
                            font.bold: true
                        }
                    }

                    MouseArea {
                        id: iconMa
                        anchors.fill: parent
                        hoverEnabled: true
                        onEntered: { if (!gridHost.anyDragging) Design.showGlobalTooltip(iconMa, itemTitle + " · Klick: öffnen · Rechtsklick: 2. Fenster"); }
                        onExited: Design.hideGlobalTooltip()
                        cursorShape: Qt.PointingHandCursor
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        onClicked: function(mouse) {
                            const kind = modelData.kind || "folder"
                            const path = modelData.path || ""
                            let app = modelData.appType || "files"
                            if (kind === "file") {
                                const lower = path.toLowerCase()
                                if (lower.endsWith(".md") || lower.endsWith(".txt") || lower.endsWith(".json") || lower.endsWith(".log") || lower.endsWith(".sh") || lower.endsWith(".cpp") || lower.endsWith(".qml")) {
                                    app = "notepad"
                                }
                            }
                            const forceNew = (mouse.button === Qt.RightButton)
                            // Zwei-Teile-Ateliers öffnen bei Linksklick den Hauptbereich + Seitenleiste, bei Rechtsklick direkt als Basis-Fenster
                            if (!forceNew && (app === "atelier" || app === "sketch")) {
                                gridHost.openSpecialWorkspaceRequested(app)
                                return
                            }
                            if (app === "browser") {
                                gridHost.launchWaylandAppRequested("xdg-open", ["https://duckduckgo.com"])
                                return
                            }
                            // Alles andere startet einheitlich in unserer Basis-Fensterklasse OsDockSnapFrame in optimaler Größe!
                            DesktopGrid.spawnCapsule(app, itemTitle, modelData.icon || "🗔", path, forceNew)
                        }
                    }

                    
                }
            }
        }
    }

    // ─── OFFENE FENSTER + DUALE LIVE-VORSCHAU (FLÄCHE A: SMARAGD-LANDEZIEL | FLÄCHE B: DESIGN-AUSWEICHFLÄCHE) ───
    Item {
        id: windowLayer
        anchors.fill: parent
        z: 10

        // FLÄCHE B (UNTERBETT): Gewählte Design-Farbe (z.B. Blau) zeigt ruhig an, wohin Nachbarfenster live ausweichen!
        Repeater {
            model: gridHost.displacedList
            delegate: Rectangle {
                visible: !(modelData.willFold)
                z: 4
                readonly property int dc: (modelData.col !== undefined) ? modelData.col : 0
                readonly property int dr: (modelData.row !== undefined) ? modelData.row : 0
                readonly property int dcs: Math.max(1, modelData.colSpan || 1)
                readonly property int drs: Math.max(1, modelData.rowSpan || 1)
                x: gridHost.pad + dc * (gridHost.cellW + gridHost.cellGap) - 2
                y: gridHost.pad + dr * (gridHost.cellH + gridHost.cellGap) - 2
                width: dcs * gridHost.cellW + (dcs - 1) * gridHost.cellGap + 4
                height: drs * gridHost.cellH + (drs - 1) * gridHost.cellGap + 4
                radius: Design.radiusModal + 2
                color: Design.withAlpha(Design.accent2, 0.14)
                border.width: 1.5
                border.color: Design.withAlpha(Design.accent2, 0.58)
            }
        }

        // ECHTE C++20-FENSTER: Nachbarn weichen WÄHREND des Ziehens LIVE in ihre blaue Fläche aus!
        Repeater {
            model: DesktopGrid.gridCapsules
            delegate: Item {
                id: tileSlot
                readonly property bool isBeingDragged: DesktopGrid.draggingInstanceId === modelData.instanceId
                readonly property var liveDisp: (!isBeingDragged && gridHost.displacedMap[modelData.instanceId])
                                                ? gridHost.displacedMap[modelData.instanceId] : null
                readonly property bool willParkAtEdge: !!(liveDisp && liveDisp.willFold)

                property bool suppressSnapAnim: false
                onIsBeingDraggedChanged: {
                    if (isBeingDragged) {
                        suppressSnapAnim = true;
                        snapGuardTimer.stop();
                    } else {
                        snapGuardTimer.restart();
                    }
                }
                Timer {
                    id: snapGuardTimer
                    interval: 55
                    repeat: false
                    onTriggered: tileSlot.suppressSnapAnim = false
                }

                readonly property int effCol: (liveDisp && !willParkAtEdge) ? liveDisp.col : (modelData.col || 0)
                readonly property int effRow: (liveDisp && !willParkAtEdge) ? liveDisp.row : (modelData.row || 0)
                readonly property int effSpanW: (liveDisp && !willParkAtEdge) ? liveDisp.colSpan : (modelData.colSpan || 1)
                readonly property int effSpanH: (liveDisp && !willParkAtEdge) ? liveDisp.rowSpan : (modelData.rowSpan || 1)

                readonly property int cCol: Math.max(0, Math.min(gridHost.cols - 1, effCol))
                readonly property int cRow: Math.max(0, Math.min(gridHost.rows - 1, effRow))
                readonly property int cSpanW: Math.max(1, Math.min(gridHost.cols - cCol, effSpanW))
                readonly property int cSpanH: Math.max(1, Math.min(gridHost.rows - cRow, effSpanH))

                x: gridHost.pad + cCol * (gridHost.cellW + gridHost.cellGap)
                y: gridHost.pad + cRow * (gridHost.cellH + gridHost.cellGap)
                width: cSpanW * gridHost.cellW + (cSpanW - 1) * gridHost.cellGap
                height: cSpanH * gridHost.cellH + (cSpanH - 1) * gridHost.cellGap
                z: isBeingDragged ? 999 : (liveDisp ? 28 : (10 + (modelData.zOrder || 1)))
                opacity: willParkAtEdge ? 0.35 : 1.0
                scale: willParkAtEdge ? 0.94 : 1.0

                Behavior on x { enabled: !tileSlot.isBeingDragged && !tileSlot.suppressSnapAnim; NumberAnimation { duration: 155; easing.type: Easing.OutCubic } }
                Behavior on y { enabled: !tileSlot.isBeingDragged && !tileSlot.suppressSnapAnim; NumberAnimation { duration: 155; easing.type: Easing.OutCubic } }
                Behavior on width { enabled: !tileSlot.isBeingDragged && !tileSlot.suppressSnapAnim; NumberAnimation { duration: 155; easing.type: Easing.OutCubic } }
                Behavior on height { enabled: !tileSlot.isBeingDragged && !tileSlot.suppressSnapAnim; NumberAnimation { duration: 155; easing.type: Easing.OutCubic } }
                Behavior on opacity { NumberAnimation { duration: 130 } }
                Behavior on scale { NumberAnimation { duration: 130 } }

                OsDockSnapFrame {
                    anchors.fill: parent
                    capsuleData: modelData
                    inSideColumn: false
                    inFullStage: false
                    stageSpaceItem: gridHost.stageSpaceItem
                    chatDropX: gridHost.chatDropX
                    chatDropY: gridHost.chatDropY
                    onLaunchWaylandAppRequested: function(cmd, args) { gridHost.launchWaylandAppRequested(cmd, args) }
                    onOpenConferenceRequested: gridHost.openConferenceRequested()
                    onOpenSettingsRequested: gridHost.openSettingsRequested()
                }
            }
        }

        // FLÄCHE B (ABZEICHEN): Dezentes Design-Fähnchen am unteren Rand jedes ausweichenden Fensters
        Repeater {
            model: gridHost.displacedList
            delegate: Item {
                visible: !(modelData.willFold)
                z: 45
                readonly property int dc: (modelData.col !== undefined) ? modelData.col : 0
                readonly property int dr: (modelData.row !== undefined) ? modelData.row : 0
                readonly property int dcs: Math.max(1, modelData.colSpan || 1)
                readonly property int drs: Math.max(1, modelData.rowSpan || 1)
                x: gridHost.pad + dc * (gridHost.cellW + gridHost.cellGap)
                y: gridHost.pad + dr * (gridHost.cellH + gridHost.cellGap)
                width: dcs * gridHost.cellW + (dcs - 1) * gridHost.cellGap
                height: drs * gridHost.cellH + (drs - 1) * gridHost.cellGap

                Rectangle {
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 8
                    height: 24
                    width: Math.min(parent.width - 12, dispTagTxt.implicitWidth + 18)
                    radius: 12
                    color: Design.withAlpha(Design.surfaceElevated, 0.90)
                    border.width: 1
                    border.color: Design.withAlpha(Design.accent2, 0.65)
                    Text {
                        id: dispTagTxt
                        anchors.centerIn: parent
                        text: (modelData.shrunk ? "↘ " : "⇄ ") + (modelData.icon || "") + " " + (modelData.title || "Fenster") + " weicht aus"
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.bold: true
                        elide: Text.ElideRight
                    }
                }
            }
        }

        // FLÄCHE A (SMARAGD-LANDEZIEL): Zeigt messerscharf mit 4 Sucher-Ecken, WO das geschobene Fenster andockt!
        Item {
            id: landingZoneBox
            visible: gridHost.hasGridLanding
            z: 500
            readonly property int lc: Math.max(0, Math.min(gridHost.cols - 1, gridHost.activeOutcome.col || 0))
            readonly property int lr: Math.max(0, Math.min(gridHost.rows - 1, gridHost.activeOutcome.row || 0))
            readonly property int lcs: Math.max(1, Math.min(gridHost.cols - lc, gridHost.activeOutcome.colSpan || 1))
            readonly property int lrs: Math.max(1, Math.min(gridHost.rows - lr, gridHost.activeOutcome.rowSpan || 1))

            x: gridHost.pad + lc * (gridHost.cellW + gridHost.cellGap)
            y: gridHost.pad + lr * (gridHost.cellH + gridHost.cellGap)
            width: lcs * gridHost.cellW + (lcs - 1) * gridHost.cellGap
            height: lrs * gridHost.cellH + (lrs - 1) * gridHost.cellGap

            Behavior on x { NumberAnimation { duration: 75; easing.type: Easing.OutQuad } }
            Behavior on y { NumberAnimation { duration: 75; easing.type: Easing.OutQuad } }
            Behavior on width { NumberAnimation { duration: 85; easing.type: Easing.OutQuad } }
            Behavior on height { NumberAnimation { duration: 85; easing.type: Easing.OutQuad } }

            Rectangle {
                anchors.fill: parent
                radius: Design.radiusModal
                color: Design.withAlpha(Design.cardBg, 0.74)
                border.width: 1.5
                border.color: Design.withAlpha(Design.accent, 0.55)
            }

            Rectangle {
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.top: parent.top
                anchors.topMargin: 10
                height: 26
                width: Math.min(parent.width - 14, landTxt.implicitWidth + 22)
                radius: 13
                color: Design.beadGlassBg
                border.width: 1
                border.color: Design.activeItemBorder
                Text {
                    id: landTxt
                    anchors.centerIn: parent
                    text: "⊞ Hier andocken (" + landingZoneBox.lcs + "×" + landingZoneBox.lrs + ")"
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 11
                    font.bold: true
                    elide: Text.ElideRight
                }
            }
        }
    }

    // ─── DEZENTES BLOCK-FORMEL-ABZEICHEN (ebenfalls nur beim Schieben/Ziehen sichtbar!) ───
    Rectangle {
        z: 5
        visible: opacity > 0.01
        opacity: gridHost.anyDragging ? 0.92 : 0.0
        Behavior on opacity { NumberAnimation { duration: 150 } }
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: 14
        height: 24
        width: gridBadgeTxt.implicitWidth + 16
        radius: 12
        color: Design.surface
        border.width: 1
        border.color: Design.accent
        Text {
            id: gridBadgeTxt
            anchors.centerIn: parent
            text: "⊞ " + gridHost.cols + "×" + gridHost.rows + " Blöcke"
            color: Design.accent
            font.pixelSize: 11
            font.bold: true
        }
    }

    Connections {
        target: PersonalOs
        function onProfileChanged() {
            if (width > 40 && height > 40) {
                DesktopGrid.updateViewportMetrics(Math.round(width), Math.round(height), uiScaleFactor * PersonalOs.gridBlockScale)
            }
        }
    }

        MxDockedWindowSeams {
            pad: gridHost.pad
            cellGap: gridHost.cellGap
            cellW: gridHost.cellW
            cellH: gridHost.cellH
            activeOutcome: gridHost.activeOutcome
            anyDragging: gridHost.anyDragging
        }
}
