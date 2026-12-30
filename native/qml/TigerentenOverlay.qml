import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: tigRoot
    anchors.fill: parent
    visible: VoiceTig.tigerenteActive
    z: 910

    property var targetWindow: null
    property real dwellX: 0
    property real dwellY: 0
    property real dwellProgress: 0.0

    HoverHandler {
        id: globalHover
        onPointChanged: {
            var snapped = ZoneNav.snapPointToMagnet(point.position.x, point.position.y, 40);
            var tx = snapped.snapped ? snapped.x : point.position.x;
            var ty = snapped.snapped ? snapped.y : point.position.y;
            var dx = tx - tigRoot.dwellX;
            var dy = ty - tigRoot.dwellY;
            if (Math.sqrt(dx * dx + dy * dy) > 14) {
                tigRoot.dwellX = tx;
                tigRoot.dwellY = ty;
                tigRoot.dwellProgress = 0.0;
            }
        }
    }

    Timer {
        interval: 40; repeat: true
        running: tigRoot.visible && VoiceTig.dwellClickEnabled
        onTriggered: {
            var step = 40.0 / Math.max(700, VoiceTig.dwellMs);
            if (tigRoot.dwellProgress < 1.0) {
                tigRoot.dwellProgress = Math.min(1.0, tigRoot.dwellProgress + step);
                if (tigRoot.dwellProgress >= 1.0 && tigRoot.targetWindow) {
                    VoiceTig.triggerDwellClick(tigRoot.targetWindow, tigRoot.dwellX, tigRoot.dwellY);
                }
            }
        }
    }

    // GPU-Verweil-Klick-Zielring
    MxSurface {
        allowCustomRadius: true; customRadius: 24
        visible: VoiceTig.dwellClickEnabled && tigRoot.dwellProgress > 0.12 && tigRoot.dwellProgress < 1.0
        x: tigRoot.dwellX - 24; y: tigRoot.dwellY - 24
        width: 48; height: 48
        color: "transparent"
        border.width: 4
        border.color: Design.warningFg
        scale: 1.3 - tigRoot.dwellProgress * 0.35
    }

    MxCard {
        width: Math.min(parent.width - 32, 780)
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 16
        tintRole: "amber"
        activeHighlight: true
        padding: 12
        implicitHeight: tigCol.implicitHeight + 24

        ColumnLayout {
            id: tigCol; width: parent.width; spacing: 8

            RowLayout {
                Layout.fillWidth: true; spacing: 8
                Text {
                    text: "🐯🦆❤️ Tigerenten-Hilfe & Meine Stimme (Freie Lebenshilfe-Edition)"
                    color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true
                }
                Repeater {
                    model: [
                        { c: "de", l: "🇦🇹/🇩🇪 DE" },
                        { c: "en", l: "🇬🇧 EN" },
                        { c: "tr", l: "🇹🇷 TR" },
                        { c: "it", l: "🇮🇹 IT" }
                    ]
                    delegate: MxButton {
                        compact: true
                        activeState: VoiceTig.speechLang === modelData.c
                        text: modelData.l
                        onClicked: VoiceTig.speechLang = modelData.c
                    }
                }
                MxButton {
                    compact: true
                    variant: VoiceTig.dwellClickEnabled ? "warning" : "soft"
                    text: VoiceTig.dwellClickEnabled ? ("🎯 Verweil-Klick AN (" + (VoiceTig.dwellMs / 1000).toFixed(1) + "s)") : "🎯 Verweil-Klick AUS"
                    onClicked: VoiceTig.dwellClickEnabled = !VoiceTig.dwellClickEnabled
                }
                MxButton { compact: true; variant: "danger"; text: "✕"; onClicked: VoiceTig.tigerenteActive = false }
            }

            Flow {
                Layout.fillWidth: true; spacing: 8
                Repeater {
                    model: VoiceTig.quickVoices
                    delegate: MxButton {
                        variant: "primary"
                        text: modelData.icon + " " + modelData.label
                        onClicked: VoiceTig.speakText(modelData.text, VoiceTig.speechLang)
                    }
                }
            }
        }
    }
}
