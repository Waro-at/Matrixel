import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

/**
 * Matrixel Mini-SDK Steckdosen-App-Schrank (~/Matrixel/apps/):
 * Zeigt alle gefundenen .mxapp-Kapseln mit 1-Klick-Snapshot & Zeitreise (⏪ Zurück).
 */
Rectangle {
    id: appsRoot
    color: Design.bg

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                text: "🧩 Steckdosen-App-Schrank (" + MiniSdk.pluggedAppCount + " Mini-SDK-Apps)"
                color: Design.textPrimary
                font.pixelSize: 14
                font.weight: Font.Medium
            }
            Item { Layout.fillWidth: true }
            MxButton {
                compact: true
                label: "🔄 Neu scannen"
                tooltip: "~/Matrixel/apps/ live neu einlesen"
                onClicked: MiniSdk.rescanPluggedApps()
            }
        }

        Text {
            Layout.fillWidth: true
            text: "Jede App nutzt die festen Mini-SDK-Kontakte (dock · ui · data 0600 · ai · files mit 🔒 KI-Schloss) + Zwei-Teile-Bühne."
            color: Design.textSecondary
            font.pixelSize: 11
            wrapMode: Text.WordWrap
        }

        ListView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 8
            clip: true
            model: MiniSdk.pluggedApps
            delegate: MxCard {
                width: ListView.view.width
                implicitHeight: 74
                padding: 10
                RowLayout {
                    anchors.fill: parent
                    spacing: 10
                    Text {
                        text: modelData.icon || "🧩"
                        font.pixelSize: 24
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 2
                        Text {
                            text: (modelData.title || modelData.id) + "  ·  v" + (modelData.version || "1.0")
                            color: Design.textPrimary
                            font.pixelSize: 13
                            font.weight: Font.Medium
                            elide: Text.ElideRight
                        }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.description || modelData.dirPath || ""
                            color: Design.textSecondary
                            font.pixelSize: 11
                            elide: Text.ElideRight
                        }
                    }
                    MxButton {
                        compact: true
                        variant: "soft"
                        label: "📸 Snapshot"
                        tooltip: "Aktuellen Stand für 1-Klick-Zeitreise sichern"
                        onClicked: MiniSdk.createAppSnapshot(modelData.id)
                    }
                    MxButton {
                        compact: true
                        enabled: (modelData.snapshots || 0) > 0
                        label: "⏪ Zurück (" + (modelData.snapshots || 0) + ")"
                        tooltip: "Auf letzten Snapshot zurückreisen"
                        onClicked: MiniSdk.restoreLatestAppSnapshot(modelData.id)
                    }
                    MxButton {
                        compact: true
                        primary: true
                        label: "📁 Code"
                        tooltip: "App-Kapsel im C++20-Dateimanager öffnen"
                        onClicked: DesktopGrid.spawnCapsule("files", modelData.title || modelData.id, modelData.icon || "🧩", modelData.dirPath || "", true)
                    }
                }
            }
        }
    }
}
