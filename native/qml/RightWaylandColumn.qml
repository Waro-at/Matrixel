import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtWayland.Compositor
import QtWayland.Compositor.XdgShell
import "components"

MxCard {
    id: rightCol
    property var surfaces: []
    property int activeIndex: -1
    // 0 = 💻 Terminal | 1 = 🎛️ Cockpit | 2 = 📁 Dateien | 3 = 🎨 Atelier | 4 = 📋 Board & Pi | 5 = 🪟 Linux-Apps
    property int dockSection: 0
    property bool showCloseButton: false
    signal openStudioImagePickerRequested()
    signal closeDockRequested()

    function loadStudioBackground(path) {
        sketchView.loadBgFromPath(path);
    }

    function removeSurface(entry) {
        var next = rightCol.surfaces.slice();
        var idx = next.indexOf(entry);
        if (idx !== -1) {
            next.splice(idx, 1);
            rightCol.surfaces = next;
            if (rightCol.activeIndex >= next.length) rightCol.activeIndex = next.length - 1;
        }
    }

    function launchWaylandAndShow(cmd, args) {
        rightCol.dockSection = 5;
        AppLauncher.launchApp(cmd, args);
    }

    activeHighlight: true
    tintRole: StageCtrl.kiLockRightColumn ? "rose" : "none"
    padding: 10

    ColumnLayout {
        anchors.fill: parent
        spacing: 8

        // Umbruchfeste 6er-Werkbank-Leiste (100 % MxButton!)
        Flow {
            Layout.fillWidth: true
            spacing: 5

            Repeater {
                model: [
                    { idx: 0, lbl: "💻 Terminal" },
                    { idx: 1, lbl: "🎛️ Cockpit" },
                    { idx: 2, lbl: "📁 Dateien" },
                    { idx: 3, lbl: "🎨 Atelier" },
                    { idx: 4, lbl: "📋 Board & Pi" },
                    { idx: 5, lbl: "🪟 Apps (" + rightCol.surfaces.length + ")" }
                ]
                delegate: MxButton {
                    compact: true
                    activeState: rightCol.dockSection === modelData.idx
                    text: modelData.lbl
                    onClicked: rightCol.dockSection = modelData.idx
                }
            }

            MxButton {
                compact: true; iconText: "🧮"; text: "Rechner"
                tooltip: "GNOME-Rechner eingebettet in Wayland starten"
                onClicked: rightCol.launchWaylandAndShow("gnome-calculator", [])
            }

            MxButton {
                compact: true; iconText: "📝"; text: "Writer"
                tooltip: "LibreOffice Writer eingebettet auf unserer GPU starten"
                onClicked: rightCol.launchWaylandAndShow("libreoffice", ["--writer", "--nologo"])
            }

            MxButton {
                visible: rightCol.showCloseButton
                compact: true; variant: "danger"; text: "✕"
                tooltip: "Rechte Werkbank einklappen"
                onClicked: rightCol.closeDockRequested()
            }
        }

        Rectangle { Layout.fillWidth: true; height: 1; color: Design.divider }

        StackLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            currentIndex: rightCol.dockSection

            PtyTerminalView {}
            SystemCockpitView {}
            FileManagerView { onSwitchToWaylandRequested: rightCol.dockSection = 5 }
            SketchStudioView { id: sketchView; onOpenBgImagePickerRequested: rightCol.openStudioImagePickerRequested() }
            NotesAndSyncView {}

            // [5] EINGEBETTETER WAYLAND-COMPOSITOR
            ColumnLayout {
                spacing: 6

                Flow {
                    visible: rightCol.surfaces.length > 0
                    Layout.fillWidth: true
                    spacing: 5
                    Repeater {
                        model: rightCol.surfaces
                        delegate: MxButton {
                            compact: true
                            activeState: index === rightCol.activeIndex
                            text: "🪟 " + (modelData.toplevel.title || modelData.toplevel.appId || "Wayland-App")
                            onClicked: rightCol.activeIndex = index
                        }
                    }
                }

                Rectangle {
                    id: waylandViewport
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    radius: Design.radiusCard
                    color: Design.surface
                    border.color: Design.border
                    border.width: 1
                    clip: true

                    MxCard {
                        visible: rightCol.surfaces.length === 0
                        anchors.centerIn: parent
                        width: Math.min(parent.width - 32, 420)
                        padding: 16
                        ColumnLayout {
                            width: parent.width; spacing: 8
                            Text {
                                Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter
                                text: "🪟 Eigener Wayland-Compositor (" + StageCtrl.waylandSocketName + ")"
                                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 14; font.weight: Font.Medium
                            }
                            Text {
                                Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.WordWrap
                                text: "Starte oben LibreOffice Writer, den Rechner oder doppelklicke im Dateimanager auf ein PDF — echte Linux-Programme laufen direkt als GPU-Textur in dieser Spalte!"
                                color: Design.textMuted; font.family: Design.fontSans; font.pixelSize: 11
                            }
                        }
                    }

                    Repeater {
                        model: rightCol.surfaces
                        delegate: ShellSurfaceItem {
                            anchors.fill: parent
                            visible: index === rightCol.activeIndex && !StageCtrl.kiLockRightColumn
                            shellSurface: modelData.xdgSurface
                            touchEventsEnabled: true
                            onSurfaceDestroyed: rightCol.removeSurface(modelData)
                            onWidthChanged: if (width > 64 && height > 64) modelData.toplevel.sendMaximized(Qt.size(width, height))
                            onHeightChanged: if (width > 64 && height > 64) modelData.toplevel.sendMaximized(Qt.size(width, height))
                            Component.onCompleted: {
                                if (waylandViewport.width > 64 && waylandViewport.height > 64)
                                    modelData.toplevel.sendMaximized(Qt.size(waylandViewport.width, waylandViewport.height));
                                forceActiveFocus();
                            }
                        }
                    }
                }
            }
        }
    }
}
