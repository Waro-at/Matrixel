import QtQuick
import QtQuick.Layouts

Item {
    id: chkRoot
    property bool checked: false
    property string text: ""
    property bool enabled: true
    signal toggled(bool checked)

    implicitWidth: rowLay.implicitWidth
    implicitHeight: Math.max(28, rowLay.implicitHeight)
    opacity: enabled ? 1.0 : 0.48

    RowLayout {
        id: rowLay
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8

        Rectangle {
            width: 20; height: 20
            radius: Math.min(6, Design.radiusInput)
            color: chkRoot.checked ? Design.accent : Design.inputBg
            border.width: chkRoot.checked ? 0 : 1.5
            border.color: chkMa.containsMouse ? Design.accent : Design.inputBorder
            Behavior on color { ColorAnimation { duration: 110 } }

            MxVectorIcon {
                visible: chkRoot.checked
                anchors.centerIn: parent
                width: 13; height: 13
                shape: "check"
                strokeColor: Design.btnPrimaryFg
                strokeWidth: 2.2
            }
        }

        Text {
            visible: chkRoot.text.length > 0
            text: chkRoot.text
            color: Design.text
            font.family: Design.fontSans
            font.pixelSize: 12
            wrapMode: Text.WordWrap
            Layout.maximumWidth: 420
        }
    }

    MouseArea {
        id: chkMa
        anchors.fill: parent
        enabled: chkRoot.enabled
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: {
            chkRoot.checked = !chkRoot.checked;
            chkRoot.toggled(chkRoot.checked);
        }
    }
}
