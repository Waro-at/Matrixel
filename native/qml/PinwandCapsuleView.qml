import QtQuick
import QtQuick.Layouts
import "components"
import "notes"

Item {
    id: pinRoot
    property string capsuleId: "notes"
    property string instanceId: "notes"
    signal transferToAtelierRequested(string path)
    property string editingNoteId: ""
    property string editTitle: ""
    property string editContent: ""
    property bool creatingNew: false
    property string newTitle: ""
    property string newContent: ""
    property string newColor: "amber"
    property string attachTargetNoteId: ""
    property string draggedNoteId: ""
    property string hoverDropNoteId: ""
    property bool twoColumnGrid: width >= 560

    readonly property var colorPalette: [
        { key: "amber",   hex: "#F59E0B", tintLight: "#FEF3C7", tintDark: "#3B2A10", name: "Sonnengelb" },
        { key: "emerald", hex: "#10B981", tintLight: "#D1FAE5", tintDark: "#0E3327", name: "Smaragd" },
        { key: "sky",     hex: "#0EA5E9", tintLight: "#E0F2FE", tintDark: "#0F293D", name: "Himmelblau" },
        { key: "violet",  hex: "#8B5CF6", tintLight: "#EDE9FE", tintDark: "#271B42", name: "Lavendel" },
        { key: "rose",    hex: "#F43F5E", tintLight: "#FFE4E6", tintDark: "#3D1622", name: "Koralle" }
    ]

    function colorEntry(k) {
        for (let i = 0; i < colorPalette.length; ++i) {
            if (colorPalette[i].key === k) return colorPalette[i];
        }
        return colorPalette[0];
    }

    MxNativeFileDialogOverlay {
        id: imgPicker
        onFileChosen: function(path, locked) {
            if (pinRoot.attachTargetNoteId.length > 0)
                NotesSync.attachImageToNote(pinRoot.attachTargetNoteId, path);
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        NotesBoardCategoryBar {
            Layout.fillWidth: true
            sisterMode: "todos"
        }

        MxCard {
            Layout.fillWidth: true
            padding: 8
            RowLayout {
                width: parent.width
                spacing: 8

                MxButton {
                    text: creatingNew ? "Abbrechen" : "Neues Kärtchen"
                    vectorShape: creatingNew ? "close" : "plus"
                    variant: creatingNew ? "secondary" : "primary"
                    compact: true
                    onClicked: creatingNew = !creatingNew
                }

                MxButton {
                    text: "Alle"
                    compact: true
                    activeState: NotesSync.noteColorFilter === "all"
                    onClicked: NotesSync.noteColorFilter = "all"
                }

                Repeater {
                    model: pinRoot.colorPalette
                    delegate: Rectangle {
                        width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                        color: modelData.hex
                        border.width: NotesSync.noteColorFilter === modelData.key ? 2 : 1
                        border.color: NotesSync.noteColorFilter === modelData.key ? Design.textPrimary : Qt.rgba(0,0,0,0.25)
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            hoverEnabled: true
                            onEntered: Design.showGlobalTooltip(parent, "Nach Farbe filtern: " + modelData.name)
                            onExited: Design.hideGlobalTooltip()
                            onClicked: NotesSync.noteColorFilter = (NotesSync.noteColorFilter === modelData.key ? "all" : modelData.key)
                        }
                    }
                }

                Item { Layout.fillWidth: true }

                MxButton {
                    text: NotesSync.noteSortMode === "custom" ? "Eigene Ordnung"
                        : NotesSync.noteSortMode === "updated" ? "Zuletzt geändert"
                        : NotesSync.noteSortMode === "color" ? "Nach Farbe" : "A–Z"
                    compact: true
                    tooltip: "Sortierung wählen (Eigene Ordnung erlaubt Verschieben per Maus)"
                    onClicked: sortPop.openAtItem(this)
                }

                MxButton {
                    vectorShape: pinRoot.twoColumnGrid ? "grid" : "list"
                    compact: true
                    tooltip: pinRoot.twoColumnGrid ? "1-Spalten-Ansicht" : "2-Spalten-Pinwand"
                    onClicked: pinRoot.twoColumnGrid = !pinRoot.twoColumnGrid
                }
            }
        }

        MxPopover {
            id: sortPop
            preferredWidth: 220
            ColumnLayout {
                width: parent.width
                spacing: 4
                Repeater {
                    model: [
                        { k: "custom",  lbl: "Eigene Ordnung (Maus-Ziehen)" },
                        { k: "updated", lbl: "Zuletzt geändert" },
                        { k: "color",   lbl: "Nach Farbe" },
                        { k: "az",      lbl: "Alphabetisch A–Z" }
                    ]
                    delegate: MxButton {
                        Layout.fillWidth: true
                        text: modelData.lbl
                        activeState: NotesSync.noteSortMode === modelData.k
                        compact: true
                        onClicked: { NotesSync.noteSortMode = modelData.k; sortPop.closePopover(); }
                    }
                }
            }
        }

        MxCard {
            Layout.fillWidth: true
            visible: pinRoot.creatingNew
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    MxInput {
                        Layout.fillWidth: true
                        placeholderText: "Titel des Notiz-Kärtchens..."
                        text: pinRoot.newTitle
                        onTextChanged: pinRoot.newTitle = text
                    }
                    Repeater {
                        model: pinRoot.colorPalette
                        delegate: Rectangle {
                            width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                            color: modelData.hex
                            border.width: pinRoot.newColor === modelData.key ? 2 : 1
                            border.color: pinRoot.newColor === modelData.key ? Design.textPrimary : "transparent"
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: pinRoot.newColor = modelData.key
                            }
                        }
                    }
                }
                MxTextArea {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 84
                    submitOnEnter: false
                    placeholderText: "Gedanken, Ideen oder Merksätze..."
                    text: pinRoot.newContent
                    onTextChanged: pinRoot.newContent = text
                }
                RowLayout {
                    Layout.fillWidth: true
                    Item { Layout.fillWidth: true }
                    MxButton {
                        text: "Kärtchen anheften"
                        variant: "primary"
                        compact: true
                        onClicked: {
                            if (pinRoot.newTitle.trim().length > 0 || pinRoot.newContent.trim().length > 0) {
                                NotesSync.addNote(pinRoot.newTitle, pinRoot.newContent, pinRoot.newColor);
                                pinRoot.newTitle = ""; pinRoot.newContent = ""; pinRoot.creatingNew = false;
                            }
                        }
                    }
                }
            }
        }

        Flickable {
            id: notesFlick
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentWidth: width
            contentHeight: notesGrid.implicitHeight + 16
            boundsBehavior: Flickable.StopAtBounds

            GridLayout {
                id: notesGrid
                width: notesFlick.width
                columns: pinRoot.twoColumnGrid && width >= 520 ? 2 : 1
                columnSpacing: 10
                rowSpacing: 10

                Repeater {
                    model: NotesSync.activeNotes
                    delegate: Rectangle {
                        id: noteCard
                        required property var modelData
                        required property int index
                        readonly property var cSpec: pinRoot.colorEntry(modelData.color || "amber")
                        readonly property bool isEditing: pinRoot.editingNoteId === modelData.id
                        readonly property bool isDropTarget: pinRoot.hoverDropNoteId === modelData.id && pinRoot.draggedNoteId !== modelData.id

                        Layout.fillWidth: true
                        Layout.alignment: Qt.AlignTop
                        implicitHeight: cardCol.implicitHeight + 20
                        radius: Design.radiusCard
                        color: Design.darkMode ? cSpec.tintDark : cSpec.tintLight
                        border.width: isDropTarget ? 2 : 1
                        border.color: isDropTarget ? Design.accent : Qt.rgba(0,0,0,0.16)

                        DropArea {
                            anchors.fill: parent
                            onDropped: function(drop) {
                                if (drop.hasUrls && drop.urls.length > 0)
                                    NotesSync.attachImageToNote(noteCard.modelData.id, drop.urls[0].toString());
                            }
                        }

                        ColumnLayout {
                            id: cardCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 10
                            spacing: 6

                            RowLayout {
                                Layout.fillWidth: true
                                spacing: 6

                                Rectangle {
                                    id: dragHandle
                                    width: 22; height: 22; radius: Math.min(11, Design.radiusControl)
                                    color: dragMa.pressed ? Qt.rgba(0,0,0,0.14) : "transparent"
                                    Text { anchors.centerIn: parent; text: "⠿"; font.pixelSize: 14; color: Design.textMuted }
                                    MouseArea {
                                        id: dragMa
                                        anchors.fill: parent
                                        cursorShape: pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                                        hoverEnabled: true
                                        onEntered: Design.showGlobalTooltip(dragHandle, "Gedrückt halten & auf anderes Kärtchen ziehen zum Verschieben in der Rangordnung")
                                        onExited: Design.hideGlobalTooltip()
                                        onPressed: pinRoot.draggedNoteId = noteCard.modelData.id
                                        onPositionChanged: function(mouse) {
                                            if (!pressed) return;
                                            const pt = dragHandle.mapToItem(notesGrid, mouse.x, mouse.y);
                                            for (let i = 0; i < notesGrid.children.length; ++i) {
                                                const ch = notesGrid.children[i];
                                                if (ch && ch.modelData && ch.modelData.id && ch.modelData.id !== noteCard.modelData.id) {
                                                    if (pt.x >= ch.x && pt.x <= ch.x + ch.width && pt.y >= ch.y && pt.y <= ch.y + ch.height) {
                                                        pinRoot.hoverDropNoteId = ch.modelData.id;
                                                        return;
                                                    }
                                                }
                                            }
                                            pinRoot.hoverDropNoteId = "";
                                        }
                                        onReleased: {
                                            if (pinRoot.draggedNoteId.length > 0 && pinRoot.hoverDropNoteId.length > 0 && pinRoot.draggedNoteId !== pinRoot.hoverDropNoteId)
                                                NotesSync.reorderNote(pinRoot.draggedNoteId, pinRoot.hoverDropNoteId);
                                            pinRoot.draggedNoteId = "";
                                            pinRoot.hoverDropNoteId = "";
                                        }
                                    }
                                }

                                Text {
                                    Layout.fillWidth: true
                                    visible: !noteCard.isEditing
                                    text: noteCard.modelData.title || "Notiz"
                                    font.pixelSize: 14
                                    font.weight: Font.Medium
                                    color: Design.textPrimary
                                    elide: Text.ElideRight
                                }

                                Repeater {
                                    model: pinRoot.colorPalette
                                    delegate: Rectangle {
                                        width: 13; height: 13; radius: Math.min(6.5, Design.radiusIndicator)
                                        color: modelData.hex
                                        border.width: (noteCard.modelData.color || "amber") === modelData.key ? 2 : 1
                                        border.color: (noteCard.modelData.color || "amber") === modelData.key ? Design.textPrimary : Qt.rgba(0,0,0,0.2)
                                        MouseArea {
                                            anchors.fill: parent
                                            cursorShape: Qt.PointingHandCursor
                                            hoverEnabled: true
                                            onEntered: Design.showGlobalTooltip(parent, "Farbe ändern: " + modelData.name)
                                            onExited: Design.hideGlobalTooltip()
                                            onClicked: NotesSync.setNoteColor(noteCard.modelData.id, modelData.key)
                                        }
                                    }
                                }

                                MxButton {  compact: true; tooltip: "Nach oben"; onClicked: NotesSync.moveNoteStep(noteCard.modelData.id, -1) }
                                MxButton {  compact: true; tooltip: "Nach unten"; onClicked: NotesSync.moveNoteStep(noteCard.modelData.id, 1) }
                                MxButton {  compact: true; tooltip: "Bild / GIF anheften"; onClicked: { pinRoot.attachTargetNoteId = noteCard.modelData.id; imgPicker.openPicker("image"); } }
                                MxButton {
                                     compact: true; tooltip: "Bearbeiten"
                                    onClicked: { pinRoot.editingNoteId = noteCard.modelData.id; pinRoot.editTitle = noteCard.modelData.title || ""; pinRoot.editContent = noteCard.modelData.content || ""; }
                                }
                                MxButton {  compact: true; tooltip: "In Aufgabe umwandeln"; onClicked: NotesSync.convertNoteToTodo(noteCard.modelData.id) }
                                MxButton {  compact: true; tooltip: "Löschen"; onClicked: NotesSync.deleteNote(noteCard.modelData.id) }
                            }

                            Text {
                                Layout.fillWidth: true
                                visible: !noteCard.isEditing && (noteCard.modelData.content || "").length > 0
                                text: noteCard.modelData.content || ""
                                font.pixelSize: 13
                                color: Design.textPrimary
                                wrapMode: Text.WordWrap
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                visible: noteCard.isEditing
                                spacing: 6
                                MxInput { Layout.fillWidth: true; text: pinRoot.editTitle; onTextChanged: pinRoot.editTitle = text }
                                MxTextArea { Layout.fillWidth: true; Layout.preferredHeight: 90; submitOnEnter: false; text: pinRoot.editContent; onTextChanged: pinRoot.editContent = text }
                                RowLayout {
                                    Layout.fillWidth: true
                                    Item { Layout.fillWidth: true }
                                    MxButton { text: "Abbrechen"; compact: true; onClicked: pinRoot.editingNoteId = "" }
                                    MxButton {
                                        text: "Speichern";  variant: "primary"; compact: true
                                        onClicked: { NotesSync.updateNote(noteCard.modelData.id, pinRoot.editTitle, pinRoot.editContent); pinRoot.editingNoteId = ""; }
                                    }
                                }
                            }

                            Flow {
                                Layout.fillWidth: true
                                spacing: 8
                                visible: noteCard.modelData.attachments && noteCard.modelData.attachments.length > 0
                                Repeater {
                                    model: noteCard.modelData.attachments || []
                                    delegate: Rectangle {
                                        width: 124; height: 88; radius: Design.radiusCard; clip: true
                                        color: Qt.rgba(0,0,0,0.08)
                                        border.width: 1; border.color: Design.border
                                        AnimatedImage { anchors.fill: parent; source: modelData.dataUrl || ""; fillMode: Image.PreserveAspectCrop; playing: true }
                                        MxButton {
                                            anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 3
                                             compact: true
                                            onClicked: NotesSync.removeNoteAttachment(noteCard.modelData.id, modelData.id)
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
}
