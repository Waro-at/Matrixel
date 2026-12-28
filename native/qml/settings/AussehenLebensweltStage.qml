import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    property int activeColorSlot: 1
    property bool savedTriosOpen: false

    id: visRoot
    spacing: 14

    readonly property bool isNarrow: width < 520

    readonly property var accentSwatches: [
        { hex: "",        name: "Original (Design-Werksfarbe)" },
        { hex: "#10b981", name: "Smaragd" },
        { hex: "#0ea5e9", name: "Himmelblau" },
        { hex: "#2563eb", name: "Kobalt" },
        { hex: "#6366f1", name: "Indigo" },
        { hex: "#8b5cf6", name: "Violett" },
        { hex: "#ec4899", name: "Himbeere" },
        { hex: "#f43f5e", name: "Koralle" },
        { hex: "#f97316", name: "Mandarine" },
        { hex: "#eab308", name: "Sonnengelb" },
        { hex: "#65a30d", name: "Wiesengrün" },
        { hex: "#14b8a6", name: "Türkis" },
        { hex: "#b45309", name: "Warmes Holz" }
    ]

    // 1. Erscheinungsbild, Original-Stimmung, Farbkugeln & 12 Design-Welten
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 12

            Text {
                Layout.fillWidth: true
                text: "🎨 Erscheinungsbild, Lieblingsfarbe & 12 Welten"
                color: Design.text
                font.family: Design.fontSans
                font.pixelSize: 14
                font.bold: true
                wrapMode: Text.WordWrap
            }

            // Lichtstimmung sauber darunter (inkl. "Original", damit Matrix echt dunkel-grün bleibt!)
                        RowLayout {
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: [
                        { idx: 0, label: "① Fläche", col: Design.bg },
                        { idx: 1, label: "② Haupt-Akzent", col: Design.accent },
                        { idx: 2, label: "③ Glanz-Akzent", col: Design.accent2 }
                    ]
                    delegate: Rectangle {
                        height: 28; width: slotR.implicitWidth + 14; radius: 14
                        color: visRoot.activeColorSlot === modelData.idx ? Design.accentSoft : Design.surfaceAlt
                        border.width: visRoot.activeColorSlot === modelData.idx ? 2 : 1
                        border.color: visRoot.activeColorSlot === modelData.idx ? Design.accent : Design.border
                        RowLayout {
                            id: slotR; anchors.centerIn: parent; spacing: 6
                            Rectangle { width: 13; height: 13; radius: 7; color: modelData.col; border.width: 1; border.color: "#66ffffff" }
                            Text { text: modelData.label; color: Design.textPrimary; font.pixelSize: 11; font.weight: Font.DemiBold }
                        }
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: visRoot.activeColorSlot = modelData.idx }
                    }
                }
            }
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: trioSavedCol.implicitHeight + 14
                radius: Design.radiusSm
                color: Design.surfaceAlt; border.width: 1; border.color: Design.border
                ColumnLayout {
                    id: trioSavedCol; anchors.fill: parent; anchors.margins: 7; spacing: 6
                    RowLayout {
                        Layout.fillWidth: true; spacing: 6
                        Rectangle {
                            Layout.fillWidth: true; height: 28; color: "transparent"
                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                text: (visRoot.savedTriosOpen ? "▾ " : "▸ ") + "🎨 Eigene Farb-Trios (" + Design.savedColorTrios.length + ")"
                                color: Design.textPrimary; font.pixelSize: 12; font.weight: Font.DemiBold
                            }
                            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: visRoot.savedTriosOpen = !visRoot.savedTriosOpen }
                        }
                        MxInput { id: newTrioName; Layout.preferredWidth: 145; placeholderText: "Name vergeben…" }
                        MxButton {
                            label: "＋ Speichern"; variant: "soft"; compact: true
                            onClicked: { Design.saveNamedColorTrio(newTrioName.text); newTrioName.text = ""; visRoot.savedTriosOpen = true }
                        }
                    }
                    ColumnLayout {
                        Layout.fillWidth: true; visible: visRoot.savedTriosOpen; spacing: 4
                        Repeater {
                            model: Design.savedColorTrios
                            delegate: Rectangle {
                                Layout.fillWidth: true; height: 32; radius: Design.radiusSm
                                color: Design.cardBg; border.width: 1; border.color: Design.border
                                RowLayout {
                                    anchors.fill: parent; anchors.leftMargin: 8; anchors.rightMargin: 6; spacing: 8
                                    Row {
                                        spacing: 3
                                        Rectangle { width: 13; height: 13; radius: 7; color: modelData.surface; border.width: 1; border.color: "#66888888" }
                                        Rectangle { width: 13; height: 13; radius: 7; color: modelData.accent; border.width: 1; border.color: "#66888888" }
                                        Rectangle { width: 13; height: 13; radius: 7; color: modelData.accent2; border.width: 1; border.color: "#66888888" }
                                    }
                                    Text { Layout.fillWidth: true; text: modelData.name; color: Design.textPrimary; font.pixelSize: 12; elide: Text.ElideRight }
                                    MxButton { label: "Wählen"; variant: "ghost"; compact: true; onClicked: Design.applySavedColorTrio(modelData.id) }
                                    MxButton { label: "✕"; variant: "ghost"; compact: true; onClicked: Design.deleteSavedColorTrio(modelData.id) }
                                }
                            }
                        }
                    }
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: [
                        { id: "original", label: "✨ Original-Stimmung" },
                        { id: "light",    label: "☀️ Hell" },
                        { id: "dark",     label: "🌙 Dunkel" },
                        { id: "system",   label: "🖥️ System" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: SettingsEngine.lightMood === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: {
                            SettingsEngine.lightMood = modelData.id;
                            if (modelData.id === "light") Design.isDark = false;
                            else if (modelData.id === "dark") Design.isDark = true;
                            else if (modelData.id === "original") {
                                var pid = Design.packId;
                                var darkPack = (pid === "matrix" || pid === "heavy-metal" || pid === "cosmos" || pid === "steampunk");
                                Design.isDark = darkPack;
                            }
                        }
                    }
                }
            }

            // Akzentfarben: Erste Kugel = "Original" mit klarem Label!
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 6

                Text {
                    text: Design.chameleonActive
                          ? "Farbton: Eigene Wunschfarbe aktiv (Klick auf 'Original' stellt Werksfarbe wieder her)"
                          : "Farbton: ✨ Original-Designfarbe aktiv"
                    color: Design.textMuted
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 8

                    Repeater {
                        model: visRoot.accentSwatches
                        delegate: Rectangle {
                            readonly property bool isOrigBtn: modelData.hex === ""
                            readonly property bool isCur: isOrigBtn
                                ? !Design.chameleonActive
                                : (Design.customAccentHex().toLowerCase() === String(modelData.hex).toLowerCase())

                            height: 30
                            width: isOrigBtn ? (origLbl.implicitWidth + 20) : 30
                            radius: 15
                            color: isOrigBtn ? Design.surfaceElevated : modelData.hex
                            border.width: isCur ? 2.5 : 1
                            border.color: isCur ? Design.accent : Design.border

                            Text {
                                id: origLbl
                                visible: parent.isOrigBtn
                                anchors.centerIn: parent
                                text: "✨ Original"
                                color: parent.isCur ? Design.accent : Design.text
                                font.pixelSize: 11
                                font.bold: parent.isCur
                            }

                            Rectangle {
                                visible: !parent.isOrigBtn && parent.isCur
                                anchors.centerIn: parent
                                width: 8; height: 8; radius: 4
                                color: "#ffffff"
                            }

                            MouseArea {
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onContainsMouseChanged: {
                                    if (containsMouse) Design.showGlobalTooltip(parent, modelData.name);
                                    else Design.hideGlobalTooltip(parent);
                                }
                                onClicked: {
                                    Design.setCustomAccentHex(modelData.hex);
                                    SettingsEngine.recordExternalChange("Akzentfarbe: " + modelData.name);
                                }
                            }
                        }
                    }
                }
            }

            // Design-Welten: Dynamisch 1, 2 oder 3 Spalten je nach Fensterbreite (0 "Ate... / Kla..."-Abhacken!)
            GridLayout {
                Layout.fillWidth: true
                columns: visRoot.width < 390 ? 1 : (visRoot.width < 600 ? 2 : 3)
                columnSpacing: 8
                rowSpacing: 8

                Repeater {
                    model: Design.availableThemes
                    delegate: Rectangle {
                        readonly property bool active: Design.activeId === modelData.id
                        Layout.fillWidth: true
                        implicitHeight: 58
                        radius: Math.min(16, Math.max(6, Design.radiusCard))
                        color: active ? Design.activeItemBg : Design.surfaceElevated
                        border.width: active ? 2 : 1
                        border.color: active ? Design.accent : Design.cardBorder

                        RowLayout {
                            anchors.fill: parent
                            anchors.margins: 10
                            spacing: 10

                            Rectangle {
                                width: 34; height: 34
                                radius: 10
                                color: modelData.previewCard || Design.cardBg
                                border.width: 1.5
                                border.color: modelData.accent || Design.accent
                                Text {
                                    anchors.centerIn: parent
                                    text: modelData.icon || "🎨"
                                    color: modelData.accent || Design.accent
                                    font.pixelSize: 14
                                    font.bold: true
                                }
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 2
                                Text {
                                    Layout.fillWidth: true
                                    text: (modelData.emoji ? (modelData.emoji + " ") : "") + (modelData.label || modelData.id)
                                    color: Design.text
                                    font.pixelSize: 12
                                    font.bold: true
                                    elide: Text.ElideRight
                                }
                                Text {
                                    Layout.fillWidth: true
                                    text: active ? "✓ Aktiv" : "Wählen"
                                    color: active ? Design.accent : Design.textMuted
                                    font.pixelSize: 10
                                    elide: Text.ElideRight
                                }
                            }
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                Design.selectPack(modelData.id);
                                if (SettingsEngine.lightMood === "original") {
                                    var pid = String(modelData.id);
                                    Design.isDark = (pid === "matrix" || pid === "heavy-metal" || pid === "cosmos" || pid === "steampunk");
                                }
                                SettingsEngine.recordExternalChange("Design-Welt: " + modelData.name);
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Schreibtisch-Hintergrund & Ecken (Text oben, Regler sauber mit MxSlider darunter!)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10

            Text {
                text: "🖼️ Schreibtisch-Hintergrund & Ecken"
                color: Design.text
                font.pixelSize: 14
                font.bold: true
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: Design.currentWallpapers
                    delegate: MxButton {
                        compact: true
                        variant: Design.activePatternId === modelData.id ? "primary" : "soft"
                        label: modelData.name
                        onClicked: Design.setWallpaperPreset(modelData.id)
                    }
                }
            }

            Text { text: "Hintergrund-Struktur:"; color: Design.textMuted; font.pixelSize: 12; font.bold: true }
            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: [
                        { id: "none",     label: "Ohne" },
                        { id: "paper",    label: "Papier" },
                        { id: "linen",    label: "Leinen" },
                        { id: "stripes",  label: "Sanfte Streifen" },
                        { id: "stardust", label: "Sterne" },
                        { id: "circuit",  label: "Platine" }
                    ]
                    delegate: MxButton {
                        compact: true
                        variant: Design.patternId === modelData.id ? "primary" : "soft"
                        label: modelData.label
                        onClicked: Design.patternId = modelData.id
                    }
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4
                Text {
                    text: "Abdunkelung: " + Math.round(Design.wallpaperDim * 100) + " %"
                    color: Design.text; font.pixelSize: 12
                }
                MxSlider {
                    Layout.fillWidth: true
                    from: 0; to: 80; stepSize: 1
                    value: Math.round(Design.wallpaperDim * 100)
                    onMoved: Design.wallpaperDim = value / 100.0
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4
                Text {
                    text: "Ecken-Rundung: " + (Design.cornerRadiusOverride < 0 ? (Design.radiusCard + " px (Original)") : (Design.cornerRadiusOverride + " px"))
                    color: Design.text; font.pixelSize: 12
                }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    MxSlider {
                        Layout.fillWidth: true
                        from: 0; to: 28; stepSize: 1
                        value: (Design.cornerRadiusOverride === undefined || Design.cornerRadiusOverride < 0) ? Number(Design.radiusCard || 12) : Number(Design.cornerRadiusOverride)
                        onMoved: Design.cornerRadiusOverride = Math.round(value)
                    }
                    MxButton {
                        visible: Design.cornerRadiusOverride >= 0
                        compact: true; variant: "soft"; label: "↺ Original"
                        onClicked: Design.cornerRadiusOverride = -1
                    }
                }
            }
        }
    }

    // 3. Mitwachsende Lebenswelt: EIGENE ZEILE PRO EINTRAG (Walters Wunsch: 0 Überlappung!)
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                text: "🌍 Mitwachsende Matrixel-Lebenswelt"
                color: Design.text
                font.pixelSize: 14
                font.bold: true
            }

            Repeater {
                model: [
                    { id: "kinder",        label: "🖍️ Kinder-Welt",                sub: "Große Symbole, geschützter Raum & spielerische Werkzeuge" },
                    { id: "wohnzimmer",    label: "🏠 Wohnzimmer",                 sub: "Ruhige, aufgeräumte Alltagsoberfläche für die ganze Familie" },
                    { id: "cockpit",       label: "🎛️ Cockpit / Profi",            sub: "Alle Diagnose-, Terminal-, Server- & Entwickler-Werkzeuge" },
                    { id: "barrierefrei",  label: "🐯 Barrierefrei (Tigerente)",   sub: "Magnet-Einrastung, Verweil-Klick & 1-Taster-Unterstützung" }
                ]
                delegate: Rectangle {
                    readonly property bool active: SettingsEngine.lifeWorld === modelData.id
                    Layout.fillWidth: true
                    implicitHeight: lwCol.implicitHeight + 16
                    radius: Math.min(12, Design.radiusBtn)
                    color: active ? Design.activeItemBg : Design.surfaceElevated
                    border.width: active ? 2 : 1
                    border.color: active ? Design.accent : Design.border

                    RowLayout {
                        anchors.fill: parent; anchors.margins: 10; spacing: 10
                        ColumnLayout {
                            id: lwCol
                            Layout.fillWidth: true; spacing: 2
                            Text { Layout.fillWidth: true; text: modelData.label; color: Design.text; font.pixelSize: 12; font.bold: true; wrapMode: Text.WordWrap }
                            Text { Layout.fillWidth: true; text: modelData.sub; color: Design.textMuted; font.pixelSize: 11; wrapMode: Text.WordWrap }
                        }
                        Text { visible: active; text: "✓"; color: Design.accent; font.pixelSize: 15; font.bold: true }
                    }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: SettingsEngine.lifeWorld = modelData.id }
                }
            }
        }
    }

    // 4. Oberflächen-Umfang & Kosten-Warner: Eigene saubere Zeile pro Option!
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                Layout.fillWidth: true
                text: "🔍 Oberflächen-Umfang & Kosten-Warner"
                color: Design.text
                font.pixelSize: 14
                font.bold: true
                wrapMode: Text.WordWrap
            }

            Repeater {
                model: [
                    { simple: false, label: "🎛️ Volle Ausstattung",    sub: "Alle Werkzeuge, Leisten und Schnellschalter sichtbar" },
                    { simple: true,  label: "🌿 Ruhiger Einfach-Modus", sub: "Reduziert auf das Wesentliche ohne Ablenkung" }
                ]
                delegate: Rectangle {
                    readonly property bool active: SettingsEngine.simpleMode === modelData.simple
                    Layout.fillWidth: true
                    implicitHeight: smCol.implicitHeight + 14
                    radius: Math.min(12, Design.radiusBtn)
                    color: active ? Design.activeItemBg : Design.surfaceElevated
                    border.width: active ? 2 : 1
                    border.color: active ? Design.accent : Design.border
                    RowLayout {
                        anchors.fill: parent; anchors.margins: 10; spacing: 10
                        ColumnLayout {
                            id: smCol; Layout.fillWidth: true; spacing: 2
                            Text { Layout.fillWidth: true; text: modelData.label; color: Design.text; font.pixelSize: 12; font.bold: true }
                            Text { Layout.fillWidth: true; text: modelData.sub; color: Design.textMuted; font.pixelSize: 11; wrapMode: Text.WordWrap }
                        }
                        Text { visible: active; text: "✓"; color: Design.accent; font.pixelSize: 15; font.bold: true }
                    }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: SettingsEngine.simpleMode = modelData.simple }
                }
            }

            MxCheckBox {
                Layout.fillWidth: true
                checked: Boolean(SettingsEngine.warnArchiveTokens)
                text: "📚 Archiv-Token-Warnhinweis über dem Eingabefeld anzeigen"
                onToggled: function(c) { SettingsEngine.warnArchiveTokens = c; }
            }
            MxCheckBox {
                Layout.fillWidth: true
                checked: Boolean(SettingsEngine.warnWebSearch)
                text: "🌐 Web-Suche-Kostenhinweis über dem Eingabefeld anzeigen"
                onToggled: function(c) { SettingsEngine.warnWebSearch = c; }
            }
            MxCheckBox {
                Layout.fillWidth: true
                checked: Boolean(SettingsEngine.warnHighThinking)
                text: "🧠 Hinweis bei hoher Denkstufe (Maximal/Hoch) anzeigen"
                onToggled: function(c) { SettingsEngine.warnHighThinking = c; }
            }
        }
    }
}
