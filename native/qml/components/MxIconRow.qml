import QtQuick
import QtQuick.Layouts
import Matrixel.Native 1.0

/**
 * Zentrale 1-Reihen-Komponente ("Alle Icons strikt in einer Reihe"):
 *  - Erbt in C++20 von MxIconRowBase (Tremor-Filter, Verweil-Klick, 1D-Überlauf, Fehlklick-Schutz).
 */
MxIconRowBase {
    id: iconRowRoot
    property bool popoverOpen: overflowMenu.visible

    implicitWidth: stripLayout.implicitWidth
    implicitHeight: effectiveBtnHeight

    RowLayout {
        id: stripLayout
        anchors.verticalCenter: parent.verticalCenter
        spacing: iconRowRoot.effectiveSpacing

        Repeater {
            model: iconRowRoot.inlineItems
            delegate: RowLayout {
                id: itemWrap
                required property var modelData
                required property int index
                spacing: iconRowRoot.effectiveSpacing

                readonly property string prevGroup: index > 0
                    ? String(iconRowRoot.inlineItems[index - 1].group || "")
                    : ""
                readonly property string curGroup: String(modelData.group || "")
                readonly property bool isEn: modelData.enabled !== false
                readonly property string actId: String(modelData.act || "")
                readonly property bool hasLabel: !!(modelData.label && String(modelData.label).length > 0)
                readonly property bool hasVector: !hasLabel && !!(modelData.vectorShape && String(modelData.vectorShape).length > 0)
                readonly property bool isDwelling: iconRowRoot.dwellActionId === actId && iconRowRoot.dwellProgress > 0.01

                Rectangle {
                    visible: itemWrap.index > 0 && itemWrap.curGroup !== itemWrap.prevGroup
                    width: 1
                    height: Math.max(10, Math.round(iconRowRoot.effectiveBtnHeight * 0.52))
                    color: Design.divider
                    opacity: 0.55
                }

                Rectangle {
                    id: btnBox
                    width: itemWrap.hasLabel
                           ? Math.max(iconRowRoot.effectiveBtnWidth, lblTxt.implicitWidth + 10)
                           : iconRowRoot.effectiveBtnWidth
                    height: iconRowRoot.effectiveBtnHeight
                    radius: Math.min(height * 0.5, Design.radiusControl)
                    opacity: itemWrap.isEn ? 1.0 : WinCfg.disabledIconOpacity
                    color: (btnMa.containsMouse && itemWrap.isEn)
                           ? (modelData.danger ? Design.dangerBg : Design.activeItemBg)
                           : (modelData.active ? Design.accentSoft : "transparent")
                    border.width: (iconRowRoot.focusedIndex === itemWrap.index || itemWrap.isDwelling) ? 1.5 : 0
                    border.color: Design.accent

                    MxVectorIcon {
                        visible: itemWrap.hasVector
                        anchors.centerIn: parent
                        width: Math.round(parent.height * 0.68)
                        height: Math.round(parent.height * 0.68)
                        shape: String(modelData.vectorShape || "spark")
                        strokeColor: (btnMa.containsMouse && itemWrap.isEn && modelData.danger)
                                     ? Design.dangerFg
                                     : (modelData.active ? Design.accent : Design.textPrimary)
                        lineWidth: modelData.active ? 1.7 : 1.45
                    }

                    Text {
                        id: lblTxt
                        visible: !itemWrap.hasVector
                        anchors.centerIn: parent
                        text: itemWrap.hasLabel ? String(modelData.label) : Design.icon(modelData.iconKey || "")
                        color: (btnMa.containsMouse && itemWrap.isEn && modelData.danger)
                               ? Design.dangerFg
                               : (modelData.active ? Design.accent : Design.textPrimary)
                        font.family: Design.fontSans
                        font.pixelSize: Math.max(14, Math.round(parent.height * 0.60))
                        font.weight: modelData.active ? Font.DemiBold : Font.Medium
                    }

                    // Sanfter Verweil-Klick-Fortschrittsbalken unten in der Pille (Augen-/Kopfmaus-Steuerung)
                    Rectangle {
                        visible: itemWrap.isDwelling
                        anchors.bottom: parent.bottom
                        anchors.left: parent.left
                        height: 2.5
                        width: parent.width * iconRowRoot.dwellProgress
                        radius: Math.min(1.5, Design.radiusTrack)
                        color: Design.emerald
                    }

                    MouseArea {
                        id: btnMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: itemWrap.isEn ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                        onClicked: {
                            if (itemWrap.isEn) iconRowRoot.triggerAction(itemWrap.actId);
                        }
                        onContainsMouseChanged: {
                            const tk = String(modelData.tipKey || "");
                            if (containsMouse) {
                                iconRowRoot.beginHoverAction(itemWrap.actId, itemWrap.isEn);
                                if (tk.length > 0) {
                                    const g = btnMa.mapToGlobal(width * 0.5, height + 4);
                                    Design.showGlobalTooltip(I18n.t(tk), g.x, g.y);
                                }
                            } else {
                                iconRowRoot.endHoverAction(itemWrap.actId);
                                Design.hideGlobalTooltip();
                            }
                        }
                    }
                }
            }
        }

        Rectangle {
            id: moreBtn
            visible: iconRowRoot.overflowItems.length > 0
            width: iconRowRoot.effectiveBtnWidth
            height: iconRowRoot.effectiveBtnHeight
            radius: Math.min(height * 0.5, Design.radiusControl)
            color: (moreMa.containsMouse || overflowMenu.visible) ? Design.activeItemBg : "transparent"

            MxVectorIcon {
                anchors.centerIn: parent
                width: Math.round(parent.height * 0.68)
                height: Math.round(parent.height * 0.68)
                shape: "winMore"
                strokeColor: Design.textPrimary
            }

            MouseArea {
                id: moreMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                    if (overflowMenu.visible) overflowMenu.close();
                    else overflowMenu.openBelow(moreBtn, 0, 5);
                }
            }
        }
    }

    MxPopover {
        id: overflowMenu
        preferredWidth: 224
        padding: 6

        ColumnLayout {
            width: parent.width
            spacing: 3

            Repeater {
                model: iconRowRoot.overflowItems
                delegate: Rectangle {
                    id: ovRow
                    required property var modelData
                    readonly property bool isEn: modelData.enabled !== false
                    readonly property bool hasVec: !!(modelData.vectorShape && String(modelData.vectorShape).length > 0)
                    Layout.fillWidth: true
                    height: Math.max(30, iconRowRoot.effectiveBtnHeight + 8)
                    radius: Design.radiusTable
                    opacity: isEn ? 1.0 : WinCfg.disabledIconOpacity
                    color: (ovMa.containsMouse && isEn)
                           ? (modelData.danger ? Design.dangerBg : Design.accentSoft)
                           : (modelData.active ? Design.activeItemBg : "transparent")

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 9; anchors.rightMargin: 9
                        spacing: 9

                        MxVectorIcon {
                            visible: ovRow.hasVec
                            width: 21; height: 21
                            shape: String(ovRow.modelData.vectorShape || "spark")
                            strokeColor: ovRow.modelData.danger ? Design.dangerFg : (ovRow.modelData.active ? Design.accent : Design.textPrimary)
                        }

                        Text {
                            visible: !ovRow.hasVec
                            text: ovRow.modelData.label && String(ovRow.modelData.label).length > 0
                                  ? String(ovRow.modelData.label)
                                  : Design.icon(ovRow.modelData.iconKey || "")
                            color: ovRow.modelData.danger ? Design.dangerFg : (ovRow.modelData.active ? Design.accent : Design.textPrimary)
                            font.pixelSize: 18
                        }

                        Text {
                            Layout.fillWidth: true
                            text: ovRow.modelData.tipKey ? I18n.t(ovRow.modelData.tipKey) : String(ovRow.modelData.label || ovRow.modelData.act)
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            elide: Text.ElideRight
                        }
                    }

                    MouseArea {
                        id: ovMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: ovRow.isEn ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                        onClicked: {
                            if (!ovRow.isEn) return;
                            const act = String(ovRow.modelData.act || "");
                            overflowMenu.close();
                            iconRowRoot.triggerAction(act);
                        }
                    }
                }
            }
        }
    }
}
