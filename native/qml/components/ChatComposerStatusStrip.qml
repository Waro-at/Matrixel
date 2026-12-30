import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

RowLayout {
    id: stripRoot
    property int draftChars: 0
    property bool hasAttachment: false
    spacing: 6

    function tr(k) { void(I18n.rev); return I18n.t(k); }

    readonly property int draftTok: Math.ceil(draftChars / 3.8) + (hasAttachment ? 420 : 0)
    readonly property int baseSentTok: Math.max(250, MemoryEngine.sentTokensApprox)
    readonly property int totalEstTok: baseSentTok + draftTok

    // 1. UNIVERSELLES OS-OBJEKT MxStripChartPill (hier als 🎒 KI-Rucksack konfiguriert)
    MxStripChartPill {
        id: rucksackChart
        iconShape: "backpack"
        unitSuffix: "Tok."
        openUpwards: true
        limitValue: Math.max(4096, MemoryEngine.activeContextLimit)
        samples: MemoryEngine.turnGraphBars
        currentValue: stripRoot.baseSentTok
        hasPending: stripRoot.draftChars > 0 || stripRoot.hasAttachment
        pendingValue: stripRoot.totalEstTok
        pendingLabel: stripRoot.tr("composer.rucksackDraftShort")
        titleText: stripRoot.tr("composer.rucksackLabel")
        tooltipText: stripRoot.tr("composer.rucksackTip")
        subtitleText: rucksackChart.realSampleCount > 0
                      ? stripRoot.tr("composer.rucksackTurns").replace("{count}", String(rucksackChart.realSampleCount))
                      : stripRoot.tr("composer.rucksackNewChat")
        breakdownRows: [
            {
                label: stripRoot.tr("composer.rucksackConvMem"),
                value: "~" + rucksackChart.formatValue((MemoryEngine.promptXray.windowTokens || 0) + (MemoryEngine.promptXray.blocksTokens || 0)),
                bold: true,
                accent: false
            },
            {
                label: stripRoot.tr("composer.rucksackIndex"),
                value: "~" + rucksackChart.formatValue((MemoryEngine.promptXray.cardsTokens || 0) + (MemoryEngine.promptXray.globalTokens || 0)),
                bold: false,
                accent: false
            },
            {
                label: stripRoot.tr("composer.rucksackDraft"),
                value: "~" + rucksackChart.formatValue(stripRoot.draftTok),
                bold: false,
                accent: false
            },
            {
                label: stripRoot.tr("composer.rucksackMusicians"),
                value: String((Orchester.musicians || []).length),
                bold: true,
                accent: true
            },
            {
                label: stripRoot.tr("composer.rucksackActiveModel"),
                value: AiEngine.activeModelLabel,
                bold: false,
                accent: false
            }
        ]
        onPillOpened: cachePop.close()
    }

    // 2. RECHTE GESCHWISTER-PILLE: ⚡ PROMPT-CACHE-PERLEN & GEDÄCHTNIS-FENSTER
    Rectangle {
        id: pearlsPill
        Layout.preferredHeight: 24
        implicitWidth: pearlsInner.implicitWidth + 16
        radius: Math.min(height * 0.5, Design.radiusChip)
        color: pearlsArea.containsMouse ? Design.activeItemBg : Design.btnSoftBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: cachePop.visible ? Design.accent : Design.btnSoftBorder

        readonly property int litCount: {
            if (!MemoryEngine.cacheWarm || MemoryEngine.cacheRetentionMinutes <= 0) return 0;
            var totalSec = Math.max(1, MemoryEngine.cacheRetentionMinutes * 60);
            return Math.max(1, Math.min(10, Math.ceil((MemoryEngine.cacheSecondsLeft / totalSec) * 10)));
        }

        readonly property string shortClock: {
            var s = Math.max(0, MemoryEngine.cacheSecondsLeft);
            var mm = Math.floor(s / 60);
            var ss = s % 60;
            return String(mm) + ":" + (ss < 10 ? "0" + String(ss) : String(ss));
        }

        RowLayout {
            id: pearlsInner
            anchors.centerIn: parent
            spacing: 5

            Row {
                spacing: 3
                Repeater {
                    model: 10
                    delegate: Rectangle {
                        width: 6
                        height: 6
                        radius: Math.min(3, Design.radiusIndicator)
                        color: index < pearlsPill.litCount
                               ? Design.accent
                               : Design.withAlpha(Design.textMuted, 0.30)
                    }
                }
            }

            Text {
                visible: MemoryEngine.cacheWarm
                text: stripRoot.tr("composer.cachePillWarm").replace("{time}", pearlsPill.shortClock)
                font.family: Design.fontMono
                font.pixelSize: 10
                font.weight: Font.Medium
                color: Design.accent
            }

            Text {
                text: "· " + MemoryEngine.windowSize + " ▾"
                font.family: Design.fontSans
                font.pixelSize: 10
                font.weight: Font.Medium
                color: Design.textPrimary
            }
        }

        MouseArea {
            id: pearlsArea
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: {
                rucksackChart.closePopover();
                cachePop.toggleAbove(pearlsPill);
            }
        }
    }

    MxPopover {
        id: cachePop
        alignRight: true
        preferredWidth: 270
        desiredContentHeight: cacheCol.implicitHeight
        maxHeight: 300

        contentItem: ColumnLayout {
            id: cacheCol
            spacing: 8

            Text {
                text: stripRoot.tr("composer.cachePopoverTitle")
                font.family: Design.fontSans
                font.pixelSize: 12
                font.weight: Font.Medium
                color: Design.textPrimary
            }

            Text {
                text: MemoryEngine.cacheTimerLabel + " · " + MemoryEngine.compressedBlockCount + " " + stripRoot.tr("composer.cacheBlocks")
                font.family: Design.fontMono
                font.pixelSize: 10
                color: Design.accent
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 4
                Repeater {
                    model: [6, 10, 12, 20, 40]
                    delegate: MxButton {
                        compact: true
                        Layout.fillWidth: true
                        variant: MemoryEngine.windowSize === modelData ? "primary" : "soft"
                        text: String(modelData)
                        onClicked: MemoryEngine.windowSize = modelData
                    }
                }
            }

            MxButton {
                Layout.fillWidth: true
                compact: true
                variant: "soft"
                text: stripRoot.tr("composer.cacheOpenInspector")
                onClicked: {
                    cachePop.close();
                    DesktopGrid.spawnCapsule("memory", "KI-Gedächtnis", "🧠", "", false);
                }
            }
        }
    }
}
