import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0

/**
 * EINZIGES LAUFBAND-DIAGRAMM-OBJEKT DES BETRIEBSSYSTEMS — ERBT DIREKT VON MxStripChartBase!
 * Einsetzbar überall im KI-OS: KI-Rucksack, GPU/VRAM-Monitor, CPU/RAM-Takt, Orchester-Latenz & Mini-SDK.
 */
MxStripChartBase {
    id: chartRoot
    property bool openUpwards: true
    property real popoverWidth: 316
    signal pillOpened()

    implicitWidth: pillFrame.implicitWidth
    implicitHeight: 24

    function tr(k) { void(I18n.rev); return I18n.t(k); }

    function closePopover() {
        detailPop.close();
    }

    function resolveRoleColor(role, isLatest) {
        if (role === "empty") return Design.withAlpha(Design.textMuted, 0.28);
        if (role === "crit") return Design.dangerFg;
        if (role === "warn") return Design.warningFg;
        if (role === "pending") return Design.starColor;
        if (isLatest) return Design.accent;
        return Design.withAlpha(Design.accent, 0.72);
    }

    Rectangle {
        id: pillFrame
        anchors.fill: parent
        implicitWidth: pillRow.implicitWidth + 16
        implicitHeight: 24
        radius: Math.min(height * 0.5, Design.radiusChip)
        color: pillMouse.containsMouse ? Design.activeItemBg : Design.btnSoftBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: detailPop.visible ? Design.accent : Design.btnSoftBorder

        RowLayout {
            id: pillRow
            anchors.centerIn: parent
            spacing: 6

            MxVectorIcon {
                width: 20
                height: 20
                shape: chartRoot.iconShape
                strokeColor: chartRoot.severityLevel === "crit"
                             ? Design.dangerFg
                             : (chartRoot.severityLevel === "warn" ? Design.warningFg : Design.accent)
            }

            Item {
                Layout.preferredWidth: chartRoot.miniSlots * 3 + Math.max(0, chartRoot.miniSlots - 1) * 2
                Layout.preferredHeight: chartRoot.miniTrackHeightPx + 1

                Rectangle {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    height: 1
                    color: Design.withAlpha(Design.textMuted, 0.28)
                }

                Row {
                    anchors.bottom: parent.bottom
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 2

                    Repeater {
                        model: chartRoot.miniTrackBars
                        delegate: Rectangle {
                            width: 3
                            height: modelData.heightPx
                            radius: Math.min(1, Design.radiusTrack)
                            anchors.bottom: parent.bottom
                            color: chartRoot.resolveRoleColor(modelData.role, modelData.isLatest)

                            Behavior on height {
                                NumberAnimation { duration: 140; easing.type: Easing.OutCubic }
                            }
                        }
                    }
                }
            }

            Text {
                text: chartRoot.percentBadge + "%"
                font.family: Design.fontMono
                font.pixelSize: 10
                font.weight: Font.Medium
                color: chartRoot.severityLevel === "crit"
                       ? Design.dangerFg
                       : (chartRoot.severityLevel === "warn" ? Design.warningFg : Design.textPrimary)
            }
        }

        MouseArea {
            id: pillMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onEntered: {
                if (chartRoot.tooltipText.length === 0) return;
                var gp = pillFrame.mapToGlobal(pillFrame.width * 0.5, 0);
                Design.showGlobalTooltip(
                    chartRoot.tooltipText + " (~" + chartRoot.formattedCurrent + " / "
                    + chartRoot.formattedLimit + " " + chartRoot.unitSuffix + ")",
                    gp.x, gp.y - 6
                );
            }
            onExited: Design.hideGlobalTooltip()
            onClicked: {
                Design.hideGlobalTooltip();
                if (!detailPop.visible) chartRoot.pillOpened();
                if (chartRoot.openUpwards) detailPop.toggleAbove(pillFrame);
                else detailPop.toggleBelow(pillFrame);
            }
        }
    }

    MxPopover {
        id: detailPop
        alignRight: true
        preferredWidth: chartRoot.popoverWidth
        maxHeight: 400

        ColumnLayout {
            id: popCol
            width: parent ? parent.width : (chartRoot.popoverWidth - 20)
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                MxVectorIcon { width: 21; height: 21; shape: chartRoot.iconShape; strokeColor: Design.accent }
                Text {
                    text: chartRoot.titleText
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.weight: Font.Medium
                    color: Design.textPrimary
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                }
                Text {
                    text: "~" + chartRoot.formattedCurrent + " / " + chartRoot.formattedLimit + " " + chartRoot.unitSuffix
                    font.family: Design.fontMono
                    font.pixelSize: 11
                    color: Design.textMuted
                }
            }

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: chartRoot.detailTrackHeightPx + 44
                radius: Design.radiusPanel
                color: Design.withAlpha(Design.surface, 0.65)
                border.width: 1
                border.color: Design.divider

                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 8
                    spacing: 4

                    RowLayout {
                        Layout.fillWidth: true
                        Text {
                            text: chartRoot.tr("stripChart.olderNewer").replace("{peak}", chartRoot.formattedPeak)
                            font.family: Design.fontMono
                            font.pixelSize: 10
                            color: Design.textMuted
                            Layout.fillWidth: true
                        }
                        Text {
                            text: "Max " + chartRoot.formattedLimit
                            font.family: Design.fontMono
                            font.pixelSize: 10
                            color: Design.textMuted
                        }
                    }

                    Item {
                        Layout.fillWidth: true
                        Layout.preferredHeight: chartRoot.detailTrackHeightPx + 2

                        Rectangle {
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.bottom: parent.bottom
                            height: 1
                            color: Design.divider
                        }

                        Row {
                            anchors.right: parent.right
                            anchors.bottom: parent.bottom
                            spacing: 3

                            Repeater {
                                model: chartRoot.detailTrackBars
                                delegate: Rectangle {
                                    readonly property int barCnt: Math.max(1, chartRoot.detailTrackBars.length)
                                    width: Math.max(4, Math.min(10, Math.floor((276 - barCnt * 3) / barCnt)))
                                    height: modelData.heightPx
                                    radius: Math.min(2, Design.radiusTrack)
                                    anchors.bottom: parent.bottom
                                    color: chartRoot.resolveRoleColor(modelData.role, modelData.isLatest)
                                }
                            }
                        }
                    }

                    RowLayout {
                        Layout.fillWidth: true
                        Text {
                            text: chartRoot.subtitleText
                            font.family: Design.fontMono
                            font.pixelSize: 10
                            color: Design.textMuted
                            Layout.fillWidth: true
                            elide: Text.ElideRight
                        }
                        Text {
                            text: chartRoot.tr("stripChart.occupied").replace("{pct}", chartRoot.percentBadge)
                            font.family: Design.fontMono
                            font.pixelSize: 10
                            font.weight: Font.Medium
                            color: Design.accent
                        }
                    }
                }
            }

            ColumnLayout {
                visible: chartRoot.breakdownRows.length > 0
                Layout.fillWidth: true
                spacing: 4

                Repeater {
                    model: chartRoot.breakdownRows
                    delegate: RowLayout {
                        Layout.fillWidth: true
                        spacing: 8
                        Text {
                            text: modelData.label || ""
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            color: Design.textMuted
                            Layout.fillWidth: true
                            elide: Text.ElideRight
                        }
                        Text {
                            text: modelData.value || ""
                            font.family: Design.fontMono
                            font.pixelSize: 11
                            font.weight: (Boolean(modelData.bold)) ? Font.Medium : Font.Normal
                            color: modelData.accent ? Design.accent : Design.textPrimary
                            elide: Text.ElideMiddle
                            Layout.maximumWidth: 165
                        }
                    }
                }
            }
        }
    }
}
