import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ColumnLayout {
    id: fmRoot
    spacing: 8
    property bool showNewFolderBar: false
    signal switchToWaylandRequested()

    // Schnell-Orte + F3 Split-View + Versteckte Dateien
    Flow {
        Layout.fillWidth: true
        spacing: 5

        Repeater {
            model: FileMgr.quickPlaces
            delegate: MxButton {
                compact: true
                activeState: FileMgr.leftPane.currentPath === modelData.path
                text: modelData.label
                onClicked: FileMgr.leftPane.setCurrentPath(modelData.path)
            }
        }

        MxButton {
            compact: true
            activeState: FileMgr.splitView
            iconText: "◫"
            text: "Split (F3)"
            tooltip: "2-Spalten-Commander ein-/ausschalten (F3)"
            onClicked: FileMgr.splitView = !FileMgr.splitView
        }

        MxButton {
            compact: true
            activeState: FileMgr.leftPane.showHidden
            text: ".* Punktdateien"
            onClicked: {
                var nextHidden = !FileMgr.leftPane.showHidden;
                FileMgr.leftPane.setShowHidden(nextHidden);
                FileMgr.rightPane.setShowHidden(nextHidden);
            }
        }

        MxButton {
            compact: true
            variant: fmRoot.showNewFolderBar ? "danger" : "soft"
            text: fmRoot.showNewFolderBar ? "✕" : "+ Ordner"
            onClicked: fmRoot.showNewFolderBar = !fmRoot.showNewFolderBar
        }
    }

    RowLayout {
        visible: fmRoot.showNewFolderBar
        Layout.fillWidth: true
        spacing: 6
        MxInput {
            id: folderNameInput
            Layout.fillWidth: true
            placeholderText: "Neuer Ordnername…"
            onAccepted: {
                if (FileMgr.createFolder(FileMgr.leftPane.currentPath, folderNameInput.text)) {
                    folderNameInput.text = "";
                    fmRoot.showNewFolderBar = false;
                }
            }
        }
        MxButton {
            compact: true; variant: "primary"; text: "Anlegen"
            onClicked: {
                if (FileMgr.createFolder(FileMgr.leftPane.currentPath, folderNameInput.text)) {
                    folderNameInput.text = "";
                    fmRoot.showNewFolderBar = false;
                }
            }
        }
    }

    // Haupt-Spalte(n)
    RowLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        spacing: 8

        FileManagerPane {
            Layout.fillWidth: true
            Layout.fillHeight: true
            paneModel: FileMgr.leftPane
            isLeftPane: true
            onWaylandOpened: fmRoot.switchToWaylandRequested()
        }

        FileManagerPane {
            visible: FileMgr.splitView
            Layout.fillWidth: true
            Layout.fillHeight: true
            paneModel: FileMgr.rightPane
            isLeftPane: false
            onWaylandOpened: fmRoot.switchToWaylandRequested()
        }
    }

    // 1-Klick QuickLook-Schublade unten (0 Überlappungsfenster!)
    MxCard {
        visible: FileMgr.quickLookOpen
        Layout.fillWidth: true
        Layout.preferredHeight: 165
        activeHighlight: true
        padding: 8

        ColumnLayout {
            anchors.fill: parent
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: "👁️ QuickLook · " + FileMgr.quickLookTitle
                    color: Design.accent; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
                    Layout.fillWidth: true; elide: Text.ElideMiddle
                }
                MxButton { compact: true; variant: "danger"; text: "✕"; onClicked: FileMgr.closeQuickLook() }
            }
            ScrollView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true
                TextArea {
                    readOnly: true; selectByMouse: true; wrapMode: TextEdit.Wrap
                    text: StageCtrl.kiLockRightColumn ? "🔒 KI-Schloss aktiv" : FileMgr.quickLookContent
                    color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 11; background: null
                }
            }
        }
    }

    Text {
        visible: FileMgr.statusMessage.length > 0
        text: FileMgr.statusMessage
        color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10
        elide: Text.ElideRight; Layout.fillWidth: true
    }
}
