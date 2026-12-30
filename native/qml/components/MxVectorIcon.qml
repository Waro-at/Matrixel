import QtQuick
import "MxVectorPaths.js" as VecPaths

Canvas {
    id: vecCanvas
    property string shape: "cloud"
    property alias kind: vecCanvas.shape
    property color strokeColor: Design.accent
    property color fillColor: strokeColor
    property real lineWidth: Design.iconStrokeWidth
    property alias strokeWidth: vecCanvas.lineWidth
    readonly property string resolvedShapeName: VecPaths.mapTokenToShape(vecCanvas.shape)
    readonly property bool useCustomSvg: {
        void(Design.iconRevision); void(Design.activeId); void(Design.iconSetId); void(IconRegistry.iconSetVersion);
        return resolvedShapeName.length > 0 && Design.hasCustomSvgIcon(resolvedShapeName);
    }

    Image {
        anchors.fill: parent
        visible: vecCanvas.useCustomSvg
        source: {
            void(Design.iconRevision); void(Design.activeId); void(Design.iconSetId); void(IconRegistry.iconSetVersion); void(MxHardware.tierIndex);
            return vecCanvas.useCustomSvg ? Design.customSvgIconUrl(vecCanvas.resolvedShapeName, vecCanvas.strokeColor) : "";
        }
        sourceSize.width: Math.max(12, Math.round(vecCanvas.width * (MxHardware.enableHiDpiPatterns ? 2 : 1)))
        sourceSize.height: Math.max(12, Math.round(vecCanvas.height * (MxHardware.enableHiDpiPatterns ? 2 : 1)))
        smooth: Design.iconSetId !== "retro-pixel"
    }

    implicitWidth: 23
    implicitHeight: 23
    antialiasing: true

    onShapeChanged: requestPaint()
    onStrokeColorChanged: requestPaint()
    onFillColorChanged: requestPaint()
    onLineWidthChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    onPaint: {
        var ctx = getContext("2d");
        ctx.reset();
        if (vecCanvas.useCustomSvg) return;
        var w = width;
        var h = height;
        if (w <= 2 || h <= 2) return;

        ctx.strokeStyle = strokeColor;
        ctx.fillStyle = fillColor;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        var effShape = vecCanvas.resolvedShapeName.length > 0 ? vecCanvas.resolvedShapeName : shape;
        if (VecPaths.paintExtraShape(ctx, effShape, w, h)) return;
        if (effShape === "pen" || shape === "edit") {
            ctx.beginPath();
            ctx.moveTo(w * 0.68, h * 0.16); ctx.lineTo(w * 0.84, h * 0.32);
            ctx.lineTo(w * 0.34, h * 0.82); ctx.lineTo(w * 0.16, h * 0.84);
            ctx.lineTo(w * 0.18, h * 0.66); ctx.closePath(); ctx.stroke();
            return;
        }
        if (effShape === "marker") {
            ctx.beginPath();
            ctx.moveTo(w * 0.62, h * 0.16); ctx.lineTo(w * 0.84, h * 0.38);
            ctx.lineTo(w * 0.44, h * 0.78); ctx.lineTo(w * 0.22, h * 0.56);
            ctx.closePath(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(w * 0.16, h * 0.84); ctx.lineTo(w * 0.36, h * 0.84); ctx.stroke();
            return;
        }
        if (effShape === "line") {
            ctx.beginPath(); ctx.moveTo(w * 0.18, h * 0.82); ctx.lineTo(w * 0.82, h * 0.18); ctx.stroke();
            return;
        }
        if (effShape === "arrow") {
            ctx.beginPath();
            ctx.moveTo(w * 0.20, h * 0.80); ctx.lineTo(w * 0.80, h * 0.20);
            ctx.moveTo(w * 0.46, h * 0.20); ctx.lineTo(w * 0.80, h * 0.20); ctx.lineTo(w * 0.80, h * 0.54);
            ctx.stroke();
            return;
        }
        if (effShape === "rect") {
            ctx.strokeRect(w * 0.16, h * 0.24, w * 0.68, h * 0.52);
            return;
        }
        if (effShape === "circle") {
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, Math.min(w, h) * 0.34, 0, Math.PI * 2); ctx.stroke();
            return;
        }
        if (effShape === "eraser") {
            ctx.beginPath();
            ctx.moveTo(w * 0.46, h * 0.20); ctx.lineTo(w * 0.82, h * 0.56);
            ctx.lineTo(w * 0.54, h * 0.82); ctx.lineTo(w * 0.20, h * 0.82);
            ctx.lineTo(w * 0.16, h * 0.62); ctx.closePath(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(w * 0.50, h * 0.82); ctx.lineTo(w * 0.84, h * 0.82); ctx.stroke();
            return;
        }
        if (effShape === "folder") {
            ctx.beginPath();
            ctx.moveTo(w * 0.14, h * 0.26); ctx.lineTo(w * 0.40, h * 0.26);
            ctx.lineTo(w * 0.48, h * 0.36); ctx.lineTo(w * 0.86, h * 0.36);
            ctx.lineTo(w * 0.86, h * 0.78); ctx.lineTo(w * 0.14, h * 0.78);
            ctx.closePath(); ctx.stroke();
            return;
        }
        if (effShape === "book") {
            ctx.strokeRect(w * 0.16, h * 0.20, w * 0.34, h * 0.60);
            ctx.strokeRect(w * 0.50, h * 0.20, w * 0.34, h * 0.60);
            return;
        }
        if (effShape === "gallery" || shape === "image") {
            ctx.strokeRect(w * 0.14, h * 0.20, w * 0.72, h * 0.60);
            ctx.beginPath(); ctx.arc(w * 0.34, h * 0.38, Math.min(w, h) * 0.07, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(w * 0.18, h * 0.76); ctx.lineTo(w * 0.44, h * 0.50);
            ctx.lineTo(w * 0.60, h * 0.64); ctx.lineTo(w * 0.72, h * 0.52); ctx.lineTo(w * 0.84, h * 0.76);
            ctx.stroke();
            return;
        }
        if (effShape === "zenExpand") {
            ctx.beginPath();
            ctx.moveTo(w * 0.16, h * 0.38); ctx.lineTo(w * 0.16, h * 0.16); ctx.lineTo(w * 0.38, h * 0.16);
            ctx.moveTo(w * 0.62, h * 0.16); ctx.lineTo(w * 0.84, h * 0.16); ctx.lineTo(w * 0.84, h * 0.38);
            ctx.moveTo(w * 0.84, h * 0.62); ctx.lineTo(w * 0.84, h * 0.84); ctx.lineTo(w * 0.62, h * 0.84);
            ctx.moveTo(w * 0.38, h * 0.84); ctx.lineTo(w * 0.16, h * 0.84); ctx.lineTo(w * 0.16, h * 0.62);
            ctx.stroke();
            return;
        }
        if (effShape === "zenCollapse") {
            ctx.beginPath();
            ctx.moveTo(w * 0.16, h * 0.36); ctx.lineTo(w * 0.36, h * 0.36); ctx.lineTo(w * 0.36, h * 0.16);
            ctx.moveTo(w * 0.84, h * 0.36); ctx.lineTo(w * 0.64, h * 0.36); ctx.lineTo(w * 0.64, h * 0.16);
            ctx.moveTo(w * 0.84, h * 0.64); ctx.lineTo(w * 0.64, h * 0.64); ctx.lineTo(w * 0.64, h * 0.84);
            ctx.moveTo(w * 0.16, h * 0.64); ctx.lineTo(w * 0.36, h * 0.64); ctx.lineTo(w * 0.36, h * 0.84);
            ctx.stroke();
            return;
        }
        if (effShape === "undo") {
            ctx.beginPath();
            ctx.moveTo(w * 0.42, h * 0.24); ctx.lineTo(w * 0.18, h * 0.44); ctx.lineTo(w * 0.42, h * 0.64);
            ctx.moveTo(w * 0.20, h * 0.44); ctx.bezierCurveTo(w * 0.64, h * 0.40, w * 0.82, h * 0.56, w * 0.76, h * 0.80);
            ctx.stroke();
            return;
        }
        if (effShape === "help") {
            ctx.beginPath();
            ctx.arc(w * 0.50, h * 0.50, Math.min(w, h) * 0.38, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath();
            ctx.arc(w * 0.50, h * 0.40, Math.min(w, h) * 0.12, Math.PI * 1.1, Math.PI * 0.25, false);
            ctx.lineTo(w * 0.50, h * 0.57); ctx.stroke();
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.70, 1.4, 0, Math.PI * 2); ctx.fill();
            return;
        }
        if (effShape === "dots" || shape === "more" || shape === "winMore") {
            var dr = Math.max(1.25, Math.min(w, h) * 0.085);
            ctx.beginPath();
            ctx.arc(w * 0.24, h * 0.50, dr, 0, Math.PI * 2);
            ctx.arc(w * 0.50, h * 0.50, dr, 0, Math.PI * 2);
            ctx.arc(w * 0.76, h * 0.50, dr, 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        if (effShape === "matrixelOwl") {
            ctx.beginPath();
            ctx.moveTo(w * 0.22, h * 0.34); ctx.lineTo(w * 0.15, h * 0.12); ctx.lineTo(w * 0.38, h * 0.24);
            ctx.quadraticCurveTo(w * 0.50, h * 0.20, w * 0.62, h * 0.24);
            ctx.lineTo(w * 0.85, h * 0.12); ctx.lineTo(w * 0.78, h * 0.34);
            ctx.bezierCurveTo(w * 0.88, h * 0.55, w * 0.78, h * 0.85, w * 0.50, h * 0.89);
            ctx.bezierCurveTo(w * 0.22, h * 0.85, w * 0.12, h * 0.55, w * 0.22, h * 0.34);
            ctx.closePath(); ctx.stroke();
            var er = Math.min(w, h) * 0.13;
            ctx.beginPath(); ctx.arc(w * 0.37, h * 0.48, er, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(w * 0.63, h * 0.48, er, 0, Math.PI * 2); ctx.stroke();
            var pr = Math.max(1.1, Math.min(w, h) * 0.055);
            ctx.beginPath();
            ctx.arc(w * 0.37, h * 0.48, pr, 0, Math.PI * 2);
            ctx.arc(w * 0.63, h * 0.48, pr, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(w * 0.45, h * 0.58); ctx.lineTo(w * 0.50, h * 0.69); ctx.lineTo(w * 0.55, h * 0.58);
            ctx.closePath(); ctx.fill();
            return;
        }
        if (effShape === "winFoldLeft") {
            ctx.beginPath();
            ctx.moveTo(w * 0.20, h * 0.22); ctx.lineTo(w * 0.20, h * 0.78);
            ctx.moveTo(w * 0.82, h * 0.50); ctx.lineTo(w * 0.32, h * 0.50);
            ctx.moveTo(w * 0.52, h * 0.28); ctx.lineTo(w * 0.30, h * 0.50); ctx.lineTo(w * 0.52, h * 0.72);
            ctx.stroke();
            return;
        }
        if (effShape === "winFoldRight") {
            ctx.beginPath();
            ctx.moveTo(w * 0.80, h * 0.22); ctx.lineTo(w * 0.80, h * 0.78);
            ctx.moveTo(w * 0.18, h * 0.50); ctx.lineTo(w * 0.68, h * 0.50);
            ctx.moveTo(w * 0.48, h * 0.28); ctx.lineTo(w * 0.70, h * 0.50); ctx.lineTo(w * 0.48, h * 0.72);
            ctx.stroke();
            return;
        }
        if (effShape === "winClone") {
            ctx.strokeRect(w * 0.18, h * 0.30, w * 0.46, h * 0.48);
            ctx.beginPath();
            ctx.moveTo(w * 0.38, h * 0.20);
            ctx.lineTo(w * 0.80, h * 0.20);
            ctx.lineTo(w * 0.80, h * 0.64);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(w * 0.41, h * 0.44); ctx.lineTo(w * 0.41, h * 0.64);
            ctx.moveTo(w * 0.31, h * 0.54); ctx.lineTo(w * 0.51, h * 0.54);
            ctx.stroke();
            return;
        }
        if (effShape === "winAi") {
            ctx.beginPath();
            ctx.moveTo(w * 0.18, h * 0.22);
            ctx.lineTo(w * 0.82, h * 0.22);
            ctx.lineTo(w * 0.82, h * 0.66);
            ctx.lineTo(w * 0.44, h * 0.66);
            ctx.lineTo(w * 0.24, h * 0.84);
            ctx.lineTo(w * 0.28, h * 0.66);
            ctx.lineTo(w * 0.18, h * 0.66);
            ctx.closePath();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(w * 0.50, h * 0.44, Math.max(1.2, w * 0.08), 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        if (effShape === "winDockLeft") {
            ctx.strokeRect(w * 0.15, h * 0.18, w * 0.70, h * 0.64);
            ctx.fillRect(w * 0.15, h * 0.18, w * 0.26, h * 0.64);
            return;
        }
        if (effShape === "winDockRight") {
            ctx.strokeRect(w * 0.15, h * 0.18, w * 0.70, h * 0.64);
            ctx.fillRect(w * 0.59, h * 0.18, w * 0.26, h * 0.64);
            return;
        }
        if (effShape === "winDockGrid") {
            ctx.strokeRect(w * 0.15, h * 0.18, w * 0.30, h * 0.28);
            ctx.strokeRect(w * 0.55, h * 0.18, w * 0.30, h * 0.28);
            ctx.strokeRect(w * 0.15, h * 0.54, w * 0.30, h * 0.28);
            ctx.strokeRect(w * 0.55, h * 0.54, w * 0.30, h * 0.28);
            return;
        }
        if (effShape === "winMaximize") {
            ctx.beginPath();
            ctx.moveTo(w * 0.18, h * 0.40); ctx.lineTo(w * 0.18, h * 0.18); ctx.lineTo(w * 0.40, h * 0.18);
            ctx.moveTo(w * 0.60, h * 0.18); ctx.lineTo(w * 0.82, h * 0.18); ctx.lineTo(w * 0.82, h * 0.40);
            ctx.moveTo(w * 0.82, h * 0.60); ctx.lineTo(w * 0.82, h * 0.82); ctx.lineTo(w * 0.60, h * 0.82);
            ctx.moveTo(w * 0.40, h * 0.82); ctx.lineTo(w * 0.18, h * 0.82); ctx.lineTo(w * 0.18, h * 0.60);
            ctx.stroke();
            return;
        }
        if (effShape === "winFold" || shape === "chevronDown") {
            ctx.beginPath();
            ctx.moveTo(w * 0.22, h * 0.34);
            ctx.lineTo(w * 0.50, h * 0.62);
            ctx.lineTo(w * 0.78, h * 0.34);
            ctx.stroke();
            if (effShape === "winFold") {
                ctx.beginPath();
                ctx.moveTo(w * 0.22, h * 0.78);
                ctx.lineTo(w * 0.78, h * 0.78);
                ctx.stroke();
            }
            return;
        }
        if (effShape === "winClose") {
            ctx.beginPath();
            ctx.moveTo(w * 0.25, h * 0.25); ctx.lineTo(w * 0.75, h * 0.75);
            ctx.moveTo(w * 0.75, h * 0.25); ctx.lineTo(w * 0.25, h * 0.75);
            ctx.stroke();
            return;
        }
        if (effShape === "winMore") {
            var rDot = Math.max(1.2, w * 0.08);
            ctx.beginPath();
            ctx.arc(w * 0.24, h * 0.50, rDot, 0, Math.PI * 2);
            ctx.arc(w * 0.50, h * 0.50, rDot, 0, Math.PI * 2);
            ctx.arc(w * 0.76, h * 0.50, rDot, 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        if (effShape === "chevronUp") {
            ctx.beginPath();
            ctx.moveTo(w * 0.24, h * 0.64);
            ctx.lineTo(w * 0.50, h * 0.38);
            ctx.lineTo(w * 0.76, h * 0.64);
            ctx.stroke();
            return;
        }
        if (effShape === "house" || shape === "home" || shape === "localAi" || shape === "homeWarm") {
            ctx.beginPath();
            ctx.moveTo(w * 0.13, h * 0.48);
            ctx.lineTo(w * 0.50, h * 0.15);
            ctx.lineTo(w * 0.87, h * 0.48);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(w * 0.24, h * 0.44);
            ctx.lineTo(w * 0.24, h * 0.84);
            ctx.lineTo(w * 0.76, h * 0.84);
            ctx.lineTo(w * 0.76, h * 0.44);
            ctx.stroke();
            if (effShape === "localAi" || shape === "homeWarm") {
                ctx.beginPath();
                ctx.arc(w * 0.50, h * 0.62, Math.max(1.3, w * 0.09), 0, Math.PI * 2);
                ctx.fill();
            }
            return;
        }
        if (effShape === "noAi" || shape === "ban") {
            var r = Math.min(w, h) * 0.35;
            ctx.beginPath();
            ctx.arc(w * 0.50, h * 0.50, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(w * 0.50 - r * 0.68, h * 0.50 + r * 0.68);
            ctx.lineTo(w * 0.50 + r * 0.68, h * 0.50 - r * 0.68);
            ctx.stroke();
            return;
        }
        if (effShape === "pin") {
            ctx.beginPath();
            ctx.moveTo(w * 0.50, h * 0.14);
            ctx.lineTo(w * 0.82, h * 0.46);
            ctx.lineTo(w * 0.50, h * 0.78);
            ctx.lineTo(w * 0.18, h * 0.46);
            ctx.closePath();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(w * 0.50, h * 0.46, Math.max(1.1, w * 0.08), 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        if (effShape === "star" || shape === "starFilled") {
            var cx = w * 0.50, cy = h * 0.52;
            var outerR = Math.min(w, h) * 0.40;
            var innerR = outerR * 0.42;
            ctx.beginPath();
            for (var i = 0; i < 10; ++i) {
                var ang = -Math.PI * 0.5 + i * Math.PI / 5.0;
                var rad = (i % 2 === 0) ? outerR : innerR;
                var px = cx + Math.cos(ang) * rad;
                var py = cy + Math.sin(ang) * rad;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            if (effShape === "starFilled") ctx.fill();
            ctx.stroke();
            return;
        }
        if (effShape === "backpack") {
            ctx.beginPath();
            ctx.moveTo(w * 0.36, h * 0.24);
            ctx.bezierCurveTo(w * 0.36, h * 0.10, w * 0.64, h * 0.10, w * 0.64, h * 0.24);
            ctx.stroke();
            ctx.strokeRect(w * 0.22, h * 0.24, w * 0.56, h * 0.62);
            ctx.beginPath();
            ctx.moveTo(w * 0.22, h * 0.46);
            ctx.lineTo(w * 0.78, h * 0.46);
            ctx.moveTo(w * 0.50, h * 0.42);
            ctx.lineTo(w * 0.50, h * 0.56);
            ctx.stroke();
            return;
        }
        if (effShape === "spark" || shape === "diamond" || shape === "inherit") {
            var sx = w * 0.50, sy = h * 0.50, so = Math.min(w, h) * 0.38, si = so * 0.34;
            ctx.beginPath();
            ctx.moveTo(sx, sy - so);
            ctx.lineTo(sx + si, sy - si);
            ctx.lineTo(sx + so, sy);
            ctx.lineTo(sx + si, sy + si);
            ctx.lineTo(sx, sy + so);
            ctx.lineTo(sx - si, sy + si);
            ctx.lineTo(sx - so, sy);
            ctx.lineTo(sx - si, sy - si);
            ctx.closePath();
            ctx.stroke();
            return;
        }

        ctx.beginPath();
        ctx.moveTo(w * 0.26, h * 0.76);
        ctx.lineTo(w * 0.74, h * 0.76);
        ctx.bezierCurveTo(w * 0.91, h * 0.76, w * 0.93, h * 0.50, w * 0.77, h * 0.46);
        ctx.bezierCurveTo(w * 0.75, h * 0.22, w * 0.43, h * 0.19, w * 0.36, h * 0.39);
        ctx.bezierCurveTo(w * 0.13, h * 0.39, w * 0.10, h * 0.76, w * 0.26, h * 0.76);
        ctx.stroke();
    }
}
