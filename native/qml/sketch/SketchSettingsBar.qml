import QtQuick
import QtQuick.Layouts
import "../components"

// Zeile 1 des Skizzen-Bretts: Mappe, Modi, Papier, Lineatur, Ebenen & Gedanken (wegklappbar!)
Flow {
    id: settingsRow
    property var sketchArea: null
    property var studioRoot: null
    property var mappenDrawer: null

    Layout.fillWidth: true
    spacing: 6

    // Mappen-Knopf
    Rectangle {
        height: 28; width: mapRow.implicitWidth + 16; radius: Math.min(14, Design.radiusControl)
        color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
        Row {
            id: mapRow; anchors.centerIn: parent; spacing: 5
            MxVectorIcon { shape: "folder"; width: 14; height: 14; strokeColor: "#D97706"; anchors.verticalCenter: parent.verticalCenter }
            Text { text: sketchArea ? (sketchArea.activeFolder + " / " + sketchArea.activePageTitle) : ""; color: "#1E293B"; font.pixelSize: 11; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
        }
        MouseArea {
            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
            onClicked: if (sketchArea && studioRoot) { sketchArea.saveToHeimat(); if (mappenDrawer) mappenDrawer.refresh(); studioRoot.sammelmappeOpen = true; }
        }
    }

    // + Neues Blatt
    Rectangle {
        height: 28; width: 28; radius: Math.min(14, Design.radiusControl); color: "#FFFFFF"; border.color: "#CBD5E1"; border.width: 1
        MxVectorIcon { anchors.centerIn: parent; shape: "plus"; width: 13; height: 13; strokeColor: "#334155" }
        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: if (sketchArea) sketchArea.newBlankPage("") }
    }

    Rectangle { width: 1; height: 20; color: "#CBD5E1" }

    // 4 Atelier-Modi
    Repeater {
        model: [
            { id: "kind",      label: "Kind" },
            { id: "philosoph", label: "Philosoph" },
            { id: "technik",   label: "Technik" },
            { id: "kritzel",   label: "Atelier" }
        ]
        delegate: Rectangle {
            readonly property bool act: sketchArea && sketchArea.studioMode === modelData.id
            height: 28; width: wLbl.implicitWidth + 16; radius: Math.min(14, Design.radiusControl)
            color: act ? "#1E293B" : "#F8FAFC"
            border.color: act ? "#0F172A" : "#CBD5E1"; border.width: 1
            Text { id: wLbl; anchors.centerIn: parent; text: modelData.label; color: act ? "#FFFFFF" : "#334155"; font.pixelSize: 11; font.weight: (act) ? Font.Medium : Font.Normal}
            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: if (sketchArea) sketchArea.studioMode = modelData.id }
        }
    }

    Rectangle { width: 1; height: 20; color: "#CBD5E1" }

    // Papierfarbe
    Repeater {
        model: [
            { label: "Elfenbein", col: "#FAF6EE", style: "dots" },
            { label: "Weiß",      col: "#FFFFFF", style: "blank" },
            { label: "Schiefer",  col: "#151A24", style: "dots" },
            { label: "Blaupause", col: "#0D243C", style: "grid" }
        ]
        delegate: Rectangle {
            readonly property bool act: sketchArea && String(sketchArea.paperColor).toLowerCase() === modelData.col.toLowerCase()
            height: 28; width: pRow.implicitWidth + 14; radius: Math.min(14, Design.radiusControl)
            color: act ? "#FEF3C7" : "#F8FAFC"
            border.color: act ? "#D97706" : "#CBD5E1"; border.width: 1
            Row {
                id: pRow; anchors.centerIn: parent; spacing: 5
                Rectangle { width: 12; height: 12; radius: Math.min(6, Design.radiusIndicator); color: modelData.col; border.color: "#94A3B8"; anchors.verticalCenter: parent.verticalCenter }
                Text { text: modelData.label; color: "#1E293B"; font.pixelSize: 11; font.weight: (act) ? Font.Medium : Font.Normal; anchors.verticalCenter: parent.verticalCenter }
            }
            MouseArea {
                anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                onClicked: if (sketchArea) { sketchArea.paperColor = modelData.col; sketchArea.paperStyle = modelData.style; }
            }
        }
    }

    // Lineatur
    Rectangle {
        height: 28; width: linTxt.implicitWidth + 14; radius: Math.min(14, Design.radiusControl)
        color: "#F8FAFC"; border.color: "#CBD5E1"; border.width: 1
        Text {
            id: linTxt; anchors.centerIn: parent; color: "#334155"; font.pixelSize: 11
            text: !sketchArea ? "Punkte" : (sketchArea.paperStyle === "dots" ? "∷ Punkte" : (sketchArea.paperStyle === "grid" ? "⊞ Karo" : (sketchArea.paperStyle === "lined" ? "≡ Linien" : "□ Blanko")))
        }
        MouseArea {
            anchors.fill: parent; cursorShape: Qt.PointingHandCursor
            onClicked: if (sketchArea) {
                var order = ["dots", "grid", "lined", "blank"];
                sketchArea.paperStyle = order[(order.indexOf(sketchArea.paperStyle) + 1) % order.length];
            }
        }
    }

    Rectangle { width: 1; height: 20; color: "#CBD5E1" }

    // 3-Ebenen-Schalter mit Glasscheiben-Icon
    Rectangle {
        readonly property bool openAct: studioRoot && studioRoot.layersOpen
        height: 28; width: layRow.implicitWidth + 14; radius: Math.min(14, Design.radiusControl)
        color: openAct ? "#E0F2FE" : "#FFFFFF"
        border.color: openAct ? "#0284C7" : "#CBD5E1"; border.width: 1
        Row {
            id: layRow; anchors.centerIn: parent; spacing: 5
            MxRasterIcon { name: "layers"; iconSize: 18; anchors.verticalCenter: parent.verticalCenter }
            Text { text: "Ebene " + (sketchArea ? (sketchArea.activeLayer + 1) : 1) + "/3"; color: "#0F172A"; font.pixelSize: 11; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
        }
        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: if (studioRoot) studioRoot.layersOpen = !studioRoot.layersOpen }
    }

    // Vorlage-/Hintergrundbild ein-/ausblenden (Ebene 1 Sichtbarkeit schnell schalten)
    Rectangle {
        id: bgToggleRect
        readonly property bool bgVis: !sketchArea || sketchArea.layer0Visible
        height: 28; width: bgRow.implicitWidth + 14; radius: Math.min(14, Design.radiusControl)
        color: bgToggleRect.bgVis ? "#FFFFFF" : "#FEE2E2"
        border.color: bgToggleRect.bgVis ? "#CBD5E1" : "#EF4444"; border.width: 1
        Row {
            id: bgRow; anchors.centerIn: parent; spacing: 5
            MxVectorIcon { shape: bgToggleRect.bgVis ? "eye" : "close"; width: 13; height: 13; strokeColor: bgToggleRect.bgVis ? "#334155" : "#B91C1C"; anchors.verticalCenter: parent.verticalCenter }
            Text { text: bgToggleRect.bgVis ? "Bild an" : "Bild aus"; color: bgToggleRect.bgVis ? "#334155" : "#991B1B"; font.pixelSize: 11; anchors.verticalCenter: parent.verticalCenter }
        }
        MouseArea {
            anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
            onEntered: { var _gp = parent.mapToGlobal(parent.width * 0.5, parent.height); Design.showGlobalTooltip("Hintergrund- & Vorlagenbild (Ebene 1) ein- oder ausblenden", _gp.x, _gp.y); }
            onExited: Design.hideGlobalTooltip()
            onClicked: if (sketchArea) sketchArea.layer0Visible = !sketchArea.layer0Visible
        }
    }

    // Gedanken-Notizbuch
    Rectangle {
        id: gdToggleRect
        readonly property bool gdAct: Boolean(studioRoot && studioRoot.gedankenOpen)
        height: 28; width: gdTxt.implicitWidth + 14; radius: Math.min(14, Design.radiusControl)
        color: gdToggleRect.gdAct ? "#FEF3C7" : "#FFFFFF"
        border.color: gdToggleRect.gdAct ? "#D97706" : "#CBD5E1"; border.width: 1
        Text { id: gdTxt; anchors.centerIn: parent; text: "Gedanken"; color: "#1E293B"; font.pixelSize: 11; font.weight: (gdToggleRect.gdAct) ? Font.Medium : Font.Normal}
        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: if (studioRoot) studioRoot.gedankenOpen = !studioRoot.gedankenOpen }
    }
}
