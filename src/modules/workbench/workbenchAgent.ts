import type { ChatMessage, EngineProfile, ThinkingDepth } from '../../types/chat';
import { streamChatCompletion } from '../../services/llmClient';
import {
  extractSymbolsAndImports,
  isEligibleWorkbenchFilePath,
} from './codeIngestor';
import {
  appendWorkLogEntry,
  computeFastContentHash,
  formatSourceId,
  getLatestSourceForPath,
  getSourceById,
  loadWorkbenchDb,
  saveWorkbenchDb,
  updateWorkLogEntry,
  writeWorkbenchFileToProject,
  type WorkbenchDatabase,
  type WorkbenchProposedFileChange,
  type WorkbenchSourceRecord,
  type WorkbenchStenoBlock,
  type WorkbenchSymbol,
  type WorkbenchWorkLogEntry,
} from './workbenchDb';

export interface WorkbenchTaskExecutionResult {
  ok: boolean;
  db: WorkbenchDatabase;
  openedSourceIds: string[];
  proposedChanges: WorkbenchProposedFileChange[];
  appliedFiles: Array<{ filePath: string; sourceId: string; version: number }>;
  createdBlockId?: number;
  summaryForMainChat: string;
  rawAgentResponse: string;
  error?: string;
}

const STOPWORDS = new Set([
  'aber', 'alle', 'alles', 'also', 'auch', 'auf', 'aus', 'bei', 'bitte', 'dann',
  'das', 'dass', 'dem', 'den', 'der', 'des', 'die', 'dies', 'diese', 'dieser',
  'doch', 'ein', 'eine', 'einem', 'einen', 'einer', 'für', 'hat', 'hier', 'ich',
  'ihr', 'ist', 'jetzt', 'kann', 'mach', 'mal', 'mehr', 'mit', 'nach', 'nicht',
  'noch', 'nur', 'oder', 'schon', 'sehr', 'sich', 'sind', 'soll', 'und', 'uns',
  'von', 'vor', 'was', 'wenn', 'wie', 'wir', 'wird', 'zum', 'zur', 'über',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'please', 'make',
  'yes', 'okay', 'sure', 'implement', 'build', 'code', 'file', 'change', 'update',
]);

/**
 * "Gequatsche-Firewall":
 * Extracts ONLY the distilled requirement / agreed plan from the left chat —
 * never drags along hundreds of unrelated smalltalk messages!
 */
export function extractDistilledRequirement(params: {
  messages: ChatMessage[];
  targetAssistantMessage?: ChatMessage | null;
  explicitUserInstruction?: string;
}): string {
  const { messages, targetAssistantMessage, explicitUserInstruction } = params;
  const cleanChatMsgs = messages.filter(
    (m) => m.type !== 'system_notice' && !m.isError && m.content.trim().length > 0
  );

  const stripThinking = (text: string): string =>
    text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

  // Case A: User clicked "🛠️ In Werkbank ausführen" on a specific assistant plan message
  if (targetAssistantMessage) {
    const idx = cleanChatMsgs.findIndex((m) => m.id === targetAssistantMessage.id);
    const prevUser =
      idx > 0
        ? [...cleanChatMsgs.slice(0, idx)].reverse().find((m) => m.role === 'user')
        : undefined;
    const planText = stripThinking(targetAssistantMessage.content).slice(0, 18000);
    const parts: string[] = [];
    if (prevUser) {
      parts.push(`Ursprünglicher Wunsch:\n${stripThinking(prevUser.content).slice(0, 4000)}`);
    }
    parts.push(`Vereinbarter Plan / KI-Vorschlag zur Umsetzung:\n${planText}`);
    if (explicitUserInstruction?.trim()) {
      parts.push(`Zusatzanweisung:\n${explicitUserInstruction.trim()}`);
    }
    return parts.join('\n\n');
  }

  // Case B: User sent an instruction (e.g. "Ja, mach das!" or a concrete order) while Werkbank-Modus was active
  const userText = (explicitUserInstruction || '').trim();
  const isShortConfirmation =
    userText.length > 0 &&
    userText.length < 140 &&
    /^(ja|ok|okay|genau|mach|bitte|setz|umsetzen|go|los|start|perfekt|passt|do it|yes|proceed)/i.test(
      userText
    );

  const lastAssistant = [...cleanChatMsgs].reverse().find((m) => m.role === 'assistant');

  if (isShortConfirmation && lastAssistant) {
    const lastAssistantIdx = cleanChatMsgs.findIndex((m) => m.id === lastAssistant.id);
    const prevUser =
      lastAssistantIdx > 0
        ? [...cleanChatMsgs.slice(0, lastAssistantIdx)]
            .reverse()
            .find((m) => m.role === 'user')
        : undefined;
    const parts: string[] = [];
    if (prevUser) {
      parts.push(`Kontext-Wunsch:\n${stripThinking(prevUser.content).slice(0, 1000)}`);
    }
    parts.push(
      `Zuletzt vereinbarter Vorschlag:\n${stripThinking(lastAssistant.content).slice(0, 18000)}`
    );
    parts.push(`Freigabe / Anweisung:\n${userText}`);
    return parts.join('\n\n');
  }

  if (userText) {
    // Include compact reference to last assistant message ONLY if user mentions "das", "oben", "Plan", etc.
    const referencesPrevious = /\b(das|oben|plan|vorschlag|genau so|wie besprochen|dieses|diese)\b/i.test(
      userText
    );
    if (referencesPrevious && lastAssistant) {
      return [
        `Anweisung:\n${userText}`,
        `Bezug (letzter Vorschlag):\n${stripThinking(lastAssistant.content).slice(0, 12000)}`,
      ].join('\n\n');
    }
    return userText;
  }

  if (lastAssistant) {
    return stripThinking(lastAssistant.content).slice(0, 18000);
  }

  return '';
}

function tokenizeQuery(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9äöüß_./-]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOPWORDS.has(tok));
  return Array.from(new Set(rawTokens)).slice(0, 48);
}

/**
 * Automatic Source-Resolver:
 * Reads stenoBlocks from NEWEST to OLDEST (AI reading direction), maps each file
 * to its `isLatest: true` source record, scores against the requirement, and opens
 * the most relevant full `rawCode` files within a clean context budget.
 */
