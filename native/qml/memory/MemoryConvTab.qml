import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ScrollView {
    id: convRoot
    clip: true
    ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
    property bool showXray: false

    ColumnLayout {
        width: Math.max(260, convRoot.width - 18)
        spacing: 10

        // 1. LIVE-BILANZ & THERMISCHER CACHE-STREIFEN
        MxCard {
            Layout.fillWidth: true
            padding: 10
            activeHighlight: true

            ColumnLayout {
                anchors.fill: parent
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: "🔥 " + MemoryEngine.thermalStatusText
                        color: MemoryEngine.thermalCacheWarm ? "#22c55e" : Design.textMuted
                        font.pixelSize: 12
                        font.bold: true
                    }
                    Item { Layout.fillWidth: true }
                    MxBadge {
                        text: "-" + MemoryEngine.savedPercent + " % Token gespart"
                        tone: "success"
                    }
                    MxButton {
                        compact: true
                        iconText: "🔬"
                        text: convRoot.showXray ? "Röntgen zu" : "Prompt-Röntgen"
                        variant: convRoot.showXray ? "primary" : "soft"
                        onClicked: convRoot.showXray = !convRoot.showXray
                    }
                }

                // 4 Live-Zähler wie im Original
                GridLayout {
                    Layout.fillWidth: true
                    columns: width > 460 ? 4 : 2
                    columnSpacing: 8
                    rowSpacing: 6

                    Repeater {
                        model: [
                            { icon: "💬", label: "Nachrichten", val: String(MemoryEngine.totalMessages) },
                            { icon: "📄", label: "DIN-A4 Seiten", val: "~" + String(MemoryEngine.approxPages) },
                            { icon: "🧱", label: "Logbuch-Blöcke", val: String(MemoryEngine.compressedBlockCount) },
                            { icon: "🎯", label: "Live-Fenster", val: String(MemoryEngine.liveWindowCount) + " Nachr." }
                        ]
                        delegate: Rectangle {
                            Layout.fillWidth: true
                            implicitHeight: 44
                            radius: Design.radiusControl
                            color: Design.surfaceAlt
                            border.width: 1
                            border.color: Design.cardBorder
                            RowLayout {
                                anchors.fill: parent
                                anchors.margins: 8
                                spacing: 6
                                Text { text: modelData.icon; font.pixelSize: 15 }
                                ColumnLayout {
                                    spacing: 1
                                    Text { text: modelData.val; color: Design.textPrimary; font.pixelSize: 12; font.bold: true }
                                    Text { text: modelData.label; color: Design.textMuted; font.pixelSize: 10 }
                                }
                            }
                        }
                    }
                }

                // Grüner Token-Effizienz-Balken
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 3
                    RowLayout {
                        Layout.fillWidth: true
                        Text {
                            text: "Aktiver Sende-Rucksack: ~" + MemoryEngine.activeSendTokens + " Tok (statt ~" + MemoryEngine.rawTotalTokens + " Tok roh)"
                            color: Design.textSecondary
                            font.pixelSize: 11
                        }
                        Item { Layout.fillWidth: true }
                        Text {
                            text: "🎻 Pfleger: " + MemoryEngine.assignedMusicianLabel
                            color: Design.accent
                            font.pixelSize: 10
                            font.bold: true
                        }
                    }
                    Rectangle {
                        Layout.fillWidth: true
                        height: 7
                        radius: 4
                        color: Design.surfaceAlt
                        Rectangle {
                            width: parent.width * Math.max(0.04, Math.min(1.0, (100 - MemoryEngine.savedPercent) / 100.0))
                            height: parent.height
                            radius: 4
                            color: "#22c55e"
                        }
                    }
                }
            }
        }

        // OPTIONALES LIVE-PROMPT-RÖNTGEN
        MxCard {
            visible: convRoot.showXray
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                anchors.fill: parent
                spacing: 6
                Text { text: "🔬 Live-Prompt-Röntgen (exakte Token-Schichten)"; color: Design.accent; font.pixelSize: 12; font.bold: true }
                Text {
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                    color: Design.textSecondary
                    font.pixelSize: 11
                    text: {
                        const x = MemoryEngine.promptXray()
                        return "• System + Ü-DB Spar-Index: ~" + (x.systemTokens || 0) + " Tok\n"
                             + "• Über-Gedächtnis (Ebene 3): ~" + (x.globalTokens || 0) + " Tok\n"
                             + "• Gesprächs-Logbuch (" + (x.blockCount || 0) + " Blöcke): ~" + (x.summaryTokens || 0) + " Tok\n"
                             + "• Scharfes Live-Fenster (" + (x.liveCount || 0) + " Nachr.): ~" + (x.liveWindowTokens || 0) + " Tok"
                    }
                }
            }
        }

        // 2. REGLER: LIVE-FENSTER, BLOCKGRÖSSE, CACHE & MEDIEN-DIÄT
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                anchors.fill: parent
                spacing: 8

                Text { text: "⚙️ Kurzzeit-Fenster, Thermik & Medien-Diät"; color: Design.textPrimary; font.pixelSize: 12; font.bold: true }

                RowLayout {
                    Layout.fillWidth: true
                    Text { text: "Scharfes Live-Fenster:"; color: Design.textSecondary; font.pixelSize: 11; Layout.preferredWidth: 150 }
                    Slider {
                        Layout.fillWidth: true
                        from: 6; to: 48; stepSize: 2
                        value: MemoryEngine.liveWindowSize
                        onMoved: MemoryEngine.liveWindowSize = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.liveWindowSize + " Nachr." }
                }

                RowLayout {
                    Layout.fillWidth: true
                    Text { text: "Komprimierungs-Block:"; color: Design.textSecondary; font.pixelSize: 11; Layout.preferredWidth: 150 }
                    Slider {
                        Layout.fillWidth: true
                        from: 8; to: 32; stepSize: 2
                        value: MemoryEngine.chunkBlockSize
                        onMoved: MemoryEngine.chunkBlockSize = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.chunkBlockSize + "er Block" }
                }

                RowLayout {
                    Layout.fillWidth: true
                    Text { text: "Thermischer Cache:"; color: Design.textSecondary; font.pixelSize: 11; Layout.preferredWidth: 150 }
                    Slider {
                        Layout.fillWidth: true
                        from: 5; to: 60; stepSize: 5
                        value: MemoryEngine.thermalCacheMinutes
                        onMoved: MemoryEngine.thermalCacheMinutes = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.thermalCacheMinutes + " Min" }
                }

                // Bilder-Diät
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 5
                    Text { text: "🖼️ Bilder im Kurzzeit-Fenster:"; color: Design.textSecondary; font.pixelSize: 11 }
                    Item { Layout.fillWidth: true }
                    Repeater {
                        model: [
                            { label: "Aus", val: 0 },
                            { label: "1", val: 1 },
                            { label: "3", val: 3 },
                            { label: "5", val: 5 },
                            { label: "Alle", val: -1 }
                        ]
                        delegate: MxButton {
                            compact: true
                            text: modelData.label
                            primary: MemoryEngine.imageRetentionLimit === modelData.val
                            onClicked: MemoryEngine.imageRetentionLimit = modelData.val
                        }
                    }
                }

                // Dokumente/PDF-Diät
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 5
                    Text { text: "📄 PDF/Dokumente aktiv:"; color: Design.textSecondary; font.pixelSize: 11 }
                    Item { Layout.fillWidth: true }
                    Repeater {
                        model: [
                            { label: "Aus", val: 0 },
                            { label: "1", val: 1 },
                            { label: "2", val: 2 },
                            { label: "3", val: 3 },
                            { label: "Alle", val: -1 }
                        ]
                        delegate: MxButton {
                            compact: true
                            text: modelData.label
                            primary: MemoryEngine.docRetentionLimit === modelData.val
                            onClicked: MemoryEngine.docRetentionLimit = modelData.val
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    MxButton {
                        compact: true
                        primary: true
                        iconText: MemoryEngine.compressing ? "⏳" : "🗜️"
                        text: MemoryEngine.compressing ? "Komprimiere..." : "Jetzt älteren Verlauf verdichten"
                        enabled: !MemoryEngine.compressing
                        onClicked: MemoryEngine.compressOlderMessagesNow()
                    }
                    MxButton {
                        compact: true
                        iconText: "🔄"
                        text: "Thermik-Timer neu starten"
                        onClicked: MemoryEngine.resetThermalCache()
                    }
                }
            }
        }

        // 3. BEZIEHUNGS- & STIL-PROFIL DES AKTUELLEN CHATS
        MxCard {
            visible: MemoryEngine.styleProfile.length > 0
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                anchors.fill: parent
                spacing: 4
                Text { text: "🧭 Beziehungs- & Stil-Profil (Ebene 2)"; color: Design.accent; font.pixelSize: 11; font.bold: true }
                Text {
                    Layout.fillWidth: true
                    text: MemoryEngine.styleProfile
                    color: Design.textSecondary
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                }
            }
        }

        // 4. KOMPRIMIERTE GEDÄCHTNIS-BLÖCKE (MIT PIN ANS ÜBER-GEDÄCHTNIS)
        Text {
            text: "🧱 Komprimierte Gedächtnis-Blöcke (" + MemoryEngine.compressedBlockCount + ")"
            color: Design.textPrimary
            font.pixelSize: 12
            font.bold: true
        }

        Repeater {
            model: MemoryEngine.summaryBlocks
            delegate: MxCard {
                Layout.fillWidth: true
                padding: 9
                ColumnLayout {
                    anchors.fill: parent
                    spacing: 5
                    RowLayout {
                        Layout.fillWidth: true
                        MxBadge {
                            text: "Msg " + (modelData.fromMsg || "?") + "–" + (modelData.toMsg || "?")
                        }
                        Item { Layout.fillWidth: true }
                        MxButton {
                            compact: true
                            iconText: "📌"
                            text: "Ins Über-Gedächtnis"
                            onClicked: MemoryEngine.pinSummaryBlockToGlobal(index)
                        }
                        MxButton {
                            compact: true
                            iconText: "🗑️"
                            variant: "danger"
                            onClicked: MemoryEngine.removeSummaryBlock(index)
                        }
                    }
                    Text {
                        Layout.fillWidth: true
                        text: modelData.text || ""
                        color: Design.textPrimary
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                    }
                }
            }
        }
    }
}
