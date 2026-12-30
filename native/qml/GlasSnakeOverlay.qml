import QtQuick
import QtQuick.Layouts
import "components"

Item {
    id: snakeOverlay
    anchors.fill: parent
    property bool embeddedInCapsule: false
    visible: embeddedInCapsule
    z: embeddedInCapsule ? 1 : 9200

    property int cols: Math.max(24, Math.floor(width / 26))
    property int rows: Math.max(16, Math.floor(height / 26))
    property real cellW: width / cols
    property real cellH: height / rows
    property bool paused: false

    property var p1Body: [{x: 8, y: 8}, {x: 7, y: 8}, {x: 6, y: 8}]
    property var p1Dir: ({x: 1, y: 0})
    property int p1Score: 0

    property var p2Body: [{x: 18, y: 12}, {x: 19, y: 12}, {x: 20, y: 12}]
    property var p2Dir: ({x: -1, y: 0})
    property int p2Score: 0

    property var apple: ({x: 13, y: 10})

    function resetGame() {
        p1Body = [{x: 6, y: 7}, {x: 5, y: 7}, {x: 4, y: 7}];
        p1Dir = {x: 1, y: 0};
        p1Score = 0;
        p2Body = [{x: Math.max(12, cols - 7), y: 11}, {x: Math.max(13, cols - 6), y: 11}, {x: Math.max(14, cols - 5), y: 11}];
        p2Dir = {x: -1, y: 0};
        p2Score = 0;
        spawnApple();
        paused = false;
        snakeOverlay.forceActiveFocus();
        snakeCanvas.requestPaint();
    }

    function spawnApple() {
        apple = {
            x: 2 + Math.floor(Math.random() * Math.max(4, cols - 4)),
            y: 3 + Math.floor(Math.random() * Math.max(4, rows - 5))
        };
    }

    function stepSnake(body, dir, isP1) {
        var nx = (body[0].x + dir.x + cols) % cols;
        var ny = (body[0].y + dir.y + rows) % rows;
        var next = [{x: nx, y: ny}];
        var ate = (nx === apple.x && ny === apple.y);
        var limit = ate ? body.length : body.length - 1;
        for (var i = 0; i < limit; ++i) next.push(body[i]);
        if (ate) {
            if (isP1) p1Score += 10; else p2Score += 10;
            spawnApple();
        }
        return next;
    }

    onVisibleChanged: {
        if (visible) resetGame();
    }

    focus: visible
    Keys.onPressed: function(event) {
        if (event.key === Qt.Key_Escape) { snakeOverlay.visible = false; event.accepted = true; return; }
        if (event.key === Qt.Key_Space)  { snakeOverlay.paused = !snakeOverlay.paused; event.accepted = true; return; }
        // Spieler 1: Pfeiltasten
        if (event.key === Qt.Key_Up    && p1Dir.y !== 1)  { p1Dir = {x: 0, y: -1}; event.accepted = true; }
        if (event.key === Qt.Key_Down  && p1Dir.y !== -1) { p1Dir = {x: 0, y: 1};  event.accepted = true; }
        if (event.key === Qt.Key_Left  && p1Dir.x !== 1)  { p1Dir = {x: -1, y: 0}; event.accepted = true; }
        if (event.key === Qt.Key_Right && p1Dir.x !== -1) { p1Dir = {x: 1, y: 0};  event.accepted = true; }
        // Spieler 2: WASD
        if (event.key === Qt.Key_W && p2Dir.y !== 1)  { p2Dir = {x: 0, y: -1}; event.accepted = true; }
        if (event.key === Qt.Key_S && p2Dir.y !== -1) { p2Dir = {x: 0, y: 1};  event.accepted = true; }
        if (event.key === Qt.Key_A && p2Dir.x !== 1)  { p2Dir = {x: -1, y: 0}; event.accepted = true; }
        if (event.key === Qt.Key_D && p2Dir.x !== -1) { p2Dir = {x: 1, y: 0};  event.accepted = true; }
    }

    Timer {
        interval: 115
        running: snakeOverlay.visible && !snakeOverlay.paused
        repeat: true
        onTriggered: {
            snakeOverlay.p1Body = snakeOverlay.stepSnake(snakeOverlay.p1Body, snakeOverlay.p1Dir, true);
            snakeOverlay.p2Body = snakeOverlay.stepSnake(snakeOverlay.p2Body, snakeOverlay.p2Dir, false);
            snakeCanvas.requestPaint();
        }
    }

    Canvas {
        id: snakeCanvas
        anchors.fill: parent
        onPaint: {
            var ctx = getContext("2d");
            ctx.clearRect(0, 0, width, height);

            // Leucht-Sternfrucht
            ctx.fillStyle = Design.starColor.toString();
            ctx.beginPath();
            ctx.arc((snakeOverlay.apple.x + 0.5) * snakeOverlay.cellW,
                    (snakeOverlay.apple.y + 0.5) * snakeOverlay.cellH,
                    Math.min(snakeOverlay.cellW, snakeOverlay.cellH) * 0.42, 0, Math.PI * 2);
            ctx.fill();

            // Spieler 1 (Akzentfarbe)
            ctx.fillStyle = Design.accent.toString();
            for (var i = 0; i < snakeOverlay.p1Body.length; ++i) {
                var b1 = snakeOverlay.p1Body[i];
                ctx.fillRect(b1.x * snakeOverlay.cellW + 2, b1.y * snakeOverlay.cellH + 2, snakeOverlay.cellW - 4, snakeOverlay.cellH - 4);
            }

            // Spieler 2 (Gold/Sternfarbe)
            ctx.fillStyle = Design.warningFg.toString();
            for (var j = 0; j < snakeOverlay.p2Body.length; ++j) {
                var b2 = snakeOverlay.p2Body[j];
                ctx.fillRect(b2.x * snakeOverlay.cellW + 2, b2.y * snakeOverlay.cellH + 2, snakeOverlay.cellW - 4, snakeOverlay.cellH - 4);
            }
        }
    }

    // Kompaktes Glas-Scoreboard oben mittig
    MxCard {
        anchors.top: parent.top
        anchors.topMargin: 12
        anchors.horizontalCenter: parent.horizontalCenter
        width: hudRow.implicitWidth + 24
        implicitHeight: 40
        padding: 8

        RowLayout {
            id: hudRow
            anchors.fill: parent
            spacing: 12
            Text {
                text: "🐍 Glas-Snake · P1 (Pfeile): " + snakeOverlay.p1Score + "  |  P2 (WASD): " + snakeOverlay.p2Score
                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium
            }
            MxButton { compact: true; text: snakeOverlay.paused ? "▶ Weiter" : "⏸ Pause"; onClicked: { snakeOverlay.paused = !snakeOverlay.paused; snakeOverlay.forceActiveFocus(); } }
            MxButton { compact: true; text: "🔄 Neu"; onClicked: snakeOverlay.resetGame() }
            MxButton { compact: true; variant: "danger"; text: "✕ Beenden"; onClicked: snakeOverlay.visible = false }
        }
    }
}
