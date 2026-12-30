import QtQuick
import QtQuick.Window

/**
 * Untere 3 Schichten der 5-Schichten-Kino-Bühne (Master v3 Etappe 2):
 *   Schicht 1: Tiefen-Grundverlauf / Benutzer-Wallpaper
 *   Schicht 2: Hardware-adaptive Lichtsphären (Tier 0: 256px statisch, Tier 1: 384px, Tier 2: 16-Bit HiDPI)
 *   Schicht 3: Gekacheltes Oberflächen-Muster (image://mxpattern/..., live DPR-reaktiv)
 */
Item {
    id: backdropRoot
    property real screenDpr: (MxHardware.enableHiDpiPatterns && Screen.devicePixelRatio > 0)
        ? Screen.devicePixelRatio
        : 1.0
    property bool allowCustomWallpaper: true

    readonly property var bgStops: Design.activeBackdropStops || [String(Design.bg), String(Design.surface), String(Design.bg)]
    readonly property bool hasCustomImage: allowCustomWallpaper && Design.customWallpaperUrl.length > 0
    readonly property string reactiveThemeStamp: Design.activeId + ":" + Design.activePatternId + ":"
        + String(Design.activePatternOpacity) + ":" + String(Design.accent) + ":"
        + String(Design.accent2) + ":" + String(Design.darkMode) + ":" + String(MxHardware.tierIndex)
    readonly property string patternSource: {
        void(backdropRoot.reactiveThemeStamp);
        return Design.patternUrlForDpr(backdropRoot.screenDpr);
    }

    // --- SCHICHT 1: Grundverlauf ---
    Rectangle {
        id: baseGradientRect
        anchors.fill: parent
        gradient: Gradient {
            GradientStop { position: 0.0; color: backdropRoot.bgStops.length > 0 ? backdropRoot.bgStops[0] : Design.bg }
            GradientStop {
                position: 0.52
                color: backdropRoot.bgStops.length > 2
                    ? backdropRoot.bgStops[1]
                    : (backdropRoot.bgStops.length > 1 ? backdropRoot.bgStops[1] : Design.surface)
            }
            GradientStop {
                position: 1.0
                color: backdropRoot.bgStops.length > 2
                    ? backdropRoot.bgStops[2]
                    : (backdropRoot.bgStops.length > 1 ? backdropRoot.bgStops[1] : Design.bg)
            }
        }
    }

    Image {
        id: userWallpaperImg
        anchors.fill: parent
        visible: backdropRoot.hasCustomImage
        source: backdropRoot.hasCustomImage ? Design.customWallpaperUrl : ""
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        cache: true
    }

    Rectangle {
        anchors.fill: parent
        visible: backdropRoot.hasCustomImage && Design.wallpaperDimming > 0.005
        color: Design.darkMode ? "#020617" : "#0f172a"
        opacity: Design.wallpaperDimming
    }

    // --- SCHICHT 2: Statische / 16-Bit Lichtsphären (0,0 ms Laufzeit-Shaderlast auf Tier 0/1) ---
    Item {
        id: sphereStage
        anchors.fill: parent
        visible: Design.hasLightSpheres && !backdropRoot.hasCustomImage
        clip: true

        Image {
            width: Math.max(320, Math.min(backdropRoot.width, backdropRoot.height) * 0.78)
            height: width
            x: -width * 0.20
            y: -height * 0.22
            source: { void(backdropRoot.reactiveThemeStamp); return sphereStage.visible ? Design.sphereUrl(0, backdropRoot.screenDpr) : ""; }
            asynchronous: false
            cache: true
            smooth: true
            opacity: Design.darkMode ? 0.90 : 0.72
        }

        Image {
            width: Math.max(300, Math.min(backdropRoot.width, backdropRoot.height) * 0.72)
            height: width
            x: backdropRoot.width - width * 0.74
            y: backdropRoot.height - height * 0.70
            source: { void(backdropRoot.reactiveThemeStamp); return sphereStage.visible ? Design.sphereUrl(1, backdropRoot.screenDpr) : ""; }
            asynchronous: false
            cache: true
            smooth: true
            opacity: Design.darkMode ? 0.85 : 0.68
        }

        Image {
            visible: MxHardware.tierIndex >= 1
            width: Math.max(260, Math.min(backdropRoot.width, backdropRoot.height) * 0.56)
            height: width
            x: backdropRoot.width * 0.34
            y: backdropRoot.height * 0.16
            source: { void(backdropRoot.reactiveThemeStamp); return (sphereStage.visible && visible) ? Design.sphereUrl(2, backdropRoot.screenDpr) : ""; }
            asynchronous: false
            cache: true
            smooth: true
            opacity: Design.darkMode ? 0.55 : 0.45
        }
    }

    // --- SCHICHT 3: Gekacheltes Muster (image://mxpattern/...) ---
    Image {
        id: tiledPatternLayer
        anchors.fill: parent
        visible: backdropRoot.patternSource.length > 0 && Design.activePatternOpacity > 0.005
        source: visible ? backdropRoot.patternSource : ""
        fillMode: Image.Tile
        opacity: Design.activePatternOpacity
        asynchronous: false
        cache: true
        smooth: true
    }
}
