import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "memory"

Rectangle {
    id: memCapsule
    color: Design.surface
    radius: Design.radiusCard
    property int activeTabIndex: 0

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        // KOPFZEILE MIT 3 REITERN (Gespräch · Über-Gedächtnis · Wissens-DB)
        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxButton {
                compact: true
                primary: memCapsule.activeTabIndex === 0
                iconText: "💬"
                text: "Gespräch (" + MemoryEngine.compressedBlockCount + ")"
                onClicked: memCapsule.activeTabIndex = 0
            }
            MxButton {
                compact: true
                primary: memCapsule.activeTabIndex === 1
                iconText: "🌐"
                text: "Über-Gedächtnis"
                onClicked: memCapsule.activeTabIndex = 1
            }
            MxButton {
                compact: true
                primary: memCapsule.activeTabIndex === 2
                iconText: "🗄️"
                text: "Wissens-DB (" + MemoryEngine.knowledgeCardCount + ")"
                onClicked: memCapsule.activeTabIndex = 2
            }

            Item { Layout.fillWidth: true }

            Text {
                visible: memCapsule.width > 520 && MemoryEngine.lastSyncStatus.length > 0
                text: MemoryEngine.lastSyncStatus
                color: Design.accent
                font.pixelSize: 10
                elide: Text.ElideRight
                Layout.maximumWidth: 210
            }
        }

        StackLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            currentIndex: memCapsule.activeTabIndex

            MemoryConvTab {}
            MemoryGlobalTab {}
            MemoryKnowledgeDbTab {}
        }
    }
}