export function resolveRelevantSourcesForRequirement(
  db: WorkbenchDatabase,
  requirement: string,
  options?: { maxFiles?: number; maxTotalChars?: number }
): {
  orderedLatestBlocks: WorkbenchStenoBlock[];
  openedSources: WorkbenchSourceRecord[];
} {
  const maxFiles = options?.maxFiles ?? 6;
  const maxTotalChars = options?.maxTotalChars ?? 48_000;

  // Read stenoBlocks from NEWEST to OLDEST (AI reading order)
  const blocksNewestFirst = [...db.stenoBlocks].sort((a, b) => b.blockId - a.blockId);

  // Build deduplicated latest-first block list per file + collect latest sources
  const latestSources = db.sources.filter((s) => s.isLatest);
  const latestByPath = new Map<string, WorkbenchSourceRecord>();
  for (const src of latestSources) {
    latestByPath.set(src.filePath, src);
  }

  const queryLower = requirement.toLowerCase();
  const queryTokens = tokenizeQuery(requirement);

  // Score every latest source file
  const scored: Array<{ source: WorkbenchSourceRecord; score: number }> = [];

  for (const src of latestSources) {
    let score = 0;
    const fpLower = src.filePath.toLowerCase();
    const baseName = fpLower.split('/').pop() || fpLower;
    const baseNoExt = baseName.replace(/\.[^.]+$/, '');

    // Strong boost for exact file path or filename mention
    if (queryLower.includes(fpLower)) score += 120;
    else if (baseName.length >= 4 && queryLower.includes(baseName)) score += 80;
    else if (baseNoExt.length >= 4 && queryLower.includes(baseNoExt)) score += 45;

    // Score against symbols (functions, components, routes, interfaces)
    for (const sym of src.symbols ?? []) {
      const symLower = sym.name.toLowerCase();
      if (symLower.length >= 4 && queryLower.includes(symLower)) {
        score += sym.kind === 'route' ? 50 : 38;
      } else {
        for (const tok of queryTokens) {
          if (symLower.includes(tok)) {
            score += 7;
          }
        }
      }
    }

    // Score path segments & tokens
    for (const tok of queryTokens) {
      if (fpLower.includes(tok)) {
        score += 14;
      }
    }

    // Match against the newest stenoBlock linked to this source
    const matchingBlock = blocksNewestFirst.find((b) =>
      b.linkedSourceIds.includes(src.sourceId)
    );
    if (matchingBlock) {
      const blockText = `${matchingBlock.title} ${matchingBlock.summary}`.toLowerCase();
      for (const tok of queryTokens) {
        if (blockText.includes(tok)) {
          score += 5;
        }
      }
      // Small recency boost for recently edited WORK_LOG files
      if (matchingBlock.blockType === 'WORK_LOG') {
        score += 4;
      }
    }

    if (score > 0) {
      scored.push({ source: src, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.source.createdAt - a.source.createdAt);

  const openedSources: WorkbenchSourceRecord[] = [];
  let charBudget = 0;

  for (const item of scored) {
    if (openedSources.length >= maxFiles) break;
    const approxSize = Math.min(item.source.rawCode.length, 16_000);
    if (openedSources.length > 0 && charBudget + approxSize > maxTotalChars) {
      continue;
    }
    openedSources.push(item.source);
    charBudget += approxSize;
  }

  return {
    orderedLatestBlocks: blocksNewestFirst,
    openedSources,
  };
}

const SMART_WINDOW_MAX_FULL_LINES = 450;
const SMART_WINDOW_HEAD_LINES = 90;
const SMART_WINDOW_TAIL_LINES = 120;
const SMART_WINDOW_RADIUS = 80;
const SMART_WINDOW_MAX_PEAKS = 4;

function extractSearchKeywords(requirementText: string): string[] {
  const baseTokens = tokenizeQuery(requirementText);
  const identifierTokens = new Set<string>(baseTokens);

  // Also extract code identifiers & CamelCase / snake_case sub-parts
  const rawMatches = requirementText.match(/[A-Za-z_][A-Za-z0-9_.-]{2,}/g) ?? [];
  for (const raw of rawMatches) {
    const clean = raw.replace(/^\.+|\.+$/g, '');
    if (clean.length >= 3 && !STOPWORDS.has(clean.toLowerCase())) {
      identifierTokens.add(clean.toLowerCase());
    }
    const camelParts = clean
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/[_\-./\s]+/)
      .map((p) => p.toLowerCase())
      .filter((p) => p.length >= 3 && !STOPWORDS.has(p));
    for (const part of camelParts) {
      identifierTokens.add(part);
    }
  }

  return Array.from(identifierTokens).slice(0, 64);
}

/**
 * Smart-Line-Window:
 * - Files <= 450 lines: returns the complete file with line numbers (`1: ...`).
 * - Files > 450 lines: returns Symbol-Index + first 90 lines + +/- 80-line windows
 *   around the highest-scoring keyword hit positions + last 120 lines (with exact line numbers).
 */
export function extractRelevantCodeWindow(
  rawCode: string,
  requirementText: string,
  symbols?: WorkbenchSymbol[]
): string {
  const lines = rawCode.split(/\r?\n/);
  const totalLines = lines.length;

  if (totalLines <= SMART_WINDOW_MAX_FULL_LINES) {
    return lines.map((line, idx) => `${idx + 1}: ${line}`).join('\n');
  }

  const keywords = extractSearchKeywords(requirementText);
  const resolvedSymbols =
    symbols && symbols.length > 0
      ? symbols
      : extractSymbolsAndImports('file.ts', rawCode).symbols;

  // Score every line in the middle zone (after head, before tail)
  const middleStart = SMART_WINDOW_HEAD_LINES;
  const middleEnd = Math.max(middleStart, totalLines - SMART_WINDOW_TAIL_LINES - 1);
  const lineScores: Array<{ lineIdx: number; score: number }> = [];

  for (let i = middleStart; i <= middleEnd; i += 1) {
    const lowerLine = lines[i].toLowerCase();
    if (!lowerLine.trim()) continue;
    let score = 0;
    for (const kw of keywords) {
      if (lowerLine.includes(kw)) {
        score += kw.length >= 7 ? 7 : kw.length >= 5 ? 4 : 2;
      }
    }
    if (score > 0) {
      lineScores.push({ lineIdx: i, score });
    }
  }

  // Smooth scores across a small +/- 8 line neighborhood so dense match clusters win
  const clusterScores = lineScores.map((item) => {
    let neighborhood = item.score;
    for (const other of lineScores) {
      const dist = Math.abs(other.lineIdx - item.lineIdx);
      if (dist > 0 && dist <= 12) {
        neighborhood += other.score * 0.45;
      }
    }
    return { lineIdx: item.lineIdx, score: neighborhood };
  });

  clusterScores.sort((a, b) => b.score - a.score || a.lineIdx - b.lineIdx);

  // Pick top distinct peak regions separated by at least 110 lines
  const selectedPeaks: number[] = [];
  for (const cand of clusterScores) {
    if (selectedPeaks.length >= SMART_WINDOW_MAX_PEAKS) break;
    if (selectedPeaks.every((p) => Math.abs(p - cand.lineIdx) >= 110)) {
      selectedPeaks.push(cand.lineIdx);
    }
  }

  // Build inclusive 0-based ranges: head (1..90) + keyword match windows (+/- 80) + tail (last 120)
  const rawRanges: Array<{ start: number; end: number }> = [
    { start: 0, end: Math.min(SMART_WINDOW_HEAD_LINES - 1, totalLines - 1) },
    { start: Math.max(0, totalLines - SMART_WINDOW_TAIL_LINES), end: totalLines - 1 },
  ];
  for (const peak of selectedPeaks) {
    rawRanges.push({
      start: Math.max(0, peak - SMART_WINDOW_RADIUS),
      end: Math.min(totalLines - 1, peak + SMART_WINDOW_RADIUS),
    });
  }

  rawRanges.sort((a, b) => a.start - b.start);
  const mergedRanges: Array<{ start: number; end: number }> = [];
  for (const r of rawRanges) {
    const prev = mergedRanges[mergedRanges.length - 1];
    if (prev && r.start <= prev.end + 4) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      mergedRanges.push({ ...r });
    }
  }

  const out: string[] = [];

  if (resolvedSymbols.length > 0) {
    const symPreview = resolvedSymbols
      .slice(0, 80)
      .map((s) => `Z.${s.line} ${s.kind} ${s.name}`)
      .join(' | ');
    out.push(
      `// === SYMBOL-INDEX (${resolvedSymbols.length} Symbole, Gesamt: ${totalLines} Zeilen) ===`
    );
    out.push(`// ${symPreview}`);
    out.push('');
  } else {
    out.push(`// === SMART-LINE-WINDOW (Gesamt: ${totalLines} Zeilen) ===`);
  }

  for (let idx = 0; idx < mergedRanges.length; idx += 1) {
    const range = mergedRanges[idx];
    if (idx > 0) {
      const prevEndLine = mergedRanges[idx - 1].end + 1;
      const skippedStart = prevEndLine + 1;
      const skippedEnd = range.start;
      if (skippedEnd >= skippedStart) {
        out.push(`// ... [Zeilen ${skippedStart}–${skippedEnd} ausgelassen] ...`);
      }
    }
    for (let ln = range.start; ln <= range.end; ln += 1) {
      out.push(`${ln + 1}: ${lines[ln]}`);
    }
  }

  return out.join('\n');
}

function buildWorkbenchSystemPrompt(params: {
  db: WorkbenchDatabase;
  orderedBlocks: WorkbenchStenoBlock[];
  openedSources: WorkbenchSourceRecord[];
  requirementText: string;
}): string {
  const { db, orderedBlocks, openedSources, requirementText } = params;

  // Compact Table of Contents from NEWEST to OLDEST (deduplicated per file path where possible)
  const seenFilePaths = new Set<string>();
  const tocLines: string[] = [];
  for (const block of orderedBlocks) {
    if (tocLines.length >= 90) break;
    const linkedFiles = block.linkedSourceIds
      .map((sid) => getSourceById(db, sid))
      .filter((s): s is WorkbenchSourceRecord => Boolean(s));

    // Skip older INITIAL_SCAN duplicate if we already listed a newer block for the same single file
    if (
      block.blockType === 'INITIAL_SCAN' &&
      linkedFiles.length === 1 &&
      seenFilePaths.has(linkedFiles[0].filePath)
    ) {
      continue;
    }
    for (const lf of linkedFiles) {
      seenFilePaths.add(lf.filePath);
    }

    const srcTag = linkedFiles
      .map((lf) => `${lf.sourceId} (${lf.filePath} v${lf.version}${lf.isLatest ? '*' : ''})`)
      .join(', ');
    const compactSummary = block.summary.replace(/\s+/g, ' ').slice(0, 220);
    tocLines.push(
      `[#${block.blockId} | ${block.blockType}] ${block.title}${srcTag ? ` -> ${srcTag}` : ''}: ${compactSummary}`
    );
  }

  const openedSections = openedSources.map((src, idx) => {
    const maxCharsForSource = idx === 0 ? 90000 : 45000;
    const fullNumbered = src.rawCode
      .split(/\r?\n/)
      .map((line, lineIdx) => `${lineIdx + 1}: ${line}`)
      .join('\n');
    const fitsFullWithinLimit = fullNumbered.length <= maxCharsForSource;
    const windowTag = fitsFullWithinLimit ? 'Vollständig' : 'Smart-Line-Window';
    const header = `### ${src.sourceId}: ${src.filePath} (v${src.version}, ${src.lineCount} Zeilen, ${windowTag}, Limit ${maxCharsForSource} Zeichen, isLatest=true)`;
    const codeView = fitsFullWithinLimit
      ? fullNumbered
      : extractRelevantCodeWindow(src.rawCode, requirementText, src.symbols).slice(
          0,
          maxCharsForSource
        );
    return `${header}\n\`\`\`\n${codeView}\n\`\`\``;
  });

  return [
    'Du bist der interne **Matrixel Werkbank-Entwickler-Agent** im rechten Split-Screen-Logenplatz.',
    'Du arbeitest streng fokussiert auf Quellcode, Architektur und fertige Datei-Änderungen (KEIN Smalltalk).',
    'Antworte auf Deutsch (präzise, technisch, direkt).',
    '',
    'REGELN FÜR CODE-ÄNDERUNGEN:',
    '1. PRIMÄRES FORMAT FÜR BESTEHENDE DATEIEN – CHIRURGISCHER PATCH (bevorzugt, besonders bei Dateien > 120 Zeilen):',
    '=== PATCH: pfad/zur/datei.ts ===',
    '<<<SEARCH',
    'exakter bestehender Code-Abschnitt OHNE Zeilennummern-Präfix ("123: ")',
    '===',
    'neuer ersetzender Code-Abschnitt',
    '>>>REPLACE',
    '=== END_PATCH ===',
    '(Du darfst innerhalb eines === PATCH: ... === Blocks mehrere <<<SEARCH ... === ... >>>REPLACE Blöcke für dieselbe Datei angeben. Achte darauf, dass <<<SEARCH exakt aus der aufgeschlagenen Datei stammt – ohne die vorangestellten Zeilennummern!)',
    '',
    '2. NUR FÜR NEUE DATEIEN ODER SEHR KLEINE DATEIEN: Vollständiges FILE-Format:',
    '=== FILE: relativer/pfad/zur/datei.ts ===',
    '```ts',
    '// vollständiger, ungekürzter Dateiinhalt (NIEMALS "// ... rest" oder Kürzungen!)',
    '```',
    '=== END_FILE ===',
    '(ACHTUNG: Ein === FILE: ... === Block für eine bestehende Datei wird automatisch abgelehnt, wenn er weniger als 60 % der bisherigen Zeilen hat oder Kürzungs-Kommentare wie "// ... rest" enthält! Nutze für bestehende Dateien daher IMMER === PATCH: ... ===!)',
    '',
    '3. Gib vor oder nach den PATCH-/FILE-Blöcken eine knappe technische Zusammenfassung (WAS wurde geändert, WARUM, welche Funktionen/Zeilen betroffen sind).',
    '4. Falls eine reine Analyse, Architektur-Prüfung oder Fehlerdiagnose gewünscht ist, liefere eine präzise Diagnose mit exakten Dateipfaden und Zeilennummern [Z.xxx] ohne unnötige PATCH-/FILE-Blöcke.',
    '5. Ändere keine unbeteiligten Dateien und erfinde keine nicht existierenden Imports.',
    '',
    `=== WERKBANK-INHALTSVERZEICHNIS (${orderedBlocks.length} Stenoblöcke, NEU → ALT, * = isLatest) ===`,
    tocLines.length > 0
      ? tocLines.join('\n')
      : '(Werkbank-Datenbank ist noch leer – bitte Projekt im Gedächtnis-Inspektor einlesen.)',
    '',
    openedSections.length > 0
      ? `=== AUTOMATISCH AUFGESCHLAGENE QUELLDATEIEN (${openedSections.length} aktuelle Dateien mit Zeilennummern) ===\n\n${openedSections.join('\n\n')}`
      : '=== KEINE QUELLDATEIEN AUTOMATISCH AUFGESCHLAGEN ===',
  ].join('\n');
}

function normalizeWorkbenchPath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^["'`]|["'`]$/g, '')
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '');
}

function unwrapOptionalCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = /^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```\s*$/.exec(trimmed);
  return fenceMatch ? fenceMatch[1] : text;
}

function stripAccidentalLineNumberPrefixes(block: string): string {
  const lines = block.split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return block;
  const linePrefixRe = /^\s*\d+\s*(?::|\|)\s/;
  if (nonEmpty.every((l) => linePrefixRe.test(l))) {
    return lines.map((l) => l.replace(/^\s*\d+\s*(?::|\|)\s/, '')).join('\n');
  }
  return block;
}

/**
 * Checks whether a full-file overwrite violates the Workbench safety guard:
 * - Contains truncation placeholder comments (`// ... rest`, `// ...`, `{/* ... *\/}`, etc.)
 * - Has fewer than 60% of the existing file's line count
 */
export function validateFullFileOverwriteSafety(
  newContent: string,
  existingSource?: WorkbenchSourceRecord
): { ok: boolean; reason?: string } {
  const truncationPatterns: Array<{ re: RegExp; label: string }> = [
    {
      re: /\/\/\s*\.\.\.\s*(rest|unverändert|unchanged|existing|weitere|more|etc|code|gekürzt|omitted|skip|gleicher|bleibt)/i,
      label: 'Kürzungs-Kommentar ("// ... rest")',
    },
    {
      re: /\/\*\s*\.\.\.\s*(rest|unverändert|unchanged|existing|weitere|more|gekürzt|omitted)[\s\S]*?\*\//i,
      label: 'Block-Kürzungs-Kommentar ("/* ... rest */")',
    },
    {
      re: /^\s*\/\/\s*\.\.\.\s*$/m,
      label: 'Platzhalter-Zeile ("// ...")',
    },
    {
      re: /^\s*\{\/\*\s*\.\.\.[\s\S]*?\*\/\}\s*$/m,
      label: 'JSX-Kürzungs-Platzhalter ("{/* ... */}")',
    },
  ];

  for (const pat of truncationPatterns) {
    if (pat.re.test(newContent)) {
      return {
        ok: false,
        reason: `Sicherheitssperre: Komplett-Überschreiben abgelehnt – enthält ${pat.label}. Bitte chirurgisches === PATCH: ... === Format verwenden.`,
      };
    }
  }

  if (existingSource && existingSource.lineCount > 0) {
    const newLineCount = newContent.length === 0 ? 0 : newContent.split(/\r?\n/).length;
    const minRequiredLines = Math.ceil(existingSource.lineCount * 0.6);
    if (newLineCount < minRequiredLines) {
      const ratioPct = Math.round((newLineCount / existingSource.lineCount) * 100);
      return {
        ok: false,
        reason: `Sicherheitssperre: Komplett-Überschreiben abgelehnt – neuer Code hat nur ${newLineCount} statt ${existingSource.lineCount} Zeilen (${ratioPct} %, Minimum 60 %). Bitte chirurgisches === PATCH: ... === Format verwenden.`,
      };
    }
  }

  return { ok: true };
}

