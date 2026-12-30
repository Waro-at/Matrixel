import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: guardRoot
    property string draftText: ""
    property int memWarnDismissedAtCount: 0
    readonly property int uncompCount: AiEngine.messages ? AiEngine.messages.uncompressedCount : 0
    readonly property int warnThreshold: Math.max(18, MemoryEngine.windowSize + MemoryEngine.chunkSize)
    readonly property bool showMemoryOverloadBanner: uncompCount >= warnThreshold && (memWarnDismissedAtCount === 0 || uncompCount >= memWarnDismissedAtCount + 8)
    readonly property string secretWarning: AiEngine.detectSecretInDraft(guardRoot.draftText)
    signal scrubbedTextReady(string cleaned)

    function openWebSearchPopover(anchorBtn) {
        webPop.toggleAbove(anchorBtn);
    }

    spacing: 6

    // 0) GEDÄCHTNIS-WARNZEILE DIREKT ÜBER DEM CHATEINGABEFENSTER (bei zu vielen unkomprimierten Nachrichten)
    Rectangle {
        visible: guardRoot.showMemoryOverloadBanner
        Layout.fillWidth: true
        implicitHeight: memWarnRow.implicitHeight + 12
        radius: Math.min(Design.radiusSm, 12)
        color: Qt.rgba(0.96, 0.62, 0.04, 0.06)
        border.width: 2
        border.color: Design.isLightMode ? "#D97706" : "#F59E0B"

        RowLayout {
            id: memWarnRow
            anchors.fill: parent
            anchors.leftMargin: 10; anchors.rightMargin: 8
            spacing: 8
            Text {
                Layout.fillWidth: true
                readonly property int overflowOutsideWindow: Math.max(0, guardRoot.uncompCount - MemoryEngine.windowSize)
                text: "🗜️ Gedächtnis-Wächter: " + overflowOutsideWindow + " Nachrichten außerhalb des Live-Fensters noch unkomprimiert (Live-Fenster: " + MemoryEngine.windowSize + " · " + MemoryEngine.compressedBlockCount + " Blöcke) – jetzt verdichten oder abspalten, um Tokens & Antwortzeit zu sparen."
                color: Design.isLightMode ? "#B45309" : "#FDE68A"
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.DemiBold
                wrapMode: Text.Wrap
            }
            MxButton {
                compact: true; variant: "primary"; label: "🗜️ Jetzt verdichten"
                tooltip: "Älteste 10 unkomprimierte Nachrichten sofort zu einem kompakten Gedächtnis-Block zusammenfassen"
                onClicked: {
                    MemoryEngine.compressNow();
                    guardRoot.memWarnDismissedAtCount = 0;
                }
            }
            MxButton {
                compact: true; variant: "secondary"; label: "✂️ Chat abspalten"
                tooltip: "Sauberen Folge-Chat ohne Alt-Ballast starten"
                onClicked: AiEngine.splitConversationTail(AiEngine.activeConversationId)
            }
            MxButton {
                compact: true; variant: "soft"; iconText: "✕"
                tooltip: "Warnung für die nächsten Nachrichten ausblenden"
                onClicked: guardRoot.memWarnDismissedAtCount = guardRoot.uncompCount
            }
        }
    }

    // 1) GLASARTIGER TOKEN-WÄCHTER (stark leuchtender Rahmen ohne schweren Hintergrund!)
    Rectangle {
        visible: AiEngine.tokenGuardHint.length > 0
        Layout.fillWidth: true
        implicitHeight: tgRow.implicitHeight + 12
        radius: Math.min(Design.radiusSm, 12)
        color: Qt.rgba(1.0, 0.62, 0.0, 0.04)
        border.width: 2
        border.color: Design.isLightMode ? "#EA580C" : "#FFB300"

        RowLayout {
            id: tgRow
            anchors.fill: parent
            anchors.leftMargin: 10; anchors.rightMargin: 8
            spacing: 8
            Text {
                Layout.fillWidth: true
                text: "💡 Token-Wächter: " + AiEngine.tokenGuardHint
                color: Design.isLightMode ? "#C2410C" : "#FFD54F"
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.DemiBold
                wrapMode: Text.Wrap
            }
            MxButton {
                compact: true; variant: "secondary"; label: "Sparen übernehmen"
                tooltip: "Empfohlene leichtere Denktiefe sofort einstellen"
                onClicked: AiEngine.applyTokenGuardSuggestion()
            }
            MxButton {
                compact: true; variant: "soft"; iconText: "✕"
                tooltip: "Hinweis ausblenden"
                onClicked: AiEngine.dismissTokenGuard()
            }
        }
    }

    // 2) Dirigenten-Fallback-Empfehlungsbanner
    Rectangle {
        visible: AiEngine.fallbackBannerVisible && AiEngine.fallbackRecommendLabel.trim().length > 0 && AiEngine.fallbackReason.trim().length > 0
        Layout.fillWidth: true
        implicitHeight: fbCol.implicitHeight + 12
        radius: Math.min(Design.radiusSm, 12)
        color: Qt.rgba(1.0, 0.45, 0.0, 0.05)
        border.width: 2
        border.color: "#FF6D00"

        ColumnLayout {
            id: fbCol
            anchors.fill: parent
            anchors.margins: 6
            spacing: 4
            Text {
                Layout.fillWidth: true
                text: AiEngine.fallbackReason
                color: Design.text
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.Medium
                wrapMode: Text.Wrap
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                MxButton {
                    compact: true; variant: "primary"
                    label: "✓ Empfehlung übernehmen (" + AiEngine.fallbackRecommendLabel + ")"
                    onClicked: AiEngine.acceptFallbackRecommendation()
                }
                MxButton {
                    compact: true; variant: "soft"; label: "Später"
                    onClicked: AiEngine.dismissFallbackRecommendation()
                }
            }
        }
    }

    // 3) Echtzeit-Geheimnis-Wächter (glasartig grell leuchtend!)
    Rectangle {
        visible: guardRoot.secretWarning.length > 0
        Layout.fillWidth: true
        implicitHeight: 30
        radius: Math.min(Design.radiusSm, 10)
        color: Qt.rgba(1.0, 0.15, 0.15, 0.04)
        border.width: 2
        border.color: "#FF1744"

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 8; anchors.rightMargin: 8
            spacing: 6
            Text {
                Layout.fillWidth: true
                text: "🛡️ " + guardRoot.secretWarning
                color: "#FF1744"
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.DemiBold
                elide: Text.ElideRight
            }
            MxButton {
                compact: true; variant: "danger"; label: "Anonymisieren"
                onClicked: guardRoot.scrubbedTextReady(AiEngine.scrubDraftSecrets(guardRoot.draftText))
            }
        }
    }

    // 4) 4-Stufen-Popover für Web-Suche (AUS | Schnell | Gründlich | Tief)
    MxPopover {
        id: webPop
        preferredWidth: 330
        desiredContentHeight: webCol.implicitHeight + 20

        ColumnLayout {
            id: webCol
            width: parent.width
            spacing: 4
            Text {
                text: "Web-Suche (auch für lokale 0-€-Modelle)"
                color: Design.textMuted
                font.family: Design.fontSans; font.pixelSize: 11; font.weight: Font.DemiBold
            }
            Repeater {
                model: [
                    { id: "off", title: "Web-Suche: AUS", desc: "Kein Internet-Zugriff – Antwort basiert rein auf Trainingswissen." },
                    { id: "fast", title: "Schnell", desc: "Rasche Faktenprüfung der wichtigsten aktuellen Punkte (4 Quellen)." },
                    { id: "thorough", title: "Gründlich", desc: "Sorgfältiger Quellenabgleich über mehrere Treffer & Seitenauszüge (8 Quellen)." },
                    { id: "deep", title: "Tief", desc: "Umfassende Tiefenrecherche mit Volltext-Extraktion & Details (12 Quellen)." }
                ]
                delegate: Rectangle {
                    readonly property bool sel: AiEngine.webSearchMode === modelData.id
                    Layout.fillWidth: true
                    implicitHeight: wTxtCol.implicitHeight + 14
                    radius: Math.min(Design.radiusSm, 10)
                    color: sel ? Design.accentSoft : (wMa.containsMouse ? Design.surfaceHover : "transparent")
                    border.width: sel ? 1 : 0
                    border.color: Design.accent

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 10; anchors.rightMargin: 10
                        spacing: 8
                        ColumnLayout {
                            id: wTxtCol
                            Layout.fillWidth: true; spacing: 2
                            Text {
                                text: modelData.title
                                color: sel ? Design.accent : Design.textPrimary
                                font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.DemiBold
                            }
                            Text {
                                Layout.fillWidth: true; text: modelData.desc
                                color: Design.textSecondary
                                font.family: Design.fontSans; font.pixelSize: 11; wrapMode: Text.Wrap
                            }
                        }
                        Text {
                            visible: sel; text: "✓"; color: Design.accent
                            font.pixelSize: 14; font.weight: Font.DemiBold
                        }
                    }
                    MouseArea {
                        id: wMa
                        anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                        onClicked: { AiEngine.webSearchMode = modelData.id; webPop.close(); }
                    }
                }
            }
        }
    }
}
