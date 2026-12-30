import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: bibRoot
    property string instanceId: ""

    ColumnLayout {
        anchors.fill: parent
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxInput {
                id: searchBox
                Layout.fillWidth: true
                placeholderText: "📚 Wissen im ganzen Haus suchen (Ü-DB, To-Dos, Heimat-Dateien ohne 🔒, Chats, READMEs)…"
                onTextChanged: Bibliothekar.search(text, Bibliothekar.activeScope, 35)
            }

            MxButton {
                compact: true
                variant: "primary"
                iconText: "🎒"
                text: "Treffer in Chat"
                tooltip: "Kompakten Bibliothekar-Auszug direkt in das KI-Eingabefeld legen"
                onClicked: {
                    const ctx = Bibliothekar.buildContextBlock(searchBox.text.length > 0 ? searchBox.text : "*", Bibliothekar.activeScope, 6)
                    if (ctx.length > 0) {
                        AiEngine.copyToClipboard(ctx)
                        StageCtrl.showOsToast("📚 Bibliothekar-Auszug kopiert & bereit für den Chat!")
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 4

            Repeater {
                model: [
                    { id: "all",       lbl: "🌍 Alles" },
                    { id: "memory_db", lbl: "🧠 Ü-DB" },
                    { id: "todos",     lbl: "📋 Board" },
                    { id: "files",     lbl: "📄 Dateien" },
                    { id: "chats",     lbl: "💬 Chats" },
                    { id: "readmes",   lbl: "📘 READMEs" }
                ]
                delegate: MxButton {
                    compact: true
                    activeState: Bibliothekar.activeScope === modelData.id
                    text: modelData.lbl
                    onClicked: {
                        Bibliothekar.activeScope = modelData.id
                        Bibliothekar.search(searchBox.text, modelData.id, 35)
                    }
                }
            }
            Item { Layout.fillWidth: true }
        }

        Text {
            Layout.fillWidth: true
            text: Bibliothekar.statusSummary
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 11
            elide: Text.ElideRight
        }

        ListView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 6
            model: Bibliothekar.results

            delegate: MxCard {
                width: ListView.view.width
                surfaceRole: true
                padding: 9
                implicitHeight: hitCol.implicitHeight + 18

                ColumnLayout {
                    id: hitCol
                    width: parent.width
                    spacing: 4

                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6

                        Text { text: modelData.icon || "📄"; font.pixelSize: 14 }
                        Text {
                            text: modelData.title || ""
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }
                        Text {
                            text: modelData.badge || ""
                            color: Design.accent
                            font.family: Design.fontMono
                            font.pixelSize: 10
                            font.weight: Font.Medium
                        }
                        MxButton {
                            visible: modelData.scope === "chats"
                            compact: true
                            variant: "soft"
                            text: "Öffnen"
                            onClicked: {
                                AiEngine.selectConversation(modelData.source)
                                StageCtrl.showOsToast("💬 Gespräch im Chat geöffnet: " + modelData.title)
                            }
                        }
                        MxButton {
                            visible: modelData.scope === "files" || modelData.scope === "readmes"
                            compact: true
                            variant: "soft"
                            text: "Im Notepad"
                            onClicked: DesktopGrid.spawnCapsule("notepad", modelData.title, "📝", modelData.source, true)
                        }
                    }

                    Text {
                        visible: (modelData.subtitle || "").length > 0
                        text: modelData.subtitle || ""
                        color: Design.textMuted
                        font.family: Design.fontMono
                        font.pixelSize: 10
                        elide: Text.ElideMiddle
                        Layout.fillWidth: true
                    }

                    Text {
                        text: modelData.snippet || ""
                        color: Design.textSecondary
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }
                }
            }
        }
    }
}