function applySingleSearchReplace(
  sourceText: string,
  rawSearch: string,
  rawReplace: string
): { ok: boolean; nextText: string } {
  const normalizedSearch = stripAccidentalLineNumberPrefixes(rawSearch.replace(/\r\n/g, '\n'));
  const normalizedReplace = rawReplace.replace(/\r\n/g, '\n');

  if (!normalizedSearch) {
    return { ok: false, nextText: sourceText };
  }

  // 1. Exact substring match
  const exactIdx = sourceText.indexOf(normalizedSearch);
  if (exactIdx !== -1) {
    return {
      ok: true,
      nextText:
        sourceText.slice(0, exactIdx) +
        normalizedReplace +
        sourceText.slice(exactIdx + normalizedSearch.length),
    };
  }

  // 2. Fallback: line-by-line trimmed match (tolerates minor leading/trailing whitespace drift)
  const sourceLines = sourceText.split('\n');
  const searchLines = normalizedSearch.split('\n');
  if (searchLines.length > 0) {
    const trimmedSearch = searchLines.map((l) => l.trim());
    for (let i = 0; i <= sourceLines.length - searchLines.length; i += 1) {
      let allMatch = true;
      for (let j = 0; j < searchLines.length; j += 1) {
        if (sourceLines[i + j].trim() !== trimmedSearch[j]) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        const replaceLines = normalizedReplace.split('\n');
        const nextLines = [
          ...sourceLines.slice(0, i),
          ...replaceLines,
          ...sourceLines.slice(i + searchLines.length),
        ];
        return { ok: true, nextText: nextLines.join('\n') };
      }
    }
  }

  return { ok: false, nextText: sourceText };
}

/**
 * Parses both surgical `=== PATCH: path ===` (<<<SEARCH / === / >>>REPLACE) blocks
 * and `=== FILE: path ===` blocks out of the Workbench AI response.
 * Applies surgical patches against the latest `isLatest: true` source in `db.sources`,
 * and enforces the 60% / truncation safety guard on full `=== FILE: ... ===` overwrites.
 */
