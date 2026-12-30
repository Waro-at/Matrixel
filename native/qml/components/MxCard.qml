import QtQuick

Item {
    id: card
    // tintRole: "none" | "rose" | "amber" | "emerald" | "sky" | "violet" | "studio" (Studio-Insel-Schutz!)
    property string role: "card"
    property string tintRole: "none"
    readonly property int effectiveRadius: role === "table" ? Design.radiusTable : (role === "panel" ? Design.radiusPanel : (role === "window" ? Design.radiusWindow : Design.radiusCard))
    property bool surfaceRole: false
    property bool activeHighlight: false
    property bool clickable: false
    property string tooltip: ""
    property int padding: 10
    default property alias contentData: innerHost.data

    signal clicked()
    signal rightClicked(real globalX, real globalY)

    readonly property bool isHovered: cardMouse.containsMouse && card.clickable

    implicitWidth: innerHost.childrenRect.width + card.padding * 2
    implicitHeight: innerHost.childrenRect.height + card.padding * 2 + (card.tintRole === "studio" ? 0 : Design.bottomLedgeHeight)

    scale: card.clickable ? (cardMouse.pressed ? 0.965 : (card.isHovered ? 1.018 : 1.0)) : 1.0
    Behavior on scale { NumberAnimation { duration: 95; easing.type: Easing.OutQuad } }

    readonly property color topFill: {
        void(Design.darkMode); void(Design.cardBg); void(Design.surface); void(Design.surfaceElevated);
        if (card.surfaceRole && card.tintRole === "none")
            return card.isHovered ? Design.surfaceElevated : Design.surface;
        if (card.tintRole === "none")
            return card.isHovered ? Design.surfaceElevated : Design.cardBg;
        return Design.resolveCardTintBg(card.tintRole, false);
    }
    readonly property color bottomFill: {
        void(Design.darkMode); void(Design.cardBgBottom); void(Design.surface);
        if (card.surfaceRole && card.tintRole === "none")
            return Design.surface;
        if (card.tintRole === "none")
            return Design.cardBgBottom;
        return Design.resolveCardTintBg(card.tintRole, true);
    }
    readonly property color frameBorder: {
        void(Design.darkMode); void(Design.border); void(Design.accent);
        if (card.activeHighlight || card.isHovered) return Design.accent;
        if (card.tintRole === "none") return Design.border;
        return Design.resolveCardTintBorder(card.tintRole);
    }
    readonly property color contentFg: {
        void(Design.darkMode); void(Design.text);
        if (card.tintRole === "none") return Design.text;
        return Design.resolveCardTintFg(card.tintRole);
    }

    Rectangle {
        visible: Design.bottomLedgeHeight > 0 && card.tintRole !== "studio"
        anchors.fill: bodyRect
        anchors.topMargin: Design.bottomLedgeHeight
        anchors.bottomMargin: -Design.bottomLedgeHeight
        radius: card.effectiveRadius
        color: Design.bottomLedgeColor
    }

    Rectangle {
        id: bodyRect
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        anchors.bottomMargin: card.tintRole === "studio" ? 0 : Design.bottomLedgeHeight
        radius: card.effectiveRadius
        color: card.topFill
        border.width: (card.activeHighlight || card.isHovered) ? Math.max(2, Design.borderWidth + 1) : Design.borderWidth
        border.color: card.frameBorder
        clip: true

        gradient: Design.hasCardGradient ? gradSpec : null
        Gradient {
            id: gradSpec
            GradientStop { position: 0.0; color: card.topFill }
            GradientStop { position: 1.0; color: card.bottomFill }
        }

        Rectangle {
            visible: (Design.glassBlurRadius > 0 || card.isHovered || card.activeHighlight) && card.tintRole !== "studio"
            anchors.top: parent.top
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.margins: Math.max(1, bodyRect.border.width)
            height: Math.min(parent.height * 0.48, 46)
            radius: Math.max(0, card.effectiveRadius - bodyRect.border.width)
            gradient: Gradient {
                GradientStop { position: 0.0; color: Design.withAlpha(card.activeHighlight ? Design.accent : Design.topHighlightColor, card.isHovered ? 0.30 : 0.18) }
                GradientStop { position: 1.0; color: "transparent" }
            }
        }

        Rectangle {
            visible: !Design.hasBevel && card.tintRole !== "studio" && width > 4
            anchors.top: parent.top
            anchors.topMargin: Math.max(1, bodyRect.border.width)
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.leftMargin: Math.max(2, card.effectiveRadius + 1)
            anchors.rightMargin: Math.max(2, card.effectiveRadius + 1)
            height: 1
            color: Design.topHighlightColor
        }

        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio" && width > 4
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            anchors.topMargin: card.effectiveRadius > 4 ? Math.max(1, bodyRect.border.width) : 0
            anchors.leftMargin: card.effectiveRadius > 4 ? (card.effectiveRadius + 1) : 0
            anchors.rightMargin: card.effectiveRadius > 4 ? (card.effectiveRadius + 1) : 0
            height: card.effectiveRadius > 4 ? 1 : 2; color: Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio" && card.effectiveRadius <= 4
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.left: parent.left
            width: 2; color: Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio" && width > 4
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right
            anchors.bottomMargin: card.effectiveRadius > 4 ? Math.max(1, bodyRect.border.width) : 0
            anchors.leftMargin: card.effectiveRadius > 4 ? (card.effectiveRadius + 1) : 0
            anchors.rightMargin: card.effectiveRadius > 4 ? (card.effectiveRadius + 1) : 0
            height: card.effectiveRadius > 4 ? 1 : 2; color: Design.bevelBottomRightColor
        }
        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio" && card.effectiveRadius <= 4
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.right: parent.right
            width: 2; color: Design.bevelBottomRightColor
        }

        Item {
            id: innerHost
            anchors.fill: parent
            anchors.margins: card.padding
        }

        // Oberste Klick-Schicht (z: 50), damit bei clickable:true NIEMALS ein Kind-Item den Klick verschluckt!
        MouseArea {
            id: cardMouse
            z: 50
            anchors.fill: parent
            enabled: card.clickable
            hoverEnabled: card.clickable
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: card.clickable ? Qt.PointingHandCursor : Qt.ArrowCursor
            onEntered: {
                if (card.tooltip.length > 0) {
                    var gp = card.mapToItem(null, card.width * 0.5, card.height + 6);
                    Design.showGlobalTooltip(card.tooltip, gp.x, gp.y);
                }
            }
            onExited: if (card.tooltip.length > 0) Design.hideGlobalTooltip()
            onClicked: function(mouse) {
                Design.hideGlobalTooltip();
                if (mouse.button === Qt.RightButton) {
                    var gp = card.mapToItem(null, mouse.x, mouse.y);
                    card.rightClicked(gp.x, gp.y);
                } else {
                    card.clicked();
                }
            }
        }
    }
}
