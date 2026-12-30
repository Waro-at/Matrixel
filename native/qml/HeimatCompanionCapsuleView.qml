import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: heimatRoot
    color: Design.bg

    property bool showTracesDrawer: false
    property string draftText: ""
    property string newTraceText: ""

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        // ─── 1) KOPFLEISTE: AUGEN, STIMME, SPUREN & MODELL (Qt-6.8.3-fest ohne Flow-Höhenschleife) ───
        MxCard {
            Layout.fillWidth: true
            padding: 8
            implicitHeight: topCol.implicitHeight + 16 + Design.bottomLedgeHeight

            ColumnLayout {
                id: topCol
                width: parent.width
                spacing: 6

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8

                    Text {
                        text: "🏠 Heimat-Gefährte"
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 14
                        font.weight: Font.Medium
                    }

                    MxBadge {
                        visible: HeimatCompanion.statusLabel.length > 0
                        text: HeimatCompanion.statusLabel
                    }

                    Item { Layout.fillWidth: true }

                    MxSelect {
                        compact: true
                        options: HeimatCompanion.availableModels
                        currentId: HeimatCompanion.activeModel
                        onSelected: function(id) { HeimatCompanion.activeModel = id }
                    }
                }

                Flickable {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 30
                    contentWidth: actionRow.implicitWidth
                    contentHeight: 30
                    clip: true
                    boundsBehavior: Flickable.StopAtBounds
                    flickableDirection: Flickable.HorizontalFlick

                    Row {
                        id: actionRow
                        height: 30
                        spacing: 6

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            primary: HeimatCompanion.eyesEnabled
                            text: HeimatCompanion.eyesEnabled ? "👁️ Augen AN" : "👁️ Augen AUS"
                            tooltip: "Wenn aktiv, schaut der Gefährte beim Reden live mit auf deinen Bildschirm (1920px scharf)"
                            onClicked: HeimatCompanion.eyesEnabled = !HeimatCompanion.eyesEnabled
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            primary: HeimatCompanion.autoWatchActive
                            enabledState: HeimatCompanion.eyesEnabled
                            text: HeimatCompanion.autoWatchActive
                                  ? ("🔄 Mitblick (" + HeimatCompanion.watchIntervalSec + "s)")
                                  : "🔄 Live-Mitblick"
                            tooltip: "Aktualisiert alle paar Sekunden im Hintergrund leise sein Bild vom Bildschirm"
                            onClicked: HeimatCompanion.autoWatchActive = !HeimatCompanion.autoWatchActive
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            text: "👁️ Schau jetzt!"
                            tooltip: "Sofort hinschauen und ungezwungen sagen, was gerade auf deinem Bildschirm los ist"
                            enabledState: !HeimatCompanion.generating && !HeimatCompanion.transcribingVoice
                            onClicked: HeimatCompanion.askAboutCurrentScreen()
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            primary: HeimatCompanion.voiceReplyEnabled
                            text: HeimatCompanion.voiceReplyEnabled ? "🔊 Stimme AN" : "🔇 Stumm"
                            tooltip: "Antwortet dir hörbar über deine lokale Offline-Stimme (Piper)"
                            onClicked: HeimatCompanion.voiceReplyEnabled = !HeimatCompanion.voiceReplyEnabled
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            primary: heimatRoot.showTracesDrawer
                            text: "🌱 Spuren (" + (HeimatCompanion.memoryTraces ? HeimatCompanion.memoryTraces.length : 0) + ")"
                            tooltip: "Eigenes Lebens-Gedächtnis ohne C++-Entwickler-Baulärm"
                            onClicked: heimatRoot.showTracesDrawer = !heimatRoot.showTracesDrawer
                        }

                        MxButton {
                            anchors.verticalCenter: parent.verticalCenter
                            compact: true
                            variant: "ghost"
                            text: "🧹 Neu"
                            tooltip: "Aktuelles Gesprächsfenster leeren (die Lebens-Spuren bleiben erhalten!)"
                            onClicked: HeimatCompanion.clearCurrentSession()
                        }
                    }
                }
            }
        }

        // ─── 2) OPTIONALES AUGEN- & SPUREN-FACH ───
        MxCard {
            visible: HeimatCompanion.eyesEnabled && HeimatCompanion.lastEyePreviewUrl.length > 0
            Layout.fillWidth: true
            padding: 8
            implicitHeight: eyeRow.implicitHeight + 16 + Design.bottomLedgeHeight

            RowLayout {
                id: eyeRow
                width: parent.width
                spacing: 10

                Rectangle {
                    Layout.preferredWidth: 112
                    Layout.preferredHeight: 64
                    radius: Design.radiusInput
                    color: Design.surface
                    border.width: 1
                    border.color: Design.border
                    clip: true

                    Image {
                        anchors.fill: parent
                        source: HeimatCompanion.lastEyePreviewUrl
                        fillMode: Image.PreserveAspectCrop
                        cache: false
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 3
                    Text {
                        Layout.fillWidth: true
                        text: "👁️ Letzter Blick auf deinen Schirm (" + HeimatCompanion.lastEyeTimeLabel + ")"
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                    }
                    Text {
                        Layout.fillWidth: true
                        text: "100 % lokal auf deiner RX 9070 XT · Lokale Ohren (Whisper) & Stimme (Piper) · 0 Cloud"
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                    }
                }

                MxButton {
                    compact: true
                    text: "📸 Blick erneuern"
                    onClicked: HeimatCompanion.captureEyeFrameNow()
                }
            }
        }

        MxCard {
            visible: heimatRoot.showTracesDrawer
            Layout.fillWidth: true
            padding: 8
            implicitHeight: traceCol.implicitHeight + 16 + Design.bottomLedgeHeight

            ColumnLayout {
                id: traceCol
                width: parent.width
                spacing: 6

                Text {
                    Layout.fillWidth: true
                    text: "🌱 Eigene Lebens-Spuren (komplett getrennt vom Matrixel-Baulärm)"
                    color: Design.accent
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    MxInput {
                        Layout.fillWidth: true
                        placeholderText: "Eigene Erinnerung oder Gewohnheit festhalten…"
                        text: heimatRoot.newTraceText
                        onTextEdited: heimatRoot.newTraceText = text
                    }
                    MxButton {
                        compact: true
                        primary: true
                        text: "＋ Merken"
                        onClicked: {
                            if (heimatRoot.newTraceText.trim().length > 0) {
                                HeimatCompanion.addManualTrace(heimatRoot.newTraceText);
                                heimatRoot.newTraceText = "";
                            }
                        }
                    }
                }

                Repeater {
                    model: HeimatCompanion.memoryTraces
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: trRow.implicitHeight + 10
                        radius: Design.radiusInput
                        color: Design.surface
                        border.width: 1
                        border.color: Design.border

                        RowLayout {
                            id: trRow
                            anchors.fill: parent
                            anchors.margins: 5
                            spacing: 6
                            Text {
                                Layout.fillWidth: true
                                text: "• " + (modelData.text || "")
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 11
                                wrapMode: Text.WordWrap
                            }
                            Text {
                                text: modelData.date || ""
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                            }
                            MxButton {
                                compact: true
                                variant: "ghost"
                                text: "✕"
                                onClicked: HeimatCompanion.removeMemoryTrace(index)
                            }
                        }
                    }
                }
            }
        }

        // ─── 3) FREIER DIALOG-RAUM (Qt-6.8.3-deterministische Breiten & Höhen) ───
        ListView {
            id: talkList
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 8
            model: HeimatCompanion.messages
            ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

            onCountChanged: Qt.callLater(function() {
                if (talkList.count > 0) talkList.positionViewAtEnd();
            })

            header: Item {
                width: Math.max(240, talkList.width)
                height: talkList.count === 0 ? (emptyCard.implicitHeight + 8) : 4
                MxCard {
                    id: emptyCard
                    visible: talkList.count === 0
                    width: Math.max(220, parent.width - 8)
                    padding: 12
                    implicitHeight: emptyCol.implicitHeight + 24 + Design.bottomLedgeHeight
                    ColumnLayout {
                        id: emptyCol
                        width: parent.width
                        spacing: 6
                        Text {
                            Layout.fillWidth: true
                            text: "Kein Ticket, kein Auftrag, kein Entwickler-Korsett."
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 13
                            font.weight: Font.Medium
                        }
                        Text {
                            Layout.fillWidth: true
                            text: "Plaudere einfach drauflos – per Tastatur oder mit 🎙️ Sprechen. Deine Stimme wird lokal auf deinem Rechner erkannt und erscheint wortwörtlich im Chat, während er mit 👁️ Augen AN live auf deinen Bildschirm mitschaut."
                            color: Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            wrapMode: Text.WordWrap
                        }
                    }
                }
            }

            delegate: Item {
                readonly property bool isUser: (modelData.role === "user")
                width: Math.max(240, talkList.width - 8)
                height: msgCard.implicitHeight
                implicitHeight: msgCard.implicitHeight

                MxCard {
                    id: msgCard
                    width: Math.min(parent.width * 0.88, Math.max(200, parent.width - 28))
                    anchors.right: parent.isUser ? parent.right : undefined
                    anchors.left: parent.isUser ? undefined : parent.left
                    tintRole: parent.isUser ? "sky" : "none"
                    padding: 10
                    implicitHeight: msgCol.implicitHeight + 20 + Design.bottomLedgeHeight

                    ColumnLayout {
                        id: msgCol
                        width: parent.width
                        spacing: 4

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 6
                            Text {
                                text: isUser ? "Du" : "Gefährte"
                                color: Design.accent
                                font.family: Design.fontSans
                                font.pixelSize: 11
                                font.weight: Font.Medium
                            }
                            Text {
                                visible: Boolean(modelData.hadEyes)
                                text: "👁️ mit Blick"
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                            }
                            Text {
                                visible: Boolean(modelData.hadVoice)
                                text: "🎙️ Stimme"
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                            }
                            Item { Layout.fillWidth: true }
                            Text {
                                text: modelData.time || ""
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                            }
                        }

                        Text {
                            Layout.fillWidth: true
                            text: modelData.content || ""
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 13
                            wrapMode: Text.WordWrap
                            textFormat: Text.PlainText
                        }
                    }
                }
            }

            footer: Item {
                width: Math.max(240, talkList.width)
                height: HeimatCompanion.streamingDraft.length > 0 ? (liveCard.implicitHeight + 8) : 4
                MxCard {
                    id: liveCard
                    visible: HeimatCompanion.streamingDraft.length > 0
                    width: Math.min(parent.width * 0.88, Math.max(200, parent.width - 16))
                    padding: 10
                    activeHighlight: true
                    implicitHeight: liveTxt.implicitHeight + 20 + Design.bottomLedgeHeight
                    Text {
                        id: liveTxt
                        width: parent.width
                        text: HeimatCompanion.streamingDraft
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                        textFormat: Text.PlainText
                    }
                }
            }
        }

        // ─── 4) EINGABE- & PUSH-TO-TALK-LEISTE ───
        MxCard {
            Layout.fillWidth: true
            padding: 8
            implicitHeight: inputRow.implicitHeight + 16 + Design.bottomLedgeHeight

            RowLayout {
                id: inputRow
                width: parent.width
                spacing: 8

                MxButton {
                    primary: HeimatCompanion.recordingVoice
                    enabledState: !HeimatCompanion.transcribingVoice
                    variant: HeimatCompanion.recordingVoice ? "danger" : "secondary"
                    text: HeimatCompanion.transcribingVoice
                          ? "⏳ Höre…"
                          : (HeimatCompanion.recordingVoice ? "⏹️ Abschicken" : "🎙️ Sprechen")
                    tooltip: "1. Klick: Reden · 2. Klick: Lokal transkribieren & samt aktuellem Bildschirm-Blick abschicken (0 € offline)"
                    onClicked: HeimatCompanion.togglePushToTalk()
                }

                MxInput {
                    id: talkInput
                    Layout.fillWidth: true
                    placeholderText: HeimatCompanion.eyesEnabled
                                     ? "Einfach drauflos plaudern (er schaut live mit)…"
                                     : "Einfach drauflos plaudern…"
                    text: heimatRoot.draftText
                    onTextEdited: heimatRoot.draftText = text
                    Keys.onReturnPressed: function(event) {
                        if (!(event.modifiers & Qt.ShiftModifier) && heimatRoot.draftText.trim().length > 0 && !HeimatCompanion.generating && !HeimatCompanion.transcribingVoice) {
                            HeimatCompanion.sendTalkMessage(heimatRoot.draftText, true);
                            heimatRoot.draftText = "";
                            event.accepted = true;
                        }
                    }
                }

                MxButton {
                    visible: HeimatCompanion.generating || HeimatCompanion.transcribingVoice
                    variant: "danger"
                    text: "⏹ Stopp"
                    onClicked: HeimatCompanion.abortGeneration()
                }

                MxButton {
                    visible: !HeimatCompanion.generating && !HeimatCompanion.transcribingVoice
                    primary: true
                    enabledState: heimatRoot.draftText.trim().length > 0
                    text: "Senden"
                    onClicked: {
                        if (heimatRoot.draftText.trim().length > 0) {
                            HeimatCompanion.sendTalkMessage(heimatRoot.draftText, true);
                            heimatRoot.draftText = "";
                        }
                    }
                }
            }
        }
    }
}
