import QtQuick
import QtQuick.Layouts
import "../components"

Flow {
    id: stripRoot
    property var spellIssues: []
    property string undoLabel: ""
    signal undoRequested()
    signal applyReplacement(int startPos, int length, string replacement)
    signal wordLearned()

    visible: (stripRoot.spellIssues && stripRoot.spellIssues.length > 0) || stripRoot.undoLabel.length > 0
    spacing: 6

    MxButton {
        visible: stripRoot.undoLabel.length > 0
        compact: true
        iconText: "↺"
        text: "Rückgängig (" + stripRoot.undoLabel + ")"
        tooltip: "Stellt deine ursprüngliche Schreibweise sofort wieder her"
        onClicked: stripRoot.undoRequested()
    }

    Repeater {
        model: stripRoot.spellIssues
        delegate: Rectangle {
            height: 24
            width: spRow.implicitWidth + 14
            radius: 12
            color: Design.withAlpha(Design.surface, 0.92)
            border.width: 1
            border.color: Design.warningFg

            RowLayout {
                id: spRow
                anchors.centerIn: parent
                spacing: 5
                Text {
                    text: "✍️ „" + modelData.word + "“" + (modelData.best ? (" → " + modelData.best) : "")
                    color: Design.textPrimary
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
                    text: "＋Wort"
                    color: Design.accent
                    font.pixelSize: 10
                    font.bold: true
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
