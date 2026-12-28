import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0
import "../components"

MxPopover {
    id: menuPopover
    preferredWidth: 288
    desiredContentHeight: menuPopCol.implicitHeight + 10
    padding: 8

    property string targetConvId: ""
    property string targetTitle: ""
    property string targetFolder: ""
    property bool targetPinned: false
    property bool targetArchived: false
    property bool showFolderList: false

    signal requestInlineRename(string convId, string currentTitle)

    function openAt(anchorItem, convId, title, folder, pinned, archived) {
        targetConvId = convId || "";
        targetTitle = title || "";
        targetFolder = folder || "";
        targetPinned = !!pinned;
        targetArchived = !!archived;
        showFolderList = false;
        if (anchorItem) openBelow(anchorItem);
        else open();
    }

    function openForChat(anchorItem, lx, ly, info) {
        var d = info || {};
        targetConvId = d.convId || "";
        targetTitle = d.title || "";
        targetFolder = d.folderName || d.folder || "";
        targetPinned = !!d.pinned;
        targetArchived = !!d.archived;
        showFolderList = false;
        if (anchorItem) openAtPoint(anchorItem, lx !== undefined ? lx : 0, ly !== undefined ? ly : 0);
        else open();
    }

    ColumnLayout {
        id: menuPopCol
        width: menuPopover.availableWidth
        spacing: 3

        ColumnLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 6; Layout.rightMargin: 6; Layout.topMargin: 2; Layout.bottomMargin: 4
            spacing: 2
            Text {
                Layout.fillWidth: true
                text: menuPopover.targetTitle.length > 0 ? menuPopover.targetTitle : "Chat-Optionen"
                color: Design.textPrimary
                font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Bold
                elide: Text.ElideRight
            }
            Text {
                Layout.fillWidth: true
                text: menuPopover.targetFolder.length > 0 ? ("Ordner: " + menuPopover.targetFolder) : "Ohne Ordner"
                color: Design.textMuted
                font.family: Design.fontSans; font.pixelSize: 11
                elide: Text.ElideRight
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.65 }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: menuPopover.targetPinned ? "📌 Loslösen" : "📌 Anheften"
            onClicked: { AiEngine.togglePinChat(menuPopover.targetConvId); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: menuPopover.targetFolder.length > 0
                   ? ("📁 Ordner wechseln…  (" + menuPopover.targetFolder + ")")
                   : "📁 Ordner wechseln…"
            onClicked: menuPopover.showFolderList = !menuPopover.showFolderList
        }

        ColumnLayout {
            visible: menuPopover.showFolderList
            Layout.fillWidth: true; Layout.leftMargin: 12; spacing: 2
            Repeater {
                model: AiEngine.folderNames
                delegate: MxButton {
                    Layout.fillWidth: true; compact: true
                    variant: modelData === menuPopover.targetFolder ? "soft" : "ghost"
                    label: "📁 " + modelData
                    onClicked: {
                        AiEngine.moveChatToFolder(menuPopover.targetConvId, modelData);
                        menuPopover.close();
                    }
                }
            }
        }

        MxButton {
            visible: menuPopover.targetFolder.length > 0
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: "📤 Aus „" + menuPopover.targetFolder + "“ entfernen"
            onClicked: { AiEngine.moveChatToFolder(menuPopover.targetConvId, ""); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: "✏️ Umbenennen"
            onClicked: {
                var id = menuPopover.targetConvId;
                var t = menuPopover.targetTitle;
                menuPopover.close();
                menuPopover.requestInlineRename(id, t);
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: "📋 Duplizieren"
            onClicked: { AiEngine.duplicateChat(menuPopover.targetConvId); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: menuPopover.targetArchived ? "📤 Aus Archiv holen" : "🗄️ Archivieren"
            onClicked: { AiEngine.toggleArchiveChat(menuPopover.targetConvId); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: "🖨️ Als PDF exportieren"
            onClicked: {
                var p = AiEngine.exportConversation(menuPopover.targetConvId, "pdf");
                menuPopover.close();
                if (p.length > 0) StageCtrl.showOsToast("🖨️ PDF exportiert: " + p);
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: "⬇️ Als Chat-Datei (.json) exportieren"
            onClicked: {
                var p = AiEngine.exportConversation(menuPopover.targetConvId, "json");
                menuPopover.close();
                if (p.length > 0) StageCtrl.showOsToast("💾 JSON-Sicherung inkl. Bildern: " + p);
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "ghost"
            label: "📄 Als Markdown (.md) exportieren"
            onClicked: {
                var p = AiEngine.exportConversation(menuPopover.targetConvId, "md");
                menuPopover.close();
                if (p.length > 0) StageCtrl.showOsToast("📄 Markdown exportiert: " + p);
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.65 }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "danger"
            label: "🗑️ Löschen"
            onClicked: { AiEngine.deleteConversation(menuPopover.targetConvId); menuPopover.close(); }
        }
    }
}
