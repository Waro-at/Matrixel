import QtQuick
import QtQuick.Window
import "."

Item {
    id: root
    property string pack: "sketch-atelier"
    property string name: ""
    property int iconSize: 22

    implicitWidth: iconSize
    implicitHeight: iconSize
    width: iconSize
    height: iconSize

    Image {
        id: img
        anchors.fill: parent
        fillMode: Image.PreserveAspectFit
        smooth: true
        mipmap: true
        asynchronous: false
        sourceSize: Qt.size(Math.ceil(root.width * Math.max(2.0, Screen.devicePixelRatio)),
                            Math.ceil(root.height * Math.max(2.0, Screen.devicePixelRatio)))
        source: {
            var _themeRev = Design.activeId;
            return root.name.length > 0 ? Design.rasterIconUrl(root.pack, root.name) : "";
        }
    }
}
