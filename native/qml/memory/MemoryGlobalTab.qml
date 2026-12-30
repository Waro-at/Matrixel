import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ScrollView {
    id: globalRoot
    clip: true

    Connections {
        target: MemoryEngine
        function onGlobalChanged() {
            if (!essenceArea.activeFocus && essenceArea.text !== MemoryEngine.coreEssence)
                essenceArea.text = MemoryEngine.coreEssence;
            if (!directiveArea.activeFocus && directiveArea.text !== MemoryEngine.architectureDirective)
                directiveArea.text = MemoryEngine.architectureDirective;
        }
    }
    contentWidth: availableWidth
    ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
    ScrollBar.vertical.policy: ScrollBar.AsNeeded

    ColumnLayout {
        width: Math.max(220, globalRoot.availableWidth - 14)
        spacing: 10

        MxCard {
            Layout.fillWidth: true
            padding: 10
            activeHighlight: MemoryEngine.globalEnabled
            ColumnLayout {
                width: parent.width
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: "🌐 Chat-übergreifendes Über-Gedächtnis (Ebene 3)"
                        color: Design.textPrimary
                        font.pixelSize: 13
                        font.weight: Font.Medium
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                    }
                    MxCheckBox {
                        checked: MemoryEngine.globalEnabled
                        text: MemoryEngine.globalEnabled ? "Aktiv" : "Aus"
                        onToggled: function(val) { MemoryEngine.globalEnabled = val }
                    }
                }

                Text {
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                    color: Design.textMuted
                    font.pixelSize: 11
                    text: "Begleitet dich über alle Gespräche hinweg (Stil, Architektur-Leitplanken & langfristige Projekt-Essenz)."
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 8
                    MxButton {
                        compact: true
                        primary: true
                        iconText: MemoryEngine.busy ? "⏳" : "⚗️"
                        text: MemoryEngine.busy ? "Destilliere..." : "Aus diesem Gespräch destillieren"
                        tooltipText: "Wichtige Erkenntnisse des aktuellen Chats ins Über-Gedächtnis verdichten"
                        enabled: !MemoryEngine.busy
                        onClicked: MemoryEngine.distillChatToGlobal()
                    }
                    MxBadge { text: "📌 " + MemoryEngine.pinnedBlocks.length + " gepinnt" }
                }
            }
        }

        // ESSENZ & LANGZEIT-KERN (ECHT SCROLLBAR!)
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: "💎 Übergreifende Essenz & Langzeit-Kern"
                        color: Design.accent; font.pixelSize: 12; font.weight: Font.Medium
                    }
                    MxButton {
                        compact: true
                        iconText: "💾"
                        text: "Speichern"
                        tooltipText: "Änderungen an der übergreifenden Essenz dauerhaft im Tresor sichern"
                        onClicked: {
                            MemoryEngine.coreEssence = essenceArea.text;
                            MemoryEngine.saveGlobalMemoryNow();
                        }
                    }
                }
                Rectangle {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 165
                    radius: Design.radiusInput
                    color: Design.inputBg
                    border.width: 1
                    border.color: essenceArea.activeFocus ? Design.accent : Design.border

                    ScrollView {
                        anchors.fill: parent
                        anchors.margins: 4
                        clip: true
                        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
                        ScrollBar.vertical.policy: ScrollBar.AsNeeded

                        TextArea {
                            id: essenceArea
                            text: MemoryEngine.coreEssence
                            wrapMode: TextEdit.Wrap
                            selectByMouse: true
                            color: Design.textPrimary
                            selectionColor: Design.accent
                            selectedTextColor: "#ffffff"
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            background: null
                        }
                    }
                }
            }
        }

        // ARCHITEKTUR-DIREKTIVE & LEITPLANKEN (ECHTE DATEN AUS architectureDirective + SCROLLBAR!)
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: "🏛️ Architektur-Direktive & System-Leitplanken"
                        color: Design.accent; font.pixelSize: 12; font.weight: Font.Medium
                    }
                    MxButton {
                        compact: true
                        iconText: "💾"
                        text: "Speichern"
                        tooltipText: "Architektur-Leitplanken dauerhaft im Tresor speichern"
                        onClicked: {
                            MemoryEngine.architectureDirective = directiveArea.text;
                            MemoryEngine.saveGlobalMemoryNow();
                        }
                    }
                }
                Rectangle {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 165
                    radius: Design.radiusInput
                    color: Design.inputBg
                    border.width: 1
                    border.color: directiveArea.activeFocus ? Design.accent : Design.border

                    ScrollView {
                        anchors.fill: parent
                        anchors.margins: 4
                        clip: true
                        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
                        ScrollBar.vertical.policy: ScrollBar.AsNeeded

                        TextArea {
                            id: directiveArea
                            text: MemoryEngine.architectureDirective
                            wrapMode: TextEdit.Wrap
                            selectByMouse: true
                            color: Design.textPrimary
                            selectionColor: Design.accent
                            selectedTextColor: "#ffffff"
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            background: null
                        }
                    }
                }
            }
        }

        // ANGEPINNTE GEDÄCHTNIS-PERLEN
        MxCard {
            visible: MemoryEngine.pinnedBlocks.length > 0
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 6
                Text { text: "📌 Festgepinnte Langzeit-Erkenntnisse (" + MemoryEngine.pinnedBlocks.length + ")"; color: Design.textPrimary; font.pixelSize: 12; font.weight: Font.Medium }
                Repeater {
                    model: MemoryEngine.pinnedBlocks
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: pinCol.implicitHeight + 14
                        radius: Design.radiusSm
                        color: Design.surfaceAlt
                        border.width: 1
                        border.color: Design.borderSubtle
                        ColumnLayout {
                            id: pinCol
                            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                            anchors.margins: 7
                            spacing: 4
                            RowLayout {
                                Layout.fillWidth: true
                                Text { Layout.fillWidth: true; text: modelData.title || ("Pin #" + (index + 1)); color: Design.accent; font.pixelSize: 11; font.weight: Font.Medium; elide: Text.ElideRight }
                                MxButton { compact: true; variant: "danger"; iconText: "✕"; tooltipText: "Pin lösen"; onClicked: MemoryEngine.removePinnedBlock(index) }
                            }
                            Text { Layout.fillWidth: true; text: modelData.summary || modelData.text || ""; color: Design.textSecondary; font.pixelSize: 11; wrapMode: Text.WordWrap }
                        }
                    }
                }
            }
        }
    }
}
