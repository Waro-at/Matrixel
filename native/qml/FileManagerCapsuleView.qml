import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: fmCap
    property string instanceId: ""
    property string currentDir: DesktopGrid.heimatRoot
    property bool showHidden: false
    property string filterQuery: ""
    property var entries: []
    property var selectedItem: null

    function reloadDir(targetPath) {
        if (targetPath && targetPath.length > 0) {
            FileMgr.openOrEnsureDirectory(targetPath)
            fmCap.currentDir = targetPath
            if (fmCap.instanceId.length > 0) {
                const folderTitle = targetPath.split("/").filter(Boolean).pop() || "Root"
                DesktopGrid.updateCapsulePath(fmCap.instanceId, targetPath, folderTitle)
            }
        }
        fmCap.entries = FileMgr.listDirectoryEntries(fmCap.currentDir, fmCap.showHidden)
    }

    function goParent() {
        const parts = fmCap.currentDir.split("/").filter(Boolean)
        if (parts.length <= 1) reloadDir("/")
        else {
            parts.pop()
            reloadDir("/" + parts.join("/"))
        }
    }

    Component.onCompleted: reloadDir(currentDir)

    ColumnLayout {
        anchors.fill: parent
        spacing: 6

        MxCard {
            Layout.fillWidth: true
            implicitHeight: 38
            tintRole: "emerald"

            RowLayout {
                anchors.fill: parent
                anchors.margins: 5
                spacing: 5

                MxButton { text: "⬆"; compact: true; tooltip: "Übergeordneter Ordner"; onClicked: fmCap.goParent() }
                MxButton { text: "🏠"; compact: true; tooltip: "Matrixel-Heimat"; onClicked: fmCap.reloadDir(DesktopGrid.heimatRoot) }
                MxButton { text: "📥"; compact: true; tooltip: "~/Downloads"; onClicked: fmCap.reloadDir(DesktopGrid.heimatRoot.replace("/Matrixel-Heimat", "/Downloads")) }

                MxInput {
                    Layout.fillWidth: true
                    text: fmCap.currentDir
                    onAccepted: fmCap.reloadDir(text)
                }

                MxInput {
                    Layout.preferredWidth: 115
                    placeholderText: "🔍 Filter..."
                    onTextChanged: fmCap.filterQuery = text.toLowerCase()
                }

                MxButton {
                    text: "+📁"; compact: true; tooltip: "Neuen Unterordner hier anlegen"
                    onClicked: {
                        const name = "Ordner-" + Qt.formatTime(new Date(), "hhmmss")
                        if (FileMgr.createFolder(fmCap.currentDir, name)) fmCap.reloadDir(fmCap.currentDir)
                    }
                }
                MxButton {
                    text: "+📝"; compact: true; tooltip: "Neue Markdown-Datei hier anlegen & im Notepad öffnen"
                    onClicked: {
                        const p = fmCap.currentDir + "/Notiz-" + Qt.formatTime(new Date(), "hhmmss") + ".md"
                        FileMgr.writeTextFile(p, "# Neue Notiz\n\n")
                        fmCap.reloadDir(fmCap.currentDir)
                        DesktopGrid.spawnCapsule("notepad", p.split("/").pop(), "📝", p, true)
                    }
                }
            }
        }

        MxCard {
            Layout.fillWidth: true
            Layout.fillHeight: true

            ListView {
                id: dirList
                anchors.fill: parent
                anchors.margins: 6
                clip: true
                spacing: 3
                model: fmCap.entries.filter(function(it) {
                    return fmCap.filterQuery.length === 0 || it.name.toLowerCase().indexOf(fmCap.filterQuery) !== -1
                })

                delegate: MxCard {
                    width: dirList.width
                    height: 34
                    clickable: true
                    tintRole: modelData.kiLocked ? "amber" : (modelData.isDir ? "sky" : "none")
                    onClicked: {
                        if (modelData.isDir) {
                            fmCap.reloadDir(modelData.path)
                        } else if (modelData.name.endsWith(".md") || modelData.name.endsWith(".txt") || modelData.name.endsWith(".json") || modelData.name.endsWith(".cpp") || modelData.name.endsWith(".qml")) {
                            DesktopGrid.spawnCapsule("notepad", modelData.name, "📝", modelData.path, true)
                        } else {
                            FileMgr.openInEmbeddedWayland(modelData.path)
                        }
                    }
                    onRightClicked: function(gx, gy) {
                        const pt = fmCap.mapFromGlobal(gx, gy)
                        fmCap.selectedItem = modelData
                        itemMenu.openAt(pt.x, pt.y, [
                            { actionId: "open", label: modelData.isDir ? "Ordner öffnen" : "Im 2D-Notepad öffnen", icon: "📂" },
                            { actionId: "newcap", label: "In zusätzlicher Kapsel daneben öffnen", icon: "➕" },
                            { actionId: "lock", label: modelData.kiLocked ? "KI-Schloss aufheben" : "Mit KI-Schloss schützen", icon: "🔒" },
                            { actionId: "trash", label: "Sicher in Papierkorb legen", icon: "🗑️" }
                        ])
                    }

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 8
                        anchors.rightMargin: 8
                        spacing: 8

                        Text { text: modelData.icon; font.pixelSize: 15 }
                        Text {
                            text: modelData.name
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                            font.bold: modelData.isDir
                            elide: Text.ElideMiddle
                            Layout.fillWidth: true
                        }
                        Text {
                            visible: modelData.kiLocked
                            text: "🔒 KI-Schutz"
                            color: Design.warningFg
                            font.family: Design.fontMono
                            font.pixelSize: 10
                        }
                        Text {
                            text: modelData.sizeLabel + " · " + modelData.modifiedLabel
                            color: Design.textMuted
                            font.family: Design.fontMono
                            font.pixelSize: 10
                        }
                        MxButton {
                            visible: !modelData.isDir && !modelData.kiLocked
                            text: "📎"; variant: "ghost"; compact: true
                            tooltip: "In KI-Rucksack legen"
                            onClicked: {
                                AiEngine.attachFileForContext(modelData.path, modelData.kiLocked === true)
                                StageCtrl.showOsToast("📎 Angehängt: " + modelData.name)
                            }
                        }
                    }
                }
            }
        }
    }

    MxKontextMenu {
        id: itemMenu
        onTriggered: function(act) {
            const it = fmCap.selectedItem
            if (!it) return
            if (act === "open") {
                if (it.isDir) fmCap.reloadDir(it.path)
                else DesktopGrid.spawnCapsule("notepad", it.name, "📝", it.path, true)
            } else if (act === "newcap") {
                if (it.isDir) DesktopGrid.spawnCapsule("files", it.name, "🗂️", it.path, true)
                else DesktopGrid.spawnCapsule("notepad", it.name, "📝", it.path, true)
            } else if (act === "lock") {
                FileMgr.toggleKiLock(it.path)
                fmCap.reloadDir(fmCap.currentDir)
                DesktopGrid.refreshDesktopItems()
            } else if (act === "trash") {
                FileMgr.moveToTrash(it.path)
                fmCap.reloadDir(fmCap.currentDir)
                DesktopGrid.refreshDesktopItems()
            }
        }
    }
}
