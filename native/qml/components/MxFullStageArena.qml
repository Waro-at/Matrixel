import QtQuick

Item {
    id: arenaRoot
    anchors.fill: parent
    visible: DesktopGrid.activeFullStageId !== ""

    signal openChatRequested()
    signal openPhotoPickerRequested(string target)
    signal transferToAtelierRequested(string path)

    readonly property var primaryCapData: {
        void(DesktopGrid.gridCapsules);
        const list = DesktopGrid.fullStageCapsules;
        for (let i = 0; i < list.length; ++i) {
            if (list[i].id === DesktopGrid.activeFullStageId) return list[i];
        }
        return null;
    }

    readonly property var partnerCapData: {
        void(DesktopGrid.gridCapsules);
        const pid = DesktopGrid.activeFullStagePartnerId;
        if (!pid || pid.length === 0) return null;
        const list = DesktopGrid.fullStageCapsules;
        for (let i = 0; i < list.length; ++i) {
            if (list[i].id === pid) return list[i];
        }
        return null;
    }

    readonly property bool hasValidPartner: partnerCapData !== null

    Loader {
        id: primaryLoader
        x: 0; y: 0
        width: arenaRoot.hasValidPartner
             ? Math.round(arenaRoot.width * DesktopGrid.activeFullStageSplitRatio)
             : arenaRoot.width
        height: arenaRoot.height
        active: arenaRoot.primaryCapData !== null
        source: "../OsDockSnapFrame.qml"
        onLoaded: {
            if (!item) return;
            item.fullStageMode = true;
            item.bondedRight = Qt.binding(function() { return arenaRoot.hasValidPartner; });
            item.capsuleData = Qt.binding(function() { return arenaRoot.primaryCapData || ({}); });
            item.openChatRequested.connect(arenaRoot.openChatRequested);
            item.openPhotoPickerRequested.connect(arenaRoot.openPhotoPickerRequested);
            item.transferToAtelierRequested.connect(arenaRoot.transferToAtelierRequested);
        }
    }

    Loader {
        id: partnerLoader
        x: primaryLoader.width
        y: 0
        width: Math.max(0, arenaRoot.width - primaryLoader.width)
        height: arenaRoot.height
        active: arenaRoot.hasValidPartner
        source: "../OsDockSnapFrame.qml"
        onLoaded: {
            if (!item) return;
            item.fullStageMode = true;
            item.bondedLeft = true;
            item.capsuleData = Qt.binding(function() { return arenaRoot.partnerCapData || ({}); });
            item.openChatRequested.connect(arenaRoot.openChatRequested);
            item.openPhotoPickerRequested.connect(arenaRoot.openPhotoPickerRequested);
            item.transferToAtelierRequested.connect(arenaRoot.transferToAtelierRequested);
        }
    }

    MxFullStageSplitSeam {
        stageItem: arenaRoot
        visible: arenaRoot.hasValidPartner
    }
}
