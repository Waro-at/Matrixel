import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ScrollView {
    id: globalRoot
    clip: true
    ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

    ColumnLayout {
        width: Math.max(260, globalRoot.width - 18)
        spacing: 10

        MxCard {
            Layout.fillWidth: true
            padding: 10
            activeHighlight: MemoryEngine.globalMemoryEnabled
            ColumnLayout {
                anchors.fill: parent
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: "🌐 Chat-übergreifendes Über-Gedächtnis (Ebene 3)"
                        color: Design.textPrimary
                        font.pixelSize: 13
                        font.bold: true
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                    }
                    Switch {
                        checked: MemoryEngine.globalMemoryEnabled
                        onToggled: MemoryEngine.globalMemoryEnabled = checked
                    }
                }

                Text {
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                    color: Design.textMuted
                    font.pixelSize: 11
                    text: "Begleitet dich über alle Gespräche hinweg (Stil, Architektur-Leitplanken & langfristige Projekt-Essenz)."
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    MxButton {
                        compact: true
                        primary: true
                        iconText: MemoryEngine.distilling ? "⏳" : "⚗️"
                        text: MemoryEngine.distilling ? "Destilliere..." : "Aus diesem Gespräch destillieren"
                        enabled: !MemoryEngine.distilling
                        onClicked: MemoryEngine.distillActiveChatToGlobal()
                    }
                    Item { Layout.fillWidth: true }
                    MxBadge { text: "📌 " + MemoryEngine.pinnedGlobalBlocks.length + " gepinnt" }
                }
            }
        }

        // ESSENZ & LANGZEIT-KERN
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                anchors.fill: parent
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    Text { text: "💎 Übergreifende Essenz & Langzeit-Kern"; color: Design.accent; font.pixelSize: 12; font.bold: true }
                    Item { Layout.fillWidth: true }
                    MxButton {
                        compact: true
                        iconText: "💾"
                        text: "Speichern"
                        onClicked: MemoryEngine.globalEssence = essenceArea.text
                    }
                }
                TextArea {
                    id: essenceArea
                    Layout.fillWidth: true
                    Layout.preferredHeight: 130
                    text: MemoryEngine.globalEssence
                    wrapMode: TextEdit.Wrap
                    color: Design.textPrimary
                    font.pixelSize: 11
                    background: Rectangle {
                        color: Design.inputBg
                        radius: Design.radiusControl
                        border.width: 1
                        border.color: Design.cardBorder
                    }
                }
            }
        }

        // ARCHITEKTUR-DIREKTIVE & LEITPLANKEN
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                anchors.fill: parent
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    Text { text: "🏛️ Architektur-Direktive & System-Leitplanken"; color: Design.accent; font.pixelSize: 12; font.bold: true }
                    Item { Layout.fillWidth: true }
                    MxButton {
                        compact: true
                        iconText: "💾"
                        text: "Speichern"
                        onClicked: MemoryEngine.globalDirective = directiveArea.text
                    }
                }
                TextArea {
                    id: directiveArea
                    Layout.fillWidth: true
                    Layout.preferredHeight: 130
                    text: MemoryEngine.globalDirective
                    wrapMode: TextEdit.Wrap
                    color: Design.textPrimary
                    font.pixelSize: 11
                    background: Rectangle {
                        color: Design.inputBg
                        radius: Design.radiusControl
                        border.width: 1
                        border.color: Design.cardBorder
                    }
                }
            }
        }

        // GEPINNTE ERINNERUNGS-BLÖCKE
        Text {
            visible: MemoryEngine.pinnedGlobalBlocks.length > 0
            text: "📌 Festgepinnte Erinnerungs-Perlen (" + MemoryEngine.pinnedGlobalBlocks.length + ")"
            color: Design.textPrimary
            font.pixelSize: 12
            font.bold: true
        }

        Repeater {
            model: MemoryEngine.pinnedGlobalBlocks
            delegate: MxCard {
                Layout.fillWidth: true
                padding: 8
                RowLayout {
                    anchors.fill: parent
                    spacing: 8
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 3
                        Text { text: modelData.source || "Gespräch"; color: Design.accent; font.pixelSize: 10; font.bold: true }
                        Text { Layout.fillWidth: true; text: modelData.text || ""; color: Design.textPrimary; font.pixelSize: 11; wrapMode: Text.WordWrap }
                    }
                    MxButton {
                        compact: true
                        iconText: "✕"
                        variant: "danger"
                        onClicked: MemoryEngine.removePinnedGlobalBlock(index)
                    }
                }
            }
        }
    }
}
