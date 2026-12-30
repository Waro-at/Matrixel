import QtQuick
import QtQuick.Layouts
import "../components"

Item {
    id: stripRoot
    property var spellIssues: []
    property string undoLabel: ""
    signal undoRequested()
    signal applyReplacement(int startPos, int length, string replacement)
    signal wordLearned()

    readonly property bool hasContent: (stripRoot.spellIssues && stripRoot.spellIssues.length > 0) || stripRoot.undoLabel.length > 0
    visible: hasContent
    implicitHeight: hasContent ? 24 : 0
    implicitWidth: 120

    Flickable {
        id: spellFlick
        anchors.fill: parent
        clip: true
        contentWidth: spellRow.implicitWidth + 4
        contentHeight: height
        flickableDirection: Flickable.HorizontalFlick
        boundsBehavior: Flickable.StopAtBounds

        WheelHandler {
            acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
            onWheel: function(event) {
                var maxX = Math.max(0, spellFlick.contentWidth - spellFlick.width);
                if (maxX <= 0) return;
                var delta = (Math.abs(event.angleDelta.x) > Math.abs(event.angleDelta.y))
                            ? event.angleDelta.x : event.angleDelta.y;
                if (delta === 0) return;
                spellFlick.contentX = Math.max(0, Math.min(maxX, spellFlick.contentX - (delta / 120.0) * 64));
                event.accepted = true;
            }
        }

        Row {
            id: spellRow
            height: parent.height
            spacing: 6

            MxButton {
                anchors.verticalCenter: parent.verticalCenter
                visible: stripRoot.undoLabel.length > 0
                compact: true
                iconText: "↺"
                label: "Rückgängig (" + stripRoot.undoLabel + ")"
                tooltip: "Stellt deine ursprüngliche Schreibweise sofort wieder her"
                onClicked: stripRoot.undoRequested()
            }

            Repeater {
                model: stripRoot.spellIssues
                delegate: Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    height: 22
                    width: spRow.implicitWidth + 14
                    radius: Math.min(height * 0.5, Design.radiusChip)
                    color: Design.withAlpha(Design.surface, 0.94)
                    border.width: 1
                    border.color: Design.warningFg

                    Row {
                        id: spRow
                        anchors.centerIn: parent
                        spacing: 5
                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: "✍️ „" + modelData.word + "“" + (modelData.best ? (" → " + modelData.best) : "")
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    if (modelData.best && modelData.best.length > 0)
                                        stripRoot.applyReplacement(modelData.start, modelData.length, modelData.best);
                                }
                            }
                        }
                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: "＋Wort"
                            color: Design.accent
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            font.weight: Font.Medium
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    SpellChecker.addUserWord(modelData.word);
                                    stripRoot.wordLearned();
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
