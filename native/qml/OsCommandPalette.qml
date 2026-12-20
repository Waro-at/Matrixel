import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: paletteOverlay
    anchors.fill: parent
    visible: false
    color: Design.overlayBackdrop
    z: 960

    property string query: ""
    signal openModelSelectorRequested()
    signal openDesignSwitcherRequested()
    signal openConferenceRequested()
    signal openSnakeRequested()
    signal jumpRightTabRequested(int tabIdx)
    signal toggleFileSplitRequested()

    readonly property var allCommands: [
        { act: "settings",   icon: "⚙️", title: "System- & KI-Einstellungen öffnen (Strg+,)" },
        { act: "wohnzimmer", icon: "🏠", title: "Bühne: Wohnzimmer-Schreibtisch + Snap-Chat" },
        { act: "splitStage", icon: "◫",  title: "Bühne: 2-Spalten Entwickler-Werkbank (Chat | C++)" },
        { act: "romana",     icon: "🌸", title: "Profil wechseln: Romana (Atelier & Wohnzimmer)" },
        { act: "walter",     icon: "🦊", title: "Profil wechseln: Walter (Admin & Entwicklung)" },
        { act: "newChat",    icon: "＋", title: "Neues KI-Gespräch starten (Strg+N)" },
        { act: "models",     icon: "🎻", title: "KI-Modell wählen (Strg+M)" },
        { act: "autoOrch",   icon: "⚡", title: "KI-Orchester lokal für 0,00 € optimal besetzen" },
        { act: "designs",    icon: "🎨", title: "12 Design-Welten & Hell/Dunkel öffnen" },
        { act: "toggleDark", icon: "🌓", title: "Hell- / Dunkel-Modus umschalten" },
        { act: "term",       icon: "💻", title: "Zum C++20 Kernel-PTY-Terminal springen" },
        { act: "cockpit",    icon: "🎛️", title: "Zum Radeon RX 9070 XT System-Cockpit springen" },
        { act: "files",      icon: "📁", title: "Dateimanager & Split-Commander (F3) öffnen" },
        { act: "calendar",   icon: "📅", title: "Wohnzimmer- & Privat-Kalender öffnen" },
        { act: "atelier",    icon: "🎨", title: "Bild-Atelier als Fenster öffnen" },
        { act: "memory",     icon: "🧠", title: "KI-Gedächtnis & Wissens-Datenbank öffnen" },
        { act: "sketch",     icon: "🖌️", title: "C++20 4-Welten-Skizzenatelier öffnen (Kind/Philosoph/Technik)" },
        { act: "librarian",  icon: "📚", title: "Haus-Bibliothekar (Volltext über Tresor & Heimat) öffnen" },
        { act: "conference", icon: "🎙️", title: "KI-Konferenz (Runder Tisch mit mehreren KIs) starten" },
        { act: "tigerente",  icon: "🐯", title: "Tigerenten-Hilfe & 6-Sprachen-Stimme (Lebenshilfe) öffnen" },
        { act: "trash",      icon: "🗑️", title: "Alles-Retter Papierkorb, 7d-Backup & Linux-Umzug öffnen" },
        { act: "snake",      icon: "🐍", title: "2-Spieler Wohnzimmer-Glas-Snake über dem Schreibtisch spielen" },
        { act: "board",      icon: "📋", title: "To-Do-Board & 1-TB-Pi Heim-Sync öffnen" },
        { act: "snapshot",   icon: "🛡️", title: "Atomaren SQLite-Tresor-Snapshot sichern" },
        { act: "kiosk",      icon: "🖥️", title: "Vollbild-Kiosk ein-/ausschalten (F11)" }
    ]

    function filteredList() {
        var q = paletteOverlay.query.trim().toLowerCase();
        if (q.length === 0) return paletteOverlay.allCommands;
        var out = [];
        for (var i = 0; i < paletteOverlay.allCommands.length; ++i) {
            if (paletteOverlay.allCommands[i].title.toLowerCase().indexOf(q) !== -1)
                out.push(paletteOverlay.allCommands[i]);
        }
        return out;
    }

    function openPalette() {
        paletteOverlay.query = "";
        cmdSearch.text = "";
        paletteOverlay.visible = true;
        cmdSearch.forceActiveFocus();
    }

    function runCommand(act) {
        paletteOverlay.visible = false;
        if (act === "settings") StageCtrl.focusMode = 4;
        else if (act === "wohnzimmer") StageCtrl.focusMode = 0;
        else if (act === "splitStage") StageCtrl.focusMode = 1;
        else if (act === "romana") { SettingsEngine.switchUserProfile("Romana"); StageCtrl.showOsToast("🌸 Willkommen Romana!"); }
        else if (act === "walter") { SettingsEngine.switchUserProfile("Walter"); StageCtrl.showOsToast("🦊 Willkommen Walter!"); }
        else if (act === "newChat") AiEngine.createNewConversation();
        else if (act === "models") paletteOverlay.openModelSelectorRequested();
        else if (act === "autoOrch") StageCtrl.showOsToast(SettingsEngine.autoAssignLocalOrchestra());
        else if (act === "designs") paletteOverlay.openDesignSwitcherRequested();
        else if (act === "toggleDark") Design.toggleDarkMode();
        else if (act === "term") paletteOverlay.jumpRightTabRequested(0);
        else if (act === "cockpit") paletteOverlay.jumpRightTabRequested(1);
        else if (act === "files") { paletteOverlay.jumpRightTabRequested(2); paletteOverlay.toggleFileSplitRequested(); }
        else if (act === "calendar") DesktopGrid.spawnCapsule("calendar", "Kalender", "📅", "", false);
        else if (act === "atelier") DesktopGrid.spawnCapsule("easel", Easel.activePortfolioName, "🎨", "", false);
        else if (act === "memory") DesktopGrid.spawnCapsule("memory", "KI-Gedächtnis", "🧠", "", false);
        else if (act === "sketch") { StageCtrl.focusMode = 0; DesktopGrid.spawnCapsule("sketch", "Skizzenatelier", "🖌️", "", false); }
        else if (act === "librarian") { StageCtrl.focusMode = 0; DesktopGrid.spawnCapsule("librarian", "Bibliothekar", "📚", "", false); }
        else if (act === "conference") paletteOverlay.openConferenceRequested();
        else if (act === "tigerente") { StageCtrl.focusMode = 0; DesktopGrid.spawnCapsule("tigerente", "Tigerente & Stimme", "🐯", "", false); }
        else if (act === "trash") { StageCtrl.focusMode = 0; DesktopGrid.spawnCapsule("trash", "Papierkorb & Backup", "🗑️", "", false); }
        else if (act === "snake") paletteOverlay.openSnakeRequested();
        else if (act === "board") paletteOverlay.jumpRightTabRequested(4);
        else if (act === "snapshot") Vault.createVaultSnapshot();
        else if (act === "kiosk") DisplayPolkit.toggleFullscreenKiosk();
    }

    MouseArea { anchors.fill: parent; onClicked: paletteOverlay.visible = false }

    MxCard {
        width: Math.min(parent.width - 80, 620)
        height: Math.min(parent.height - 100, 480)
        anchors.horizontalCenter: parent.horizontalCenter
        y: 68
        activeHighlight: true
        padding: 14

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            anchors.fill: parent; spacing: 10
            RowLayout {
                Layout.fillWidth: true; spacing: 8
                MxInput {
                    id: cmdSearch; Layout.fillWidth: true
                    placeholderText: "⚡ Matrixel OS-Befehl tippen (Enter = Ausführen, Esc = Schließen)…"
                    onTextChanged: paletteOverlay.query = text
                    Keys.onEscapePressed: paletteOverlay.visible = false
                    Keys.onReturnPressed: {
                        var list = paletteOverlay.filteredList();
                        if (list.length > 0) paletteOverlay.runCommand(list[0].act);
                    }
                }
                MxButton { compact: true; variant: "danger"; text: "Esc"; onClicked: paletteOverlay.visible = false }
            }

            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true; spacing: 4
                model: paletteOverlay.filteredList()
                delegate: MxCard {
                    width: ListView.view.width; height: 40; clickable: true; padding: 8
                    onClicked: paletteOverlay.runCommand(modelData.act)
                    RowLayout {
                        anchors.fill: parent; spacing: 10
                        Text { text: modelData.icon; font.pixelSize: 15 }
                        Text { text: modelData.title; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.bold: true; Layout.fillWidth: true }
                    }
                }
            }
        }
    }
}
