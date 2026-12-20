import QtQuick
import QtQuick.Layouts

RowLayout {
    id: legacyWrap
    spacing: 0
    signal openModelSelectorRequested()
    signal openFilePickerRequested()
    signal openStudioPhotoPickerRequested()

    EaselMainStage {
        Layout.fillWidth: true
        Layout.fillHeight: true
        onOpenModelSelectorRequested: legacyWrap.openModelSelectorRequested()
        onOpenStudioPhotoPickerRequested: legacyWrap.openStudioPhotoPickerRequested()
    }
    EaselSideRail {
        Layout.preferredWidth: 380
        Layout.fillHeight: true
        ownsMainStage: true
        onOpenModelSelectorRequested: legacyWrap.openModelSelectorRequested()
        onOpenStudioPhotoPickerRequested: legacyWrap.openStudioPhotoPickerRequested()
    }
}
