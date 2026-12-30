import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

MxCard {
    id: paneRoot
    property var paneModel: null
    property bool isLeftPane: true
    signal waylandOpened()

    surfaceRole: true
    padding: 8

    ColumnLayout {
        anchors.fill: parent
        spacing: 6

        // Pfadleiste
        RowLayout {
            Layout.fillWidth: true
            spacing: 5

            MxButton {
                compact: true; variant: "icon"; iconText: "⬆️"
                tooltip: "Eine Ordnerebene nach oben"
                onClicked: if (paneRoot.paneModel) paneRoot.paneModel.goUp()
            }

            MxInput {
                Layout.fillWidth: true
                font.family: Design.fontMono
                text: paneRoot.paneModel ? paneRoot.paneModel.currentPath : ""
                onAccepted: if (paneRoot.paneModel) paneRoot.paneModel.setCurrentPath(text)
            }

            MxButton {
                compact: true; variant: "icon"; iconText: "🔄"
                tooltip: "Ordner neu einlesen"
                onClicked: if (paneRoot.paneModel) paneRoot.paneModel.reload()
            }
        }

        // Dateiliste
        ListView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 4
            model: paneRoot.paneModel

            delegate: MxCard {
                width: ListView.view.width
                height: 44
                clickable: true
                padding: 6
                tintRole: model.kiLocked ? "rose" : "none"
                onClicked: {
                    if (model.isDir) {
                        paneRoot.paneModel.setCurrentPath(model.path);
                    } else {
                        FileMgr.openQuickLook(model.path);
                    }
                }

                RowLayout {
                    anchors.fill: parent
                    spacing: 6

                    Text {
                        text: model.isDir ? "📁" : (model.kiLocked ? "🔒" : "📄")
                        font.pixelSize: 15
                    }

                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 1
                        Text {
                            Layout.fillWidth: true
                            text: model.name
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.weight: (model.isDir) ? Font.Medium : Font.Normal
                            elide: Text.ElideMiddle
                        }
                        Text {
                            Layout.fillWidth: true
                            text: model.sizeLabel + " · " + model.rightsLabel
                            color: Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            elide: Text.ElideRight
                        }
                    }

                    MxButton {
                        visible: !model.isDir
                        compact: true; variant: "ghost"; iconText: "📎"
                        tooltip: model.kiLocked ? "🔒 Gesperrt für KI" : "In den KI-Rucksack legen"
                        onClicked: AiEngine.attachFileForContext(model.path, model.kiLocked)
                    }

                    MxButton {
                        visible: !model.isDir
                        compact: true; variant: "ghost"; iconText: "🪟"
                        tooltip: "Eingebettet in unserer Wayland-Sektion öffnen"
                        onClicked: {
                            var mode = FileMgr.openInEmbeddedWayland(model.path);
                            if (mode.length > 0) paneRoot.waylandOpened();
                        }
                    }

                    MxButton {
                        visible: FileMgr.splitView
                        compact: true; variant: "ghost"
                        iconText: paneRoot.isLeftPane ? "➡️" : "⬅️"
                        tooltip: "In das gegenüberliegende Commander-Fenster kopieren"
                        onClicked: FileMgr.copyToOtherPane(model.path, paneRoot.isLeftPane)
                    }

                    MxButton {
                        compact: true
                        variant: model.kiLocked ? "danger" : "ghost"
                        iconText: model.kiLocked ? "🔒" : "🔓"
                        tooltip: "KI-Schloss für diese Datei umschalten"
                        onClicked: FileMgr.toggleKiLock(model.path)
                    }

                    MxButton {
                        compact: true; variant: "ghost"; iconText: "🗑️"
                        tooltip: "Sicher in den FreeDesktop-Papierkorb legen"
                        onClicked: FileMgr.moveToTrash(model.path)
                    }
                }
            }
        }
    }
}
