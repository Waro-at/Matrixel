import QtQuick
import QtQuick.Effects
import QtQuick.Shapes

/**
 * 5-Schichten-Kino-Bühne / Tiefenglas-Baustein (Master v3 Etappe 2 · Qt 6.8 MultiEffect):
 *
 *   - Tier 0 (Pi 4 / VideoCore VI): 0 Blur-Shader (Loader inaktiv), automatisch erhöhte
 *     Deckkraft (>= 0.95) mit WCAG-kontrasterhaltender Eigenfarbe + 1px-Schimmerkante.
 *   - Tier 1 (Standard-PC): 1x statische vor-geblurrte VRAM-Kopie (live: false, 0,0 ms Ruhe-Last).
 *   - Tier 2 (PC Vulkan): Echtes Live-MultiEffect (Downsampled Blur + Saturation + Eck-Maske)
 *     + 2-Farben-Schimmerrahmen (OddEven-ShapePath) + Ambient-Glow.
 */
Item {
    id: root

    property Item blurSource: null
    property string role: "card"
    property int cornerRadius: -1
    property int requestedBlurRadius: -1
    property color surfaceColor: Design.cardBg
    property color solidFallbackColor: Design.glassSolidColor
    property color tintBottomColor: Design.cardBgBottom
    property real baseOpacity: Design.glassOpacity
    property real tier0MinOpacity: 0.95
    property color topRimColor: Design.topRimColor
    property color bottomRimColor: Design.bottomRimColor
    property color fallbackBorderColor: Design.border
    property int rimWidth: Design.borderWidth
    property bool enableAmbientGlow: true
    property color ambientGlowColor: Design.glowColor
    property real ambientGlowRadius: Design.glowRadius
    property bool showSurfaceSheen: true

    default property alias contentData: contentContainer.data

    readonly property int roleRadius: {
        switch (role) {
        case "window": return Design.radiusWindow;
        case "panel":  return Design.radiusPanel;
        case "menu":   return Design.menuRadius;
        default:       return Design.radiusCard;
        }
    }
    readonly property int effectiveRadius: Math.max(0, cornerRadius >= 0 ? cornerRadius : roleRadius)
    readonly property int rawBlurPx: requestedBlurRadius >= 0 ? requestedBlurRadius : Design.glassBlurRadius
    readonly property int effectiveBlurPx: { void(MxHardware.maxBlurRadius); return MxHardware.clampBlur(rawBlurPx); }

    readonly property bool isTier0: (!MxHardware.enableLiveBlur && !MxHardware.enableStaticBlur)
    readonly property bool hasValidBlurSource: (blurSource !== null && blurSource !== root
                                                && blurSource.width > 0 && blurSource.height > 0)
    readonly property bool useLiveBlur: (MxHardware.enableLiveBlur && effectiveBlurPx > 0 && hasValidBlurSource)
    readonly property bool useStaticBlur: (!MxHardware.enableLiveBlur && MxHardware.enableStaticBlur
                                           && effectiveBlurPx > 0 && hasValidBlurSource)
    readonly property bool useAnyBlur: (useLiveBlur || useStaticBlur)

    // Kontrasterhaltende Deckkraft:
    //   Tier 0: garantiert >= 0.95
    //   Ohne blurSource auf Tier 1/2: >= 0.90 auf vor-komponierter Eigenfarbe (0 WCAG-Bruch)
    //   Mit aktivem Blur: exakt das vom WCAG-Kontrast-Wächter geprüfte baseOpacity
    readonly property real effectiveOpacity: isTier0
        ? Math.max(tier0MinOpacity, Math.min(1.0, baseOpacity))
        : (!useAnyBlur ? Math.max(0.90, Math.min(1.0, baseOpacity)) : Math.max(0.10, Math.min(0.98, baseOpacity)))

    readonly property color resolvedFillTop: {
        const hasCustomSurface = !Qt.colorEqual(surfaceColor, Design.cardBg);
        const src = (useAnyBlur || hasCustomSurface) ? surfaceColor : solidFallbackColor;
        return Qt.rgba(src.r, src.g, src.b, root.effectiveOpacity);
    }
    readonly property color resolvedFillBottom: {
        const hasCustomSurface = !Qt.colorEqual(surfaceColor, Design.cardBg);
        const src = useAnyBlur ? (hasCustomSurface ? surfaceColor : tintBottomColor) : (hasCustomSurface ? surfaceColor : solidFallbackColor);
        return Qt.rgba(src.r, src.g, src.b, Math.min(1.0, root.effectiveOpacity + 0.03));
    }

    // Lokales Quellrechteck in Koordinaten von blurSource
    property rect mappedSourceRect: Qt.rect(0, 0, Math.max(1, width), Math.max(1, height))

    function syncSourceRect() {
        if (!root.useAnyBlur || !root.blurSource || root.width <= 0 || root.height <= 0) return;
        const pt = root.mapToItem(root.blurSource, 0, 0);
        if (Math.abs(mappedSourceRect.x - pt.x) > 0.5
                || Math.abs(mappedSourceRect.y - pt.y) > 0.5
                || Math.abs(mappedSourceRect.width - root.width) > 0.5
                || Math.abs(mappedSourceRect.height - root.height) > 0.5) {
            mappedSourceRect = Qt.rect(pt.x, pt.y, root.width, root.height);
        }
    }

    onXChanged: if (useAnyBlur) syncSourceRect()
    onYChanged: if (useAnyBlur) syncSourceRect()
    onWidthChanged: if (useAnyBlur) syncSourceRect()
    onHeightChanged: if (useAnyBlur) syncSourceRect()
    onBlurSourceChanged: if (useAnyBlur) syncSourceRect()
    onUseAnyBlurChanged: if (useAnyBlur) syncSourceRect()
    Component.onCompleted: if (useAnyBlur) syncSourceRect()

    Connections {
        target: (root.useAnyBlur && root.parent) ? root.parent : null
        ignoreUnknownSignals: true
        function onXChanged() { root.syncSourceRect(); }
        function onYChanged() { root.syncSourceRect(); }
        function onWidthChanged() { root.syncSourceRect(); }
        function onHeightChanged() { root.syncSourceRect(); }
    }
    Connections {
        target: (root.useAnyBlur && root.parent && root.parent.parent) ? root.parent.parent : null
        ignoreUnknownSignals: true
        function onXChanged() { root.syncSourceRect(); }
        function onYChanged() { root.syncSourceRect(); }
        function onWidthChanged() { root.syncSourceRect(); }
        function onHeightChanged() { root.syncSourceRect(); }
    }
    Connections {
        target: (root.useAnyBlur && root.blurSource) ? root.blurSource : null
        ignoreUnknownSignals: true
        function onWidthChanged() { root.syncSourceRect(); }
        function onHeightChanged() { root.syncSourceRect(); }
    }
    Timer {
        interval: 120
        running: root.useAnyBlur && root.visible
        repeat: true
        onTriggered: root.syncSourceRect()
    }

    // --- OPTIONALER AMBIENT-GLOW (nur Tier 2 / enableGlowShaders, 0 Overhead auf Tier 0) ---
    Item {
        id: glowBackdrop
        anchors.fill: parent
        visible: root.enableAmbientGlow && MxHardware.enableGlowShaders && root.ambientGlowRadius > 0.5
        z: -2

        Rectangle {
            anchors.fill: parent
            anchors.margins: -Math.min(18, root.ambientGlowRadius * 0.70)
            // Aus Design.radius* (effectiveRadius) abgeleitet; bei scharfen/Matrix-Kanten (<= 2px) kein weicher Halo-Rundbogen!
            radius: root.effectiveRadius <= 0 ? 0 : (root.effectiveRadius <= 2 ? root.effectiveRadius + 1 : root.effectiveRadius + Math.min(18, root.ambientGlowRadius * 0.70))
            color: "transparent"
            border.width: Math.max(2, Math.round(root.ambientGlowRadius * 0.45))
            border.color: Qt.rgba(root.ambientGlowColor.r, root.ambientGlowColor.g, root.ambientGlowColor.b,
                                  Design.darkMode ? 0.14 : 0.09)
        }
        Rectangle {
            anchors.fill: parent
            anchors.margins: -Math.min(7, root.ambientGlowRadius * 0.30)
            // Aus Design.radius* (effectiveRadius) abgeleitet
            radius: root.effectiveRadius <= 0 ? 0 : (root.effectiveRadius <= 2 ? root.effectiveRadius : root.effectiveRadius + Math.min(7, root.ambientGlowRadius * 0.30))
            color: "transparent"
            border.width: Math.max(1, Math.round(root.ambientGlowRadius * 0.25))
            border.color: Qt.rgba(root.ambientGlowColor.r, root.ambientGlowColor.g, root.ambientGlowColor.b,
                                  Design.darkMode ? 0.24 : 0.15)
        }
    }

    // --- SCHICHT 4A: HARDWARE-ADAPTIVER TIEFENGLAS-BLUR (Tier 0 = Loader KOMPLETT INAKTIV!) ---
    Loader {
        id: blurLoader
        anchors.fill: parent
        active: root.useAnyBlur && root.visible && root.width > 2 && root.height > 2
        sourceComponent: root.useLiveBlur ? tier2LiveMultiEffectComp : tier1StaticVramBlurComp
    }

    // Tier 2 (PC Vulkan): Echtes Qt 6.8 MultiEffect (Downsampled Blur + Saturation + Eck-Maske)
    Component {
        id: tier2LiveMultiEffectComp
        Item {
            anchors.fill: parent

            ShaderEffectSource {
                id: liveBackdropCapture
                sourceItem: root.blurSource
                sourceRect: root.mappedSourceRect
                live: true
                hideSource: false
                smooth: true
                textureSize: Qt.size(
                    Math.max(16, Math.round(root.width * 0.5)),
                    Math.max(16, Math.round(root.height * 0.5))
                )
            }

            Item {
                id: roundedMaskLayer
                anchors.fill: parent
                visible: false
                layer.enabled: root.effectiveRadius > 0
                layer.smooth: true
                Rectangle {
                    anchors.fill: parent
                    radius: root.effectiveRadius
                    color: "#ffffff"
                }
            }

            MultiEffect {
                anchors.fill: parent
                source: liveBackdropCapture
                autoPaddingEnabled: false
                blurEnabled: true
                blurMax: 48
                blur: Math.min(1.0, Math.max(0.05, root.effectiveBlurPx / 30.0))
                saturation: 0.14
                maskEnabled: root.effectiveRadius > 0
                maskSource: root.effectiveRadius > 0 ? roundedMaskLayer : null
                maskThresholdMin: 0.5
                maskSpreadAtMin: 1.0
            }
        }
    }

    // Tier 1 (Standard-PC): 1x statische vor-geblurrte VRAM-Kopie (live: false, 0,0 ms Ruhe-Last)
    Component {
        id: tier1StaticVramBlurComp
        Item {
            id: tier1Host
            anchors.fill: parent

            ShaderEffectSource {
                id: rawStaticCapture
                sourceItem: root.blurSource
                sourceRect: root.mappedSourceRect
                live: false
                hideSource: false
                smooth: true
                textureSize: Qt.size(
                    Math.max(16, Math.round(root.width * 0.5)),
                    Math.max(16, Math.round(root.height * 0.5))
                )
            }

            Item {
                id: staticMaskLayer
                anchors.fill: parent
                visible: false
                layer.enabled: root.effectiveRadius > 0
                Rectangle {
                    anchors.fill: parent
                    radius: root.effectiveRadius
                    color: "#ffffff"
                }
            }

            MultiEffect {
                id: offlineBlurPass
                anchors.fill: parent
                visible: false
                source: rawStaticCapture
                autoPaddingEnabled: false
                blurEnabled: true
                blurMax: 32
                blur: Math.min(1.0, Math.max(0.05, root.effectiveBlurPx / 28.0))
                maskEnabled: root.effectiveRadius > 0
                maskSource: root.effectiveRadius > 0 ? staticMaskLayer : null
                maskThresholdMin: 0.5
                maskSpreadAtMin: 1.0
            }

            // Eingefrorene 1x VRAM-Textur des fertig geblurrten Ergebnisses
            ShaderEffectSource {
                id: frozenBlurredVram
                anchors.fill: parent
                sourceItem: offlineBlurPass
                live: false
                hideSource: true
                smooth: true
            }

            Timer {
                id: bakeTimer
                interval: 45
                repeat: false
                onTriggered: {
                    if (!root.blurSource || root.width <= 2 || root.height <= 2) return;
                    root.syncSourceRect();
                    rawStaticCapture.scheduleUpdate();
                    Qt.callLater(function() { frozenBlurredVram.scheduleUpdate(); });
                }
            }

            Component.onCompleted: bakeTimer.restart()

            Connections {
                target: root
                function onMappedSourceRectChanged() { bakeTimer.restart(); }
                function onEffectiveRadiusChanged() { bakeTimer.restart(); }
                function onEffectiveBlurPxChanged() { bakeTimer.restart(); }
            }
            Connections {
                target: Design
                function onThemeChanged() { bakeTimer.restart(); }
            }
        }
    }

    // --- SCHICHT 4B: GLAS-TÖNUNG & OBERFLÄCHEN-GLANZ ---
    Rectangle {
        id: glassTintFill
        anchors.fill: parent
        radius: root.effectiveRadius
        border.width: (!shimmerRimShape.visible && root.rimWidth > 0)
            ? (root.isTier0 ? 1 : root.rimWidth)
            : 0
        border.color: root.isTier0 ? root.topRimColor : root.fallbackBorderColor
        gradient: Gradient {
            GradientStop { position: 0.0; color: root.resolvedFillTop }
            GradientStop { position: 1.0; color: root.resolvedFillBottom }
        }

        Rectangle {
            visible: root.showSurfaceSheen && !Design.hasBevel
            anchors.top: parent.top
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.margins: Math.max(1, root.rimWidth)
            height: Math.min(parent.height * 0.36, 40)
            radius: Math.max(0, root.effectiveRadius - 1)
            gradient: Gradient {
                GradientStop {
                    position: 0.0
                    color: Qt.rgba(1, 1, 1, Design.darkMode ? 0.075 : 0.24)
                }
                GradientStop { position: 1.0; color: "transparent" }
            }
        }
    }

    // --- SCHICHT 5: 2-FARBEN-SCHIMMERRAHMEN (OddEven-Hohlring, auf Tier 0 reine 1px-Schimmerkante) ---
    Shape {
        id: shimmerRimShape
        anchors.fill: parent
        visible: root.rimWidth > 0 && !root.isTier0 && root.width > 6 && root.height > 6
        antialiasing: true

        readonly property real rw: Math.max(1, root.rimWidth)
        readonly property real ro: Math.min(root.effectiveRadius, Math.min(width, height) * 0.5)
        readonly property real ri: Math.max(0, ro - rw)

        ShapePath {
            strokeWidth: -1
            strokeColor: "transparent"
            fillRule: ShapePath.OddEvenFill
            fillGradient: LinearGradient {
                x1: 0; y1: 0
                x2: shimmerRimShape.width * 0.85
                y2: shimmerRimShape.height
                GradientStop { position: 0.0; color: root.topRimColor }
                GradientStop {
                    position: 0.48
                    color: Qt.rgba(root.fallbackBorderColor.r, root.fallbackBorderColor.g,
                                   root.fallbackBorderColor.b, 0.24)
                }
                GradientStop { position: 1.0; color: root.bottomRimColor }
            }

            // Äußerer Ring
            PathMove { x: shimmerRimShape.ro; y: 0 }
            PathLine { x: shimmerRimShape.width - shimmerRimShape.ro; y: 0 }
            PathArc  { x: shimmerRimShape.width; y: shimmerRimShape.ro; radiusX: shimmerRimShape.ro; radiusY: shimmerRimShape.ro }
            PathLine { x: shimmerRimShape.width; y: shimmerRimShape.height - shimmerRimShape.ro }
            PathArc  { x: shimmerRimShape.width - shimmerRimShape.ro; y: shimmerRimShape.height; radiusX: shimmerRimShape.ro; radiusY: shimmerRimShape.ro }
            PathLine { x: shimmerRimShape.ro; y: shimmerRimShape.height }
            PathArc  { x: 0; y: shimmerRimShape.height - shimmerRimShape.ro; radiusX: shimmerRimShape.ro; radiusY: shimmerRimShape.ro }
            PathLine { x: 0; y: shimmerRimShape.ro }
            PathArc  { x: shimmerRimShape.ro; y: 0; radiusX: shimmerRimShape.ro; radiusY: shimmerRimShape.ro }

            // Inneres Fenster (hält Glasmitte 100 % frei)
            PathMove { x: shimmerRimShape.rw + shimmerRimShape.ri; y: shimmerRimShape.rw }
            PathLine { x: shimmerRimShape.width - shimmerRimShape.rw - shimmerRimShape.ri; y: shimmerRimShape.rw }
            PathArc  { x: shimmerRimShape.width - shimmerRimShape.rw; y: shimmerRimShape.rw + shimmerRimShape.ri; radiusX: shimmerRimShape.ri; radiusY: shimmerRimShape.ri }
            PathLine { x: shimmerRimShape.width - shimmerRimShape.rw; y: shimmerRimShape.height - shimmerRimShape.rw - shimmerRimShape.ri }
            PathArc  { x: shimmerRimShape.width - shimmerRimShape.rw - shimmerRimShape.ri; y: shimmerRimShape.height - shimmerRimShape.rw; radiusX: shimmerRimShape.ri; radiusY: shimmerRimShape.ri }
            PathLine { x: shimmerRimShape.rw + shimmerRimShape.ri; y: shimmerRimShape.height - shimmerRimShape.rw }
            PathArc  { x: shimmerRimShape.rw; y: shimmerRimShape.height - shimmerRimShape.rw - shimmerRimShape.ri; radiusX: shimmerRimShape.ri; radiusY: shimmerRimShape.ri }
            PathLine { x: shimmerRimShape.rw; y: shimmerRimShape.rw + shimmerRimShape.ri }
            PathArc  { x: shimmerRimShape.rw + shimmerRimShape.ri; y: shimmerRimShape.rw; radiusX: shimmerRimShape.ri; radiusY: shimmerRimShape.ri }
        }
    }

    // Tier-0 1px-Schimmerkante oben (0-Shader-Highlight auf Pi 4)
    Rectangle {
        visible: root.isTier0 && root.rimWidth > 0
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.topMargin: 1
        anchors.leftMargin: Math.max(2, root.effectiveRadius)
        anchors.rightMargin: Math.max(2, root.effectiveRadius)
        height: 1
        color: root.topRimColor
        opacity: 0.65
    }

    Item {
        id: contentContainer
        anchors.fill: parent
    }
}
