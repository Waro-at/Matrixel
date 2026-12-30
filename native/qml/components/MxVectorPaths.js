
.pragma library

var EMOJI_MAP = {
    "🎨": "palette", "🖼️": "image", "📷": "camera", "📸": "camera", "🎬": "film",
    "✏️": "pen", "✒️": "pen", "🖊️": "pen", "🖍️": "pen", "📝": "edit", "✎": "edit",
    "🧽": "eraser", "🧹": "eraser", "📏": "line", "↗": "arrowUpRight", "▭": "rect", "⬜": "rect", "◯": "circle",
    "🗂️": "folder", "📁": "folder", "📂": "folder", "🏠": "house", "⬆️": "arrowUp", "↑": "arrowUp", "↓": "arrowDown",
    "💾": "save", "🗑️": "trash", "📎": "paperclip", "📌": "pin", "🔗": "link",
    "🔍": "search", "🧭": "compass", "⚙️": "settings", "🎛️": "sliders", "🌿": "leaf",
    "🧠": "brain", "📖": "bookOpen", "📕": "book", "📘": "manualBook", "📚": "library", "🗄️": "archive", "❓": "help", "?": "help",
    "🎤": "mic", "🎙️": "mic", "🔊": "volume", "🔇": "volumeOff", "😊": "smile",
    "🌐": "globe", "⚡": "bolt", "✨": "sparkles", "🪄": "sparkles",
    "🛡️": "shield", "🔒": "lock", "🔓": "unlock", "💻": "terminal", ">_": "terminal",
    "✅": "checkSquare", "✓": "check", "✔": "check", "✕": "close", "✖": "close",
    "＋": "plus", "+": "plus", "➕": "plus", "🔄": "refresh", "↺": "undo", "⏪": "undo",
    "📋": "copy", "🖨️": "printer", "📄": "file", "⬇️": "download", "📥": "download", "📤": "share", "⇥": "arrowEnd",
    "✂️": "scissors", "✂": "scissors", "❝": "quote", "💬": "quote", "🔀": "branch",
    "📅": "calendar", "🎻": "music", "👑": "crown", "🦉": "matrixelOwl", "⏹": "stop", "⏹️": "stop", "✍️": "spellcheck", "✍": "spellcheck", "⋮": "dots", "🤖": "winAi", "💭": "brain",
    "☰": "list", "⊞": "grid", "▤": "columns", "⌨": "terminal", "👁️": "eye"
};

function mapTokenToShape(tok) {
    if (!tok) return "";
    var t = String(tok).trim();
    if (EMOJI_MAP[t]) return EMOJI_MAP[t];
    // Bekannte direkte Vektor-Namen durchlassen
    if (/^[a-zA-Z][a-zA-Z0-9_]+$/.test(t) && t.length > 2) return t;
    return "";
}

function splitLeadingEmoji(label) {
    if (!label) return { shape: "", cleanText: "" };
    var s = String(label).trim();
    if (EMOJI_MAP[s]) return { shape: EMOJI_MAP[s], cleanText: "" };
    var keys = Object.keys(EMOJI_MAP);
    for (var i = 0; i < keys.length; ++i) {
        var k = keys[i];
        if (k.length >= 1 && s.indexOf(k + " ") === 0) {
            return { shape: EMOJI_MAP[k], cleanText: s.substring(k.length + 1).trim() };
        }
    }
    return { shape: "", cleanText: label };
}

