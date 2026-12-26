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

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxButton {
                compact: true
                primary: memCapsule.activeTabIndex === 0
                iconText: "💬"
                text: "Gespräch (" + MemoryEngine.compressedBlockCount + ")"
                tooltipText: "Kurzzeit-Fenster, Thermik-Cache & komprimierte Blöcke dieses Gesprächs"
                onClicked: memCapsule.activeTabIndex = 0
            }
            MxButton {
                compact: true
                primary: memCapsule.activeTabIndex === 1
                iconText: "🌐"
                text: "Über-Gedächtnis"
                tooltipText: "Chat-übergreifende Langzeit-Essenz & Architektur-Leitplanken (Ebene 3A)"
                onClicked: memCapsule.activeTabIndex = 1
            }
            MxButton {
                compact: true
                primary: memCapsule.activeTabIndex === 2
                iconText: "🗄️"
                text: "Wissens-DB (" + MemoryEngine.totalCardsCount + ")"
                tooltipText: "Strukturierte Wissens-Datenbank & Token-Spar-Index (Ebene 3B)"
                onClicked: memCapsule.activeTabIndex = 2
            }

            Item { Layout.fillWidth: true }

            Text {
                visible: memCapsule.width > 480 && MemoryEngine.statusBanner.length > 0
                text: MemoryEngine.statusBanner
                color: Design.accent
                font.pixelSize: 11
                elide: Text.ElideRight
                Layout.maximumWidth: 220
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
