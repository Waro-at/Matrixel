import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: switcherOverlay
    anchors.fill: parent
    visible: false
    color: Design.overlayBackdrop
    z: 930

    function tr(k) { void(I18n.rev); return I18n.t(k); }
    function ic(k) { void(Design.iconRevision); return Design.icon(k); }

    onVisibleChanged: {
        if (!visible) {
            Design.clearThemePreview();
            Design.clearWallpaperPreview();
        }
    }

    MouseArea {
        anchors.fill: parent
        onClicked: switcherOverlay.visible = false
    }

    MxCard {
        width: Math.min(parent.width - 50, 860)
        height: Math.min(parent.height - 50, 620)
        anchors.centerIn: parent
        activeHighlight: true
        padding: 16

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            anchors.fill: parent
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                spacing: 10

                Text {
                    text: switcherOverlay.ic("os.atelier") + " " + switcherOverlay.tr("designStudio.title")
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 16
                    font.bold: true
                    Layout.fillWidth: true
                }

                MxButton {
                    compact: true
                    variant: Design.darkMode ? "soft" : "primary"
                    iconText: switcherOverlay.ic("os.lightMode")
                    text: switcherOverlay.tr("designStudio.light")
                    onClicked: Design.setDarkMode(false)
                }

                MxButton {
                    compact: true
                    variant: Design.darkMode ? "primary" : "soft"
                    iconText: switcherOverlay.ic("os.darkMode")
                    text: switcherOverlay.tr("designStudio.dark")
                    onClicked: Design.setDarkMode(true)
                }

                MxButton {
                    compact: true
                    variant: "danger"
                    text: switcherOverlay.ic("os.close")
                    onClicked: switcherOverlay.visible = false
                }
            }

            Text {
                text: switcherOverlay.tr("designStudio.subtitle")
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: 11
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            GridView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                cellWidth: Math.floor(width / 3)
                cellHeight: 88
                model: Design.availableThemes

                delegate: Item {
                    width: GridView.view.cellWidth
                    height: GridView.view.cellHeight

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: 4
                        radius: Design.radiusCard
                        color: modelData.id === Design.activeId ? Design.selectionBg : (cardHover.containsMouse ? Design.surfaceElevated : Design.cardBg)
                        border.width: modelData.id === Design.activeId ? 2 : 1
                        border.color: modelData.id === Design.activeId ? Design.accent : Design.cardBorder

                        RowLayout {
                            anchors.fill: parent
                            anchors.margins: 10
                            spacing: 10

                            Rectangle {
                                width: 40; height: 40
                                radius: Math.min(20, modelData.radiusCard)
                                color: modelData.bg
                                border.color: modelData.accent
                                border.width: 2

                                Text {
                                    anchors.centerIn: parent
                                    text: modelData.icon
                                    font.pixelSize: 18
                                }
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 2

                                Text {
                                    text: modelData.name
                                    color: modelData.id === Design.activeId ? Design.accent : Design.textPrimary
                                    font.family: Design.fontSans
                                    font.pixelSize: 13
                                    font.bold: true
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }

                                Text {
                                    text: modelData.radiusCard + "px · "
                                          + (modelData.id === Design.activeId
                                             ? (switcherOverlay.ic("model.check") + " " + switcherOverlay.tr("designStudio.active"))
                                             : switcherOverlay.tr("designStudio.choose"))
                                    color: Design.textMuted
                                    font.family: Design.fontSans
                                    font.pixelSize: 10
                                }
                            }
                        }

                        MouseArea {
                            id: cardHover
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onEntered: Design.previewTheme(modelData.id)
                            onExited: Design.clearThemePreview()
                            onClicked: Design.setActiveId(modelData.id)
                        }
                    }
                }
            }

            Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: switcherOverlay.tr("designStudio.atmosphere") + ":"
                    color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11; font.bold: true
                }

                Repeater {
                    model: Design.currentWallpapers
                    delegate: MxButton {
                        compact: true
                        activeState: Boolean(modelData.active)
                        text: modelData.name
                        onClicked: Design.setActiveWallpaperPreset(modelData.id)
                    }
                }

                Item { width: 10 }

                Text {
                    text: switcherOverlay.tr("designStudio.rounding") + ": " + Design.radiusCard + "px"
                    color: Design.textMuted; font.family: Design.fontMono; font.pixelSize: 11
                }
                Slider {
                    Layout.preferredWidth: 100
                    from: 0; to: 28; stepSize: 2
                    value: Design.radiusCard
                    onMoved: Design.setCustomCornerRadius(Math.round(value))
                }

                Item { Layout.fillWidth: true }

                MxInput {
                    id: saveThemeName
                    Layout.preferredWidth: 175
                    placeholderText: switcherOverlay.tr("designStudio.customPlaceholder")
                }
                MxButton {
                    compact: true
                    variant: "primary"
                    iconText: switcherOverlay.ic("os.saveDesign")
                    text: switcherOverlay.tr("designStudio.save")
                    enabled: saveThemeName.text.trim().length > 0
                    onClicked: {
                        var created = Design.saveAsCustomDesign(saveThemeName.text.trim(), switcherOverlay.ic("ui.sparkle"));
                        if (created.length > 0) saveThemeName.text = "";
                    }
                }
            }
        }
    }
}
