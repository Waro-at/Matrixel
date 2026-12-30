import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: kdbRoot
    spacing: 8

    property string expandedId: ""
    property string editingId: ""
    property bool creatingNew: false

    // Puffer für Inline-Bearbeitung + Original-Sicherung für 1-Klick-Rückgängig!
    property string editTitle: ""
    property string editCat: "architektur"
    property string editEssenz: ""
    property string editInhalt: ""
    property bool editPinned: true
    property bool editLocked: false

    property string origTitle: ""
    property string origCat: "architektur"
    property string origEssenz: ""
    property string origInhalt: ""
    property bool origPinned: true
    property bool origLocked: false

    readonly property bool hasUnsavedChanges: editTitle !== origTitle
                                           || editCat !== origCat
                                           || editEssenz !== origEssenz
                                           || editInhalt !== origInhalt
                                           || editPinned !== origPinned
                                           || editLocked !== origLocked

    function startInlineEdit(card) {
        creatingNew = false;
        expandedId = card.id || "";
        editingId = card.id || "";
        origTitle = card.titel || "";
        origCat = card.kategorie || "architektur";
        origEssenz = card.kurzEssenz || "";
        origInhalt = card.inhalt || "";
        origPinned = card.immerImPrompt !== undefined ? !!card.immerImPrompt : true;
        origLocked = !!card.gesperrt;
        restoreOriginalBuffer();
    }

    function restoreOriginalBuffer() {
        editTitle = origTitle;
        editCat = origCat;
        editEssenz = origEssenz;
        editInhalt = origInhalt;
        editPinned = origPinned;
        editLocked = origLocked;
    }

    function toggleExpandCard(card) {
        var cid = card.id || "";
        if (expandedId === cid) {
            if (editingId === cid) editingId = "";
            expandedId = "";
        } else {
            editingId = "";
            expandedId = cid;
        }
    }

    function startNewInlineCard() {
        editingId = "";
        expandedId = "";
        origTitle = "";
        origCat = "architektur";
        origEssenz = "";
        origInhalt = "";
        origPinned = true;
        origLocked = false;
        restoreOriginalBuffer();
        creatingNew = true;
    }

    // KOPFLEISTE: SUCHE + AKTIONEN + KATEGORIEN
    MxCard {
        Layout.fillWidth: true
        padding: 8
        ColumnLayout {
            width: parent.width
            spacing: 6

            Flow {
                Layout.fillWidth: true
                spacing: 6

                MxInput {
                    width: Math.max(160, Math.min(280, kdbRoot.width - 240))
                    placeholderText: "🔍 Wissenskarten durchsuchen..."
                    text: MemoryEngine.cardSearch
                    onTextEdited: MemoryEngine.cardSearch = text
                }
                MxButton {
                    compact: true
                    primary: true
                    iconText: "＋"
                    text: "Neue Karte"
                    tooltip: "Neue Wissenskarte direkt hier oben aufklappen"
                    onClicked: kdbRoot.startNewInlineCard()
                }
                MxButton {
                    compact: true
                    iconText: "🧭"
                    text: "Repo-Röntgen"
                    tooltip: "Codebasis live scannen und Architektur-Karte aktualisieren"
                    onClicked: MemoryEngine.rebuildRepoXrayCard()
                }
                MxButton {
                    compact: true
                    iconText: "🍓"
                    text: "1-TB-Pi Sync"
                    tooltip: "Wissens-Datenbank mit dem 1-TB Raspberry Pi synchronisieren"
                    onClicked: MemoryEngine.syncWithPiServer()
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 5
                Repeater {
                    model: [
                        { id: "alle", label: "Alle (" + MemoryEngine.totalCardsCount + ")" },
                        { id: "architektur", label: "🏛️ Architektur" },
                        { id: "sicherheit", label: "🛡️ Tresor & Schutz" },
                        { id: "hardware", label: "🍓 Hardware & Pi" },
                        { id: "module", label: "🧩 Module" },
                        { id: "rezepte", label: "📋 Rezepte" },
                        { id: "handbuch", label: "📘 Handbuch" }
                    ]
                    delegate: MxButton {
                        compact: true
                        text: modelData.label
                        tooltip: "Nach Kategorie '" + modelData.label + "' filtern"
                        primary: (MemoryEngine.cardCategory === modelData.id) || (modelData.id === "alle" && MemoryEngine.cardCategory.length === 0)
                        onClicked: MemoryEngine.cardCategory = (modelData.id === "alle" ? "" : modelData.id)
                    }
                }
            }
        }
    }

    // INLINE-NEUANLAGE (nur sichtbar bei Klick auf ＋ Neue Karte, kein separates Fenster!)
    MxCard {
        visible: kdbRoot.creatingNew
        Layout.fillWidth: true
        activeHighlight: true
        padding: 10

        ColumnLayout {
            width: parent.width
            spacing: 6

            RowLayout {
                Layout.fillWidth: true
                Text {
                    Layout.fillWidth: true
                    text: "➕ Neue Wissenskarte anlegen"
                    color: Design.textPrimary
                    font.pixelSize: 13
                    font.weight: Font.Medium
                }
                MxButton {
                    compact: true
                    text: "✕ Schließen"
                    onClicked: kdbRoot.creatingNew = false
                }
            }

            MxInput {
                Layout.fillWidth: true
                placeholderText: "Titel der Karte (z. B. 🍓 Raspberry Pi Backup-Rezept)"
                text: kdbRoot.editTitle
                onTextEdited: kdbRoot.editTitle = text
            }
            MxInput {
                Layout.fillWidth: true
                placeholderText: "1-Zeilen-Kurz-Essenz für den Token-Spar-Index"
                text: kdbRoot.editEssenz
                onTextEdited: kdbRoot.editEssenz = text
            }
            MxTextArea {
                Layout.fillWidth: true
                Layout.preferredHeight: 110
                submitOnEnter: false
                placeholderText: "Ausführlicher Inhalt, Pfade, Rezepte & Details..."
                text: kdbRoot.editInhalt
                onTextChanged: if (text !== kdbRoot.editInhalt) kdbRoot.editInhalt = text
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxCheckBox {
                    checked: kdbRoot.editPinned
                    text: "⚡ Im Prompt-Index"
                    onToggled: function(v) { kdbRoot.editPinned = v }
                }
                MxCheckBox {
                    checked: kdbRoot.editLocked
                    text: "🔒 Schreibschutz"
                    onToggled: function(v) { kdbRoot.editLocked = v }
                }
                Item { Layout.fillWidth: true }
                MxButton {
                    primary: true
                    compact: true
                    iconText: "💾"
                    text: "Anlegen"
                    enabled: kdbRoot.editTitle.trim().length > 0
                    onClicked: {
                        MemoryEngine.addKnowledgeCard("", kdbRoot.editTitle.trim(), kdbRoot.editCat, kdbRoot.editEssenz.trim(), kdbRoot.editInhalt, kdbRoot.editPinned, kdbRoot.editLocked);
                        kdbRoot.creatingNew = false;
                    }
                }
            }
        }
    }

    // AUFKLAPPBARE WISSENSKARTEN-LISTE MIT DIREKTEM INLINE-EDITOR & RÜCKGÄNGIG
    ListView {
        id: cardList
        Layout.fillWidth: true
        Layout.fillHeight: true
        clip: true
        spacing: 6
        model: MemoryEngine.filteredCards
        ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

        delegate: MxCard {
            readonly property bool isExpanded: kdbRoot.expandedId === modelData.id
            readonly property bool isEditing: kdbRoot.editingId === modelData.id
            width: cardList.width - 8
            padding: 10
            activeHighlight: isExpanded || isEditing

            ColumnLayout {
                width: parent.width
                spacing: 6

                // KOPFZEILE (Klick klappt Karte auf/zu!)
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6

                    Item {
                        Layout.fillWidth: true
                        implicitHeight: Math.max(24, titleRowTxt.implicitHeight + 4)

                        RowLayout {
                            anchors.fill: parent
                            spacing: 6
                            Text {
                                text: isExpanded ? "▾" : "▸"
                                color: Design.accent
                                font.pixelSize: 13
                                font.weight: Font.Medium
                            }
                            Text {
                                id: titleRowTxt
                                Layout.fillWidth: true
                                text: modelData.titel || modelData.id || ""
                                color: Design.textPrimary
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                wrapMode: isExpanded ? Text.WordWrap : Text.NoWrap
                                elide: isExpanded ? Text.ElideNone : Text.ElideRight
                            }
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: kdbRoot.toggleExpandCard(modelData)
                        }
                    }

                    MxBadge { text: modelData.kategorie || "architektur" }

                    MxButton {
                        compact: true
                        iconText: modelData.immerImPrompt ? "⚡" : "○"
                        tooltip: modelData.immerImPrompt ? "Im Token-Spar-Index aktiv (Klick zum Ausblenden)" : "In den Token-Spar-Index aufnehmen"
                        onClicked: MemoryEngine.toggleCardPrompt(modelData.id)
                    }
                    MxButton {
                        compact: true
                        iconText: modelData.gesperrt ? "🔒" : "🔓"
                        tooltip: modelData.gesperrt ? "Schreibgeschützt vor KI-Änderung (Klick zum Entsperren)" : "Für KI-Aktualisierung offen (Klick zum Sperren)"
                        onClicked: MemoryEngine.toggleCardLock(modelData.id)
                    }
                    MxButton {
                        compact: true
                        primary: isEditing
                        iconText: "✏️"
                        text: isExpanded ? (isEditing ? "Bearbeitet" : "Bearbeiten") : ""
                        tooltip: "Direkt in dieser Karte bearbeiten"
                        onClicked: {
                            if (isEditing) kdbRoot.editingId = "";
                            else kdbRoot.startInlineEdit(modelData);
                        }
                    }
                }

                // 1-ZEILEN-KURZESSENZ (immer sichtbar, wenn nicht im Edit-Modus)
                Text {
                    visible: !isEditing && Boolean(modelData.kurzEssenz && modelData.kurzEssenz.length > 0)
                    Layout.fillWidth: true
                    text: modelData.kurzEssenz || ""
                    color: Design.textMuted
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                    maximumLineCount: isExpanded ? 6 : 2
                    elide: Text.ElideRight

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: kdbRoot.toggleExpandCard(modelData)
                    }
                }

                // AUFGEKLAPPTE LESE-ANSICHT (1 Klick auf Text oder Bearbeiten startet Inline-Edit!)
                ColumnLayout {
                    visible: isExpanded && !isEditing
                    Layout.fillWidth: true
                    spacing: 6

                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: Math.max(48, fullReadTxt.implicitHeight + 16)
                        radius: Design.radiusInput
                        color: Design.withAlpha(Design.surface, 0.75)
                        border.width: 1
                        border.color: Design.border

                        TextEdit {
                            id: fullReadTxt
                            anchors.fill: parent
                            anchors.margins: 8
                            readOnly: true
                            selectByMouse: true
                            text: (modelData.inhalt && modelData.inhalt.length > 0) ? modelData.inhalt : (modelData.kurzEssenz || "(Kein Langtext hinterlegt)")
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            wrapMode: TextEdit.Wrap
                        }
                    }

                    Flow {
                        Layout.fillWidth: true
                        spacing: 6
                        MxButton {
                            compact: true
                            primary: true
                            iconText: "✏️"
                            text: "Jetzt bearbeiten"
                            tooltip: "Text direkt hier in der Karte ändern"
                            onClicked: kdbRoot.startInlineEdit(modelData)
                        }
                        MxButton {
                            compact: true
                            variant: "danger"
                            enabled: !modelData.gesperrt
                            iconText: "🗑️"
                            text: "Karte löschen"
                            tooltip: modelData.gesperrt ? "Karte ist gesperrt (zuerst Schloss öffnen)" : "Wissenskarte entfernen"
                            onClicked: {
                                kdbRoot.expandedId = "";
                                MemoryEngine.deleteKnowledgeCard(modelData.id);
                            }
                        }
                        MxButton {
                            compact: true
                            text: "▴ Zuklappen"
                            onClicked: kdbRoot.expandedId = ""
                        }
                    }
                }

                // AUFGEKLAPPTER INLINE-EDITOR MIT ↺ RÜCKGÄNGIG (lädt Originaltext wieder!)
                ColumnLayout {
                    visible: isEditing
                    Layout.fillWidth: true
                    spacing: 6

                    MxInput {
                        Layout.fillWidth: true
                        placeholderText: "Kartentitel"
                        text: kdbRoot.editTitle
                        onTextEdited: kdbRoot.editTitle = text
                    }

                    Flow {
                        Layout.fillWidth: true
                        spacing: 5
                        Repeater {
                            model: ["architektur", "sicherheit", "hardware", "module", "rezepte", "handbuch"]
                            delegate: MxButton {
                                compact: true
                                text: modelData
                                primary: kdbRoot.editCat === modelData
                                onClicked: kdbRoot.editCat = modelData
                            }
                        }
                    }

                    MxInput {
                        Layout.fillWidth: true
                        placeholderText: "Kurz-Essenz (1 Zeile für Prompt-Index)"
                        text: kdbRoot.editEssenz
                        onTextEdited: kdbRoot.editEssenz = text
                    }

                    MxTextArea {
                        Layout.fillWidth: true
                        Layout.preferredHeight: 150
                        submitOnEnter: false
                        placeholderText: "Vollständiger Karten-Inhalt..."
                        text: kdbRoot.editInhalt
                        onTextChanged: if (text !== kdbRoot.editInhalt) kdbRoot.editInhalt = text
                    }

                    Flow {
                        Layout.fillWidth: true
                        spacing: 8

                        MxButton {
                            primary: true
                            compact: true
                            iconText: "💾"
                            text: "Speichern"
                            tooltip: "Änderungen dauerhaft in der Wissens-DB sichern"
                            onClicked: {
                                MemoryEngine.addKnowledgeCard(modelData.id, kdbRoot.editTitle.trim(), kdbRoot.editCat, kdbRoot.editEssenz.trim(), kdbRoot.editInhalt, kdbRoot.editPinned, kdbRoot.editLocked);
                                kdbRoot.editingId = "";
                            }
                        }

                        MxButton {
                            compact: true
                            enabled: kdbRoot.hasUnsavedChanges
                            iconText: "↺"
                            text: "Rückgängig (Original laden)"
                            tooltip: "Verwirft alle ungespeicherten Tipp-Änderungen und stellt den Originaltext wieder her"
                            onClicked: kdbRoot.restoreOriginalBuffer()
                        }

                        MxButton {
                            compact: true
                            text: "✕ Abbrechen"
                            tooltip: "Bearbeitung schließen ohne Speichern"
                            onClicked: {
                                kdbRoot.restoreOriginalBuffer();
                                kdbRoot.editingId = "";
                            }
                        }
                    }
                }
            }
        }
    }
}
