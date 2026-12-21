import QtQuick

Item {
    id: card
    // tintRole: "none" | "rose" | "amber" | "emerald" | "sky" | "violet" | "studio" (Studio-Insel-Schutz!)
    property string tintRole: "none"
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
        if (card.surfaceRole && card.tintRole === "none")
            return card.isHovered ? Design.surfaceElevated : Design.surface;
        var base = Design.resolveCardTintBg(card.tintRole, false);
        return card.isHovered && card.tintRole === "none" ? Design.surfaceElevated : base;
    }
    readonly property color bottomFill: card.surfaceRole && card.tintRole === "none"
                                        ? Design.surface
                                        : Design.resolveCardTintBg(card.tintRole, true)
    readonly property color frameBorder: (card.activeHighlight || card.isHovered)
                                         ? Design.accent
                                         : Design.resolveCardTintBorder(card.tintRole)
    readonly property color contentFg: Design.resolveCardTintFg(card.tintRole)

    Rectangle {
        visible: Design.bottomLedgeHeight > 0 && card.tintRole !== "studio"
        anchors.fill: bodyRect
        anchors.topMargin: Design.bottomLedgeHeight
        anchors.bottomMargin: -Design.bottomLedgeHeight
        radius: Design.radiusCard
        color: Design.bottomLedgeColor
    }

    Rectangle {
        id: bodyRect
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        anchors.bottomMargin: card.tintRole === "studio" ? 0 : Design.bottomLedgeHeight
        radius: Design.radiusCard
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
            height: Math.min(parent.height * 0.48, 46)
            radius: Design.radiusCard
            gradient: Gradient {
                GradientStop { position: 0.0; color: Design.withAlpha(card.activeHighlight ? Design.accent : Design.topHighlightColor, card.isHovered ? 0.30 : 0.18) }
                GradientStop { position: 1.0; color: "transparent" }
            }
        }

        Rectangle {
            visible: !Design.hasBevel && card.tintRole !== "studio"
            anchors.top: parent.top
            anchors.topMargin: Math.max(1, Design.borderWidth)
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.leftMargin: Math.max(2, Design.radiusCard)
            anchors.rightMargin: Math.max(2, Design.radiusCard)
            height: 1
            color: Design.topHighlightColor
        }

        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio"
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: 2; color: Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio"
            anchors.top: parent.top; anchors.bottom: parent.bottom; anchors.left: parent.left
            width: 2; color: Design.bevelTopLeftColor
        }
        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio"
            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right
            height: 2; color: Design.bevelBottomRightColor
        }
        Rectangle {
            visible: Design.hasBevel && card.tintRole !== "studio"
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
