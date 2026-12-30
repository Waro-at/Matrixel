import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

ColumnLayout {
    id: spellStage
    spacing: 10
    property string newWordDraft: ""

    MxCard {
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                text: "✍️ Rechtschreibprüfung & Intelligente Tipp-Hilfe"
                color: Design.textPrimary
                font.pixelSize: 14
                font.weight: Font.Medium
            }
            Text {
                Layout.fillWidth: true
                text: SpellChecker.backendStatus
                color: Design.accent
                font.pixelSize: 11
                wrapMode: Text.WordWrap
            }

            Text {
                text: "Prüf-Modus (je eine klare Auswahlzeile):"
                color: Design.textSecondary
                font.pixelSize: 11
                font.weight: Font.Medium
            }

            Repeater {
                model: [
                    { id: "off", title: "🚫 Aus (Keine Prüfung)", desc: "Keinerlei Markierung oder Korrektur – ideal beim reinen Code- und Terminal-Tippen." },
                    { id: "highlight", title: "🔍 Dezent prüfen & 1-Klick-Vorschläge (Empfohlen)", desc: "Erkennt Tippfehler über das System-Wörterbuch (Hunspell) und bietet anklickbare Korrektur-Vorschläge ohne ungefragtes Überschreiben." },
                    { id: "auto", title: "✨ Sanfte Auto-Korrektur + Vorschläge", desc: "Korrigiert eindeutige Buchstabendreher (wie 'udn' → 'und', 'nciht' → 'nicht', 'shcon' → 'schon') direkt beim Leertaste-Tippen – inklusive 1-Klick-Rückgängig!" }
                ]
                delegate: MxCard {
                    Layout.fillWidth: true
                    padding: 9
                    clickable: true
                    activeHighlight: SpellChecker.mode === modelData.id
                    onClicked: SpellChecker.mode = modelData.id

                    ColumnLayout {
                        width: parent.width
                        spacing: 2
                        RowLayout {
                            Layout.fillWidth: true
                            Text {
                                Layout.fillWidth: true
                                text: modelData.title
                                color: Design.textPrimary
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                wrapMode: Text.WordWrap
                            }
                            Text {
                                visible: SpellChecker.mode === modelData.id
                                text: "✓ Aktiv"
                                color: Design.accent
                                font.pixelSize: 11
                                font.weight: Font.Medium
                            }
                        }
                        Text {
                            Layout.fillWidth: true
                            text: modelData.desc
                            color: Design.textMuted
                            font.pixelSize: 11
                            wrapMode: Text.WordWrap
                        }
                    }
                }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                text: "🌍 Wörterbuch-Sprache & Schutzregeln"
                color: Design.textPrimary
                font.pixelSize: 13
                font.weight: Font.Medium
            }

            MxSelect {
                Layout.fillWidth: true
                options: SpellChecker.availableLanguages
                currentId: SpellChecker.language
                onSelected: function(chosen) { SpellChecker.language = chosen }
            }

            MxCheckBox {
                checked: SpellChecker.ignoreCodeAndPaths
                text: "Code-Blöcke (`...`), Linux-Dateipfade (/home/...) & URLs automatisch ignorieren"
                onToggled: function(v) { SpellChecker.ignoreCodeAndPaths = v }
            }
            MxCheckBox {
                checked: SpellChecker.autoFixTypos
                text: "Buchstabendreher-Lexikon im Auto-Modus aktiv halten"
                onToggled: function(v) { SpellChecker.autoFixTypos = v }
            }
        }
    }

    MxCard {
        Layout.fillWidth: true
        padding: 12
        ColumnLayout {
            width: parent.width
            spacing: 8

            Text {
                text: "📖 Mein persönliches Wörterbuch (" + SpellChecker.userWords.length + " Wörter)"
                color: Design.textPrimary
                font.pixelSize: 13
                font.weight: Font.Medium
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                MxInput {
                    Layout.fillWidth: true
                    placeholderText: "Eigenes Wort / Fachbegriff aufnehmen (z. B. Tirolerisch, Projektname)..."
                    text: spellStage.newWordDraft
                    onTextEdited: spellStage.newWordDraft = text
                }
                MxButton {
                    primary: true
                    compact: true
                    iconText: "＋"
                    text: "Aufnehmen"
                    enabled: spellStage.newWordDraft.trim().length >= 2
                    onClicked: {
                        SpellChecker.addUserWord(spellStage.newWordDraft.trim());
                        spellStage.newWordDraft = "";
                    }
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: SpellChecker.userWords
                    delegate: Rectangle {
                        height: 24
                        width: wRow.implicitWidth + 14
                        radius: Math.min(height * 0.5, Design.radiusChip)
                        color: Design.withAlpha(Design.surface, 0.85)
                        border.width: 1
                        border.color: Design.border

                        RowLayout {
                            id: wRow
                            anchors.centerIn: parent
                            spacing: 5
                            Text { text: modelData; color: Design.textPrimary; font.pixelSize: 11 }
                            Text {
                                text: "✕"
                                color: Design.dangerFg
                                font.pixelSize: 11
                                font.weight: Font.Medium
                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: SpellChecker.removeUserWord(modelData)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
