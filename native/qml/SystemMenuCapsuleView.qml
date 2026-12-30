import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
Item {
    id: sysRoot
    anchors.fill: parent
    property string searchQuery: ""
    property string activeCategory: "all"
    property int selectedIndex: 0
    readonly property bool wideCompassMode: width >= SuperDeck.compassSplitWidth
    function ic(k, fb) { void(Design.iconRevision); return Design.icon(k, fb || ""); }
    ListModel { id: stableProgModel }
    property string lastListSignature: ""
    function syncStablePrograms() {
        var raw = SuperDeck.queryPrograms(sysRoot.searchQuery, sysRoot.activeCategory);
        var sigParts = [];
        for (var i = 0; i < raw.length; ++i) {
            sigParts.push(String(raw[i].appType || "") + ":" + String(raw[i].title || ""));
        }
        var sig = sysRoot.searchQuery + "|" + sysRoot.activeCategory + "|" + sigParts.join(",");
        if (sig === sysRoot.lastListSignature && stableProgModel.count === raw.length) {
            // IN-PLACE-UPDATE: Ändert nur Badges/Punkte, rührt Scroll-Position (contentY) um 0,0 Pixel an!
            for (var j = 0; j < raw.length; ++j) {
                stableProgModel.setProperty(j, "liveBadge", String(raw[j].liveBadge || ""));
                stableProgModel.setProperty(j, "isOpen", Boolean(raw[j].isOpen));
                stableProgModel.setProperty(j, "icon", String(raw[j].icon || "🧩"));
            }
            return;
        }
        sysRoot.lastListSignature = sig;
        stableProgModel.clear();
        for (var k = 0; k < raw.length; ++k) {
            stableProgModel.append({
                appType: String(raw[k].appType || "files"),
                title: String(raw[k].title || ""),
                sub: String(raw[k].sub || ""),
                icon: String(raw[k].icon || "🧩"),
                liveBadge: String(raw[k].liveBadge || ""),
                isOpen: Boolean(raw[k].isOpen),
                pluggedId: String(raw[k].pluggedId || "")
            });
        }
    }
    readonly property var programModel: {
        void(SuperDeck.revision);
        void(Design.iconRevision);
        return SuperDeck.queryPrograms(sysRoot.searchQuery, sysRoot.activeCategory);
    }
    onProgramModelChanged: syncStablePrograms()
    Component.onCompleted: syncStablePrograms()
    readonly property var settingsHits: {
        void(ConfigEngine.revision);
        if (sysRoot.searchQuery.trim().length < 2 || sysRoot.searchQuery.trim().startsWith("?")) return [];
        return ConfigEngine.searchAll(sysRoot.searchQuery.trim());
    }
    function launchSettingsHit(hit) {
        if (!hit) return;
        var centerId = String(hit.center || "settings");
        var branchId = String(hit.id || "appearance");
        var title = String(hit.centerTitle || "System-Einstellungen");
        var icon = String(hit.centerIcon || "⚙️");
        Qt.callLater(function() {
            DesktopGrid.spawnCapsule(centerId, title, icon, branchId, false);
        });
    }
    readonly property var instantCard: {
        void(SuperDeck.revision);
        return SuperDeck.evaluateInstantCard(sysRoot.searchQuery);
    }
    readonly property var fileHits: {
        void(SuperDeck.revision);
        return SuperDeck.searchHeimatFiles(sysRoot.searchQuery);
    }
    readonly property var openWindowsList: {
        void(SuperDeck.revision);
        return SuperDeck.runningWindows();
    }
    readonly property var recentFilesList: {
        void(SuperDeck.revision);
        return SuperDeck.recentHeimatFiles();
    }
    function launchProgramEntry(entry, forceFullStage) {
        if (!entry) return;
        const appType = String(entry.appType || "files");
        const title = String(entry.title || appType);
        const icon = String(entry.icon || "🧩");
        Qt.callLater(function() {
            if (appType === "easel") {
                DesktopGrid.openAtelierWorkspace(Easel.activePortfolioName, icon);
            } else if (forceFullStage) {
                DesktopGrid.spawnFullStageCapsule(appType, title, icon, "");
            } else {
                DesktopGrid.spawnCapsule(appType, title, icon, "", false);
            }
        });
    }
    function executePrimaryEnter(forceFullStage) {
        if (instantCard && instantCard.active) {
            if (SuperDeck.executeInstantCard(instantCard.actionId, instantCard.payload)) {
                sysRoot.searchQuery = "";
                searchBox.text = "";
                return;
            }
        }
        if (programModel.length > 0) {
            const idx = Math.max(0, Math.min(sysRoot.selectedIndex, programModel.length - 1));
            launchProgramEntry(programModel[idx], forceFullStage);
            return;
        }
        if (settingsHits.length > 0) {
            launchSettingsHit(settingsHits[0]);
            return;
        }
        if (fileHits.length > 0) {
            const f = fileHits[0];
            Qt.callLater(function() {
                if (f.isDir) DesktopGrid.spawnCapsule("files", f.name, "📁", f.path, false);
                else FileMgr.openQuickLook(f.path);
            });
            return;
        }
        if (sysRoot.searchQuery.trim().length > 0) {
            SuperDeck.executeInstantCard("ask-ai", sysRoot.searchQuery.trim());
            sysRoot.searchQuery = "";
            searchBox.text = "";
        }
    }
    Connections {
        target: SuperDeck
        function onFocusSearchRequested() {
            searchBox.forceActiveFocus();
        }
    }
    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            MxInput {
                id: searchBox
                Layout.fillWidth: true
                placeholderText: "🦉 Suchen, rechnen (148*1,2), timer 10 oder ?Frage an KI …"
                text: sysRoot.searchQuery
                onTextEdited: {
                    sysRoot.searchQuery = text;
                    sysRoot.selectedIndex = 0;
                }
                Keys.onDownPressed: {
                    if (sysRoot.programModel.length > 0)
                        sysRoot.selectedIndex = (sysRoot.selectedIndex + 1) % sysRoot.programModel.length;
                }
                Keys.onUpPressed: {
                    if (sysRoot.programModel.length > 0)
                        sysRoot.selectedIndex = (sysRoot.selectedIndex - 1 + sysRoot.programModel.length) % sysRoot.programModel.length;
                }
                Keys.onReturnPressed: function(ev) {
                    sysRoot.executePrimaryEnter((ev.modifiers & Qt.ShiftModifier) !== 0);
                }
                Keys.onEscapePressed: {
                    if (sysRoot.searchQuery.length > 0) {
                        sysRoot.searchQuery = "";
                        searchBox.text = "";
                    } else {
                        DesktopGrid.summonOrToggleSystemMenuLeft();
                    }
                }
            }
            MxButton {
                visible: sysRoot.searchQuery.length > 0
                compact: true
                variant: "ghost"
                text: sysRoot.ic("os.close", "✕")
                tooltip: "Suche leeren"
                onClicked: {
                    sysRoot.searchQuery = "";
                    searchBox.text = "";
                    searchBox.forceActiveFocus();
                }
            }
        }
        Rectangle {
            visible: Boolean(sysRoot.instantCard && sysRoot.instantCard.active)
            Layout.fillWidth: true
            implicitHeight: 48
            radius: Design.radiusCard
            color: Design.withAlpha(Design.accent, 0.16)
            border.width: 1.5
            border.color: Design.accent
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 10
                anchors.rightMargin: 10
                spacing: 8
                Text { text: sysRoot.instantCard.icon || "⚡"; font.pixelSize: 16 }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1
                    Text {
                        text: sysRoot.instantCard.title || ""
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                    Text {
                        text: sysRoot.instantCard.subtitle || ""
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                }
                MxButton {
                    compact: true
                    variant: "primary"
                    text: sysRoot.instantCard.actionLabel || "Ausführen"
                    onClicked: {
                        SuperDeck.executeInstantCard(sysRoot.instantCard.actionId, sysRoot.instantCard.payload);
                        sysRoot.searchQuery = "";
                        searchBox.text = "";
                    }
                }
            }
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: DesktopGrid.chatMenuOpen ? "soft" : "ghost"
                text: "💬 Chat-Liste"
                tooltip: "Chat-Liste links einhängen / einblenden"
                onClicked: Qt.callLater(function() { DesktopGrid.summonOrToggleChatMenuLeft() })
            }
            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: !StageCtrl.chatSheetCollapsed ? "soft" : "ghost"
                text: !StageCtrl.chatSheetCollapsed ? "✨ Rollo offen" : "✨ Chat-Rollo"
                tooltip: "KI-Chat-Rollo ein-/ausklappen"
                onClicked: StageCtrl.chatSheetCollapsed = !StageCtrl.chatSheetCollapsed
            }
            MxButton {
                compact: true
                variant: "ghost"
                text: Design.darkMode ? sysRoot.ic("os.darkMode", "🌙") : sysRoot.ic("os.lightMode", "☀️")
                tooltip: "Hell- / Dunkel-Modus umschalten"
                onClicked: Design.toggleDarkMode()
            }
        }
        Flickable {
            Layout.fillWidth: true
            implicitHeight: 28
            contentWidth: catRow.implicitWidth
            contentHeight: height
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Row {
                id: catRow
                spacing: 5
                Repeater {
                    model: SuperDeck.categories
                    delegate: Rectangle {
                        readonly property bool activeCat: sysRoot.activeCategory === modelData.id
                        height: 26
                        width: catLbl.implicitWidth + 18
                        radius: Design.radiusTable
                        color: activeCat ? Design.selectionBg : Design.withAlpha(Design.cardBg, 0.55)
                        border.width: 1
                        border.color: activeCat ? Design.accent : Design.cardBorder
                        Text {
                            id: catLbl
                            anchors.centerIn: parent
                            text: (modelData.fallbackIcon || "") + " " + (modelData.label || "")
                            color: activeCat ? Design.textPrimary : Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            font.weight: (activeCat) ? Font.Medium : Font.Normal
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                sysRoot.activeCategory = modelData.id;
                                sysRoot.selectedIndex = 0;
                            }
                        }
                    }
                }
            }
        }
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 10
            ColumnLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                Layout.preferredWidth: sysRoot.wideCompassMode ? Math.round(sysRoot.width * 0.54) : sysRoot.width
                spacing: 6
                // Intelligente Einstellungs- & Anzeige-Treffer (z. B. bei 'ansicht', 'anzeige', 'rechtschreibung', 'wlan')
                ColumnLayout {
                    visible: sysRoot.settingsHits.length > 0
                    Layout.fillWidth: true
                    spacing: 4
                    Text {
                        text: "⚙️ Einstellungen & Schalter (" + Math.min(5, sysRoot.settingsHits.length) + ")"
                        color: Design.accent
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        font.weight: Font.Medium
                    }
                    Repeater {
                        model: sysRoot.settingsHits.slice(0, 5)
                        delegate: Rectangle {
                            Layout.fillWidth: true
                            height: 36
                            radius: Design.radiusInput
                            color: sHitMa.containsMouse ? Design.withAlpha(Design.accent, 0.16) : Design.withAlpha(Design.cardBg, 0.72)
                            border.width: 1
                            border.color: sHitMa.containsMouse ? Design.accent : Design.cardBorder
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 9
                                anchors.rightMargin: 9
                                spacing: 7
                                Text { text: modelData.icon || "⚙️"; font.pixelSize: 13 }
                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 0
                                    Text {
                                        text: modelData.title || ""
                                        color: Design.textPrimary
                                        font.family: Design.fontSans
                                        font.pixelSize: 11
                                        font.weight: Font.Medium
                                        elide: Text.ElideRight
                                        Layout.fillWidth: true
                                    }
                                    Text {
                                        text: (modelData.centerTitle ? (modelData.centerTitle + " · ") : "") + (modelData.sub || "")
                                        color: Design.textMuted
                                        font.family: Design.fontSans
                                        font.pixelSize: 10
                                        elide: Text.ElideRight
                                        Layout.fillWidth: true
                                    }
                                }
                                Text { text: "→"; color: Design.accent; font.pixelSize: 12; font.weight: Font.Medium }
                            }
                            MouseArea {
                                id: sHitMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: sysRoot.launchSettingsHit(modelData)
                            }
                        }
                    }
                }
                ListView {
                    id: progListView
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    spacing: 4
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }
                    model: stableProgModel
                    delegate: Rectangle {
                        readonly property bool keySel: index === sysRoot.selectedIndex && searchBox.activeFocus
                        width: ListView.view.width
                        height: 50
                        radius: Design.radiusInput
                        color: (rowMa.containsMouse || keySel)
                               ? Design.withAlpha(Design.accent, 0.15)
                               : Design.withAlpha(Design.cardBg, 0.68)
                        border.width: (rowMa.containsMouse || keySel || model.isOpen) ? 1.2 : 1
                        border.color: (rowMa.containsMouse || keySel)
                                      ? Design.accent
                                      : (model.isOpen ? Design.withAlpha(Design.accent, 0.55) : Design.cardBorder)
                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 10
                            anchors.rightMargin: 8
                            spacing: 8
                            RowLayout {
                                spacing: 5
                                Rectangle {
                                    width: 6; height: 6; radius: Math.min(3, Design.radiusIndicator)
                                    visible: Boolean(model.isOpen)
                                    color: Design.accent
                                }
                                Text { text: model.icon || "🧩"; font.pixelSize: 23; color: Design.textPrimary }
                            }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 0
                                Text {
                                    text: model.title || ""
                                    color: Design.textPrimary
                                    font.family: Design.fontSans
                                    font.pixelSize: 12
                                    font.weight: Font.Medium
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: model.sub || ""
                                    color: Design.textMuted
                                    font.family: Design.fontSans
                                    font.pixelSize: 10
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }
                            }
                            Rectangle {
                                visible: Boolean(model.liveBadge && model.liveBadge.length > 0)
                                height: 20
                                width: badgeTxt.implicitWidth + 12
                                radius: Math.min(10, Design.radiusChip)
                                color: Design.withAlpha(Design.accent, 0.16)
                                border.width: 1
                                border.color: Design.withAlpha(Design.accent, 0.45)
                                Text {
                                    id: badgeTxt
                                    anchors.centerIn: parent
                                    text: model.liveBadge || ""
                                    color: Design.textPrimary
                                    font.family: Design.fontMono
                                    font.pixelSize: 10
                                    font.weight: Font.Medium
                                }
                            }
                            MxButton {
                                compact: true
                                variant: "ghost"
                                text: sysRoot.ic("windowBead.fullscreen", "⛶")
                                tooltip: "Direkt groß auf der Hauptbühne öffnen (Shift+Enter)"
                                z: 3
                                onClicked: sysRoot.launchProgramEntry({ appType: model.appType, title: model.title, icon: model.icon }, true)
                            }
                        }
                        MouseArea {
                            id: rowMa
                            anchors.fill: parent
                            anchors.rightMargin: 38
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: sysRoot.launchProgramEntry({ appType: model.appType, title: model.title, icon: model.icon }, false)
                        }
                    }
                }
                ColumnLayout {
                    visible: sysRoot.fileHits.length > 0
                    Layout.fillWidth: true
                    spacing: 3
                    Text {
                        text: "📂 Treffer in deiner Heimat (" + sysRoot.fileHits.length + ")"
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        font.weight: Font.Medium
                    }
                    Repeater {
                        model: sysRoot.fileHits
                        delegate: Rectangle {
                            Layout.fillWidth: true
                            height: 30
                            radius: Design.radiusInput
                            color: fHitMa.containsMouse ? Design.withAlpha(Design.accent, 0.14) : Design.withAlpha(Design.cardBg, 0.5)
                            border.width: 1
                            border.color: Design.cardBorder
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 8
                                anchors.rightMargin: 8
                                spacing: 6
                                Text { text: modelData.icon || "📄"; font.pixelSize: 19 }
                                Text {
                                    text: String(modelData.name || "").replace(/[\r\n]+/g, " · ")
                                    maximumLineCount: 1
                                    color: Design.textPrimary
                                    font.family: Design.fontSans
                                    font.pixelSize: 11
                                    elide: Text.ElideMiddle
                                    Layout.fillWidth: true
                                }
                                Text {
                                    visible: Boolean(modelData.kiLocked)
                                    text: "KI-gesperrt"
                                    color: Design.accent
                                    font.family: Design.fontMono
                                    font.pixelSize: 9
                                }
                            }
                            MouseArea {
                                id: fHitMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    const isDir = Boolean(modelData.isDir);
                                    const name = String(modelData.name || "Ordner");
                                    const p = String(modelData.path || "");
                                    Qt.callLater(function() {
                                        if (isDir) DesktopGrid.spawnCapsule("files", name, "📁", p, false);
                                        else FileMgr.openQuickLook(p);
                                    });
                                }
                            }
                        }
                    }
                }
            }
            SystemMenuCompassPane {
                visible: sysRoot.wideCompassMode
                Layout.fillHeight: true
                Layout.preferredWidth: Math.round(sysRoot.width * 0.43)
                openWindowsList: sysRoot.openWindowsList
                recentFilesList: sysRoot.recentFilesList
            }
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Text {
                Layout.fillWidth: true
                text: SuperDeck.superHoldRecording
                      ? "🎙️ Funkgerät aktiv – sprich deinen Befehl (Loslassen = Senden)"
                      : "Super / ^K: Menü · Super + ← → ↑ ↓: Andocken · Halten: Sprache"
                color: SuperDeck.superHoldRecording ? Design.accent : Design.textMuted
                font.family: Design.fontMono
                font.pixelSize: 9
                elide: Text.ElideRight
            }
            Text {
                text: "v" + Qt.application.version
                color: Design.accent
                font.family: Design.fontMono
                font.pixelSize: 9
                font.weight: Font.Medium
            }
        }
    }
}
