import Matrixel.Native 1.0
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

MxPopover {
    id: appsPop
    preferredWidth: 360
    maxHeight: 520
    desiredContentHeight: 450

    function ic(k, fb) { void(Design.iconRevision); return Design.icon(k, fb || ""); }

    readonly property var osPrograms: [
        { appType: "heimat",     icon: "🏠",                     title: "Heimat-Gefährte",      sub: "Freies Plaudern mit Augen & Stimme (0 € lokal)" },
        { appType: "files",      icon: ic("os.folderNew", "📁"), title: "Dateimanager",        sub: "Heimat, Split-View & Vorschau" },
        { appType: "calendar",   icon: "📅",                     title: "Kalender",             sub: "Haushalt, Privat & AT-Feiertage" },
        { appType: "easel",      icon: ic("os.atelier", "🎨"),   title: "Bild-Atelier",         sub: "Leinwand, Leuchttisch & KI-Malerei" },
        { appType: "sketch",     icon: ic("os.sketch", "✒"),     title: "Skizzenbrett",         sub: "4 Welten: Kind, Philosoph & Technik" },
        { appType: "todos",      icon: ic("os.todos", "☑"),      title: "Aufgaben & To-Do",     sub: "Listen, Wichtig-Filter & Pi-Sync" },
        { appType: "notes",      icon: ic("os.notes", "📋"),     title: "Notizen & To-Do",      sub: "Aufgaben, Pinwand & Pi-Sync" },
        { appType: "librarian",  icon: ic("os.bibliothekar","📚"),title: "Haus-Bibliothekar",   sub: "Volltext über Chats & Dateien" },
        { appType: "terminal",   icon: "💻",                     title: "Kernel-Terminal",      sub: "Natives C++20 PTY-Terminal" },
        { appType: "cockpit",    icon: "🎛",                     title: "System & 1-TB-Pi",     sub: "Audio, Netzwerk, GPU & Server" },
        { appType: "memory",     icon: ic("model.thinking","🧠"),title: "KI-Gedächtnis",        sub: "3 Schichten & Wissens-Datenbank" },
        { appType: "conference", icon: ic("os.conference", "🎙"),title: "KI-Konferenz",         sub: "Runder Tisch mit mehreren KIs" },
        { appType: "orchester",  icon: "🎻",                     title: "Lokales KI-Orchester", sub: "0-€-Musiker & Datenschutz-Zöllner" },
        { appType: "tools",      icon: ic("os.tools", "🧮"),     title: "Rechner & Wecker",     sub: "Kompakt-Werkzeuge" },
        { appType: "apps",       icon: "🧩",                     title: "Steckdosen-Apps",      sub: "Mini-SDK Erweiterungen" },
        { appType: "tigerente",  icon: ic("os.tigerente", "🐯"), title: "Tigerente & Stimme",   sub: "Barrierefreie Hilfe & 6 Sprachen" },
        { appType: "snake",      icon: "🐍",                     title: "2P Glas-Snake",        sub: "Wohnzimmer-Spiel im Fenster" },
        { appType: "trash",      icon: "🗑",                     title: "Papierkorb & Umzug",   sub: "Alles-Retter & 7-Tage-Backup" },
        { appType: "ai-center",      icon: ic("model.thinking","🎻"),title: "KI-Zentrale & Orchester",sub: "Rollen, 28 Musiker, Motoren & Stimme" },
        { appType: "network-center", icon: ic("os.network", "🌐"),   title: "Haus & Netzwerk",       sub: "1-TB-Pi, Tailscale, Funk & Firewall" },
        { appType: "settings",       icon: ic("os.settings", "⚙"),   title: "System-Einstellungen",  sub: "Aussehen, Profile/Delta & Linux-Root" }
    ]

    contentItem: ColumnLayout {
        spacing: 6

        Text {
            text: "PROGRAMME (KLICK = FENSTER · ⛶ = HAUPTBÜHNE)"
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 10
            font.weight: Font.Medium
            font.letterSpacing: 0.6
        }

        ListView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 4
            model: appsPop.osPrograms
            delegate: Rectangle {
                width: ListView.view.width
                height: 38
                radius: Design.radiusInput
                color: rowMa.containsMouse ? Design.withAlpha(Design.accent, 0.14) : Design.withAlpha(Design.cardBg, 0.65)
                border.width: 1
                border.color: rowMa.containsMouse ? Design.accent : Design.cardBorder

                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 10
                    anchors.rightMargin: 8
                    spacing: 8

                    Text { text: modelData.icon; font.pixelSize: 14; color: Design.textPrimary }

                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        Text {
                            text: modelData.title
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }
                        Text {
                            text: modelData.sub
                            color: Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }
                    }

                    MxButton {
                        compact: true
                        variant: "ghost"
                        text: appsPop.ic("windowBead.fullscreen", "⛶")
                        tooltip: "Direkt groß auf der Hauptbühne öffnen"
                        z: 3
                        onClicked: {
                            appsPop.close();
                            if (modelData.appType === "easel") DesktopGrid.openAtelierWorkspace(Easel.activePortfolioName, modelData.icon);
                        else DesktopGrid.spawnFullStageCapsule(modelData.appType, modelData.title, modelData.icon, "");
                        }
                    }
                }

                MouseArea {
                    id: rowMa
                    anchors.fill: parent
                    anchors.rightMargin: 38
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        appsPop.close();
                        if (modelData.appType === "easel") DesktopGrid.openAtelierWorkspace(Easel.activePortfolioName, modelData.icon);
                        else DesktopGrid.spawnCapsule(modelData.appType, modelData.title, modelData.icon, "", false);
                    }
                }
            }
        }
    }
}
