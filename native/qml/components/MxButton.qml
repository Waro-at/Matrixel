import QtQuick
import QtQuick.Layouts
import "MxVectorPaths.js" as VecPaths

Item {
    id: btn
    property string text: ""
    property string label: ""
    property string iconText: ""
    property string vectorShape: ""
    property string variant: "soft"
    property bool primary: false
    property bool activeState: false
    property bool compact: false
    property bool enabledState: true
    property string tooltip: ""
    property alias tooltipText: btn.tooltip

    signal clicked()
    signal rightClicked()

    readonly property string rawText: text.length > 0 ? text : label
    readonly property var autoSplit: VecPaths.splitLeadingEmoji(rawText)
    readonly property string resolvedShape: {
        if (vectorShape.length > 0) return vectorShape;
        var s1 = VecPaths.mapTokenToShape(iconText);
        if (s1.length > 0) return s1;
        return autoSplit.shape;
    }
    readonly property string shownText: (vectorShape.length === 0 && iconText.length === 0 && autoSplit.shape.length > 0)
                                        ? autoSplit.cleanText : rawText
    readonly property string effectiveVariant: (primary || activeState) ? "primary" : variant
    readonly property bool isPressed: mouseArea.pressed && enabledState && btn.enabled
    readonly property bool isHovered: mouseArea.containsMouse && enabledState && btn.enabled

    onIsHoveredChanged: {
        var tip = btn.tooltip.trim();
        if (isHovered && tip.length > 0) {
            var p = btn.mapToGlobal(btn.width * 0.5, btn.height);
            Design.showGlobalTooltip(tip, p.x, p.y);
        } else if (!isHovered && tip.length > 0) {
            Design.hideGlobalTooltip();
        }
    }
    onVisibleChanged: if (!visible && btn.tooltip.length > 0) Design.hideGlobalTooltip()

    implicitHeight: compact ? 28 : 34
    implicitWidth: Math.max(compact ? 28 : 34, contentRow.implicitWidth + (compact ? 18 : 26))

    readonly property color topColor: {
        if (effectiveVariant === "primary") return isHovered ? Qt.lighter(Design.btnPrimaryBg, 1.07) : Design.btnPrimaryBg;
        if (effectiveVariant === "danger")  return isHovered ? Qt.lighter(Design.dangerBg, 1.12) : Design.dangerBg;
        if (effectiveVariant === "ghost")   return isHovered ? Design.btnSoftBg : "transparent";
        return isHovered ? Qt.lighter(Design.btnSoftBg, 1.06) : Design.btnSoftBg;
    }
    readonly property color bottomColor: {
        if (effectiveVariant === "primary") return Design.btnPrimaryBgBottom;
        if (effectiveVariant === "danger")  return Qt.darker(Design.dangerBg, 1.08);
        if (effectiveVariant === "ghost")   return isHovered ? Design.btnSoftBg : "transparent";
        return Qt.darker(Design.btnSoftBg, Design.hasBevel ? 1.06 : 1.0);
    }
    readonly property color fgColor: {
        if (effectiveVariant === "primary") return Design.btnPrimaryFg;
        if (effectiveVariant === "danger")  return Design.dangerFg;
        return Design.btnSoftFg;
    }
    readonly property color rimColor: {
        if (effectiveVariant === "primary") return Design.btnPrimaryBorder;
        if (effectiveVariant === "danger")  return Design.dangerFg;
        if (effectiveVariant === "ghost")   return isHovered ? Design.btnSoftBorder : "transparent";
        return isHovered ? Design.accent : Design.btnSoftBorder;
    }

    Rectangle {
        anchors.fill: parent
        anchors.topMargin: 2
        visible: Design.bottomLedgeHeight > 0 && effectiveVariant !== "ghost" && !btn.isPressed
        radius: Math.min(height * 0.5, Design.radiusBtn)
        color: Qt.rgba(0, 0, 0, Design.darkMode ? 0.34 : 0.10)
    }

    Rectangle {
        id: bodyRect
        anchors.fill: parent
        anchors.topMargin: btn.isPressed ? Design.pressOffsetY : 0
        anchors.bottomMargin: (!btn.isPressed && Design.bottomLedgeHeight > 0 && effectiveVariant !== "ghost") ? 1 : 0
        radius: Math.min(height * 0.5, Design.radiusBtn)
        opacity: (btn.enabledState && btn.enabled) ? 1.0 : 0.45
        border.width: effectiveVariant === "ghost" && !btn.isHovered ? 0 : Design.borderWidth
        border.color: btn.rimColor

        gradient: Gradient {
            GradientStop { position: 0.0; color: btn.topColor }
            GradientStop { position: 1.0; color: btn.bottomColor }
        }

        Rectangle {
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: 1; height: 1; radius: 1
            visible: Design.hasBevel && effectiveVariant !== "ghost"
            color: Qt.rgba(1, 1, 1, effectiveVariant === "primary" ? 0.24 : (Design.darkMode ? 0.09 : 0.50))
        }

        RowLayout {
            id: contentRow
            anchors.centerIn: parent
            spacing: 6

            MxVectorIcon {
                visible: btn.resolvedShape.length > 0
                shape: btn.resolvedShape
                implicitWidth: btn.compact ? 14 : 15
                implicitHeight: btn.compact ? 14 : 15
                strokeColor: btn.fgColor
                fillColor: btn.fgColor
                lineWidth: 1.5
            }

            Text {
                visible: btn.resolvedShape.length === 0 && btn.iconText.length > 0
                text: btn.iconText
                font.family: Design.fontSans
                font.pixelSize: btn.compact ? 12 : 14
                color: btn.fgColor
            }

            Text {
                visible: btn.shownText.length > 0
                text: btn.shownText
                font.family: Design.fontSans
                font.pixelSize: btn.compact ? 12 : 13
                font.weight: effectiveVariant === "primary" ? Font.DemiBold : Font.Medium
                color: btn.fgColor
            }
        }
    }

    MouseArea {
        id: mouseArea
        anchors.fill: parent
        hoverEnabled: true
        enabled: btn.enabledState && btn.enabled
        cursorShape: (btn.enabledState && btn.enabled) ? Qt.PointingHandCursor : Qt.ArrowCursor
        onClicked: btn.clicked()
    }
}
