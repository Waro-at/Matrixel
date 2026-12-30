import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: boardRoot
    property var capsuleData: ({})
    property string newNoteTitle: ""
    property string newNoteBody: ""
    property string newNoteColor: "amber"
    property bool showNewNoteBox: false
    property bool showNewCatBox: false

    function noteTintColor(c) {
        if (c === "emerald" || c === "green") return Qt.rgba(0.10, 0.72, 0.48, 0.22);
        if (c === "sky" || c === "blue") return Qt.rgba(0.22, 0.58, 0.96, 0.22);
        if (c === "violet" || c === "purple") return Qt.rgba(0.62, 0.38, 0.96, 0.22);
        if (c === "rose" || c === "pink") return Qt.rgba(0.94, 0.36, 0.56, 0.22);
        return Qt.rgba(0.85, 0.62, 0.16, 0.22); // amber
    }

    function noteBorderColor(c) {
        if (c === "emerald" || c === "green") return "#22c55e";
        if (c === "sky" || c === "blue") return "#38bdf8";
        if (c === "violet" || c === "purple") return "#a855f7";
        if (c === "rose" || c === "pink") return "#f43f5e";
        return "#f59e0b";
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        // ==================== 1) OBERE LISTEN-REITER (alle echten Kategorien!) ====================
        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            ScrollView {
                Layout.fillWidth: true
                Layout.preferredHeight: 36
                ScrollBar.vertical.policy: ScrollBar.AlwaysOff

                RowLayout {
                    spacing: 6
                    Repeater {
                        model: NotesSync.categories
                        delegate: MxButton {
                            compact: true
                            activeState: NotesSync.activeCategoryId === modelData.id
                            variant: NotesSync.activeCategoryId === modelData.id ? "primary" : "soft"
                            iconText: modelData.icon || "📋"
                            text: modelData.name + (modelData.openCount > 0 ? ("  " + modelData.openCount) : "")
                            onClicked: NotesSync.activeCategoryId = modelData.id
                        }
                    }
                }
            }

            MxButton {
                compact: true
                variant: NotesSync.activeCategoryAiVisible ? "success" : "danger"
                iconText: NotesSync.activeCategoryAiVisible ? "✨" : "🔒"
                text: NotesSync.activeCategoryAiVisible ? "KI hat Zugriff" : "KI gesperrt"
                tooltip: "Steuert, ob das KI-Orchester diese Liste lesen & pflegen darf"
                onClicked: NotesSync.toggleActiveCategoryAiLock()
            }

            MxButton {
                compact: true
                variant: "soft"
                iconText: "➕"
                text: "Liste"
                onClicked: boardRoot.showNewCatBox = !boardRoot.showNewCatBox
            }
        }

        RowLayout {
            visible: boardRoot.showNewCatBox
            Layout.fillWidth: true
            spacing: 6
            MxInput {
                id: catNameField
                Layout.fillWidth: true
                placeholderText: "Name der neuen Liste (z. B. 🌸 Garten & Haus)…"
                onAccepted: {
                    NotesSync.addCategory(text, "✨");
                    text = "";
                    boardRoot.showNewCatBox = false;
                }
            }
            MxButton {
                compact: true; variant: "primary"; text: "Anlegen"
                onClicked: {
                    NotesSync.addCategory(catNameField.text, "✨");
                    catNameField.text = "";
                    boardRoot.showNewCatBox = false;
                }
            }
        }

        // ==================== 2) HAUPT-SPLIT: LINKS AUFGABEN | RECHTS PINWAND-NOTIZEN ====================
        SplitView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            orientation: boardRoot.width >= 680 ? Qt.Horizontal : Qt.Vertical

            handle: Rectangle {
                implicitWidth: 6; implicitHeight: 6
                color: SplitHandle.hovered || SplitHandle.pressed ? Design.accent : Design.divider
            }

            // -------- LINKE SPALTE: MEINE GEDANKEN & AUFGABEN --------
            Item {
                SplitView.preferredWidth: boardRoot.width * 0.48
                SplitView.minimumWidth: 260
                SplitView.minimumHeight: 220

                ColumnLayout {
                    anchors.fill: parent
                    anchors.rightMargin: 6
                    spacing: 8

                    RowLayout {
                        Layout.fillWidth: true
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 2
                            Text {
                                text: "Meine Gedanken & Aufgaben"
                                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 15; font.weight: Font.Medium
                            }
                            Text {
                                readonly property int tot: NotesSync.activeOpenCount + NotesSync.activeDoneCount
                                readonly property int pct: tot > 0 ? Math.round((NotesSync.activeDoneCount * 100) / tot) : 0
                                text: NotesSync.activeOpenCount + " offen · " + NotesSync.activeDoneCount + " erledigt (" + pct + "%)"
                                color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11
                            }
                        }
                        MxButton {
                            visible: NotesSync.activeDoneCount > 0
                            compact: true; variant: "soft"; text: "🧹 Aufräumen"
                            tooltip: "Erledigte Aufgaben aus dieser Liste bereinigen"
                            onClicked: NotesSync.clearDoneTodos()
                        }
                    }

                    // Fortschrittsbalken
                    Rectangle {
                        Layout.fillWidth: true; height: 6; radius: Math.min(3, Design.radiusTrack)
                        color: Qt.rgba(1, 1, 1, 0.08)
                        Rectangle {
                            readonly property int tot: NotesSync.activeOpenCount + NotesSync.activeDoneCount
                            width: tot > 0 ? parent.width * (NotesSync.activeDoneCount / tot) : 0
                            height: parent.height; radius: Math.min(3, Design.radiusTrack)
                            color: Design.accent
                            Behavior on width { NumberAnimation { duration: 180 } }
                        }
                    }

                    // Eingabezeile für neue Aufgabe / Idee
                    RowLayout {
                        Layout.fillWidth: true; spacing: 6
                        MxInput {
                            id: newTodoField
                            Layout.fillWidth: true
                            placeholderText: "⭐ 💡 Neue Aufgabe oder Idee eintragen…"
                            onAccepted: {
                                if (text.trim().length > 0) {
                                    NotesSync.addTodo(text, newTodoImpBtn.activeState);
                                    text = "";
                                }
                            }
                        }
                        MxButton {
                            id: newTodoImpBtn
                            property bool imp: false
                            compact: true; variant: "icon"; activeState: imp
                            iconText: imp ? "⭐" : "☆"
                            tooltip: "Als wichtig markieren"
                            onClicked: imp = !imp
                        }
                        MxButton {
                            compact: true; variant: "primary"; iconText: "➕"
                            onClicked: {
                                if (newTodoField.text.trim().length > 0) {
                                    NotesSync.addTodo(newTodoField.text, newTodoImpBtn.imp);
                                    newTodoField.text = "";
                                }
                            }
                        }
                    }

                    // Filter-Pillen (Alle | ⭐ Wichtig | 💡 Ideen | 🐛 Bugs | 🧪 Tests)
                    RowLayout {
                        Layout.fillWidth: true; spacing: 4
                        Repeater {
                            model: [
                                { id: "all", lbl: "Alle" },
                                { id: "important", lbl: "⭐ Wichtig" },
                                { id: "ideas", lbl: "💡 Ideen" },
                                { id: "bugs", lbl: "🐛 Bugs" },
                                { id: "tests", lbl: "🧪 Tests" }
                            ]
                            delegate: MxButton {
                                compact: true
                                activeState: NotesSync.todoFilter === modelData.id
                                text: modelData.lbl
                                onClicked: NotesSync.todoFilter = modelData.id
                            }
                        }
                        MxInput {
                            Layout.fillWidth: true
                            placeholderText: "🔍 Filtern…"
                            onTextChanged: NotesSync.searchQuery = text
                        }
                    }

                    // Aufgaben-Liste
                    ListView {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        clip: true
                        spacing: 6
                        model: NotesSync.activeTodos

                        delegate: MxCard {
                            width: ListView.view.width
                            implicitHeight: todoRow.implicitHeight + 16
                            padding: 8
                            tintRole: modelData.important ? "amber" : "none"

                            RowLayout {
                                id: todoRow
                                width: parent.width
                                spacing: 8

                                MxButton {
                                    compact: true
                                    variant: modelData.done ? "success" : "soft"
                                    text: modelData.done ? "✓" : "○"
                                    onClicked: NotesSync.toggleTodoDone(modelData.id)
                                }

                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 2
                                    Text {
                                        Layout.fillWidth: true
                                        text: modelData.text
                                        wrapMode: Text.WordWrap
                                        font.strikeout: modelData.done
                                        opacity: modelData.done ? 0.55 : 1.0
                                        color: Design.textPrimary
                                        font.family: Design.fontSans
                                        font.pixelSize: 12
                                        font.weight: (modelData.important) ? Font.Medium : Font.Normal
                                    }
                                    Text {
                                        visible: (modelData.description || "").length > 0
                                        Layout.fillWidth: true
                                        text: modelData.description || ""
                                        wrapMode: Text.WordWrap
                                        maximumLineCount: 3
                                        elide: Text.ElideRight
                                        color: Design.textMuted
                                        font.family: Design.fontSans
                                        font.pixelSize: 11
                                    }
                                }

                                MxButton {
                                    compact: true; variant: "ghost"
                                    text: modelData.important ? "⭐" : "☆"
                                    onClicked: NotesSync.toggleTodoImportant(modelData.id)
                                }
                                MxButton {
                                    compact: true; variant: "ghost"; text: "🗑️"
                                    tooltip: "Aufgabe entfernen"
                                    onClicked: NotesSync.deleteTodo(modelData.id)
                                }
                            }
                        }
                    }
                }
            }

            // -------- RECHTE SPALTE: NOTIZ-KÄRTCHEN & PINWAND --------
            Item {
                SplitView.fillWidth: true
                SplitView.minimumWidth: 260
                SplitView.minimumHeight: 220

                ColumnLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 6
                    spacing: 8

                    RowLayout {
                        Layout.fillWidth: true
                        ColumnLayout {
                            Layout.fillWidth: true; spacing: 2
                            Text {
                                text: "Notiz-Kärtchen & Pinwand"
                                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 15; font.weight: Font.Medium
                            }
                            Text {
                                text: "Mit ⭐ Wichtiges nach oben heben · " + NotesSync.activeNotes.length + " Kärtchen"
                                color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11
                            }
                        }
                        MxButton {
                            compact: true; variant: "primary"
                            text: boardRoot.showNewNoteBox ? "✕ Schließen" : "➕ Neues Kärtchen"
                            onClicked: boardRoot.showNewNoteBox = !boardRoot.showNewNoteBox
                        }
                    }

                    // Farb-Filterleiste
                    RowLayout {
                        Layout.fillWidth: true; spacing: 5
                        MxButton {
                            compact: true
                            activeState: NotesSync.noteColorFilter === "pinned"
                            text: "⭐ Wichtig"
                            onClicked: NotesSync.noteColorFilter = (NotesSync.noteColorFilter === "pinned" ? "all" : "pinned")
                        }
                        MxButton {
                            compact: true
                            activeState: NotesSync.noteColorFilter === "all"
                            text: "Alle"
                            onClicked: NotesSync.noteColorFilter = "all"
                        }
                        Repeater {
                            model: ["amber", "emerald", "sky", "violet", "rose"]
                            delegate: Rectangle {
                                width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                                color: boardRoot.noteBorderColor(modelData)
                                border.width: NotesSync.noteColorFilter === modelData ? 2 : 0
                                border.color: "#ffffff"
                                MouseArea {
                                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                    onClicked: NotesSync.noteColorFilter = (NotesSync.noteColorFilter === modelData ? "all" : modelData)
                                }
                            }
                        }
                        Item { Layout.fillWidth: true }
                    }

                    // Editor für neues Pinwand-Kärtchen
                    MxCard {
                        visible: boardRoot.showNewNoteBox
                        Layout.fillWidth: true
                        implicitHeight: newNoteCol.implicitHeight + 16
                        padding: 8
                        ColumnLayout {
                            id: newNoteCol
                            width: parent.width; spacing: 6
                            RowLayout {
                                Layout.fillWidth: true; spacing: 6
                                MxInput {
                                    id: noteTitleIn
                                    Layout.fillWidth: true
                                    placeholderText: "Kärtchen-Überschrift…"
                                }
                                Repeater {
                                    model: ["amber", "emerald", "sky", "violet", "rose"]
                                    delegate: Rectangle {
                                        width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                                        color: boardRoot.noteBorderColor(modelData)
                                        border.width: boardRoot.newNoteColor === modelData ? 2 : 0
                                        border.color: "#ffffff"
                                        MouseArea { anchors.fill: parent; onClicked: boardRoot.newNoteColor = modelData }
                                    }
                                }
                            }
                            TextArea {
                                id: noteBodyIn
                                Layout.fillWidth: true; Layout.preferredHeight: 84
                                wrapMode: TextEdit.Wrap
                                placeholderText: "Notiztext für die Pinwand…"
                                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12
                                background: Rectangle { radius: Design.radiusInput; color: Design.inputBg; border.color: Design.inputBorder }
                            }
                            MxButton {
                                Layout.fillWidth: true; compact: true; variant: "primary"
                                text: "📌 Kärtchen anheften"
                                onClicked: {
                                    NotesSync.addNote(noteTitleIn.text, noteBodyIn.text, boardRoot.newNoteColor);
                                    noteTitleIn.text = ""; noteBodyIn.text = "";
                                    boardRoot.showNewNoteBox = false;
                                }
                            }
                        }
                    }

                    // Pinwand-Kärtchen Liste
                    ListView {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        clip: true
                        spacing: 8
                        model: NotesSync.activeNotes

                        delegate: Rectangle {
                            width: ListView.view.width
                            implicitHeight: noteCol.implicitHeight + 22
                            radius: Design.radiusCard
                            color: boardRoot.noteTintColor(modelData.color)
                            border.width: 1
                            border.color: boardRoot.noteBorderColor(modelData.color)

                            ColumnLayout {
                                id: noteCol
                                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                                anchors.margins: 11
                                spacing: 6

                                RowLayout {
                                    Layout.fillWidth: true
                                    Text {
                                        Layout.fillWidth: true
                                        text: modelData.title
                                        wrapMode: Text.WordWrap
                                        color: Design.textPrimary
                                        font.family: Design.fontSans; font.pixelSize: 14; font.weight: Font.Medium
                                    }
                                    MxButton {
                                        compact: true; variant: "ghost"
                                        text: modelData.pinned ? "⭐" : "☆"
                                        onClicked: NotesSync.toggleNotePinned(modelData.id)
                                    }
                                    MxButton {
                                        compact: true; variant: "ghost"; text: "💬"
                                        tooltip: "In KI-Rucksack übergeben"
                                        onClicked: {
                                            AiEngine.attachWindowContext("Pinwand: " + modelData.title, "# " + modelData.title + "\n\n" + modelData.content);
                                            StageCtrl.chatSheetCollapsed = false;
                                        }
                                    }
                                    MxButton {
                                        compact: true; variant: "ghost"; text: "🗑️"
                                        onClicked: NotesSync.deleteNote(modelData.id)
                                    }
                                }

                                Text {
                                    Layout.fillWidth: true
                                    text: modelData.content
                                    wrapMode: Text.WordWrap
                                    color: Design.textPrimary
                                    font.family: Design.fontSans; font.pixelSize: 12
                                    lineHeight: 1.25
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
