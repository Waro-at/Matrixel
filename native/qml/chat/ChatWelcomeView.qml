import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

/**
 * Reiner Vulkan-QML Eulen-Startbildschirm (0 % HTML, 0 Konstanten im Code):
 * Liest Layout, Icons & Karten aus welcome-screen.default.json + MxSprachDienst + DesignEngine.
 */
Flickable {
    id: welcomeRoot
    contentWidth: width
    contentHeight: Math.max(height, centerWrap.implicitHeight + 36)
    clip: true
    boundsBehavior: Flickable.StopAtBounds

    signal openSketchStudioRequested()

    readonly property var cfg: AiEngine.welcomeConfig || ({})
    readonly property var featuredCfg: cfg.featured || ({})
    readonly property var startersList: cfg.starters || []

    ColumnLayout {
        id: centerWrap
        width: Math.min(welcomeRoot.width - 28, 620)
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.max(18, (welcomeRoot.height - implicitHeight) * 0.36)
        spacing: 16

        // 1. Eulen-Emblem + Begrüßung + optionales Projektordner-Abzeichen
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 8

            Rectangle {
                Layout.alignment: Qt.AlignHCenter
                width: 66
                height: 66
                radius: Design.radiusPanel
                gradient: Gradient {
                    GradientStop { position: 0.0; color: Design.btnPrimaryBg }
                    GradientStop { position: 1.0; color: Design.btnPrimaryBgBottom }
                }
                border.width: 1
                border.color: Design.activeItemBorder

                Text {
                    anchors.centerIn: parent
                    text: Design.icon(welcomeRoot.cfg.emblemIconKey || "brand.owl")
                    font.pixelSize: 32
                }
            }

            Rectangle {
                visible: AiEngine.draftFolderName.length > 0
                Layout.alignment: Qt.AlignHCenter
                radius: Math.min(height * 0.5, Design.radiusChip)
                height: 22
                width: draftFldTxt.implicitWidth + 18
                color: Design.activeItemBg
                border.width: 1
                border.color: Design.activeItemBorder
                Text {
                    id: draftFldTxt
                    anchors.centerIn: parent
                    text: Design.icon("chat.folderOpen") + " " + AiEngine.draftFolderName
                    color: Design.activeItemFg
                    font.family: Design.fontSans
                    font.pixelSize: 11
                    font.weight: Font.Medium
                }
            }

            Text {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                text: I18n.t(welcomeRoot.cfg.titleKey || "welcome.title")
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 21
                font.weight: Font.Medium
                wrapMode: Text.WordWrap
            }

            Text {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                text: I18n.t(welcomeRoot.cfg.subtitleKey || "welcome.subtitle")
                color: Design.textSecondary
                font.family: Design.fontSans
                font.pixelSize: 12
                wrapMode: Text.WordWrap
            }

            // 1-Klick Rückkehr zum letzten offenen Gespräch
            Rectangle {
                visible: AiEngine.previousConversationId.length > 0
                Layout.alignment: Qt.AlignHCenter
                height: 26
                radius: Math.min(height * 0.5, Design.radiusChip)
                width: Math.min(welcomeRoot.width - 40, resumeRow.implicitWidth + 20)
                color: resumeMa.containsMouse ? Design.activeItemBg : Design.btnSoftBg
                border.width: 1
                border.color: Design.cardBorder

                RowLayout {
                    id: resumeRow
                    anchors.centerIn: parent
                    spacing: 6
                    Text {
                        text: Design.icon("chat.swap") + " " + I18n.t("welcome.resumePrefix")
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 11
                    }
                    Text {
                        Layout.maximumWidth: 260
                        text: AiEngine.previousConversationTitle
                        color: Design.accent
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                    }
                }
                MouseArea {
                    id: resumeMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: AiEngine.swapWithPreviousConversation()
                }
            }
        }

        // 2. Warmes Empfehlungs-Banner (aus welcome-screen.json + warmHighlight-Tokens)
        Rectangle {
            visible: !!welcomeRoot.featuredCfg.enabled
            Layout.fillWidth: true
            radius: Design.radiusCard
            color: Design.warmHighlightBg
            border.width: 1
            border.color: featMa.containsMouse ? Design.accent : Design.warmHighlightBorder
            implicitHeight: featRow.implicitHeight + 20

            RowLayout {
                id: featRow
                anchors.fill: parent
                anchors.margins: 10
                spacing: 12

                Text {
                    text: Design.icon(welcomeRoot.featuredCfg.iconKey || "welcome.featured")
                    font.pixelSize: 24
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2
                    RowLayout {
                        spacing: 6
                        Rectangle {
                            radius: Math.min(height * 0.5, Design.radiusChip)
                            color: Qt.rgba(0, 0, 0, 0.14)
                            implicitWidth: fBadge.implicitWidth + 10
                            implicitHeight: 16
                            Text {
                                id: fBadge
                                anchors.centerIn: parent
                                text: I18n.t(welcomeRoot.featuredCfg.badgeKey || "welcome.featuredBadge")
                                color: Design.warmHighlightFg
                                font.family: Design.fontSans
                                font.pixelSize: 9
                                font.weight: Font.Medium
                            }
                        }
                        Text {
                            Layout.fillWidth: true
                            text: I18n.t(welcomeRoot.featuredCfg.titleKey || "welcome.featuredTitle")
                            color: Design.warmHighlightFg
                            font.family: Design.fontSans
                            font.pixelSize: 13
                            font.weight: Font.Medium
                            elide: Text.ElideRight
                        }
                    }
                    Text {
                        Layout.fillWidth: true
                        text: I18n.t(welcomeRoot.featuredCfg.subtitleKey || "welcome.featuredSub")
                        color: Design.warmHighlightFg
                        opacity: 0.88
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                    }
                }
            }

            MouseArea {
                id: featMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: welcomeRoot.openSketchStudioRequested()
            }
        }

        // 3. 2×2 Starter-Kacheln aus welcome-screen.default.json
        GridLayout {
            Layout.fillWidth: true
            columns: welcomeRoot.width >= 460 ? 2 : 1
            columnSpacing: 10
            rowSpacing: 10

            Repeater {
                model: welcomeRoot.startersList
                delegate: Rectangle {
                    Layout.fillWidth: true
                    radius: Design.radiusCard
                    color: stMa.containsMouse ? Design.activeItemBg : Design.surfaceElevated
                    border.width: 1
                    border.color: stMa.containsMouse ? Design.activeItemBorder : Design.cardBorder
                    implicitHeight: stCol.implicitHeight + 20

                    ColumnLayout {
                        id: stCol
                        anchors.fill: parent
                        anchors.margins: 10
                        spacing: 4

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 7
                            Text {
                                text: Design.icon(modelData.iconKey || "brand.sparkle")
                                font.pixelSize: 16
                            }
                            Text {
                                Layout.fillWidth: true
                                text: I18n.t(modelData.titleKey || "")
                                color: Design.textPrimary
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                elide: Text.ElideRight
                            }
                        }
                        Text {
                            Layout.fillWidth: true
                            text: I18n.t(modelData.subtitleKey || "")
                            color: Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            wrapMode: Text.WordWrap
                        }
                    }

                    MouseArea {
                        id: stMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: AiEngine.triggerStarterPrompt(I18n.t(modelData.promptKey || ""))
                    }
                }
            }
        }
    }
}
