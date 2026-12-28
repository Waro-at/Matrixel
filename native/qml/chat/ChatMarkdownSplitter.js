.pragma library

function cleanAssistantDisplayContent(rawText) {
    if (!rawText) return "";
    var s = String(rawText);
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, "");
    s = s.replace(/^<think>[\s\S]*$/gi, "");
    s = s.replace(/<thinking_ampel>[\s\S]*?<\/thinking_ampel>/gi, "");
    s = s.replace(/<memory_db_action>[\s\S]*?<\/memory_db_action>/gi, "");
    s = s.replace(/<board_action>[\s\S]*?<\/board_action>/gi, "");
    s = s.replace(/<os_action>[\s\S]*?<\/os_action>/gi, "");
    s = s.replace(/<board_receipt>[\s\S]*?<\/board_receipt>/gi, "");
    return s.trim();
}

function extractEmbeddedThinking(rawText, explicitReasoning) {
    if (explicitReasoning && String(explicitReasoning).trim().length > 0) return String(explicitReasoning).trim();
    if (!rawText) return "";
    var m = String(rawText).match(/<think>([\s\S]*?)<\/think>/i);
    return m && m[1] ? m[1].trim() : "";
}

function sanitizeProseSegment(raw) {
    if (!raw) return "";
    return String(raw)
        .replace(/background(-color)?\s*:\s*[^;"']+;?/gi, "")
        .replace(/bgcolor\s*=\s*["'][^"']*["']/gi, "")
        .replace(/color\s*:\s*#(000|000000|111|222|333)\b;?/gi, "");
}

function splitTablesFromProse(proseText, outList) {
    var lines = proseText.split("\n");
    var curProse = [];
    var i = 0;
    while (i < lines.length) {
        var line = lines[i].trim();
        var nextLine = (i + 1 < lines.length) ? lines[i + 1].trim() : "";
        var isTblHdr = line.startsWith("|") && line.endsWith("|") && line.length > 2;
        var isTblSep = nextLine.startsWith("|") && nextLine.indexOf("---") !== -1;

        if (isTblHdr && isTblSep) {
            if (curProse.length > 0) {
                var flushed = curProse.join("\n").trim();
                if (flushed.length > 0) outList.push({ kind: "prose", content: flushed, lang: "", headers: [], rows: [] });
                curProse = [];
            }
            var hdrCells = line.slice(1, -1).split("|").map(function(c) { return c.trim(); });
            var tblRows = [];
            i += 2;
            while (i < lines.length) {
                var rLine = lines[i].trim();
                if (!(rLine.startsWith("|") && rLine.endsWith("|"))) break;
                tblRows.push(rLine.slice(1, -1).split("|").map(function(c) { return c.trim(); }));
                i++;
            }
            outList.push({ kind: "table", content: "", lang: "", headers: hdrCells, rows: tblRows });
            continue;
        }
        curProse.push(lines[i]);
        i++;
    }
    if (curProse.length > 0) {
        var tailProse = curProse.join("\n").trim();
        if (tailProse.length > 0) outList.push({ kind: "prose", content: tailProse, lang: "", headers: [], rows: [] });
    }
}

function splitMarkdownBlocks(rawText) {
    var text = rawText || "";
    var parts = [];
    var regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
    var lastIdx = 0;
    var match;
    while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIdx) {
            splitTablesFromProse(text.slice(lastIdx, match.index), parts);
        }
        parts.push({ kind: "code", lang: match[1] || "bash", content: match[2].replace(/\n$/, ""), headers: [], rows: [] });
        lastIdx = regex.lastIndex;
    }
    if (lastIdx < text.length) {
        var rem = text.slice(lastIdx);
        var openFence = rem.match(/^([\s\S]*?)```([a-zA-Z0-9_+-]*)\n([\s\S]*)$/);
        if (openFence) {
            if (openFence[1].trim().length > 0) splitTablesFromProse(openFence[1], parts);
            parts.push({ kind: "code", lang: openFence[2] || "bash", content: openFence[3], headers: [], rows: [] });
        } else {
            splitTablesFromProse(rem, parts);
        }
    }
    return parts;
}
