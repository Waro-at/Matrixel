import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ColumnLayout {
    id: termRoot
    spacing: 8

    Flow {
        Layout.fillWidth: true
        spacing: 6

        MxCard {
            tintRole: PtyTerm.running ? "emerald" : "rose"
            padding: 6
            implicitHeight: 28
            implicitWidth: ptyBadgeText.implicitWidth + 16
            Text {
                id: ptyBadgeText
                anchors.centerIn: parent
                text: PtyTerm.running
                    ? ("⚡ Kernel-PTY " + PtyTerm.ptyDevice + " · PID " + PtyTerm.shellPid)
                    : "⏹️ Shell beendet"
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 11
                font.weight: Font.Medium
            }
        }

        MxButton {
            compact: true; iconText: "⚙️"; text: "Repo"
            tooltip: "Ins Matrixel-Hauptverzeichnis wechseln"
            onClicked: PtyTerm.sendCommand("cd \"" + PtyTerm.repoPath() + "\" && pwd && ls -la")
        }

        MxButton {
            compact: true; iconText: "👤"; text: "Heimat"
            tooltip: "In deinen Matrixel-Heimat-Ordner wechseln"
            onClicked: PtyTerm.sendCommand("cd \"" + PtyTerm.heimatPath() + "\" && pwd && ls -la")
        }

        MxButton {
            compact: true; iconText: "🍓"; text: "1-TB-Pi Check"
            tooltip: "Live-Status des 1-TB-Raspberry-Pi per SSH abfragen"
            onClicked: PtyTerm.sendCommand("ssh -o ConnectTimeout=3 matrixel@192.168.0.145 'hostname && uptime && df -h /'")
        }

        MxButton {
            compact: true; variant: "danger"; iconText: "⛔"; text: "Strg+C"
            tooltip: "Laufenden Befehl im PTY abbrechen (SIGINT)"
            onClicked: PtyTerm.sendCtrlC()
        }

        MxButton {
            compact: true; iconText: "🧹"; text: "Leeren"
            onClicked: PtyTerm.clearScreen()
        }

        MxButton {
            compact: true; iconText: "🔄"; text: "Neu"
            tooltip: "Frische Bash-Session im Kernel-PTY starten"
            onClicked: PtyTerm.startShell(PtyTerm.repoPath())
        }
    }

    // ECHTE TERMINAL-AUSGABEFLÄCHE (gebunden an Design.codeBg / Design.codeFg!)
    Rectangle {
        id: viewportBox
        Layout.fillWidth: true
        Layout.fillHeight: true
        radius: Design.radiusCard
        color: Design.codeBg
        border.color: Design.codeBorder
        border.width: Math.max(1, Design.borderWidth)
        clip: true

        onWidthChanged: {
            var estCols = Math.max(40, Math.floor((width - 24) / 7.8));
            var estRows = Math.max(10, Math.floor((height - 20) / 17));
            PtyTerm.resizeTerminal(estCols, estRows);
        }
        onHeightChanged: {
            var estCols = Math.max(40, Math.floor((width - 24) / 7.8));
            var estRows = Math.max(10, Math.floor((height - 20) / 17));
            PtyTerm.resizeTerminal(estCols, estRows);
        }

        ScrollView {
            anchors.fill: parent
            anchors.margins: 10
            clip: true

            TextArea {
                readOnly: true
                selectByMouse: true
                wrapMode: TextEdit.WrapAnywhere
                text: StageCtrl.kiLockRightColumn
                    ? "🔒 HARDWARE-KI-SCHLOSS AKTIV — Terminal-Inhalt abgeschirmt."
                    : PtyTerm.outputText
                color: Design.codeFg
                selectionColor: Design.selectionBg
                selectedTextColor: Design.selectionFg
                font.family: Design.fontMono
                font.pixelSize: 13
                background: null
                onTextChanged: cursorPosition = length
            }
        }
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: 8

        MxInput {
            id: cmdInput
            Layout.fillWidth: true
            font.family: Design.fontMono
            placeholderText: "Befehl direkt an Kernel-PTY senden (Enter = Ausführen, ↑/↓ = Historie, Tab = Vervollständigen)…"
            Keys.onReturnPressed: { PtyTerm.sendCommand(cmdInput.text); cmdInput.text = ""; }
            Keys.onEnterPressed:  { PtyTerm.sendCommand(cmdInput.text); cmdInput.text = ""; }
            Keys.onUpPressed: PtyTerm.sendRaw("\x1b[A")
            Keys.onDownPressed: PtyTerm.sendRaw("\x1b[B")
            Keys.onTabPressed: function(event) {
                PtyTerm.sendRaw(cmdInput.text + "\t");
                cmdInput.text = "";
                event.accepted = true;
            }
        }

        MxButton {
            variant: "primary"
            iconText: "⏎"
            text: "Ausführen"
            onClicked: {
                PtyTerm.sendCommand(cmdInput.text);
                cmdInput.text = "";
                cmdInput.forceActiveFocus();
            }
        }
    }
}
