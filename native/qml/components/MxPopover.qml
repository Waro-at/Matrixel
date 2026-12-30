import QtQuick
import QtQuick.Controls
import QtQuick.Window

Popup {
    id: pop
    property real preferredWidth: 410
    property real maxHeight: 500
    property real anchorGap: 6
    property bool alignRight: false
    property real desiredContentHeight: 360

    padding: 10
    modal: false
    focus: true
    clip: true
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    function ensureOverlayHost(refItem) {
        var host = null;
        if (refItem && refItem.Window && refItem.Window.window && refItem.Window.window.contentItem) {
            host = refItem.Window.window.contentItem;
        } else if (Overlay.overlay) {
            host = Overlay.overlay;
        }
        if (host && pop.parent !== host) {
            pop.parent = host;
        }
        if (pop.contentItem) {
            pop.contentItem.clip = true;
        }
        return host || pop.parent;
    }

    function effectiveTargetHeight() {
        var contentH = pop.desiredContentHeight;
        if (pop.contentItem && pop.contentItem.implicitHeight > contentH) {
            contentH = pop.contentItem.implicitHeight;
        }
        return Math.min(pop.maxHeight, contentH + pop.topPadding + pop.bottomPadding);
    }

    function syncHeightWhileOpen() {
        if (!pop.visible) return;
        var host = pop.parent;
        var h = Math.max(44, effectiveTargetHeight());
        if (host && host.height > 40) {
            pop.height = Math.min(h, host.height - 16);
            if (pop.y + pop.height > host.height - 8) {
                pop.y = Math.max(8, host.height - pop.height - 8);
            }
        } else {
            pop.height = h;
        }
    }

    onDesiredContentHeightChanged: Qt.callLater(syncHeightWhileOpen)

    onAboutToShow: {
        if (pop.contentItem) pop.contentItem.clip = true;
        Qt.callLater(syncHeightWhileOpen);
    }

    function openBelow(targetItem) {
        var host = ensureOverlayHost(targetItem);
        if (host && targetItem) {
            var pt = targetItem.mapToItem(host, 0, 0);
            var w = Math.max(220, Math.min(pop.preferredWidth, host.width - 16));
            pop.width = w;

            var px = pop.alignRight ? (pt.x + targetItem.width - w) : pt.x;
            pop.x = Math.max(8, Math.min(px, host.width - w - 8));

            var targetH = effectiveTargetHeight();
            var spaceBelow = host.height - (pt.y + targetItem.height + pop.anchorGap) - 8;
            var spaceAbove = pt.y - pop.anchorGap - 8;

            if (spaceBelow < Math.min(260, targetH) && spaceAbove > spaceBelow) {
                pop.height = Math.max(140, Math.min(targetH, spaceAbove));
                pop.y = Math.max(8, pt.y - pop.height - pop.anchorGap);
            } else {
                pop.height = Math.max(140, Math.min(targetH, spaceBelow));
                pop.y = pt.y + targetItem.height + pop.anchorGap;
            }
        }
        if (pop.parent) pop.open();
    }

    function toggleBelow(targetItem) {
        if (pop.visible) pop.close();
        else pop.openBelow(targetItem);
    }

    function toggle(targetItem) {
        pop.toggleBelow(targetItem);
    }

    function openAbove(targetItem) {
        var host = ensureOverlayHost(targetItem);
        if (host && targetItem) {
            var pt = targetItem.mapToItem(host, 0, 0);
            var w = Math.max(220, Math.min(pop.preferredWidth, host.width - 16));
            pop.width = w;

            var px = pop.alignRight ? (pt.x + targetItem.width - w) : pt.x;
            pop.x = Math.max(8, Math.min(px, host.width - w - 8));

            var targetH = effectiveTargetHeight();
            var spaceAbove = pt.y - pop.anchorGap - 8;
            var spaceBelow = host.height - (pt.y + targetItem.height + pop.anchorGap) - 8;

            if (spaceAbove >= 160 || spaceAbove >= spaceBelow) {
                pop.height = Math.max(140, Math.min(targetH, spaceAbove));
                pop.y = Math.max(8, pt.y - pop.height - pop.anchorGap);
            } else {
                pop.height = Math.max(140, Math.min(targetH, spaceBelow));
                pop.y = pt.y + targetItem.height + pop.anchorGap;
            }
        }
        if (pop.parent) pop.open();
    }

    function toggleAbove(targetItem) {
        if (pop.visible) pop.close();
        else pop.openAbove(targetItem);
    }

    function openAtPoint(sourceItem, localX, localY) {
        var host = ensureOverlayHost(sourceItem);
        if (host && sourceItem) {
            var pt = sourceItem.mapToItem(host, localX, localY);
            var w = Math.max(240, Math.min(pop.preferredWidth, host.width - 16));
            var h = Math.max(150, effectiveTargetHeight());
            pop.width = w;
            pop.height = Math.min(h, host.height - 16);
            pop.x = Math.max(8, Math.min(pt.x, host.width - w - 8));
            pop.y = Math.max(8, Math.min(pt.y, host.height - pop.height - 8));
        }
        if (pop.parent) pop.open();
    }

    function openOverlayClamped(ox, oy) {
        var host = Overlay.overlay || pop.parent;
        if (host && pop.parent !== host) pop.parent = host;
        var w = pop.preferredWidth;
        var h = Math.max(44, effectiveTargetHeight());
        pop.width = w;
        if (host) {
            pop.height = Math.min(h, host.height - 16);
            pop.x = Math.max(8, Math.min(ox, host.width - w - 8));
            pop.y = Math.max(8, Math.min(oy, host.height - pop.height - 8));
        } else {
            pop.height = h;
            pop.x = ox;
            pop.y = oy;
        }
        if (pop.parent) pop.open();
    }

    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0.0; to: 1.0; duration: Math.max(45, Math.round(105 * MxHardware.motionScale)); easing.type: Easing.OutCubic }
    }
    exit: Transition {
        NumberAnimation { property: "opacity"; from: 1.0; to: 0.0; duration: Math.max(35, Math.round(80 * MxHardware.motionScale)); easing.type: Easing.InCubic }
    }

    background: Item {
        MxGlassPanel {
            visible: !Design.hasBevel
            anchors.fill: parent
            cornerRadius: Design.menuRadius
            surfaceColor: Design.menuBg
            baseOpacity: Math.max(0.88, Design.glassOpacity)
            topRimColor: Design.topRimColor
            bottomRimColor: Design.bottomRimColor
            rimWidth: Math.max(1, Design.borderWidth)
        }
        Rectangle {
            visible: Design.hasBevel
            anchors.fill: parent
        radius: Design.menuRadius
        color: Design.menuBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: Design.menuBorder
        clip: true

        Rectangle {
            visible: !Design.hasBevel && Design.menuRadius > 0 && width > 4
            anchors.top: parent.top
            anchors.topMargin: Math.max(1, parent.border.width)
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.leftMargin: Math.max(2, Design.menuRadius + 1)
            anchors.rightMargin: Math.max(2, Design.menuRadius + 1)
            height: 1
            color: Design.topHighlightColor
        }
        Rectangle {
            visible: Design.bottomLedgeHeight > 0
            anchors.bottom: parent.bottom
            anchors.left: parent.left
            anchors.right: parent.right
            height: Design.bottomLedgeHeight
            radius: Design.menuRadius
            color: Design.bottomLedgeColor
        }
        Rectangle {
            visible: Design.hasBevel && width > 4
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            anchors.topMargin: Design.menuRadius > 4 ? Math.max(1, parent.border.width) : 0
            anchors.leftMargin: Design.menuRadius > 4 ? (Design.menuRadius + 1) : 0
            anchors.rightMargin: Design.menuRadius > 4 ? (Design.menuRadius + 1) : 0
            height: Design.menuRadius > 4 ? 1 : 2
            color: Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && width > 4
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right
            anchors.bottomMargin: Design.menuRadius > 4 ? Math.max(1, parent.border.width) : 0
            anchors.leftMargin: Design.menuRadius > 4 ? (Design.menuRadius + 1) : 0
            anchors.rightMargin: Design.menuRadius > 4 ? (Design.menuRadius + 1) : 0
            height: Design.menuRadius > 4 ? 1 : 2
            color: Design.bevelBottomRightColor
        }
    }
    }
}
