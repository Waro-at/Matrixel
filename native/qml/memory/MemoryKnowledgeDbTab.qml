import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: kdbRoot
    spacing: 8

    property string selectedId: ""
    property string editTitle: ""
    property string editCat: "architektur"
    property string editEssence: ""
    property string editBody: ""
    property bool editLocked: false
    property bool editPinned: true
    property bool editorOpen: false

    function openCardForEdit(card) {
        selectedId = card.id || ""
        editTitle = card.titel || ""
        editCat = card.kategorie || "architektur"
        editEssence = card.kurzEssenz || ""
        editBody = card.inhalt || ""
        editLocked = card.locked === true
        editPinned = card.pinned !== false
        editorOpen = true
    }

    function openNewCard() {
        selectedId = ""
        editTitle = ""
        editCat = "architektur"
        editEssence = ""
        editBody = ""
        editLocked = false
        editPinned = true
        editorOpen = true
    }

    // WERKZEUG- & SUCHLEISTE
    RowLayout {
        Layout.fillWidth: true
        spacing: 6
        MxInput {
            Layout.fillWidth: true
            placeholderText: "🔍 In " + MemoryEngine.knowledgeCardCount + " Wissenskarten suchen..."
            text: MemoryEngine.knowledgeSearch
            onTextChanged: MemoryEngine.knowledgeSearch = text
        }
        MxButton {
            compact: true
            primary: true
            iconText: "➕"
            text: "Neu"
            onClicked: kdbRoot.openNewCard()
        }
        MxButton {
            compact: true
            iconText: "🧭"
            text: "Repo-Röntgen"
            onClicked: MemoryEngine.refreshRepoRadarCard()
        }
        MxButton {
            compact: true
            iconText: "🍓"
            text: "Pi-Sync"
            onClicked: MemoryEngine.syncKnowledgeWithPi()
        }
    }

    // KATEGORIE-FILTER-PILLEN
    Flow {
        Layout.fillWidth: true
        spacing: 5
        Repeater {
            model: [
                { id: "all", label: "Alle (" + MemoryEngine.knowledgeCardCount + ")" },
                { id: "architektur", label: "🏛️ Architektur" },
                { id: "sicherheit", label: "🛡️ Tresor & Schutz" },
                { id: "hardware", label: "🍓 Hardware & Pi" },
                { id: "module", label: "🧩 Module" },
                { id: "rezepte", label: "📋 Rezepte" }
            ]
            delegate: MxButton {
                compact: true
                text: modelData.label
                primary: MemoryEngine.knowledgeCategory === modelData.id
                onClicked: MemoryEngine.knowledgeCategory = modelData.id
            }
        }
    }

    // HAUPTBEREICH: KARTEN-LISTE + OPTIONALER EDITOR (nebeneinander bei breitem Fenster!)
    GridLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        columns: (kdbRoot.width > 680 && kdbRoot.editorOpen) ? 2 : 1
        columnSpacing: 10
        rowSpacing: 8

        ListView {
            id: cardList
            Layout.fillWidth: true
            Layout.fillHeight: true
            visible: !(kdbRoot.width <= 680 && kdbRoot.editorOpen)
            clip: true
            spacing: 6
            model: MemoryEngine.filteredKnowledgeCards

            delegate: MxCard {
                width: cardList.width
                padding: 9
                activeHighlight: kdbRoot.selectedId === modelData.id

                ColumnLayout {
                    anchors.fill: parent
                    spacing: 4

                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6
                        Text {
                            Layout.fillWidth: true
                            text: modelData.titel || modelData.id || ""
                            color: Design.textPrimary
                            font.pixelSize: 12
                            font.bold: true
                            elide: Text.ElideRight
                        }
                        MxBadge { text: modelData.kategorie || "allgemein" }
                        MxButton {
                            compact: true
                            iconText: modelData.pinned ? "⚡" : "○"
                            tooltipText: "Im Token-Spar-Index aktiv halten"
                            onClicked: MemoryEngine.toggleKnowledgeCardPin(modelData.id)
                        }
                        MxButton {
                            compact: true
                            iconText: modelData.locked ? "🔒" : "🔓"
                            tooltipText: "Schreibschutz vor KI-Überschreiben"
                            onClicked: MemoryEngine.toggleKnowledgeCardLock(modelData.id)
                        }
                        MxButton {
                            compact: true
                            iconText: "✏️"
                            onClicked: kdbRoot.openCardForEdit(modelData)
                        }
                    }

                    Text {
                        Layout.fillWidth: true
                        text: modelData.kurzEssenz || ""
                        color: Design.textSecondary
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                        maximumLineCount: 2
                        elide: Text.ElideRight
                    }
                }
            }
        }

        // KARTEN-EDITOR
        MxCard {
            visible: kdbRoot.editorOpen
            Layout.fillWidth: true
            Layout.fillHeight: true
            padding: 10
            activeHighlight: true

            ColumnLayout {
                anchors.fill: parent
                spacing: 6

                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        text: kdbRoot.selectedId.length > 0 ? "✏️ Wissenskarte bearbeiten" : "➕ Neue Wissenskarte"
                        color: Design.accent
                        font.pixelSize: 12
                        font.bold: true
                    }
                    Item { Layout.fillWidth: true }
                    MxButton {
                        visible: kdbRoot.selectedId.length > 0 && !kdbRoot.editLocked
                        compact: true
                        variant: "danger"
                        iconText: "🗑️"
                        text: "Löschen"
                        onClicked: {
                            MemoryEngine.deleteKnowledgeCard(kdbRoot.selectedId)
                            kdbRoot.editorOpen = false
                        }
                    }
                    MxButton {
                        compact: true
                        iconText: "✕"
                        onClicked: kdbRoot.editorOpen = false
                    }
                }

                MxInput {
                    Layout.fillWidth: true
                    placeholderText: "Titel (z. B. 🍓 Raspberry Pi Backup-Rezept)"
                    text: kdbRoot.editTitle
                    onTextChanged: kdbRoot.editTitle = text
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    MxInput {
                        Layout.fillWidth: true
                        placeholderText: "Kategorie (architektur / sicherheit / hardware / module)"
                        text: kdbRoot.editCat
                        onTextChanged: kdbRoot.editCat = text
                    }
                    CheckBox {
                        text: "🔒 Sperren"
                        checked: kdbRoot.editLocked
                        onToggled: kdbRoot.editLocked = checked
                    }
                    CheckBox {
                        text: "⚡ Index"
                        checked: kdbRoot.editPinned
                        onToggled: kdbRoot.editPinned = checked
                    }
                }

                MxInput {
                    Layout.fillWidth: true
                    placeholderText: "1-Zeilen-Kurz-Essenz für den Token-Spar-Index..."
                    text: kdbRoot.editEssence
                    onTextChanged: kdbRoot.editEssence = text
                }

                TextArea {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    placeholderText: "Ausführlicher Volltext (wird bei Bedarf per lookup_knowledge geladen)..."
                    text: kdbRoot.editBody
                    onTextChanged: kdbRoot.editBody = text
                    wrapMode: TextEdit.Wrap
                    color: Design.textPrimary
                    font.pixelSize: 11
                    background: Rectangle {
                        color: Design.inputBg
                        radius: Design.radiusControl
                        border.width: 1
                        border.color: Design.cardBorder
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    Item { Layout.fillWidth: true }
                    MxButton {
                        primary: true
                        iconText: "💾"
                        text: "Wissenskarte im Tresor sichern"
                        onClicked: {
                            MemoryEngine.upsertKnowledgeCard(
                                kdbRoot.selectedId,
                                kdbRoot.editTitle,
                                kdbRoot.editCat,
                                kdbRoot.editEssence,
                                kdbRoot.editBody,
                                kdbRoot.editLocked,
                                kdbRoot.editPinned
                            )
                            kdbRoot.editorOpen = false
                        }
                    }
                }
            }
        }
    }
}
