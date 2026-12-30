import QtQuick
import QtQuick.Layouts

Item {
    id: micBtn
    property bool compact: true
    property bool armed: false
    property string tooltip: VoiceTig.recording ? "Aufnahme stoppen & transkribieren" : "Lokale Spracheingabe starten"
    signal transcribed(string text)

    implicitWidth: micBtn.compact ? 32 : 38
    implicitHeight: micBtn.compact ? 30 : 36

    Connections {
        target: VoiceTig
        function onTranscriptReady(txt) {
            if (micBtn.armed) {
                micBtn.armed = false;
                micBtn.transcribed(txt);
            }
        }
    }

    Rectangle {
        anchors.centerIn: parent
        width: parent.width + 6
        height: parent.height + 6
        radius: Math.min(height * 0.5, Design.radiusControl)
        color: "transparent"
        border.width: VoiceTig.recording ? 2 : 0
        border.color: Design.dangerFg
        opacity: VoiceTig.recording ? 0.85 : 0.0
        visible: VoiceTig.recording

        SequentialAnimation on scale {
            running: VoiceTig.recording
            loops: Animation.Infinite
            NumberAnimation { from: 0.95; to: 1.18; duration: 520; easing.type: Easing.InOutQuad }
            NumberAnimation { from: 1.18; to: 0.95; duration: 520; easing.type: Easing.InOutQuad }
        }
    }

    MxButton {
        anchors.fill: parent
        iconText: VoiceTig.recording ? "⏹" : "🎙️"
        variant: VoiceTig.recording ? "danger" : "icon"
        compact: micBtn.compact
        tooltip: micBtn.tooltip
        onClicked: {
            if (!VoiceTig.recording) micBtn.armed = true;
            VoiceTig.toggleRecording();
        }
    }
}
