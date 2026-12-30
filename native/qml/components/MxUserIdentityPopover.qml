import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

MxPopover {
    id: idPop
    property bool perChatMode: false
    property string targetConvId: ""
    property string initialName: ""
    property string initialAvatar: ""
    property string defaultName: SettingsEngine.activeUserName
    property string defaultAvatar: SettingsEngine.activeUserAvatar
    property bool hasChatOverride: false

    property string draftName: ""
    property string draftAvatar: ""

    signal identityApplied(string userName, string userAvatar)
    signal resetToDefaultRequested()

    preferredWidth: 388
    maxHeight: 460
    desiredContentHeight: mainLayout.implicitHeight + 24

    function tr(k, fb) {
        void(I18n.rev);
        var s = I18n.t(k);
        return (s === k && fb) ? fb : s;
    }

    function openForChatAtPoint(anchorItem, lx, ly, convId, curName, curAvatar, isOverridden) {
        idPop.targetConvId = convId || "";
        idPop.perChatMode = true;
        idPop.hasChatOverride = Boolean(isOverridden);
        idPop.initialName = curName || SettingsEngine.activeUserName;
        idPop.initialAvatar = curAvatar || SettingsEngine.activeUserAvatar;
        idPop.draftName = idPop.initialName;
        idPop.draftAvatar = idPop.initialAvatar;
        if (anchorItem) idPop.openAtPoint(anchorItem, lx !== undefined ? lx : 0, ly !== undefined ? ly : 0);
        else idPop.open();
        Qt.callLater(function() { nameInput.forceActiveFocus(); });
    }

    function openForAnchor(anchorItem, modePerChat, curName, curAvatar, isOverridden) {
        idPop.targetConvId = "";
        idPop.perChatMode = Boolean(modePerChat);
        idPop.hasChatOverride = Boolean(isOverridden);
        idPop.initialName = curName || "";
        idPop.initialAvatar = curAvatar || SettingsEngine.activeUserAvatar;
        idPop.draftName = idPop.initialName;
        idPop.draftAvatar = idPop.initialAvatar;
        idPop.openBelow(anchorItem);
        Qt.callLater(function() {
            nameInput.forceActiveFocus();
        });
    }

    function commitSelection() {
        var cleanName = nameInput.text.trim();
        if (cleanName.length === 0) cleanName = idPop.defaultName;
        var cleanAvatar = idPop.draftAvatar.length > 0 ? idPop.draftAvatar : idPop.defaultAvatar;
        idPop.identityApplied(cleanName, cleanAvatar);
        idPop.close();
    }

    contentItem: ColumnLayout {
        id: mainLayout
        spacing: 10

        RowLayout {
            Layout.fillWidth: true
            spacing: 10

            MxAvatarBadge {
                badgeSize: 44
                avatarPath: idPop.draftAvatar
                fallbackIcon: SettingsEngine.activeUserIcon
                highlighted: true
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2
                Text {
                    text: idPop.perChatMode ? idPop.tr("prof.chatScopeTitle", "Identität für dieses Gespräch")
                                            : idPop.tr("prof.defaultScopeTitle", "Standard-Anzeigename & Bild")
                    color: Design.text
                    font.family: Design.fontSans
                    font.pixelSize: Design.fontSizeBody
                    font.weight: Font.Medium
                    elide: Text.ElideRight
                    Layout.fillWidth: true
                }
                Text {
                    text: idPop.perChatMode ? idPop.tr("prof.chatScopeSub", "Gilt nur in diesem Chat")
                                            : idPop.tr("prof.defaultScopeSub", "Standard für alle Gespräche")
                    color: Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: Design.fontSizeCaption
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                }
            }
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 4
            Text {
                text: idPop.tr("prof.nameLabel", "Dein Anzeigename im Chat")
                color: Design.textMuted
                font.family: Design.fontSans
                font.pixelSize: Design.fontSizeCaption
                font.weight: Font.Medium
            }
            MxInput {
                id: nameInput
                Layout.fillWidth: true
                text: idPop.draftName
                placeholderText: idPop.defaultName
                onTextChanged: idPop.draftName = text
                onAccepted: idPop.commitSelection()
            }
        }

        Text {
            text: idPop.tr("prof.galleryTitle", "Kosmos-Avatar wählen")
            color: Design.textMuted
            font.family: Design.fontSans
            font.pixelSize: Design.fontSizeCaption
            font.weight: Font.Medium
        }

        GridLayout {
            Layout.fillWidth: true
            columns: 4
            rowSpacing: 6
            columnSpacing: 6

            Repeater {
                model: SettingsEngine.availableAvatars
                delegate: Rectangle {
                    required property var modelData
                    readonly property bool selected: idPop.draftAvatar === modelData.path
                    Layout.fillWidth: true
                    implicitHeight: 66
                    radius: Design.radiusSm
                    color: selected ? Design.activeItemBg : (tileHov.hovered ? Design.btnSoftBg : Design.surfaceAlt)
                    border.width: selected ? Math.max(1.5, Design.borderWidth) : Math.max(1, Design.borderWidth)
                    border.color: selected ? Design.accent : Design.border

                    HoverHandler { id: tileHov }

                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: 4
                        spacing: 3

                        MxAvatarBadge {
                            Layout.alignment: Qt.AlignHCenter
                            badgeSize: 36
                            avatarPath: modelData.path || ""
                            fallbackIcon: modelData.emoji || "🦉"
                            highlighted: selected
                        }

                        Text {
                            Layout.fillWidth: true
                            horizontalAlignment: Text.AlignHCenter
                            text: idPop.tr(modelData.labelKey || "", modelData.fallbackLabel || "")
                            color: selected ? Design.accent : Design.textMuted
                            font.family: Design.fontSans
                            font.pixelSize: Design.fontSizeMicro
                            font.weight: (selected) ? Font.Medium : Font.Normal
                            elide: Text.ElideRight
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: idPop.draftAvatar = modelData.path
                        onDoubleClicked: {
                            idPop.draftAvatar = modelData.path;
                            idPop.commitSelection();
                        }
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            MxButton {
                visible: idPop.perChatMode && idPop.hasChatOverride
                compact: true
                variant: "soft"
                label: idPop.tr("prof.resetToDefault", "↺ Standard verwenden")
                onClicked: {
                    idPop.resetToDefaultRequested();
                    idPop.close();
                }
            }

            Item { Layout.fillWidth: true }

            MxButton {
                compact: true
                variant: "primary"
                label: idPop.tr("prof.applyBtn", "Übernehmen")
                onClicked: idPop.commitSelection()
            }
        }
    }
}
