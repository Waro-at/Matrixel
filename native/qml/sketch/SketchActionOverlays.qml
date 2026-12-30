import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0

Item {
    id: ovRoot
    anchors.fill: parent
    property var sketchItem: null
    property bool gedankenOpen: false
    property bool sammelmappeOpen: false
    property real topAnchorY: 64
    property string gedankenText: ""

    signal closeGedankenRequested()

    property bool textEditorVisible: false
    property real editTxtX: 80
    property real editTxtY: 80
    property int editTxtSize: 22
    property bool editTxtCard: false
    property string editTxtId: ""

    function openTextEditor(tx, ty, existing, fsize, isCard, elId) {
        editTxtX = tx; editTxtY = ty; editTxtSize = fsize; editTxtCard = isCard; editTxtId = elId;
        textDraftArea.text = existing;
        textEditorVisible = true;
        textDraftArea.forceActiveFocus();
    }

    // AUSSCHNITT-LEISTE (Strg+C / Strg+X)
    Rectangle {
        visible: ovRoot.sketchItem ? ovRoot.sketchItem.hasCropRect : false
        x: ovRoot.sketchItem ? Math.max(12, Math.min(ovRoot.width - width - 12, ovRoot.sketchItem.cropRect.x)) : 12
        y: ovRoot.sketchItem ? Math.max(54, Math.min(ovRoot.height - 50, ovRoot.sketchItem.cropRect.y + ovRoot.sketchItem.cropRect.height + 10)) : 54
        height: 34; width: cropRow.implicitWidth + 20; radius: Math.min(17, Design.radiusPanel)
        color: "#111827"; border.color: "#0EA5E9"; border.width: 1; z: 60
        Row {
            id: cropRow; anchors.centerIn: parent; spacing: 8
            Rectangle {
                height: 24; width: 118; radius: Math.min(12, Design.radiusControl); color: "#0284C7"
                Text { anchors.centerIn: parent; text: "📋 Kopieren (Strg+C)"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ovRoot.sketchItem.copyCropSelection() }
            }
            Rectangle {
                height: 24; width: 142; radius: Math.min(12, Design.radiusControl); color: "#D97706"
                Text { anchors.centerIn: parent; text: "✂ Ausschneiden (Strg+X)"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ovRoot.sketchItem.cutCropSelection() }
            }
            Text {
                text: "✕"; color: "#CBD5E1"; font.pixelSize: 13; anchors.verticalCenter: parent.verticalCenter
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ovRoot.sketchItem.cancelCropSelection() }
            }
        }
    }

    // MARKIERTES OBJEKT LEISTE (Duplizieren / Löschen)
    Rectangle {
        visible: ovRoot.sketchItem ? (ovRoot.sketchItem.hasSelection && !ovRoot.sketchItem.hasCropRect) : false
        anchors.bottom: parent.bottom; anchors.bottomMargin: 12
        anchors.right: parent.right; anchors.rightMargin: 14
        height: 34; width: selRow.implicitWidth + 20; radius: Math.min(17, Design.radiusPanel)
        color: "#111827"; border.color: "#38BDF8"; border.width: 1; z: 60
        Row {
            id: selRow; anchors.centerIn: parent; spacing: 8
            Text { text: "Objekt (ziehen / 8 Griffe)"; color: "#E0F2FE"; font.pixelSize: 11; anchors.verticalCenter: parent.verticalCenter }
            Rectangle {
                height: 24; width: 92; radius: Math.min(12, Design.radiusControl); color: "#0284C7"
                Text { anchors.centerIn: parent; text: "⧉ Duplizieren"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ovRoot.sketchItem.duplicateSelected() }
            }
            Rectangle {
                height: 24; width: 74; radius: Math.min(12, Design.radiusControl); color: "#DC2626"
                Text { anchors.centerIn: parent; text: "🗑 Löschen"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ovRoot.sketchItem.deleteSelected() }
            }
        }
    }

    // INLINE TEXT- & KÄRTCHEN-EDITOR
    Rectangle {
        visible: ovRoot.textEditorVisible
        x: Math.max(12, Math.min(ovRoot.width - 280, ovRoot.editTxtX))
        y: Math.max(52, Math.min(ovRoot.height - 150, ovRoot.editTxtY))
        width: 268; height: 138; radius: Design.radiusWindow
        color: "#1E2430"; border.color: "#F59E0B"; border.width: 2; z: 80
        ColumnLayout {
            anchors.fill: parent; anchors.margins: 8; spacing: 6
            RowLayout {
                Layout.fillWidth: true
                Text { text: ovRoot.editTxtCard ? "🗂 Kärtchen" : "🔤 Text"; color: "#FDE68A"; font.pixelSize: 11; font.weight: Font.Medium; Layout.fillWidth: true }
                Repeater {
                    model: [{ l: "S", s: 16 }, { l: "M", s: 22 }, { l: "L", s: 32 }]
                    delegate: Rectangle {
                        width: 22; height: 20; radius: Math.min(10, Design.radiusControl)
                        color: ovRoot.editTxtSize === modelData.s ? "#F59E0B" : "#334155"
                        Text { anchors.centerIn: parent; text: modelData.l; color: "#FFFFFF"; font.pixelSize: 10; font.weight: Font.Medium }
                        MouseArea { anchors.fill: parent; onClicked: ovRoot.editTxtSize = modelData.s }
                    }
                }
            }
            TextArea {
                id: textDraftArea
                Layout.fillWidth: true; Layout.fillHeight: true
                color: "#0F172A"; font.pixelSize: 13
                background: Rectangle { radius: Design.radiusInput; color: "#F8FAFC" }
            }
            RowLayout {
                Layout.fillWidth: true
                Item { Layout.fillWidth: true }
                Rectangle {
                    width: 68; height: 24; radius: Math.min(12, Design.radiusControl); color: "#334155"
                    Text { anchors.centerIn: parent; text: "Abbrechen"; color: "#E2E8F0"; font.pixelSize: 11 }
                    MouseArea { anchors.fill: parent; onClicked: ovRoot.textEditorVisible = false }
                }
                Rectangle {
                    width: 68; height: 24; radius: Math.min(12, Design.radiusControl); color: "#D97706"
                    Text { anchors.centerIn: parent; text: "Setzen"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            ovRoot.sketchItem.addOrUpdateTextElement(ovRoot.editTxtX, ovRoot.editTxtY, textDraftArea.text, ovRoot.editTxtSize, ovRoot.editTxtCard, ovRoot.editTxtId);
                            ovRoot.textEditorVisible = false;
                        }
                    }
                }
            }
        }
    }

    // GEDANKEN-BUCH RECHTS AN DER BLATTKANTE
    Rectangle {
        visible: ovRoot.gedankenOpen && !ovRoot.sammelmappeOpen
        y: ovRoot.topAnchorY
        height: Math.max(180, ovRoot.height - ovRoot.topAnchorY - 10)
        anchors.right: parent.right; anchors.rightMargin: 8
        width: 290; radius: Design.radiusWindow
        color: "#F7F3EA"; border.color: "#D6CFC0"; border.width: 1; z: 55
        ColumnLayout {
            anchors.fill: parent; anchors.margins: 12; spacing: 8
            RowLayout {
                Layout.fillWidth: true
                Text { text: "📖 Blatt-Rückseite & Gedanken"; color: "#1E293B"; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                Text { text: "✕"; color: "#64748B"; font.pixelSize: 13; MouseArea { anchors.fill: parent; onClicked: ovRoot.closeGedankenRequested() } }
            }
            TextArea {
                Layout.fillWidth: true; Layout.fillHeight: true
                placeholderText: "Gedanken zu diesem Blatt festhalten…"
                text: ovRoot.gedankenText
                onTextChanged: ovRoot.gedankenText = text
                wrapMode: TextEdit.Wrap
                color: "#0F172A"; font.pixelSize: 13
                background: Rectangle { radius: Design.radiusInput; color: "#FFFFFF"; border.color: "#E2E8F0" }
            }
            Rectangle {
                Layout.fillWidth: true; height: 32; radius: Math.min(16, Design.radiusControl); color: "#D97706"
                Text { anchors.centerIn: parent; text: "💬 Blatt + Gedanken im Roller besprechen"; color: "#FFFFFF"; font.pixelSize: 11; font.weight: Font.Medium }
                MouseArea {
                    anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        var sp = ovRoot.sketchItem.saveToHeimat();
                        AiEngine.attachFileForContext(sp);
                        StageCtrl.chatSheetCollapsed = false;
                        if (ovRoot.gedankenText.trim().length > 0) AiEngine.sendPrompt(ovRoot.gedankenText.trim());
                    }
                }
            }
        }
    }
}
