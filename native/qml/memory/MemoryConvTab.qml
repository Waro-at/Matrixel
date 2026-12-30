import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ScrollView {
    id: convRoot
    clip: true
    contentWidth: availableWidth
    ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
    ScrollBar.vertical.policy: ScrollBar.AsNeeded
    property bool showXray: false
    property bool editingProfile: false
    property string profileDraft: ""
    property int editingBlockIdx: -1
    property string blockDraft: "" 

    ColumnLayout {
        width: Math.max(200, convRoot.availableWidth - 14)
        spacing: 10

        // 1. LIVE-BILANZ & THERMISCHER CACHE-STREIFEN
        MxCard {
            Layout.fillWidth: true
            padding: 10
            activeHighlight: true

            ColumnLayout {
                width: parent.width
                spacing: 8

                Flow {
                    Layout.fillWidth: true
                    spacing: 8

                    Text {
                        text: MemoryEngine.cacheTimerLabel
                        color: MemoryEngine.cacheWarm ? "#22c55e" : Design.textMuted
                        font.pixelSize: 12
                        font.weight: Font.Medium
                    }
                    MxBadge {
                        text: "-" + MemoryEngine.savedPercent + " % Token gespart"
                    }
                    MxButton {
                        compact: true
                        iconText: "🔬"
                        text: "Prompt-Röntgen"
                        activeState: convRoot.showXray
                        tooltipText: "Zeigt die exakte Token-Aufteilung aller Gedächtnis-Schichten"
                        onClicked: convRoot.showXray = !convRoot.showXray
                    }
                }

                GridLayout {
                    Layout.fillWidth: true
                    columns: convRoot.width < 460 ? 2 : 4
                    columnSpacing: 6
                    rowSpacing: 6

                    Repeater {
                        model: [
                            { ic: "💬", val: String(MemoryEngine.totalMessages), sub: "Nachrichten" },
                            { ic: "📄", val: "~" + Math.round(MemoryEngine.approxPages), sub: "DIN-A4 Seiten" },
                            { ic: "🧱", val: String(MemoryEngine.compressedBlockCount), sub: "Logbuch-Blöcke" },
                            { ic: "🎯", val: MemoryEngine.liveWindowCount + " Nachr.", sub: "Live-Fenster" }
                        ]
                        delegate: Rectangle {
                            Layout.fillWidth: true
                            implicitHeight: 44
                            radius: Design.radiusSm
                            color: Design.surfaceAlt
                            border.width: 1
                            border.color: Design.borderSubtle

                            RowLayout {
                                anchors.fill: parent
                                anchors.margins: 7
                                spacing: 6
                                Text { text: modelData.ic; font.pixelSize: 14 }
                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 1
                                    Text { text: modelData.val; color: Design.textPrimary; font.pixelSize: 12; font.weight: Font.Medium; elide: Text.ElideRight; Layout.fillWidth: true }
                                    Text { text: modelData.sub; color: Design.textMuted; font.pixelSize: 10; elide: Text.ElideRight; Layout.fillWidth: true }
                                }
                            }
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    Text {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: "Aktiver Sende-Rucksack: ~" + MemoryEngine.sentTokensApprox + " Tok (statt ~" + MemoryEngine.rawTokensApprox + " Tok roh)"
                        color: Design.textSecondary
                        font.pixelSize: 11
                    }
                    Text {
                        visible: convRoot.width > 420
                        text: "🎻 Pfleger: " + MemoryEngine.caretakerModelLabel
                        color: Design.accent
                        font.pixelSize: 10
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                        Layout.maximumWidth: 220
                    }
                }

                Rectangle {
                    Layout.fillWidth: true
                    height: 7
                    radius: Math.min(height * 0.5, Design.radiusTrack)
                    color: Design.surfaceAlt
                    Rectangle {
                        width: parent.width * Math.max(0.04, Math.min(1.0, (100 - MemoryEngine.savedPercent) / 100.0))
                        height: parent.height
                        radius: Math.min(height * 0.5, Design.radiusTrack)
                        color: "#22c55e"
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
                width: parent.width
                spacing: 6
                Text { text: "🔬 Live-Prompt-Röntgen (exakte Token-Schichten)"; color: Design.accent; font.pixelSize: 12; font.weight: Font.Medium }
                Text {
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                    color: Design.textSecondary
                    font.pixelSize: 11
                    text: {
                        const x = MemoryEngine.promptXray || ({});
                        return "• Ü-DB Spar-Index: ~" + (x.cardsTokens || 0) + " Tok\n"
                             + "• Über-Gedächtnis (Ebene 3): ~" + (x.globalTokens || 0) + " Tok\n"
                             + "• Gesprächs-Logbuch (" + MemoryEngine.compressedBlockCount + " Blöcke): ~" + (x.blocksTokens || 0) + " Tok\n"
                             + "• Scharfes Live-Fenster (" + MemoryEngine.liveWindowCount + " Nachr.): ~" + (x.windowTokens || 0) + " Tok";
                    }
                }
            }
        }

        // 2. REGLER: LIVE-FENSTER, BLOCKGRÖSSE, CACHE & MEDIEN-DIÄT (mit echtem MxSlider!)
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 8

                Text { text: "⚙️ Kurzzeit-Fenster, Thermik & Medien-Diät"; color: Design.textPrimary; font.pixelSize: 12; font.weight: Font.Medium }

                GridLayout {
                    Layout.fillWidth: true
                    columns: convRoot.width < 430 ? 1 : 3
                    columnSpacing: 8
                    rowSpacing: 6

                    Text { text: "Scharfes Live-Fenster:"; color: Design.textSecondary; font.pixelSize: 11 }
                    MxSlider {
                        Layout.fillWidth: true
                        from: 6; to: 48; stepSize: 2
                        value: MemoryEngine.windowSize
                        onMoved: MemoryEngine.windowSize = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.windowSize + " Nachr." }

                    Text { text: "Komprimierungs-Block:"; color: Design.textSecondary; font.pixelSize: 11 }
                    MxSlider {
                        Layout.fillWidth: true
                        from: 8; to: 32; stepSize: 2
                        value: MemoryEngine.chunkSize
                        onMoved: MemoryEngine.chunkSize = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.chunkSize + "er Block" }

                    Text { text: "Thermischer Cache:"; color: Design.textSecondary; font.pixelSize: 11 }
                    MxSlider {
                        Layout.fillWidth: true
                        from: 5; to: 60; stepSize: 5
                        value: MemoryEngine.cacheRetentionMinutes
                        onMoved: MemoryEngine.cacheRetentionMinutes = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.cacheRetentionMinutes + " Min" }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 5
                    Text { text: "🖼️ Bilder im Kurzzeit-Fenster: "; color: Design.textSecondary; font.pixelSize: 11; height: 26; verticalAlignment: Text.AlignVCenter }
                    Repeater {
                        model: [
                            { label: "Aus", val: 0, tip: "Keine älteren Bilder mitsenden (maximale Token-Ersparnis)" },
                            { label: "1", val: 1, tip: "Nur das letzte Bild aktiv im Kontext halten" },
                            { label: "3", val: 3, tip: "Die letzten 3 Bilder aktiv im Kontext halten" },
                            { label: "5", val: 5, tip: "Die letzten 5 Bilder aktiv im Kontext halten" },
                            { label: "Alle", val: 999, tip: "Alle Bilder des Live-Fensters mitsenden" }
                        ]
                        delegate: MxButton {
                            compact: true
                            text: modelData.label
                            tooltipText: modelData.tip
                            primary: MemoryEngine.imageRetentionTurns === modelData.val
                            onClicked: MemoryEngine.imageRetentionTurns = modelData.val
                        }
                    }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 5
                    Text { text: "📄 PDF/Dokumente aktiv: "; color: Design.textSecondary; font.pixelSize: 11; height: 26; verticalAlignment: Text.AlignVCenter }
                    Repeater {
                        model: [
                            { label: "Aus", val: 0, tip: "Keine älteren Dokumente mitsenden" },
                            { label: "1", val: 1, tip: "Letztes Dokument aktiv halten" },
                            { label: "2", val: 2, tip: "Letzte 2 Dokumente aktiv halten" },
                            { label: "3", val: 3, tip: "Letzte 3 Dokumente aktiv halten" },
                            { label: "Alle", val: 999, tip: "Alle Dokumente im Live-Fenster aktiv halten" }
                        ]
                        delegate: MxButton {
                            compact: true
                            text: modelData.label
                            tooltipText: modelData.tip
                            primary: MemoryEngine.docRetentionTurns === modelData.val
                            onClicked: MemoryEngine.docRetentionTurns = modelData.val
                        }
                    }
                }

                // GLASARTIGE VORWARNUNG VOR DEM VERDICHTEN (inkl. Cache-Bruch-Warnung!)
                Rectangle {
                    id: compressWarnBox
                    property bool pendingConfirm: false
                    property var previewData: ({})
                    visible: pendingConfirm
                    Layout.fillWidth: true
                    implicitHeight: cwCol.implicitHeight + 16
                    radius: Math.min(Design.radiusSm, 12)
                    color: Qt.rgba(1.0, 0.36, 0.0, 0.05)
                    border.width: 2
                    border.color: "#FF5500"

                    ColumnLayout {
                        id: cwCol
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 6

                        Text {
                            Layout.fillWidth: true
                            text: "⚠️ Vorwarnung Gedächtnis-Verdichter: Nachrichten #" + (compressWarnBox.previewData.fromIndex || 1)
                                + " bis #" + (compressWarnBox.previewData.toIndex || 1)
                                + " (" + (compressWarnBox.previewData.count || 0) + " Beiträge) werden zu Block #"
                                + (compressWarnBox.previewData.nextBlockNr || 1) + " zusammengefasst. Die Original-Nachrichten bleiben zu 100 % im echten Chat erhalten!"
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            font.weight: Font.DemiBold
                            wrapMode: Text.WordWrap
                        }

                        Text {
                            visible: !!compressWarnBox.previewData.cacheWarm
                            Layout.fillWidth: true
                            text: "🔥 ACHTUNG WARM-CACHE AKTIV (" + (compressWarnBox.previewData.cacheTimer || "") + "): Jetzt verdichten verändert den Prompt-Anfang – dein ~90-%-Cache-Rabatt muss beim nächsten Senden einmalig neu aufgebaut werden!"
                            color: Design.isLightMode ? "#D83B01" : "#FF8A00"
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            font.weight: Font.DemiBold
                            wrapMode: Text.WordWrap
                        }

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8
                            MxButton {
                                compact: true
                                variant: "primary"
                                label: "🗜️ Ja, jetzt verdichten"
                                onClicked: {
                                    compressWarnBox.pendingConfirm = false;
                                    MemoryEngine.compressNow();
                                }
                            }
                            MxButton {
                                compact: true
                                variant: "ghost"
                                label: compressWarnBox.previewData.cacheWarm ? "✕ Abbrechen (Warm-Cache behalten)" : "✕ Abbrechen"
                                onClicked: compressWarnBox.pendingConfirm = false
                            }
                        }
                    }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 8
                    MxButton {
                        compact: true
                        primary: true
                        iconText: MemoryEngine.busy ? "⏳" : "🗜️"
                        text: MemoryEngine.busy ? "Verdichte..." : "Jetzt älteren Verlauf verdichten"
                        tooltipText: "Prüft zuerst mit Vorwarnung (inkl. Cache-Schutz!), welche älteren Nachrichten verdichtet werden"
                        enabled: !MemoryEngine.busy
                        onClicked: {
                            var prev = MemoryEngine.previewCompression();
                            if (!prev.canCompress) {
                                StageCtrl.showOsToast("ℹ️ " + prev.reason);
                                compressWarnBox.pendingConfirm = false;
                            } else {
                                compressWarnBox.previewData = prev;
                                compressWarnBox.pendingConfirm = true;
                            }
                        }
                    }
                    MxButton {
                        compact: true
                        iconText: "🔄"
                        text: "Thermik-Timer neu starten"
                        tooltipText: "Prompt-Cache-Countdown frisch aufwärmen"
                        onClicked: MemoryEngine.markPromptCacheWarm()
                    }
                    MxButton {
                        compact: true
                        iconText: "🗄️"
                        text: "Chat-Archiv öffnen"
                        tooltipText: "Öffnet direkt den Archiv-Reiter in der Gesprächsliste"
                        onClicked: {
                            AiEngine.sidebarViewMode = "archive";
                            DesktopGrid.summonOrToggleChatMenuLeft();
                        }
                    }
                }
            }
        }

        // 3. BEZIEHUNGS- & STIL-PROFIL DES AKTUELLEN CHATS
        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    Text { Layout.fillWidth: true; text: "🧭 Beziehungs- & Stil-Profil (Ebene 2)"; color: Design.accent; font.pixelSize: 11; font.weight: Font.Medium }
                    MxButton {
                        compact: true
                        iconText: convRoot.editingProfile ? "💾" : "✏️"
                        text: convRoot.editingProfile ? "Speichern" : "Bearbeiten"
                        onClicked: {
                            if (convRoot.editingProfile) {
                                MemoryEngine.relationshipProfile = convRoot.profileDraft;
                                convRoot.editingProfile = false;
                            } else {
                                convRoot.profileDraft = MemoryEngine.relationshipProfile;
                                convRoot.editingProfile = true;
                            }
                        }
                    }
                }
                Text {
                    visible: !convRoot.editingProfile
                    Layout.fillWidth: true
                    text: MemoryEngine.relationshipProfile.length > 0 ? MemoryEngine.relationshipProfile : "Noch kein spezifisches Gesprächs-Profil hinterlegt."
                    color: Design.textSecondary
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                }
                MxTextArea {
                    visible: convRoot.editingProfile
                    Layout.fillWidth: true
                    Layout.preferredHeight: 90
                    submitOnEnter: false
                    text: convRoot.profileDraft
                    onTextChanged: if (text !== convRoot.profileDraft) convRoot.profileDraft = text
                }
            }
        }

        // 4. KOMPRIMIERTE GEDÄCHTNIS-BLÖCKE (100 % AUFGEKLAPPT & LESBAR!)
        // ─── EPOCHEN- / SUPER-VERDICHTUNG DER VERDICHTETEN BLÖCKE (vom Nutzer frei steuerbar!) ───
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
                        text: "🧱 Verdichten der verdichteten Blöcke (Epochen-Bündelung)"
                        color: Design.textPrimary
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                    }
                    MxCheckBox {
                        checked: MemoryEngine.autoSuperCompress
                        text: "Automatisch bündeln"
                        onToggled: function(v) { MemoryEngine.autoSuperCompress = v }
                    }
                }

                Text {
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                    color: Design.textMuted
                    font.pixelSize: 11
                    text: "Aktuell im SQLite-Tresor: " + MemoryEngine.compressedBlockCount + " Blöcke gesamt ("
                        + MemoryEngine.singleBlockCount + " Einzel-Block/Blöcke · "
                        + MemoryEngine.epochBlockCount + " Sammel-Epoche(n)) · Station: " + MemoryEngine.caretakerModelLabel
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text { text: "Max. Blöcke gesamt:"; color: Design.textSecondary; font.pixelSize: 11; Layout.preferredWidth: 135 }
                    MxSlider {
                        Layout.fillWidth: true
                        from: 2; to: 24; stepSize: 1
                        value: MemoryEngine.maxSummaryBlocks
                        onMoved: MemoryEngine.maxSummaryBlocks = Math.round(value)
                    }
                    MxBadge { text: "ab " + MemoryEngine.maxSummaryBlocks + " Blöcken" }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text { text: "Pro Epoche verschmelzen:"; color: Design.textSecondary; font.pixelSize: 11; Layout.preferredWidth: 135 }
                    MxSlider {
                        Layout.fillWidth: true
                        from: 2; to: 8; stepSize: 1
                        value: MemoryEngine.superCompressBatch
                        onMoved: MemoryEngine.superCompressBatch = Math.round(value)
                    }
                    MxBadge { text: MemoryEngine.superCompressBatch + " Alt-Blöcke → 1" }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 8
                    MxButton {
                        compact: true
                        primary: MemoryEngine.compressedBlockCount >= MemoryEngine.maxSummaryBlocks
                        enabled: !MemoryEngine.busy && MemoryEngine.compressedBlockCount >= 2
                        iconText: MemoryEngine.busy ? "⏳" : "🧱"
                        text: "Älteste " + Math.min(MemoryEngine.superCompressBatch, Math.max(2, MemoryEngine.compressedBlockCount)) + " Blöcke zu 1 Kapitel-Epoche verschmelzen"
                        tooltipText: "Verschmilzt die ältesten Kapitel-Blöcke semantisch mit dem Ebene-2-Modell (st.mem.ebene2)"
                        onClicked: MemoryEngine.superCompressBlocksNow()
                    }
                    MxButton {
                        compact: true
                        variant: "secondary"
                        enabled: !MemoryEngine.busy && MemoryEngine.compressedBlockCount >= 1
                        iconText: MemoryEngine.busy ? "⏳" : "✨"
                        text: "Kapitel-Inhaltsverzeichnis mit KI neu aufbauen"
                        tooltipText: "Ersetzt alte Roh-Schnipsel in bestehenden Blöcken durch ein echtes semantisches Kapitel-Inhaltsverzeichnis (st.mem.ebene2)"
                        onClicked: MemoryEngine.rebuildChapterIndexWithAi()
                    }
                }
            }
        }

        Text {
            text: "📖 Semantisches Kapitel-Inhaltsverzeichnis (" + MemoryEngine.compressedBlockCount + " Blöcke)"
            color: Design.textPrimary
            font.pixelSize: 12
            font.weight: Font.Medium
        }

        Repeater {
            model: MemoryEngine.summaryBlocks
            delegate: MxCard {
                Layout.fillWidth: true
                padding: 10

                ColumnLayout {
                    width: parent.width
                    spacing: 6

                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6
                        MxBadge { text: modelData.rangeLabel || ("Block #" + (index + 1)) }
                        MxButton {
                            compact: true
                            variant: "secondary"
                            label: "📖 Zum echten Chat (#" + (modelData.fromIndex || 1) + ")"
                            tooltipText: "Springt im echten Chatverlauf direkt zu den Original-Nachrichten dieses Gedächtnis-Blocks"
                            onClicked: {
                                var targetIdx = Math.max(0, (modelData.fromIndex || 1) - 1);
                                StageCtrl.chatSheetCollapsed = false;
                                AiEngine.requestJumpToMessage(targetIdx);
                                StageCtrl.showOsToast("📖 Gesprungen zu Original-Nachricht #" + (targetIdx + 1));
                            }
                        }
                        Item { Layout.fillWidth: true }
                        MxButton {
                            compact: true
                            primary: convRoot.editingBlockIdx === index
                            iconText: convRoot.editingBlockIdx === index ? "💾" : "✏️"
                            tooltipText: convRoot.editingBlockIdx === index ? "Änderung am Block speichern" : "Zusammenfassung dieses Blocks bearbeiten"
                            onClicked: {
                                if (convRoot.editingBlockIdx === index) {
                                    MemoryEngine.updateSummaryBlock(index, convRoot.blockDraft);
                                    convRoot.editingBlockIdx = -1;
                                } else {
                                    convRoot.blockDraft = modelData.summary || "";
                                    convRoot.editingBlockIdx = index;
                                }
                            }
                        }
                        MxButton {
                            compact: true
                            iconText: "📌"
                            tooltipText: "Diesen Gedächtnis-Block dauerhaft ins Über-Gedächtnis anpinnen"
                            onClicked: MemoryEngine.pinSummaryBlockToGlobal(index)
                        }
                        MxButton {
                            compact: true
                            variant: "danger"
                            iconText: "✕"
                            tooltipText: "Diesen komprimierten Block entfernen"
                            onClicked: MemoryEngine.removeSummaryBlock(index)
                        }
                    }

                    Text {
                        visible: convRoot.editingBlockIdx !== index
                        Layout.fillWidth: true
                        text: modelData.summary || ""
                        color: Design.textPrimary
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                    }

                    MxTextArea {
                        visible: convRoot.editingBlockIdx === index
                        Layout.fillWidth: true
                        Layout.preferredHeight: 95
                        submitOnEnter: false
                        text: convRoot.blockDraft
                        onTextChanged: if (text !== convRoot.blockDraft) convRoot.blockDraft = text
                    }
                }
            }
        }
    }
}
