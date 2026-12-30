import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: barRoot
    Layout.fillWidth: true
    Layout.preferredHeight: 48
    color: Design.surface
    border.color: Design.border
    border.width: Design.borderWidth

    property bool quickPopoverOpen: false
    property bool appsPopoverOpen: false
    signal toggleAppsPopoverRequested(Item anchorItem)

    signal openMainTabRequested(string tabId)
    signal spawnDesktopAppRequested(string appType, string title, string icon, string targetPath)
    signal openModelSelectorRequested()
    signal openDesignSwitcherRequested()
    signal openMemoryInspectorRequested()
    signal openConferenceRequested()
    signal openTigerenteRequested()
    signal openPersonalOsRequested(Item anchorBtn)
    signal openCommandPaletteRequested()
    signal toggleQuickPopoverRequested()

    function tr(k) { void(I18n.rev); return I18n.t(k); }
    function ic(k, fb) { void(Design.iconRevision); return Design.icon(k, fb || ""); }

    function openPrimaryModelPopup() {
        topModelSelector.openPopup();
    }

    function tabMeta(tabId) {
        if (tabId === "atelier") return { id: "atelier", icon: ic("os.atelier"), title: tr("os.tab.atelier"), appType: "easel-stage" }
        if (tabId === "sketch") return { id: "sketch", icon: ic("os.sketch"), title: tr("os.tab.sketch"), appType: "sketch" }
        if (tabId === "notes") return { id: "notes", icon: ic("os.notes"), title: tr("os.tab.notes"), appType: "notes" }
        if (tabId === "tools") return { id: "tools", icon: ic("os.tools"), title: tr("os.tab.tools"), appType: "tools" }
        if (tabId === "bibliothekar") return { id: "bibliothekar", icon: ic("os.bibliothekar"), title: tr("os.tab.bibliothekar"), appType: "librarian" }
        if (tabId === "ai-center") return { id: "ai-center", icon: ic("model.thinking", "🎻"), title: "KI-Zentrale", appType: "ai-center" }
        if (tabId === "network-center") return { id: "network-center", icon: ic("os.network", "🌐"), title: "Haus & Netzwerk", appType: "network-center" }
        if (tabId === "settings") return { id: "settings", icon: ic("os.settings"), title: tr("os.tab.settings"), appType: "settings" }
        return { id: tabId, icon: ic("ui.window"), title: tabId, appType: tabId }
    }

    readonly property var stageWindows: DesktopGrid.fullStageCapsules || []
    readonly property bool onDesktop: DesktopGrid.activeFullStageId === ""

    function hasFullStageApp(appType) {
        const list = barRoot.stageWindows;
        for (let i = 0; i < list.length; ++i) {
            if (list[i].appType === appType) return true;
        }
        return false;
    }

    RowLayout {
        anchors.fill: parent
        implicitHeight: parent.height
        anchors.leftMargin: 10
        anchors.rightMargin: 10
        spacing: 6

        Rectangle {
            id: owlSystemBtn
            width: 42
            height: 40
            radius: Math.min(height * 0.5, Design.radiusControl)
            color: (DesktopGrid.systemMenuOpen || owlHoverArea.containsMouse)
                   ? Design.withAlpha(Design.accent, 0.18)
                   : "transparent"
            border.width: (owlHoverArea.containsMouse || DesktopGrid.systemMenuOpen) ? 1.5 : 0
            border.color: Design.accent
            scale: owlHoverArea.pressed ? 0.93 : (owlHoverArea.containsMouse ? 1.07 : 1.0)
            Behavior on scale { NumberAnimation { duration: 110; easing.type: Easing.OutQuad } }
            Behavior on color { ColorAnimation { duration: 120 } }

            Image {
                id: owlHiddenSrc
                visible: false
                source: "qrc:/assets/matrixel-owl.png"
                sourceSize.width: 96
                sourceSize.height: 96
                onStatusChanged: if (status === Image.Ready) owlRoundCanvas.requestPaint()
            }
            Canvas {
                id: owlRoundCanvas
                anchors.centerIn: parent
                width: 38
                height: 38
                renderTarget: Canvas.Image
                smooth: true
                Component.onCompleted: {
                    loadImage("qrc:/assets/matrixel-owl.png");
                    requestPaint();
                }
                onImageLoaded: requestPaint()
                onPaint: {
                    var ctx = getContext("2d");
                    ctx.reset();
                    var r = Math.min(width, height) * 0.5;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(width * 0.5, height * 0.5, r, 0, Math.PI * 2);
                    ctx.closePath();
                    ctx.clip();
                    if (isImageLoaded("qrc:/assets/matrixel-owl.png")) {
                        ctx.drawImage("qrc:/assets/matrixel-owl.png", 0, 0, width, height);
                    } else if (owlHiddenSrc.status === Image.Ready) {
                        ctx.drawImage(owlHiddenSrc, 0, 0, width, height);
                    }
                    ctx.restore();
                }
            }

            MouseArea {
                id: owlHoverArea
                anchors.fill: parent
                hoverEnabled: true
                onEntered: Design.showGlobalTooltip(owlHoverArea, "Linksklick: Systemmenü · Rechtsklick: Chat-Liste")
                onExited: Design.hideGlobalTooltip()
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                cursorShape: Qt.PointingHandCursor
                onClicked: function(m) {
                    if (m.button === Qt.RightButton) DesktopGrid.summonOrToggleChatMenuLeft();
                    else DesktopGrid.summonOrToggleSystemMenuLeft();
                }
            }

            

            MxLauflichtMagnet {
                anchors.fill: parent
                magnetId: "top:systemmenu"
                zoneId: "top-bar"
                label: "Matrixel Systemmenü"
                orientationDeg: 0
                onTriggered: DesktopGrid.summonOrToggleSystemMenuLeft()
            }
        }

        MxModelSelector {
            id: topModelSelector
            visible: true
            slotId: "os.dirigent"
            capability: "chat"
            selectorPreset: "topDirigent"
            onOpenEnginesSettingsRequested: barRoot.openMainTabRequested("ai-center")
        }

        // ─── EINGEFASSTE HAUPTBÜHNEN-PILLENSCHIENE (Schreibtisch + alle Modus-3-Fenster) ───
        Rectangle {
            id: stageSwitcherTrack
            height: 34
            readonly property real maxTrackW: Math.max(240, barRoot.width * 0.44)
            implicitWidth: Math.min(maxTrackW, switcherContentRow.implicitWidth + 8)
            radius: Math.min(height * 0.5, Design.radiusPanel)
            color: Design.withAlpha(Design.bg, Design.darkMode ? 0.55 : 0.72)
            border.width: 1
            border.color: Design.withAlpha(Design.border, 0.85)
            clip: true

            Flickable {
                id: switcherFlick
                anchors.fill: parent
                anchors.margins: 3
                contentWidth: switcherContentRow.implicitWidth
                contentHeight: height
                interactive: contentWidth > width
                boundsBehavior: Flickable.StopAtBounds
                clip: true

                Row {
                    id: switcherContentRow
                    height: parent.height
                    spacing: 4

                    // 1) FESTER ANKER: SCHREIBTISCH
                    Rectangle {
                        id: desktopPill
                        height: 28
                        width: deskPillRow.implicitWidth + 20
                        radius: Math.min(height * 0.5, Design.radiusChip)
                        color: barRoot.onDesktop ? Design.cardBg : (deskHover.hovered ? Design.withAlpha(Design.cardBg, 0.55) : "transparent")
                        border.width: barRoot.onDesktop ? 1 : 0
                        border.color: barRoot.onDesktop ? Design.activeItemBorder : "transparent"

                        HoverHandler { id: deskHover; cursorShape: Qt.PointingHandCursor }
                        TapHandler { onTapped: DesktopGrid.activateFullStageCapsule("") }

                        RowLayout {
                            id: deskPillRow
                            anchors.centerIn: parent
                            spacing: 5
                            Text {
                                text: barRoot.ic("os.desktop")
                                color: barRoot.onDesktop ? Design.textPrimary : Design.textMuted
                                font.pixelSize: 12
                            }
                            Text {
                                text: barRoot.tr("os.desktop")
                                color: barRoot.onDesktop ? Design.textPrimary : Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: (barRoot.onDesktop) ? Font.Medium : Font.Normal
                            }
                        }

                        MxLauflichtMagnet {
                            anchors.fill: parent
                            magnetId: "top:desktop"
                            zoneId: "top-bar"
                            label: barRoot.tr("os.desktop")
                            orientationDeg: 0
                            onTriggered: DesktopGrid.activateFullStageCapsule("")
                        }
                    }

                    // 2) ALLE FENSTER, DIE AKTUELL DIE HAUPTBÜHNE BESETZEN (MODUS 3: full-stage)
                    Repeater {
                        model: barRoot.stageWindows
                        delegate: Rectangle {
                            id: stageTabPill
                            readonly property string instId: modelData.instanceId || ""
                            readonly property bool isActive: DesktopGrid.activeFullStageId === instId
                            height: 28
                            width: stageTabRow.implicitWidth + 16
                            radius: Math.min(height * 0.5, Design.radiusChip)
                            color: isActive ? Design.selectionBg : (tabHover.hovered ? Design.cardBg : Design.withAlpha(Design.cardBg, 0.45))
                            border.width: 1
                            border.color: isActive ? Design.accent : (tabHover.hovered ? Design.activeItemBorder : Design.withAlpha(Design.cardBorder, 0.55))

                            HoverHandler { id: tabHover }

                            RowLayout {
                                id: stageTabRow
                                anchors.centerIn: parent
                                spacing: 5

                                // Klickbarer / nach unten abziehbarer Fenstertitel
                                Item {
                                    implicitWidth: Math.min(200, titleLbl.implicitWidth)
                                    implicitHeight: 24

                                    Text {
                                        id: titleLbl
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: parent.width
                                        text: (modelData.icon || barRoot.ic("ui.window")) + " " + (modelData.title || "")
                                        color: stageTabPill.isActive ? Design.accent : Design.textPrimary
                                        font.family: Design.fontSans
                                        font.pixelSize: 12
                                        font.weight: (stageTabPill.isActive) ? Font.Medium : Font.Normal
                                        elide: Text.ElideRight
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
                                        cursorShape: pressed ? Qt.ClosedHandCursor : Qt.PointingHandCursor
                                        property point pStart: Qt.point(0, 0)
                                        property bool detached: false
                                        onPressed: function(m) {
                                            if (m.button === Qt.MiddleButton) {
                                                DesktopGrid.closeCapsule(stageTabPill.instId);
                                                return;
                                            }
                                            pStart = Qt.point(m.x, m.y);
                                            detached = false;
                                        }
                                        onPositionChanged: function(m) {
                                            if (pressed && !detached && (m.y - pStart.y > 20)) {
                                                detached = true;
                                                DesktopGrid.demoteFullStageCapsule(stageTabPill.instId);
                                            }
                                        }
                                        onClicked: function(m) {
                                            if (m.button === Qt.LeftButton && !detached) {
                                                DesktopGrid.activateFullStageCapsule(stageTabPill.instId);
                                            }
                                        }
                                    }

                                    MxLauflichtMagnet {
                                        anchors.fill: parent
                                        magnetId: "top:stage:" + stageTabPill.instId
                                        zoneId: "top-bar"
                                        label: modelData.title || "Hauptbühnen-Fenster"
                                        orientationDeg: 0
                                        onTriggered: DesktopGrid.activateFullStageCapsule(stageTabPill.instId)
                                    }
                                }

                                // ICON 1: KLEINMACHEN (❐ Zurück als verschiebbares Fenster / Randleiste)
                                Rectangle {
                                    width: 20; height: 20; radius: Math.min(10, Design.radiusControl)
                                    color: restoreMa.containsMouse ? Design.withAlpha(Design.accent, 0.20) : "transparent"
                                    opacity: (stageTabPill.isActive || tabHover.hovered) ? 1.0 : 0.72

                                    Text {
                                        anchors.centerIn: parent
                                        text: barRoot.ic("windowBead.restore", "❐")
                                        color: restoreMa.containsMouse ? Design.accent : (stageTabPill.isActive ? Design.accent : Design.textMuted)
                                        font.pixelSize: 11
                                    }
                                    MouseArea {
                                        id: restoreMa
                                        anchors.fill: parent
                                        hoverEnabled: true
                                        cursorShape: Qt.PointingHandCursor
                                        onEntered: {
                                            const gp = mapToGlobal(width * 0.5, height);
                                            Design.showGlobalTooltip("Kleinmachen (zurück als Fenster)", gp.x, gp.y + 6);
                                        }
                                        onExited: Design.hideGlobalTooltip()
                                        onClicked: {
                                            Design.hideGlobalTooltip();
                                            DesktopGrid.demoteFullStageCapsule(stageTabPill.instId);
                                        }
                                    }
                                }

                                // ICON 2: BEENDEN (✕ Fenster schließen)
                                Rectangle {
                                    width: 20; height: 20; radius: Math.min(10, Design.radiusControl)
                                    color: closeMa.containsMouse ? Design.dangerBg : "transparent"
                                    opacity: (stageTabPill.isActive || tabHover.hovered) ? 1.0 : 0.72

                                    Text {
                                        anchors.centerIn: parent
                                        text: barRoot.ic("windowBead.close", "✕")
                                        color: closeMa.containsMouse ? Design.dangerFg : (stageTabPill.isActive ? Design.accent : Design.textMuted)
                                        font.pixelSize: 11
                                    }
                                    MouseArea {
                                        id: closeMa
                                        anchors.fill: parent
                                        hoverEnabled: true
                                        cursorShape: Qt.PointingHandCursor
                                        onEntered: {
                                            const gp = mapToGlobal(width * 0.5, height);
                                            Design.showGlobalTooltip("Fenster beenden", gp.x, gp.y + 6);
                                        }
                                        onExited: Design.hideGlobalTooltip()
                                        onClicked: {
                                            Design.hideGlobalTooltip();
                                            DesktopGrid.closeCapsule(stageTabPill.instId);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        MxButton {
            id: appsLauncherBtn
            visible: false
            compact: true
            activeState: barRoot.appsPopoverOpen
            variant: barRoot.appsPopoverOpen ? "primary" : "soft"
            iconText: barRoot.ic("windowBead.dockGrid", "⊞")
            text: "Programme"
            tooltip: "Alle Matrixel-Programme als Fenster oder auf der Hauptbühne starten"
            onClicked: barRoot.toggleAppsPopoverRequested(appsLauncherBtn)
        }

        // Dezente Schnellstarter für noch nicht auf der Hauptbühne geöffnete Werkzeuge
        MxButton {
            visible: !barRoot.hasFullStageApp("easel") && !barRoot.hasFullStageApp("atelier")
            compact: true; variant: "soft"; iconText: barRoot.ic("os.atelier"); text: barRoot.tr("os.tab.atelier")
            onClicked: barRoot.openMainTabRequested("atelier")
        }
        MxButton {
            visible: !barRoot.hasFullStageApp("sketch")
            compact: true; variant: "soft"; iconText: barRoot.ic("os.sketch"); text: barRoot.tr("os.tab.sketch")
            onClicked: barRoot.openMainTabRequested("sketch")
        }
        MxButton {
            visible: !barRoot.hasFullStageApp("notes")
            compact: true; variant: "soft"; iconText: barRoot.ic("os.notes")
            text: barRoot.tr("os.tab.notes") + " (" + NotesSync.totalOpenCount + ")"
            onClicked: barRoot.openMainTabRequested("notes")
            onRightClicked: barRoot.spawnDesktopAppRequested("notes", barRoot.tr("os.tab.notes"), barRoot.ic("os.notes"), "")
        }
        MxButton {
            visible: !barRoot.hasFullStageApp("settings")
            compact: true; variant: "icon"; iconText: barRoot.ic("os.settings")
            onClicked: barRoot.openMainTabRequested("settings")
        }

        Item { Layout.fillWidth: true }

        MxButton {
            compact: true; variant: "icon"
            iconText: Design.darkMode ? barRoot.ic("os.darkMode") : barRoot.ic("os.lightMode")
            onClicked: Design.toggleDarkMode()
        }
        MxButton {
            compact: true
            activeState: barRoot.hasFullStageApp("memory")
            variant: barRoot.hasFullStageApp("memory") ? "primary" : "soft"
            iconText: barRoot.ic("model.thinking", "🧠")
            text: MemoryEngine.compressedBlockCount > 0
                  ? ("Gedächtnis (" + MemoryEngine.compressedBlockCount + " · " + MemoryEngine.promptCardsCount + ")")
                  : ("Gedächtnis (" + MemoryEngine.promptCardsCount + ")")
            tooltip: "🧠 3-Schichten-Gedächtnis & Wissens-DB öffnen ("
                     + MemoryEngine.compressedBlockCount + " Gesprächs-Blöcke · "
                     + MemoryEngine.promptCardsCount + " aktive Prompt-Karten / "
                     + MemoryEngine.totalCardsCount + " gesamt · Cache: "
                     + MemoryEngine.cacheTimerLabel + ")"
            onClicked: barRoot.openMemoryInspectorRequested()
        }
        MxButton {
            compact: true
            variant: OsTools.timerRunning || OsTools.alarmRinging ? "primary" : "icon"
            iconText: OsTools.alarmRinging ? barRoot.ic("os.alarm") : barRoot.ic("os.tools")
            text: OsTools.timerRunning ? OsTools.timerLabel : ""
            onClicked: barRoot.spawnDesktopAppRequested("calculator", barRoot.tr("os.tab.tools"), barRoot.ic("os.tools"), "")
            onRightClicked: barRoot.spawnDesktopAppRequested("alarm", barRoot.tr("os.tab.tools"), barRoot.ic("os.alarm"), "")
        }
        MxButton {
            compact: true
            variant: Conference.running ? "primary" : "icon"
            iconText: barRoot.ic("os.conference")
            onClicked: barRoot.openConferenceRequested()
        }
        MxButton {
            compact: true; variant: "icon"; iconText: barRoot.ic("os.screenshot")
            onClicked: AiEngine.captureAndAttachScreenshot()
        }

        MxButton {
            compact: true
            variant: StageCtrl.zenFullScreen ? "primary" : "soft"
            text: "⛶ Vollbild"
            tooltip: "Alle Leisten, Wände & Rollo ausblenden – jeden Pixel nutzen (F11)"
            onClicked: StageCtrl.zenFullScreen = !StageCtrl.zenFullScreen
        }

        MxButton {
            compact: true; variant: "primary"; iconText: barRoot.ic("os.command"); text: "^K"
            onClicked: barRoot.openCommandPaletteRequested()
        }

        Item {
            implicitWidth: audioBtn.implicitWidth
            implicitHeight: audioBtn.implicitHeight
            MxButton {
                id: audioBtn; compact: true
                variant: Cockpit.audioMuted ? "danger" : "soft"
                text: (Cockpit.audioMuted ? barRoot.ic("os.audioMuted") : barRoot.ic("os.audioOn")) + " " + Cockpit.audioVolume + "%"
                onClicked: Cockpit.toggleAudioMute()
            }
            MouseArea {
                anchors.fill: parent; acceptedButtons: Qt.NoButton
                onWheel: function(wheel) {
                    var step = wheel.angleDelta.y > 0 ? 5 : -5
                    Cockpit.setAudioVolume(Math.max(0, Math.min(130, Cockpit.audioVolume + step)))
                }
            }
        }

        Rectangle {
            id: piTopSyncPill
            height: 22
            width: piTopRow.implicitWidth + 14
            radius: Math.min(height * 0.5, Design.radiusChip)
            readonly property string amp: NotesSync.syncAmpel
            readonly property bool busy: NotesSync.syncing || amp === "syncing"
            color: Design.withAlpha(Design.cardBg, 0.78)
            border.width: 1
            border.color: busy ? "#F59E0B"
                        : (amp === "green" ? "#22C55E"
                        : (amp === "red" ? "#EF4444" : Design.withAlpha(Design.borderSubtle, 0.85)))

            Row {
                id: piTopRow
                anchors.centerIn: parent
                spacing: 5
                Rectangle {
                    width: 7; height: 7; radius: Math.min(3.5, Design.radiusIndicator)
                    anchors.verticalCenter: parent.verticalCenter
                    color: piTopSyncPill.busy ? "#F59E0B"
                         : (piTopSyncPill.amp === "green" ? "#22C55E"
                         : (piTopSyncPill.amp === "yellow" ? "#EAB308"
                         : (piTopSyncPill.amp === "red" ? "#EF4444" : Design.textMuted)))
                    SequentialAnimation on opacity {
                        running: piTopSyncPill.busy
                        loops: Animation.Infinite
                        NumberAnimation { from: 1.0; to: 0.25; duration: 550 }
                        NumberAnimation { from: 0.25; to: 1.0; duration: 550 }
                    }
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: piTopSyncPill.busy ? "Pi Sync…"
                        : (NotesSync.pendingOutboxCount > 0 ? ("🍓 Pi +" + NotesSync.pendingOutboxCount) : "🍓 Pi")
                    color: Design.textSecondary
                    font.family: Design.fontSans
                    font.pixelSize: 10
                    font.weight: Font.Medium
                }
            }

            MouseArea {
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onEntered: Design.showGlobalTooltip(parent, "Raspberry-Pi Heim-Sync: " + NotesSync.piEndpointStatus + " (Klick für Sofort-Abgleich)")
                onExited: Design.hideGlobalTooltip(parent)
                onClicked: NotesSync.syncNow(false)
            }
        }

        Rectangle {
            height: 22
            width: verTopTxt.implicitWidth + 12
            radius: Math.min(height * 0.5, Design.radiusChip)
            color: Design.withAlpha(Design.cardBg, 0.72)
            border.width: 1
            border.color: Design.withAlpha(Design.accent, 0.45)

            Text {
                id: verTopTxt
                anchors.centerIn: parent
                text: "v" + Qt.application.version
                color: Design.accent
                font.family: Design.fontMono
                font.pixelSize: 10
                font.weight: Font.Medium
            }
        }

        MxButton {
            compact: true
            activeState: barRoot.quickPopoverOpen
            variant: "soft"
            iconText: SettingsEngine.activeUserIcon
            text: SettingsEngine.activeUserName + " · " + VoiceTig.clockLabel + " " + barRoot.ic("ui.chevronDown")
            onClicked: barRoot.toggleQuickPopoverRequested()
        }
    }
}
