import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Rectangle {
    id: toolsRoot
    color: Design.surface
    radius: Design.radiusCard
    property string activeTab: "calc"
    property bool singleToolMode: false
    property string calcExpr: ""
    property string calcOut: "0"

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        RowLayout {
            visible: !toolsRoot.singleToolMode
            Layout.fillWidth: true
            spacing: 6
            MxButton { compact: true; primary: toolsRoot.activeTab === "calc"; iconText: "🧮"; text: I18n.t("os.tools.calc.title", "Rechner"); onClicked: toolsRoot.activeTab = "calc" }
            MxButton { compact: true; primary: toolsRoot.activeTab === "timer"; iconText: "⏰"; text: I18n.t("os.tools.alarm.title", "Wecker & Timer"); onClicked: toolsRoot.activeTab = "timer" }
            MxButton { compact: true; primary: toolsRoot.activeTab === "tasks"; iconText: "📊"; text: I18n.t("os.tools.taskmgr.title", "Task-Manager"); onClicked: { toolsRoot.activeTab = "tasks"; OsTools.refreshProcesses(); } }
            MxButton { compact: true; primary: toolsRoot.activeTab === "gallery"; iconText: "🖼️"; text: I18n.t("os.tools.gallery.title", "Galerie"); onClicked: toolsRoot.activeTab = "gallery" }
            Item { Layout.fillWidth: true }
            MxButton {
                compact: true
                variant: OsTools.virtualKeyboardVisible ? "primary" : "soft"
                iconText: "⌨️"
                text: "Tastatur"
                onClicked: OsTools.virtualKeyboardVisible = !OsTools.virtualKeyboardVisible
            }
            MxButton {
                compact: true
                variant: OsTools.magnifierActive ? "primary" : "soft"
                iconText: "🔍"
                text: "Lupe"
                onClicked: OsTools.magnifierActive = !OsTools.magnifierActive
            }
        }

        // TAB 1: TASCHENRECHNER
        ColumnLayout {
            visible: toolsRoot.activeTab === "calc"
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 8

            MxCard {
                Layout.fillWidth: true
                implicitHeight: 68
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 8
                    Text {
                        Layout.fillWidth: true
                        text: toolsRoot.calcExpr.length > 0 ? toolsRoot.calcExpr : "Ausdruck eingeben..."
                        color: Design.textMuted
                        font.pixelSize: 12
                        horizontalAlignment: Text.AlignRight
                    }
                    Text {
                        Layout.fillWidth: true
                        text: toolsRoot.calcOut
                        color: Design.accent
                        font.pixelSize: 22
                        font.weight: Font.Medium
                        horizontalAlignment: Text.AlignRight
                    }
                }
            }

            GridLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                columns: 4
                rowSpacing: 6
                columnSpacing: 6

                Repeater {
                    model: ["7","8","9","÷", "4","5","6","×", "1","2","3","-", "0",".","C","+", "(",")","⌫","="]
                    delegate: MxButton {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        primary: modelData === "="
                        text: modelData
                        onClicked: {
                            if (modelData === "C") { toolsRoot.calcExpr = ""; toolsRoot.calcOut = "0"; }
                            else if (modelData === "⌫") { toolsRoot.calcExpr = toolsRoot.calcExpr.slice(0, -1); }
                            else if (modelData === "=") { toolsRoot.calcOut = OsTools.evaluateCalc(toolsRoot.calcExpr); }
                            else { toolsRoot.calcExpr += modelData; }
                        }
                    }
                }
            }
        }

        // TAB 2: WECKER & KURZZEIT-TIMER
        ColumnLayout {
            visible: toolsRoot.activeTab === "timer"
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 10

            MxCard {
                Layout.fillWidth: true
                implicitHeight: 110
                ColumnLayout {
                    anchors.centerIn: parent
                    spacing: 4
                    Text {
                        Layout.alignment: Qt.AlignHCenter
                        text: OsTools.alarmRinging ? "🔔 " + I18n.t("os.tools.alarm.ringing", "Zeit abgelaufen!") : OsTools.timerLabel
                        color: OsTools.alarmRinging ? Design.danger : Design.accent
                        font.pixelSize: 34
                        font.weight: Font.Medium
                    }
                    RowLayout {
                        visible: OsTools.alarmRinging
                        Layout.alignment: Qt.AlignHCenter
                        spacing: 8
                        MxButton { primary: true; text: "😴 " + I18n.t("os.tools.alarm.snooze", "5 Min Schlummern"); onClicked: OsTools.snooze5Min() }
                        MxButton { variant: "danger"; text: "⏹ Stopp"; onClicked: OsTools.dismissAlarm() }
                    }
                }
            }

            Flow {
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: [1, 3, 5, 10, 15, 25, 45, 60]
                    delegate: MxButton {
                        text: "⏱ " + modelData + " Min"
                        onClicked: OsTools.startTimerMinutes(modelData, "Sofa-Timer")
                    }
                }
                MxButton { visible: OsTools.timerRunning; variant: "danger"; text: "⏹ Abbrechen"; onClicked: OsTools.stopTimer() }
            }
            Item { Layout.fillHeight: true }
        }

        // TAB 3: LIVE LINUX TASK-MANAGER (0% Idle-Polling, Klick = frischer Schnappschuss!)
        ColumnLayout {
            visible: toolsRoot.activeTab === "tasks"
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 6

            RowLayout {
                Layout.fillWidth: true
                MxBadge { text: "CPU: " + OsTools.cpuLoadPercent.toFixed(1) + "%" }
                MxBadge { text: "RAM: " + OsTools.ramSummary }
                Item { Layout.fillWidth: true }
                MxButton { compact: true; iconText: "🔄"; text: "Aktualisieren"; onClicked: OsTools.refreshProcesses() }
            }

            ListView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 4
                model: OsTools.processList
                delegate: Rectangle {
                    width: ListView.view.width
                    height: 28
                    radius: Design.radiusControl
                    color: Design.cardBg
                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 6
                        Text { text: modelData.pid; color: Design.textMuted; font.pixelSize: 11; Layout.preferredWidth: 58 }
                        Text { text: modelData.name; color: Design.textPrimary; font.pixelSize: 12; font.weight: Font.Medium; Layout.fillWidth: true; elide: Text.ElideRight }
                        Text { text: modelData.cpu; color: Design.accent; font.pixelSize: 11; Layout.preferredWidth: 58; horizontalAlignment: Text.AlignRight }
                        Text { text: modelData.ram; color: Design.textMuted; font.pixelSize: 11; Layout.preferredWidth: 70; horizontalAlignment: Text.AlignRight }
                    }
                }
            }
        }

        // TAB 4: KUNSTWERKE-GALERIE (direkt aus easel-db.json)
        GridView {
            visible: toolsRoot.activeTab === "gallery"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            cellWidth: 164
            cellHeight: 164
            model: Easel.threads
            delegate: Rectangle {
                width: 156
                height: 156
                radius: Design.radiusCard
                color: Design.cardBg
                border.color: Design.cardBorder
                clip: true
                Image {
                    anchors.fill: parent
                    anchors.margins: 4
                    fillMode: Image.PreserveAspectCrop
                    source: modelData.thumbUrl || ""
                    asynchronous: true
                }
            }
        }
    }
}
