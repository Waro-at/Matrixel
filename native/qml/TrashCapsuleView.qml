import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ColumnLayout {
    id: trashRoot
    property string instanceId: ""
    property int activeTab: 0
    spacing: 8

    MxCard {
        Layout.fillWidth: true
        surfaceRole: true
        padding: 8
        implicitHeight: headRow.implicitHeight + 14

        RowLayout {
            id: headRow
            anchors.fill: parent
            spacing: 6

            MxButton {
                compact: true
                activeState: trashRoot.activeTab === 0
                text: "🗑️ Alles-Retter (" + TrashBackup.trashCount + ")"
                onClicked: trashRoot.activeTab = 0
            }
            MxButton {
                compact: true
                activeState: trashRoot.activeTab === 1
                text: "🛡️ 7d-Backup & Linux-Umzug"
                onClicked: trashRoot.activeTab = 1
            }
            Item { Layout.fillWidth: true }
            MxButton {
                compact: true
                text: "🔄 Aktualisieren"
                onClicked: TrashBackup.refreshAll()
            }
            MxButton {
                visible: trashRoot.activeTab === 0 && TrashBackup.trashCount > 0
                compact: true
                variant: "danger"
                text: "🔥 Papierkorb leeren"
                onClicked: {
                    var n = TrashBackup.emptyTrashAll();
                    StageCtrl.showOsToast("🔥 " + n + " Elemente endgültig entfernt");
                }
            }
        }
    }

    StackLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        currentIndex: trashRoot.activeTab

        // REITER 0: ALLES-RETTER-PAPIERKORB (1-KLICK-WIEDERHERSTELLUNG OHNE NERV-POPUP)
        ListView {
            clip: true
            spacing: 6
            model: TrashBackup.trashItems

            Text {
                visible: TrashBackup.trashCount === 0
                anchors.centerIn: parent
                text: "✨ Papierkorb ist blitzblank!\nGelöschte Dateien, Ordner & Matrixel-Objekte landen sicher hier."
                horizontalAlignment: Text.AlignHCenter
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 12
            }

            delegate: MxCard {
                width: ListView.view ? ListView.view.width : 420
                implicitHeight: 56
                padding: 8

                RowLayout {
                    anchors.fill: parent
                    spacing: 8

                    Text { text: modelData.icon || "📄"; font.pixelSize: 18 }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 2
                        Text {
                            Layout.fillWidth: true; elide: Text.ElideMiddle
                            text: modelData.name || ""
                            color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
                        }
                        Text {
                            Layout.fillWidth: true; elide: Text.ElideMiddle
                            text: "Ursprung: " + (modelData.originalPath || "") + " · " + (modelData.timeLabel || "")
                            color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10
                        }
                    }

                    MxButton {
                        compact: true; variant: "primary"
                        text: "♻️ Wiederherstellen"
                        onClicked: {
                            if (TrashBackup.restoreTrashItem(modelData.trashPath)) {
                                DesktopGrid.refreshDesktopTiles();
                                StageCtrl.showOsToast("♻️ Wiederhergestellt: " + modelData.name);
                            }
                        }
                    }
                    MxButton {
                        compact: true; variant: "danger"
                        text: "✕"
                        tooltipText: "Endgültig löschen"
                        onClicked: TrashBackup.deletePermanently(modelData.trashPath)
                    }
                }
            }
        }

        // REITER 1: 7-TAGE-AUTO-BACKUP (SHA-256 + 1GB-WÄCHTER) & 1-KLICK-LINUX-UMZUGSPAKET
        ColumnLayout {
            spacing: 8

            MxCard {
                Layout.fillWidth: true
                padding: 10
                implicitHeight: actCol.implicitHeight + 18

                ColumnLayout {
                    id: actCol
                    anchors.fill: parent
                    spacing: 6

                    Text {
                        text: "💾 " + TrashBackup.ssdFreeLabel
                        color: Design.accent; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
                    }
                    Text {
                        Layout.fillWidth: true; wrapMode: Text.WordWrap
                        text: TrashBackup.lastBackupStatus
                        color: Design.textSecondary; font.family: Design.fontSans; font.pixelSize: 11
                    }
                    RowLayout {
                        spacing: 8
                        MxButton {
                            variant: "primary"
                            text: "🛡️ Jetzt 7d-Backup sichern (SHA-256)"
                            onClicked: {
                                var p = TrashBackup.createAutoBackupNow();
                                if (p.length > 0) StageCtrl.showOsToast("🛡️ SHA-256 Backup in ~/Matrixel-Tresor/Auto-Backups gesichert!");
                            }
                        }
                        MxButton {
                            text: "🧳 1-Klick-Linux-Umzugspaket schnüren"
                            onClicked: {
                                var b = TrashBackup.createLinuxMigrationBundle();
                                if (b.length > 0) StageCtrl.showOsToast("🧳 Umzugspaket + install-on-new-linux.sh bereit!");
                            }
                        }
                    }
                }
            }

            ListView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 5
                model: TrashBackup.backupArchives

                delegate: MxCard {
                    width: ListView.view ? ListView.view.width : 420
                    implicitHeight: 46
                    padding: 8
                    RowLayout {
                        anchors.fill: parent
                        spacing: 8
                        Text {
                            text: modelData.badge || "🛡️"
                            color: Design.accent; font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.Medium
                        }
                        Text {
                            Layout.fillWidth: true; elide: Text.ElideMiddle
                            text: modelData.name || ""
                            color: Design.textPrimary; font.family: Design.fontMono; font.pixelSize: 11
                        }
                        Text {
                            text: (modelData.sizeMb || "") + " · " + (modelData.date || "")
                            color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 10
                        }
                    }
                }
            }
        }
    }
}
