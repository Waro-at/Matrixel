import QtQuick
import QtQuick.Layouts

Rectangle {
    id: codeCard
    property string language: "bash"
    property string codeText: ""
    property bool canExecutePty: true
    property bool ptyUnlocked: true
    signal copyRequested(string code)
    signal runInPtyRequested(string code)
    signal runOnPiRequested(string code)

    implicitHeight: mainCol.implicitHeight
    radius: Design.radiusInput
    color: Design.codeBg
    border.width: Math.max(1, Design.borderWidth)
    border.color: Design.codeBorder
    clip: true

    ColumnLayout {
        id: mainCol
        width: parent.width
        spacing: 0

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 32
            color: Design.codeHeaderBg

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 10
                anchors.rightMargin: 8
                spacing: 6

                Text {
                    text: "⌨️ " + (codeCard.language.length > 0 ? codeCard.language : "code")
                    color: Design.accent
                    font.family: Design.fontMono
                    font.pixelSize: 11
                    font.weight: Font.Medium
                    Layout.fillWidth: true
                }

                MxButton {
                    compact: true
                    variant: "ghost"
                    iconText: "📋"
                    text: "Kopieren"
                    tooltip: "Codeblock in die Zwischenablage kopieren"
                    onClicked: codeCard.copyRequested(codeCard.codeText)
                }

                MxButton {
                    visible: codeCard.canExecutePty
                    compact: true
                    variant: codeCard.ptyUnlocked ? "primary" : "soft"
                    iconText: codeCard.ptyUnlocked ? "⚡" : "🔒"
                    text: codeCard.ptyUnlocked ? "Im C++-PTY" : "PTY gesperrt"
                    tooltip: codeCard.ptyUnlocked
                             ? "Direkt im echten C++20 Linux-Kernel-PTY ausführen"
                             : "Oben in der Systemleiste das PTY-Schloss öffnen"
                    onClicked: codeCard.runInPtyRequested(codeCard.codeText)
                }

                MxButton {
                    visible: codeCard.canExecutePty && codeCard.ptyUnlocked
                    compact: true
                    variant: "soft"
                    iconText: "🍓"
                    text: "1-TB-Pi"
                    tooltip: "Per SSH auf dem 1-TB-Raspberry-Pi (192.168.0.145) im PTY ausführen"
                    onClicked: codeCard.runOnPiRequested(codeCard.codeText)
                }
            }
        }

        Rectangle {
            Layout.fillWidth: true
            height: 1
            color: Design.codeBorder
        }

        TextEdit {
            Layout.fillWidth: true
            Layout.margins: 10
            readOnly: true
            selectByMouse: true
            wrapMode: TextEdit.Wrap
            text: codeCard.codeText
            color: Design.codeFg
            selectionColor: Design.selectionBg
            selectedTextColor: Design.selectionFg
            font.family: Design.fontMono
            font.pixelSize: 12
        }
    }
}
