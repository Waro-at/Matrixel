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

    // B) Echte Bild-Karte im Chatverlauf mit [✏️ Ins Skizzenbrett] [🖼️ Auf die Staffelei] [⬇️ Speichern]
    Rectangle {
        visible: mediaFooterRoot.aboveProse && mediaFooterRoot.imagePath.length > 0
        Layout.fillWidth: true
        implicitHeight: imgCardCol.implicitHeight + 16
        radius: Math.min(Design.radiusCard, 14)
        color: Design.surface
        border.width: 1
        border.color: Design.borderSubtle

        ColumnLayout {
            id: imgCardCol
            width: parent.width - 16
            anchors.centerIn: parent
            spacing: 8

            Image {
                Layout.fillWidth: true
                Layout.maximumHeight: 280
                fillMode: Image.PreserveAspectFit
                source: mediaFooterRoot.imagePath.length > 0 ? ("file://" + mediaFooterRoot.imagePath) : ""
                asynchronous: true
                MouseArea {
                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                    onClicked: mediaFooterRoot.openStaffeleiRequested(mediaFooterRoot.imagePath)
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6
                Text {
                    width: Math.min(200, implicitWidth)
                    text: mediaFooterRoot.imagePath.split("/").pop()
                    color: Design.textMuted
                    font.family: Design.fontSans; font.pixelSize: 11; elide: Text.ElideMiddle
                }
                MxButton {
                    compact: true; variant: "ghost"; label: "✏️ Ins Skizzenbrett"
                    tooltip: "Dieses Bild sofort zum Übermalen & Beschriften ins Skizzenbrett legen"
                    onClicked: {
                        SketchStudio.importBackgroundImage(mediaFooterRoot.imagePath);
                        DesktopGrid.spawnCapsule("sketch", "Skizzen-Brett", "🎨", "", false);
                    }
                }
                MxButton {
                    compact: true; variant: "ghost"; label: "🖼️ Auf die Staffelei"
                    tooltip: "Große Leuchttisch-Ansicht öffnen"
                    onClicked: mediaFooterRoot.openStaffeleiRequested(mediaFooterRoot.imagePath)
                }
                MxButton {
                    compact: true; variant: "ghost"; label: "⬇️ Speichern"
                    tooltip: "Bild dauerhaft in ~/Matrixel-Heimat/users/walter/Bilder speichern"
                    onClicked: {
                        var dst = AiEngine.saveChatImageToPictures(mediaFooterRoot.imagePath);
                        StageCtrl.showOsToast("💾 Bild gespeichert: " + dst);
                    }
                }
            }
        }
    }

    // C) 3-ZEILIGE PROFI-FUSSZEILE UNTER JEDER KI-ANTWORT
    ColumnLayout {
        visible: !mediaFooterRoot.aboveProse && !mediaFooterRoot.isUser && mediaFooterRoot.contentText.length > 0
        Layout.fillWidth: true
        Layout.topMargin: 4
        spacing: 4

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
                id: moreMsgBtn
                compact: true; variant: "ghost"; iconText: "⋮"
                tooltip: "Weitere Aktionen (Ab hier abspalten, Pinwand-Notiz, 0-€-Zweitmeinung)"
                onClicked: moreMsgPop.toggleAbove(moreMsgBtn)
            }

            MxPopover {
                id: moreMsgPop
                preferredWidth: 230
                desiredContentHeight: 112
                ColumnLayout {
                    width: parent.width; spacing: 4
                    MxButton {
                        Layout.fillWidth: true; compact: true; variant: "ghost"; label: "✂️ Bis hierher abspalten"
                        onClicked: { moreMsgPop.close(); AiEngine.splitChatUpTo(mediaFooterRoot.msgId); }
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
                }
            }
        }

        Flow {
            Layout.fillWidth: true; spacing: 8
            Rectangle {
                width: srcTxt.implicitWidth + 14; height: 20; radius: 10
                color: AiEngine.webSearchMode === "off" ? Qt.rgba(0.92, 0.55, 0.12, 0.14) : Design.accentSoft
                border.width: 1
                border.color: AiEngine.webSearchMode === "off" ? "#D97706" : Design.accent
                Text {
                    id: srcTxt; anchors.centerIn: parent
                    text: AiEngine.webSearchMode === "off" ? "🧠 Offline-Wissen" : ("🌐 Web-Wissen (" + AiEngine.webSearchMode + ")")
                    color: AiEngine.webSearchMode === "off" ? (Design.isLightMode ? "#B45309" : "#FBBF24") : Design.accent
                    font.family: Design.fontSans; font.pixelSize: 10; font.weight: Font.Bold
                }
            }
            Text {
                text: (mediaFooterRoot.timeLabel.length > 0 ? (mediaFooterRoot.timeLabel + " · ") : "")
                    + mediaFooterRoot.modelLabel
                    + (mediaFooterRoot.tokenStats.length > 0 ? (" · " + mediaFooterRoot.tokenStats) : "")
                color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11
            }
        }

        Text {
            Layout.fillWidth: true
            text: (MemoryEngine.cacheWarm ? ("⚡ Warm-Cache (" + MemoryEngine.cacheTimerLabel + ")") : "❄️ Kalt-Prompt")
                + " · Gedächtnis: " + MemoryEngine.compressedBlockCount + " Blöcke"
                + (mediaFooterRoot.tokPerSec.length > 0 ? (" · " + mediaFooterRoot.tokPerSec) : "")
                + (mediaFooterRoot.durationSec.length > 0 ? (" · Latenz " + mediaFooterRoot.durationSec) : "")
            color: Design.textSecondary; font.family: Design.fontSans; font.pixelSize: 11
        }
    }
}
