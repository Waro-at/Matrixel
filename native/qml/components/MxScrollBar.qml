import QtQuick
import QtQuick.Controls

/**
 * Einmal-Bauteil für alle OS-Scrollleisten (0 minimumSize wegen Qt 6.8 polishItems()-Schutz!).
 * Nutzt streng Design.radiusTrack statt runder QQC2-Basic-Pillen.
 */
ScrollBar {
    id: sbRoot
    padding: 1
    background: Item {}
    contentItem: Rectangle {
        implicitWidth: sbRoot.vertical ? 5 : 24
        implicitHeight: sbRoot.vertical ? 24 : 5
        radius: Design.radiusTrack
        color: Design.withAlpha(Design.accent, sbRoot.pressed ? 0.86 : (sbRoot.hovered ? 0.64 : 0.36))
        opacity: (sbRoot.policy === ScrollBar.AlwaysOn || sbRoot.active || sbRoot.size < 0.999) ? 1.0 : 0.0
    }
}
