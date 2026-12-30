import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: boardRoot
    color: Design.bg
    property string newNoteColor: "amber"
    property bool showNewNoteSheet: false

    function noteBgColor(col) {
        if (col === "emerald") return Qt.rgba(0.10, 0.34, 0.24, 0.42)
        if (col === "sky")     return Qt.rgba(0.10, 0.26, 0.40, 0.42)
        if (col === "violet")  return Qt.rgba(0.26, 0.16, 0.42, 0.42)
        if (col === "rose")    return Qt.rgba(0.40, 0.14, 0.24, 0.42)
        return Qt.rgba(0.38, 0.28, 0.10, 0.44) // amber wie Romanas Guide in Screenshot 4
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        // === OBERE LISTEN-LEISTE EXAKT WIE IN SCREENSHOT 4 ===
        Flow {
            Layout.fillWidth: true
            spacing: 6

            Repeater {
                model: NotesSync.categories
                delegate: Rectangle {
                    readonly property bool active: modelData.id === NotesSync.activeCategoryId
                    height: 30
                    width: catRow.implicitWidth + 18
                    radius: Design.radiusBtn
                    color: active ? Design.accent : Design.surfaceElevated
                    border.width: 1
                    border.color: active ? Design.accent : Design.cardBorder

                    RowLayout {
                        id: catRow
                        anchors.centerIn: parent
                        spacing: 5
                        Text {
                            text: (modelData.icon || "📋") + " " + modelData.name
                            color: active ? Design.btnPrimaryFg : Design.textPrimary
                            font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                            font.weight: (active) ? Font.Medium : Font.Normal
                        }
                        Rectangle {
                            visible: (modelData.openCount || 0) > 0
                            height: 18; width: Math.max(18, cntTxt.implicitWidth + 8); radius: Math.min(9, Design.radiusChip)
                            color: active ? Qt.rgba(0, 0, 0, 0.22) : Design.surface
                            Text {
                                id: cntTxt
                                anchors.centerIn: parent
                                text: String(modelData.openCount || 0)
                                color: active ? Design.btnPrimaryFg : Design.textSecondary
                                font.pixelSize: 10; font.weight: Font.Medium
                            }
                        }
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: NotesSync.activeCategoryId = modelData.id
                    }
                }
            }

            MxButton {
                label: NotesSync.activeCategoryAiVisible ? "✨ KI hat Zugriff" : "🔒 KI gesperrt"
                compact: true
                primary: NotesSync.activeCategoryAiVisible
                onClicked: NotesSync.toggleActiveCategoryAiLock()
            }

            MxButton {
                label: "+ Liste"
                compact: true
                onClicked: NotesSync.addCategory("Neue Liste " + (NotesSync.categories.length + 1), "✨")
            }
        }

        // === HAUPTBEREICH: LINKS AUFGABEN & GEDANKEN | RECHTS NOTIZ-KÄRTCHEN & PINWAND ===
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 10

            // LINKE SPALTE: MEINE GEDANKEN & AUFGABEN
            MxCard {
                Layout.fillWidth: true
                Layout.fillHeight: true
                Layout.preferredWidth: 1

                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 10
                    spacing: 8

                    RowLayout {
                        Layout.fillWidth: true
                        ColumnLayout {
                            spacing: 2
                            Text {
                                text: "Meine Gedanken & Aufgaben"
                                color: Design.textPrimary
                                font.pixelSize: Math.round(14 * SettingsEngine.uiScale)
                                font.weight: Font.Medium
                            }
                            Text {
                                readonly property int total: NotesSync.activeOpenCount + NotesSync.activeDoneCount
                                readonly property int pct: total > 0 ? Math.round((NotesSync.activeDoneCount * 100) / total) : 0
                                text: NotesSync.activeOpenCount + " offen · " + NotesSync.activeDoneCount + " erledigt (" + pct + "%)"
                                color: Design.textMuted
                                font.pixelSize: Math.round(11 * SettingsEngine.uiScale)
                            }
                        }
                        Item { Layout.fillWidth: true }
                        MxButton {
                            label: "🧹 Erledigte aufräumen"
                            compact: true
                            onClicked: NotesSync.clearDoneTodos()
                        }
                    }

                    // Grüner Fortschrittsbalken
                    Rectangle {
                        Layout.fillWidth: true
                        height: 5; radius: Math.min(3, Design.radiusTrack)
                        color: Design.surfaceElevated
                        Rectangle {
                            readonly property int total: NotesSync.activeOpenCount + NotesSync.activeDoneCount
                            width: total > 0 ? parent.width * (NotesSync.activeDoneCount / total) : 0
                            height: parent.height; radius: Math.min(3, Design.radiusTrack)
                            color: Design.accent
                        }
                    }

                    // Eingabezeile: ☆ 💡 Neue Aufgabe oder Idee eintragen... [+]
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6
                        property bool nextImportant: false

                        MxIconButton {
                            iconText: parent.nextImportant ? "⭐" : "☆"
                            tooltipText: "Als wichtig markieren"
                            onClicked: parent.nextImportant = !parent.nextImportant
                        }
                        MxInput {
                            id: newTodoInput
                            Layout.fillWidth: true
                            placeholderText: "💡 Neue Aufgabe oder Idee in '" + NotesSync.activeCategoryName + "' eintragen…"
                            onAccepted: {
                                if (text.trim().length > 0) {
                                    NotesSync.addTodo(text, parent.nextImportant)
                                    text = ""
                                }
                            }
                        }
                        MxButton {
                            label: "＋"
                            primary: true
                            compact: true
                            onClicked: {
                                if (newTodoInput.text.trim().length > 0) {
                                    NotesSync.addTodo(newTodoInput.text, parent.nextImportant)
                                    newTodoInput.text = ""
                                }
                            }
                        }
                    }

                    // Filterleiste: Alle · ⭐ Wichtig · 💡 Ideen · ✓ Erledigt + Suche
                    Flow {
                        Layout.fillWidth: true
                        spacing: 5
                        Repeater {
                            model: [
                                { id: "all", label: "Alle" },
                                { id: "important", label: "⭐ Wichtig" },
                                { id: "open", label: "Offen" },
                                { id: "done", label: "✓ Erledigt" }
                            ]
                            delegate: MxButton {
                                label: modelData.label
                                compact: true
                                primary: NotesSync.todoFilter === modelData.id
                                onClicked: NotesSync.todoFilter = modelData.id
                            }
                        }
                        MxInput {
                            width: 165
                            placeholderText: "🔍 Aufgaben filtern…"
                            onTextChanged: NotesSync.searchQuery = text
                        }
                    }

                    ListView {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        spacing: 6
                        clip: true
                        model: NotesSync.activeTodos
                        delegate: Rectangle {
                            width: ListView.view.width
                            height: Math.max(42, todoTxtCol.implicitHeight + 16)
                            radius: Design.radiusBtn
                            color: Design.surfaceElevated
                            border.width: 1
                            border.color: modelData.important ? Design.accent : Design.cardBorder

                            RowLayout {
                                anchors.fill: parent
                                anchors.margins: 8
                                spacing: 8

                                // Rundes Checkbox-Auge
                                Rectangle {
                                    width: 20; height: 20; radius: Math.min(10, Design.radiusControl)
                                    color: modelData.done ? Design.accent : "transparent"
                                    border.width: 2; border.color: modelData.done ? Design.accent : Design.textMuted
                                    Text {
                                        anchors.centerIn: parent
                                        text: modelData.done ? "✓" : ""
                                        color: Design.btnPrimaryFg; font.pixelSize: 11; font.weight: Font.Medium
                                    }
                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: NotesSync.toggleTodoDone(modelData.id)
                                    }
                                }

                                ColumnLayout {
                                    id: todoTxtCol
                                    Layout.fillWidth: true
                                    spacing: 2
                                    Text {
                                        Layout.fillWidth: true
                                        text: modelData.text || ""
                                        color: modelData.done ? Design.textMuted : Design.textPrimary
                                        font.strikeout: modelData.done === true
                                        font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                                        wrapMode: Text.WordWrap
                                    }
                                    Text {
                                        visible: (modelData.description || "").length > 0
                                        Layout.fillWidth: true
                                        text: modelData.description || ""
                                        color: Design.textMuted
                                        font.pixelSize: Math.round(10 * SettingsEngine.uiScale)
                                        wrapMode: Text.WordWrap
                                    }
                                }

                                MxIconButton {
                                    iconText: modelData.important ? "⭐" : "☆"
                                    tooltipText: "Wichtig umschalten"
                                    onClicked: NotesSync.toggleTodoImportant(modelData.id)
                                }
                                MxIconButton {
                                    iconText: "🗑️"
                                    tooltipText: "Aufgabe entfernen"
                                    onClicked: NotesSync.deleteTodo(modelData.id)
                                }
                            }
                        }
                    }
                }
            }

            // RECHTE SPALTE: NOTIZ-KÄRTCHEN & PINWAND
            MxCard {
                Layout.fillWidth: true
                Layout.fillHeight: true
                Layout.preferredWidth: 1

                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 10
                    spacing: 8

                    RowLayout {
                        Layout.fillWidth: true
                        ColumnLayout {
                            spacing: 2
                            Text {
                                text: "Notiz-Kärtchen & Pinwand"
                                color: Design.textPrimary
                                font.pixelSize: Math.round(14 * SettingsEngine.uiScale)
                                font.weight: Font.Medium
                            }
                            Text {
                                text: "Mit ⭐ Wichtiges nach oben heben · " + NotesSync.activeNotes.length + " Kärtchen"
                                color: Design.textMuted
                                font.pixelSize: Math.round(11 * SettingsEngine.uiScale)
                            }
                        }
                        Item { Layout.fillWidth: true }
                        MxButton {
                            label: boardRoot.showNewNoteSheet ? "✕ Schließen" : "＋ Neues Kärtchen"
                            primary: !boardRoot.showNewNoteSheet
                            compact: true
                            onClicked: boardRoot.showNewNoteSheet = !boardRoot.showNewNoteSheet
                        }
                    }

                    // Farbfilter-Punkte (Alle · amber · emerald · sky · violet · rose)
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6
                        MxButton {
                            label: "Alle"
                            compact: true
                            primary: NotesSync.noteColorFilter === "all"
                            onClicked: NotesSync.noteColorFilter = "all"
                        }
                        Repeater {
                            model: [
                                { id: "amber", hex: "#f59e0b" },
                                { id: "emerald", hex: "#10b981" },
                                { id: "sky", hex: "#38bdf8" },
                                { id: "violet", hex: "#a78bfa" },
                                { id: "rose", hex: "#fb7185" }
                            ]
                            delegate: Rectangle {
                                width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                                color: modelData.hex
                                border.width: NotesSync.noteColorFilter === modelData.id ? 2 : 0
                                border.color: "#ffffff"
                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: NotesSync.noteColorFilter = (NotesSync.noteColorFilter === modelData.id ? "all" : modelData.id)
                                }
                            }
                        }
                        Item { Layout.fillWidth: true }
                    }

                    // Schnell-Editor für neues Pinwand-Kärtchen
                    Rectangle {
                        visible: boardRoot.showNewNoteSheet
                        Layout.fillWidth: true
                        height: 138
                        radius: Design.radiusBtn
                        color: boardRoot.noteBgColor(boardRoot.newNoteColor)
                        border.width: 1; border.color: Design.accent

                        ColumnLayout {
                            anchors.fill: parent; anchors.margins: 8; spacing: 6
                            MxInput { id: noteTitleIn; Layout.fillWidth: true; placeholderText: "Titel des Kärtchens…" }
                            TextArea {
                                id: noteBodyIn
                                Layout.fillWidth: true; Layout.fillHeight: true
                                placeholderText: "Notiz, Idee oder Rezept aufschreiben…"
                                color: Design.textPrimary
                                wrapMode: TextEdit.Wrap
                                background: Rectangle { color: "transparent" }
                            }
                            RowLayout {
                                Layout.fillWidth: true
                                Repeater {
                                    model: ["amber", "emerald", "sky", "violet", "rose"]
                                    delegate: MxButton {
                                        label: modelData
                                        compact: true
                                        primary: boardRoot.newNoteColor === modelData
                                        onClicked: boardRoot.newNoteColor = modelData
                                    }
                                }
                                Item { Layout.fillWidth: true }
                                MxButton {
                                    label: "💾 Speichern"
                                    primary: true; compact: true
                                    onClicked: {
                                        NotesSync.addNote(noteTitleIn.text, noteBodyIn.text, boardRoot.newNoteColor)
                                        noteTitleIn.text = ""; noteBodyIn.text = ""
                                        boardRoot.showNewNoteSheet = false
                                    }
                                }
                            }
                        }
                    }

                    // Liste aller echten Pinwand-Kärtchen (inkl. Romanas Guide!)
                    ListView {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        spacing: 8
                        clip: true
                        model: NotesSync.activeNotes
                        delegate: Rectangle {
                            width: ListView.view.width
                            height: Math.min(260, noteCardCol.implicitHeight + 22)
                            radius: Design.radiusCard
                            color: boardRoot.noteBgColor(modelData.color || "amber")
                            border.width: 1
                            border.color: modelData.pinned ? Design.accent : Design.cardBorder

                            ColumnLayout {
                                id: noteCardCol
                                anchors.fill: parent
                                anchors.margins: 10
                                spacing: 6

                                RowLayout {
                                    Layout.fillWidth: true
                                    Text {
                                        Layout.fillWidth: true
                                        text: (modelData.pinned ? "⭐ " : "") + (modelData.title || "Notiz")
                                        color: Design.textPrimary
                                        font.pixelSize: Math.round(13 * SettingsEngine.uiScale)
                                        font.weight: Font.Medium
                                        elide: Text.ElideRight
                                    }
                                    MxIconButton {
                                        iconText: modelData.pinned ? "⭐" : "☆"
                                        tooltipText: "Oben anheften"
                                        onClicked: NotesSync.toggleNotePinned(modelData.id)
                                    }
                                    MxIconButton {
                                        iconText: "💬"
                                        tooltipText: "In KI-Chat übernehmen"
                                        onClicked: {
                                            AiEngine.attachWindowContext(modelData.title || "Notiz", modelData.content || "")
                                            StageCtrl.chatSheetCollapsed = false
                                            StageCtrl.showOsToast("📋 Notiz '" + (modelData.title || "") + "' in den KI-Rucksack gelegt!")
                                        }
                                    }
                                    MxIconButton {
                                        iconText: "🗑️"
                                        tooltipText: "Kärtchen löschen"
                                        onClicked: NotesSync.deleteNote(modelData.id)
                                    }
                                }

                                ScrollView {
                                    Layout.fillWidth: true
                                    Layout.fillHeight: true
                                    clip: true
                                    Text {
                                        width: noteCardCol.width - 12
                                        text: modelData.content || ""
                                        color: Design.textPrimary
                                        font.pixelSize: Math.round(12 * SettingsEngine.uiScale)
                                        wrapMode: Text.WordWrap
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
