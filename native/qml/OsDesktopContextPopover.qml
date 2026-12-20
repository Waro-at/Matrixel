import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

MxPopover {
    id: deskPop
    preferredWidth: 330
    maxHeight: 540
    desiredContentHeight: 495

    signal pickWallpaperImageRequested()
    signal openDesignGalleryRequested()

    function tr(k) { void(I18n.rev); return I18n.t(k); }
    function ic(k) { void(Design.iconRevision); return Design.icon(k); }

    onClosed: {
        Design.clearWallpaperPreview();
        Design.clearThemePreview();
    }

    contentItem: ColumnLayout {
        spacing: 8

        Text {
            text: deskPop.ic("os.wallpaper") + " " + deskPop.tr("desktopMenu.backgroundSection")
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: 10
            font.bold: true
            font.letterSpacing: 0.6
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxButton {
                Layout.fillWidth: true; compact: true; variant: "soft"
                iconText: deskPop.ic("os.wallpaper")
                text: deskPop.tr("desktopMenu.ownImage")
                onClicked: {
                    deskPop.close();
                    deskPop.pickWallpaperImageRequested();
                }
            }

            MxButton {
                Layout.fillWidth: true; compact: true; variant: "soft"
                iconText: deskPop.ic("os.atelier")
                text: deskPop.tr("desktopMenu.atelierBtn")
                onClicked: Design.applyLatestAtelierWallpaper(true)
            }
        }

        GridLayout {
            Layout.fillWidth: true
            columns: 2
            rowSpacing: 6
            columnSpacing: 6

            Repeater {
                model: Design.currentWallpapers
                delegate: Rectangle {
                    Layout.fillWidth: true
                    height: 46
                    radius: Design.radiusInput
                    border.width: modelData.active ? 2 : 1
                    border.color: modelData.active ? Design.accent : Design.border
                    clip: true

                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: modelData.c0 }
                        GradientStop { position: 0.52; color: modelData.c1 }
                        GradientStop { position: 1.0; color: modelData.c2 }
                    }

                    Rectangle {
                        anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.right: parent.right
                        height: 18
                        color: Design.withAlpha(Design.bg, 0.72)

                        Text {
                            anchors.centerIn: parent
                            text: (modelData.active ? (deskPop.ic("model.check") + " ") : "") + modelData.name
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            font.bold: Boolean(modelData.active)
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onEntered: Design.previewWallpaperPreset(modelData.id)
                        onExited: Design.clearWallpaperPreview()
                        onClicked: Design.setActiveWallpaperPreset(modelData.id)
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                text: deskPop.tr("desktopMenu.dimming")
                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 11
                Layout.preferredWidth: 82
            }
            Slider {
                Layout.fillWidth: true
                from: 0.0; to: 0.85; stepSize: 0.01
                value: Design.wallpaperDimming
                onMoved: Design.setWallpaperDimming(value)
            }
            Text {
                text: Math.round(Design.wallpaperDimming * 100) + "%"
                color: Design.textMuted; font.family: Design.fontMono; font.pixelSize: 10
                Layout.preferredWidth: 34; horizontalAlignment: Text.AlignRight
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                text: deskPop.tr("desktopMenu.blur")
                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 11
                Layout.preferredWidth: 82
            }
            Slider {
                Layout.fillWidth: true
                from: 0; to: 40; stepSize: 1
                value: Design.wallpaperBlur
                onMoved: Design.setWallpaperBlur(Math.round(value))
            }
            Text {
                text: Design.wallpaperBlur + "px"
                color: Design.textMuted; font.family: Design.fontMono; font.pixelSize: 10
                Layout.preferredWidth: 34; horizontalAlignment: Text.AlignRight
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxButton {
                visible: Design.customWallpaperPath.length > 0
                Layout.fillWidth: true; compact: true
                variant: Design.chameleonActive ? "primary" : "soft"
                iconText: deskPop.ic("os.chameleon")
                text: deskPop.tr("desktopMenu.chameleon")
                onClicked: Design.applyChameleonFromCurrentWallpaper()
            }

            MxButton {
                visible: Design.chameleonActive || Design.customWallpaperPath.length > 0
                compact: true; variant: "soft"
                iconText: deskPop.ic("ui.reset")
                text: deskPop.tr("desktopMenu.resetBtn")
                onClicked: {
                    Design.clearCustomWallpaper();
                    Design.resetDesignCustomizations();
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 5
            MxInput {
                id: customDesignInput
                Layout.fillWidth: true
                placeholderText: deskPop.tr("desktopMenu.saveCustomDesign")
            }
            MxButton {
                compact: true; variant: "primary"
                iconText: deskPop.ic("os.saveDesign")
                enabled: customDesignInput.text.trim().length > 0
                onClicked: {
                    var newId = Design.saveAsCustomDesign(customDesignInput.text.trim(), deskPop.ic("ui.sparkle"));
                    if (newId.length > 0) customDesignInput.text = "";
                }
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

        MxButton {
            Layout.fillWidth: true; compact: true; variant: "soft"
            iconText: deskPop.ic("os.folderNew")
            text: deskPop.tr("desktopMenu.newFolder")
            onClicked: {
                DesktopGrid.createDesktopFolder(deskPop.tr("desktopMenu.newFolder"));
                deskPop.close();
            }
        }
        MxButton {
            Layout.fillWidth: true; compact: true; variant: "soft"
            iconText: deskPop.ic("os.fileNew")
            text: deskPop.tr("desktopMenu.newNoteFile")
            onClicked: {
                DesktopGrid.createDesktopNote(deskPop.tr("os.tab.notes"));
                deskPop.close();
            }
        }
        MxButton {
            Layout.fillWidth: true; compact: true; variant: "soft"
            iconText: Design.activeIcon
            text: deskPop.tr("desktopMenu.allDesigns") + " (" + Design.activeName + ")"
            onClicked: {
                deskPop.close();
                deskPop.openDesignGalleryRequested();
            }
        }
    }
}
