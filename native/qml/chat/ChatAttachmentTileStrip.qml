import QtQuick
import QtQuick.Layouts
import "../components"

Flickable {
    id: tileStrip
    signal openStaffeleiRequested(string imagePath)

    visible: AiEngine.attachmentCount > 0
    Layout.fillWidth: true
    Layout.minimumHeight: visible ? 68 : 0
    Layout.preferredHeight: visible ? 68 : 0
    Layout.maximumHeight: visible ? 68 : 0
    contentWidth: attRow.implicitWidth
    contentHeight: 68
    boundsBehavior: Flickable.StopAtBounds
    clip: true

    Row {
        id: attRow
        spacing: 7
        Repeater {
            model: AiEngine.attachmentItems
            delegate: Rectangle {
                id: attTile
                readonly property var item: modelData
                width: item.isImage ? 98 : 156
                height: 64
                radius: 9
                color: Design.surfaceAlt
                border.width: 1.5
                border.color: item.kiLocked ? "#FF5252" : Design.accent
                clip: true

                readonly property bool isAnimGif: attTile.item.isImage && AiEngine.isAnimatedMediaRef(attTile.item.filePath)

                Image {
                    visible: attTile.item.isImage && !attTile.isAnimGif
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.margins: 2
                    height: 41
                    fillMode: Image.PreserveAspectCrop
                    source: (attTile.item.isImage && !attTile.isAnimGif) ? ("image://mxmedia/" + encodeURIComponent(attTile.item.filePath)) : ""
                    asynchronous: true
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: tileStrip.openStaffeleiRequested(attTile.item.filePath)
                    }
                }

                AnimatedImage {
                    visible: attTile.isAnimGif
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.margins: 2
                    height: 41
                    fillMode: Image.PreserveAspectCrop
                    playing: visible
                    asynchronous: true
                    source: attTile.isAnimGif ? AiEngine.resolveChatMediaUrl(attTile.item.filePath) : ""
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: tileStrip.openStaffeleiRequested(attTile.item.filePath)
                    }
                }

                Rectangle {
                    visible: attTile.isAnimGif
                    anchors.left: parent.left; anchors.top: parent.top
                    anchors.leftMargin: 24; anchors.topMargin: 3
                    width: 24; height: 16; radius: 4
                    color: Qt.rgba(0.06, 0.72, 0.50, 0.90)
                    Text {
                        anchors.centerIn: parent
                        text: "GIF"
                        color: "#FFFFFF"
                        font.family: Design.fontMono; font.pixelSize: 8; font.bold: true
                    }
                }

                Text {
                    visible: !attTile.item.isImage
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.margins: 6; anchors.topMargin: 22
                    text: "📄 " + attTile.item.fileName
                    color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 10
                    wrapMode: Text.Wrap; maximumLineCount: 2; elide: Text.ElideRight
                }

                Rectangle {
                    anchors.left: parent.left; anchors.top: parent.top; anchors.margins: 3
                    width: 19; height: 18; radius: 5
                    color: attTile.item.kiLocked ? "#DC2626" : Qt.rgba(0.05, 0.08, 0.12, 0.78)
                    border.width: 1; border.color: Qt.rgba(1, 1, 1, 0.22)
                    MxVectorIcon {
                        anchors.centerIn: parent; width: 11; height: 11
                        shape: attTile.item.kiLocked ? "lock" : "unlock"
                        strokeColor: "#FFFFFF"
                    }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: AiEngine.toggleAttachmentLockAt(index)
                    }
                }

                Rectangle {
                    anchors.right: parent.right; anchors.top: parent.top; anchors.margins: 3
                    width: 18; height: 18; radius: 5
                    color: Qt.rgba(0.05, 0.08, 0.12, 0.80)
                    border.width: 1; border.color: Qt.rgba(1, 1, 1, 0.22)
                    MxVectorIcon { anchors.centerIn: parent; width: 9; height: 9; shape: "close"; strokeColor: "#FFFFFF" }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: AiEngine.removeAttachmentAt(index)
                    }
                }

                Rectangle {
                    visible: attTile.item.isImage
                    anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
                    anchors.margins: 2; height: 18; radius: 5
                    color: Design.surface
                    border.width: 1; border.color: Design.borderSubtle
                    Text {
                        anchors.centerIn: parent
                        text: attTile.item.qualityLabel
                        color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 9; font.weight: Font.DemiBold
                    }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: AiEngine.cycleAttachmentQualityAt(index)
                    }
                }
            }
        }
    }
}
