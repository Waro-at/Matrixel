import QtQuick
import QtQuick.Layouts
import "components"

/**
 * Schlanker Stellvertreter für Strg+M & Orchester-/Konferenz-Stühle in den Einstellungen:
 * Besitzt KEINE eigene Modell-Liste mehr, sondern nutzt zu 100 % die eine Grundklasse MxModelSelector!
 */
Rectangle {
    id: selectorOverlay
    anchors.fill: parent
    visible: false
    color: Design.overlayBackdrop
    z: 940

    property string targetHeader: ""
    property string currentTargetModelId: ""
    property bool localOnlyMode: false
    property bool allowInheritReset: false
    property var onModelPicked: null

    function openDefault() {
        openForRole("", AiEngine.activeModelId, false, false, null);
    }

    function openForTarget(header, currentId, localOnly, callbackFn) {
        openForRole(header, currentId, localOnly, false, callbackFn);
    }

    function openForRole(header, currentId, localOnly, allowInherit, callbackFn) {
        targetHeader = header || "";
        currentTargetModelId = currentId || "";
        localOnlyMode = !!localOnly;
        allowInheritReset = !!allowInherit;
        onModelPicked = callbackFn;
        visible = true;
        Qt.callLater(function() {
            if (selectorOverlay.visible) delegatedSelector.openPopup();
        });
    }

    MouseArea { anchors.fill: parent; onClicked: selectorOverlay.visible = false }

    MxCard {
        width: Math.min(parent.width - 48, 490)
        height: hostCol.implicitHeight + 28
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.max(36, parent.height * 0.11)
        activeHighlight: true
        padding: 14

        MouseArea { anchors.fill: parent }

        ColumnLayout {
            id: hostCol
            width: parent.width
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    Layout.fillWidth: true
                    text: selectorOverlay.targetHeader.length > 0
                          ? selectorOverlay.targetHeader
                          : I18n.t("sidebar.brand")
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 13
                    font.weight: Font.Medium
                    elide: Text.ElideRight
                }
                MxButton {
                    compact: true
                    variant: "ghost"
                    text: Design.icon("windowBead.close")
                    onClicked: selectorOverlay.visible = false
                }
            }

            MxModelSelector {
                id: delegatedSelector
                Layout.fillWidth: true
                slotId: "chat.fenster"
                capability: "chat"
                selectorPreset: selectorOverlay.localOnlyMode ? "localLocked" : "orchestraSlot"
                localOnly: selectorOverlay.localOnlyMode
                inheritVisible: selectorOverlay.allowInheritReset
                useExplicitBinding: selectorOverlay.onModelPicked !== null
                explicitModelId: selectorOverlay.currentTargetModelId
                onModelChosen: function(chosenId) {
                    if (selectorOverlay.onModelPicked) selectorOverlay.onModelPicked(chosenId);
                    selectorOverlay.visible = false;
                }
            }
        }
    }
}
