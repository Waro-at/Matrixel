import QtQuick
import QtQuick.Layouts
import "components"

/**
 * 2-Stufen-Lauflicht-Overlay (im Normalbetrieb komplett unsichtbar; F6 schaltet ein/aus):
 *  - Stufe 1: Grobbereichs-Vorauswahl (Kopfleiste | Linke Spalte | Hauptbühne | Unterer Rand | Rechte Spalte)
 *  - Stufe 2: Magnetisches Lauflicht von Pille zu Pille — dreht sich auf gefalteten Seiten-Pillen automatisch um 90°!
 */
Item {
    id: scanRoot
    anchors.fill: parent
    z: 875
    enabled: false
    visible: ZoneNav.scannerEnabled

    property rect topBarRect: Qt.rect(0, 0, width, 44)
    property rect leftDockRect: Qt.rect(0, 44, 0, height - 44)
    property rect centerStageRect: Qt.rect(0, 44, width, height - 44)
    property rect rightDockRect: Qt.rect(width, 44, 0, height - 44)

    readonly property rect activeCoarseRect: {
        const z = ZoneNav.activeCoarseZone;
        if (z === "top-bar") return topBarRect;
        if (z === "left-dock") return leftDockRect;
        if (z === "right-dock") return rightDockRect;
        if (z === "bottom-strip") return Qt.rect(centerStageRect.x, centerStageRect.y + centerStageRect.height - 46, centerStageRect.width, 46);
        return centerStageRect;
    }

    readonly property var mag: ZoneNav.activeMagnetVisual || ({ valid: false })

    // Stufe 1: Ruhiger Grobbereichs-Rahmen
    Rectangle {
        visible: !ZoneNav.inFineTrack && scanRoot.activeCoarseRect.width > 8
        x: scanRoot.activeCoarseRect.x + 3
        y: scanRoot.activeCoarseRect.y + 3
        width: Math.max(0, scanRoot.activeCoarseRect.width - 6)
        height: Math.max(0, scanRoot.activeCoarseRect.height - 6)
        radius: Design.radiusWindow
        color: Qt.rgba(Design.accent.r, Design.accent.g, Design.accent.b, 0.06)
        border.width: 3
        border.color: Design.accent

        Behavior on x { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
        Behavior on y { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
        Behavior on width { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
        Behavior on height { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
    }

    // Stufe 2: Magnetisch eingerastetes Pillen-Lauflicht (mit echter 0° / 90° Rotation!)
    Item {
        visible: ZoneNav.inFineTrack && !!scanRoot.mag.valid
        x: scanRoot.mag.centerX || 0
        y: scanRoot.mag.centerY || 0
        width: 1; height: 1

        Behavior on x { NumberAnimation { duration: 135; easing.type: Easing.OutCubic } }
        Behavior on y { NumberAnimation { duration: 135; easing.type: Easing.OutCubic } }

        Rectangle {
            width: Math.max(44, scanRoot.mag.pillLength || 96)
            height: Math.max(24, scanRoot.mag.pillThickness || 30)
            x: -width * 0.5
            y: -height * 0.5
            radius: Math.min(height * 0.5, Design.radiusIndicator)
            rotation: scanRoot.mag.rotationDeg || 0
            color: Qt.rgba(Design.emerald.r, Design.emerald.g, Design.emerald.b, 0.16)
            border.width: 3
            border.color: Design.emerald

            Behavior on rotation { NumberAnimation { duration: 135; easing.type: Easing.OutCubic } }
            Behavior on width { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
            Behavior on height { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
        }
    }

    // Dezente Status-Pille oben mittig (nur solange Lauflicht aktiv)
    MxCard {
        anchors.horizontalCenter: parent.horizontalCenter
        y: 50
        padding: 7
        surfaceRole: true
        width: hudRow.implicitWidth + 20
        height: 30

        RowLayout {
            id: hudRow
            anchors.centerIn: parent
            spacing: 8
            Text {
                text: ZoneNav.inFineTrack
                      ? ("🧲 " + (scanRoot.mag.label || ZoneNav.activeZoneLabel) + "  ·  Leertaste: Weiter · Enter: Auslösen · Rücktaste: Bereiche")
                      : ("🧭 Bereich: " + ZoneNav.activeZoneLabel + "  ·  Leertaste: Weiter · Enter: Hineingehen · F6: Aus")
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 11
                font.weight: Font.Medium
            }
        }
    }
}
