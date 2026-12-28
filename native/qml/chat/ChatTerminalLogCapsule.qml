import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

/**
 * Kompakte, standardmäßig eingeklappte Beleg-Kapsel für [Terminal ...]-Nachrichten,
 * damit der Lese-Korridor im Chat ruhig und übersichtlich bleibt.
 */
Rectangle {
    id: termCap
    property string rawContent: ""
    property bool expanded: false

    readonly property string headerSummary: {
        var lines = String(rawContent || "").split("\n");
        var first = lines.length > 0 ? lines[0].trim() : "[Terminal]";
        var lineCnt = Math.max(0, lines.length - 1);
        return first + " · " + lineCnt + " Zeilen";
    }

    width: parent ? parent.width : 520
    implicitHeight: capCol.implicitHeight + 14
    radius: Design.radiusCard
    color: Design.withAlpha(Design.surfaceElevated, 0.72)
    border.width: 1
    border.color: Design.cardBorder

    ColumnLayout {
        id: capCol
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.margins: 7
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            Text {
                text: "💻"
                font.pixelSize: 13
            }

            Text {
                Layout.fillWidth: true
                text: termCap.headerSummary
                color: Design.textSecondary
                font.family: Design.fontMono
                font.pixelSize: 11
                elide: Text.ElideRight
            }

            MxButton {
                compact: true
                variant: "soft"
                label: termCap.expanded ? "Einklappen ▴" : "Ausgabe zeigen ▾"
                onClicked: termCap.expanded = !termCap.expanded
            }
        }

        Rectangle {
            visible: termCap.expanded
            Layout.fillWidth: true
            implicitHeight: Math.min(260, logEdit.contentHeight + 14)
            radius: Math.max(6, Design.radiusSm)
            color: Design.withAlpha(Design.bg, 0.75)
            border.width: 1
            border.color: Design.divider
            clip: true

            Flickable {
                anchors.fill: parent
                anchors.margins: 7
                contentWidth: width
                contentHeight: logEdit.contentHeight
                clip: true

                TextEdit {
                    id: logEdit
                    width: parent.width
                    readOnly: true
                    selectByMouse: true
                    wrapMode: TextEdit.WrapAnywhere
                    text: termCap.rawContent
                    color: Design.textMuted
                    font.family: Design.fontMono
                    font.pixelSize: 11
                }
            }
        }
    }
}
