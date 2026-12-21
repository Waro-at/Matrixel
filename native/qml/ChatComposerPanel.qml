import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

MxCard {
    id: composerCard
    signal openModelSelectorRequested()
    signal openFilePickerRequested()
    signal openSketchRequested()

    function tr(k) { void(I18n.rev); return I18n.t(k); }
    function ic(k) { void(Design.iconRevision); return Design.icon(k); }

    readonly property bool isNoAiDraftMode: {
        var _rev = AiEngine.catalog.slotRevision;
        void(_rev);
        return AiEngine.catalog.isSlotNoAi("chat.haupt");
    }

    function appendToPrompt(txt) {
        promptArea.text = promptArea.text.length > 0 ? (promptArea.text + "\n" + txt) : txt;
        promptArea.textArea.forceActiveFocus();
    }

    function triggerSend() {
        var clean = promptArea.text.trim();
        if (clean.length === 0 || AiEngine.generating) return;
        promptArea.text = "";
        AiEngine.sendPrompt(clean);
    }

    surfaceRole: true
    padding: 10
    implicitHeight: compCol.implicitHeight + 20

    ColumnLayout {
        id: compCol
        width: parent.width
        spacing: 7

        RowLayout {
            visible: !composerCard.isNoAiDraftMode
            Layout.fillWidth: true
            spacing: 6

            Item { Layout.fillWidth: true }

            ChatComposerStatusStrip {
                draftChars: promptArea.text.length
                hasAttachment: AiEngine.attachedFileLabel.length > 0
            }
        }

        MxCard {
            visible: AiEngine.attachedFileLabel.length > 0
            Layout.fillWidth: true
            tintRole: "emerald"
            padding: 7
            implicitHeight: 36

            RowLayout {
                anchors.fill: parent
                spacing: 8

                Text {
                    text: (AiEngine.attachedIsImage
                           ? (composerCard.ic("os.wallpaper") + " " + composerCard.tr("composer.visionPrefix"))
                           : (composerCard.ic("ui.attach") + " " + composerCard.tr("composer.bagPrefix")))
                          + AiEngine.attachedFileLabel
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 11
                    font.bold: true
                    elide: Text.ElideMiddle
                    Layout.fillWidth: true
                }

                MxButton {
                    compact: true
                    variant: "danger"
                    text: composerCard.ic("os.close")
                    tooltip: composerCard.tr("composer.removeAttachTip")
                    onClicked: AiEngine.clearAttachment()
                }
            }
        }

        MxTextArea {
            id: promptArea
            Layout.fillWidth: true
            placeholderText: composerCard.isNoAiDraftMode
                             ? composerCard.tr("composer.placeholderNoAi")
                             : composerCard.tr("composer.placeholderAi")
            onSubmitPressed: composerCard.triggerSend()
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxButton {
                compact: true; variant: "icon"; iconText: composerCard.ic("ui.attach")
                tooltip: composerCard.tr("composer.attachTip")
                onClicked: composerCard.openFilePickerRequested()
            }

            MxButton {
                compact: true; variant: "icon"; iconText: composerCard.ic("os.atelier")
                tooltip: composerCard.tr("composer.sketchTip")
                onClicked: composerCard.openSketchRequested()
            }

            SprachEingabeKnopf { compact: true }

            MxButton {
                compact: true; variant: "icon"; iconText: composerCard.ic("os.screenshot")
                tooltip: composerCard.tr("composer.screenshotTip")
                onClicked: AiEngine.captureAndAttachScreenshot()
            }

            MxModelSelector {
                id: composerModelSelector
                slotId: "chat.haupt"
                capability: "chat"
                selectorPreset: "chatMain"
                onOpenEnginesSettingsRequested: composerCard.openModelSelectorRequested()
            }

            Item { Layout.fillWidth: true }

            MxButton {
                visible: !composerCard.isNoAiDraftMode && AiEngine.catalog.thinkingLevels.length > 0
                compact: true
                variant: "ghost"
                readonly property var curLvl: {
                    const lvls = AiEngine.catalog.thinkingLevels || [];
                    for (let i = 0; i < lvls.length; ++i) {
                        if (lvls[i].id === AiEngine.thinkingDepth) return lvls[i];
                    }
                    return lvls.length > 0 ? lvls[0] : { id: "medium", iconKey: "thinking.medium", labelKey: "thinking.medium", tipKey: "thinking.mediumTip" };
                }
                iconText: composerCard.ic(curLvl.iconKey)
                text: composerCard.tr(curLvl.labelKey)
                tooltip: composerCard.tr(curLvl.tipKey)
                onClicked: {
                    const lvls = AiEngine.catalog.thinkingLevels || [];
                    if (lvls.length === 0) return;
                    let idx = 0;
                    for (let i = 0; i < lvls.length; ++i) {
                        if (lvls[i].id === AiEngine.thinkingDepth) { idx = i; break; }
                    }
                    AiEngine.thinkingDepth = lvls[(idx + 1) % lvls.length].id;
                }
            }

            MxButton {
                visible: !AiEngine.generating
                variant: composerCard.isNoAiDraftMode ? "soft" : "primary"
                iconText: composerCard.isNoAiDraftMode ? composerCard.ic("os.notes") : composerCard.ic("ui.send")
                text: composerCard.isNoAiDraftMode ? composerCard.tr("composer.note") : composerCard.tr("composer.send")
                tooltip: composerCard.isNoAiDraftMode ? composerCard.tr("composer.noteTip") : composerCard.tr("composer.sendTip")
                onClicked: composerCard.triggerSend()
            }

            MxButton {
                visible: AiEngine.generating
                variant: "danger"
                iconText: composerCard.ic("ui.stop")
                text: composerCard.tr("composer.stop")
                tooltip: composerCard.tr("composer.stopTip")
                onClicked: AiEngine.abortGeneration()
            }
        }


        Rectangle {
            id: nativeAmpelFrame
            visible: !composerCard.isNoAiDraftMode
            Layout.fillWidth: true
            readonly property var ampel: {
                void(SuperDeck.revision);
                return SuperDeck.evaluateThinkingAmpel(promptArea.text.length, AiEngine.attachedFileLabel.length > 0);
            }
            readonly property color frameCol: ampel.color === "red"
                                              ? Qt.rgba(0.94, 0.27, 0.27, 1.0)
                                              : (ampel.color === "yellow" ? Qt.rgba(0.96, 0.62, 0.04, 1.0)
                                                                          : Qt.rgba(0.06, 0.73, 0.51, 1.0))
            implicitHeight: ampelCol.implicitHeight + 14
            radius: Design.radiusCard
            color: Qt.rgba(frameCol.r, frameCol.g, frameCol.b, Design.darkMode ? 0.22 : 0.16)
            border.width: 2
            border.color: Qt.rgba(frameCol.r, frameCol.g, frameCol.b, 0.78)

            ColumnLayout {
                id: ampelCol
                anchors.fill: parent
                anchors.margins: 7
                spacing: 3

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8

                    Rectangle {
                        height: 20
                        width: ampelBadgeTxt.implicitWidth + 14
                        radius: 10
                        color: nativeAmpelFrame.frameCol
                        Text {
                            id: ampelBadgeTxt
                            anchors.centerIn: parent
                            text: nativeAmpelFrame.ampel.badge || ""
                            color: "#ffffff"
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            font.bold: true
                        }
                    }

                    Text {
                        text: nativeAmpelFrame.ampel.nextReason || ""
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.bold: true
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }

                    MxButton {
                        visible: !Boolean(nativeAmpelFrame.ampel.optimal)
                        compact: true
                        variant: "primary"
                        text: "Stufe übernehmen"
                        onClicked: AiEngine.thinkingDepth = nativeAmpelFrame.ampel.targetDepth
                    }
                }

                Text {
                    Layout.fillWidth: true
                    text: "💡 Token-Wächter: " + (nativeAmpelFrame.ampel.saveTip || "")
                    color: Design.textPrimary
                    opacity: 0.88
                    font.family: Design.fontSans
                    font.pixelSize: 10
                    elide: Text.ElideRight
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            Text {
                text: (composerCard.isNoAiDraftMode
                       ? (composerCard.ic("model.noAi") + " " + composerCard.tr("modelSelector.noAiShort"))
                       : AiEngine.activeModelLabel)
                      + " · " + (Orchester.zoellnerEnabled
                                 ? (composerCard.ic("model.shield") + " " + composerCard.tr("composer.zoellnerOn"))
                                 : composerCard.tr("composer.directCloud"))
                      + " · " + AiEngine.statusText
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 10
                elide: Text.ElideRight
                Layout.fillWidth: true
            }

            Text {
                text: composerCard.tr("composer.memBadge") + " (" + MemoryEngine.totalCardsCount + ") · "
                      + composerCard.tr("composer.todoBadge") + " (" + Vault.unlockedTodoCount + ")"
                color: Design.accent
                font.family: Design.fontMono
                font.pixelSize: 10
            }
        }
    }
}
