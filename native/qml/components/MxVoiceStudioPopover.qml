import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

MxPopover {
    id: voicePop
    preferredWidth: 420
    maxHeight: 520
    desiredContentHeight: studioCol.implicitHeight + 24

    ColumnLayout {
        id: studioCol
        width: parent.width
        spacing: 10

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                text: "🎙️ OS-Stimmen & Stimmproben-Studio"
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 13
                font.weight: Font.Medium
                Layout.fillWidth: true
            }
            MxButton {
                compact: true
                variant: AiEngine.autoReadAloud ? "primary" : "soft"
                label: AiEngine.autoReadAloud ? "🔊 Auto: EIN" : "🔇 Auto: AUS"
                onClicked: AiEngine.autoReadAloud = !AiEngine.autoReadAloud
            }
        }

        Text {
            visible: VoiceTig.voiceStatus.length > 0
            Layout.fillWidth: true
            text: VoiceTig.voiceStatus
            color: Design.accent
            font.family: Design.fontSans
            font.pixelSize: 11
            wrapMode: Text.Wrap
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 5
            Repeater {
                model: VoiceTig.availableVoices
                delegate: Rectangle {
                    readonly property var v: modelData
                    readonly property bool isActive: VoiceTig.activeVoiceId === v.id
                    Layout.fillWidth: true
                    height: 44
                    radius: Design.radiusPanel
                    color: isActive ? Design.selectionBg : Design.surfaceAlt
                    border.width: isActive ? 1.5 : 1
                    border.color: isActive ? Design.accent : Design.borderSubtle

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 9
                        anchors.rightMargin: 7
                        spacing: 7

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 1
                            Text {
                                Layout.fillWidth: true
                                text: (isActive ? "✓ " : "") + v.name + (v.installed ? "" : " · ⬇ Offline-Paket")
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: isActive ? Font.Medium : Font.Normal
                                elide: Text.ElideRight
                            }
                            Text {
                                Layout.fillWidth: true
                                text: (v.quality || "") + (v.description ? (" · " + v.description) : "")
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 10
                                elide: Text.ElideRight
                            }
                        }

                        MxButton {
                            visible: Boolean(v.installed)
                            compact: true
                            variant: "ghost"
                            label: "▶️ Probe"
                            tooltip: "Stimme anhören & auswählen"
                            onClicked: {
                                VoiceTig.activeVoiceId = v.id;
                                VoiceTig.previewVoice(v.id);
                            }
                        }

                        MxButton {
                            visible: !v.installed
                            compact: true
                            variant: "soft"
                            enabled: !VoiceTig.downloadingVoice
                            label: VoiceTig.downloadingVoice ? "⏳…" : "⬇️ Laden"
                            tooltip: "Neuronales Sprachpaket lokal herunterladen (~60 MB)"
                            onClicked: VoiceTig.installVoiceModel(v.id)
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        anchors.rightMargin: 86
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            if (v.installed) {
                                VoiceTig.activeVoiceId = v.id;
                                StageCtrl.showOsToast("🎙️ Aktive Stimme: " + v.name);
                            } else {
                                VoiceTig.installVoiceModel(v.id);
                            }
                        }
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                text: "Sprechtempo: " + VoiceTig.speechRate.toFixed(2) + "×"
                color: Design.textSecondary
                font.family: Design.fontSans
                font.pixelSize: 11
            }
            Repeater {
                model: [
                    { rate: 0.85, label: "0.85×" },
                    { rate: 1.00, label: "1.0×" },
                    { rate: 1.15, label: "1.15×" },
                    { rate: 1.30, label: "1.3×" }
                ]
                delegate: MxButton {
                    compact: true
                    variant: Math.abs(VoiceTig.speechRate - modelData.rate) < 0.04 ? "primary" : "soft"
                    label: modelData.label
                    onClicked: VoiceTig.speechRate = modelData.rate
                }
            }
            Item { Layout.fillWidth: true }
            MxButton {
                visible: VoiceTig.speaking
                compact: true
                variant: "danger"
                label: "⏹ Stopp"
                onClicked: VoiceTig.stopSpeaking()
            }
        }

        Rectangle {
            Layout.fillWidth: true
            height: 1
            color: Design.borderSubtle
        }

        Text {
            text: "📎 Stimmprobe direkt an KI-Anhang übergeben:"
            color: Design.textSecondary
            font.family: Design.fontSans
            font.pixelSize: 11
            font.weight: Font.Medium
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: "soft"
                label: "🔊 TTS → Anhang"
                tooltip: "Erzeugt eine WAV-Stimmprobe der aktuellen Stimme und legt sie in den Chat-Anhang"
                onClicked: {
                    var wav = VoiceTig.synthesizeSampleWav("");
                    if (wav.length > 0) {
                        StageCtrl.showOsToast("📎 TTS-Stimmprobe im Anhang bereit");
                    }
                }
            }

            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: (VoiceTig.recordingClip && VoiceTig.recordingClipSource === "system") ? "danger" : "soft"
                label: (VoiceTig.recordingClip && VoiceTig.recordingClipSource === "system") ? "⏹ Stopp (PC-Ton)" : "🖥️ PC-Ton aufnehmen"
                tooltip: "Schneidet den echten Lautsprecher-Ausgang mit und hängt ihn beim Stoppen als WAV an"
                onClicked: VoiceTig.toggleAudioClipRecording("system")
            }

            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: (VoiceTig.recordingClip && VoiceTig.recordingClipSource !== "system") ? "danger" : "soft"
                label: (VoiceTig.recordingClip && VoiceTig.recordingClipSource !== "system") ? "⏹ Stopp (Mikro)" : "🎙️ Mikro aufnehmen"
                tooltip: "Nimmt deine Stimme über das Mikrofon als WAV-Datei für den KI-Anhang auf"
                onClicked: VoiceTig.toggleAudioClipRecording("mic")
            }
        }
    }
}
