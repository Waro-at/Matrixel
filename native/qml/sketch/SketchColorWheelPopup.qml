import QtQuick
import QtQuick.Controls
import "../components"
import QtQuick.Layouts

Rectangle {
    id: wheelPop
    property color currentColor: "#181C24"
    property real currentWidth: 4
    property real currentOpacity: 1.0
    property var favoriteColors: ["#181C24", "#FFFFFF", "#EF4444", "#F59E0B", "#10B981", "#0EA5E9", "#6366F1", "#EC4899", "#8B5CF6", "#78350F"]

    signal colorSelected(color col)
    signal widthSelected(real w)
    signal opacitySelected(real op)
    signal pipetteRequested()
    signal closeRequested()

    property real hueVal: 0.08
    property real satVal: 0.85
    property real valBrightness: 0.92

    function openAt(px, py, maxW, maxH, initCol) {
        if (initCol) {
            hueVal = Math.max(0, initCol.hsvHue);
            satVal = initCol.hsvSaturation;
            valBrightness = initCol.hsvValue;
        }
        x = Math.max(10, Math.min(maxW - width - 10, px - width * 0.5));
        y = Math.max(10, Math.min(maxH - height - 10, py - 30));
        visible = true;
        ringCanvas.requestPaint();
    }

    width: 268
    height: 356
    radius: Design.radiusWindow
    visible: false
    z: 90
    // Studio-Insel-Farben: immer farbneutrales Dunkel-Anthrazit für unverfälschte Farbwahrnehmung!
    color: "#1B2029"
    border.color: "#384152"
    border.width: 1

    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onPressed: function(m) { m.accepted = true } }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            Rectangle {
                width: 22; height: 22; radius: Math.min(11, Design.radiusControl)
                color: wheelPop.currentColor
                border.color: "#FFFFFF"; border.width: 2
            }
            Text {
                text: "Farbenrad & Pinsel"
                color: "#F8FAFC"
                font.pixelSize: 12; font.weight: Font.Medium
                Layout.fillWidth: true
            }
            Rectangle {
                width: 68; height: 24; radius: Math.min(12, Design.radiusControl)
                color: "#2A3241"; border.color: "#F59E0B"; border.width: 1
                Row {
                    anchors.centerIn: parent; spacing: 5
                        MxRasterIcon { name: "pipette"; iconSize: 18; anchors.verticalCenter: parent.verticalCenter }
                        Text { text: "Pipette"; color: "#FDE68A"; font.pixelSize: 11; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                }
                MouseArea {
                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                    onClicked: { wheelPop.visible = false; wheelPop.pipetteRequested(); }
                }
            }
            Rectangle {
                width: 24; height: 24; radius: Math.min(12, Design.radiusControl); color: "#2A3241"
                Text { anchors.centerIn: parent; text: "✕"; color: "#CBD5E1"; font.pixelSize: 11; font.weight: Font.Medium }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: wheelPop.visible = false }
            }
        }

        // 360° HSV-Farbring + inneres Sättigungs-/Helligkeitsquadrat
        Item {
            Layout.alignment: Qt.AlignHCenter
            width: 176; height: 176

            Canvas {
                id: ringCanvas
                anchors.fill: parent
                onPaint: {
                    var ctx = getContext("2d");
                    ctx.clearRect(0, 0, width, height);
                    var cx = width * 0.5, cy = height * 0.5;
                    for (var deg = 0; deg < 360; deg += 2) {
                        var r0 = (deg - 1) * Math.PI / 180;
                        var r1 = (deg + 2) * Math.PI / 180;
                        ctx.beginPath();
                        ctx.arc(cx, cy, 84, r0, r1);
                        ctx.arc(cx, cy, 60, r1, r0, true);
                        ctx.closePath();
                        ctx.fillStyle = Qt.hsva(deg / 360.0, 1.0, 1.0, 1.0);
                        ctx.fill();
                    }
                }
            }

            // Hue-Anfasser auf dem Ring
            MxSurface { allowCustomRadius: true; customRadius: 7;
                readonly property real ang: wheelPop.hueVal * Math.PI * 2
                x: 88 + Math.cos(ang) * 72 - 7
                y: 88 + Math.sin(ang) * 72 - 7
                width: 14; height: 14
                color: "transparent"; border.color: "#FFFFFF"; border.width: 2
            }

            // Inneres Sättigungs-/Helligkeits-Feld
            Rectangle {
                id: svBox
                anchors.centerIn: parent
                width: 78; height: 78; radius: Design.radiusInput
                color: Qt.hsva(wheelPop.hueVal, 1.0, 1.0, 1.0)

                Rectangle {
                    anchors.fill: parent; radius: Design.radiusInput
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: "#FFFFFF" }
                        GradientStop { position: 1.0; color: "#00FFFFFF" }
                    }
                }
                Rectangle {
                    anchors.fill: parent; radius: Design.radiusInput
                    gradient: Gradient {
                        orientation: Gradient.Vertical
                        GradientStop { position: 0.0; color: "#00000000" }
                        GradientStop { position: 1.0; color: "#FF000000" }
                    }
                }
                Rectangle {
                    x: wheelPop.satVal * parent.width - 6
                    y: (1.0 - wheelPop.valBrightness) * parent.height - 6
                    width: 12; height: 12; radius: Math.min(6, Design.radiusIndicator)
                    color: "transparent"; border.color: "#FFFFFF"; border.width: 2
                }
                MouseArea {
                    anchors.fill: parent
                    function pickSV(mx, my) {
                        wheelPop.satVal = Math.max(0, Math.min(1, mx / width));
                        wheelPop.valBrightness = Math.max(0, Math.min(1, 1.0 - my / height));
                        wheelPop.colorSelected(Qt.hsva(wheelPop.hueVal, wheelPop.satVal, wheelPop.valBrightness, 1.0));
                    }
                    onPressed: function(e) { pickSV(e.x, e.y) }
                    onPositionChanged: function(e) { if (pressed) pickSV(e.x, e.y) }
                }
            }

            MouseArea {
                anchors.fill: parent
                z: -1
                function pickHue(mx, my) {
                    var dx = mx - 88, dy = my - 88;
                    var dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < 54) return;
                    var a = Math.atan2(dy, dx) / (Math.PI * 2);
                    if (a < 0) a += 1.0;
                    wheelPop.hueVal = a;
                    if (wheelPop.satVal < 0.08) wheelPop.satVal = 0.85;
                    if (wheelPop.valBrightness < 0.12) wheelPop.valBrightness = 0.95;
                    wheelPop.colorSelected(Qt.hsva(wheelPop.hueVal, wheelPop.satVal, wheelPop.valBrightness, 1.0));
                }
                onPressed: function(e) { pickHue(e.x, e.y) }
                onPositionChanged: function(e) { if (pressed) pickHue(e.x, e.y) }
            }
        }

        // Lieblingsfarben-Schnellreihe
        Row {
            Layout.alignment: Qt.AlignHCenter
            spacing: 5
            Repeater {
                model: wheelPop.favoriteColors
                delegate: Rectangle {
                    width: 19; height: 19; radius: Math.min(9.5, Design.radiusIndicator)
                    color: modelData
                    border.color: String(wheelPop.currentColor).toLowerCase() === modelData.toLowerCase() ? "#F59E0B" : "#475569"
                    border.width: String(wheelPop.currentColor).toLowerCase() === modelData.toLowerCase() ? 2 : 1
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: wheelPop.colorSelected(modelData)
                    }
                }
            }
        }

        // Strichstärke & Deckkraft
        RowLayout {
            Layout.fillWidth: true; spacing: 6
            Text { text: "Stärke " + Math.round(wheelPop.currentWidth) + "px"; color: "#CBD5E1"; font.pixelSize: 11; Layout.preferredWidth: 74 }
            Slider {
                Layout.fillWidth: true; from: 1; to: 36; stepSize: 1
                value: wheelPop.currentWidth
                onMoved: wheelPop.widthSelected(value)
            }
        }
        RowLayout {
            Layout.fillWidth: true; spacing: 6
            Text { text: "Deckung " + Math.round(wheelPop.currentOpacity * 100) + "%"; color: "#CBD5E1"; font.pixelSize: 11; Layout.preferredWidth: 74 }
            Slider {
                Layout.fillWidth: true; from: 0.10; to: 1.0; stepSize: 0.05
                value: wheelPop.currentOpacity
                onMoved: wheelPop.opacitySelected(value)
            }
        }
    }
}
