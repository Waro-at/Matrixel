import QtQuick
import QtQuick.Window
import "."

// Etappe 4: Hardware-adaptive 0-Shader Icon-Grundkomponente (CPU QSvgRenderer + SourceIn)
Item {
    id: root

    property string name: ""
    property string iconSet: Design.iconSetId
    property int iconSize: 30
    property color tintColor: Design.textPrimary
    property bool untinted: false
    property bool hovered: false
    property bool haloEnabled: false

    readonly property int iconSetVersion: IconRegistry.iconSetVersion
    readonly property real effectiveDpr: {
        if (!MxHardware.enableHiDpiPatterns || MxHardware.tierIndex <= 0) return 1.0;
        var raw = (Screen.devicePixelRatio && Screen.devicePixelRatio > 0) ? Screen.devicePixelRatio : 1.0;
        if (MxHardware.tierIndex >= 2) return Math.min(3.0, Math.max(2.0, raw));
        return Math.min(2.0, Math.max(1.0, raw));
    }

    implicitWidth: Math.max(8, iconSize)
    implicitHeight: Math.max(8, iconSize)
    width: implicitWidth
    height: implicitHeight

    // Tier-2 Hover-Halo (rein vektorbasiertes Rectangle ohne ShaderEffect; auf Tier 0/1 komplett inaktiv)
    Rectangle {
        id: hoverHalo
        visible: root.haloEnabled && root.hovered && MxHardware.enableGlowShaders && Design.glowStrength > 0
        anchors.centerIn: parent
        width: root.width + 8
        height: root.height + 8
        radius: Math.min((root.width + 8) * 0.5, Design.radiusControl + 2)
        color: Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.14)
        border.width: 1
        border.color: Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.36)
    }

    Image {
        id: iconImg
        anchors.fill: parent
        fillMode: Image.PreserveAspectFit
        smooth: root.iconSet !== "retro-pixel"
        mipmap: false
        cache: false
        asynchronous: false
        sourceSize: Qt.size(
            Math.max(8, Math.round(root.iconSize * root.effectiveDpr)),
            Math.max(8, Math.round(root.iconSize * root.effectiveDpr))
        )
        source: {
            var clean = root.name.trim();
            if (clean.length === 0) return "";
            var setToken = (root.iconSet && root.iconSet.length > 0) ? root.iconSet : IconRegistry.activeSetId;
            var colToken = root.untinted ? "original" : String(root.tintColor);
            return "image://mxicon/"
                + encodeURIComponent(setToken) + "/"
                + encodeURIComponent(clean)
                + "?color=" + encodeURIComponent(colToken)
                + "&dpr=" + root.effectiveDpr.toFixed(2)
                + "&tier=" + MxHardware.tierIndex
                + "&v=" + root.iconSetVersion
                + "&pack=" + encodeURIComponent(Design.activeId);
        }
    }
}
