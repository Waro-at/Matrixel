import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"
import ".."

Item {
    id: visRoot
    implicitHeight: visMainCol.implicitHeight

    readonly property var accentSwatches: [
        { hex: "",        name: "Original (Paket-Farbe)" },
        { hex: "#10b981", name: "Smaragd" },
        { hex: "#0ea5e9", name: "Himmelblau" },
        { hex: "#2563eb", name: "Kobalt" },
        { hex: "#6366f1", name: "Indigo" },
        { hex: "#8b5cf6", name: "Violett" },
        { hex: "#ec4899", name: "Himbeere" },
        { hex: "#f43f5e", name: "Koralle" },
        { hex: "#f97316", name: "Mandarine" },
        { hex: "#eab308", name: "Sonnengelb" },
        { hex: "#14b8a6", name: "Türkis" },
        { hex: "#b45309", name: "Warmes Holz" }
    ]

    MxNativeFileDialogOverlay {
        id: localDesignPicker
        property string targetKind: "pack"
        property string fontRole: "all"
        onFileChosen: function(filePath, kiLocked) {
            if (localDesignPicker.targetKind === "wallpaper") {
                Design.setCustomWallpaperFile(filePath, true);
            } else if (localDesignPicker.targetKind === "font") {
                FontRegistry.importUserFontFile(filePath, localDesignPicker.fontRole);
            } else {
                Design.importPackArchiveOrFolder(filePath);
            }
        }
    }

    ColumnLayout {
        id: visMainCol
        width: parent.width
        spacing: 14

    // ─── 1. DESIGN-PAKETE (.mxpack) & LICHTSTIMMUNG ───
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    Layout.fillWidth: true
                    text: "🎨 Design-Pakete (.mxpack) & Lichtstimmung"
                    color: Design.text
                    font.family: Design.fontSans
                    font.pixelSize: Design.fontSizeTitle
                    font.weight: Font.Medium
                    wrapMode: Text.WordWrap
                }
                MxButton {
                    label: "☀️ Hell"
                    compact: true
                    activeState: !Design.darkMode
                    onClicked: Design.setDarkMode(false)
                }
                MxButton {
                    label: "🌙 Dunkel"
                    compact: true
                    activeState: Design.darkMode
                    onClicked: Design.setDarkMode(true)
                }
            }

            Text {
                Layout.fillWidth: true
                text: "Aktiv: " + Design.activeIcon + " " + Design.activeName
                      + "  ·  Stil: " + Design.surfaceStyle
                      + "  ·  Radius: " + Design.radiusCard + " px"
                      + "  ·  Klang: " + Design.soundProfile
                      + "  ·  " + Design.hardwareSummary
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeCaption
                wrapMode: Text.WordWrap
            }

            GridLayout {
                Layout.fillWidth: true
                columns: visRoot.width < 430 ? 1 : (visRoot.width < 700 ? 2 : 3)
                columnSpacing: 8
                rowSpacing: 8

                Repeater {
                    model: Design.availableThemes
                    delegate: Rectangle {
                        readonly property bool active: Design.activeId === modelData.id
                        Layout.fillWidth: true
                        implicitHeight: 76
                        radius: Math.min(18, Math.max(0, Number(modelData.radiusCard !== undefined ? modelData.radiusCard : Design.radiusCard)))
                        color: active ? Design.activeItemBg : Design.surfaceElevated
                        border.width: active ? 2 : Math.max(1, Design.borderWidth)
                        border.color: active ? Design.accent : Design.cardBorder

                        RowLayout {
                            anchors.fill: parent
                            anchors.margins: 10
                            spacing: 10

                            Rectangle {
                                width: 46; height: 46
                                radius: Math.min(12, Math.max(0, Number(modelData.radiusCard !== undefined ? modelData.radiusCard : Design.radiusCard))) // Katalog-Vorschau zeigt individuellen Paket-Radius aus manifest.json
                                color: modelData.previewCard || Design.cardBg
                                border.width: 1.5
                                border.color: modelData.accent || Design.accent
                                Text {
                                    anchors.centerIn: parent
                                    text: modelData.icon || "🎨"
                                    color: modelData.accent || Design.accent
                                    font.pixelSize: 24
                                }
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 2
                                Text {
                                    Layout.fillWidth: true
                                    text: modelData.name || modelData.id
                                    color: Design.text
                                    font.family: Design.fontSans
                                    font.pixelSize: Design.fontSizeBody
                                    font.weight: Font.Medium
                                    elide: Text.ElideRight
                                }
                                Text {
                                    Layout.fillWidth: true
                                    text: modelData.subtitle || (modelData.surfaceStyle + " · " + modelData.radiusCard + " px")
                                    color: Design.textMuted
                                    font.family: Design.fontSans
                                    font.pixelSize: Design.fontSizeMicro
                                    elide: Text.ElideRight
                                }
                            }

                            MxButton {
                                visible: Boolean(modelData.isUserPack) && !active
                                label: "✕"
                                variant: "ghost"
                                compact: true
                                tooltip: "Eigenes Design-Paket löschen"
                                onClicked: Design.deleteUserPack(modelData.id)
                            }
                        }

                        MouseArea {
                            anchors.fill: parent
                            anchors.rightMargin: Boolean(modelData.isUserPack) && !parent.active ? 36 : 0
                            cursorShape: Qt.PointingHandCursor
                            onClicked: Design.setActiveId(modelData.id)
                        }
                    }
                }
            }

            // Ruhige optionale Akzent-Farbkugeln + Bildfarben (kein Regler-Baukasten)
            Flow {
                Layout.fillWidth: true
                spacing: 7

                Repeater {
                    model: visRoot.accentSwatches
                    delegate: Rectangle {
                        readonly property bool isOrig: modelData.hex === ""
                        readonly property bool isCur: isOrig ? (Design.customAccentHex === "") : (Design.customAccentHex.toLowerCase() === modelData.hex.toLowerCase())
                        height: 26
                        width: isOrig ? (origTxt.implicitWidth + 16) : 26
                        radius: isOrig ? Math.min(13, Design.radiusControl) : Math.min(13, Design.radiusIndicator)
                        color: isOrig ? (isCur ? Design.activeItemBg : Design.surfaceElevated) : modelData.hex
                        border.width: isCur ? 2 : 1
                        border.color: isCur ? Design.accent : Design.cardBorder

                        Text {
                            id: origTxt
                            visible: parent.isOrig
                            anchors.centerIn: parent
                            text: "✨ Original"
                            color: parent.isCur ? Design.accent : Design.text
                            font.family: Design.fontSans
                            font.pixelSize: Design.fontSizeCaption
                            font.weight: (parent.isCur) ? Font.Medium : Font.Normal
                        }

                        MouseArea {
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onEntered: Design.showGlobalTooltip(parent, modelData.name)
                            onExited: Design.hideGlobalTooltip(parent)
                            onClicked: Design.setCustomAccentHex(modelData.hex)
                        }
                    }
                }

                Repeater {
                    model: Design.wallpaperSwatches
                    delegate: Rectangle {
                        width: 26; height: 26; radius: Math.min(13, Design.radiusIndicator)
                        color: modelData
                        border.width: Design.customAccentHex.toLowerCase() === String(modelData).toLowerCase() ? 2.5 : 1
                        border.color: "#ffffff"
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: Design.setCustomAccentHex(String(modelData))
                        }
                    }
                }
            }
        }
    }

    // ─── 2. KOMPILIERFREIER .MXPACK-AUSTAUSCH (RASPBERRY PI / GITHUB / DATEI / KI) ───
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10

            Text {
                Layout.fillWidth: true
                text: "📦 Design-Pakete teilen & laden (ohne Kompilieren)"
                color: Design.text
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeTitle
                font.weight: Font.Medium
                wrapMode: Text.WordWrap
            }

            Text {
                Layout.fillWidth: true
                text: "Jedes Design ist ein offenes .mxpack-Paket (Farben, Geometrie, SVG-Muster, SVG-Icons, Klänge & Schriften). Tipp: Du kannst auch einfach im Chat einen Screenshot schicken, damit Matrixel daraus live ein neues Paket baut."
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeCaption
                wrapMode: Text.WordWrap
            }

            Flow {
                Layout.fillWidth: true
                spacing: 8

                MxButton {
                    label: "📦 1-Klick .mxtheme exportieren (ZIP)"
                    variant: "primary"
                    compact: true
                    onClicked: Design.exportActiveTheme()
                }
                MxButton {
                    label: "📤 .mxpack.tar.gz"
                    variant: "soft"
                    compact: true
                    onClicked: Design.exportActivePackArchive()
                }
                MxButton {
                    label: "📥 Paket-Datei importieren …"
                    variant: "soft"
                    compact: true
                    onClicked: {
                        localDesignPicker.targetKind = "pack";
                        localDesignPicker.currentDir = "/home/matrixel/Downloads";
                        localDesignPicker.openPicker("all");
                    }
                }
                MxButton {
                    label: "🔄 Ordner neu einlesen"
                    variant: "soft"
                    compact: true
                    onClicked: Design.reloadUserDesigns()
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxInput {
                    id: urlPackInput
                    Layout.fillWidth: true
                    placeholderText: "URL vom 1-TB-Pi oder GitHub (z. B. http://192.168.0.145:3000/downloads/designs/studio.mxpack.tar.gz)"
                }
                MxButton {
                    label: "⬇️ Von URL installieren"
                    variant: "secondary"
                    compact: true
                    enabledState: urlPackInput.text.trim().length > 6
                    onClicked: Design.installPackFromUrl(urlPackInput.text)
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxInput {
                    id: customSaveName
                    Layout.fillWidth: true
                    placeholderText: "Aktuelle Einstellung als eigenes Paket speichern (z. B. Romanas Atelier) …"
                }
                MxButton {
                    label: "💾 Als eigenes Paket sichern"
                    variant: "soft"
                    compact: true
                    onClicked: {
                        Design.saveAsCustomDesign(customSaveName.text, "✨");
                        customSaveName.text = "";
                    }
                }
            }

            Text {
                visible: Design.packStatusMessage.length > 0
                Layout.fillWidth: true
                text: Design.packStatusMessage + "  (Speicherort: " + Design.userPacksDir + ")"
                color: Design.accent
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeCaption
                wrapMode: Text.WordWrap
            }
        }
    }

    // ─── 2B. SÄULE 2: HINTERGRUND-MUSTER & 5-SCHICHTEN-TIEFENGLAS-VORSCHAU ───
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 10

            Text {
                Layout.fillWidth: true
                text: "🌌 Hintergrund-Muster & Tiefenglas-Bühne (" + MxHardware.tier + ")"
                color: Design.text
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeTitle
                font.weight: Font.Medium
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: Design.availablePatterns
                    delegate: MxButton {
                        label: modelData.name
                        compact: true
                        activeState: Design.activePatternId === modelData.id
                        onClicked: Design.setActivePatternId(modelData.id)
                    }
                }
            }

            Item {
                Layout.fillWidth: true
                height: 82
                clip: true

                MxCinemaBackdrop {
                    id: previewBackdrop
                    anchors.fill: parent
                }

                MxGlassPanel {
                    anchors.centerIn: parent
                    width: Math.min(parent.width - 36, 420)
                    height: 52
                    blurSource: previewBackdrop
                    cornerRadius: Design.radiusCard

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 14
                        anchors.rightMargin: 14
                        spacing: 10
                        Text { text: Design.activeIcon; font.pixelSize: 18 }
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 1
                            Text {
                                Layout.fillWidth: true
                                text: Design.activeName + " · Muster: " + Design.activePatternId
                                color: Design.text
                                font.family: Design.fontSans
                                font.pixelSize: Design.fontSizeBody
                                font.weight: Font.Medium
                                elide: Text.ElideRight
                            }
                            Text {
                                Layout.fillWidth: true
                                text: MxHardware.summary
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: Design.fontSizeMicro
                                elide: Text.ElideRight
                            }
                        }
                    }
                }
            }
        }
    }

    // ─── 2C. SÄULE 3: TYPOGRAFIE-PAKET, EIGENE SCHRIFTEN & ZOOM (85%–130%) ───
    AussehenTypographyCard {
        onRequestFontFilePicker: function(role) {
            localDesignPicker.targetKind = "font";
            localDesignPicker.fontRole = role;
            localDesignPicker.currentDir = "/home/matrixel/Downloads";
            localDesignPicker.openPicker("all");
        }
    }

    // ─── 3. SÄULE 4: ICON-PAKETE, KLANG, .MXTHEME & HINTERGRUNDBILD ───
    AussehenIconsThemeCard {
        onRequestThemeFilePicker: {
            localDesignPicker.targetKind = "pack";
            localDesignPicker.currentDir = "/home/matrixel/Downloads";
            localDesignPicker.openPicker("all");
        }
        onRequestWallpaperFilePicker: {
            localDesignPicker.targetKind = "wallpaper";
            localDesignPicker.openPicker("images");
        }
    }

    // ─── 4. LEBENSWELT & RUHIGER UMFANG ───
    MxCard {
        Layout.fillWidth: true
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                Layout.fillWidth: true
                text: "🌱 Lebenswelt & Oberflächen-Ruhe"
                color: Design.text
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeTitle
                font.weight: Font.Medium
            }

            Flow {
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: [
                        { id: "wohnzimmer",    label: "🏠 Wohnzimmer & Familie" },
                        { id: "kinder",        label: "🧸 Kinder-Welt" },
                        { id: "cockpit",       label: "🛠️ Profi-Werkbank" },
                        { id: "barrierefrei",  label: "🤝 Barrierefrei" }
                    ]
                    delegate: MxButton {
                        label: modelData.label
                        compact: true
                        activeState: SettingsEngine.lifeWorld === modelData.id
                        onClicked: SettingsEngine.lifeWorld = modelData.id
                    }
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxButton {
                    label: "🎛️ Volle Ausstattung"
                    compact: true
                    activeState: !SettingsEngine.simpleMode
                    onClicked: SettingsEngine.simpleMode = false
                }
                MxButton {
                    label: "🌿 Ruhiger Einfach-Modus"
                    compact: true
                    activeState: Boolean(SettingsEngine.simpleMode)
                    onClicked: SettingsEngine.simpleMode = true
                }
                Item { Layout.fillWidth: true }
            }
        }
    }
}
}
