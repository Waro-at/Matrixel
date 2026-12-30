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
                readonly property bool isAudio: Boolean(item.isAudio)
                width: item.isImage ? 98 : 176
                height: 64
                radius: Design.radiusCard
                color: Design.surfaceAlt
                border.width: 1.5
                border.color: item.kiLocked ? "#FF5252" : Design.accent
                clip: true

                readonly property bool isAnimGif: attTile.item.isImage && AiEngine.isAnimatedMediaRef(attTile.item.filePath)

                // Bewusst statisches Einzelbild im Entwurfs-Streifen (GIF-Badge bleibt sichtbar, volle Animation beim Klick in der Staffelei!)
                Image {
                    visible: attTile.item.isImage
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.margins: 2
                    height: 41
                    fillMode: Image.PreserveAspectCrop
                    sourceSize.width: 196
                    sourceSize.height: 82
                    source: attTile.item.isImage ? ("image://mxmedia/" + encodeURIComponent(attTile.item.filePath)) : ""
                    asynchronous: true
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: tileStrip.openStaffeleiRequested(attTile.item.filePath)
                    }
                }

                Rectangle {
                    visible: attTile.isAnimGif
                    anchors.left: parent.left; anchors.top: parent.top
                    anchors.leftMargin: 24; anchors.topMargin: 3
                    width: 24; height: 16; radius: Math.min(8, Design.radiusChip)
                    color: Qt.rgba(0.06, 0.72, 0.50, 0.90)
                    Text {
                        anchors.centerIn: parent
                        text: "GIF"
                        color: "#FFFFFF"
                        font.family: Design.fontMono; font.pixelSize: 8; font.weight: Font.Medium
                    }
                }

                Text {
                    visible: !attTile.item.isImage
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.leftMargin: 6; anchors.rightMargin: 6; anchors.topMargin: 22
                    text: (attTile.item.categoryBadge ? (attTile.item.categoryBadge + " · ") : "📎 ") + attTile.item.fileName
                    color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 10
                    wrapMode: Text.Wrap; maximumLineCount: 2; elide: Text.ElideRight
                }

                Rectangle {
                    anchors.left: parent.left; anchors.top: parent.top; anchors.margins: 3
                    width: 19; height: 18; radius: Math.min(9, Design.radiusControl)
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
                    visible: attTile.isAudio
                    anchors.right: parent.right; anchors.top: parent.top
                    anchors.rightMargin: 24; anchors.topMargin: 3
                    width: 24; height: 18; radius: Math.min(9, Design.radiusControl)
                    color: Qt.rgba(0.05, 0.45, 0.35, 0.88)
                    border.width: 1; border.color: Qt.rgba(1, 1, 1, 0.22)
                    Text {
                        anchors.centerIn: parent
                        text: "▶"
                        color: "#FFFFFF"
                        font.pixelSize: 9; font.weight: Font.Medium
                    }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: VoiceTig.playLocalAudioFile(attTile.item.filePath)
                    }
                }

                Rectangle {
                    anchors.right: parent.right; anchors.top: parent.top; anchors.margins: 3
                    width: 18; height: 18; radius: Math.min(9, Design.radiusControl)
                    color: Qt.rgba(0.05, 0.08, 0.12, 0.80)
                    border.width: 1; border.color: Qt.rgba(1, 1, 1, 0.22)
                    MxVectorIcon { anchors.centerIn: parent; width: 9; height: 9; shape: "close"; strokeColor: "#FFFFFF" }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: AiEngine.removeAttachmentAt(index)
                    }
                }

                Rectangle {
                    visible: attTile.item.isImage || Boolean(attTile.item.qualityLabel)
                    anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
                    anchors.margins: 2; height: 17; radius: Math.min(8.5, Design.radiusChip)
                    color: Design.surface
                    border.width: 1; border.color: Design.borderSubtle
                    Text {
                        anchors.centerIn: parent
                        text: attTile.item.qualityLabel || ""
                        color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 9; font.weight: Font.Medium
                        elide: Text.ElideRight
                    }
                    MouseArea {
                        enabled: attTile.item.isImage
                        anchors.fill: parent; cursorShape: attTile.item.isImage ? Qt.PointingHandCursor : Qt.ArrowCursor
                        onClicked: if (attTile.item.isImage) AiEngine.cycleAttachmentQualityAt(index)
                    }
                }
            }
        }
    }
}
