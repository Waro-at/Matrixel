import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: stage
    spacing: 14
    signal requestModelPicker(string titleText, string currentModel, bool localOnly, var callbackFn)

    property string pullInput: "qwen2.5-coder:7b"
    property bool fullMasterView: true
    property bool showRawStimmbuch: false
    property string rawJsonDraft: OrchesterKatalog.stimmbuchJson

    Connections {
        target: OrchesterKatalog
        function onStimmbuchChanged() {
            if (!stage.showRawStimmbuch) stage.rawJsonDraft = OrchesterKatalog.stimmbuchJson;
        }
    }

    // 0. DER THRON DES OBER-DIRIGENTEN & ANSICHTS-UMSCHALTER (Volle Schaltzentrale vs. Eingeschränkt)
    MxCard {
        Layout.fillWidth: true
        tintRole: "violet"
        ColumnLayout {
            width: parent.width
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    text: "👑 Der Ober-Dirigent & KI-Schaltzentrale"
                    color: Design.text
                    font.pixelSize: 15
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                    wrapMode: Text.WordWrap
                }
                MxButton {
                    compact: true
                    variant: stage.fullMasterView ? "primary" : "soft"
                    label: "🎛️ Volle Schaltzentrale (Alles)"
                    tooltip: "Zeigt sämtliche Berufe, alle 28 Einzelstationen, Stimmbuch & Autonomie-Regeln"
                    onClicked: stage.fullMasterView = true
                }
                MxButton {
                    compact: true
                    variant: !stage.fullMasterView ? "primary" : "soft"
                    label: "🌿 Eingeschränkte Sicht"
                    tooltip: "Ruhige 3-Karten-Übersicht für Alltag, Familie & Einsteiger"
                    onClicked: stage.fullMasterView = false
                }
            }

            Text {
                text: "Der Dirigent thront oben links über dem gesamten Matrixel-OS. Alle Fenster ohne feste Sonderwahl zeigen automatisch ‚🎻 Dirigent wählt aus‘ und folgen ihm – oder lassen sich lokal im jeweiligen Fenster überschreiben."
                color: Design.textMuted
                font.pixelSize: 12
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 10
                Text {
                    text: "Ober-Dirigent (Haus-Chef):"
                    color: Design.text
                    font.pixelSize: 13
                    font.weight: Font.Medium
                }
                MxModelSelector {
                    slotId: "os.dirigent"
                    capability: "chat"
                    selectorPreset: "topDirigent"
                }
                Item { Layout.fillWidth: true }
            }
        }
    }

    // 1. KI-Hardware-Begleiter-Banner & Ollama-Pull
    MxCard {
        Layout.fillWidth: true
        tintRole: "emerald"
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                spacing: 10
                Text {
                    text: "🎻 KI-Hardware-Begleiter & 0-€-Orchester"
                    color: Design.text
                    font.pixelSize: 15
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }
                MxButton {
                    label: "✨ Optimal besetzen"
                    variant: "primary"
                    tooltip: "Weist allen Berufen intelligent vorhandene lokale & aktive Modelle zu"
                    onClicked: OrchesterKatalog.autoAssignOptimal()
                }
            }
            Text {
                text: OrchesterKatalog.hardwareSummary
                color: Design.textMuted
                font.pixelSize: 12
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxInput {
                    Layout.fillWidth: true
                    placeholderText: "Lokales Ollama-Modell installieren (z. B. qwen2.5-coder:14b, llama3.2:3b)…"
                    text: stage.pullInput
                    onTextEdited: stage.pullInput = text
                }
                MxButton {
                    label: OrchesterKatalog.pullRunning ? ("⏳ Lädt " + OrchesterKatalog.pullPercent + "%") : "⬇️ ollama pull"
                    variant: OrchesterKatalog.pullRunning ? "warning" : "soft"
                    onClicked: {
                        if (OrchesterKatalog.pullRunning) OrchesterKatalog.cancelOllamaPull();
                        else if (stage.pullInput.trim().length > 0) OrchesterKatalog.startOllamaPull(stage.pullInput.trim());
                    }
                }
            }
            Text {
                visible: OrchesterKatalog.pullStatusText.length > 0
                text: OrchesterKatalog.pullStatusText
                color: Design.accent
                font.pixelSize: 11
                Layout.fillWidth: true
                elide: Text.ElideRight
            }
        }
    }

    // 2. Die 8 Hauptberufe
    MxCard {
        visible: stage.fullMasterView
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            Text {
                text: "🎩 Die 8 KI-Hauptberufe (Wohnzimmer & Cockpit)"
                color: Design.text
                font.pixelSize: 14
                font.weight: Font.Medium
            }

            Repeater {
                model: OrchesterKatalog.hauptberufe
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: hbCol.implicitHeight + 16
                    radius: Design.radiusInput
                    color: Design.bg
                    border.width: 1
                    border.color: modelData.forceLocalOnly ? Design.successFg : Design.border

                    ColumnLayout {
                        id: hbCol
                        anchors.fill: parent
                        anchors.margins: 8
                        spacing: 4

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8
                            Text { text: modelData.icon; font.pixelSize: 18 }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 1
                                RowLayout {
                                    spacing: 6
                                    Text { text: modelData.title; color: Design.text; font.pixelSize: 13; font.weight: Font.Medium }
                                    Text {
                                        visible: modelData.forceLocalOnly
                                        text: "🛡️ Zwingend 100 % lokal (0 Cloud!)"
                                        color: Design.successFg
                                        font.pixelSize: 10
                                        font.weight: Font.Medium
                                    }
                                }
                                Text { text: modelData.desc; color: Design.textMuted; font.pixelSize: 11; wrapMode: Text.WordWrap; Layout.fillWidth: true }
                            }
                            MxButton {
                                label: "🧭 " + modelData.effectiveModelLabel
                                variant: "primary"
                                onClicked: {
                                    var pid = modelData.id;
                                    stage.requestModelPicker(
                                        modelData.icon + " " + modelData.title,
                                        modelData.effectiveModelId,
                                        modelData.forceLocalOnly,
                                        function(chosenId) { OrchesterKatalog.assignPultModel(pid, chosenId); }
                                    );
                                }
                            }
                            MxButton {
                                label: (OrchesterKatalog.soundcheckBusy && OrchesterKatalog.soundcheckTargetId === modelData.id) ? "⏳…" : "🔊 3s-Test"
                                variant: "soft"
                                tooltip: "Sendet einen echten Live-Probesatz an dieses Pult und misst die Antwortzeit"
                                onClicked: OrchesterKatalog.runSoundcheck(modelData.id, modelData.id === "hb.stimme")
                            }
                        }

                        Text {
                            visible: (modelData.soundcheckResult || "").length > 0
                            text: modelData.soundcheckResult || ""
                            color: Design.accent
                            font.pixelSize: 11
                            wrapMode: Text.WordWrap
                            Layout.fillWidth: true
                        }
                    }
                }
            }
        }
    }

    // 3. Die 28 Einzel-Stationen (NUR im 🎛️ Cockpit-Modus!)
    MxCard {
        visible: stage.fullMasterView
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    text: "🎛️ Die 28 Einzel-Stationen (Cockpit-Feinabstimmung mit Vererbung)"
                    color: Design.text
                    font.pixelSize: 14
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }
                MxInput {
                    Layout.preferredWidth: 220
                    placeholderText: "🔍 Station filtern…"
                    text: OrchesterKatalog.stationSearch
                    onTextEdited: OrchesterKatalog.stationSearch = text
                }
            }

            Repeater {
                model: OrchesterKatalog.filteredStationen
                delegate: Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: stCol.implicitHeight + 12
                    radius: Design.radiusInput
                    color: Design.bg
                    border.width: 1
                    border.color: modelData.hasOverride ? Design.accent : Design.border

                    ColumnLayout {
                        id: stCol
                        anchors.fill: parent
                        anchors.margins: 6
                        spacing: 3
                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8
                            Text { text: modelData.icon; font.pixelSize: 15 }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 1
                                Text {
                                    text: modelData.title + " (" + modelData.id + ")"
                                    color: Design.text
                                    font.pixelSize: 12
                                    font.weight: Font.Medium
                                }
                                Text {
                                    text: modelData.desc
                                    color: Design.textMuted
                                    font.pixelSize: 10
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }
                            }
                            MxButton {
                                compact: true
                                variant: modelData.hasOverride ? "primary" : "soft"
                                label: (modelData.hasOverride ? "🎯 Eigen: " : "↳ Erbt: ") + modelData.effectiveModelLabel
                                onClicked: {
                                    var sid = modelData.id;
                                    stage.requestModelPicker(
                                        modelData.icon + " " + modelData.title,
                                        modelData.effectiveModelId,
                                        modelData.forceLocalOnly,
                                        function(chosenId) { OrchesterKatalog.assignPultModel(sid, chosenId); }
                                    );
                                }
                            }
                            MxButton {
                                visible: modelData.hasOverride
                                compact: true
                                variant: "ghost"
                                label: "↺ Erben"
                                onClicked: OrchesterKatalog.resetStationToParent(modelData.id)
                            }
                            MxButton {
                                compact: true
                                variant: "soft"
                                label: "🔊"
                                onClicked: OrchesterKatalog.runSoundcheck(modelData.id, false)
                            }
                        }
                        Text {
                            visible: (modelData.soundcheckResult || "").length > 0
                            text: modelData.soundcheckResult || ""
                            color: Design.accent
                            font.pixelSize: 10
                            wrapMode: Text.WordWrap
                            Layout.fillWidth: true
                        }
                    }
                }
            }
        }
    }

    // 4. Linux KI-Stimmbuch (~/.local/share/matrixel/system/ki-stimmbuch.json)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 8
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    text: "🎼 Linux KI-Stimmbuch (Prompts, Temperaturen & Hot-Reload)"
                    color: Design.text
                    font.pixelSize: 14
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }
                MxButton {
                    compact: true
                    label: stage.showRawStimmbuch ? "📋 Rollen-Liste" : "📝 Voll-JSON bearbeiten"
                    onClicked: {
                        stage.rawJsonDraft = OrchesterKatalog.stimmbuchJson;
                        stage.showRawStimmbuch = !stage.showRawStimmbuch;
                    }
                }
                MxButton {
                    compact: true
                    label: "🔄 Neu laden"
                    onClicked: OrchesterKatalog.reloadStimmbuch()
                }
                MxButton {
                    compact: true
                    variant: "warning"
                    label: "↺ Werksvorlage"
                    onClicked: OrchesterKatalog.resetStimmbuchToDefault()
                }
            }
            Text {
                text: "Pfad (0600): " + OrchesterKatalog.stimmbuchPath + " · " + OrchesterKatalog.stimmbuchStatus
                color: Design.textMuted
                font.pixelSize: 11
                elide: Text.ElideMiddle
                Layout.fillWidth: true
            }

            ColumnLayout {
                visible: !stage.showRawStimmbuch
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: OrchesterKatalog.stimmbuchRoles
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: 68
                        radius: Design.radiusInput
                        color: Design.bg
                        border.width: 1
                        border.color: Design.border
                        RowLayout {
                            anchors.fill: parent
                            anchors.margins: 8
                            spacing: 8
                            ColumnLayout {
                                Layout.preferredWidth: 160
                                Text { text: modelData.label || modelData.key; color: Design.text; font.pixelSize: 12; font.weight: Font.Medium; elide: Text.ElideRight; Layout.fillWidth: true }
                                Text { text: "Temp: " + Number(modelData.temperature || 0.3).toFixed(2); color: Design.accent; font.pixelSize: 10 }
                            }
                            MxInput {
                                id: rolePromptField
                                Layout.fillWidth: true
                                text: modelData.systemPrompt || ""
                                placeholderText: "Rollen-Systemprompt…"
                            }
                            MxButton {
                                compact: true
                                variant: "primary"
                                label: "💾"
                                onClicked: OrchesterKatalog.updateStimmbuchRole(modelData.key, rolePromptField.text, Number(modelData.temperature || 0.3))
                            }
                        }
                    }
                }
            }

            ColumnLayout {
                visible: stage.showRawStimmbuch
                Layout.fillWidth: true
                spacing: 6
                TextArea {
                    id: rawEditor
                    Layout.fillWidth: true
                    Layout.preferredHeight: 220
                    text: stage.rawJsonDraft
                    color: Design.inputFg
                    font.family: Design.fontMono
                    font.pixelSize: 11
                    wrapMode: TextEdit.Wrap
                    background: Rectangle {
                        radius: Design.radiusInput
                        color: Design.inputBg
                        border.width: 1
                        border.color: Design.inputBorder
                    }
                }
                RowLayout {
                    Item { Layout.fillWidth: true }
                    MxButton {
                        variant: "primary"
                        label: "💾 Stimmbuch-JSON prüfen & speichern (0600)"
                        onClicked: OrchesterKatalog.saveStimmbuchJson(rawEditor.text)
                    }
                }
            }
        }
    }
}
