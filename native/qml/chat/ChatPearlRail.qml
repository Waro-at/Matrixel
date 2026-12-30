import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../components"

Rectangle {
    id: railRoot
    property ListView targetList: null
    property var messagesModel: null
    property bool stickToBottom: true
    property bool programmaticScroll: false
    property real lastKnownRelY: 0

    readonly property int msgCount: messagesModel ? (messagesModel.realCount !== undefined ? messagesModel.realCount : messagesModel.count) : 0

    width: 34
    Layout.fillHeight: true
    radius: Design.radiusPanel
    color: Design.withAlpha(Design.surfaceElevated, 0.72)
    border.width: 1
    border.color: Design.border

    function plainPreview(raw) {
        var s = String(raw || "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\s+/g, " ").trim();
        return s.length > 120 ? s.slice(0, 120) + "…" : (s.length > 0 ? s : "(Nachricht)");
    }

    function currentRelY() {
        return railRoot.targetList ? (railRoot.targetList.contentY - railRoot.targetList.originY) : 0;
    }

    function disengageAutoFollow() {
        railRoot.stickToBottom = false;
        settleBottomTimer.pass = 0;
        settleBottomTimer.stop();
    }

    function scrollToBottomOnce(allowFarPositionJump) {
        var tl = railRoot.targetList;
        if (!tl || tl.count <= 0) return;
        var preEndY = tl.originY + Math.max(0, tl.contentHeight - tl.height);
        var distToBottom = preEndY - tl.contentY;
        if (!allowFarPositionJump && tl.contentHeight > 0 && Math.abs(distToBottom) <= 1.0) {
            railRoot.lastKnownRelY = railRoot.currentRelY();
            return;
        }
        railRoot.programmaticScroll = true;
        tl.positionViewAtEnd();
        railRoot.lastKnownRelY = railRoot.currentRelY();
        railRoot.programmaticScroll = false;
    }

    Timer {
        id: deferredFollowTimer
        interval: 0
        repeat: false
        onTriggered: {
            if (!railRoot.stickToBottom || railRoot.programmaticScroll) return;
            if (!railRoot.targetList || railRoot.targetList.moving || railRoot.targetList.dragging) return;
            railRoot.scrollToBottomOnce(false);
        }
    }

    Timer {
        id: settleBottomTimer
        property int pass: 0
        interval: 40
        repeat: true
        onTriggered: {
            if (!railRoot.targetList || railRoot.targetList.count <= 0 || !railRoot.stickToBottom
                || railRoot.targetList.moving || railRoot.targetList.dragging) {
                pass = 0; stop(); return;
            }
            railRoot.scrollToBottomOnce(false);
            pass++;
            if (pass >= 2) { pass = 0; stop(); }
        }
    }

    function jumpToAbsoluteEnd() {
        railRoot.stickToBottom = true;
        if (!railRoot.targetList || railRoot.targetList.count <= 0) return;
        railRoot.scrollToBottomOnce(true);
        settleBottomTimer.pass = 0;
        settleBottomTimer.restart();
    }

    function scrollToIndex(idx) {
        if (!targetList || idx < 0 || idx >= targetList.count) return;
        railRoot.disengageAutoFollow();
        railRoot.programmaticScroll = true;
        targetList.positionViewAtIndex(idx, ListView.Beginning);
        railRoot.lastKnownRelY = railRoot.currentRelY();
        railRoot.programmaticScroll = false;
    }

    function stepPreviousMessageTop() {
        if (!targetList || targetList.count === 0) return;
        railRoot.disengageAutoFollow();
        var cur = targetList.indexAt(16, targetList.contentY + 18);
        if (cur < 0) cur = targetList.count - 1;
        railRoot.programmaticScroll = true;
        targetList.positionViewAtIndex(Math.max(0, cur - 1), ListView.Beginning);
        railRoot.lastKnownRelY = railRoot.currentRelY();
        railRoot.programmaticScroll = false;
    }

    WheelHandler {
        target: railRoot.targetList
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        blocking: false
        onWheel: function(event) {
            if (event.angleDelta.y > 0) {
                railRoot.disengageAutoFollow();
            }
            event.accepted = false;
        }
    }

    Connections {
        target: railRoot.targetList
        function onMovingChanged() {
            if (railRoot.targetList && (railRoot.targetList.moving || railRoot.targetList.dragging)) {
                settleBottomTimer.stop();
            }
        }
        function onDraggingChanged() {
            if (railRoot.targetList && railRoot.targetList.dragging) {
                railRoot.disengageAutoFollow();
            }
        }
        function onContentYChanged() {
            var tl = railRoot.targetList;
            if (!tl || railRoot.programmaticScroll) return;
            var relY = railRoot.currentRelY();
            var endRelY = Math.max(0, tl.contentHeight - tl.height);
            // Sobald der Nutzer > 28px ueber dem unteren Rand liest (auch ganz oben bei atYBeginning!), sofort Auto-Follow auskoppeln!
            if (endRelY > 36.0 && relY < endRelY - 28.0 && (relY < railRoot.lastKnownRelY - 0.5 || tl.moving || tl.dragging)) {
                railRoot.disengageAutoFollow();
            } else if (!railRoot.stickToBottom && relY >= endRelY - 6.0 && !tl.dragging) {
                railRoot.stickToBottom = true;
            }
            railRoot.lastKnownRelY = relY;
        }
        function onContentHeightChanged() {
            if (!railRoot.stickToBottom || railRoot.programmaticScroll) return;
            if (railRoot.targetList && (railRoot.targetList.moving || railRoot.targetList.dragging)) return;
            if (!deferredFollowTimer.running) deferredFollowTimer.start();
        }
        function onHeightChanged() {
            if (!railRoot.stickToBottom || railRoot.programmaticScroll) return;
            if (railRoot.targetList && (railRoot.targetList.moving || railRoot.targetList.dragging)) return;
            if (!deferredFollowTimer.running) deferredFollowTimer.start();
        }
    }

    Connections {
        target: AiEngine
        function onGeneratingChanged() {
            // Nur mitgehen, wenn der Nutzer bereits unten mitliest (kein Zwangs-Runterziehen bei Tool-Runden!)
            if (railRoot.stickToBottom) {
                Qt.callLater(function() { railRoot.scrollToBottomOnce(false); });
            }
        }
        function onStreamChunkArrived() {
            if (railRoot.stickToBottom && railRoot.targetList && !railRoot.targetList.moving && !railRoot.targetList.dragging) {
                if (!deferredFollowTimer.running) deferredFollowTimer.start();
            }
        }
        function onActiveConversationChanged() {
            Qt.callLater(railRoot.jumpToAbsoluteEnd);
        }
        function onAssistantReplyCompleted() {
            if (railRoot.stickToBottom) {
                Qt.callLater(function() { railRoot.scrollToBottomOnce(false); });
            }
        }
    }

    Component.onCompleted: Qt.callLater(railRoot.jumpToAbsoluteEnd)

    function stepNextMessageTop() {
        if (!targetList || targetList.count === 0) return;
        var cur = targetList.indexAt(16, targetList.contentY + 18);
        if (cur < 0) cur = 0;
        if (cur + 1 >= targetList.count) {
            jumpToAbsoluteEnd();
        } else {
            railRoot.disengageAutoFollow();
            railRoot.programmaticScroll = true;
            targetList.positionViewAtIndex(cur + 1, ListView.Beginning);
            railRoot.lastKnownRelY = railRoot.currentRelY();
            railRoot.programmaticScroll = false;
        }
    }

    MxPopover {
        id: navPop
        preferredWidth: 360
        desiredContentHeight: 376
        alignRight: true
        property string searchQ: ""
        property int refreshTick: 0
        onOpened: Qt.callLater(function() { pearlSearchField.forceInputFocus(); })

        Connections {
            target: railRoot.messagesModel
            function onCountChanged() { navPop.refreshTick++; }
        }

        ColumnLayout {
            width: parent.width
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 6
                MxVectorIcon { width: 21; height: 21; shape: "list"; strokeColor: Design.accent }
                Text {
                    Layout.fillWidth: true
                    text: "Chat-Kompass (" + railRoot.msgCount + " Beiträge)"
                    color: Design.textPrimary
                    font.family: Design.fontSans
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }
            }

            MxInput {
                id: pearlSearchField
                Layout.fillWidth: true
                placeholderText: "Volltext suchen oder #Nr eingeben…"
                text: navPop.searchQ
                onTextEdited: navPop.searchQ = text
                onAccepted: {
                    var rows = compassOverviewList.model;
                    if (rows && rows.length > 0 && rows[0].index !== undefined) {
                        railRoot.scrollToIndex(rows[0].index);
                        navPop.close();
                    }
                }
            }

            ListView {
                id: compassOverviewList
                Layout.fillWidth: true
                Layout.preferredHeight: 290
                clip: true
                spacing: 4
                model: {
                    void(navPop.refreshTick);
                    if (!railRoot.messagesModel) return [];
                    return railRoot.messagesModel.pearlOverview(navPop.searchQ);
                }

                delegate: Rectangle {
                    width: ListView.view.width
                    height: 46
                    radius: Design.radiusTable
                    color: itemMa.containsMouse ? Design.btnSoftBg : "transparent"

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 6
                        spacing: 8

                        Rectangle {
                            height: 20
                            width: Math.max(30, nrLbl.implicitWidth + 10)
                            radius: Math.min(height * 0.5, Design.radiusChip)
                            color: modelData.isUser ? Design.badgeBg : Design.selectionBg
                            Text {
                                id: nrLbl
                                anchors.centerIn: parent
                                text: "#" + modelData.displayNr
                                color: Design.accent
                                font.family: Design.fontMono
                                font.pixelSize: 10
                                font.weight: Font.Medium
                            }
                        }

                        Text {
                            Layout.fillWidth: true
                            text: (modelData.isUser ? "Du: " : "KI: ") + modelData.snippet
                            color: Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 11
                            maximumLineCount: 2
                            wrapMode: Text.WordWrap
                            elide: Text.ElideRight
                        }
                    }

                    MouseArea {
                        id: itemMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            railRoot.scrollToIndex(modelData.index);
                            navPop.close();
                        }
                    }
                }
            }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.topMargin: 5
        anchors.bottomMargin: 5
        spacing: 4

        // 1. Ganz an den Anfang (⇈)
        Rectangle {
            Layout.alignment: Qt.AlignHCenter
            width: 28; height: 26; radius: Math.min(13, Design.radiusControl)
            color: topMa.containsMouse ? Design.btnSoftBg : "transparent"
            Text { anchors.centerIn: parent; text: "⇈"; color: Design.textMuted; font.pixelSize: 17; font.weight: Font.Medium }
            MouseArea {
                id: topMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                onContainsMouseChanged: if (containsMouse) Design.showGlobalTooltip(parent, "Ganz an den Gesprächsanfang (#1)"); else Design.hideGlobalTooltip(parent)
                onClicked: railRoot.scrollToIndex(0)
            }
        }

        // 2. Chat-Kompass & Volltextsuche unter dem Oben-Pfeil
        Rectangle {
            id: compassBtn
            Layout.alignment: Qt.AlignHCenter
            width: 28; height: 28; radius: Math.min(14, Design.radiusControl)
            color: navPop.opened ? Design.activeItemBg : (cmpMa.containsMouse ? Design.btnSoftBg : "transparent")
            border.width: navPop.opened ? 1 : 0
            border.color: Design.accent
            MxVectorIcon {
                anchors.centerIn: parent
                width: 20; height: 20
                shape: "list"
                strokeColor: navPop.opened ? Design.accent : Design.textSecondary
            }
            MouseArea {
                id: cmpMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                onContainsMouseChanged: if (containsMouse) Design.showGlobalTooltip(parent, "Chat-Kompass: Im Verlauf suchen & zu #Nr springen"); else Design.hideGlobalTooltip(parent)
                onClicked: {
                    navPop.refreshTick++;
                    navPop.toggleBelow(compassBtn);
                }
            }
        }

        Rectangle { Layout.alignment: Qt.AlignHCenter; width: 14; height: 1; color: Design.divider }

        // 3. Echte Beitrags-Perlen (C++ MxMessageListModel: model.role & model.content!)
        ListView {
            id: pearlList
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 0
            model: railRoot.messagesModel

            delegate: Item {
                readonly property bool isNoticeMsg: String(model.role || "") === "notice"
                readonly property bool isUserMsg: String(model.role || "") === "user"
                visible: !isNoticeMsg
                width: pearlList.width
                height: isNoticeMsg ? 0 : 16

                Rectangle {
                    id: dot
                    anchors.centerIn: parent
                    width: pMa.containsMouse ? 11 : (parent.isUserMsg ? 8 : 6)
                    height: width
                    radius: Math.min(width * 0.5, Design.radiusIndicator)
                    color: parent.isUserMsg ? Design.accent : Design.textMuted
                    opacity: pMa.containsMouse ? 1.0 : (parent.isUserMsg ? 0.92 : 0.60)
                    Behavior on width { NumberAnimation { duration: 90 } }
                }

                MouseArea {
                    id: pMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onContainsMouseChanged: {
                        if (containsMouse) {
                            var roleLbl = parent.isUserMsg ? "Du" : "KI";
                            var dispNr = (model.indexNr && model.indexNr > 0) ? model.indexNr : (index + 1);
                            var tip = "#" + dispNr + " · " + roleLbl + ": " + railRoot.plainPreview(model.content);
                            Design.showGlobalTooltip(dot, tip);
                        } else {
                            Design.hideGlobalTooltip(dot);
                        }
                    }
                    onClicked: railRoot.scrollToIndex(index)
                }
            }
        }

        Rectangle { Layout.alignment: Qt.AlignHCenter; width: 14; height: 1; color: Design.divider }

        // 4. Vorherige Nachricht Oberkante (↑)
        Rectangle {
            Layout.alignment: Qt.AlignHCenter
            width: 28; height: 28; radius: Math.min(14, Design.radiusControl)
            color: prevMa.containsMouse ? Design.btnSoftBg : "transparent"
            Text { anchors.centerIn: parent; text: "↑"; color: Design.textPrimary; font.pixelSize: 18; font.weight: Font.Medium }
            MouseArea {
                id: prevMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                onContainsMouseChanged: if (containsMouse) Design.showGlobalTooltip(parent, "Zur Oberkante der vorherigen Nachricht springen"); else Design.hideGlobalTooltip(parent)
                onClicked: railRoot.stepPreviousMessageTop()
            }
        }

        // 4b. Nächste Nachricht Oberkante (↓)
        Rectangle {
            Layout.alignment: Qt.AlignHCenter
            width: 28; height: 28; radius: Math.min(14, Design.radiusControl)
            color: nextMa.containsMouse ? Design.btnSoftBg : "transparent"
            Text { anchors.centerIn: parent; text: "↓"; color: Design.textPrimary; font.pixelSize: 18; font.weight: Font.Medium }
            MouseArea {
                id: nextMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                onContainsMouseChanged: if (containsMouse) Design.showGlobalTooltip(parent, "Zur Oberkante der nächsten Nachricht springen"); else Design.hideGlobalTooltip(parent)
                onClicked: railRoot.stepNextMessageTop()
            }
        }

        // 5. Sofort ans Ende (⇊ – leuchtet farbig auf, sobald hochgescrollt wurde)
        Rectangle {
            Layout.alignment: Qt.AlignHCenter
            readonly property bool awayFromEnd: railRoot.targetList ? !railRoot.targetList.atYEnd : false
            width: 28; height: 28; radius: Math.min(14, Design.radiusControl)
            color: awayFromEnd ? Design.accent : (botMa.containsMouse ? Design.btnSoftBg : "transparent")
            Text {
                anchors.centerIn: parent
                text: "⇊"
                color: parent.awayFromEnd ? "#ffffff" : Design.textMuted
                font.pixelSize: 17
                font.weight: Font.Medium
            }
            MouseArea {
                id: botMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                onContainsMouseChanged: if (containsMouse) Design.showGlobalTooltip(parent, "Sofort ganz ans Gesprächsende springen"); else Design.hideGlobalTooltip(parent)
                onClicked: railRoot.jumpToAbsoluteEnd()
            }
        }
    }
}
