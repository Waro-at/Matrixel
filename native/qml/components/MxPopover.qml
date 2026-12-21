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
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    function resolveOverlayHost(refItem) {
        if (Overlay.overlay) return Overlay.overlay;
        if (refItem && refItem.Window.window && refItem.Window.window.contentItem) {
            return refItem.Window.window.contentItem;
        }
        return pop.parent;
    }

    function openBelow(targetItem) {
        var host = resolveOverlayHost(targetItem);
        if (host && targetItem) {
            if (pop.parent !== host) pop.parent = host;
            var pt = targetItem.mapToItem(host, 0, 0);
            var w = Math.max(220, Math.min(pop.preferredWidth, host.width - 16));
            pop.width = w;

            var px = pop.alignRight ? (pt.x + targetItem.width - w) : pt.x;
            pop.x = Math.max(8, Math.min(px, host.width - w - 8));

            var targetH = Math.min(pop.maxHeight, pop.desiredContentHeight + pop.topPadding + pop.bottomPadding);
            var spaceBelow = host.height - (pt.y + targetItem.height + pop.anchorGap) - 8;
            var spaceAbove = pt.y - pop.anchorGap - 8;

            if (spaceBelow < Math.min(260, targetH) && spaceAbove > spaceBelow) {
                pop.height = Math.max(150, Math.min(targetH, spaceAbove));
                pop.y = Math.max(8, pt.y - pop.height - pop.anchorGap);
            } else {
                pop.height = Math.max(150, Math.min(targetH, spaceBelow));
                pop.y = pt.y + targetItem.height + pop.anchorGap;
            }
        }
        pop.open();
    }

    function toggleBelow(targetItem) {
        if (pop.visible) pop.close();
        else pop.openBelow(targetItem);
    }

    function openAbove(targetItem) {
        var host = resolveOverlayHost(targetItem);
        if (host && targetItem) {
            if (pop.parent !== host) pop.parent = host;
            var pt = targetItem.mapToItem(host, 0, 0);
            var w = Math.max(220, Math.min(pop.preferredWidth, host.width - 16));
            pop.width = w;

            var px = pop.alignRight ? (pt.x + targetItem.width - w) : pt.x;
            pop.x = Math.max(8, Math.min(px, host.width - w - 8));

            var targetH = Math.min(pop.maxHeight, pop.desiredContentHeight + pop.topPadding + pop.bottomPadding);
            var spaceAbove = pt.y - pop.anchorGap - 8;
            var spaceBelow = host.height - (pt.y + targetItem.height + pop.anchorGap) - 8;

            if (spaceAbove >= 160 || spaceAbove >= spaceBelow) {
                pop.height = Math.max(150, Math.min(targetH, spaceAbove));
                pop.y = Math.max(8, pt.y - pop.height - pop.anchorGap);
            } else {
                pop.height = Math.max(150, Math.min(targetH, spaceBelow));
                pop.y = pt.y + targetItem.height + pop.anchorGap;
            }
        }
        pop.open();
    }

    function toggleAbove(targetItem) {
        if (pop.visible) pop.close();
        else pop.openAbove(targetItem);
    }

    function openAtPoint(sourceItem, localX, localY) {
        var host = resolveOverlayHost(sourceItem);
        if (host && sourceItem) {
            if (pop.parent !== host) pop.parent = host;
            var pt = sourceItem.mapToItem(host, localX, localY);
            var w = Math.max(240, Math.min(pop.preferredWidth, host.width - 16));
            var h = Math.max(160, Math.min(pop.maxHeight, pop.desiredContentHeight + pop.topPadding + pop.bottomPadding));
            pop.width = w;
            pop.height = Math.min(h, host.height - 16);
            pop.x = Math.max(8, Math.min(pt.x, host.width - w - 8));
            pop.y = Math.max(8, Math.min(pt.y, host.height - pop.height - 8));
        }
        pop.open();
    }


    function openOverlayClamped(ox, oy) {
        var host = Overlay.overlay;
        var w = pop.preferredWidth;
        var h = Math.max(44, Math.min(pop.maxHeight, pop.desiredContentHeight + pop.topPadding + pop.bottomPadding));
        pop.width = w;
        if (host) {
            if (pop.parent !== host) pop.parent = host;
            pop.height = Math.min(h, host.height - 16);
            pop.x = Math.max(8, Math.min(ox, host.width - w - 8));
            pop.y = Math.max(8, Math.min(oy, host.height - pop.height - 8));
        } else {
            pop.height = h;
            pop.x = ox;
            pop.y = oy;
        }
        pop.open();
    }

    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0.0; to: 1.0; duration: 105; easing.type: Easing.OutCubic }
    }
    exit: Transition {
        NumberAnimation { property: "opacity"; from: 1.0; to: 0.0; duration: 80; easing.type: Easing.InCubic }
    }

    background: Rectangle {
        radius: Design.menuRadius
        color: Design.menuBg
        border.width: Math.max(1, Design.borderWidth)
        border.color: Design.menuBorder

        Rectangle {
            visible: !Design.hasBevel && Design.menuRadius > 0
            anchors.top: parent.top
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.margins: 1
            height: 1
            radius: Design.menuRadius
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
            visible: Design.hasBevel
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; height: 2
            color: Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right; height: 2
            color: Design.bevelBottomRightColor
        }
    }
}
