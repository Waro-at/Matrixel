import QtQuick
import QtQuick.Layouts
import "../components"

Row {
    id: clusterRoot
    spacing: 6

    signal sendRequested()
    signal unlockAndSendRequested()

    readonly property bool isUnlocked: StageCtrl.terminalUnlocked
    readonly property bool isGenerating: AiEngine.generating
    property real breathPhase: 0.0

    SequentialAnimation on breathPhase {
        running: clusterRoot.isUnlocked && clusterRoot.visible
        loops: Animation.Infinite
        NumberAnimation { from: 0.15; to: 1.0; duration: 1150; easing.type: Easing.InOutSine }
        NumberAnimation { from: 1.0; to: 0.15; duration: 1150; easing.type: Easing.InOutSine }
    }

    // 1. TERMINAL-SCHLOSS & 1-KLICK-AUTOPILOT-SENDER (Immer sichtbar, atmet weich wenn eingeschaltet)
    Item {
        id: lockSendBtn
        width: lockRow.implicitWidth + 18
        height: 32

        readonly property bool hovered: lockMa.containsMouse
        readonly property bool pressed: lockMa.pressed

        // Sanfter äußerer Atem-Halo im eingeschalteten Zustand (in Design-Akzentfarbe)
        Rectangle {
            visible: clusterRoot.isUnlocked
            anchors.fill: parent
            anchors.margins: -3
            radius: Math.min(height * 0.5, Design.radiusControl + 3)
            color: "transparent"
            border.width: 1.5
            border.color: Design.withAlpha(Design.accent, 0.22 + 0.58 * clusterRoot.breathPhase)
        }

        Rectangle {
            anchors.fill: parent
            anchors.topMargin: lockSendBtn.pressed ? Design.pressOffsetY : 0
            radius: Math.min(height * 0.5, Design.radiusControl)
            color: clusterRoot.isUnlocked
                   ? Design.withAlpha(Design.accent, 0.14 + 0.18 * clusterRoot.breathPhase)
                   : (lockSendBtn.hovered ? Design.accentSoft : Design.btnSoftBg)
            border.width: clusterRoot.isUnlocked ? 1.5 : Design.borderWidth
            border.color: clusterRoot.isUnlocked
                          ? Design.withAlpha(Design.accent, 0.55 + 0.45 * clusterRoot.breathPhase)
                          : (lockSendBtn.hovered ? Design.accent : Design.btnSoftBorder)

            Row {
                id: lockRow
                anchors.centerIn: parent
                spacing: 4

                MxVectorIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 19
                    height: 19
                    shape: "unlock"
                    strokeColor: (clusterRoot.isUnlocked || lockSendBtn.hovered) ? Design.accent : Design.btnSoftFg
                    opacity: clusterRoot.isUnlocked ? (0.72 + 0.28 * clusterRoot.breathPhase) : 1.0
                }

                // Ausgeschaltet: feines "+ Pfeil-hoch" für 1-Klick Öffnen + Senden
                Text {
                    visible: !clusterRoot.isUnlocked
                    anchors.verticalCenter: parent.verticalCenter
                    text: "+"
                    color: lockSendBtn.hovered ? Design.accent : Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }

                MxVectorIcon {
                    visible: !clusterRoot.isUnlocked
                    anchors.verticalCenter: parent.verticalCenter
                    width: 15
                    height: 15
                    shape: "arrowUp"
                    strokeColor: lockSendBtn.hovered ? Design.accent : Design.btnSoftFg
                }

                // Eingeschaltet: sanft atmender Aktiv-Punkt in Designfarbe
                Rectangle {
                    visible: clusterRoot.isUnlocked
                    anchors.verticalCenter: parent.verticalCenter
                    width: 7
                    height: 7
                    radius: 3.5
                    color: Design.accent
                    opacity: 0.45 + 0.55 * clusterRoot.breathPhase
                }
            }
        }

        MouseArea {
            id: lockMa
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onContainsMouseChanged: {
                if (containsMouse) {
                    var p = lockSendBtn.mapToGlobal(lockSendBtn.width * 0.5, lockSendBtn.height);
                    var tip = clusterRoot.isUnlocked
                        ? (clusterRoot.isGenerating
                           ? "Terminal-Autopilot läuft — Klicken zum sofortigen Stoppen & Verriegeln"
                           : "Terminal-Autopilot ist eingeschaltet — Klicken zum Verriegeln")
                        : "1-Klick: Terminal-Autopilot einschalten & sofort absenden (auch ohne Text)";
                    Design.showGlobalTooltip(tip, p.x, p.y);
                } else {
                    Design.hideGlobalTooltip();
                }
            }
            onClicked: {
                if (clusterRoot.isUnlocked) {
                    if (AiEngine.generating) AiEngine.abortGeneration();
                    StageCtrl.terminalUnlocked = false;
                } else if (AiEngine.generating) {
                    StageCtrl.terminalUnlocked = true;
                } else {
                    clusterRoot.unlockAndSendRequested();
                }
            }
        }
    }

    // 2. SENDEN / STOPP-KNOPF (Auch im Stopp-Modus harmonisch in Designfarbe statt Rot!)
    MxButton {
        id: sendInsideBtn
        compact: true
        variant: clusterRoot.isGenerating ? "secondary" : "primary"
        vectorShape: clusterRoot.isGenerating ? "stop" : "send"
        label: clusterRoot.isGenerating ? "Stopp" : "Senden"
        tooltip: clusterRoot.isGenerating
                 ? "Laufende KI-Antwort stoppen" + (clusterRoot.isUnlocked ? " & Terminal-Schloss verriegeln" : "")
                 : "Nachricht absenden (Eingabetaste)"
        onClicked: {
            if (AiEngine.generating) {
                AiEngine.abortGeneration();
                if (StageCtrl.terminalUnlocked) StageCtrl.terminalUnlocked = false;
            } else {
                clusterRoot.sendRequested();
            }
        }
    }
}
