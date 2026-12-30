import QtQuick
import QtQuick.Layouts

Item {
    id: xrayOverlay
    objectName: "mxUiInspectorOverlay"
    anchors.fill: parent
    z: 12000
    enabled: false

    readonly property bool inspectShowing: UiInspector.pipetteActive || UiInspector.loupeActive || UiInspector.draggingRect
    readonly property var summary: UiInspector.focusedSummary || ({})
    readonly property bool hasSummary: !UiInspector.draggingRect && Boolean(summary.valid)

    visible: !UiInspector.suppressOverlay && (inspectShowing || UiInspector.flashVisible)

    // 1a) UNTERE ZWIEBEL-EBENE (z: 1): Eingerückte farbige Zwiebel-Rahmen + zarte Flächentönung
    Item {
        anchors.fill: parent
        z: 1
        visible: xrayOverlay.inspectShowing

        Repeater {
            model: xrayOverlay.inspectShowing ? UiInspector.liveBoxes : []
            delegate: Rectangle {
                required property var modelData
                readonly property color baseCol: modelData.color
                readonly property real fillA: Number(modelData.tintAlpha || 0)
                x: modelData.x
                y: modelData.y
                width: Math.max(2, modelData.w)
                height: Math.max(2, modelData.h)
                radius: Math.min(4, Design.radiusTable)
                color: fillA > 0.001 ? Qt.rgba(baseCol.r, baseCol.g, baseCol.b, fillA) : "transparent"
                border.width: modelData.isFocused ? 2.6 : (modelData.isSurround ? 1.5 : 1.9)
                border.color: baseCol
                opacity: modelData.isFocused ? 1.0 : (modelData.isSurround ? 0.80 : 0.95)
            }
        }
    }

    // 1b) MITTLERE ZEIGER-EBENE (z: 2): Kurze farbige Verbindungsstiele für außen sitzende Zahlen
    Item {
        anchors.fill: parent
        z: 2
        visible: xrayOverlay.inspectShowing

        Repeater {
            model: xrayOverlay.inspectShowing ? UiInspector.liveBoxes : []
            delegate: Item {
                required property var modelData
                visible: Boolean(modelData.hasLeader) && (modelData.badgeW || 0) > 1
                readonly property real bx: Number(modelData.badgeX || 0) + Number(modelData.badgeW || 20) * 0.5
                readonly property real by: Number(modelData.badgeY || 0) + Number(modelData.badgeH || 16) * 0.5
                readonly property real ax: Number(modelData.anchorX || bx)
                readonly property real ay: Number(modelData.anchorY || by)
                readonly property real dx: ax - bx
                readonly property real dy: ay - by
                readonly property real len: Math.sqrt(dx * dx + dy * dy)

                Rectangle {
                    visible: parent.len > 1.5
                    x: parent.bx
                    y: parent.by - 1.0
                    width: parent.len
                    height: 2.0
                    color: modelData.color
                    border.width: 0.5
                    border.color: "#060a11"
                    transformOrigin: Item.Left
                    rotation: Math.atan2(parent.dy, parent.dx) * 180.0 / Math.PI
                }

                Rectangle {
                    x: parent.ax - 2.5
                    y: parent.ay - 2.5
                    width: 5
                    height: 5
                    radius: Math.min(2.5, Design.radiusIndicator)
                    color: modelData.color
                    border.width: 1
                    border.color: "#060a11"
                }
            }
        }
    }

    // 1c) OBERSTE ZAHLEN-EBENE (z: 3): Farbige Zahlen-Schilder unverdeckt ganz oben drauf
    Item {
        anchors.fill: parent
        z: 3
        visible: xrayOverlay.inspectShowing

        Repeater {
            model: xrayOverlay.inspectShowing ? UiInspector.liveBoxes : []
            delegate: Rectangle {
                required property var modelData
                visible: (modelData.badgeW || 0) > 1
                x: modelData.badgeX
                y: modelData.badgeY
                width: Math.max(20, numTxt.implicitWidth + 8)
                height: 16
                radius: Math.min(8, Design.radiusChip)
                color: modelData.color
                opacity: 0.98
                border.width: 1.6
                border.color: modelData.isFocused ? "#fef08a" : "#060a11"

                Text {
                    id: numTxt
                    anchors.centerIn: parent
                    text: modelData.isFocused ? ("★#" + modelData.nr) : ("#" + modelData.nr)
                    color: "#060a11"
                    font.family: Design.fontMono
                    font.pixelSize: 9
                    font.weight: Font.Medium
                }
            }
        }
    }

    // 2) Live-Auswahl-Lasso beim Rechteck-Ziehen
    Rectangle {
        z: 4
        visible: UiInspector.draggingRect
        x: UiInspector.dragX
        y: UiInspector.dragY
        width: UiInspector.dragW
        height: UiInspector.dragH
        color: Qt.rgba(0.22, 0.74, 0.97, 0.09)
        border.width: 1.6
        border.color: "#38bdf8"

        Rectangle {
            x: 0
            y: parent.y > 26 ? -24 : 4
            width: lassoLbl.implicitWidth + 14
            height: 20
            radius: Math.min(10, Design.radiusChip)
            color: "#0b101b"
            border.width: 1
            border.color: "#38bdf8"

            Text {
                id: lassoLbl
                anchors.centerIn: parent
                text: "📐 " + Math.round(UiInspector.dragW) + "×" + Math.round(UiInspector.dragH)
                      + " px • " + UiInspector.layerStack.length + " Teile"
                color: "#e0f2fe"
                font.family: Design.fontMono
                font.pixelSize: 10
                font.weight: Font.Medium
            }
        }
    }

    // 3) Schwebendes Dolmetscher- & Röntgen-HUD (weicht dem Mauszeiger automatisch aus)
    Rectangle {
        id: hudCard
        z: 5
        visible: xrayOverlay.inspectShowing && UiInspector.layerStack.length > 0
        width: Math.min(540, Math.max(360, hudCol.implicitWidth + 24))
        height: hudCol.implicitHeight + 20
        radius: Design.radiusPanel
        color: "#0b111e"
        opacity: 0.97
        border.width: 1.5
        border.color: xrayOverlay.hasSummary ? String(xrayOverlay.summary.color || Design.accent) : Design.accent

        readonly property bool placeLeft: (UiInspector.cursorX + width + 36) > xrayOverlay.width
        readonly property bool placeAbove: (UiInspector.cursorY + height + 36) > xrayOverlay.height
        x: Math.max(8, Math.min(xrayOverlay.width - width - 8,
                    placeLeft ? (UiInspector.cursorX - width - 22) : (UiInspector.cursorX + 22)))
        y: Math.max(8, Math.min(xrayOverlay.height - height - 8,
                    placeAbove ? (UiInspector.cursorY - height - 18) : (UiInspector.cursorY + 20)))

        ColumnLayout {
            id: hudCol
            anchors.fill: parent
            anchors.margins: 10
            spacing: 6

            Text {
                text: UiInspector.draggingRect
                      ? ("📐 Flächen-Röntgen • " + UiInspector.layerStack.length + " Bauteile")
                      : (UiInspector.loupeActive
                         ? ("🔍 UI-Dolmetscher-Lupe • Ebene #" + (xrayOverlay.summary.nr || 1) + " von " + UiInspector.layerStack.length)
                         : ("🔬 UI-Röntgen-Pipette • Ebene #" + (xrayOverlay.summary.nr || 1) + " von " + UiInspector.layerStack.length))
                color: "#38bdf8"
                font.family: Design.fontSans
                font.pixelSize: 11
                font.weight: Font.Medium
                Layout.fillWidth: true
                elide: Text.ElideRight
            }

            // Romanas & Walters Klartext-Dolmetscher für das aktuell anvisierte Bauteil
            Rectangle {
                visible: xrayOverlay.hasSummary
                Layout.fillWidth: true
                implicitHeight: dolmetscherCol.implicitHeight + 14
                radius: Design.radiusCard
                color: "#131c2e"
                border.width: 1.2
                border.color: String(xrayOverlay.summary.color || "#38bdf8")

                ColumnLayout {
                    id: dolmetscherCol
                    anchors.fill: parent
                    anchors.margins: 7
                    spacing: 3

                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 7

                        Rectangle {
                            width: Math.max(28, bigNrTxt.implicitWidth + 10)
                            height: 20
                            radius: Math.min(10, Design.radiusChip)
                            color: String(xrayOverlay.summary.color || "#10b981")

                            Text {
                                id: bigNrTxt
                                anchors.centerIn: parent
                                text: "#" + String(xrayOverlay.summary.nr || 1)
                                color: "#060a11"
                                font.family: Design.fontMono
                                font.pixelSize: 11
                                font.weight: Font.Medium
                            }
                        }

                        Text {
                            text: String(xrayOverlay.summary.plainRole || "")
                            color: "#fef08a"
                            font.family: Design.fontSans
                            font.pixelSize: 13
                            font.weight: Font.Medium
                            Layout.fillWidth: true
                            elide: Text.ElideRight
                        }

                        Text {
                            text: String(xrayOverlay.summary.sizeText || "")
                            color: "#e2e8f0"
                            font.family: Design.fontMono
                            font.pixelSize: 11
                            font.weight: Font.Medium
                        }
                    }

                    Text {
                        text: "Ort: " + String(xrayOverlay.summary.plainWhere || "")
                              + "  (" + String(xrayOverlay.summary.techPath || "") + ")"
                              + (String(xrayOverlay.summary.label || "").length > 0
                                 ? ("  •  Inhalt: " + String(xrayOverlay.summary.label))
                                 : "")
                        color: "#cbd5e1"
                        font.family: Design.fontSans
                        font.pixelSize: 11
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                    }

                    Text {
                        visible: String(xrayOverlay.summary.plainHint || "").length > 0
                        text: "💡 " + String(xrayOverlay.summary.plainHint || "")
                        color: "#fbbf24"
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        font.weight: Font.Medium
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                    }

                    Text {
                        visible: String(xrayOverlay.summary.parentChain || "").length > 0
                        text: "Steckt in: " + String(xrayOverlay.summary.parentChain || "")
                        color: "#93c5fd"
                        font.family: Design.fontSans
                        font.pixelSize: 10
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                    }
                }
            }

            // Schichten-Baum (#1 außen → #N kleinstes Teil innen) mit deutschem Namen + Technik
            Repeater {
                model: UiInspector.layerStack
                delegate: Rectangle {
                    required property var modelData
                    Layout.fillWidth: true
                    implicitHeight: 20
                    radius: Design.radiusTable
                    color: modelData.isFocused ? Qt.rgba(0.22, 0.74, 0.97, 0.20) : "transparent"
                    border.width: modelData.isFocused ? 1 : 0
                    border.color: modelData.color

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 4 + Math.min(5, modelData.depth) * 7
                        anchors.rightMargin: 5
                        spacing: 5

                        Rectangle {
                            width: 22; height: 15; radius: Math.min(7.5, Design.radiusChip)
                            color: modelData.isFocused ? modelData.color : "#111827"
                            border.width: 1
                            border.color: modelData.color
                            Text {
                                anchors.centerIn: parent
                                text: String(modelData.nr)
                                color: modelData.isFocused ? "#060a11" : modelData.color
                                font.family: Design.fontMono
                                font.pixelSize: 9
                                font.weight: Font.Medium
                            }
                        }

                        Text {
                            text: (modelData.isFocused ? "★ " : (modelData.isSurround ? "[Außen] " : ""))
                                  + (modelData.plainRole ? (modelData.plainRole + " · ") : "")
                                  + modelData.qmlFile + " › " + modelData.typeName
                                  + (modelData.label.length > 0 ? (" " + modelData.label) : "")
                            color: modelData.isFocused ? "#fef08a" : (modelData.isSurround ? "#93c5fd" : "#f1f5f9")
                            font.family: Design.fontSans
                            font.pixelSize: 10
                            font.weight: (modelData.isFocused) ? Font.Medium : Font.Normal
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }

                        Text {
                            visible: modelData.warnText.length > 0
                            text: modelData.warnText
                            color: "#fbbf24"
                            font.family: Design.fontMono
                            font.pixelSize: 9
                            font.weight: Font.Medium
                        }

                        Text {
                            text: modelData.sizeText
                            color: "#94a3b8"
                            font.family: Design.fontMono
                            font.pixelSize: 9
                        }
                    }
                }
            }

            Rectangle { Layout.fillWidth: true; height: 1; color: "#1e293b" }

            Text {
                text: UiInspector.draggingRect
                      ? "📐 Loslassen: Röntgen-Bild + Liste in den Chat übernehmen • Esc: Abbrechen"
                      : (UiInspector.loupeActive
                         ? "🔍 Mausrad: Zwiebel-Schicht höher/tiefer • Maus bewegen: Nächstes Teil • Strg+Klick: In Chat • Loslassen / F2 / Esc: Zu"
                         : "🖱️ Rad: Schicht wählen • Klick/Ziehen: Röntgen in Chat • Rechtsklick/Esc: Aus")
                color: "#94a3b8"
                font.family: Design.fontSans
                font.pixelSize: 10
                Layout.fillWidth: true
                elide: Text.ElideRight
            }
        }
    }

    // 4) Kurze Bestätigungs-Quittung nach Übernahme ins Chatfenster
    Rectangle {
        z: 6
        visible: UiInspector.flashVisible
        x: UiInspector.flashX
        y: UiInspector.flashY
        width: Math.max(8, UiInspector.flashW)
        height: Math.max(8, UiInspector.flashH)
        radius: Design.radiusCard
        color: Qt.rgba(0.06, 0.73, 0.51, 0.14)
        border.width: 2
        border.color: "#10b981"

        Rectangle {
            x: 0
            y: parent.y > 28 ? -25 : 4
            width: okTxt.implicitWidth + 16
            height: 22
            radius: Math.min(11, Design.radiusChip)
            color: "#064e3b"
            border.width: 1
            border.color: "#10b981"

            Text {
                id: okTxt
                anchors.centerIn: parent
                text: UiInspector.flashLabel
                color: "#ecfdf5"
                font.family: Design.fontSans
                font.pixelSize: 11
                font.weight: Font.Medium
            }
        }
    }
}
