import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"
import "notes"

Rectangle {
    id: todoRoot
    color: Design.bg

    property string editingTodoId: ""
    property string editDraftText: ""
    property string editDraftDesc: ""
    property string pendingAttachTodoId: ""
    property bool newImportant: false

    MxNativeFileDialogOverlay {
        id: imgPicker
        onFileChosen: function(filePath, kiLocked) {
            if (todoRoot.pendingAttachTodoId.length > 0 && filePath.length > 0) {
                NotesSync.attachImageToTodo(todoRoot.pendingAttachTodoId, filePath);
                todoRoot.pendingAttachTodoId = "";
            }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 10

        NotesBoardCategoryBar {
            Layout.fillWidth: true
            sisterMode: "notes"
        }

        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6

                    MxButton {
                        compact: true
                        variant: todoRoot.newImportant ? "primary" : "soft"
                        label: todoRoot.newImportant ? "★" : "☆"
                        tooltipText: "Als wichtig markieren"
                        onClicked: todoRoot.newImportant = !todoRoot.newImportant
                    }

                    MxInput {
                        id: newTodoInput
                        Layout.fillWidth: true
                        placeholderText: "Neue Aufgabe in '" + NotesSync.activeCategoryName + "'..."
                        onAccepted: {
                            if (text.trim().length > 0) {
                                NotesSync.addTodo(text.trim(), newTodoDesc.text.trim(), todoRoot.newImportant);
                                text = "";
                                newTodoDesc.text = "";
                                todoRoot.newImportant = false;
                            }
                        }
                    }

                    MxButton {
                        compact: true
                        variant: "primary"
                        label: "+ Hinzu"
                        onClicked: {
                            if (newTodoInput.text.trim().length > 0) {
                                NotesSync.addTodo(newTodoInput.text.trim(), newTodoDesc.text.trim(), todoRoot.newImportant);
                                newTodoInput.text = "";
                                newTodoDesc.text = "";
                                todoRoot.newImportant = false;
                            }
                        }
                    }
                }

                MxInput {
                    id: newTodoDesc
                    Layout.fillWidth: true
                    placeholderText: "Optionale Notiz / Details zur Aufgabe..."
                    onAccepted: newTodoInput.accepted()
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 6
                    Repeater {
                        model: [
                            { id: "all", label: "Alle" },
                            { id: "important", label: "★ Wichtig" },
                            { id: "open", label: "Offen" },
                            { id: "done", label: "✓ Erledigt" }
                        ]
                        delegate: MxButton {
                            compact: true
                            variant: NotesSync.todoFilter === modelData.id ? "primary" : "soft"
                            label: modelData.label
                            onClicked: NotesSync.todoFilter = modelData.id
                        }
                    }
                    MxButton {
                        compact: true
                        variant: "soft"
                        label: "🧹 Erledigte aufräumen"
                        onClicked: NotesSync.clearCompletedTodos()
                    }
                }

                MxInput {
                    Layout.fillWidth: true
                    placeholderText: "Aufgaben filtern..."
                    text: NotesSync.searchQuery
                    onTextEdited: NotesSync.searchQuery = text
                }
            }
        }

        ListView {
            id: todoList
            Layout.fillWidth: true
            Layout.fillHeight: true
            interactive: contentHeight > height
            clip: true
            spacing: 8
            model: NotesSync.activeTodos

            delegate: Rectangle {
                id: cardRect
                width: todoList.width
                readonly property bool isEditing: todoRoot.editingTodoId === modelData.id
                readonly property string itemTodoId: modelData.id || ""
                readonly property var attList: modelData.attachments || []
                implicitHeight: innerCol.implicitHeight + 20
                height: implicitHeight
                radius: Math.min(14, Design.radiusCard)
                color: dropArea.containsDrag ? Design.activeItemBg : Design.cardBg
                border.width: dropArea.containsDrag ? 2 : 1
                border.color: dropArea.containsDrag ? Design.accent : (modelData.important ? Design.starColor : Design.cardBorder)

                DropArea {
                    id: dropArea
                    anchors.fill: parent
                    onDropped: function(drop) {
                        if (drop.hasUrls && drop.urls.length > 0) {
                            for (var i = 0; i < drop.urls.length; ++i)
                                NotesSync.attachImageToTodo(modelData.id, String(drop.urls[i]));
                        } else if (drop.hasText && drop.text.trim().length > 0) {
                            NotesSync.attachImageToTodo(modelData.id, drop.text.trim());
                        }
                    }
                }

                ColumnLayout {
                    id: innerCol
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 10
                    spacing: 8

                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 8

                        MxCheckBox {
                            checked: Boolean(modelData.done)
                            onToggled: NotesSync.toggleTodo(modelData.id)
                        }

                        ColumnLayout {
                            visible: !cardRect.isEditing
                            Layout.fillWidth: true
                            spacing: 3

                            Text {
                                Layout.fillWidth: true
                                text: modelData.text || ""
                                color: modelData.done ? Design.textMuted : Design.text
                                font.family: Design.fontSans
                                font.pixelSize: 13
                                font.weight: Font.Medium
                                font.strikeout: Boolean(modelData.done)
                                wrapMode: Text.WordWrap
                            }

                            Text {
                                visible: (modelData.description || "").length > 0
                                Layout.fillWidth: true
                                text: modelData.description || ""
                                color: Design.textMuted
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                wrapMode: Text.WordWrap
                            }

                            MouseArea {
                                Layout.fillWidth: true
                                height: 2
                            }
                        }

                        ColumnLayout {
                            visible: cardRect.isEditing
                            Layout.fillWidth: true
                            spacing: 6

                            MxInput {
                                id: editTxtInput
                                Layout.fillWidth: true
                                text: todoRoot.editDraftText
                                onTextEdited: todoRoot.editDraftText = text
                                onAccepted: {
                                    NotesSync.updateTodo(modelData.id, todoRoot.editDraftText, todoRoot.editDraftDesc);
                                    todoRoot.editingTodoId = "";
                                }
                            }
                            MxTextArea {
                                Layout.fillWidth: true
                                submitOnEnter: false
                                placeholderText: "Beschreibung / Details..."
                                text: todoRoot.editDraftDesc
                                onTextChanged: if (cardRect.isEditing) todoRoot.editDraftDesc = text
                            }
                            RowLayout {
                                spacing: 6
                                MxButton {
                                    compact: true; variant: "primary"; label: "Speichern"
                                    onClicked: {
                                        NotesSync.updateTodo(modelData.id, todoRoot.editDraftText, todoRoot.editDraftDesc);
                                        todoRoot.editingTodoId = "";
                                    }
                                }
                                MxButton {
                                    compact: true; variant: "soft"; label: "Abbrechen"
                                    onClicked: todoRoot.editingTodoId = ""
                                }
                            }
                        }

                        RowLayout {
                            spacing: 4
                            Layout.alignment: Qt.AlignTop

                            MxButton {
                                compact: true
                                variant: "soft"
                                label: "✎"
                                tooltipText: "Aufgabe bearbeiten"
                                onClicked: {
                                    if (cardRect.isEditing) {
                                        todoRoot.editingTodoId = "";
                                    } else {
                                        todoRoot.editDraftText = modelData.text || "";
                                        todoRoot.editDraftDesc = modelData.description || "";
                                        todoRoot.editingTodoId = modelData.id;
                                    }
                                }
                            }
                            MxButton {
                                compact: true
                                variant: "soft"
                                label: "📷"
                                tooltipText: "Bild anhängen (oder einfach per Maus hierher ziehen!)"
                                onClicked: {
                                    todoRoot.pendingAttachTodoId = modelData.id;
                                    imgPicker.openPicker("image");
                                }
                            }
                            MxButton {
                                compact: true
                                variant: modelData.important ? "primary" : "soft"
                                label: modelData.important ? "★" : "☆"
                                tooltipText: "Wichtig umschalten"
                                onClicked: NotesSync.toggleTodoImportant(modelData.id)
                            }
                            MxButton {
                                compact: true
                                variant: "danger"
                                label: "✕"
                                tooltipText: "In den Papierkorb"
                                onClicked: NotesSync.deleteTodo(modelData.id)
                            }
                        }
                    }

                    Flow {
                        visible: cardRect.attList.length > 0
                        Layout.fillWidth: true
                        spacing: 8

                        Repeater {
                            model: cardRect.attList
                            delegate: Rectangle {
                                width: 96; height: 72
                                radius: Design.radiusInput
                                clip: true
                                color: Design.surfaceElevated
                                border.width: 1; border.color: Design.border

                                Image {
                                    anchors.fill: parent
                                    anchors.margins: 2
                                    source: modelData.dataUrl || ""
                                    fillMode: Image.PreserveAspectCrop
                                    asynchronous: true
                                }

                                Rectangle {
                                    anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 3
                                    width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                                    color: Qt.rgba(0, 0, 0, 0.68)
                                    Text { anchors.centerIn: parent; text: "✕"; color: "#ffffff"; font.pixelSize: 10; font.weight: Font.Medium }
                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: NotesSync.removeTodoAttachment(cardRect.itemTodoId, modelData.id)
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
