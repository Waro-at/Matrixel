import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: manRoot
    color: Design.bg

    property string searchQ: ""
    property string activeCat: "all"
    property string expandedCardId: "quickstart-willkommen"

    readonly property var visibleCards: {
        var all = MemoryEngine.manualCards || [];
        var q = manRoot.searchQ.trim().toLowerCase();
        var out = [];
        for (var i = 0; i < all.length; ++i) {
            var c = all[i];
            var cat = String(c.kategorie || "handbuch");
            if (manRoot.activeCat === "quickstart" && cat !== "quickstart") continue;
            if (manRoot.activeCat === "handbuch" && cat === "quickstart") continue;
            if (q.length > 0) {
                var hay = (String(c.titel || "") + " " + String(c.kurzEssenz || "") + " " + String(c.inhalt || "")).toLowerCase();
                if (hay.indexOf(q) === -1) continue;
            }
            out.push(c);
        }
        return out;
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        MxCard {
            Layout.fillWidth: true
            padding: 10
            ColumnLayout {
                width: parent.width
                spacing: 6

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        Layout.fillWidth: true
                        text: "📘 Matrixel OS – Starthilfe & Ausgeliefertes Handbuch (" + (MemoryEngine.manualCards ? MemoryEngine.manualCards.length : 0) + " Kapitel)"
                        color: Design.textPrimary
                        font.pixelSize: 13
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                    }
                    MxCheckBox {
                        checked: MemoryEngine.showStartupManual
                        text: "Beim Programmstart zeigen"
                        onToggled: function(v) { MemoryEngine.showStartupManual = v }
                    }
                }

                Flow {
                    Layout.fillWidth: true
                    spacing: 6
                    MxInput {
                        width: Math.max(180, Math.min(320, manRoot.width - 260))
                        placeholderText: "🔍 Im Handbuch suchen (z. B. Fenster, Dirigent, Backup, Pi)..."
                        text: manRoot.searchQ
                        onTextEdited: manRoot.searchQ = text
                    }
                    MxButton {
                        compact: true
                        primary: manRoot.activeCat === "all"
                        text: "Alle Kapitel"
                        onClicked: manRoot.activeCat = "all"
                    }
                    MxButton {
                        compact: true
                        primary: manRoot.activeCat === "quickstart"
                        text: "🚀 Einsteiger-Start"
                        onClicked: manRoot.activeCat = "quickstart"
                    }
                    MxButton {
                        compact: true
                        primary: manRoot.activeCat === "handbuch"
                        text: "📖 Nachschlagewerk"
                        onClicked: manRoot.activeCat = "handbuch"
                    }
                }
            }
        }

        ListView {
            id: manList
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 6
            model: manRoot.visibleCards
            ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

            delegate: MxCard {
                readonly property bool open: manRoot.expandedCardId === modelData.id
                width: manList.width - 8
                padding: 10
                activeHighlight: open

                ColumnLayout {
                    width: parent.width
                    spacing: 6

                    Item {
                        Layout.fillWidth: true
                        implicitHeight: Math.max(24, mTitle.implicitHeight + 4)
                        RowLayout {
                            anchors.fill: parent
                            spacing: 6
                            Text { text: open ? "▾" : "▸"; color: Design.accent; font.pixelSize: 13; font.weight: Font.Medium }
                            Text {
                                id: mTitle
                                Layout.fillWidth: true
                                text: modelData.titel || ""
                                color: Design.textPrimary
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                wrapMode: Text.WordWrap
                            }
                            MxBadge { text: modelData.kategorie === "quickstart" ? "Start-Hilfe" : "Handbuch" }
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: manRoot.expandedCardId = open ? "" : String(modelData.id || "")
                        }
                    }

                    Text {
                        visible: !open && Boolean(modelData.kurzEssenz && modelData.kurzEssenz.length > 0)
                        Layout.fillWidth: true
                        text: modelData.kurzEssenz || ""
                        color: Design.textMuted
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                    }

                    Rectangle {
                        visible: open
                        Layout.fillWidth: true
                        implicitHeight: Math.max(44, mBody.implicitHeight + 16)
                        radius: Design.radiusInput
                        color: Design.withAlpha(Design.surface, 0.78)
                        border.width: 1
                        border.color: Design.border

                        TextEdit {
                            id: mBody
                            anchors.fill: parent
                            anchors.margins: 8
                            readOnly: true
                            selectByMouse: true
                            text: modelData.inhalt || modelData.kurzEssenz || ""
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            wrapMode: TextEdit.Wrap
                        }
                    }
                }
            }
        }
    }
}
