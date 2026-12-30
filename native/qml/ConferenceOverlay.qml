import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: confRoot
    anchors.fill: parent
    property bool embeddedInCapsule: false
    visible: embeddedInCapsule
    z: embeddedInCapsule ? 1 : 940
    color: embeddedInCapsule ? Design.surface : Design.overlayBackdrop

    signal transferToChatRequested(string markdownText)

    MouseArea { visible: !confRoot.embeddedInCapsule; anchors.fill: parent; onClicked: confRoot.visible = false }

    MxCard {
        anchors.centerIn: parent
        width: confRoot.embeddedInCapsule ? parent.width - 8 : Math.min(parent.width - 48, 980)
        height: confRoot.embeddedInCapsule ? parent.height - 8 : Math.min(parent.height - 48, 740)
        activeHighlight: true
        padding: 16

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            anchors.fill: parent
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: "🎙️ Matrixel KI-Konferenz — Runder Tisch (Lokal 0 € + Cloud)"
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 16
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }

                Text {
                    visible: Conference.running
                    text: "🔴 LIVE: " + Conference.activeSpeakerLabel
                    color: Design.accent
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    text: "Runden: " + Conference.totalRounds
                    tooltip: "Anzahl der Diskussionsrunden umschalten (1–4)"
                    onClicked: Conference.totalRounds = (Conference.totalRounds % 4) + 1
                }

                MxButton {
                    compact: true
                    variant: "ghost"
                    text: "✕ Schließen"
                    onClicked: confRoot.visible = false
                }
            }

            // Konferenz-Stühle
            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Repeater {
                    model: Conference.seats
                    delegate: MxCard {
                        Layout.fillWidth: true
                        tintRole: index === 0 ? "emerald" : (index === 1 ? "violet" : "amber")
                        padding: 8
                        implicitHeight: seatCol.implicitHeight + 16

                        ColumnLayout {
                            id: seatCol
                            width: parent.width
                            spacing: 3

                            Text {
                                text: modelData.roleTitle
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            Text {
                                text: modelData.modelName
                                color: Design.accent
                                font.family: Design.fontMono
                                font.pixelSize: 10
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            MxButton {
                                compact: true
                                variant: "ghost"
                                text: "Aktives Modell setzen"
                                tooltip: "Diesen Stuhl mit dem aktuell gewählten Hauptmodell besetzen"
                                onClicked: Conference.setSeatModel(index, AiEngine.activeModelId)
                            }
                        }
                    }
                }
            }

            // Leitfrage starten
            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                MxInput {
                    id: topicInput
                    Layout.fillWidth: true
                    placeholderText: "🎯 Leitfrage oder Idee für den runden Tisch eingeben (z. B. neues Kinderbuch-Kapitel oder Architektur-Entscheidung)…"
                    Keys.onReturnPressed: Conference.startConference(topicInput.text)
                }

                MxButton {
                    visible: !Conference.running
                    variant: "primary"
                    iconText: "▶️"
                    text: "Konferenz starten"
                    onClicked: Conference.startConference(topicInput.text)
                }

                MxButton {
                    visible: Conference.running
                    variant: "danger"
                    iconText: "⏹"
                    text: "Stopp"
                    onClicked: Conference.stopConference()
                }
            }

            // Live-Debatten-Bühne
            ListView {
                id: confList
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 8
                model: Conference.transcript
                onCountChanged: Qt.callLater(function() { confList.positionViewAtEnd() })

                delegate: MxCard {
                    width: confList.width
                    tintRole: modelData.isHuman ? "emerald" : "none"
                    surfaceRole: !modelData.isHuman
                    padding: 10
                    implicitHeight: turnCol.implicitHeight + 20

                    ColumnLayout {
                        id: turnCol
                        width: parent.width
                        spacing: 4

                        RowLayout {
                            Layout.fillWidth: true
                            Text {
                                text: modelData.speaker + " · " + modelData.modelName
                                color: Design.accent
                                font.family: Design.fontSans
                                font.pixelSize: 11
                                font.weight: Font.Medium
                                Layout.fillWidth: true
                            }
                            MxButton {
                                compact: true
                                variant: "ghost"
                                iconText: "🔊"
                                tooltip: "Diesen Konferenzbeitrag vorlesen"
                                onClicked: VoiceTig.speakText(modelData.content)
                            }
                        }

                        TextEdit {
                            Layout.fillWidth: true
                            readOnly: true
                            selectByMouse: true
                            textFormat: TextEdit.MarkdownText
                            wrapMode: TextEdit.Wrap
                            text: modelData.content
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                        }
                    }
                }
            }

            // Zwischenruf + DIN-A4-PDF-Export & Canon-Druck
            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                MxInput {
                    id: humanInterject
                    Layout.fillWidth: true
                    placeholderText: SettingsEngine.activeUserIcon + " Eigenen Zwischenruf live an den Tisch geben…"
                    Keys.onReturnPressed: {
                        Conference.injectHumanTurn(SettingsEngine.activeUserIcon + " " + SettingsEngine.activeUserLabel, humanInterject.text)
                        humanInterject.text = ""
                    }
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    text: "Zwischenruf"
                    onClicked: {
                        Conference.injectHumanTurn(SettingsEngine.activeUserIcon + " " + SettingsEngine.activeUserLabel, humanInterject.text)
                        humanInterject.text = ""
                    }
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    iconText: "📄"
                    text: "DIN-A4 PDF"
                    tooltip: "Farbiges DIN-A4-PDF-Protokoll in ~/Matrixel-Heimat/Dokumente speichern"
                    onClicked: {
                        const md = Conference.exportMarkdownTranscript()
                        if (md.length > 20) {
                            const saved = DocExporter.exportDocument("KI-Konferenz " + topicInput.text, md, "pdf", Design.accent.toString())
                            StageCtrl.showOsToast("📄 DIN-A4-PDF gespeichert: " + saved)
                        }
                    }
                }

                MxButton {
                    compact: true
                    variant: "soft"
                    iconText: "🖨️"
                    text: "Drucken"
                    tooltip: "Letztes PDF direkt an den Canon-Farbdrucker senden"
                    onClicked: {
                        if (DocExporter.lastExportPath.length === 0) {
                            DocExporter.exportDocument("KI-Konferenz", Conference.exportMarkdownTranscript(), "pdf", Design.accent.toString())
                        }
                        DocExporter.printDocument(DocExporter.lastExportPath)
                        StageCtrl.showOsToast(DocExporter.lastStatus)
                    }
                }

                MxButton {
                    compact: true
                    variant: "primary"
                    iconText: "💬"
                    text: "In Haupt-Chat"
                    onClicked: {
                        confRoot.transferToChatRequested(Conference.exportMarkdownTranscript())
                        confRoot.visible = false
                    }
                }
            }
        }
    }
}
