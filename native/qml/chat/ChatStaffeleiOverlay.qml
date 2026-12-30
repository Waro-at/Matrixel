import QtQuick
import QtQuick.Layouts
import "../components"

Rectangle {
    id: overlayRoot
    property string imagePath: ""
    signal closeRequested()

    visible: overlayRoot.imagePath.length > 0
    anchors.fill: parent
    z: 90
    color: Qt.rgba(0.03, 0.05, 0.08, 0.88)
    radius: Design.radiusCard

    MouseArea { anchors.fill: parent; onClicked: overlayRoot.closeRequested() }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 14
        spacing: 10

        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Text {
                Layout.fillWidth: true
                text: "🖼️ Staffelei: " + overlayRoot.imagePath.split("/").pop()
                color: "#FFFFFF"
                font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.DemiBold
                elide: Text.ElideMiddle
            }
            MxButton {
                compact: true; variant: "primary"; label: "✏️ Ins Skizzenbrett"
                onClicked: {
                    var ref = overlayRoot.imagePath;
                    overlayRoot.closeRequested();
                    var p = AiEngine.prepareChatImageForSketch(ref);
                    if (p.length > 0) {
                        DesktopGrid.spawnCapsule("sketch", "Skizzen-Brett", "🎨", p, false);
                        if (StageCtrl.chatSnapRatio > 0.55) StageCtrl.chatSnapRatio = 0.45;
                        StageCtrl.showOsToast("🎨 Bild aufs Skizzenbrett gelegt");
                    }
                }
            }
            MxButton {
                compact: true; variant: "secondary"; label: "⬇️ Speichern"
                onClicked: {
                    var saved = AiEngine.saveChatImageToDownloads(overlayRoot.imagePath);
                    if (saved.length > 0) StageCtrl.showOsToast("💾 In ~/Downloads gespeichert: " + saved.split("/").pop());
                    else StageCtrl.showOsToast("⚠️ Bild konnte nicht gespeichert werden");
                }
            }
            MxButton {
                compact: true; variant: "danger"; label: "✕ Schließen"
                onClicked: overlayRoot.closeRequested()
            }
        }

        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true
            readonly property bool isAnimGif: overlayRoot.imagePath.length > 0 && AiEngine.isAnimatedMediaRef(overlayRoot.imagePath)

            Image {
                visible: !parent.isAnimGif
                anchors.fill: parent
                fillMode: Image.PreserveAspectFit
                asynchronous: true
                source: (!parent.isAnimGif && overlayRoot.imagePath.length > 0)
                        ? ("image://mxmedia/" + encodeURIComponent(overlayRoot.imagePath)) : ""
            }

            AnimatedImage {
                visible: parent.isAnimGif
                anchors.fill: parent
                fillMode: Image.PreserveAspectFit
                playing: visible
                asynchronous: true
                source: parent.isAnimGif ? AiEngine.resolveChatMediaUrl(overlayRoot.imagePath) : ""
            }
        }
    }
}