export function parseWorkbenchFileBlocks(
  rawText: string,
  db?: WorkbenchDatabase
): WorkbenchProposedFileChange[] {
  const results: WorkbenchProposedFileChange[] = [];
  let idx = 0;

  // 1. Parse surgical === PATCH: pfad === ... === END_PATCH === blocks
  const patchBlockRegex =
    /===\s*PATCH:\s*([^\r\n=]+?)\s*===\s*\r?\n([\s\S]*?)(?=(?:\r?\n===\s*END[_ ]PATCH\s*===)|(?:\r?\n===\s*(?:PATCH|FILE):)|$)/gi;

  let patchMatch: RegExpExecArray | null;
  while ((patchMatch = patchBlockRegex.exec(rawText)) !== null) {
    const normalizedPath = normalizeWorkbenchPath(patchMatch[1]);
    const patchBody = unwrapOptionalCodeFence(patchMatch[2]);

    if (!normalizedPath || !patchBody.trim() || !isEligibleWorkbenchFilePath(normalizedPath)) {
      continue;
    }

    const hunkRegex =
      /<<<SEARCH\r?\n([\s\S]*?)\r?\n===\r?\n([\s\S]*?)(?:\r?\n)?>>>REPLACE/g;
    const hunks: Array<{ search: string; replace: string }> = [];
    let hunkMatch: RegExpExecArray | null;
    while ((hunkMatch = hunkRegex.exec(patchBody)) !== null) {
      hunks.push({
        search: hunkMatch[1],
        replace: hunkMatch[2],
      });
    }

    if (hunks.length === 0) {
      idx += 1;
      results.push({
        id: `chg-${Date.now()}-${idx}`,
        filePath: normalizedPath,
        content: patchBody.trim(),
        mode: 'patch',
        rejected: true,
        error: `Ungültiges PATCH-Format für ${normalizedPath}: Kein <<<SEARCH ... === ... >>>REPLACE Block gefunden.`,
      });
      continue;
    }

    const existingLatest = db ? getLatestSourceForPath(db, normalizedPath) : undefined;
    if (!existingLatest) {
      idx += 1;
      results.push({
        id: `chg-${Date.now()}-${idx}`,
        filePath: normalizedPath,
        content: patchBody.trim(),
        mode: 'patch',
        patchHunkCount: hunks.length,
        rejected: true,
        error: `PATCH fehlgeschlagen: Datei ${normalizedPath} ist noch nicht in workbenchDb (isLatest) vorhanden.`,
      });
      continue;
    }

    const hadCrlf = existingLatest.rawCode.includes('\r\n');
    let workingCode = existingLatest.rawCode.replace(/\r\n/g, '\n');
    let failedHunkIdx: number | null = null;

    for (let h = 0; h < hunks.length; h += 1) {
      const applied = applySingleSearchReplace(workingCode, hunks[h].search, hunks[h].replace);
      if (!applied.ok) {
        failedHunkIdx = h + 1;
        break;
      }
      workingCode = applied.nextText;
    }

    idx += 1;
    if (failedHunkIdx !== null) {
      results.push({
        id: `chg-${Date.now()}-${idx}`,
        filePath: normalizedPath,
        content: hunks[failedHunkIdx - 1].search,
        mode: 'patch',
        patchHunkCount: hunks.length,
        rejected: true,
        error: `PATCH fehlgeschlagen (Hunk #${failedHunkIdx}/${hunks.length}): <<<SEARCH-Block in ${normalizedPath} (v${existingLatest.version}) nicht gefunden.`,
      });
    } else {
      const finalPatchedCode = hadCrlf ? workingCode.replace(/\n/g, '\r\n') : workingCode;
      results.push({
        id: `chg-${Date.now()}-${idx}`,
        filePath: normalizedPath,
        content: finalPatchedCode,
        mode: 'patch',
        patchHunkCount: hunks.length,
      });
    }
  }

  // 2. Parse === FILE: pfad === ... === END_FILE === (or === END FILE ===) blocks
  const fileBlockRegex =
    /===\s*FILE:\s*([^\r\n=]+?)\s*===\s*\r?\n([\s\S]*?)(?=(?:\r?\n===\s*END[_ ]FILE\s*===)|(?:\r?\n===\s*(?:PATCH|FILE):)|$)/gi;

  let fileMatch: RegExpExecArray | null;
  while ((fileMatch = fileBlockRegex.exec(rawText)) !== null) {
    const normalizedPath = normalizeWorkbenchPath(fileMatch[1]);
    const body = unwrapOptionalCodeFence(fileMatch[2]).trim();

    if (!normalizedPath || !body || !isEligibleWorkbenchFilePath(normalizedPath)) {
      continue;
    }

    const existingLatest = db ? getLatestSourceForPath(db, normalizedPath) : undefined;
    const safety = validateFullFileOverwriteSafety(body, existingLatest);

    idx += 1;
    results.push({
      id: `chg-${Date.now()}-${idx}`,
      filePath: normalizedPath,
      content: body,
      mode: 'file',
      rejected: !safety.ok,
      error: safety.ok ? undefined : safety.reason,
    });
  }

  return results;
}

/**
 * Applies one or more proposed file changes to the local project via `/api/workbench/write-file`,
 * records new non-destructive `SRC-xxxx` (v+1, isLatest: true) versions in `workbenchDb.sources`,
 * and appends a new `WORK_LOG` steno block linked to the new Source-IDs.
 */
