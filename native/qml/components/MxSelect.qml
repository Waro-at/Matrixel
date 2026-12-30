import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

Item {
    id: sel
    property var options: []
    property var model: []
    property string currentId: ""
    property int currentIndex: -1
    property string prefixIcon: ""
    property bool compact: false
    property bool selectEnabled: true

    signal selected(string chosenId)
    signal activated(int index)

    readonly property var resolvedOptions: {
        var out = [];
        var i, item;
        if (options && options.length > 0) {
            for (i = 0; i < options.length; ++i) {
                item = options[i];
                if (item && item.visible !== false) out.push(item);
            }
            return out;
        }
        if (model && model.length > 0) {
            for (i = 0; i < model.length; ++i) {
                item = model[i];
                if (typeof item === "string") {
                    out.push({ id: String(i), name: item, icon: "", enabled: true, rawIndex: i });
                } else if (item && typeof item === "object" && item.visible !== false) {
                    out.push({
                        id: item.id !== undefined ? String(item.id) : String(i),
                        name: item.name || item.label || String(i),
                        icon: item.icon || "",
                        enabled: item.enabled !== undefined ? Boolean(item.enabled) : true,
                        disabledTip: item.disabledTip || "",
                        rawIndex: i
                    });
                }
            }
        }
        return out;
    }

    function currentOption() {
        var list = resolvedOptions;
        if (options && options.length > 0) {
            for (var i = 0; i < list.length; ++i) {
                if (list[i].id === currentId) return list[i];
            }
        } else if (currentIndex >= 0 && currentIndex < list.length) {
            return list[currentIndex];
        }
        return list.length > 0 ? list[0] : { id: "", name: "", icon: "" };
    }

    implicitWidth: Math.max(compact ? 112 : 136, trigRow.implicitWidth + 22)
    implicitHeight: Math.max(compact ? 28 : 34, (compact ? Design.fontSizeCaption : Design.fontSizeBody) + (compact ? 14 : 18))

    Rectangle {
        id: triggerRect
        anchors.fill: parent
        radius: Design.radiusInput
        opacity: sel.selectEnabled ? 1.0 : WinCfg.disabledIconOpacity
        color: dropPopup.visible
               ? Design.selectionBg
               : (trigMa.containsMouse && sel.selectEnabled ? Design.surfaceElevated : Design.btnSoftBg)
        border.width: Math.max(1, Design.borderWidth)
        border.color: dropPopup.visible ? Design.accent : Design.btnSoftBorder

        RowLayout {
            id: trigRow
            anchors.fill: parent
            anchors.leftMargin: 10
            anchors.rightMargin: 9
            spacing: 6

            Text {
                visible: ((sel.currentOption().icon || sel.prefixIcon) + "").length > 0
                text: sel.currentOption().icon ? sel.currentOption().icon : sel.prefixIcon
                font.pixelSize: 13
            }
            Text {
                Layout.fillWidth: true
                text: sel.currentOption().name || ""
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: sel.compact ? Design.fontSizeCaption : Design.fontSizeBody
                font.weight: (dropPopup.visible) ? Font.Medium : Font.Normal
                elide: Text.ElideRight
            }
            MxVectorIcon {
                width: 18; height: 18
                kind: dropPopup.visible ? "chevronUp" : "chevronDown"
                strokeColor: dropPopup.visible ? Design.accent : Design.textMuted
                strokeWidth: 1.8
            }
        }

        MouseArea {
            id: trigMa
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: sel.selectEnabled ? Qt.PointingHandCursor : Qt.ForbiddenCursor
            onClicked: if (sel.selectEnabled) dropPopup.toggleBelow(triggerRect)
        }
    }

    MxPopover {
        id: dropPopup
        preferredWidth: Math.max(sel.width, 225)
        maxHeight: 350
        desiredContentHeight: listCol.implicitHeight + 6
        padding: 7

        contentItem: Flickable {
            clip: true
            contentHeight: listCol.implicitHeight
            Column {
                id: listCol
                width: parent.width
                spacing: 3
                Repeater {
                    model: sel.resolvedOptions
                    delegate: Rectangle {
                        readonly property bool optEn: modelData.enabled !== undefined ? Boolean(modelData.enabled) : true
                        readonly property bool isCur: (sel.options && sel.options.length > 0)
                            ? (modelData.id === sel.currentId)
                            : (index === sel.currentIndex)
                        width: listCol.width
                        height: 30
                        radius: Design.radiusTable
                        opacity: optEn ? 1.0 : WinCfg.disabledIconOpacity
                        color: isCur ? Design.selectionBg : (optEn && optMouse.containsMouse ? Design.surfaceElevated : "transparent")

                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 9
                            anchors.rightMargin: 9
                            spacing: 7
                            Text {
                                visible: (modelData.icon || "").length > 0
                                text: modelData.icon || ""
                                font.pixelSize: 13
                            }
                            Text {
                                Layout.fillWidth: true
                                text: modelData.name || ""
                                color: !optEn ? Design.textMuted : (isCur ? Design.accent : Design.textPrimary)
                                font.family: Design.fontSans
                                font.pixelSize: 12
                                font.weight: (isCur) ? Font.Medium : Font.Normal
                                elide: Text.ElideRight
                            }
                        }

                        MouseArea {
                            id: optMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            onEntered: { if (!optEn && (modelData.disabledTip || "").length > 0) Design.showGlobalTooltip(optMouse, modelData.disabledTip); }
                            onExited: Design.hideGlobalTooltip()
                            cursorShape: optEn ? Qt.PointingHandCursor : Qt.ForbiddenCursor
                            onClicked: {
                                if (!optEn) return;
                                sel.currentIndex = index;
                                sel.selected(modelData.id);
                                sel.activated(index);
                                dropPopup.close();
                            }
                        }

                        
                    }
                }
            }
        }
    }
}
