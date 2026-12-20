import QtQuick

Item {
    id: btn
    // variant: "soft" | "primary" | "danger" | "ghost" | "icon" | "success" | "warning"
    property string variant: "soft"
    property string text: ""
    property string label: ""
    property bool primary: false
    property string iconText: ""
    property string tooltip: ""
    property alias tooltipText: btn.tooltip
    property bool activeState: false
    property bool compact: false
    signal clicked()
    signal rightClicked(real globalX, real globalY)

    readonly property string shownText: text.length > 0 ? text : label
    readonly property bool isPrimary: variant === "primary" || activeState || primary
    readonly property bool isDanger: variant === "danger"
    readonly property bool isSuccess: variant === "success"
    readonly property bool isWarning: variant === "warning"
    readonly property bool isGhost: variant === "ghost"
    readonly property bool isIconOnly: variant === "icon" || (shownText.length === 0 && iconText.length > 0)

    readonly property int hPad: isIconOnly ? (compact ? 7 : 9) : (compact ? 9 : 12)
    readonly property int vPad: compact ? 4 : 6

    implicitWidth: Math.max(isIconOnly ? (compact ? 26 : 32) : 0, rowContent.implicitWidth + hPad * 2)
    implicitHeight: Math.max(compact ? 25 : 30, rowContent.implicitHeight + vPad * 2) + (Design.bottomLedgeHeight > 0 && !isGhost ? 2 : 0)
    opacity: enabled ? 1.0 : 0.48

    readonly property color resolvedBg: {
        if (isDanger)  return Design.dangerBg;
        if (isSuccess) return Design.successBg;
        if (isWarning) return Design.warningBg;
        if (isPrimary) return Design.btnPrimaryBg;
        if (isGhost)   return mouseArea.containsMouse ? Design.withAlpha(Design.accent, 0.12) : "transparent";
        return mouseArea.containsMouse ? Design.surfaceElevated : Design.btnSoftBg;
    }

    readonly property color resolvedFg: {
        if (isDanger)  return Design.dangerFg;
        if (isSuccess) return Design.successFg;
        if (isWarning) return Design.warningFg;
        if (isPrimary) return Design.btnPrimaryFg;
        return Design.btnSoftFg;
    }

    readonly property color resolvedBorder: {
        if (isDanger)  return Design.dangerBorder;
        if (isSuccess) return Design.successFg;
        if (isWarning) return Design.warningFg;
        if (isPrimary) return Design.btnPrimaryBorder;
        if (isGhost)   return "transparent";
        return mouseArea.containsMouse ? Design.accent : Design.btnSoftBorder;
    }

    readonly property int pressShift: (mouseArea.pressed && enabled) ? Math.max(1, Design.pressOffsetY) : 0

    // Plastischer Klemmbaustein-Sockel unter Buttons
    Rectangle {
        visible: Design.bottomLedgeHeight > 0 && !btn.isGhost && !mouseArea.pressed
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.topMargin: 2
        height: parent.height - 2
        radius: Math.min(Design.radiusBtn, height / 2)
        color: Design.bottomLedgeColor
    }

    Rectangle {
        id: face
        anchors.left: parent.left
        anchors.right: parent.right
        y: btn.pressShift
        height: parent.height - (Design.bottomLedgeHeight > 0 && !btn.isGhost ? 2 : 0)
        radius: Math.min(Design.radiusBtn, height / 2)
        color: btn.resolvedBg
        border.width: btn.isGhost ? 0 : Math.max(1, Design.borderWidth)
        border.color: btn.resolvedBorder

        // Retro95 3D-Tastenfase (invertiert beim Eindrücken!)
        Rectangle {
            visible: Design.hasBevel && !btn.isGhost
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; height: 2
            color: mouseArea.pressed ? Design.bevelBottomRightColor : Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && !btn.isGhost
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.left: parent.left; width: 2
            color: mouseArea.pressed ? Design.bevelBottomRightColor : Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && !btn.isGhost
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right; height: 2
            color: mouseArea.pressed ? Design.bevelTopLeftColor : Design.bevelBottomRightColor
        }
        Rectangle {
            visible: Design.hasBevel && !btn.isGhost
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.right: parent.right; width: 2
            color: mouseArea.pressed ? Design.bevelTopLeftColor : Design.bevelBottomRightColor
        }

        Row {
            id: rowContent
            anchors.centerIn: parent
            spacing: (btn.iconText.length > 0 && btn.shownText.length > 0) ? 5 : 0

            Text {
                visible: btn.iconText.length > 0
                anchors.verticalCenter: parent.verticalCenter
                text: btn.iconText
                color: btn.resolvedFg
                font.family: Design.fontSans
                font.pixelSize: btn.compact ? 12 : 13
            }
            Text {
                visible: btn.shownText.length > 0
                anchors.verticalCenter: parent.verticalCenter
                text: btn.shownText
                color: btn.resolvedFg
                font.family: Design.fontSans
                font.pixelSize: btn.compact ? 11 : 12
                font.bold: true
            }
        }
    }

    Timer {
        id: tipTimer
        interval: 420
        repeat: false
        onTriggered: {
            if (mouseArea.containsMouse && btn.tooltip.length > 0 && btn.tooltip.trim() !== btn.shownText.trim()) {
                var gp = btn.mapToItem(null, btn.width * 0.5, btn.height + 6);
                Design.showGlobalTooltip(btn.tooltip, gp.x, gp.y);
            }
        }
    }

    MouseArea {
        id: mouseArea
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: btn.enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onEntered: {
            if (btn.tooltip.length > 0) tipTimer.restart();
        }
        onExited: {
            tipTimer.stop();
            Design.hideGlobalTooltip();
        }
        onPressed: Design.hideGlobalTooltip()
        onClicked: function(mouse) {
            if (!btn.enabled) return;
            if (mouse.button === Qt.RightButton) {
                var gp = btn.mapToItem(null, mouse.x, mouse.y);
                btn.rightClicked(gp.x, gp.y);
            } else {
                btn.clicked();
            }
        }
    }
}
