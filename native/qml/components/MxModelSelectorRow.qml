import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

ColumnLayout {
    id: rowRoot
    property var rowData: ({})
    property var metrics: ({})
    property bool isSelected: false
    property bool isKeyFocus: false
    property bool editPreselection: false
    property bool showCatalogSeparator: false
    property bool pinVisible: true
    property bool pinEnabled: true
    property bool favoriteVisible: true
    property bool favoriteEnabled: true

    signal hovered()
    signal clickedRow()
    signal togglePinRequested()
    signal toggleFavoriteRequested()

    readonly property real disabledAlpha: Number(metrics.disabledOpacity || 0.34)
    readonly property int tipDelay: Number(metrics.tooltipDelayMs || 420)
    readonly property real strokeW: Number(metrics.vectorStrokeWidth || 1.75)

    function tr(k) { void(I18n.rev); return I18n.t(k); }
    function ic(k) { void(Design.iconRevision); return Design.icon(k); }

    spacing: 3

    Rectangle {
        visible: rowRoot.showCatalogSeparator
        Layout.fillWidth: true
        height: Number(rowRoot.metrics.separatorHeight || 22)
        radius: Design.radiusSm
        color: Design.surface

        Text {
            anchors.verticalCenter: parent.verticalCenter
            anchors.left: parent.left
            anchors.leftMargin: 8
            text: rowRoot.ic("model.unlock") + " " + rowRoot.tr("modelSelector.catalogHitsHeader")
            color: Design.accent
            font.family: Design.fontSans
            font.pixelSize: 10
            font.bold: true
        }
    }

    Rectangle {
        Layout.fillWidth: true
        height: Number(rowRoot.metrics.rowHeight || 40)
        radius: Math.max(0, Design.menuRadius - 4)
        color: rowRoot.isSelected
               ? Design.selectionBg
               : (rowMouse.containsMouse || rowRoot.isKeyFocus ? Design.surfaceElevated : "transparent")
        border.width: rowRoot.isSelected ? Math.max(1, Design.borderWidth) : 0
        border.color: Design.accent

        MouseArea {
            id: rowMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onEntered: rowRoot.hovered()
            onClicked: rowRoot.clickedRow()
        }

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 8
            anchors.rightMargin: 8
            spacing: 8

            // Sauberes Vektor-Symbol: Haus (Lokal / Warm-VRAM) vs. Wolke (Cloud) vs. Diamant (Bild)
            Rectangle {
                width: 26; height: 26
                radius: 8
                color: rowRoot.isSelected ? Design.accentSoft : Design.btnSoftBg
                border.width: 1
                border.color: rowRoot.isSelected ? Design.activeItemBorder : "transparent"

                MxVectorIcon {
                    anchors.centerIn: parent
                    width: 16; height: 16
                    strokeWidth: rowRoot.strokeW
                    kind: rowRoot.rowData.isWarmVram
                          ? "homeWarm"
                          : (rowRoot.rowData.isLocal
                             ? "home"
                             : (rowRoot.rowData.supportsImage && !rowRoot.rowData.supportsTools ? "diamond" : "cloud"))
                    strokeColor: rowRoot.rowData.isLocal ? Design.emerald : Design.accent
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 1

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 5

                    Text {
                        text: rowRoot.rowData.title || ""
                        color: rowRoot.isSelected ? Design.accent : Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: 12
                        font.bold: rowRoot.isSelected || Boolean(rowRoot.rowData.isStandard)
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }

                    Rectangle {
                        visible: rowRoot.pinVisible && Boolean(rowRoot.rowData.isStandard)
                        radius: Design.radiusSm
                        color: Design.selectionBg
                        implicitWidth: stdLbl.implicitWidth + 8
                        implicitHeight: 16
                        Text {
                            id: stdLbl
                            anchors.centerIn: parent
                            text: "#1"
                            color: Design.accent
                            font.family: Design.fontSans
                            font.pixelSize: 9
                            font.bold: true
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 5

                    Text {
                        text: (rowRoot.rowData.providerLabel || "")
                              + ((rowRoot.rowData.contextK || 0) > 0 ? (" · " + rowRoot.rowData.contextK + "k") : "")
                              + (rowRoot.rowData.isWarmVram ? " · VRAM" : "")
                        color: Design.textMuted
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }
                }
            }

            Rectangle {
                visible: rowRoot.editPreselection && !rowRoot.rowData.isLocal
                width: Number(rowRoot.metrics.actionBoxSize || 24) + 2
                height: Number(rowRoot.metrics.actionBoxSize || 24)
                radius: Design.radiusSm
                color: rowRoot.rowData.inPreselection ? Design.successBg : Design.surface
                border.width: 1
                border.color: rowRoot.rowData.inPreselection ? Design.successFg : Design.border
                Text {
                    anchors.centerIn: parent
                    text: rowRoot.rowData.inPreselection ? rowRoot.ic("model.check") : rowRoot.ic("ui.plus")
                    color: rowRoot.rowData.inPreselection ? Design.successFg : Design.textMuted
                    font.pixelSize: 12; font.bold: true
                }
            }

            RowLayout {
                visible: !rowRoot.editPreselection && (rowRoot.pinVisible || rowRoot.favoriteVisible)
                spacing: 3

                Rectangle {
                    visible: rowRoot.pinVisible
                    width: Number(rowRoot.metrics.actionBoxSize || 24)
                    height: Number(rowRoot.metrics.actionBoxSize || 24)
                    radius: Design.radiusSm
                    color: (rowRoot.pinEnabled && pinArea.containsMouse) ? Design.surface : "transparent"
                    MxVectorIcon {
                        anchors.centerIn: parent
                        width: 14; height: 14
                        kind: "pin"
                        strokeWidth: rowRoot.strokeW
                        strokeColor: rowRoot.rowData.isStandard ? Design.accent : Design.textMuted
                        opacity: !rowRoot.pinEnabled
                                 ? rowRoot.disabledAlpha
                                 : (rowRoot.rowData.isStandard || pinArea.containsMouse ? 1.0 : 0.42)
                    }
                    MouseArea {
                        id: pinArea; anchors.fill: parent; hoverEnabled: true
                        cursorShape: rowRoot.pinEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                        onClicked: if (rowRoot.pinEnabled) rowRoot.togglePinRequested()
                    }
                    ToolTip.visible: pinArea.containsMouse
                    ToolTip.delay: rowRoot.tipDelay
                    ToolTip.text: rowRoot.tr("modelSelector.pinTip")
                }

                Rectangle {
                    visible: rowRoot.favoriteVisible
                    width: Number(rowRoot.metrics.actionBoxSize || 24)
                    height: Number(rowRoot.metrics.actionBoxSize || 24)
                    radius: Design.radiusSm
                    color: (rowRoot.favoriteEnabled && favArea.containsMouse) ? Design.surface : "transparent"
                    MxVectorIcon {
                        anchors.centerIn: parent
                        width: 15; height: 15
                        kind: rowRoot.rowData.isFavorite ? "starFilled" : "star"
                        strokeWidth: rowRoot.strokeW
                        strokeColor: rowRoot.rowData.isFavorite ? Design.starColor : Design.textMuted
                        fillColor: Design.starColor
                        opacity: rowRoot.favoriteEnabled ? 1.0 : rowRoot.disabledAlpha
                    }
                    MouseArea {
                        id: favArea; anchors.fill: parent; hoverEnabled: true
                        cursorShape: rowRoot.favoriteEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                        onClicked: if (rowRoot.favoriteEnabled) rowRoot.toggleFavoriteRequested()
                    }
                    ToolTip.visible: favArea.containsMouse
                    ToolTip.delay: rowRoot.tipDelay
                    ToolTip.text: rowRoot.tr("modelSelector.favoriteTip")
                }
            }
        }
    }
}
