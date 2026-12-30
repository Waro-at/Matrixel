import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

Rectangle {
    id: drawerRoot
    property var sketchItem: null
    property string selectedFolder: "alle"
    property var sketchesList: []

    signal pageChosen(string filePath)
    signal sendPageToChat(string filePath)
    signal closeRequested()

    function refresh() {
        if (!sketchItem) return;
        sketchesList = sketchItem.listSavedSketches(selectedFolder);
    }

    color: "#F6F3EC"
    z: 75

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 16
        spacing: 12

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                text: "🗂️ Skizzen-Mappen & Leuchttisch"
                color: "#1E293B"
                font.pixelSize: 16; font.weight: Font.Medium
            }
            Item { Layout.fillWidth: true }

            TextField {
                id: newFolderField
                placeholderText: "Neue Mappe…"
                implicitWidth: 150; implicitHeight: 30
                font.pixelSize: 12
                color: "#0F172A"
                background: Rectangle { radius: Design.radiusInput; color: "#FFFFFF"; border.color: "#CBD5E1" }
                onAccepted: {
                    if (text.trim().length > 0 && drawerRoot.sketchItem) {
                        drawerRoot.sketchItem.createFolder(text.trim());
                        drawerRoot.selectedFolder = text.trim();
                        text = "";
                        drawerRoot.refresh();
                    }
                }
            }
            Rectangle {
                height: 30; width: 96; radius: Math.min(15, Design.radiusControl); color: "#334155"
                Text { anchors.centerIn: parent; text: "+ Mappe"; color: "#FFFFFF"; font.pixelSize: 12; font.weight: Font.Medium }
                MouseArea {
                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        if (newFolderField.text.trim().length > 0 && drawerRoot.sketchItem) {
                            drawerRoot.sketchItem.createFolder(newFolderField.text.trim());
                            drawerRoot.selectedFolder = newFolderField.text.trim();
                            newFolderField.text = "";
                            drawerRoot.refresh();
                        }
                    }
                }
            }
            Rectangle {
                height: 30; width: 122; radius: Math.min(15, Design.radiusControl); color: "#D97706"
                Text { anchors.centerIn: parent; text: "＋ Neues Blatt"; color: "#FFFFFF"; font.pixelSize: 12; font.weight: Font.Medium }
                MouseArea {
                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        if (drawerRoot.sketchItem) {
                            if (drawerRoot.selectedFolder !== "alle") drawerRoot.sketchItem.activeFolder = drawerRoot.selectedFolder;
                            drawerRoot.sketchItem.newBlankPage("");
                        }
                        drawerRoot.closeRequested();
                    }
                }
            }
            Rectangle {
                height: 30; width: 96; radius: Math.min(15, Design.radiusControl); color: "#1E293B"
                Text { anchors.centerIn: parent; text: "✕ Zum Blatt"; color: "#FFFFFF"; font.pixelSize: 12; font.weight: Font.Medium }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: drawerRoot.closeRequested() }
            }
        }

        // Mappen-Reiter
        Flow {
            Layout.fillWidth: true
            spacing: 6
            Repeater {
                model: {
                    var base = ["alle"];
                    if (drawerRoot.sketchItem) {
                        var fl = drawerRoot.sketchItem.listFolders();
                        for (var i = 0; i < fl.length; ++i) base.push(fl[i]);
                    }
                    return base;
                }
                delegate: Rectangle {
                    readonly property bool act: drawerRoot.selectedFolder === modelData
                    height: 28; width: fldTxt.implicitWidth + 22; radius: Math.min(14, Design.radiusChip)
                    color: act ? "#1E293B" : "#E2DFD7"
                    Text {
                        id: fldTxt; anchors.centerIn: parent
                        text: modelData === "alle" ? "Alle Mappen" : ("📁 " + modelData)
                        color: parent.act ? "#FFFFFF" : "#334155"
                        font.pixelSize: 12; font.weight: (parent.act) ? Font.Medium : Font.Normal
                    }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: { drawerRoot.selectedFolder = modelData; drawerRoot.refresh(); }
                    }
                }
            }
        }

        // Blätter-Galerie
        GridView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            cellWidth: 236
            cellHeight: 196
            model: drawerRoot.sketchesList

            delegate: Item {
                width: 226; height: 186
                Rectangle {
                    anchors.fill: parent; radius: Design.radiusCard
                    color: "#FFFFFF"; border.color: "#D6D1C4"; border.width: 1

                    ColumnLayout {
                        anchors.fill: parent; anchors.margins: 8; spacing: 6
                        Rectangle {
                            Layout.fillWidth: true; Layout.fillHeight: true; radius: Design.radiusInput
                            color: "#F8FAFC"; border.color: "#E2E8F0"; clip: true
                            Image {
                                anchors.fill: parent; anchors.margins: 2
                                source: "file://" + modelData.filePath
                                fillMode: Image.PreserveAspectCrop
                                cache: false
                            }
                            MouseArea {
                                anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                onClicked: drawerRoot.pageChosen(modelData.filePath)
                            }
                        }
                        RowLayout {
                            Layout.fillWidth: true; spacing: 4
                            ColumnLayout {
                                Layout.fillWidth: true; spacing: 1
                                Text { text: modelData.title; color: "#0F172A"; font.pixelSize: 12; font.weight: Font.Medium; elide: Text.ElideRight; Layout.fillWidth: true }
                                Text { text: modelData.folder + " · " + modelData.updatedLabel; color: "#64748B"; font.pixelSize: 10; elide: Text.ElideRight; Layout.fillWidth: true }
                            }
                            Rectangle {
                                width: 26; height: 24; radius: Math.min(12, Design.radiusControl); color: "#F1F5F9"
                                Text { anchors.centerIn: parent; text: "⧉"; color: "#334155"; font.pixelSize: 12 }
                                MouseArea {
                                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                    onClicked: { if (drawerRoot.sketchItem) { drawerRoot.sketchItem.duplicateSavedSketch(modelData.filePath); drawerRoot.refresh(); } }
                                }
                            }
                            Rectangle {
                                width: 26; height: 24; radius: Math.min(12, Design.radiusControl); color: "#FEF3C7"
                                Text { anchors.centerIn: parent; text: "💬"; font.pixelSize: 11 }
                                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: drawerRoot.sendPageToChat(modelData.filePath) }
                            }
                            Rectangle {
                                width: 26; height: 24; radius: Math.min(12, Design.radiusControl); color: "#FEE2E2"
                                Text { anchors.centerIn: parent; text: "✕"; color: "#DC2626"; font.pixelSize: 11; font.weight: Font.Medium }
                                MouseArea {
                                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                    onClicked: { if (drawerRoot.sketchItem) { drawerRoot.sketchItem.deleteSavedSketch(modelData.filePath); drawerRoot.refresh(); } }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
