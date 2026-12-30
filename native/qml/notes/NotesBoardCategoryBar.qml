import QtQuick
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: barRoot
    property string sisterMode: "notes" // "notes" oder "todos"
    spacing: 8

    Flow {
        Layout.fillWidth: true
        spacing: 6

        Repeater {
            model: NotesSync.categories
            delegate: Rectangle {
                readonly property bool active: modelData.id === NotesSync.activeCategoryId
                height: 30
                width: catRow.implicitWidth + 18
                radius: Math.min(height * 0.5, Design.radiusChip)
                color: active ? Design.btnPrimaryBg : Design.surfaceElevated
                border.width: 1
                border.color: active ? Design.btnPrimaryBorder : Design.border

                RowLayout {
                    id: catRow
                    anchors.centerIn: parent
                    spacing: 5
                    Text {
                        text: (modelData.emoji || "📋") + " " + modelData.name
                        color: active ? Design.btnPrimaryFg : Design.text
                        font.family: Design.fontSans
                        font.pixelSize: 12
                        font.weight: (active) ? Font.Medium : Font.Normal
                    }
                    Rectangle {
                        visible: (barRoot.sisterMode === "notes" ? (modelData.openCount || 0) : (modelData.notesCount || 0)) > 0
                        height: 17
                        width: Math.max(17, cntLbl.implicitWidth + 8)
                        radius: Math.min(8.5, Design.radiusChip)
                        color: active ? Qt.rgba(1, 1, 1, 0.22) : Design.badgeBg
                        Text {
                            id: cntLbl
                            anchors.centerIn: parent
                            text: String(barRoot.sisterMode === "notes" ? (modelData.openCount || 0) : (modelData.notesCount || 0))
                            color: active ? Design.btnPrimaryFg : Design.badgeFg
                            font.pixelSize: 10
                            font.weight: Font.Medium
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
            compact: true
            variant: "soft"
            label: NotesSync.activeCategoryAiUnlocked ? "✨ KI darf lesen" : "🔒 KI gesperrt"
            onClicked: NotesSync.toggleCategoryAiLock(NotesSync.activeCategoryId)
        }

        MxButton {
            compact: true
            variant: "soft"
            label: "+ Liste"
            onClicked: newCatRow.visible = !newCatRow.visible
        }

        MxButton {
            compact: true
            variant: "soft"
            label: barRoot.sisterMode === "notes" ? "📌 Pinwand öffnen" : "✅ Aufgaben öffnen"
            onClicked: {
                if (barRoot.sisterMode === "notes")
                    DesktopGrid.spawnCapsule("notes", "Notizen & Pinwand", "📌", "", false);
                else
                    DesktopGrid.spawnCapsule("todos", "Aufgaben & To-Do", "✅", "", false);
            }
        }
    }

    RowLayout {
        id: newCatRow
        visible: false
        Layout.fillWidth: true
        spacing: 6
        MxInput {
            id: newCatField
            Layout.fillWidth: true
            placeholderText: "Name der neuen Liste..."
            onAccepted: {
                if (text.trim().length > 0) {
                    NotesSync.createCategory(text.trim(), "🌸");
                    text = "";
                    newCatRow.visible = false;
                }
            }
        }
        MxButton {
            compact: true
            variant: "primary"
            label: "Anlegen"
            onClicked: {
                if (newCatField.text.trim().length > 0) {
                    NotesSync.createCategory(newCatField.text.trim(), "🌸");
                    newCatField.text = "";
                    newCatRow.visible = false;
                }
            }
        }
    }
}
