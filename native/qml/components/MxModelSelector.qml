import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Matrixel.Native 1.0

MxModelSelectorBase {
    id: selRoot

    readonly property var m: uiMetrics || ({})
    readonly property var sum: summary || ({})
    readonly property bool isNoAi: Boolean(sum.noAi)
    readonly property bool isInheriting: Boolean(sum.inheriting)
    readonly property bool isDirigentThrone: Boolean(sum.isDirigentThrone)
    readonly property bool isFav: Boolean(sum.isFavorite)
    readonly property bool isLocal: Boolean(sum.isLocal)
    readonly property bool isWarm: Boolean(sum.isWarmVram)
    readonly property string curModelId: String(sum.modelId || "")
    readonly property string curTitle: String(sum.title || "")
    readonly property string curSubtitle: String(sum.subtitle || "")

    readonly property int capsuleHeight: compact ? Number(m.compactHeight || 28) : Number(m.regularHeight || 30)
    readonly property real strokeW: Number(m.vectorStrokeWidth || 1.45)
    readonly property bool anyHovered: mainMouse.containsMouse || noAiMouse.containsMouse || favMouse.containsMouse || modelPopover.visible

    readonly property color providerStroke: {
        if (isNoAi) return Design.textMuted;
        if (isLocal) return isWarm ? Design.emerald : Design.accent;
        return Design.accent;
    }

    readonly property color depthDotColor: {
        if (thinkingLevelDots >= 3) return Design.dangerFg;
        if (thinkingLevelDots <= 1) return Design.emerald;
        return Design.warningFg;
    }

    function tr(k) { void(I18n.rev); return I18n.t(k); }
    function ic(k) { void(Design.iconRevision); return Design.icon(k); }

    function openPopup() {
        if (!selectorEnabled) return;
        preparePopupOpen();
        modelPopover.openBelow(unifiedCapsule, 0, 5);
        if (searchVisible && searchEnabled) searchInput.forceInputFocus();
    }

    onClosePopupRequested: modelPopover.close()

    implicitHeight: capsuleHeight
    implicitWidth: unifiedCapsule.implicitWidth

    Rectangle {
        id: unifiedCapsule
        anchors.fill: parent
        implicitHeight: selRoot.capsuleHeight
        implicitWidth: Math.min(selRoot.compact ? 250 : 300, capsuleRow.implicitWidth + 18)
        radius: Math.min(selRoot.capsuleHeight * 0.5, Design.radiusControl)
        opacity: selRoot.selectorEnabled ? 1.0 : Number(selRoot.m.disabledOpacity || 0.35)
        color: modelPopover.visible
               ? Design.activeItemBg
               : (selRoot.anyHovered ? Design.surfaceElevated : Design.withAlpha(Design.cardBg, 0.78))
        border.width: 1
        border.color: (modelPopover.visible || selRoot.isNoAi)
                      ? Design.accent
                      : (selRoot.anyHovered ? Design.activeItemBorder : Design.withAlpha(Design.cardBorder, 0.72))

        Behavior on color { ColorAnimation { duration: 120 } }
        Behavior on border.color { ColorAnimation { duration: 120 } }

        RowLayout {
            id: capsuleRow
            anchors.fill: parent
            anchors.leftMargin: 10
            anchors.rightMargin: (selRoot.quickNoAiVisible || selRoot.quickFavoriteVisible) ? 5 : 9
            spacing: 6

            Item {
                id: mainTriggerZone
                Layout.fillWidth: true
                Layout.fillHeight: true
                implicitWidth: mainLabelRow.implicitWidth

                RowLayout {
                    id: mainLabelRow
                    anchors.fill: parent
                    spacing: 6

                    MxVectorIcon {
                        width: 21; height: 21
                        kind: selRoot.primaryIconKind
                        strokeColor: selRoot.providerStroke
                        fillColor: selRoot.providerStroke
                        strokeWidth: selRoot.strokeW
                    }

                    Text {
                        visible: selRoot.isDirigentThrone || selRoot.isInheriting
                        text: selRoot.isDirigentThrone ? "👑" : "🎻"
                        font.pixelSize: selRoot.compact ? 11 : 12
                    }

                    Text {
                        Layout.fillWidth: true
                        Layout.maximumWidth: selRoot.compact ? 168 : 210
                        text: selRoot.curTitle
                        color: Design.textPrimary
                        font.family: Design.fontSans
                        font.pixelSize: selRoot.compact ? 11 : 12
                        font.weight: Font.Medium
                        elide: Text.ElideRight
                        verticalAlignment: Text.AlignVCenter
                    }

                    Rectangle {
                        visible: !selRoot.isNoAi && selRoot.capability === "chat"
                        width: 5; height: 5; radius: Math.min(2.5, Design.radiusIndicator)
                        color: selRoot.depthDotColor
                        opacity: 0.85
                    }

                    MxVectorIcon {
                        width: 15; height: 15
                        kind: modelPopover.visible ? "chevronUp" : "chevronDown"
                        strokeColor: Design.textMuted
                        strokeWidth: 1.35
                        opacity: mainMouse.containsMouse ? 0.95 : 0.65
                    }
                }

                MouseArea {
                    id: mainMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    acceptedButtons: Qt.LeftButton | Qt.RightButton
                    cursorShape: selRoot.selectorEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                    onClicked: function(ev) {
                        if (!selRoot.selectorEnabled) return;
                        if (ev.button === Qt.RightButton && selRoot.pendulumEnabled) {
                            selRoot.triggerPendulum();
                            return;
                        }
                        if (modelPopover.visible) modelPopover.close();
                        else selRoot.openPopup();
                    }
                    onContainsMouseChanged: {
                        if (containsMouse && !modelPopover.visible) {
                            const g = mainMouse.mapToGlobal(width * 0.5, height);
                            const info = selRoot.curSubtitle.length > 0
                                         ? (selRoot.curTitle + "  ·  " + selRoot.curSubtitle)
                                         : selRoot.curTitle;
                            Design.showGlobalTooltip(info, g.x, g.y);
                        } else {
                            Design.hideGlobalTooltip();
                        }
                    }
                }
            }

            Rectangle {
                visible: selRoot.quickNoAiVisible || (selRoot.quickFavoriteVisible && !selRoot.isNoAi)
                width: 1
                height: 13
                color: Design.divider
                opacity: 0.55
            }

            Rectangle {
                visible: selRoot.quickNoAiVisible
                width: 27; height: 27; radius: Math.min(10.5, Design.radiusControl)
                opacity: selRoot.quickNoAiEnabled ? (selRoot.anyHovered || selRoot.isNoAi ? 1.0 : 0.62) : 0.32
                color: selRoot.isNoAi
                       ? Design.accentSoft
                       : (noAiMouse.containsMouse && selRoot.quickNoAiEnabled ? Design.withAlpha(Design.textPrimary, 0.08) : "transparent")

                MxVectorIcon {
                    anchors.centerIn: parent
                    width: 18; height: 18
                    kind: "ban"
                    strokeColor: selRoot.isNoAi ? Design.accent : Design.textMuted
                    strokeWidth: 1.35
                }

                MouseArea {
                    id: noAiMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: selRoot.quickNoAiEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                    onClicked: if (selRoot.quickNoAiEnabled) selRoot.toggleNoAiChoice()
                    onContainsMouseChanged: {
                        if (containsMouse) {
                            const g = noAiMouse.mapToGlobal(width * 0.5, height);
                            Design.showGlobalTooltip(
                                selRoot.quickNoAiEnabled
                                    ? selRoot.tr(selRoot.isNoAi ? "modelSelector.resumeAiTip" : "modelSelector.quickNoAiTip")
                                    : selRoot.tr("window.tipDisabledGeneric"),
                                g.x, g.y);
                        } else Design.hideGlobalTooltip();
                    }
                }
            }

            Rectangle {
                visible: selRoot.quickFavoriteVisible && !selRoot.isNoAi
                width: 27; height: 27; radius: Math.min(10.5, Design.radiusControl)
                opacity: selRoot.effectiveQuickFavoriteEnabled ? (selRoot.anyHovered || selRoot.isFav ? 1.0 : 0.62) : 0.32
                color: favMouse.containsMouse && selRoot.effectiveQuickFavoriteEnabled
                       ? Design.withAlpha(Design.starColor, 0.14)
                       : "transparent"

                MxVectorIcon {
                    anchors.centerIn: parent
                    width: 18; height: 18
                    kind: selRoot.isFav ? "starFilled" : "star"
                    strokeColor: selRoot.isFav ? Design.starColor : Design.textMuted
                    fillColor: Design.starColor
                    strokeWidth: 1.35
                }

                MouseArea {
                    id: favMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: selRoot.effectiveQuickFavoriteEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                    onClicked: if (selRoot.effectiveQuickFavoriteEnabled) selRoot.toggleActiveFavorite()
                    onContainsMouseChanged: {
                        if (containsMouse) {
                            const g = favMouse.mapToGlobal(width * 0.5, height);
                            Design.showGlobalTooltip(
                                selRoot.effectiveQuickFavoriteEnabled
                                    ? selRoot.tr("modelSelector.favToggleTip")
                                    : selRoot.tr("window.tipDisabledGeneric"),
                                g.x, g.y);
                        } else Design.hideGlobalTooltip();
                    }
                }
            }
        }
    }

    MxPopover {
        id: modelPopover
        preferredWidth: Number(selRoot.m.popupWidth || 376)
        padding: 10

        ColumnLayout {
            width: parent.width
            spacing: 7

            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                MxVectorIcon {
                    width: 21; height: 21
                    kind: selRoot.primaryIconKind
                    strokeColor: selRoot.providerStroke
                    fillColor: selRoot.providerStroke
                    strokeWidth: 1.4
                }
                Text {
                    Layout.fillWidth: true
                    text: selRoot.curSubtitle.length > 0 ? selRoot.curSubtitle : selRoot.tr("modelSelector.headerTitle")
                    color: Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: 10
                    elide: Text.ElideRight
                }
                MxButton {
                    visible: selRoot.preselectionVisible
                    enabled: selRoot.preselectionEnabled
                    compact: true
                    variant: "ghost"
                    activeState: selRoot.editPreselection
                    iconText: "✓"
                    tooltip: selRoot.tr("modelSelector.preselectionTip")
                    onClicked: selRoot.editPreselection = !selRoot.editPreselection
                }
                MxButton {
                    visible: selRoot.providersBtnVisible
                    enabled: selRoot.providersBtnEnabled
                    compact: true
                    variant: "ghost"
                    iconText: selRoot.ic("os.settings")
                    tooltip: selRoot.tr("modelSelector.manageEngines")
                    onClicked: {
                        modelPopover.close();
                        selRoot.openEnginesSettingsRequested();
                    }
                }
            }

            RowLayout {
                visible: selRoot.tabsVisible && selRoot.tabStates.length > 0
                Layout.fillWidth: true
                spacing: 4
                Repeater {
                    model: selRoot.tabStates
                    delegate: MxButton {
                        compact: true
                        enabled: selRoot.tabsEnabled && modelData.enabled !== false
                        activeState: selRoot.tabFilter === modelData.id
                        text: selRoot.tr(modelData.labelKey || "")
                        onClicked: selRoot.tabFilter = modelData.id
                    }
                }
            }

            MxInput {
                id: searchInput
                visible: selRoot.searchVisible
                enabled: selRoot.searchEnabled
                Layout.fillWidth: true
                placeholderText: selRoot.tr("modelSelector.searchPlaceholder")
                onTextChanged: selRoot.searchQuery = text
                Keys.onDownPressed: selRoot.moveHighlight(1)
                Keys.onUpPressed: selRoot.moveHighlight(-1)
                Keys.onReturnPressed: if (selRoot.commitHighlighted()) modelPopover.close()
                Keys.onEnterPressed: if (selRoot.commitHighlighted()) modelPopover.close()
            }

            Rectangle {
                visible: selRoot.inheritVisible
                Layout.fillWidth: true
                height: 30
                radius: Design.radiusTable
                opacity: selRoot.inheritEnabled ? 1.0 : 0.35
                color: selRoot.isInheriting ? Design.activeItemBg : (inhMa.containsMouse && selRoot.inheritEnabled ? Design.accentSoft : "transparent")
                border.width: selRoot.isInheriting ? 1 : 0
                border.color: Design.activeItemBorder
                RowLayout {
                    anchors.fill: parent; anchors.leftMargin: 8; anchors.rightMargin: 8; spacing: 7
                    Text { text: "🎻"; font.pixelSize: 12 }
                    Text {
                        Layout.fillWidth: true
                        text: "Dirigent wählt aus (Automatik)"
                        color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12
                        font.weight: (selRoot.isInheriting) ? Font.Medium : Font.Normal
                    }
                    Text {
                        visible: selRoot.isInheriting
                        text: "✓ Aktiv"
                        color: Design.accent; font.family: Design.fontSans; font.pixelSize: 10; font.weight: Font.Medium
                    }
                }
                MouseArea {
                    id: inhMa; anchors.fill: parent; hoverEnabled: true
                    cursorShape: selRoot.inheritEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                    onClicked: if (selRoot.inheritEnabled) { selRoot.selectInherit(); modelPopover.close(); }
                }
            }

            Rectangle {
                visible: selRoot.noAiVisible
                Layout.fillWidth: true
                height: 30
                radius: Design.radiusTable
                opacity: selRoot.noAiEnabled ? 1.0 : 0.35
                color: selRoot.isNoAi ? Design.activeItemBg : (noAiRowMa.containsMouse && selRoot.noAiEnabled ? Design.accentSoft : "transparent")
                border.width: selRoot.isNoAi ? 1 : 0
                border.color: Design.activeItemBorder
                RowLayout {
                    anchors.fill: parent; anchors.leftMargin: 8; anchors.rightMargin: 8; spacing: 7
                    MxVectorIcon { width: 20; height: 20; kind: "ban"; strokeColor: selRoot.isNoAi ? Design.accent : Design.textMuted }
                    Text {
                        Layout.fillWidth: true
                        text: { var t = selRoot.tr("modelSelector.noAiOption"); return (t === "modelSelector.noAiOption" || t.length === 0) ? "Keine KI (Notiz-Modus)" : t; }
                        color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 12
                    }
                }
                MouseArea {
                    id: noAiRowMa; anchors.fill: parent; hoverEnabled: true
                    cursorShape: selRoot.noAiEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                    onClicked: if (selRoot.noAiEnabled) { selRoot.toggleNoAiChoice(); modelPopover.close(); }
                }
            }

            Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider; opacity: 0.6 }

            ListView {
                id: modelList
                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(
                    Number(selRoot.m.popupMaxHeight || 360),
                    Math.max(90, count * (Number(selRoot.m.rowHeight || 36) + 4)))
                clip: true
                spacing: 2
                model: selRoot.modelRows
                ScrollBar.vertical: MxScrollBar { policy: ScrollBar.AsNeeded }

                delegate: MxModelSelectorRow {
                    width: modelList.width
                    rowData: modelData
                    metrics: selRoot.m
                    isSelected: !selRoot.isNoAi && String(modelData.id || "") === selRoot.curModelId
                    isKeyFocus: index === selRoot.highlightedIdx
                    editPreselection: selRoot.editPreselection
                    showCatalogSeparator: Boolean(modelData.isCatalogSeparatorFirst)
                    pinVisible: selRoot.pinVisible
                    pinEnabled: selRoot.pinEnabled
                    favoriteVisible: selRoot.favoriteVisible
                    favoriteEnabled: selRoot.favoriteEnabled
                    onHovered: selRoot.highlightedIdx = index
                    onClickedRow: {
                        if (typeof selRoot === "undefined" || !selRoot) return;
                        var keepOpen = selRoot.editPreselection;
                        if (selRoot.activateRow(index) && !keepOpen)
                            modelPopover.close();
                    }
                    onTogglePinRequested: selRoot.toggleRowPin(String(modelData.id || ""))
                    onToggleFavoriteRequested: selRoot.toggleRowFavorite(String(modelData.id || ""))
                }
            }
        }
    }
}
