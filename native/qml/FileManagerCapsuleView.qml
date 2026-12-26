import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: fmRoot
    property string capsuleId: ""
    property alias instanceId: fmRoot.capsuleId
    property string initialPath: ""
    property string currentDir: initialPath.length > 0 ? initialPath : DesktopGrid.heimatRoot
    property string filterText: ""
    property var entries: []
    property int selectedIndex: -1

    property string viewLayout: DesktopGrid.getUiPref("fm.viewLayout", "list")
    property string sortField: DesktopGrid.getUiPref("fm.sortField", "name")
    property bool sortAsc: DesktopGrid.getUiPref("fm.sortAsc", "1") === "1"
    property bool showDotFiles: DesktopGrid.getUiPref("fm.showDots", "0") === "1"

    readonly property bool isPartnerPicker: DesktopGrid.partnerSessionActive && DesktopGrid.partnerCapsuleId === fmRoot.capsuleId
    readonly property string bondedPartnerId: fmRoot.capsuleId.length > 0 ? DesktopGrid.bondedPartnerOf(fmRoot.capsuleId) : ""
    readonly property bool isCommanderBonded: bondedPartnerId.length > 0

    signal launchWaylandAppRequested(string cmd, var args)

    color: Design.surface
    radius: Design.radiusCard
    clip: true

    function parseKb(szStr) {
        if (!szStr || szStr === "Ordner") return -1;
        const m = String(szStr).match(/([0-9.]+)/);
        return m ? parseFloat(m[1]) : 0;
    }

    function extOf(name) {
        const idx = String(name || "").lastIndexOf(".");
        return idx > 0 ? String(name).slice(idx + 1).toLowerCase() : "";
    }

    function isImageFile(name) {
        const e = extOf(name);
        return e === "png" || e === "jpg" || e === "jpeg" || e === "webp" || e === "gif" || e === "bmp" || e === "svg";
    }

    function applySort(rawList) {
        let arr = [];
        for (let i = 0; i < rawList.length; ++i) {
            const it = rawList[i];
            if (!fmRoot.showDotFiles && String(it.name || "").startsWith(".")) continue;
            if (fmRoot.filterText.trim().length > 0
                && String(it.name || "").toLowerCase().indexOf(fmRoot.filterText.trim().toLowerCase()) < 0) {
                continue;
            }
            arr.push(it);
        }
        const dirFactor = fmRoot.sortAsc ? 1 : -1;
        arr.sort(function(a, b) {
            if (!!a.isDir !== !!b.isDir) return a.isDir ? -1 : 1;
            if (fmRoot.sortField === "size") {
                return (parseKb(a.sizeLabel) - parseKb(b.sizeLabel)) * dirFactor;
            }
            if (fmRoot.sortField === "date") {
                return String(a.modifiedLabel || "").localeCompare(String(b.modifiedLabel || "")) * dirFactor;
            }
            if (fmRoot.sortField === "type") {
                const cmp = extOf(a.name).localeCompare(extOf(b.name));
                if (cmp !== 0) return cmp * dirFactor;
            }
            return String(a.name || "").localeCompare(String(b.name || ""), "de", { numeric: true, sensitivity: "base" }) * dirFactor;
        });
        return arr;
    }

    function reloadDir(targetPath) {
        let p = (targetPath && targetPath.length > 0) ? targetPath : fmRoot.currentDir;
        FileMgr.leftPane.setShowHidden(fmRoot.showDotFiles);
        FileMgr.leftPane.setCurrentPath(p);
        const resolved = FileMgr.leftPane.currentPath;
        fmRoot.currentDir = resolved;
        const cnt = FileMgr.leftPane.entryCount;
        let raw = [];
        for (let i = 0; i < cnt; ++i) {
            const idx = FileMgr.leftPane.index(i, 0);
            raw.push({
                name: FileMgr.leftPane.data(idx, 257) || "",
                path: FileMgr.leftPane.data(idx, 258) || "",
                isDir: !!FileMgr.leftPane.data(idx, 259),
                sizeLabel: FileMgr.leftPane.data(idx, 260) || "",
                modifiedLabel: FileMgr.leftPane.data(idx, 261) || "",
                rightsLabel: FileMgr.leftPane.data(idx, 262) || "",
                icon: FileMgr.leftPane.data(idx, 263) || "📄",
                kiLocked: !!FileMgr.leftPane.data(idx, 264)
            });
        }
        fmRoot.entries = applySort(raw);
        fmRoot.selectedIndex = fmRoot.entries.length > 0 ? 0 : -1;
        if (fmRoot.capsuleId.length > 0 && resolved !== fmRoot.initialPath) {
            const folderTitle = resolved.split("/").filter(Boolean).pop() || "Heimat";
            DesktopGrid.updateCapsulePath(fmRoot.capsuleId, resolved, folderTitle);
        }
    }

    function activateEntry(item) {
        if (!item) return;
        if (item.isDir) {
            reloadDir(item.path);
            return;
        }
        if (fmRoot.isPartnerPicker) {
            DesktopGrid.commitPartnerFile(item.path);
            return;
        }
        FileMgr.openQuickLook(item.path);
    }

    function toggleCommanderTwin() {
        if (fmRoot.capsuleId.length === 0) return;
        if (fmRoot.isCommanderBonded) {
            const pid = fmRoot.bondedPartnerId; DesktopGrid.unbondCapsule(fmRoot.capsuleId); if (pid.length > 0) DesktopGrid.closeCapsule(pid);
        } else {
            DesktopGrid.spawnBondedTwin(fmRoot.capsuleId);
        }
    }

    Component.onCompleted: reloadDir(currentDir)

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 8
        spacing: 6

        Rectangle {
            visible: fmRoot.isPartnerPicker
            Layout.fillWidth: true
            implicitHeight: 34
            radius: Design.radiusSm
            color: Design.withAlpha(Design.accent, 0.16)
            border.width: 1
            border.color: Design.accent

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 8; anchors.rightMargin: 8
                spacing: 6
                Text {
                    Layout.fillWidth: true
                    text: "📎 Partner-Auswahl: Datei anklicken oder übergeben"
                    color: Design.textPrimary
                    font.pixelSize: 11; font.bold: true
                    elide: Text.ElideRight
                }
                MxButton {
                    compact: true; primary: true
                    enabled: fmRoot.selectedIndex >= 0 && fmRoot.selectedIndex < fmRoot.entries.length && !fmRoot.entries[fmRoot.selectedIndex].isDir
                    text: "✓ Übergeben"
                    tooltipText: "Ausgewählte Datei an das rufende Nachbarfenster übergeben"
                    onClicked: DesktopGrid.commitPartnerFile(fmRoot.entries[fmRoot.selectedIndex].path)
                }
                MxButton {
                    compact: true
                    text: "✕"
                    tooltipText: "Partner-Auswahl schließen"
                    onClicked: DesktopGrid.cancelPartnerSession()
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 5

            MxButton {
                compact: true
                iconText: "⬆"
                tooltipText: "Eine Ordnerebene nach oben"
                onClicked: {
                    const parts = fmRoot.currentDir.split("/").filter(Boolean);
                    if (parts.length > 1) { parts.pop(); reloadDir("/" + parts.join("/")); }
                }
            }
            MxButton {
                compact: true
                iconText: "🏠"
                tooltipText: "Zur persönlichen Matrixel-Heimat springen"
                onClicked: reloadDir(DesktopGrid.heimatRoot)
            }
            MxButton {
                compact: true
                iconText: "📥"
                tooltipText: "Zum Linux-Downloads-Ordner (~/Downloads) wechseln"
                onClicked: reloadDir(DesktopGrid.heimatRoot.split("/Matrixel-Heimat")[0] + "/Downloads")
            }

            MxInput {
                Layout.fillWidth: true
                Layout.minimumWidth: 80
                text: fmRoot.currentDir
                placeholderText: "/Pfad..."
                onAccepted: reloadDir(text)
            }

            MxInput {
                visible: fmRoot.width >= 380
                Layout.preferredWidth: Math.min(130, fmRoot.width * 0.24)
                placeholderText: "Filter..."
                text: fmRoot.filterText
                onTextEdited: { fmRoot.filterText = text; reloadDir(fmRoot.currentDir); }
            }

            MxButton {
                compact: true
                primary: fmRoot.isCommanderBonded
                text: fmRoot.isCommanderBonded ? "🔗 Einfach" : "⌨ Commander"
                tooltipText: fmRoot.isCommanderBonded
                    ? "Commander-Verbund lösen und 2. Dateifenster schließen"
                    : "Commander-Modus: Öffnet ein 2. gekoppeltes Dateifenster direkt daneben!"
                onClicked: fmRoot.toggleCommanderTwin()
            }
        }

        Flickable {
            Layout.fillWidth: true
            implicitHeight: 28
            contentWidth: viewSortRow.implicitWidth
            contentHeight: 28
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            Row {
                id: viewSortRow
                spacing: 4

                Repeater {
                    model: [
                        { id: "list",    lbl: "☰ Liste",   tip: "Detail-Listenansicht mit Größe & Änderungsdatum" },
                        { id: "tiles",   lbl: "⊞ Kacheln", tip: "Kachel-Ansicht mit echter Bild-Vorschau" },
                        { id: "compact", lbl: "▤ Kompakt", tip: "Platzsparende mehrspaltige Kompaktansicht" }
                    ]
                    delegate: MxButton {
                        compact: true
                        primary: fmRoot.viewLayout === modelData.id
                        text: modelData.lbl
                        tooltipText: modelData.tip
                        onClicked: {
                            fmRoot.viewLayout = modelData.id;
                            DesktopGrid.setUiPref("fm.viewLayout", modelData.id);
                        }
                    }
                }

                Rectangle { width: 1; height: 20; y: 4; color: Design.borderSubtle }

                Repeater {
                    model: [
                        { id: "name", lbl: "Name",  tip: "Nach Dateiname sortieren" },
                        { id: "date", lbl: "Datum", tip: "Nach Änderungsdatum sortieren" },
                        { id: "size", lbl: "Größe", tip: "Nach Dateigröße sortieren" },
                        { id: "type", lbl: "Typ",   tip: "Nach Dateiendung sortieren" }
                    ]
                    delegate: MxButton {
                        compact: true
                        activeState: fmRoot.sortField === modelData.id
                        text: modelData.lbl + (fmRoot.sortField === modelData.id ? (fmRoot.sortAsc ? " ↑" : " ↓") : "")
                        tooltipText: modelData.tip + " (nochmal klicken kehrt Reihenfolge um)"
                        onClicked: {
                            if (fmRoot.sortField === modelData.id) {
                                fmRoot.sortAsc = !fmRoot.sortAsc;
                                DesktopGrid.setUiPref("fm.sortAsc", fmRoot.sortAsc ? "1" : "0");
                            } else {
                                fmRoot.sortField = modelData.id;
                                DesktopGrid.setUiPref("fm.sortField", modelData.id);
                            }
                            fmRoot.reloadDir(fmRoot.currentDir);
                        }
                    }
                }

                MxButton {
                    compact: true
                    activeState: fmRoot.showDotFiles
                    text: ".*"
                    tooltipText: "Versteckte Linux-Punktdateien (.*) ein-/ausblenden"
                    onClicked: {
                        fmRoot.showDotFiles = !fmRoot.showDotFiles;
                        DesktopGrid.setUiPref("fm.showDots", fmRoot.showDotFiles ? "1" : "0");
                        fmRoot.reloadDir(fmRoot.currentDir);
                    }
                }
            }
        }

        StackLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            currentIndex: fmRoot.viewLayout === "tiles" ? 1 : (fmRoot.viewLayout === "compact" ? 2 : 0)

            ListView {
                id: dirList
                clip: true
                spacing: 3
                interactive: contentHeight > height
                model: fmRoot.entries
                ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                delegate: Rectangle {
                    width: dirList.width - 6
                    height: 32
                    radius: Design.radiusSm
                    color: fmRoot.selectedIndex === index
                        ? Design.withAlpha(Design.accent, 0.16)
                        : (rowMa.containsMouse ? Design.surfaceAlt : "transparent")
                    border.width: fmRoot.selectedIndex === index ? 1 : 0
                    border.color: Design.accent

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 8; anchors.rightMargin: 8
                        spacing: 8

                        Text { text: modelData.icon || (modelData.isDir ? "📁" : "📄"); font.pixelSize: 14 }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.name
                            color: modelData.isDir ? Design.accent : Design.textPrimary
                            font.pixelSize: 12
                            font.bold: modelData.isDir
                            elide: Text.ElideMiddle
                        }
                        Text {
                            visible: fmRoot.isCommanderBonded && dirList.width > 420
                            text: modelData.rightsLabel || ""
                            color: Design.textMuted
                            font.family: Design.fontMono
                            font.pixelSize: 10
                        }
                        Text {
                            visible: dirList.width > 330
                            text: modelData.modifiedLabel || ""
                            color: Design.textMuted
                            font.pixelSize: 10
                        }
                        Text {
                            text: modelData.isDir ? "Ordner" : (modelData.sizeLabel || "")
                            color: Design.textSecondary
                            font.pixelSize: 11
                        }
                        Text { visible: !!modelData.kiLocked; text: "🔒"; font.pixelSize: 11 }
                    }

                    MouseArea {
                        id: rowMa
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        onClicked: function(mouse) {
                            fmRoot.selectedIndex = index;
                            if (mouse.button === Qt.RightButton) {
                                fileCtx.targetItem = modelData;
                                const pt = rowMa.mapToItem(fmRoot, mouse.x, mouse.y); fileCtx.openAt(pt.x, pt.y);
                            }
                        }
                        onDoubleClicked: fmRoot.activateEntry(modelData)
                    }
                }
            }

            GridView {
                id: tileGrid
                clip: true
                cellWidth: Math.max(108, Math.floor((width - 8) / Math.max(2, Math.floor(width / 124))))
                cellHeight: 104
                interactive: contentHeight > height
                model: fmRoot.entries
                ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                delegate: Item {
                    width: tileGrid.cellWidth
                    height: tileGrid.cellHeight

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: 4
                        radius: Design.radiusSm
                        color: fmRoot.selectedIndex === index
                            ? Design.withAlpha(Design.accent, 0.16)
                            : (tileMa.containsMouse ? Design.surfaceAlt : Design.surfaceElevated)
                        border.width: 1
                        border.color: fmRoot.selectedIndex === index ? Design.accent : Design.borderSubtle

                        ColumnLayout {
                            anchors.fill: parent
                            anchors.margins: 6
                            spacing: 4

                            Item {
                                Layout.fillWidth: true
                                Layout.fillHeight: true

                                Image {
                                    anchors.fill: parent
                                    visible: !modelData.isDir && fmRoot.isImageFile(modelData.name)
                                    source: visible ? ("file://" + modelData.path) : ""
                                    fillMode: Image.PreserveAspectCrop
                                    asynchronous: true
                                    sourceSize.width: 160
                                    sourceSize.height: 120
                                }
                                Text {
                                    anchors.centerIn: parent
                                    visible: modelData.isDir || !fmRoot.isImageFile(modelData.name)
                                    text: modelData.icon || (modelData.isDir ? "📁" : "📄")
                                    font.pixelSize: 26
                                }
                            }

                            Text {
                                Layout.fillWidth: true
                                horizontalAlignment: Text.AlignHCenter
                                text: modelData.name
                                color: Design.textPrimary
                                font.pixelSize: 11
                                font.bold: modelData.isDir
                                elide: Text.ElideMiddle
                            }
                        }

                        MouseArea {
                            id: tileMa
                            anchors.fill: parent
                            hoverEnabled: true
                            acceptedButtons: Qt.LeftButton | Qt.RightButton
                            onClicked: function(mouse) {
                                fmRoot.selectedIndex = index;
                                if (mouse.button === Qt.RightButton) {
                                    fileCtx.targetItem = modelData;
                                    const pt = tileMa.mapToItem(fmRoot, mouse.x, mouse.y); fileCtx.openAt(pt.x, pt.y);
                                }
                            }
                            onDoubleClicked: fmRoot.activateEntry(modelData)
                        }
                    }
                }
            }

            GridView {
                id: compactGrid
                clip: true
                cellWidth: Math.max(170, Math.floor((width - 8) / Math.max(1, Math.floor(width / 200))))
                cellHeight: 28
                interactive: contentHeight > height
                model: fmRoot.entries
                ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                delegate: Item {
                    width: compactGrid.cellWidth
                    height: compactGrid.cellHeight

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: 2
                        radius: Design.radiusSm
                        color: fmRoot.selectedIndex === index
                            ? Design.withAlpha(Design.accent, 0.16)
                            : (cmpMa.containsMouse ? Design.surfaceAlt : "transparent")

                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 6; anchors.rightMargin: 6
                            spacing: 5
                            Text { text: modelData.icon || (modelData.isDir ? "📁" : "📄"); font.pixelSize: 12 }
                            Text {
                                Layout.fillWidth: true
                                text: modelData.name
                                color: modelData.isDir ? Design.accent : Design.textPrimary
                                font.pixelSize: 11
                                elide: Text.ElideMiddle
                            }
                        }

                        MouseArea {
                            id: cmpMa
                            anchors.fill: parent
                            hoverEnabled: true
                            onClicked: fmRoot.selectedIndex = index
                            onDoubleClicked: fmRoot.activateEntry(modelData)
                        }
                    }
                }
            }
        }

        Flickable {
            visible: fmRoot.isCommanderBonded
            Layout.fillWidth: true
            implicitHeight: 28
            contentWidth: cmdRow.implicitWidth
            contentHeight: 28
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            Row {
                id: cmdRow
                spacing: 5

                MxButton {
                    compact: true; text: "F3 Vorschau"
                    tooltipText: "Schnellvorschau (QuickLook) der gewählten Datei öffnen"
                    enabled: fmRoot.selectedIndex >= 0
                    onClicked: if (fmRoot.selectedIndex >= 0) FileMgr.openQuickLook(fmRoot.entries[fmRoot.selectedIndex].path)
                }
                MxButton {
                    compact: true; text: "F5 → Partner kopieren"
                    tooltipText: "Ausgewählte Datei direkt in das gekoppelte Nachbar-Dateifenster kopieren"
                    enabled: fmRoot.selectedIndex >= 0 && !fmRoot.entries[fmRoot.selectedIndex].isDir
                    onClicked: {
                        const src = fmRoot.entries[fmRoot.selectedIndex].path;
                        const partnerCaps = DesktopGrid.gridCapsules;
                        let destDir = "";
                        for (let i = 0; i < partnerCaps.length; ++i) {
                            if (partnerCaps[i].instanceId === fmRoot.bondedPartnerId) {
                                destDir = partnerCaps[i].targetPath || "";
                                break;
                            }
                        }
                        if (destDir.length > 0 && FileMgr.copyEntryToDir(src, destDir)) {
                            StageCtrl.showOsToast("✓ Kopiert nach " + destDir);
                        }
                    }
                }
                MxButton {
                    compact: true; text: "F7 +Ordner"
                    tooltipText: "Neuen Unterordner im aktuellen Verzeichnis anlegen"
                    onClicked: newFolderPop.open()
                }
                MxButton {
                    compact: true; variant: "danger"; text: "F8 Papierkorb"
                    tooltipText: "Ausgewählten Eintrag sicher in den 30-Tage-Papierkorb legen"
                    enabled: fmRoot.selectedIndex >= 0
                    onClicked: {
                        if (fmRoot.selectedIndex >= 0 && FileMgr.moveToTrash(fmRoot.entries[fmRoot.selectedIndex].path)) {
                            fmRoot.reloadDir(fmRoot.currentDir);
                        }
                    }
                }
                MxButton {
                    compact: true; primary: true; text: ">_ Terminal hier"
                    tooltipText: "Öffnet ein Terminal-Fenster direkt in diesem Ordner"
                    onClicked: DesktopGrid.spawnCapsule("terminal", "Terminal", "💻", fmRoot.currentDir, true)
                }
            }
        }
    }

    MxKontextMenu {
        id: fileCtx
        property var targetItem: null
        menuItems: [
            { id: "open", label: "Öffnen / Vorschau", icon: "👁️" },
            { id: "chat", label: "An KI-Chat anhängen", icon: "📎" },
            { id: "lock", label: (targetItem && targetItem.kiLocked) ? "KI-Schloss öffnen (🔓)" : "Mit KI-Schloss sperren (🔒)", icon: "🛡️" },
            { id: "mkdir", label: "Neuer Ordner…", icon: "📁" },
            { id: "trash", label: "In Papierkorb legen", icon: "🗑️", danger: true }
        ]
        onActionTriggered: function(actId) {
            if (actId === "open" && targetItem) fmRoot.activateEntry(targetItem);
            else if (actId === "chat" && targetItem && !targetItem.isDir) {
                AiEngine.attachFileForContext(targetItem.path, !!targetItem.kiLocked);
                StageCtrl.showOsToast("📎 An KI-Chat übergeben: " + targetItem.name);
            } else if (actId === "lock" && targetItem) {
                FileMgr.toggleKiLock(targetItem.path);
                fmRoot.reloadDir(fmRoot.currentDir);
            } else if (actId === "mkdir") {
                newFolderPop.open();
            } else if (actId === "trash" && targetItem) {
                if (FileMgr.moveToTrash(targetItem.path)) fmRoot.reloadDir(fmRoot.currentDir);
            }
        }
    }

    MxPopover {
        id: newFolderPop
        preferredWidth: 260
        ColumnLayout {
            width: parent.width
            spacing: 8
            Text { text: "📁 Neuen Ordner anlegen"; color: Design.textPrimary; font.pixelSize: 12; font.bold: true }
            MxInput {
                id: nfInput
                Layout.fillWidth: true
                placeholderText: "Ordnername..."
                onAccepted: {
                    if (text.trim().length > 0 && FileMgr.createSubfolder(fmRoot.currentDir, text.trim())) {
                        text = "";
                        newFolderPop.close();
                        fmRoot.reloadDir(fmRoot.currentDir);
                    }
                }
            }
            MxButton {
                compact: true; primary: true; text: "Anlegen"
                onClicked: nfInput.accepted()
            }
        }
    }
}
