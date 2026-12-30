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
    property var docAttachments: []
    readonly property var resolvedImages: (imagePaths && imagePaths.length > 0) ? imagePaths : (imagePath.length > 0 ? [imagePath] : [])
    readonly property var resolvedDocs: (docAttachments && docAttachments.length > 0) ? docAttachments : []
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
        radius: Math.min(height * 0.5, Design.radiusChip)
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
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.DemiBold
            }
        }
        MouseArea {
            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
            onClicked: DesktopGrid.spawnCapsule("todos", "Aufgaben & To-Do", "✅", "", false)
        }
    }

    // B0) Echte Dokument-, PDF- & Audio-Kacheln im Chatverlauf (statt 30.000-Zeichen-Textflut!)
    Flow {
        visible: mediaFooterRoot.aboveProse && mediaFooterRoot.resolvedDocs.length > 0
        Layout.fillWidth: true
        spacing: 6

        Repeater {
            model: mediaFooterRoot.resolvedDocs
            delegate: Rectangle {
                readonly property var docObj: modelData || ({})
                readonly property string docKind: String(docObj.kind || "doc")
                readonly property string docName: String(docObj.fileName || docObj.badgeLabel || "Anhang")
                readonly property string docPath: String(docObj.filePath || "")
                readonly property int docKb: Number(docObj.sizeKb || 0)
                readonly property string kindShape: docKind === "pdf" ? "book" : (docKind === "audio" ? "mic" : (docKind === "archive" ? "archive" : "file"))
                width: Math.min(mediaFooterRoot.width, Math.max(180, docRow.implicitWidth + 22))
                height: 36
                radius: Design.radiusInput
                color: Design.surface
                border.width: 1
                border.color: Design.accent

                RowLayout {
                    id: docRow
                    anchors.fill: parent
                    anchors.leftMargin: 10
                    anchors.rightMargin: 10
                    spacing: 7
                    MxVectorIcon { width: 19; height: 19; shape: kindShape; strokeColor: Design.accent }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        Text {
                            Layout.fillWidth: true
                            text: docName
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            elide: Text.ElideMiddle
                        }
                        Text {
                            text: docKind.toUpperCase() + (docKb > 0 ? (" · " + docKb + " KB · angehängt") : " · angehängt")
                            color: Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 10
                        }
                    }
                }
                MouseArea {
                    anchors.fill: parent
                    enabled: docPath.length > 0
                    cursorShape: docPath.length > 0 ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: {
                        if (docPath.length > 0) Qt.openUrlExternally("file://" + docPath);
                    }
                }
            }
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
                radius: Design.radiusCard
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

    // C) ELEGANTE VEKTOR-FUSSZEILE & KONTEXTMENÜ UNTER JEDER KI-ANTWORT
    ColumnLayout {
        visible: !mediaFooterRoot.aboveProse && !mediaFooterRoot.isUser && mediaFooterRoot.contentText.length > 0
        Layout.fillWidth: true
        Layout.topMargin: 4
        spacing: 5

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.50 }

        Flow {
            Layout.fillWidth: true; spacing: 4

            MxButton {
                id: copyAnsBtn
                property bool justCopied: false
                compact: true
                variant: justCopied ? "secondary" : "ghost"
                vectorShape: justCopied ? "check" : "copy"
                tooltip: "Antwort als Markdown kopieren"
                Timer { id: copyResetTimer; interval: 1800; onTriggered: copyAnsBtn.justCopied = false }
                onClicked: {
                    AiEngine.copyToClipboard(mediaFooterRoot.contentText);
                    copyAnsBtn.justCopied = true;
                    copyResetTimer.restart();
                    StageCtrl.showOsToast("Antwort in Zwischenablage kopiert");
                }
            }
            MxButton {
                compact: true
                variant: VoiceTig.speaking ? "secondary" : "ghost"
                vectorShape: VoiceTig.speaking ? "stop" : "volume"
                label: VoiceTig.speaking ? "Stopp" : ""
                tooltip: VoiceTig.speaking ? "Vorlesen stoppen" : "Diese Antwort vorlesen"
                onClicked: VoiceTig.speaking ? VoiceTig.stopSpeaking() : VoiceTig.speakText(mediaFooterRoot.contentText)
            }
            MxButton {
                compact: true; variant: "ghost"
                vectorShape: "quote"
                tooltip: "Als Zitat ins Eingabefeld übernehmen"
                onClicked: AiEngine.quoteMessageIntoComposer(mediaFooterRoot.contentText)
            }
            MxButton {
                compact: true; variant: "ghost"
                vectorShape: "printer"; label: "PDF"
                tooltip: "Farbiges DIN-A4-PDF speichern"
                onClicked: {
                    var savedPdf = DocExporter.exportDocument(AiEngine.activeConversationTitle, mediaFooterRoot.contentText, "pdf", Design.accent.toString());
                    StageCtrl.showOsToast("PDF gespeichert: " + savedPdf);
                }
            }
            MxButton {
                compact: true; variant: "ghost"
                vectorShape: "file"; label: "MD"
                tooltip: "Als Markdown-Datei (.md) speichern"
                onClicked: {
                    var savedMd = DocExporter.exportDocument(AiEngine.activeConversationTitle, mediaFooterRoot.contentText, "md", Design.accent.toString());
                    StageCtrl.showOsToast("Markdown gespeichert: " + savedMd);
                }
            }
            MxButton {
                compact: true; variant: "ghost"
                vectorShape: "refresh"
                enabled: !AiEngine.generating && mediaFooterRoot.msgId.length > 0
                tooltip: "Antwort neu generieren"
                onClicked: AiEngine.regenerateFromMessage(mediaFooterRoot.msgId)
            }
            MxButton {
                id: moreMsgBtn
                compact: true; variant: "ghost"
                vectorShape: "dots"
                tooltip: "Abspalten, Pinwand, Zweitmeinung & weitere Aktionen"
                onClicked: moreMsgPop.toggleAbove(moreMsgBtn)
            }

            MxPopover {
                id: moreMsgPop
                preferredWidth: 274
                desiredContentHeight: 332
                ColumnLayout {
                    width: parent.width; spacing: 2

                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "copy"; label: "Nachricht kopieren"
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.copyToClipboard(mediaFooterRoot.contentText);
                            StageCtrl.showOsToast("Nachricht kopiert");
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "quote"; label: "Als Zitat antworten"
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.quoteMessageIntoComposer(mediaFooterRoot.contentText);
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: VoiceTig.speaking ? "stop" : "volume"
                        label: VoiceTig.speaking ? "Vorlesen stoppen" : "Vorlesen"
                        onClicked: {
                            moreMsgPop.close();
                            if (VoiceTig.speaking) VoiceTig.stopSpeaking(); else VoiceTig.speakText(mediaFooterRoot.contentText);
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "refresh"; label: "Antwort neu generieren"
                        enabled: !AiEngine.generating && mediaFooterRoot.msgId.length > 0
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.regenerateFromMessage(mediaFooterRoot.msgId);
                        }
                    }

                    Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.6 }

                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "branch"; label: "Verlauf #1 bis hierher → Neuer Chat"
                        onClicked: { moreMsgPop.close(); AiEngine.splitChatUpTo(mediaFooterRoot.msgId); }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "scissors"; label: "Ab hier abspalten"
                        onClicked: { moreMsgPop.close(); AiEngine.splitChatFrom(mediaFooterRoot.msgId); }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "pin"; label: "Als Pinwand-Notiz sichern"
                        onClicked: {
                            moreMsgPop.close();
                            NotesSync.addNote(AiEngine.activeConversationTitle, mediaFooterRoot.contentText.slice(0, 1200), "emerald");
                            StageCtrl.showOsToast("Auf der Pinwand gespeichert");
                        }
                    }
                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "ghost"
                        vectorShape: "music"; label: "0-€-Zweitmeinung (Orchester)"
                        onClicked: {
                            moreMsgPop.close();
                            mediaFooterRoot.secondOpinionRequested(mediaFooterRoot.contentText);
                        }
                    }

                    Rectangle { Layout.fillWidth: true; height: 1; color: Design.borderSubtle; opacity: 0.6 }

                    MxButton {
                        Layout.fillWidth: true; compact: true; leftAlign: true; variant: "danger"
                        vectorShape: "trash"; label: "Nachricht löschen"
                        enabled: mediaFooterRoot.msgId.length > 0
                        onClicked: {
                            moreMsgPop.close();
                            AiEngine.deleteChatMessage(mediaFooterRoot.msgId);
                        }
                    }
                }
            }
        }

        // Ruhige 1-Zeilen-Metadaten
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
