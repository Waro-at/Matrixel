import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ColumnLayout {
    id: boardRoot
    spacing: 8
    property int subTab: 0

    RowLayout {
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: [
                { idx: 0, lbl: "✅ Aufgaben (" + NotesSync.activeTodos.length + ")" },
                { idx: 1, lbl: "📌 Pinwand (" + NotesSync.activeNotes.length + ")" },
                { idx: 2, lbl: "🍓 1-TB-Pi Sync (" + NotesSync.piConversations.length + ")" }
            ]
            delegate: MxButton {
                compact: true
                activeState: boardRoot.subTab === modelData.idx
                text: modelData.lbl
                onClicked: boardRoot.subTab = modelData.idx
            }
        }
        Item { Layout.fillWidth: true }
    }

    Flow {
        visible: boardRoot.subTab !== 2
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: NotesSync.categories
            delegate: MxButton {
                compact: true
                activeState: NotesSync.activeCategoryId === modelData.id
                variant: modelData.aiLocked ? "warning" : "soft"
                text: modelData.icon + " " + modelData.name + " (" + modelData.openCount + ")" + (modelData.aiLocked ? " 🔒" : "")
                onClicked: NotesSync.activeCategoryId = modelData.id
            }
        }
    }

    StackLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        currentIndex: boardRoot.subTab

        // [0] AUFGABEN
        ColumnLayout {
            spacing: 6
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                MxInput {
                    id: newTodoInput
                    Layout.fillWidth: true
                    placeholderText: "Neue Aufgabe in aktiver Liste ergänzen (Enter)…"
                    onAccepted: {
                        if (text.trim().length > 0) { NotesSync.addTodo(text); text = ""; }
                    }
                }
                MxButton {
                    variant: "primary"; text: "＋ Aufgabe"
                    onClicked: {
                        if (newTodoInput.text.trim().length > 0) {
                            NotesSync.addTodo(newTodoInput.text);
                            newTodoInput.text = "";
                        }
                    }
                }
            }

            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true; spacing: 5
                model: NotesSync.activeTodos
                delegate: MxCard {
                    width: ListView.view.width
                    padding: 8
                    tintRole: modelData.important ? "amber" : (modelData.done ? "emerald" : "none")
                    implicitHeight: 42
                    RowLayout {
                        anchors.fill: parent; spacing: 8
                        MxButton {
                            compact: true; variant: modelData.done ? "success" : "soft"
                            text: modelData.done ? "✓" : "○"
                            onClicked: NotesSync.toggleTodoDone(modelData.id)
                        }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.text
                            font.strikeout: modelData.done
                            color: modelData.done ? Design.textMuted : Design.textPrimary
                            font.family: Design.fontSans; font.pixelSize: 12
                            elide: Text.ElideRight
                        }
                        MxButton {
                            compact: true; variant: "ghost"
                            text: modelData.important ? "⭐" : "☆"
                            onClicked: NotesSync.toggleTodoImportant(modelData.id)
                        }
                        MxButton {
                            compact: true; variant: "danger"; text: "🗑️"
                            onClicked: NotesSync.deleteTodo(modelData.id)
                        }
                    }
                }
            }
        }

        // [1] PINWAND
        ColumnLayout {
            spacing: 6
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                MxInput { id: noteTitleIn; Layout.preferredWidth: 160; placeholderText: "Notiz-Titel…" }
                MxInput { id: noteBodyIn; Layout.fillWidth: true; placeholderText: "Notiz-Inhalt…" }
                MxButton {
                    variant: "primary"; text: "📌 Anpinnen"
                    onClicked: {
                        if (noteTitleIn.text.trim().length > 0 || noteBodyIn.text.trim().length > 0) {
                            NotesSync.addNote(noteTitleIn.text, noteBodyIn.text);
                            noteTitleIn.text = ""; noteBodyIn.text = "";
                        }
                    }
                }
            }

            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true; spacing: 6
                model: NotesSync.activeNotes
                delegate: MxCard {
                    width: ListView.view.width; tintRole: "amber"; padding: 10
                    implicitHeight: nCol.implicitHeight + 20
                    ColumnLayout {
                        id: nCol; width: parent.width; spacing: 4
                        RowLayout {
                            Layout.fillWidth: true
                            Text { text: "📌 " + modelData.title; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; font.weight: Font.Medium; Layout.fillWidth: true }
                            MxButton { compact: true; variant: "danger"; text: "🗑️"; onClicked: NotesSync.deleteNote(modelData.id) }
                        }
                        Text { text: modelData.content; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 11; wrapMode: Text.WordWrap; Layout.fillWidth: true }
                    }
                }
            }
        }

        // [2] 1-TB-PI HEIM-SYNC
        ColumnLayout {
            spacing: 8
            MxCard {
                Layout.fillWidth: true; tintRole: "emerald"; padding: 10
                implicitHeight: 48
                RowLayout {
                    anchors.fill: parent; spacing: 8
                    Text { text: NotesSync.piEndpointStatus; color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 11; Layout.fillWidth: true; elide: Text.ElideMiddle }
                    MxButton {
                        compact: true
                        variant: NotesSync.syncPaused ? "secondary" : "primary"
                        text: NotesSync.syncPaused ? "▶ Auto-Sync an" : "⏸ Sync pausieren"
                        onClicked: NotesSync.syncPaused = !NotesSync.syncPaused
                    }
                    MxButton {
                        compact: true; variant: "secondary"
                        enabled: !NotesSync.syncing
                        text: NotesSync.syncing ? "⏳ Sync…" : "🔄 Einmal abfragen"
                        onClicked: NotesSync.probeAndFetchPiConversations()
                    }
                }
            }

            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true; spacing: 5
                model: NotesSync.piConversations
                delegate: MxCard {
                    width: ListView.view.width; padding: 8; implicitHeight: 44
                    RowLayout {
                        anchors.fill: parent; spacing: 8
                        Text {
                            Layout.fillWidth: true
                            text: "🍓 " + modelData.title
                            color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12; elide: Text.ElideRight
                        }
                        MxButton {
                            compact: true; variant: "primary"; text: "⬇️ In C++-Tresor"
                            onClicked: NotesSync.importPiConversationToVault(modelData.id, modelData.title)
                        }
                    }
                }
            }
        }
    }
}
