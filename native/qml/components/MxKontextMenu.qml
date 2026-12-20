import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

/**
 * EINZIGES KONTEXTMENÜ DES BETRIEBSSYSTEMS — ERBT DIREKT VON MxPopover!
 * Jedes Item unterstützt: { actionId/id, label, icon, visible?, enabled?, disabledTip?, danger?, separatorAfter? }
 */
MxPopover {
    id: ctxPopup
    property var menuItems: []
    property alias entries: ctxPopup.menuItems
    property Item anchorSpace: parent

    signal triggered(string actionId)
    signal actionTriggered(string actionId)

    preferredWidth: 268
    maxHeight: 440
    desiredContentHeight: menuCol.implicitHeight + 4

    readonly property var visibleItems: {
        var src = ctxPopup.menuItems || [];
        var out = [];
        for (var i = 0; i < src.length; ++i) {
            if (src[i] && src[i].visible !== false) out.push(src[i]);
        }
        return out;
    }

    function openAt(px, py, items) {
        if (items !== undefined && items !== null) {
            ctxPopup.menuItems = items;
        }
        var host = Overlay.overlay;
        if (host && ctxPopup.anchorSpace && ctxPopup.anchorSpace !== host) {
            var mapped = ctxPopup.anchorSpace.mapToItem(host, px, py);
            ctxPopup.openOverlayClamped(mapped.x, mapped.y);
        } else {
            ctxPopup.openOverlayClamped(px, py);
        }
    }

    contentItem: Column {
        id: menuCol
        width: ctxPopup.availableWidth
        spacing: 2

        Repeater {
            model: ctxPopup.visibleItems
            delegate: Column {
                width: menuCol.width
                spacing: 2
                readonly property bool itemEnabled: modelData.enabled !== undefined ? Boolean(modelData.enabled) : true
                readonly property bool isDanger: modelData.danger === true

                Rectangle {
                    width: parent.width
                    height: 30
                    radius: Math.max(0, Design.menuRadius - 4)
                    opacity: itemEnabled ? 1.0 : WinCfg.disabledIconOpacity
                    color: (itemEnabled && itemMouse.containsMouse)
                           ? (isDanger ? Design.dangerBg : Design.selectionBg)
                           : "transparent"

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 10
                        anchors.rightMargin: 10
                        spacing: 8

                        Text {
                            visible: (modelData.icon || "").length > 0
                            text: modelData.icon || ""
                            font.pixelSize: 13
                        }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.label || ""
                            color: !itemEnabled
                                   ? Design.textMuted
                                   : (isDanger ? Design.dangerFg : Design.textPrimary)
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.bold: itemEnabled && itemMouse.containsMouse
                            elide: Text.ElideRight
                        }
                    }

                    MouseArea {
                        id: itemMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: itemEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                        onClicked: {
                            if (!itemEnabled) return;
                            var act = modelData.actionId || modelData.id || "";
                            ctxPopup.close();
                            ctxPopup.triggered(act);
                            ctxPopup.actionTriggered(act);
                        }
                    }

                    ToolTip.visible: itemMouse.containsMouse && ((modelData.disabledTip || "").length > 0 || (modelData.tooltip || "").length > 0)
                    ToolTip.delay: WinCfg.tooltipDelayMs
                    ToolTip.text: !itemEnabled && (modelData.disabledTip || "").length > 0
                                  ? modelData.disabledTip
                                  : (modelData.tooltip || "")
                }

                Rectangle {
                    visible: modelData.separatorAfter === true
                    width: parent.width - 12
                    anchors.horizontalCenter: parent.horizontalCenter
                    height: 1
                    color: Design.divider
                }
            }
        }
    }
}
