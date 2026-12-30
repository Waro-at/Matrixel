import QtQuick
import QtQuick.Layouts

MxPopover {
    id: root
    property string targetDir: ""
    signal folderCreated(string dirPath)

    preferredWidth: 260

    ColumnLayout {
        width: parent.width
        spacing: 8
        Text {
            text: "📁 Neuen Ordner anlegen"
            color: Design.textPrimary
            font.family: Design.fontSans
            font.pixelSize: Design.fontSizeCaption + 1
            font.weight: Font.Medium
        }
        MxInput {
            id: nfInput
            Layout.fillWidth: true
            placeholderText: "Ordnername..."
            onAccepted: {
                if (text.trim().length > 0 && FileMgr.createSubfolder(root.targetDir, text.trim())) {
                    text = "";
                    root.close();
                    root.folderCreated(root.targetDir);
                }
            }
        }
        MxButton {
            compact: true
            primary: true
            text: "Anlegen"
            onClicked: nfInput.accepted()
        }
    }
}
