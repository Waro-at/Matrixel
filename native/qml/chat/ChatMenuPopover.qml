import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0
import "../components"

MxPopover {
    id: menuPopover
    preferredWidth: 296
    maxHeight: 580
    desiredContentHeight: menuPopCol.implicitHeight + 8
    padding: 8

    property string targetConvId: ""
    property string targetTitle: ""
    property string targetFolder: ""
    property bool targetPinned: false
    property bool targetArchived: false
    property bool showFolderList: false
    property Item lastAnchorItem: null
    property real lastLx: 0
    property real lastLy: 0

    signal requestInlineRename(string convId, string currentTitle)

    function openAt(anchorItem, convId, title, folder, pinned, archived) {
        targetConvId = convId || "";
        targetTitle = title || "";
        targetFolder = folder || "";
        targetPinned = !!pinned;
        targetArchived = !!archived;
        showFolderList = false;
        lastAnchorItem = anchorItem;
        lastLx = 12;
        lastLy = 12;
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
        lastAnchorItem = anchorItem;
        lastLx = lx !== undefined ? lx : 0;
        lastLy = ly !== undefined ? ly : 0;
        if (anchorItem) openAtPoint(anchorItem, lastLx, lastLy);
        else open();
    }

    contentItem: ColumnLayout {
        id: menuPopCol
        width: menuPopover.availableWidth
        spacing: 3

        ColumnLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 8; Layout.rightMargin: 8; Layout.topMargin: 2; Layout.bottomMargin: 4
            spacing: 2
            Text {
                Layout.fillWidth: true
                text: menuPopover.targetTitle.length > 0 ? menuPopover.targetTitle : "Chat-Optionen"
                color: Design.textPrimary
                font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.DemiBold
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
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: menuPopover.targetPinned ? "📌 Loslösen" : "📌 Anheften"
            onClicked: { AiEngine.togglePinChat(menuPopover.targetConvId); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: menuPopover.targetFolder.length > 0
                   ? ("📁 Ordner wechseln…  (" + menuPopover.targetFolder + ")")
                   : "📁 Ordner wechseln…"
            onClicked: menuPopover.showFolderList = !menuPopover.showFolderList
        }

        ColumnLayout {
            visible: menuPopover.showFolderList
            Layout.fillWidth: true; Layout.leftMargin: 14; spacing: 2
            Repeater {
                model: AiEngine.folderNames
                delegate: MxButton {
                    Layout.fillWidth: true; compact: true; leftAlign: true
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
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "📤 Aus „" + menuPopover.targetFolder + "“ entfernen"
            onClicked: { AiEngine.moveChatToFolder(menuPopover.targetConvId, ""); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "👤 Avatar & Anzeigename…"
            onClicked: {
                var cid = menuPopover.targetConvId;
                var anc = menuPopover.lastAnchorItem;
                var px = menuPopover.lastLx;
                var py = menuPopover.lastLy;
                var ident = AiEngine.chatUserIdentityMap(cid);
                var cname = ident.userName || "";
                var cav = ident.userAvatar || "";
                menuPopover.close();
                chatIdentityFromMenu.openForChatAtPoint(
                    anc, px, py, cid,
                    cname.length > 0 ? cname : SettingsEngine.activeUserName,
                    cav.length > 0 ? cav : SettingsEngine.activeUserAvatar,
                    cname.length > 0 || cav.length > 0
                );
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "✏️ Umbenennen"
            onClicked: {
                var id = menuPopover.targetConvId;
                var t = menuPopover.targetTitle;
                menuPopover.close();
                menuPopover.requestInlineRename(id, t);
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "📋 Duplizieren"
            onClicked: { AiEngine.duplicateChat(menuPopover.targetConvId); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: menuPopover.targetArchived ? "📤 Aus Archiv holen" : "🗄️ Archivieren"
            onClicked: { AiEngine.toggleArchiveChat(menuPopover.targetConvId); menuPopover.close(); }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "🖨️ Als PDF exportieren"
            onClicked: {
                var p = AiEngine.exportConversation(menuPopover.targetConvId, "pdf");
                menuPopover.close();
                if (p.length > 0) StageCtrl.showOsToast("🖨️ PDF exportiert: " + p);
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "⬇️ Als Chat-Datei (.json) exportieren"
            onClicked: {
                var p = AiEngine.exportConversation(menuPopover.targetConvId, "json");
                menuPopover.close();
                if (p.length > 0) StageCtrl.showOsToast("💾 JSON-Sicherung inkl. Bildern: " + p);
            }
        }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
            label: "📄 Als Markdown (.md) exportieren"
            onClicked: {
                var p = AiEngine.exportConversation(menuPopover.targetConvId, "md");
                menuPopover.close();
                if (p.length > 0) StageCtrl.showOsToast("📄 Markdown exportiert: " + p);
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.65 }

        MxButton {
            Layout.fillWidth: true; compact: true; leftAlign: true; variant: "danger"
            label: "🗑️ Löschen"
            onClicked: { AiEngine.deleteConversation(menuPopover.targetConvId); menuPopover.close(); }
        }
    }

    MxUserIdentityPopover {
        id: chatIdentityFromMenu
        onIdentityApplied: function(uname, uavatar) {
            AiEngine.setChatUserIdentityFor(chatIdentityFromMenu.targetConvId, uname, uavatar);
        }
        onResetToDefaultRequested: {
            AiEngine.setChatUserIdentityFor(chatIdentityFromMenu.targetConvId, "", "");
        }
    }
}