export async function applyProposedChangesToWorkbench(params: {
  changes: WorkbenchProposedFileChange[];
  reasonSummary: string;
  workLogEntryId?: string;
}): Promise<{
  db: WorkbenchDatabase;
  appliedFiles: Array<{ filePath: string; sourceId: string; version: number }>;
  errors: Array<{ filePath: string; error: string }>;
  createdBlockId?: number;
}> {
  const { changes, reasonSummary, workLogEntryId } = params;
  let currentDb = await loadWorkbenchDb();
  const appliedFiles: Array<{ filePath: string; sourceId: string; version: number }> = [];
  const errors: Array<{ filePath: string; error: string }> = [];

  let nextSourceSeq = currentDb.nextSourceSeq;
  const nextSources = [...currentDb.sources];
  const changeStatusMap = new Map<
    string,
    { applied: boolean; sourceId?: string; version?: number; error?: string }
  >();

  for (const chg of changes) {
    if (chg.rejected) {
      const errMsg = chg.error || 'Änderung durch Werkbank-Sicherheitssperre blockiert.';
      errors.push({ filePath: chg.filePath, error: errMsg });
      changeStatusMap.set(chg.id, { applied: false, error: errMsg });
      continue;
    }

    const prevLatest = getLatestSourceForPath(
      { ...currentDb, sources: nextSources },
      chg.filePath
    );

    // Double-check full-file safety guard right before writing to disk
    if (chg.mode !== 'patch') {
      const safety = validateFullFileOverwriteSafety(chg.content, prevLatest);
      if (!safety.ok) {
        const errMsg = safety.reason || 'Sicherheitssperre ausgelöst.';
        errors.push({ filePath: chg.filePath, error: errMsg });
        changeStatusMap.set(chg.id, { applied: false, error: errMsg });
        continue;
      }
    }

    const writeRes = await writeWorkbenchFileToProject(chg.filePath, chg.content);
    if (!writeRes.ok) {
      const errMsg = writeRes.error || 'Schreibfehler';
      errors.push({ filePath: chg.filePath, error: errMsg });
      changeStatusMap.set(chg.id, { applied: false, error: errMsg });
      continue;
    }

    const nextVersion = prevLatest ? prevLatest.version + 1 : 1;
    const newSourceId = formatSourceId(nextSourceSeq);
    nextSourceSeq += 1;

    // Mark all older versions of this file as isLatest: false (never overwrite!)
    for (let i = 0; i < nextSources.length; i += 1) {
      if (nextSources[i].filePath === chg.filePath && nextSources[i].isLatest) {
        nextSources[i] = { ...nextSources[i], isLatest: false };
      }
    }

    const { symbols, imports } = extractSymbolsAndImports(chg.filePath, chg.content);
    const lineCount = chg.content.length === 0 ? 0 : chg.content.split(/\r?\n/).length;

    const newRecord: WorkbenchSourceRecord = {
      sourceId: newSourceId,
      filePath: chg.filePath,
      version: nextVersion,
      isLatest: true,
      lineCount,
      symbols,
      rawCode: chg.content,
      contentHash: computeFastContentHash(chg.content),
      imports: imports.slice(0, 40),
      createdAt: Date.now(),
    };

    nextSources.push(newRecord);
    appliedFiles.push({
      filePath: chg.filePath,
      sourceId: newSourceId,
      version: nextVersion,
    });
    changeStatusMap.set(chg.id, {
      applied: true,
      sourceId: newSourceId,
      version: nextVersion,
    });
  }

  // Auto-increment patch version in src/version.ts whenever at least one file was modified
  if (
    appliedFiles.length > 0 &&
    !appliedFiles.some((f) => f.filePath === 'src/version.ts')
  ) {
    const latestVersionSrc = getLatestSourceForPath(
      { ...currentDb, sources: nextSources },
      'src/version.ts'
    );
    if (latestVersionSrc) {
      const versionRegex =
        /((?:APP_VERSION|MATRIXEL_VERSION|MATRIXEL_DISPLAY_VERSION)\s*=\s*['"`][^\d'"`]*?)(\d+)\.(\d+)\.(\d+)([^'"`]*['"`])/g;
      let didBumpVersion = false;
      let bumpedVersionString = '';
      const bumpedCode = latestVersionSrc.rawCode.replace(
        versionRegex,
        (_full, prefix: string, major: string, minor: string, patch: string, suffix: string) => {
          const nextPatch = parseInt(patch, 10) + 1;
          didBumpVersion = true;
          bumpedVersionString = `${major}.${minor}.${nextPatch}`;
          return `${prefix}${bumpedVersionString}${suffix}`;
        }
      );
      if (didBumpVersion && bumpedCode !== latestVersionSrc.rawCode) {
        const writeVerRes = await writeWorkbenchFileToProject('src/version.ts', bumpedCode);
        if (writeVerRes.ok) {
          const nextVerNum = latestVersionSrc.version + 1;
          const verSourceId = formatSourceId(nextSourceSeq);
          nextSourceSeq += 1;

          for (let i = 0; i < nextSources.length; i += 1) {
            if (nextSources[i].filePath === 'src/version.ts' && nextSources[i].isLatest) {
              nextSources[i] = { ...nextSources[i], isLatest: false };
            }
          }

          const { symbols: verSymbols, imports: verImports } = extractSymbolsAndImports(
            'src/version.ts',
            bumpedCode
          );
          const verLineCount = bumpedCode.length === 0 ? 0 : bumpedCode.split(/\r?\n/).length;

          nextSources.push({
            sourceId: verSourceId,
            filePath: 'src/version.ts',
            version: nextVerNum,
            isLatest: true,
            lineCount: verLineCount,
            symbols: verSymbols,
            rawCode: bumpedCode,
            contentHash: computeFastContentHash(bumpedCode),
            imports: verImports.slice(0, 40),
            createdAt: Date.now(),
          });

          appliedFiles.push({
            filePath: 'src/version.ts',
            sourceId: verSourceId,
            version: nextVerNum,
          });
        } else {
          errors.push({
            filePath: 'src/version.ts',
            error: writeVerRes.error || 'Schreibfehler beim Aktualisieren von src/version.ts',
          });
        }
      }
    }
  }

  let nextBlockId = currentDb.nextBlockId;
  const nextStenoBlocks = [...currentDb.stenoBlocks];
  let createdBlockId: number | undefined;
  let nextWorkLog = [...currentDb.workLogMessages];

  // Mark individual change items inside the originating log entry
  if (workLogEntryId) {
    nextWorkLog = nextWorkLog.map((entry) => {
      if (entry.id !== workLogEntryId || !entry.proposedChanges) return entry;
      return {
        ...entry,
        proposedChanges: entry.proposedChanges.map((p) => {
          const st = changeStatusMap.get(p.id);
          if (!st) return p;
          return {
            ...p,
            applied: st.applied ? true : p.applied,
            appliedSourceId: st.sourceId ?? p.appliedSourceId,
            appliedVersion: st.version ?? p.appliedVersion,
            error: st.error,
          };
        }),
      };
    });
  }

  if (appliedFiles.length > 0) {
    createdBlockId = nextBlockId;
    nextBlockId += 1;

    const fileListStr = appliedFiles
      .map((f) => `${f.filePath} (${f.sourceId}, v${f.version})`)
      .join(', ');
    const stenoTitle =
      appliedFiles.length === 1
        ? `Fertigung: ${appliedFiles[0].filePath} (v${appliedFiles[0].version})`
        : `Fertigungs-Protokoll #${createdBlockId} (${appliedFiles.length} Dateien)`;

    const cleanReason = reasonSummary
      .replace(/===\s*PATCH:[\s\S]*?(?:===\s*END[_ ]PATCH\s*===|$)/gi, '')
      .replace(/===\s*FILE:[\s\S]*?(?:===\s*END[_ ]FILE\s*===|$)/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 420);

    const stenoBlock: WorkbenchStenoBlock = {
      blockId: createdBlockId,
      blockType: 'WORK_LOG',
      title: stenoTitle,
      summary: [
        `Geänderte Dateien: ${fileListStr}`,
        cleanReason ? `Was & Warum: ${cleanReason}` : 'Werkbank-Änderung ins Projekt übernommen und versioniert.',
        'Vorherige Versionen bleiben vollständig als Backup (isLatest: false) erhalten.',
      ].join('\n'),
      linkedSourceIds: appliedFiles.map((f) => f.sourceId),
      createdAt: Date.now(),
    };
    nextStenoBlocks.push(stenoBlock);

    nextWorkLog.push({
      id: `wb-steno-${Date.now()}-${createdBlockId}`,
      kind: 'steno_created',
      title: `🧠 Neuer Stenoblock #${createdBlockId} erzeugt`,
      body: `${stenoTitle}\nVerknüpfte Quellen: ${fileListStr}`,
      openedSourceIds: appliedFiles.map((f) => f.sourceId),
      createdBlockId,
      createdAt: Date.now(),
    });
  }

  currentDb = await saveWorkbenchDb({
    ...currentDb,
    nextSourceSeq,
    nextBlockId,
    sources: nextSources,
    stenoBlocks: nextStenoBlocks,
    workLogMessages: nextWorkLog.slice(-200),
  });

  return {
    db: currentDb,
    appliedFiles,
    errors,
    createdBlockId,
  };
}

