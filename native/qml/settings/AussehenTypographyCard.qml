import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

/**
 * AussehenTypographyCard — Säule 3 im Design-Atelier (Typografie, eigene .ttf/.otf & Zoom 85%–130%)
 */
MxCard {
    id: typoCard
    Layout.fillWidth: true

    signal requestFontFilePicker(string targetRole)

    ColumnLayout {
        width: parent.width
        spacing: 10

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            MxText {
                Layout.fillWidth: true
                isHeading: true
                text: "🔤 Säule 3: Typografie-Paket, Eigene Schriften & Zoom"
                wrapMode: Text.WordWrap
            }
            MxButton {
                visible: FontRegistry.hasUserOverride
                label: "↺ Paket-Typo"
                variant: "ghost"
                compact: true
                onClicked: FontRegistry.resetToPackDefaults()
            }
        }

        MxText {
            Layout.fillWidth: true
            font.pixelSize: Design.fontSizeCaption
            color: Design.textMuted
            wrapMode: Text.WordWrap
            text: "Aktiv: Sans „" + FontRegistry.sansFamily
                  + "“ · Heading „" + FontRegistry.headingFamily
                  + "“ · Mono „" + FontRegistry.monoFamily
                  + "“ · Renderer: "
                  + (MxHardware.textRenderTypeCode === 2 ? "GPU CurveRendering (Tier 2)" : "QtRendering (Tier 0/1)")
                  + " · Lokale Fonts: " + FontRegistry.loadedLocalFontCount
        }

        // Kuratierte Typografie-Pakete (1-Klick)
        Flow {
            Layout.fillWidth: true
            spacing: 6
            Repeater {
                model: FontRegistry.typographyPresets
                delegate: MxButton {
                    label: modelData.label
                    compact: true
                    variant: (modelData.id === "pack-default" && !FontRegistry.hasUserOverride) ? "secondary" : "soft"
                    onClicked: FontRegistry.applyTypographyPreset(modelData.id)
                }
            }
        }

        // Einzelwahl: Sans / Heading / Mono
        GridLayout {
            Layout.fillWidth: true
            columns: typoCard.width >= 560 ? 3 : 1
            columnSpacing: 10
            rowSpacing: 8

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4
                MxText { text: "Fließtext (Sans):"; font.pixelSize: Design.fontSizeCaption; color: Design.textMuted }
                MxSelect {
                    Layout.fillWidth: true
                    compact: true
                    options: FontRegistry.sansFontOptions
                    currentId: FontRegistry.requestedSans
                    onSelected: function(chosenId) { FontRegistry.setRequestedSans(chosenId) }
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4
                MxText { text: "Überschriften (Heading):"; font.pixelSize: Design.fontSizeCaption; color: Design.textMuted }
                MxSelect {
                    Layout.fillWidth: true
                    compact: true
                    options: FontRegistry.headingFontOptions
                    currentId: FontRegistry.requestedHeading
                    onSelected: function(chosenId) { FontRegistry.setRequestedHeading(chosenId) }
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4
                MxText { text: "Code & Terminal (Mono):"; font.pixelSize: Design.fontSizeCaption; color: Design.textMuted }
                MxSelect {
                    Layout.fillWidth: true
                    compact: true
                    options: FontRegistry.monoFontOptions
                    currentId: FontRegistry.requestedMono
                    onSelected: function(chosenId) { FontRegistry.setRequestedMono(chosenId) }
                }
            }
        }

        // Eigene lokale .ttf / .otf ohne Root-Rechte importieren
        Flow {
            Layout.fillWidth: true
            spacing: 8
            MxButton {
                label: "📥 Eigene .ttf / .otf für UI laden …"
                variant: "soft"
                compact: true
                onClicked: typoCard.requestFontFilePicker("all")
            }
            MxButton {
                label: "📥 Eigene Code-Schrift (.ttf/.otf) …"
                variant: "soft"
                compact: true
                onClicked: typoCard.requestFontFilePicker("mono")
            }
            MxButton {
                label: "🔄 Font-Ordner scannen"
                variant: "ghost"
                compact: true
                onClicked: FontRegistry.rescanLocalFonts()
            }
        }

        // Laufweite (letterSpacing) & Zeilenhöhe (lineHeight)
        GridLayout {
            Layout.fillWidth: true
            columns: typoCard.width >= 540 ? 2 : 1
            columnSpacing: 14
            rowSpacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxText {
                    text: "Laufweite: " + (FontRegistry.letterSpacing >= 0 ? "+" : "") + FontRegistry.letterSpacing.toFixed(2) + " px"
                    font.pixelSize: Design.fontSizeCaption
                    Layout.preferredWidth: 138
                }
                MxSlider {
                    Layout.fillWidth: true
                    from: -1.0; to: 3.0; stepSize: 0.05
                    value: FontRegistry.letterSpacing
                    onMoved: function(val) { FontRegistry.setLetterSpacing(val) }
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                MxText {
                    text: "Zeilenhöhe: " + FontRegistry.lineHeight.toFixed(2) + "×"
                    font.pixelSize: Design.fontSizeCaption
                    Layout.preferredWidth: 138
                }
                MxSlider {
                    Layout.fillWidth: true
                    from: 1.05; to: 1.85; stepSize: 0.05
                    value: FontRegistry.lineHeight
                    onMoved: function(val) { FontRegistry.setLineHeight(val) }
                }
            }
        }

        // Globaler Schriftgrößen-Zoom (hart geklemmt 85% – 130%)
        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            MxText {
                text: "Schrift-Zoom: " + FontRegistry.zoomPercent + " %"
                font.pixelSize: Design.fontSizeBody
                Layout.preferredWidth: 138
            }
            MxSlider {
                Layout.fillWidth: true
                from: 85; to: 130; stepSize: 1
                value: FontRegistry.zoomPercent
                onMoved: function(val) { FontRegistry.setZoomPercent(Math.round(val)) }
            }
            Repeater {
                model: [85, 100, 115, 130]
                delegate: MxButton {
                    label: modelData + " %"
                    compact: true
                    activeState: FontRegistry.zoomPercent === modelData
                    onClicked: FontRegistry.setZoomPercent(modelData)
                }
            }
        }

        // Live-Vorschau mit echter MxText-Komponente (Heading + Sans + Mono)
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: previewCol.implicitHeight + 20
            radius: Design.radiusCard
            color: Design.surface
            border.width: Design.borderWidth
            border.color: Design.border

            ColumnLayout {
                id: previewCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: 10
                spacing: 4

                MxText {
                    Layout.fillWidth: true
                    isHeading: true
                    text: "Matrixel OS Typografie-Bühne — ÄÖÜ ß 0123456789"
                    wrapMode: Text.WordWrap
                }
                MxText {
                    Layout.fillWidth: true
                    text: "Ruhiger Fließtext ohne Root-Zwang: Eckenradius (" + Design.radiusCard
                          + " px), Laufweite und Zeilenhöhe skalieren bei " + FontRegistry.zoomPercent + " % nahtlos."
                    wrapMode: Text.WordWrap
                }
                MxText {
                    Layout.fillWidth: true
                    isMono: true
                    font.pixelSize: Design.fontSizeCaption
                    color: Design.accent
                    text: "const auto tier = MxHardware.tier; // 0x4D58 · -> !== >= [OK]"
                    elide: Text.ElideRight
                }
            }
        }

        MxText {
            visible: FontRegistry.statusMessage.length > 0
            Layout.fillWidth: true
            font.pixelSize: Design.fontSizeCaption
            color: Design.accent
            wrapMode: Text.WordWrap
            text: FontRegistry.statusMessage + "  (" + FontRegistry.userFontsDir + ")"
        }
    }
}
