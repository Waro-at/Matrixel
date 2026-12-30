import QtQuick

Item {
    id: slRoot
    property real from: 0
    property real to: 100
    property real value: 0
    property real stepSize: 1
    signal moved(real val)

    implicitWidth: 160
    implicitHeight: 26

    readonly property real ratio: (to > from) ? Math.max(0, Math.min(1, (value - from) / (to - from))) : 0

    function setFromX(px) {
        var usable = Math.max(1, width - 18);
        var r = Math.max(0, Math.min(1, (px - 9) / usable));
        var raw = from + r * (to - from);
        if (stepSize > 0) raw = Math.round(raw / stepSize) * stepSize;
        raw = Math.max(from, Math.min(to, raw));
        if (Math.abs(raw - value) > 0.0001) {
            var prev = value;
            slRoot.moved(raw);
            if (Math.abs(value - prev) < 0.00001) {
                value = raw;
            }
        }
    }

    Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        x: 0; width: parent.width; height: 6; radius: Math.min(3, Design.radiusTrack)
        color: Design.btnSoftBg
        border.width: 1; border.color: Design.border

        Rectangle {
            width: Math.max(6, parent.width * slRoot.ratio)
            height: parent.height; radius: Math.min(3, Design.radiusTrack)
            color: Design.accent
        }
    }

    Rectangle {
        width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
        anchors.verticalCenter: parent.verticalCenter
        x: Math.round((slRoot.width - width) * slRoot.ratio)
        color: Design.cardBg
        border.width: 2.5
        border.color: Design.accent
    }

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onPressed: function(mouse) { slRoot.setFromX(mouse.x); }
        onPositionChanged: function(mouse) { if (pressed) slRoot.setFromX(mouse.x); }
    }
}