/**
 * Main "Chat-unterm-Arsch-wegziehen" execution engine:
 * Runs in the right Workbench Developer Panel using the Workbench DB context,
 * logs every live step, optionally auto-writes file updates + versioned steno blocks,
 * and returns a clean completion summary for the left conversation chat.
 */
export async function executeWorkbenchTask(params: {
  requirement: string;
  sourceConversationId?: string;
  sourceConversationTitle?: string;
  profile: EngineProfile;
  model: string;
  thinkingLevel: ThinkingDepth;
  autoWrite: boolean;
  signal: AbortSignal;
}): Promise<WorkbenchTaskExecutionResult> {
  const {
    requirement,
    sourceConversationId,
    sourceConversationTitle,
    profile,
    model,
    thinkingLevel,
    autoWrite,
    signal,
  } = params;

  const trimmedReq = requirement.trim();
  const now = Date.now();
  let db = await loadWorkbenchDb();

  // Step 1: 📋 Übernommene Anforderung (Gequatsche-Firewall)
  await appendWorkLogEntry({
    id: `wb-req-${now}`,
    kind: 'requirement',
    title: sourceConversationTitle
      ? `📋 Übernommene Anforderung (aus „${sourceConversationTitle}“)`
      : '📋 Direkter Werkbank-Fertigungsauftrag',
    body: trimmedReq,
    sourceConversationId,
    sourceConversationTitle,
    createdAt: now,
  });

  // Step 2: 📖 Auto Source-Resolver (reads stenoBlocks NEW → OLD)
  const { orderedLatestBlocks, openedSources } = resolveRelevantSourcesForRequirement(
    db,
    trimmedReq
  );
  const openedSourceIds = openedSources.map((s) => s.sourceId);

  await appendWorkLogEntry({
    id: `wb-src-${now + 1}`,
    kind: 'sources_opened',
    title:
      openedSources.length > 0
        ? `📖 ${openedSources.length} Source-IDs automatisch aufgeschlagen (aktuellste Versionen)`
        : '📖 Werkbank-Inhaltsverzeichnis geladen (keine Einzeldatei gematcht)',
    body:
      openedSources.length > 0
        ? openedSources
            .map(
              (s) =>
                `• ${s.sourceId}: ${s.filePath} [v${s.version} • ${s.lineCount} Zeilen • ${s.symbols.length} Symbole]`
            )
            .join('\n')
        : db.sources.length === 0
          ? 'Hinweis: Die Werkbank-Datenbank enthält noch keine gescannten Dateien. Bitte im Gedächtnis-Inspektor unter „🛠️ Werkbank-Gedächtnis“ das Projekt einlesen.'
          : 'Das gesamte Werkbank-Inhaltsverzeichnis (Stenoblöcke NEU → ALT) wurde der KI bereitgestellt.',
    openedSourceIds,
    createdAt: now + 1,
  });

  // Step 3: 🔧 Live streaming developer response
  const agentLogId = `wb-agent-${now + 2}`;
  await appendWorkLogEntry(
    {
      id: agentLogId,
      kind: 'agent_output',
      title: `🔧 Werkbank-Analyse & Code-Ausführung (${model})`,
      body: 'Analysiere Werkbank-Kontext…',
      openedSourceIds,
      isStreaming: true,
      createdAt: now + 2,
    },
    { persist: false }
  );

  const systemPrompt = buildWorkbenchSystemPrompt({
    db,
    orderedBlocks: orderedLatestBlocks,
    openedSources,
    requirementText: trimmedReq,
  });

  const workbenchUserMessage: ChatMessage = {
    id: `wb-prompt-${now}`,
    role: 'user',
    type: 'chat',
    content: trimmedReq,
    createdAt: now,
  };

  let finalAgentText = '';
  let streamError: string | null = null;
  let lastUiUpdateAt = 0;

  await streamChatCompletion({
    profile,
    model,
    messages: [workbenchUserMessage],
    allowArchiveAccess: false,
    systemPrompt,
    thinkingLevel,
    webSearchEnabled: false,
    localWebSearch: false,
    signal,
    callbacks: {
      onToken: (accText) => {
        finalAgentText = accText;
        const tNow = Date.now();
        if (tNow - lastUiUpdateAt > 120) {
          lastUiUpdateAt = tNow;
          void updateWorkLogEntry(
            agentLogId,
            (prev) => ({
              ...prev,
              body: accText,
              isStreaming: true,
            }),
            { persist: false }
          );
        }
      },
      onComplete: (finalText) => {
        finalAgentText = finalText;
      },
      onError: (errMsg) => {
        streamError = errMsg;
      },
    },
  });

  if (streamError) {
    db = await updateWorkLogEntry(agentLogId, (prev) => ({
      ...prev,
      title: '⚠️ Werkbank-Ausführung unterbrochen',
      body: finalAgentText ? `${finalAgentText}\n\nFehler: ${streamError}` : streamError!,
      isStreaming: false,
    }));
    return {
      ok: false,
      db,
      openedSourceIds,
      proposedChanges: [],
      appliedFiles: [],
      summaryForMainChat: `⚠️ Werkbank-Lauf abgebrochen: ${streamError}`,
      rawAgentResponse: finalAgentText,
      error: streamError,
    };
  }

  const proposedChanges = parseWorkbenchFileBlocks(finalAgentText, db);
  const validProposedChanges = proposedChanges.filter((c) => !c.rejected);
  const displayAnalysisBody =
    finalAgentText
      .replace(/===\s*PATCH:[\s\S]*?(?:===\s*END[_ ]PATCH\s*===|$)/gi, '')
      .replace(/===\s*FILE:[\s\S]*?(?:===\s*END[_ ]FILE\s*===|$)/gi, '')
      .trim() ||
    (proposedChanges.length > 0
      ? `${proposedChanges.length} Datei-Änderung(en) erstellt.`
      : finalAgentText);

  db = await updateWorkLogEntry(agentLogId, (prev) => ({
    ...prev,
    body: displayAnalysisBody,
    proposedChanges: proposedChanges.length > 0 ? proposedChanges : undefined,
    isStreaming: false,
  }));

  let appliedFiles: Array<{ filePath: string; sourceId: string; version: number }> = [];
  let createdBlockId: number | undefined;

  // Step 4: Auto-Write & Versioned WORK_LOG Steno Block
  if (autoWrite && validProposedChanges.length > 0) {
    const applyRes = await applyProposedChangesToWorkbench({
      changes: validProposedChanges,
      reasonSummary: displayAnalysisBody || trimmedReq,
      workLogEntryId: agentLogId,
    });
    db = applyRes.db;
    appliedFiles = applyRes.appliedFiles;
    createdBlockId = applyRes.createdBlockId;
  } else {
    // Even without Auto-Write, create a WORK_LOG steno block every 5 work-log steps since the last steno block
    const lastStenoLogIdx = [...db.workLogMessages]
      .reverse()
      .findIndex((m) => m.kind === 'steno_created');
    const stepsSinceLastSteno =
      lastStenoLogIdx === -1 ? db.workLogMessages.length : lastStenoLogIdx;
    if (stepsSinceLastSteno >= 6 && displayAnalysisBody.length > 40) {
      const nextBlockId = db.nextBlockId;
      const summaryExcerpt = displayAnalysisBody.replace(/\s+/g, ' ').slice(0, 380);
      const stenoBlock: WorkbenchStenoBlock = {
        blockId: nextBlockId,
        blockType: 'WORK_LOG',
        title: `Werkbank-Analyse #${nextBlockId}`,
        summary: [
          `Anforderung: ${trimmedReq.replace(/\s+/g, ' ').slice(0, 180)}`,
          `Ergebnis: ${summaryExcerpt}`,
        ].join('\n'),
        linkedSourceIds: openedSourceIds,
        createdAt: Date.now(),
      };
      const stenoLogEntry: WorkbenchWorkLogEntry = {
        id: `wb-steno-${Date.now()}-${nextBlockId}`,
        kind: 'steno_created',
        title: `🧠 Neuer Stenoblock #${nextBlockId} erzeugt`,
        body: `Werkbank-Protokoll automatisch destilliert (${openedSourceIds.length} verknüpfte Quellen).`,
        openedSourceIds,
        createdBlockId: nextBlockId,
        createdAt: Date.now(),
      };
      db = await saveWorkbenchDb({
        ...db,
        nextBlockId: nextBlockId + 1,
        stenoBlocks: [...db.stenoBlocks, stenoBlock],
        workLogMessages: [...db.workLogMessages, stenoLogEntry].slice(-200),
      });
      createdBlockId = nextBlockId;
    }
  }

  // Step 5: Concise completion summary for the left main conversation chat
  const conciseNote = displayAnalysisBody.replace(/\s+/g, ' ').slice(0, 320);
  const rejectedChanges = proposedChanges.filter((c) => c.rejected);
  const summaryParts: string[] = [];
  if (appliedFiles.length > 0) {
    const fileSummary = appliedFiles
      .map((f) => `\`${f.filePath}\` (${f.sourceId}, v${f.version})`)
      .join(', ');
    const latestVersionFile = getLatestSourceForPath(db, 'src/version.ts');
    const versionMatch = latestVersionFile?.rawCode.match(
      /(?:APP_VERSION|MATRIXEL_VERSION|MATRIXEL_DISPLAY_VERSION)\s*=\s*['"`][^\d'"`]*?(\d+\.\d+\.\d+)[^'"`]*['"`]/
    );
    const activeVersionLabel = versionMatch ? `v${versionMatch[1]}` : null;
    summaryParts.push(
      `✅ **In der Werkbank ausgeführt & gespeichert:** ${conciseNote}`
    );
    summaryParts.push(`• **Geänderte Dateien:** ${fileSummary}`);
    if (activeVersionLabel) {
      summaryParts.push(
        `• **Aktuelle App-Version (src/version.ts):** \`${activeVersionLabel}\``
      );
    }
    if (createdBlockId) {
      summaryParts.push(`• **Neuer Stenoblock:** #${createdBlockId} (WORK_LOG)`);
    }
    if (rejectedChanges.length > 0) {
      summaryParts.push(
        `• **Blockiert (Schutz/Patch-Fehler):** ${rejectedChanges
          .map((r) => `\`${r.filePath}\``)
          .join(', ')}`
      );
    }
  } else if (validProposedChanges.length > 0) {
    const pendingList = validProposedChanges.map((p) => `\`${p.filePath}\``).join(', ');
    summaryParts.push(
      `🛠️ **In der Werkbank vorbereitet (Auto-Write aus):** ${conciseNote}`
    );
    summaryParts.push(
      `• **Bereit zur Übernahme im rechten Werkbank-Panel:** ${pendingList}`
    );
  } else if (rejectedChanges.length > 0) {
    const rejectedList = rejectedChanges
      .map((r) => `\`${r.filePath}\` (${r.error || 'Sicherheitssperre'})`)
      .join('; ');
    summaryParts.push(
      `⚠️ **Werkbank-Änderung blockiert:** ${rejectedList}`
    );
  } else {
    summaryParts.push(`✅ **In der Werkbank geprüft:** ${conciseNote}`);
    if (openedSources.length > 0) {
      summaryParts.push(
        `• **Aufgeschlagene Quellen:** ${openedSources
          .map((s) => `${s.sourceId} (\`${s.filePath}\`)`)
          .join(', ')}`
      );
    }
    if (createdBlockId) {
      summaryParts.push(`• **Neuer Stenoblock:** #${createdBlockId} (WORK_LOG)`);
    }
  }

  return {
    ok: true,
    db,
    openedSourceIds,
    proposedChanges,
    appliedFiles,
    createdBlockId,
    summaryForMainChat: summaryParts.join('\n'),
    rawAgentResponse: finalAgentText,
  };
}
