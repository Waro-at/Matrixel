import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

Item {
    id: calRoot
    property int currentYear: new Date().getFullYear()
    property int currentMonth: new Date().getMonth() // 0..11
    property string activeRoom: "shared"             // "shared" (🏠 Haushalt) | "user" (👤 Privat)

    readonly property var monthNames: [
        "Jänner", "Februar", "März", "April", "Mai", "Juni",
        "Juli", "August", "September", "Oktober", "November", "Dezember"
    ]

    readonly property var atHolidays: [
        { md: "01-01", name: "🎆 Neujahr (AT)" },
        { md: "01-06", name: "👑 Heilige Drei Könige (AT)" },
        { md: "05-01", name: "🌺 Staatsfeiertag (AT)" },
        { md: "08-15", name: "🌿 Mariä Himmelfahrt (AT)" },
        { md: "10-26", name: "🇦🇹 Nationalfeiertag (AT)" },
        { md: "11-01", name: "🕯️ Allerheiligen (AT)" },
        { md: "12-08", name: "✨ Mariä Empfängnis (AT)" },
        { md: "12-24", name: "🎄 Heiliger Abend" },
        { md: "12-25", name: "🎄 Christtag (AT)" },
        { md: "12-26", name: "🎄 Stefanitag (AT)" },
        { md: "12-31", name: "🥂 Silvester" }
    ]

    function daysInMonth(y, m) {
        return new Date(y, m + 1, 0).getDate();
    }

    function firstWeekdayMondayZero(y, m) {
        var d = new Date(y, m, 1).getDay();
        return (d + 6) % 7;
    }

    function holidayForDay(dayNum) {
        var mm = (currentMonth + 1) < 10 ? ("0" + (currentMonth + 1)) : String(currentMonth + 1);
        var dd = dayNum < 10 ? ("0" + dayNum) : String(dayNum);
        var key = mm + "-" + dd;
        for (var i = 0; i < atHolidays.length; ++i) {
            if (atHolidays[i].md === key) return atHolidays[i].name;
        }
        return "";
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MxIconButton {
                iconText: "◀"
                tooltipText: "Vorheriger Monat"
                onClicked: {
                    if (calRoot.currentMonth === 0) { calRoot.currentMonth = 11; calRoot.currentYear -= 1; }
                    else calRoot.currentMonth -= 1;
                }
            }

            Text {
                text: "📅 " + calRoot.monthNames[calRoot.currentMonth] + " " + calRoot.currentYear
                color: Design.textPrimary
                font.family: Design.fontSans
                font.pixelSize: 15
                font.weight: Font.Medium
            }

            MxIconButton {
                iconText: "▶"
                tooltipText: "Nächster Monat"
                onClicked: {
                    if (calRoot.currentMonth === 11) { calRoot.currentMonth = 0; calRoot.currentYear += 1; }
                    else calRoot.currentMonth += 1;
                }
            }

            Item { Layout.fillWidth: true }

            MxButton {
                label: "🏠 Haushalt"
                compact: true
                primary: calRoot.activeRoom === "shared"
                onClicked: calRoot.activeRoom = "shared"
            }

            MxButton {
                label: SettingsEngine.activeUserIcon + " Privat"
                compact: true
                primary: calRoot.activeRoom === "user"
                onClicked: calRoot.activeRoom = "user"
            }
        }

        // Wochentags-Kopfzeile
        RowLayout {
            Layout.fillWidth: true
            spacing: 4
            Repeater {
                model: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]
                delegate: Text {
                    Layout.fillWidth: true
                    horizontalAlignment: Text.AlignHCenter
                    text: modelData
                    color: index >= 5 ? Design.accent : Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: 11
                    font.weight: Font.Medium
                }
            }
        }

        // Monats-Raster (42 Zellen)
        GridLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            columns: 7
            rowSpacing: 4
            columnSpacing: 4

            Repeater {
                model: 42
                delegate: MxCard {
                    readonly property int offset: calRoot.firstWeekdayMondayZero(calRoot.currentYear, calRoot.currentMonth)
                    readonly property int dayNum: index - offset + 1
                    readonly property bool validDay: dayNum >= 1 && dayNum <= calRoot.daysInMonth(calRoot.currentYear, calRoot.currentMonth)
                    readonly property string holName: validDay ? calRoot.holidayForDay(dayNum) : ""
                    readonly property bool isToday: {
                        var now = new Date();
                        return validDay && now.getFullYear() === calRoot.currentYear && now.getMonth() === calRoot.currentMonth && now.getDate() === dayNum;
                    }

                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    opacity: validDay ? 1.0 : 0.22
                    padding: 4
                    tintRole: isToday ? "emerald" : (holName.length > 0 ? "amber" : "")

                    ColumnLayout {
                        anchors.fill: parent
                        spacing: 2

                        Text {
                            text: validDay ? String(dayNum) : ""
                            color: isToday ? Design.accent : Design.textPrimary
                            font.family: Design.fontSans
                            font.pixelSize: 12
                            font.weight: (isToday || holName.length > 0) ? Font.Medium : Font.Normal
                        }

                        Text {
                            visible: holName.length > 0
                            Layout.fillWidth: true
                            text: holName
                            color: Design.textSecondary
                            font.family: Design.fontSans
                            font.pixelSize: 9
                            wrapMode: Text.WordWrap
                            maximumLineCount: 2
                            elide: Text.ElideRight
                        }

                        Item { Layout.fillHeight: true }
                    }
                }
            }
        }

        // Untere To-Do-Brücke (offene Aufgaben aus dem Board)
        MxCard {
            Layout.fillWidth: true
            surfaceRole: true
            padding: 7
            implicitHeight: 34

            RowLayout {
                anchors.fill: parent
                spacing: 8
                Text {
                    text: "🇦🇹 Österreichische Feiertage + 📋 To-Do-Brücke aktiv (" + Vault.unlockedTodoSummary + ")"
                    color: Design.textMuted
                    font.family: Design.fontSans
                    font.pixelSize: 11
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                }
            }
        }
    }
}
