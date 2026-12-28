import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: mediaFooterRoot
    property bool isUser: false
    property string msgId: ""
    property string contentText: ""
    property string boardReceipt: ""
    property string imagePath: ""
    property var imagePaths: []
    readonly property var resolvedImages: (imagePaths && imagePaths.length > 0) ? imagePaths : (imagePath.length > 0 ? [imagePath] : [])
    property string timeLabel: ""
    property string modelLabel: ""
    property string tokenStats: ""
    property string tokPerSec: ""
    property string durationSec: ""
    property bool aboveProse: false

    signal openStaffeleiRequested(string path)
    signal secondOpinionRequested(string text)

    spacing: 6

    // A) Grüne Quittungs-Pille bei Board-/Wissens-DB-Aktionen (oben über der Antwort)
    Rectangle {
        visible: mediaFooterRoot.aboveProse && mediaFooterRoot.boardReceipt.length > 0
        width: brRow.implicitWidth + 20
        height: 26
        radius: 13
        color: Qt.rgba(0.06, 0.72, 0.50, 0.14)
        border.width: 1
        border.color: "#10B981"

        Row {
            id: brRow
            anchors.centerIn: parent
            spacing: 6
            Text {
                text: "📋 " + mediaFooterRoot.boardReceipt
                color: Design.isLightMode ? "#047857" : "#34D399"
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.Bold
            }
        }
        MouseArea {
            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
            onClicked: DesktopGrid.spawnCapsule("todos", "Aufgaben & To-Do", "✅", "", false)
        }
    }

    // B) Echte Multi-Bild-Galerie im Chatverlauf (löst lokale Dateien, m_*-Tresor-Medien & SQLite-Blobs über image://mxmedia/ auf!)
    Flow {
        visible: mediaFooterRoot.aboveProse && mediaFooterRoot.resolvedImages.length > 0
        Layout.fillWidth: true
        spacing: 8

        Repeater {
            model: mediaFooterRoot.resolvedImages
            delegate: Rectangle {
                id: mediaCard
                readonly property string imgRef: String(modelData || "")
                readonly property bool multiMode: mediaFooterRoot.resolvedImages.length > 1
                width: multiMode ? Math.min(260, Math.max(160, Math.floor((mediaFooterRoot.width - 12) / 2))) : Math.min(mediaFooterRoot.width, 520)
                implicitHeight: cardInner.implicitHeight + 14
                radius: Math.min(Design.radiusCard, 12)
                color: Design.surface
                border.width: 1
                border.color: Design.borderSubtle

                ColumnLayout {
                    id: cardInner
                    width: parent.width - 14
                    anchors.centerIn: parent
                    spacing: 6

                    readonly property bool isAnimGif: mediaCard.imgRef.length > 0 && AiEngine.isAnimatedMediaRef(mediaCard.imgRef)

                    Image {
                        visible: !cardInner.isAnimGif
                        Layout.fillWidth: true
                        Layout.maximumHeight: mediaCard.multiMode ? 170 : 280
                        fillMode: Image.PreserveAspectFit
                        source: (!cardInner.isAnimGif && mediaCard.imgRef.length > 0) ? ("image://mxmedia/" + encodeURIComponent(mediaCard.imgRef)) : ""
                        asynchronous: true
                        MouseArea {
                            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                            onClicked: mediaFooterRoot.openStaffeleiRequested(mediaCard.imgRef)
                        }
                    }

                    AnimatedImage {
                        visible: cardInner.isAnimGif
                        Layout.fillWidth: true
                        Layout.preferredHeight: Math.min(implicitHeight > 0 ? implicitHeight : 220, mediaCard.multiMode ? 170 : 280)
                        Layout.maximumHeight: mediaCard.multiMode ? 170 : 280
                        fillMode: Image.PreserveAspectFit
                        playing: visible
                        asynchronous: true
                        source: cardInner.isAnimGif ? AiEngine.resolveChatMediaUrl(mediaCard.imgRef) : ""
                        MouseArea {
                            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                            onClicked: mediaFooterRoot.openStaffeleiRequested(mediaCard.imgRef)
                        }
                    }

                    Flow {
                        Layout.fillWidth: true
                        spacing: 4
                        MxButton {
                            compact: true; variant: "ghost"; label: "🖼️ Vergrößern"
                            onClicked: mediaFooterRoot.openStaffeleiRequested(mediaCard.imgRef)
                        }
                        MxButton {
                            compact: true; variant: "ghost"; label: "✏️ Skizze"
                            onClicked: {
                                var p = AiEngine.prepareChatImageForSketch(mediaCard.imgRef);
                                if (p.length > 0) {
                                    DesktopGrid.spawnCapsule("sketch", "Skizzen-Brett", "🎨", p, false);
                                    if (StageCtrl.chatSnapRatio > 0.55) StageCtrl.chatSnapRatio = 0.45;
                                    StageCtrl.showOsToast("🎨 Bild aufs Skizzenbrett gelegt");
                                } else {
                                    StageCtrl.showOsToast("⚠️ Bild konnte nicht fürs Skizzenbrett geladen werden");
                                }
                            }
                        }
                        MxButton {
                            id: dlSaveBtn
                            property bool justSaved: false
                            compact: true
                            variant: justSaved ? "primary" : "ghost"
                            label: justSaved ? "✓ In ~/Downloads" : "⬇️ Speichern"
                            tooltip: "Bild direkt in ~/Downloads speichern"
                            Timer { id: dlResetTimer; interval: 2400; onTriggered: dlSaveBtn.justSaved = false }
                            onClicked: {
                                var saved = AiEngine.saveChatImageToDownloads(mediaCard.imgRef);
                                if (saved.length > 0) {
                                    dlSaveBtn.justSaved = true;
                                    dlResetTimer.restart();
                                    StageCtrl.showOsToast("💾 Gespeichert in ~/Downloads/" + saved.split("/").pop());
                                } else {
                                    StageCtrl.showOsToast("⚠️ Bild konnte nicht gespeichert werden");
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // C) SAUBERE PROFI-FUSSZEILE & DURCHDACHTES KONTEXTMENÜ UNTER JEDER KI-ANTWORT
    ColumnLayout {
        visible: !mediaFooterRoot.aboveProse && !mediaFooterRoot.isUser && mediaFooterRoot.contentText.length > 0
        Layout.fillWidth: true
        Layout.topMargin: 4
        spacing: 5

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.55 }

        Flow {
            Layout.fillWidth: true; spacing: 6
            MxButton {
                compact: true; variant: "ghost"; label: "📋 Kopieren"
                tooltip: "Antwort als Markdown in die Zwischenablage kopieren"
                onClicked: { AiEngine.copyToClipboard(mediaFooterRoot.contentText); StageCtrl.showOsToast("📋 Antwort kopiert"); }
            }
            MxButton {
                compact: true; variant: "ghost"; label: "🖨️ PDF"
                tooltip: "Farbiges DIN-A4-PDF speichern"
                onClicked: {
                    var savedPdf = DocExporter.exportDocument(AiEngine.activeConversationTitle, mediaFooterRoot.contentText, "pdf", Design.accent.toString());
                    StageCtrl.showOsToast("🖨️ PDF gespeichert: " + savedPdf);
                }
            }
            MxButton {
                compact: true; variant: "ghost"; label: "📄 MD"
                tooltip: "Als saubere Markdown-Datei (.md) speichern"
                onClicked: {
                    var savedMd = DocExporter.exportDocument(AiEngine.activeConversationTitle, mediaFooterRoot.contentText, "md", Design.accent.toString());
                    StageCtrl.showOsToast("📄 Markdown gespeichert: " + savedMd);
                }
            }
            MxButton {
                compact: true
                variant: VoiceTig.speaking ? "danger" : "ghost"
                iconText: VoiceTig.speaking ? "⏹" : "🔊"
                tooltip: "Diese Antwort laut vorlesen / stoppen"
                onClicked: VoiceTig.speaking ? VoiceTig.stopSpeaking() : VoiceTig.speakText(mediaFooterRoot.contentText)
            }
            MxButton {
                compact: true; variant: "ghost"; iconText: "🔄"
                enabled: !AiEngine.generating && mediaFooterRoot.msgId.length > 0
                tooltip: "Antwort neu generieren"
                onClicked: AiEngine.regenerateFromMessage(mediaFooterRoot.msgId)
            }
            MxButton {
                id: moreMsgBtn
                compact: true; variant: "ghost"; iconText: "⋮"
                tooltip: "Weitere Aktionen zu dieser Nachricht"
                onClicked: moreMsgPop.toggleAbove(moreMsgBtn)
            }

            MxPopover {
                id: moreMsgPop
                preferredWidth: 268
                desiredContentHeight: 332
                ColumnLayout {
                    width: parent.width; spacing: 2

                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.leftMargin: 8; Layout.rightMargin: 8; Layout.topMargin: 2; Layout.bottomMargin: 4
                        spacing: 1
                        Text {
                            Layout.fillWidth: true
                            text: mediaFooterRoot.modelLabel.length > 0 ? mediaFooterRoot.modelLabel : "KI-Antwort"
                            color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.DemiBold
                            elide: Text.ElideRight
                        }
                        Text {
                            visible: mediaFooterRoot.timeLabel.length > 0
                            text: mediaFooterRoot.timeLabel + (mediaFooterRoot.durationSec.length > 0 ? (" · " + mediaFooterRoot.durationSec) : "")
                            color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11
                        }
                    }

                    Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.6 }

                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "📋 Nachricht kopieren"
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.copyToClipboard(mediaFooterRoot.contentText);
                            StageCtrl.showOsToast("📋 Nachricht kopiert");
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "❝ Als Zitat antworten"
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.quoteMessageIntoComposer(mediaFooterRoot.contentText);
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"
                        label: VoiceTig.speaking ? "⏹ Vorlesen stoppen" : "🔊 Vorlesen"
                        onClicked: {
                            moreMsgPop.close();
                            if (VoiceTig.speaking) VoiceTig.stopSpeaking(); else VoiceTig.speakText(mediaFooterRoot.contentText);
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "🔄 Antwort neu generieren"
                        enabled: !AiEngine.generating && mediaFooterRoot.msgId.length > 0
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.regenerateFromMessage(mediaFooterRoot.msgId);
                        }
                    }

                    Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.6 }

                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "🔀 Verlauf #1 bis hierher → Neuer Chat"
                        onClicked: { moreMsgPop.close(); AiEngine.splitChatUpTo(mediaFooterRoot.msgId); }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "✂️ Ab hier abspalten"
                        onClicked: { moreMsgPop.close(); AiEngine.splitChatFrom(mediaFooterRoot.msgId); }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "📌 Als Pinwand-Notiz sichern"
                        onClicked: {
                            moreMsgPop.close();
                            NotesSync.addNote(AiEngine.activeConversationTitle, mediaFooterRoot.contentText.slice(0, 1200), "emerald");
                            StageCtrl.showOsToast("📌 Auf der Pinwand gespeichert!");
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "🎻 0-€-Zweitmeinung (Orchester)"
                        onClicked: {
                            moreMsgPop.close();
                            mediaFooterRoot.secondOpinionRequested(mediaFooterRoot.contentText);
                        }
                    }

                    Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.6 }

                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "danger"; label: "🗑️ Nachricht löschen"
                        enabled: mediaFooterRoot.msgId.length > 0
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.deleteChatMessage(mediaFooterRoot.msgId);
                        }
                    }
                }
            }
        }

        // Ruhige, dauerhafte 1-Zeilen-Metadaten (ohne fluechtige Cache-/Gedaechtnis-Zahlen)
        Text {
            Layout.fillWidth: true
            visible: text.length > 0
            text: (mediaFooterRoot.timeLabel.length > 0 ? (mediaFooterRoot.timeLabel + " · ") : "")
                + mediaFooterRoot.modelLabel
                + (mediaFooterRoot.tokenStats.length > 0 ? (" · " + mediaFooterRoot.tokenStats) : "")
                + (mediaFooterRoot.tokPerSec.length > 0 ? (" · " + mediaFooterRoot.tokPerSec) : "")
                + (mediaFooterRoot.durationSec.length > 0 ? (" · Latenz " + mediaFooterRoot.durationSec) : "")
            color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11
            elide: Text.ElideRight
        }
    }
}
