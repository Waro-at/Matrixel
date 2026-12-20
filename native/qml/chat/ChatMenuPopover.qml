import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

/**
 * Kompaktes 4-Zonen-Chat-Popover statt 11-Zeilen-Menütapete:
 *  Zone 1: Schnell-Leiste nebeneinander (Pin, Name, Kopie, Zweig, Archiv)
 *  Zone 2: 1-Klick-Ordner-Chips (+ Direkt-Anlegen)
 *  Zone 3: Export-Zeile (DIN-A4 PDF, Markdown, JSON)
 *  Zone 4: 2-Stufen-Löschschutz direkt im Knopf
 */
MxPopover {
    id: menuPop
    preferredWidth: 304
    maxHeight: 420
    desiredContentHeight: bodyCol.implicitHeight + 6

    property string targetConvId: ""
    property string targetTitle: ""
    property string targetFolder: ""
    property bool targetPinned: false
    property bool targetArchived: false
    property bool confirmDeleteArmed: false
    property bool creatingFolderInline: false

    signal requestInlineRename(string convId)

    function openForChat(anchorItem, lx, ly, chatInfo) {
        targetConvId = chatInfo.convId || "";
        targetTitle = chatInfo.title || "";
        targetFolder = chatInfo.folderName || "";
        targetPinned = !!chatInfo.pinned;
        targetArchived = !!chatInfo.archived;
        confirmDeleteArmed = false;
        creatingFolderInline = false;
        newFolderInput.text = "";
        openAtPoint(anchorItem, lx, ly);
    }

    Timer {
        id: disarmTimer
        interval: 3200
        repeat: false
        onTriggered: menuPop.confirmDeleteArmed = false
    }

    contentItem: ColumnLayout {
        id: bodyCol
        width: menuPop.availableWidth
        spacing: 8

        // ZONE 1: Schnell-Leiste nebeneinander
        RowLayout {
            Layout.fillWidth: true
            spacing: 4

            Repeater {
                model: [
                    { act: "pin", ic: Design.icon("chat.pin"), lbl: I18n.t("sidebar.quickPin"), active: menuPop.targetPinned },
                    { act: "rename", ic: Design.icon("chat.rename"), lbl: I18n.t("sidebar.quickRename"), active: false },
                    { act: "copy", ic: Design.icon("chat.duplicate"), lbl: I18n.t("sidebar.quickCopy"), active: false },
                    { act: "split", ic: Design.icon("chat.split"), lbl: I18n.t("sidebar.quickSplit"), active: false },
                    { act: "archive",
                      ic: menuPop.targetArchived ? Design.icon("chat.unarchive") : Design.icon("chat.archive"),
                      lbl: menuPop.targetArchived ? I18n.t("sidebar.quickRestore") : I18n.t("sidebar.quickArchive"),
                      active: menuPop.targetArchived }
                ]
                delegate: Rectangle {
                    Layout.fillWidth: true
                    height: 42
                    radius: Design.radiusSm
                    color: qMa.containsMouse
                           ? Design.activeItemBg
                           : (modelData.active ? Design.accentSoft : Design.btnSoftBg)
                    border.width: 1
                    border.color: modelData.active ? Design.accent : Design.cardBorder

                    ColumnLayout {
                        anchors.centerIn: parent
                        spacing: 1
                        Text {
                            Layout.alignment: Qt.AlignHCenter
                            text: modelData.ic
                            font.pixelSize: 13
                        }
                        Text {
                            Layout.alignment: Qt.AlignHCenter
                            text: modelData.lbl
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 9
                            font.bold: true
                        }
                    }

                    MouseArea {
                        id: qMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            var cid = menuPop.targetConvId;
                            menuPop.close();
                            if (modelData.act === "pin") AiEngine.togglePinConversation(cid);
                            else if (modelData.act === "rename") menuPop.requestInlineRename(cid);
                            else if (modelData.act === "copy") AiEngine.duplicateConversation(cid);
                            else if (modelData.act === "split") AiEngine.splitConversationTail(cid);
                            else if (modelData.act === "archive") AiEngine.toggleArchiveConversation(cid);
                        }
                    }
                }
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

        // ZONE 2: 1-Klick-Ordner-Chips
        Text {
            text: I18n.t("sidebar.folderZoneLabel")
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 9
            font.bold: true
        }

        Flow {
            Layout.fillWidth: true
            spacing: 5

            // "Keiner"-Chip
            Rectangle {
                height: 24
                radius: 12
                width: noneLbl.implicitWidth + 16
                color: menuPop.targetFolder === "" ? Design.activeItemBg : Design.btnSoftBg
                border.width: 1
                border.color: menuPop.targetFolder === "" ? Design.accent : Design.cardBorder
                Text {
                    id: noneLbl
                    anchors.centerIn: parent
                    text: "× " + I18n.t("sidebar.noFolderChip")
                    color: Design.textSecondary
                    font.family: Design.fontSans
                    font.pixelSize: 10
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        AiEngine.assignConversationFolder(menuPop.targetConvId, "");
                        menuPop.close();
                    }
                }
            }

            // Vorhandene Projekt-Ordner
            Repeater {
                model: AiEngine.folderNames
                delegate: Rectangle {
                    readonly property bool isCur: menuPop.targetFolder === modelData
                    height: 24
                    radius: 12
                    width: Math.min(180, fChipLbl.implicitWidth + 16)
                    color: isCur ? Design.activeItemBg : (fChipMa.containsMouse ? Design.accentSoft : Design.btnSoftBg)
                    border.width: 1
                    border.color: isCur ? Design.accent : Design.cardBorder

                    Text {
                        id: fChipLbl
                        anchors.centerIn: parent
                        width: Math.min(164, implicitWidth)
                        text: Design.icon("chat.folderClosed") + " " + modelData
                        color: isCur ? Design.activeItemFg : Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        font.bold: isCur
                        elide: Text.ElideRight
                    }
                    MouseArea {
                        id: fChipMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            AiEngine.assignConversationFolder(menuPop.targetConvId, modelData);
                            menuPop.close();
                        }
                    }
                }
            }

            // "+ Ordner"-Chip
            Rectangle {
                height: 24
                radius: 12
                width: addChipLbl.implicitWidth + 16
                color: Design.btnSoftBg
                border.width: 1
                border.color: Design.accent
                Text {
                    id: addChipLbl
                    anchors.centerIn: parent
                    text: I18n.t("sidebar.newFolderBtn")
                    color: Design.accent
                    font.family: Design.fontSans
                    font.pixelSize: 10
                    font.bold: true
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        menuPop.creatingFolderInline = !menuPop.creatingFolderInline;
                        if (menuPop.creatingFolderInline) newFolderInput.forceActiveFocus();
                    }
                }
            }
        }

        RowLayout {
            visible: menuPop.creatingFolderInline
            Layout.fillWidth: true
            spacing: 5
            MxInput {
                id: newFolderInput
                Layout.fillWidth: true
                placeholderText: I18n.t("sidebar.newFolderPlaceholder")
                onAccepted: {
                    if (text.trim().length > 0) {
                        AiEngine.assignConversationFolder(menuPop.targetConvId, text.trim());
                        menuPop.close();
                    }
                }
            }
            MxButton {
                compact: true
                variant: "primary"
                text: I18n.t("sidebar.ok")
                onClicked: {
                    if (newFolderInput.text.trim().length > 0) {
                        AiEngine.assignConversationFolder(menuPop.targetConvId, newFolderInput.text.trim());
                        menuPop.close();
                    }
                }
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

        // ZONE 3: Export in EINER Zeile (PDF | MD | JSON)
        RowLayout {
            Layout.fillWidth: true
            spacing: 5

            Text {
                text: I18n.t("sidebar.exportZoneLabel")
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 9
                font.bold: true
            }

            Item { Layout.fillWidth: true }

            Repeater {
                model: [
                    { fmt: "pdf", lbl: Design.icon("chat.exportPdf") + " PDF" },
                    { fmt: "md",  lbl: Design.icon("chat.exportMd") + " MD" },
                    { fmt: "json", lbl: Design.icon("chat.exportJson") + " JSON" }
                ]
                delegate: MxButton {
                    compact: true
                    variant: "soft"
                    text: modelData.lbl
                    onClicked: {
                        var cid = menuPop.targetConvId;
                        var title = menuPop.targetTitle;
                        menuPop.close();
                        var outPath = "";
                        if (modelData.fmt === "pdf") {
                            outPath = DocExporter.exportDocument(title, AiEngine.conversationMarkdown(cid), "pdf", Design.accent.toString());
                        } else {
                            outPath = AiEngine.exportConversation(cid, modelData.fmt);
                        }
                        if (outPath.length > 0) StageCtrl.showOsToast("✅ Gesichert: " + outPath);
                    }
                }
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

        // ZONE 4: 2-Stufen-Löschschutz direkt im Knopf
        Rectangle {
            Layout.fillWidth: true
            height: 30
            radius: Design.radiusSm
            color: menuPop.confirmDeleteArmed
                   ? Design.dangerBg
                   : (delMa.containsMouse ? Qt.rgba(Design.dangerFg.r, Design.dangerFg.g, Design.dangerFg.b, 0.14) : "transparent")
            border.width: menuPop.confirmDeleteArmed ? 1 : 0
            border.color: Design.dangerFg

            Text {
                anchors.centerIn: parent
                text: Design.icon("chat.delete") + "  "
                      + (menuPop.confirmDeleteArmed ? I18n.t("sidebar.deleteConfirm") : I18n.t("sidebar.deleteBtn"))
                color: Design.dangerFg
                font.family: Design.fontSans
                font.pixelSize: 11
                font.bold: true
            }

            MouseArea {
                id: delMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                    if (!menuPop.confirmDeleteArmed) {
                        menuPop.confirmDeleteArmed = true;
                        disarmTimer.restart();
                    } else {
                        var cid = menuPop.targetConvId;
                        menuPop.close();
                        AiEngine.deleteConversation(cid);
                    }
                }
            }
        }
    }
}