function paintExtraShape(ctx, shape, w, h) {
    if (shape === "pen" || shape === "edit") {
        ctx.beginPath();
        ctx.moveTo(w * 0.68, h * 0.16); ctx.lineTo(w * 0.84, h * 0.32);
        ctx.lineTo(w * 0.34, h * 0.82); ctx.lineTo(w * 0.16, h * 0.84);
        ctx.lineTo(w * 0.18, h * 0.66); ctx.closePath(); ctx.stroke();
        return true;
    }
    if (shape === "eraser") {
        ctx.beginPath();
        ctx.moveTo(w * 0.56, h * 0.20); ctx.lineTo(w * 0.84, h * 0.48);
        ctx.lineTo(w * 0.46, h * 0.82); ctx.lineTo(w * 0.18, h * 0.62);
        ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.82); ctx.lineTo(w * 0.84, h * 0.82); ctx.stroke();
        return true;
    }
    if (shape === "rect") {
        ctx.strokeRect(w * 0.16, h * 0.22, w * 0.68, h * 0.56);
        return true;
    }
    if (shape === "circle") {
        ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, Math.min(w, h) * 0.33, 0, Math.PI * 2); ctx.stroke();
        return true;
    }
    if (shape === "line") {
        ctx.beginPath(); ctx.moveTo(w * 0.18, h * 0.80); ctx.lineTo(w * 0.82, h * 0.20); ctx.stroke();
        return true;
    }
    if (shape === "arrowUpRight") {
        ctx.beginPath();
        ctx.moveTo(w * 0.22, h * 0.78); ctx.lineTo(w * 0.78, h * 0.22);
        ctx.moveTo(w * 0.42, h * 0.22); ctx.lineTo(w * 0.78, h * 0.22); ctx.lineTo(w * 0.78, h * 0.58);
        ctx.stroke();
        return true;
    }
    if (shape === "folder") {
        ctx.beginPath();
        ctx.moveTo(w * 0.14, h * 0.26); ctx.lineTo(w * 0.40, h * 0.26); ctx.lineTo(w * 0.48, h * 0.36);
        ctx.lineTo(w * 0.86, h * 0.36); ctx.lineTo(w * 0.86, h * 0.78); ctx.lineTo(w * 0.14, h * 0.78);
        ctx.closePath(); ctx.stroke();
        return true;
    }
    if (shape === "save") {
        ctx.strokeRect(w * 0.18, h * 0.18, w * 0.64, h * 0.64);
        ctx.strokeRect(w * 0.32, h * 0.18, w * 0.36, h * 0.24);
        ctx.strokeRect(w * 0.28, h * 0.54, w * 0.44, h * 0.28);
        return true;
    }
    if (shape === "trash") {
        ctx.beginPath();
        ctx.moveTo(w * 0.18, h * 0.28); ctx.lineTo(w * 0.82, h * 0.28);
        ctx.moveTo(w * 0.38, h * 0.28); ctx.lineTo(w * 0.38, h * 0.18); ctx.lineTo(w * 0.62, h * 0.18); ctx.lineTo(w * 0.62, h * 0.28);
        ctx.moveTo(w * 0.26, h * 0.28); ctx.lineTo(w * 0.30, h * 0.82); ctx.lineTo(w * 0.70, h * 0.82); ctx.lineTo(w * 0.74, h * 0.28);
        ctx.stroke();
        return true;
    }
    if (shape === "paperclip") {
        ctx.beginPath();
        ctx.moveTo(w * 0.68, h * 0.34); ctx.lineTo(w * 0.38, h * 0.64);
        ctx.arc(w * 0.46, h * 0.72, w * 0.11, Math.PI * 1.25, Math.PI * 0.25, true);
        ctx.lineTo(w * 0.78, h * 0.40);
        ctx.arc(w * 0.64, h * 0.26, w * 0.19, Math.PI * 0.25, Math.PI * 1.25, true);
        ctx.lineTo(w * 0.24, h * 0.66);
        ctx.stroke();
        return true;
    }
    if (shape === "pin") {
        ctx.beginPath();
        ctx.moveTo(w * 0.34, h * 0.20); ctx.lineTo(w * 0.66, h * 0.20);
        ctx.lineTo(w * 0.60, h * 0.50); ctx.lineTo(w * 0.74, h * 0.62);
        ctx.lineTo(w * 0.26, h * 0.62); ctx.lineTo(w * 0.40, h * 0.50); ctx.closePath();
        ctx.moveTo(w * 0.50, h * 0.62); ctx.lineTo(w * 0.50, h * 0.86);
        ctx.stroke();
        return true;
    }
    if (shape === "search") {
        ctx.beginPath(); ctx.arc(w * 0.44, h * 0.44, w * 0.24, 0, Math.PI * 2);
        ctx.moveTo(w * 0.62, h * 0.62); ctx.lineTo(w * 0.82, h * 0.82); ctx.stroke();
        return true;
    }
    if (shape === "compass") {
        ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, w * 0.34, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(w * 0.64, h * 0.36); ctx.lineTo(w * 0.55, h * 0.55);
        ctx.lineTo(w * 0.36, h * 0.64); ctx.lineTo(w * 0.45, h * 0.45); ctx.closePath(); ctx.stroke();
        return true;
    }
    if (shape === "settings" || shape === "sliders") {
        ctx.beginPath();
        ctx.moveTo(w * 0.18, h * 0.30); ctx.lineTo(w * 0.82, h * 0.30);
        ctx.moveTo(w * 0.18, h * 0.52); ctx.lineTo(w * 0.82, h * 0.52);
        ctx.moveTo(w * 0.18, h * 0.74); ctx.lineTo(w * 0.82, h * 0.74);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(w * 0.36, h * 0.30, w * 0.08, 0, Math.PI * 2);
        ctx.arc(w * 0.64, h * 0.52, w * 0.08, 0, Math.PI * 2);
        ctx.arc(w * 0.44, h * 0.74, w * 0.08, 0, Math.PI * 2);
        ctx.fill();
        return true;
    }
    if (shape === "palette" || shape === "image" || shape === "camera" || shape === "film") {
        if (shape === "palette") {
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, w * 0.35, 0, Math.PI * 1.75);
            ctx.quadraticCurveTo(w * 0.58, h * 0.60, w * 0.52, h * 0.78); ctx.closePath(); ctx.stroke();
            ctx.beginPath();
            ctx.arc(w * 0.36, h * 0.40, w * 0.05, 0, Math.PI * 2);
            ctx.arc(w * 0.52, h * 0.33, w * 0.05, 0, Math.PI * 2);
            ctx.arc(w * 0.66, h * 0.44, w * 0.05, 0, Math.PI * 2);
            ctx.fill();
            return true;
        }
        ctx.strokeRect(w * 0.15, h * 0.22, w * 0.70, h * 0.56);
        if (shape === "camera") {
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.52, w * 0.15, 0, Math.PI * 2); ctx.stroke();
        } else {
            ctx.beginPath();
            ctx.moveTo(w * 0.18, h * 0.70); ctx.lineTo(w * 0.40, h * 0.48);
            ctx.lineTo(w * 0.56, h * 0.62); ctx.lineTo(w * 0.68, h * 0.50); ctx.lineTo(w * 0.82, h * 0.70);
            ctx.stroke();
        }
        return true;
    }
    if (shape === "bookOpen" || shape === "archive" || shape === "help" || shape === "brain") {
        if (shape === "bookOpen") {
            ctx.beginPath();
            ctx.moveTo(w * 0.50, h * 0.26); ctx.quadraticCurveTo(w * 0.32, h * 0.20, w * 0.14, h * 0.26);
            ctx.lineTo(w * 0.14, h * 0.76); ctx.quadraticCurveTo(w * 0.32, h * 0.70, w * 0.50, h * 0.76);
            ctx.quadraticCurveTo(w * 0.68, h * 0.70, w * 0.86, h * 0.76);
            ctx.lineTo(w * 0.86, h * 0.26); ctx.quadraticCurveTo(w * 0.68, h * 0.20, w * 0.50, h * 0.26);
            ctx.moveTo(w * 0.50, h * 0.26); ctx.lineTo(w * 0.50, h * 0.76);
            ctx.stroke();
            return true;
        }
        if (shape === "archive") {
            ctx.strokeRect(w * 0.14, h * 0.20, w * 0.72, h * 0.18);
            ctx.strokeRect(w * 0.20, h * 0.38, w * 0.60, h * 0.42);
            ctx.beginPath(); ctx.moveTo(w * 0.40, h * 0.54); ctx.lineTo(w * 0.60, h * 0.54); ctx.stroke();
            return true;
        }
        if (shape === "help") {
            ctx.beginPath();
            ctx.moveTo(w * 0.31, h * 0.34);
            ctx.bezierCurveTo(w * 0.31, h * 0.19, w * 0.42, h * 0.14, w * 0.52, h * 0.14);
            ctx.bezierCurveTo(w * 0.64, h * 0.14, w * 0.72, h * 0.22, w * 0.72, h * 0.33);
            ctx.bezierCurveTo(w * 0.72, h * 0.45, w * 0.58, h * 0.50, w * 0.53, h * 0.56);
            ctx.quadraticCurveTo(w * 0.50, h * 0.60, w * 0.50, h * 0.66);
            ctx.stroke();
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.82, Math.max(1.6, w * 0.06), 0, Math.PI * 2); ctx.fill();
            return true;
        }
        // Linke Gehirnhälfte
        ctx.beginPath();
        ctx.moveTo(w * 0.48, h * 0.22);
        ctx.bezierCurveTo(w * 0.24, h * 0.18, w * 0.14, h * 0.38, w * 0.22, h * 0.52);
        ctx.bezierCurveTo(w * 0.14, h * 0.66, w * 0.26, h * 0.84, w * 0.48, h * 0.80);
        ctx.closePath();
        ctx.stroke();
        // Rechte Gehirnhälfte
        ctx.beginPath();
        ctx.moveTo(w * 0.52, h * 0.22);
        ctx.bezierCurveTo(w * 0.76, h * 0.18, w * 0.86, h * 0.38, w * 0.78, h * 0.52);
        ctx.bezierCurveTo(w * 0.86, h * 0.66, w * 0.74, h * 0.84, w * 0.52, h * 0.80);
        ctx.closePath();
        ctx.stroke();
        return true;
    }
    if (shape === "mic" || shape === "volume" || shape === "volumeOff" || shape === "smile") {
        if (shape === "mic") {
            ctx.strokeRect(w * 0.38, h * 0.16, w * 0.24, h * 0.38);
            ctx.beginPath();
            ctx.arc(w * 0.50, h * 0.46, w * 0.24, 0, Math.PI);
            ctx.moveTo(w * 0.50, h * 0.70); ctx.lineTo(w * 0.50, h * 0.86);
            ctx.moveTo(w * 0.34, h * 0.86); ctx.lineTo(w * 0.66, h * 0.86);
            ctx.stroke();
            return true;
        }
        if (shape === "smile") {
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, w * 0.34, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.52, w * 0.16, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
            ctx.beginPath(); ctx.arc(w * 0.39, h * 0.42, 1.3, 0, Math.PI * 2); ctx.arc(w * 0.61, h * 0.42, 1.3, 0, Math.PI * 2); ctx.fill();
            return true;
        }
        ctx.beginPath();
        ctx.moveTo(w * 0.18, h * 0.40); ctx.lineTo(w * 0.34, h * 0.40); ctx.lineTo(w * 0.54, h * 0.24);
        ctx.lineTo(w * 0.54, h * 0.76); ctx.lineTo(w * 0.34, h * 0.60); ctx.lineTo(w * 0.18, h * 0.60); ctx.closePath();
        ctx.stroke();
        if (shape === "volumeOff") {
            ctx.beginPath();
            ctx.moveTo(w * 0.66, h * 0.38); ctx.lineTo(w * 0.84, h * 0.62);
            ctx.moveTo(w * 0.84, h * 0.38); ctx.lineTo(w * 0.66, h * 0.62);
            ctx.stroke();
        } else {
            ctx.beginPath(); ctx.arc(w * 0.58, h * 0.50, w * 0.18, -0.7, 0.7); ctx.stroke();
        }
        return true;
    }
    if (shape === "globe" || shape === "bolt" || shape === "sparkles" || shape === "leaf" || shape === "crown") {
        if (shape === "globe") {
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, w * 0.34, 0, Math.PI * 2);
            ctx.moveTo(w * 0.16, h * 0.50); ctx.lineTo(w * 0.84, h * 0.50);
            ctx.ellipse(w * 0.34, h * 0.16, w * 0.32, h * 0.68);
            ctx.stroke();
            return true;
        }
        if (shape === "bolt") {
            ctx.beginPath();
            ctx.moveTo(w * 0.56, h * 0.14); ctx.lineTo(w * 0.26, h * 0.54); ctx.lineTo(w * 0.50, h * 0.54);
            ctx.lineTo(w * 0.44, h * 0.86); ctx.lineTo(w * 0.74, h * 0.46); ctx.lineTo(w * 0.50, h * 0.46);
            ctx.closePath(); ctx.stroke();
            return true;
        }
        if (shape === "sparkles" || shape === "crown") {
            ctx.beginPath();
            ctx.moveTo(w * 0.50, h * 0.14); ctx.lineTo(w * 0.58, h * 0.42); ctx.lineTo(w * 0.86, h * 0.50);
            ctx.lineTo(w * 0.58, h * 0.58); ctx.lineTo(w * 0.50, h * 0.86); ctx.lineTo(w * 0.42, h * 0.58);
            ctx.lineTo(w * 0.14, h * 0.50); ctx.lineTo(w * 0.42, h * 0.42); ctx.closePath(); ctx.stroke();
            return true;
        }
        ctx.beginPath();
        ctx.moveTo(w * 0.22, h * 0.78);
        ctx.quadraticCurveTo(w * 0.22, h * 0.22, w * 0.78, h * 0.22);
        ctx.quadraticCurveTo(w * 0.78, h * 0.78, w * 0.22, h * 0.78);
        ctx.moveTo(w * 0.22, h * 0.78); ctx.lineTo(w * 0.62, h * 0.38);
        ctx.stroke();
        return true;
    }
    if (shape === "lock" || shape === "unlock" || shape === "shield" || shape === "terminal") {
        if (shape === "terminal") {
            ctx.strokeRect(w * 0.14, h * 0.20, w * 0.72, h * 0.60);
            ctx.beginPath();
            ctx.moveTo(w * 0.28, h * 0.38); ctx.lineTo(w * 0.42, h * 0.50); ctx.lineTo(w * 0.28, h * 0.62);
            ctx.moveTo(w * 0.48, h * 0.62); ctx.lineTo(w * 0.68, h * 0.62);
            ctx.stroke();
            return true;
        }
        if (shape === "shield") {
            ctx.beginPath();
            ctx.moveTo(w * 0.50, h * 0.16); ctx.lineTo(w * 0.80, h * 0.28); ctx.lineTo(w * 0.80, h * 0.52);
            ctx.quadraticCurveTo(w * 0.80, h * 0.76, w * 0.50, h * 0.86);
            ctx.quadraticCurveTo(w * 0.20, h * 0.76, w * 0.20, h * 0.52);
            ctx.lineTo(w * 0.20, h * 0.28); ctx.closePath(); ctx.stroke();
            return true;
        }
        ctx.strokeRect(w * 0.24, h * 0.46, w * 0.52, h * 0.38);
        ctx.beginPath();
        if (shape === "unlock") {
            ctx.arc(w * 0.50, h * 0.34, w * 0.16, Math.PI, Math.PI * 1.85);
        } else {
            ctx.arc(w * 0.50, h * 0.36, w * 0.16, Math.PI, 0);
            ctx.lineTo(w * 0.66, h * 0.46); ctx.moveTo(w * 0.34, h * 0.36); ctx.lineTo(w * 0.34, h * 0.46);
        }
        ctx.stroke();
        return true;
    }
    if (shape === "plus" || shape === "check" || shape === "checkSquare" || shape === "close" || shape === "refresh" || shape === "undo") {
        if (shape === "plus") {
            ctx.beginPath();
            ctx.moveTo(w * 0.50, h * 0.20); ctx.lineTo(w * 0.50, h * 0.80);
            ctx.moveTo(w * 0.20, h * 0.50); ctx.lineTo(w * 0.80, h * 0.50);
            ctx.stroke();
            return true;
        }
        if (shape === "check" || shape === "checkSquare") {
            if (shape === "checkSquare") ctx.strokeRect(w * 0.16, h * 0.16, w * 0.68, h * 0.68);
            ctx.beginPath();
            ctx.moveTo(w * 0.26, h * 0.52); ctx.lineTo(w * 0.44, h * 0.70); ctx.lineTo(w * 0.76, h * 0.32);
            ctx.stroke();
            return true;
        }
        if (shape === "close") {
            ctx.beginPath();
            ctx.moveTo(w * 0.24, h * 0.24); ctx.lineTo(w * 0.76, h * 0.76);
            ctx.moveTo(w * 0.76, h * 0.24); ctx.lineTo(w * 0.24, h * 0.76);
            ctx.stroke();
            return true;
        }
        ctx.beginPath();
        ctx.arc(w * 0.50, h * 0.52, w * 0.28, Math.PI * 0.25, Math.PI * 1.80);
        ctx.moveTo(w * 0.58, h * 0.18); ctx.lineTo(w * 0.74, h * 0.28); ctx.lineTo(w * 0.56, h * 0.38);
        ctx.stroke();
        return true;
    }
    if (shape === "copy" || shape === "file" || shape === "printer" || shape === "download" || shape === "calendar") {
        if (shape === "download") {
            ctx.beginPath();
            ctx.moveTo(w * 0.50, h * 0.18); ctx.lineTo(w * 0.50, h * 0.66);
            ctx.moveTo(w * 0.30, h * 0.48); ctx.lineTo(w * 0.50, h * 0.68); ctx.lineTo(w * 0.70, h * 0.48);
            ctx.moveTo(w * 0.20, h * 0.82); ctx.lineTo(w * 0.80, h * 0.82);
            ctx.stroke();
            return true;
        }
        if (shape === "calendar") {
            ctx.strokeRect(w * 0.16, h * 0.24, w * 0.68, h * 0.60);
            ctx.beginPath();
            ctx.moveTo(w * 0.16, h * 0.40); ctx.lineTo(w * 0.84, h * 0.40);
            ctx.moveTo(w * 0.34, h * 0.16); ctx.lineTo(w * 0.34, h * 0.30);
            ctx.moveTo(w * 0.66, h * 0.16); ctx.lineTo(w * 0.66, h * 0.30);
            ctx.stroke();
            return true;
        }
        if (shape === "printer") {
            ctx.strokeRect(w * 0.28, h * 0.14, w * 0.44, h * 0.20);
            ctx.beginPath();
            ctx.moveTo(w * 0.26, h * 0.64); ctx.lineTo(w * 0.16, h * 0.64);
            ctx.lineTo(w * 0.16, h * 0.34); ctx.lineTo(w * 0.84, h * 0.34);
            ctx.lineTo(w * 0.84, h * 0.64); ctx.lineTo(w * 0.74, h * 0.64);
            ctx.stroke();
            ctx.strokeRect(w * 0.28, h * 0.52, w * 0.44, h * 0.32);
            return true;
        }
        if (shape === "file") {
            ctx.beginPath();
            ctx.moveTo(w * 0.24, h * 0.14); ctx.lineTo(w * 0.58, h * 0.14);
            ctx.lineTo(w * 0.78, h * 0.34); ctx.lineTo(w * 0.78, h * 0.86);
            ctx.lineTo(w * 0.24, h * 0.86); ctx.closePath();
            ctx.moveTo(w * 0.58, h * 0.14); ctx.lineTo(w * 0.58, h * 0.34); ctx.lineTo(w * 0.78, h * 0.34);
            ctx.moveTo(w * 0.34, h * 0.52); ctx.lineTo(w * 0.66, h * 0.52);
            ctx.moveTo(w * 0.34, h * 0.68); ctx.lineTo(w * 0.60, h * 0.68);
            ctx.stroke();
            return true;
        }
        ctx.strokeRect(w * 0.28, h * 0.22, w * 0.50, h * 0.60);
        if (shape === "copy") {
            ctx.beginPath();
            ctx.moveTo(w * 0.22, h * 0.72); ctx.lineTo(w * 0.16, h * 0.72);
            ctx.lineTo(w * 0.16, h * 0.14); ctx.lineTo(w * 0.64, h * 0.14);
            ctx.stroke();
        }
        return true;
    }
    if (shape === "list" || shape === "grid" || shape === "columns" || shape === "link" || shape === "eye" || shape === "arrowUp" || shape === "arrowDown" || shape === "arrowEnd") {
        if (shape === "grid") {
            ctx.strokeRect(w * 0.16, h * 0.16, w * 0.28, h * 0.28);
            ctx.strokeRect(w * 0.56, h * 0.16, w * 0.28, h * 0.28);
            ctx.strokeRect(w * 0.16, h * 0.56, w * 0.28, h * 0.28);
            ctx.strokeRect(w * 0.56, h * 0.56, w * 0.28, h * 0.28);
            return true;
        }
        if (shape === "columns") {
            ctx.strokeRect(w * 0.14, h * 0.20, w * 0.72, h * 0.60);
            ctx.beginPath(); ctx.moveTo(w * 0.50, h * 0.20); ctx.lineTo(w * 0.50, h * 0.80); ctx.stroke();
            return true;
        }
        if (shape === "list") {
            ctx.beginPath();
            ctx.moveTo(w * 0.20, h * 0.28); ctx.lineTo(w * 0.82, h * 0.28);
            ctx.moveTo(w * 0.20, h * 0.50); ctx.lineTo(w * 0.82, h * 0.50);
            ctx.moveTo(w * 0.20, h * 0.72); ctx.lineTo(w * 0.82, h * 0.72);
            ctx.stroke();
            return true;
        }
        if (shape === "arrowUp" || shape === "arrowDown" || shape === "arrowEnd") {
            ctx.beginPath();
            if (shape === "arrowUp") {
                ctx.moveTo(w * 0.50, h * 0.80); ctx.lineTo(w * 0.50, h * 0.22);
                ctx.moveTo(w * 0.26, h * 0.46); ctx.lineTo(w * 0.50, h * 0.22); ctx.lineTo(w * 0.74, h * 0.46);
            } else {
                ctx.moveTo(w * 0.50, h * 0.18); ctx.lineTo(w * 0.50, h * 0.72);
                ctx.moveTo(w * 0.26, h * 0.50); ctx.lineTo(w * 0.50, h * 0.74); ctx.lineTo(w * 0.74, h * 0.50);
                if (shape === "arrowEnd") { ctx.moveTo(w * 0.22, h * 0.84); ctx.lineTo(w * 0.78, h * 0.84); }
            }
            ctx.stroke();
            return true;
        }
        if (shape === "eye") {
            ctx.beginPath();
            ctx.moveTo(w * 0.12, h * 0.50); ctx.quadraticCurveTo(w * 0.50, h * 0.18, w * 0.88, h * 0.50);
            ctx.quadraticCurveTo(w * 0.50, h * 0.82, w * 0.12, h * 0.50); ctx.stroke();
            ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, w * 0.11, 0, Math.PI * 2); ctx.stroke();
            return true;
        }
        ctx.beginPath();
        ctx.arc(w * 0.38, h * 0.50, w * 0.16, Math.PI * 0.5, Math.PI * 1.5);
        ctx.arc(w * 0.62, h * 0.50, w * 0.16, Math.PI * 1.5, Math.PI * 0.5);
        ctx.moveTo(w * 0.36, h * 0.50); ctx.lineTo(w * 0.64, h * 0.50);
        ctx.stroke();
        return true;
    }
    if (shape === "scissors") {
        ctx.beginPath(); ctx.arc(w * 0.28, h * 0.32, w * 0.11, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(w * 0.28, h * 0.68, w * 0.11, 0, Math.PI * 2);
        ctx.moveTo(w * 0.38, h * 0.38); ctx.lineTo(w * 0.82, h * 0.74);
        ctx.moveTo(w * 0.38, h * 0.62); ctx.lineTo(w * 0.82, h * 0.26);
        ctx.stroke();
        return true;
    }
    if (shape === "quote") {
        ctx.strokeRect(w * 0.18, h * 0.26, w * 0.24, h * 0.24);
        ctx.strokeRect(w * 0.56, h * 0.26, w * 0.24, h * 0.24);
        ctx.beginPath();
        ctx.moveTo(w * 0.42, h * 0.50); ctx.lineTo(w * 0.32, h * 0.74);
        ctx.moveTo(w * 0.80, h * 0.50); ctx.lineTo(w * 0.70, h * 0.74);
        ctx.stroke();
        return true;
    }
    if (shape === "branch") {
        ctx.beginPath(); ctx.arc(w * 0.30, h * 0.24, w * 0.09, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(w * 0.30, h * 0.76, w * 0.09, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(w * 0.72, h * 0.50, w * 0.09, 0, Math.PI * 2);
        ctx.moveTo(w * 0.30, h * 0.33); ctx.lineTo(w * 0.30, h * 0.67);
        ctx.moveTo(w * 0.30, h * 0.42); ctx.quadraticCurveTo(w * 0.50, h * 0.42, w * 0.63, h * 0.50);
        ctx.stroke();
        return true;
    }
    if (shape === "stop") {
        ctx.strokeRect(w * 0.27, h * 0.27, w * 0.46, h * 0.46);
        return true;
    }
    if (shape === "smile") {
        ctx.beginPath(); ctx.arc(w * 0.50, h * 0.50, Math.min(w, h) * 0.36, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(w * 0.50, h * 0.52, Math.min(w, h) * 0.18, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
        ctx.beginPath();
        ctx.arc(w * 0.38, h * 0.42, Math.max(1.1, w * 0.05), 0, Math.PI * 2);
        ctx.arc(w * 0.62, h * 0.42, Math.max(1.1, w * 0.05), 0, Math.PI * 2);
        ctx.fill();
        return true;
    }
    if (shape === "library") {
        ctx.strokeRect(w * 0.18, h * 0.22, w * 0.14, h * 0.52);
        ctx.strokeRect(w * 0.38, h * 0.18, w * 0.14, h * 0.56);
        ctx.beginPath();
        ctx.moveTo(w * 0.58, h * 0.25); ctx.lineTo(w * 0.72, h * 0.22);
        ctx.lineTo(w * 0.82, h * 0.72); ctx.lineTo(w * 0.68, h * 0.75);
        ctx.closePath();
        ctx.moveTo(w * 0.14, h * 0.82); ctx.lineTo(w * 0.86, h * 0.82);
        ctx.stroke();
        return true;
    }
    if (shape === "spellcheck") {
        ctx.beginPath();
        ctx.moveTo(w * 0.13, h * 0.69); ctx.lineTo(w * 0.36, h * 0.15); ctx.lineTo(w * 0.58, h * 0.69);
        ctx.moveTo(w * 0.21, h * 0.51); ctx.lineTo(w * 0.50, h * 0.51);
        ctx.moveTo(w * 0.13, h * 0.84); ctx.lineTo(w * 0.43, h * 0.84);
        ctx.moveTo(w * 0.53, h * 0.71); ctx.lineTo(w * 0.66, h * 0.85); ctx.lineTo(w * 0.89, h * 0.57);
        ctx.stroke();
        return true;
    }
    return false;
}
