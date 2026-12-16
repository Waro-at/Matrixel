import { notifyLocalModelSlotClaimed } from '../../utils/cacheManager';
import { detectInitialLanguage, getLanguageOption } from '../../i18n/translations';

export function formatWorkbenchDuration(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' min';
}
function extractWorkbenchThinking(raw: string): string {
  if (!raw) return '';
  const out: string[] = [];
  const rx = /<(?:think|thinking)>([\s\S]*?)<\/(?:think|thinking)>/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(raw)) !== null) if (m[1]?.trim()) out.push(m[1].trim());
  const open = raw.replace(rx, '').match(/<(?:think|thinking)>([\s\S]*)$/i);
  if (open?.[1]?.trim()) out.push(open[1].trim());
  return out.join('\n\n').trim();
}
function getActiveWbLang(): string {
  try {
    const c = detectInitialLanguage();
    const o = getLanguageOption(c);
    return o ? o.label + ' (' + o.code + ')' : c;
  } catch { return 'Deutsch (German)'; }
}
import type { ChatMessage, EngineProfile, ThinkingDepth } from '../../types/chat';
import { streamChatCompletion } from '../../services/llmClient';
import { extractSymbolsAndImports,
  isEligibleWorkbenchFilePath, scanProjectFromServer } from './codeIngestor';
import {
  appendWorkLogEntry,
  computeFastContentHash,
  formatSourceId,
  getLatestSourceForPath,
  getSourceById,
  loadWorkbenchDb,
  exportProjectSourceZip,
  getActiveWorkbenchId,
  MATRIXEL_CORE_WORKBENCH_ID,
  acquireWorkbenchLock,
  releaseWorkbenchLock,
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
  fileSnapshots?: Array<{ path: string; beforeContent: string | null; afterContent: string; diffLines: string[] }>;
  executionTierLabel?: string;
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
 * Entfernt führende KI-Denkblöcke (<think>, <thought>, [thought]) restlos –
 * auch hinter einem optionalen Konferenz-Rollenpräfix ("[KI ...]: ") sowie bei
 * abgeschnittenen/ungeschlossenen Denkblöcken.
 */
export function stripWorkbenchThinking(raw: string): string {
  if (!raw) return '';

  const maskInline = (input: string): string =>
    input.replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));

  let rolePrefix = '';
  let working = raw.trimStart();
  const roleMatch = /^(\[(?!\/?thought\b)[^\]]+\]:\s*)/i.exec(working);
  if (roleMatch) {
    rolePrefix = roleMatch[1];
    working = working.slice(rolePrefix.length);
  }

  const closedBlockRe =
    /^\s*(?:<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>|\[thought\b[^\]]*\][\s\S]*?(?:\[\/thought\]|<\/(?:think|thought)>))/i;
  const openTagStartRe = /^\s*(?:<(?:think|thought)>|\[thought\b[^\]]*\])/i;
  const orphanCloseRe = /<\/(?:think|thought)>|\[\/thought\]/i;
  const anyOpenRe = /<(?:think|thought)>|\[thought\b[^\]]*\]/i;

  let safety = 0;
  while (safety < 12 && working.length > 0) {
    safety += 1;

    const closedMatch = closedBlockRe.exec(working);
    if (closedMatch) {
      working = working.slice(closedMatch[0].length).trimStart();
      continue;
    }

    if (safety === 1) {
      const firstFenceIdx = working.indexOf('```');
      const searchHead = maskInline(firstFenceIdx >= 0 ? working.slice(0, firstFenceIdx) : working);
      const closeMatch = orphanCloseRe.exec(searchHead);
      const openMatch = anyOpenRe.exec(searchHead);
      if (closeMatch && (!openMatch || closeMatch.index < openMatch.index)) {
        working = working.slice(closeMatch.index + closeMatch[0].length).trimStart();
        continue;
      }
    }

    const openStartMatch = openTagStartRe.exec(working);
    if (openStartMatch) {
      const afterOpen = working.slice(openStartMatch[0].length);
      const answerBoundaryMatch = /\n(?====\s*(?:PATCH|FILE):|#{1,3}\s+[^\n]+)/.exec(afterOpen);
      if (answerBoundaryMatch) {
        working = afterOpen.slice(answerBoundaryMatch.index + 1).trimStart();
      } else {
        working = '';
      }
      break;
    }

    break;
  }

  const cleaned = working.trim();
  if (!cleaned) return '';
  return rolePrefix ? `${rolePrefix}${cleaned}` : cleaned;
}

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

  const stripThinking = stripWorkbenchThinking;
  const cleanExplicitInstruction = stripThinking(explicitUserInstruction || '');

  // Case A: User clicked "🛠️ In Werkbank ausführen" on a specific assistant plan message
  if (targetAssistantMessage) {
    const fullClean = stripThinking(targetAssistantMessage.content);
    // Wenn die KI-Nachricht einen expliziten "Werkbank-Auftrag"-Block enthält, NUR diesen sauber übergeben!
    const explicitOrderMatch = fullClean.match(/(?:^|\n)#{1,4}\s*(?:🔧\s*|🛠️\s*|🔍\s*|📡\s*)?(?:Werkbank-(?:Auftrag|Lese-Auftrag|Anfrage|Röntgen)|Quellcode-Anfrage)[\s\S]*$/i);
    if (explicitOrderMatch) {
      const onlyOrder = explicitOrderMatch[0].trim().slice(0, 18000);
      return cleanExplicitInstruction
        ? `${onlyOrder}\n\nZusatzanweisung:\n${cleanExplicitInstruction}`
        : onlyOrder;
    }
    const idx = cleanChatMsgs.findIndex((m) => m.id === targetAssistantMessage.id);
    const prevUser =
      idx > 0
        ? [...cleanChatMsgs.slice(0, idx)].reverse().find((m) => m.role === 'user')
        : undefined;
    const planText = fullClean.slice(0, 18000);
    const parts: string[] = [];
    if (prevUser) {
      parts.push(`Ursprünglicher Wunsch:\n${stripThinking(prevUser.content).slice(0, 4000)}`);
    }
    parts.push(`Vereinbarter Plan / KI-Vorschlag zur Umsetzung:\n${planText}`);
    if (cleanExplicitInstruction) {
      parts.push(`Zusatzanweisung:\n${cleanExplicitInstruction}`);
    }
    return parts.join('\n\n');
  }

  // Case B: User sent an instruction (e.g. "Ja, mach das!" or a concrete order) while Werkbank-Modus was active
  const userText = cleanExplicitInstruction;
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
  const maxFiles = options?.maxFiles ?? 4;
  const maxTotalChars = options?.maxTotalChars ?? 90_000;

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
const SMART_WINDOW_MAX_PEAKS = 6;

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

  return Array.from(identifierTokens).slice(0, 180);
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
  const backtickAnchors = Array.from(requirementText.matchAll(/`([^`\n]{3,140})`/g))
    .map((m) => m[1].trim().toLowerCase())
    .filter((a) => a.length >= 4 && !a.includes('/'));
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
    for (const anc of backtickAnchors) {
      if (lowerLine.includes(anc)) {
        score += anc.length >= 16 ? 260 : 140;
      }
    }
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
    ...(selectedPeaks.length < 2
      ? [{ start: Math.max(0, totalLines - SMART_WINDOW_TAIL_LINES), end: totalLines - 1 }]
      : []),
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

interface CompassFilePlan {
  filePath: string;
  ranges?: Array<[number, number]>;
  searchTerms?: string[];
}

interface CompassDecision {
  mode: 'edit' | 'inquiry';
  files: CompassFilePlan[];
  globalSearchTerms: string[];
}

function buildtargetedWindowForSource(
  src: WorkbenchSourceRecord,
  requirementText: string,
  plan?: CompassFilePlan,
  extraSearchTerms: string[] = [],
  extraRanges: Array<[number, number]> = []
): string {
  const lines = src.rawCode.split(/\r?\n/);
  const totalLines = lines.length;
  if (totalLines <= SMART_WINDOW_MAX_FULL_LINES) {
    return lines.map((l, idx) => `${idx + 1}: ${l}`).join('\n');
  }

  const rawRanges: Array<{ start: number; end: number }> = [
    { start: 0, end: Math.min(75, totalLines - 1) },
  ];

  const allRanges = [...(plan?.ranges || []), ...extraRanges];
  for (const [rStart, rEnd] of allRanges) {
    const s = Math.max(0, Math.min(totalLines - 1, (Number(rStart) || 1) - 1));
    const e = Math.max(s, Math.min(totalLines - 1, Math.min(s + 260, (Number(rEnd) || rStart) - 1)));
    rawRanges.push({ start: s, end: e });
  }

  const terms = Array.from(
    new Set(
      [
        ...(plan?.searchTerms || []),
        ...extraSearchTerms,
        ...extractSearchKeywords(requirementText),
      ]
        .map((t) => String(t || '').trim().toLowerCase())
        .filter((t) => t.length >= 2)
    )
  ).slice(0, 36);

  if (terms.length > 0) {
    const hits: Array<{ idx: number; score: number }> = [];
    for (let i = 0; i < totalLines; i += 1) {
      const lower = lines[i].toLowerCase();
      let sc = 0;
      for (const term of terms) {
        if (lower.includes(term)) {
          const isPriorityTerm =
            (plan?.searchTerms || []).some((pt) => pt.toLowerCase() === term) ||
            extraSearchTerms.some((et) => et.toLowerCase() === term);
          sc += isPriorityTerm ? 24 : term.length >= 7 ? 8 : 4;
        }
      }
      if (sc > 0) hits.push({ idx: i, score: sc });
    }
    hits.sort((a, b) => b.score - a.score || a.idx - b.idx);
    const chosen: number[] = [];
    for (const h of hits) {
      if (chosen.length >= 7) break;
      if (chosen.every((c) => Math.abs(c - h.idx) >= 95)) {
        chosen.push(h.idx);
        rawRanges.push({
          start: Math.max(0, h.idx - 75),
          end: Math.min(totalLines - 1, h.idx + 85),
        });
      }
    }
  }

  if (rawRanges.length <= 1) {
    return extractRelevantCodeWindow(src.rawCode, requirementText, src.symbols);
  }

  rawRanges.sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const r of rawRanges) {
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end + 5) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      merged.push({ ...r });
    }
  }

  const out: string[] = [];
  const syms = src.symbols || [];
  if (syms.length > 0) {
    const symPreview = syms
      .slice(0, 95)
      .map((s) => `Z.${s.line} ${s.kind} ${s.name}`)
      .join(' | ');
    out.push(`// === WERKSTATT-WEGWEISER (${syms.length} Symbole, Gesamt: ${totalLines} Zeilen) ===`);
    out.push(`// ${symPreview}`);
    out.push('');
  } else {
    out.push(`// === GEZIELTES ZEILEN-FENSTER (Gesamt: ${totalLines} Zeilen) ===`);
  }

  for (let idx = 0; idx < merged.length; idx += 1) {
    const range = merged[idx];
    if (idx > 0) {
      const skippedStart = merged[idx - 1].end + 2;
      const skippedEnd = range.start;
      if (skippedEnd >= skippedStart) {
        out.push(`// ... [Zeilen ${skippedStart}–${skippedEnd} ausgelassen – bei Bedarf mit === READ: ${src.filePath}:${skippedStart}-${Math.min(skippedEnd, skippedStart + 220)} === nachblättern!] ...`);
      }
    }
    for (let ln = range.start; ln <= range.end; ln += 1) {
      out.push(`${ln + 1}: ${lines[ln]}`);
    }
  }
  const lastEnd = merged[merged.length - 1].end + 1;
  if (lastEnd < totalLines) {
    out.push(`// ... [Zeilen ${lastEnd + 1}–${totalLines} ausgelassen – bei Bedarf mit === READ: ${src.filePath}:${lastEnd + 1}-${Math.min(totalLines, lastEnd + 220)} === nachblättern!] ...`);
  }

  return out.join('\n');
}

async function runMemoryCompassSelection(params: {
  db: WorkbenchDatabase;
  requirement: string;
  profile: any;
  model: string;
  signal?: AbortSignal;
}): Promise<CompassDecision | null> {
  const { db, requirement, profile, model, signal } = params;
  const latestSources = db.sources.filter((s) => s.isLatest);
  if (latestSources.length === 0) return null;

  const catalogLines = latestSources.map((s) => {
    const topSyms = (s.symbols || [])
      .slice(0, 18)
      .map((sym) => `${sym.name}@Z${sym.line}`)
      .join(', ');
    const relImports = (s.imports || [])
      .filter((imp) => imp.startsWith('.'))
      .slice(0, 6)
      .join(', ');
    return `- ${s.filePath} (${s.lineCount} Z.)${topSyms ? ` | Symbole: ${topSyms}` : ''}${relImports ? ` | nutzt: ${relImports}` : ''}`;
  });

  const recentWork = [...db.stenoBlocks]
    .filter((b) => b.blockType === 'WORK_LOG')
    .sort((a, b) => a.blockId - b.blockId)
    .slice(-8)
    .map((b) => `[#${b.blockId}] ${b.title}: ${b.summary.replace(/\s+/g, ' ').slice(0, 160)}`);

  const compassSystem = [
    'Du bist der interne Datei- & Zeilen-Kompass des Matrixel Werkbank-Gedächtnisses.',
    'Wähle anhand des Projekt-Verzeichnisses SINNGEMÄSS die passenden Dateien (max. 7, inklusive zusammengehöriger Partner-Dateien!) sowie technische Code-Suchbegriffe und Zeilenbereiche für große Dateien aus.',
    'Entscheide außerdem:',
    '- "mode": "inquiry" NUR wenn der Nutzer ausschließlich eine Frage stellt, eine Prüfung/Diagnose/Auskunft möchte und ausdrücklich KEINE Datei-Änderung verlangt.',
    '- "mode": "edit" sobald etwas eingebaut, repariert, geändert, angepasst oder aktualisiert werden soll.',
    'Antworte NUR mit einem einzigen gültigen JSON-Objekt ohne Markdown-Erklärung:',
    '{"mode":"edit","globalSearchTerms":["technischerBegriff1","jsxTagOderCssKlasse"],"files":[{"filePath":"src/...","ranges":[[1,90],[400,560]],"searchTerms":["funktionsName","cssKlasse"]}]}',
  ].join('\n');

  const compassUserContent = [
    `PROJEKT-GEDÄCHTNIS (${latestSources.length} aktive Dateien):\n${catalogLines.join('\n')}`,
    recentWork.length > 0 ? `\nLETZTE WERKSTATT-AKTIVITÄTEN (ALT -> NEU):\n${recentWork.join('\n')}` : '',
    `\nAKTUELLER AUFTRAG:\n${requirement}`,
  ].join('\n');

  let raw = '';
  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => timeoutCtrl.abort(), 22000);
  const onAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await streamChatCompletion({
      profile: { ...profile, temperature: 0.1, numCtx: Math.max(profile.numCtx ?? 0, 32768) },
      model,
      messages: [
        {
          id: `wb-compass-${Date.now()}`,
          role: 'user',
          type: 'chat',
          content: compassUserContent,
          createdAt: Date.now(),
        },
      ],
      allowArchiveAccess: false,
      systemPrompt: compassSystem,
      thinkingLevel: 'MINIMAL',
      webSearchEnabled: false,
      localWebSearch: false,
      signal: timeoutCtrl.signal,
      callbacks: {
        onToken: (acc) => {
          raw = acc;
        },
        onComplete: (finalText) => {
          raw = finalText;
        },
        onError: () => {},
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  const cleaned = stripWorkbenchThinking(raw).trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    const mode: 'edit' | 'inquiry' = parsed.mode === 'inquiry' ? 'inquiry' : 'edit';
    const globalSearchTerms = Array.isArray(parsed.globalSearchTerms)
      ? parsed.globalSearchTerms.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 16)
      : [];
    const files: CompassFilePlan[] = Array.isArray(parsed.files)
      ? parsed.files
          .filter((f: any) => f && typeof f.filePath === 'string')
          .slice(0, 7)
          .map((f: any) => ({
            filePath: String(f.filePath).trim().replace(/^\/+/, ''),
            ranges: Array.isArray(f.ranges)
              ? f.ranges
                  .filter((r: any) => Array.isArray(r) && r.length >= 2)
                  .map((r: any) => [Number(r[0]) || 1, Number(r[1]) || Number(r[0]) + 160] as [number, number])
                  .slice(0, 6)
              : [],
            searchTerms: Array.isArray(f.searchTerms)
              ? f.searchTerms.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 12)
              : [],
          }))
      : [];
    return { mode, files, globalSearchTerms };
  } catch {
    return null;
  }
}

function parseFollowUpReadRequests(text: string): Array<{
  kind: 'read' | 'search';
  filePath: string;
  startLine?: number;
  endLine?: number;
  query?: string;
}> {
  const clean = stripWorkbenchThinking(text);
  const requests: Array<{
    kind: 'read' | 'search';
    filePath: string;
    startLine?: number;
    endLine?: number;
    query?: string;
  }> = [];

  for (const m of clean.matchAll(/===\s*READ:\s*([^:=\n]+?):(\d+)-(\d+)\s*===/gi)) {
    requests.push({
      kind: 'read',
      filePath: m[1].trim().replace(/^\/+/, ''),
      startLine: Math.max(1, parseInt(m[2], 10)),
      endLine: Math.max(1, parseInt(m[3], 10)),
    });
  }
  for (const m of clean.matchAll(/===\s*SEARCH:\s*([^:=\n]+?):([^=\n]+?)\s*===/gi)) {
    requests.push({
      kind: 'search',
      filePath: m[1].trim().replace(/^\/+/, ''),
      query: m[2].trim(),
    });
  }
  return requests.slice(0, 8);
}

function buildFollowUpExcerptMessage(
  db: WorkbenchDatabase,
  requests: ReturnType<typeof parseFollowUpReadRequests>
): { content: string; labels: string[]; newlyOpened: WorkbenchSourceRecord[] } {
  const latestSources = db.sources.filter((s) => s.isLatest);
  const parts: string[] = [];
  const labels: string[] = [];
  const newlyOpened: WorkbenchSourceRecord[] = [];

  for (const req of requests) {
    const src =
      latestSources.find((s) => s.filePath === req.filePath) ||
      latestSources.find((s) => s.filePath.toLowerCase().endsWith(req.filePath.toLowerCase()));
    if (!src) {
      parts.push(`### ${req.filePath}: Datei nicht im Projekt-Gedächtnis gefunden.`);
      continue;
    }
    newlyOpened.push(src);
    const lines = src.rawCode.split(/\r?\n/);

    if (req.kind === 'read' && req.startLine && req.endLine) {
      const s = Math.max(1, Math.min(lines.length, req.startLine));
      const e = Math.max(s, Math.min(lines.length, Math.min(s + 320, req.endLine)));
      const slice = lines
        .slice(s - 1, e)
        .map((l, idx) => `${s + idx}: ${l}`)
        .join('\n');
      labels.push(`${src.filePath} (Z. ${s}–${e})`);
      parts.push(`### NACHGEBLÄTTERT ${src.filePath} [Zeilen ${s}–${e} von ${lines.length}]:\n\`\`\`\n${slice}\n\`\`\``);
    } else if (req.kind === 'search' && req.query) {
      const qLower = req.query.toLowerCase();
      const hitIndices: number[] = [];
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].toLowerCase().includes(qLower)) {
          if (hitIndices.every((prev) => Math.abs(prev - i) >= 70)) {
            hitIndices.push(i);
            if (hitIndices.length >= 4) break;
          }
        }
      }
      if (hitIndices.length === 0) {
        labels.push(`${src.filePath} („${req.query}“: 0 Treffer)`);
        parts.push(`### SUCHE IN ${src.filePath} nach "${req.query}": Keine Zeile gefunden.`);
      } else {
        const snippets = hitIndices.map((idx) => {
          const s = Math.max(0, idx - 45);
          const e = Math.min(lines.length - 1, idx + 55);
          const block = lines
            .slice(s, e + 1)
            .map((l, k) => `${s + k + 1}: ${l}`)
            .join('\n');
          return `// Treffer um Zeile ${idx + 1}:\n${block}`;
        });
        labels.push(`${src.filePath} („${req.query}“ @ Z. ${hitIndices.map((h) => h + 1).join(', ')})`);
        parts.push(`### SUCHTREFFER IN ${src.filePath} nach "${req.query}":\n\`\`\`\n${snippets.join('\n// ---\n')}\n\`\`\``);
      }
    }
  }

  return {
    content: [
      'Hier sind die angeforderten Original-Zeilen aus den Projektdateien:',
      ...parts,
      '',
      'Setze den Auftrag jetzt präzise anhand dieser Original-Zeilen um (mit === PATCH: ... === bzw. === AUSKUNFT === bei reiner Frage) und schließe mit der ehrlichen Ergebnis-Checkliste ab.',
    ].join('\n\n'),
    labels,
    newlyOpened,
  };
}

function buildWorkbenchSystemPrompt(params: {
  db: WorkbenchDatabase;
  orderedBlocks: WorkbenchStenoBlock[];
  openedSources: WorkbenchSourceRecord[];
  requirementText: string;
  compassPlanMap?: Map<string, CompassFilePlan>;
  globalSearchTerms?: string[];
  isInquiryMode?: boolean;
}): string {
  const {
    db,
    orderedBlocks,
    openedSources,
    requirementText,
    compassPlanMap,
    globalSearchTerms = [],
    isInquiryMode = false,
  } = params;

  const seenFilePaths = new Set<string>();
  const selectedBlocks = [];
  for (const block of orderedBlocks) {
    if (selectedBlocks.length >= 145) break;
    const linkedFiles = block.linkedSourceIds.map((sid) => getSourceById(db, sid)).filter((s): s is WorkbenchSourceRecord => Boolean(s));
    if (block.blockType === 'INITIAL_SCAN' && linkedFiles.length === 1 && seenFilePaths.has(linkedFiles[0].filePath)) continue;
    for (const lf of linkedFiles) seenFilePaths.add(lf.filePath);
    selectedBlocks.push({ block, linkedFiles });
  }
  selectedBlocks.sort((a, b) => a.block.blockId - b.block.blockId);
  const tocLines: string[] = selectedBlocks.map(({ block, linkedFiles }) => {
    const srcTag = linkedFiles.map((lf) => `${lf.sourceId} (${lf.filePath} v${lf.version}${lf.isLatest ? '*' : ''})`).join(', ');
    return `[#${block.blockId} | ${block.blockType}] ${block.title}${srcTag ? ` -> ${srcTag}` : ''}: ${block.summary.replace(/\s+/g, ' ').slice(0, 720)}`;
  });

  const openedSections = openedSources.map((src, idx) => {
    const maxCharsForSource = src.lineCount > 450 ? 34_000 : idx === 0 ? 34_000 : 22_000;
    const fullNumbered = src.rawCode
      .split(/\r?\n/)
      .map((line, lineIdx) => `${lineIdx + 1}: ${line}`)
      .join('\n');
    const fitsFullWithinLimit = fullNumbered.length <= maxCharsForSource;
    const windowTag = fitsFullWithinLimit ? 'Vollständig' : 'Gezieltes Zeilen-Fenster';
    const header = `### ${src.sourceId}: ${src.filePath} (v${src.version}, ${src.lineCount} Zeilen, ${windowTag}, isLatest=true)`;
    const filePlan = compassPlanMap?.get(src.filePath);
    const codeView = fitsFullWithinLimit
      ? fullNumbered
      : buildtargetedWindowForSource(
          src,
          requirementText,
          filePlan,
          globalSearchTerms
        ).slice(0, maxCharsForSource);
    return `${header}\n\`\`\`\n${codeView}\n\`\`\``;
  });

  return [
    'Du bist der interne **Matrixel Werkbank-Entwickler-Agent** im rechten Split-Screen-Logenplatz.',
    'Du arbeitest streng fokussiert auf Quellcode, Architektur und fertige Datei-Änderungen (KEIN Smalltalk).',
    'Antworte AUSSCHLIESSLICH auf Deutsch (präzise, technisch, direkt – verfasse Zusammenfassungen, Diagnosen und Protokolle niemals auf Englisch).',
    '',
    'WICHTIGE NACHBLÄTTER- & AUSKUNFTS-FÄHIGKEITEN:',
    '- NACHBLÄTTERN BEI AUSGELASSENEN ZEILEN (NIEMALS BLIND RATEN!): Wenn die benötigte Stelle in einer großen Datei in einem ausgelassenen Bereich liegt oder du eine weitere Projektdatei einsehen musst, gib KEINEN geratenen Patch aus! Antworte stattdessen NUR mit bis zu 5 Nachblätter-Befehlen (ein Befehl pro Zeile):',
    '  === READ: pfad/zur/datei.tsx:8700-8920 ===',
    '  === SEARCH: pfad/zur/datei.tsx:exakterSuchbegriffImCode ===',
    '  Die Werkbank schlägt dir diese Original-Zeilen sofort live nach und legt sie dir im selben Lauf vor!',
    '- AUSKUNFTS-/DIAGNOSE-AUFTRÄGE OHNE DATEI-ÄNDERUNG: Wenn der Auftrag eine reine Frage/Prüfung/Diagnose ohne gewünschte Datei-Änderung ist (oder als Modus AUSKUNFT markiert ist), beginne deine finale Antwort mit der Zeile === AUSKUNFT === und antworte klar auf Deutsch ohne PATCH/FILE-Blöcke.',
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
    '=== WERKBANK-INHALTSVERZEICHNIS (ALT → NEU, * = isLatest) ===',
    tocLines.length > 0 ? tocLines.join('\n') : '(Werkbank-Datenbank ist noch leer – bitte Projekt im Gedächtnis-Inspektor einlesen.)',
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
  if (/^<<<SEARCH\s*$|^>>>REPLACE\s*$|^===\s*$/m.test(normalizedReplace)) {
    console.warn("[Workbench] Abgelehnt: Unvollständiger Patch-Block mit rohen Trennzeichen.");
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

  // Helper: strip accidental leading/trailing ```lang fences inside SEARCH/REPLACE hunks (common in 14B coder models)
  const stripInnerHunkFence = (txt: string): string => {
    let s = txt.replace(/^\s*```[a-zA-Z0-9_-]*\r?\n/, '');
    s = s.replace(/\r?\n```\s*$/, '');
    return s;
  };

  // 1. Parse surgical === PATCH: pfad === (or ### PATCH: pfad) blocks
  const patchBlockRegex =
    /(?:===|###)\s*PATCH:\s*([^\r\n=]+?)(?:\s*===)?\s*\r?\n([\s\S]*?)(?=(?:\r?\n===\s*END[_ ]PATCH\s*===)|(?:\r?\n(?:===|###)\s*(?:PATCH|FILE):)|$)/gi;

  let patchMatch: RegExpExecArray | null;
  while ((patchMatch = patchBlockRegex.exec(rawText)) !== null) {
    const normalizedPath = normalizeWorkbenchPath(patchMatch[1]);
    const patchBody = unwrapOptionalCodeFence(patchMatch[2]);

    if (!normalizedPath || !patchBody.trim() || !isEligibleWorkbenchFilePath(normalizedPath)) {
      continue;
    }

    const hunkRegex =
      /<{3,7}\s*SEARCH\r?\n([\s\S]*?)\r?\n={3,7}\r?\n([\s\S]*?)(?:\r?\n)?>>+>\s*(?:REPLACE)?/g;
    const hunks: Array<{ search: string; replace: string }> = [];
    let hunkMatch: RegExpExecArray | null;
    while ((hunkMatch = hunkRegex.exec(patchBody)) !== null) {
      hunks.push({
        search: stripInnerHunkFence(hunkMatch[1]),
        replace: stripInnerHunkFence(hunkMatch[2]),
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

    // Mark previous version(s) as non-latest and keep only 1 predecessor
    for (let i = nextSources.length - 1; i >= 0; i -= 1) {
      if (nextSources[i].filePath === chg.filePath) {
        if (nextSources[i].isLatest) {
          nextSources[i] = { ...nextSources[i], isLatest: false };
        } else {
          nextSources.splice(i, 1);
        }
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

          for (let i = nextSources.length - 1; i >= 0; i -= 1) {
            if (nextSources[i].filePath === 'src/version.ts') {
              if (nextSources[i].isLatest) {
                nextSources[i] = { ...nextSources[i], isLatest: false };
              } else {
                nextSources.splice(i, 1);
              }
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
    const fileListStr = appliedFiles
      .map((f) => `${f.filePath} (${f.sourceId}, v${f.version})`)
      .join(', ');
    const stenoTitle =
      appliedFiles.length === 1
        ? `Fertigung: ${appliedFiles[0].filePath} (v${appliedFiles[0].version})`
        : `Fertigungs-Protokoll (${appliedFiles.length} Dateien)`;

    nextWorkLog.push({
      id: `wb-steno-${Date.now()}`,
      kind: 'agent_output',
      title: `🧠 ${stenoTitle}`,
      body: `Verknüpfte Quellen: ${fileListStr}`,
      openedSourceIds: appliedFiles.map((f) => f.sourceId),
      createdAt: Date.now(),
    });
  }

  currentDb = await saveWorkbenchDb({
    ...currentDb,
    nextSourceSeq,
    sources: nextSources,
    stenoBlocks: [],
    workLogMessages: nextWorkLog.slice(-40),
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
export interface WorkbenchRunStats {
  completedAt: number;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  tokensPerSec?: number;
  llmDurationMs?: number;
  totalDurationMs: number;
  sourcesLoaded: number;
  stenoBlocksCount: number;
}

/**
 * Erkennt natürlichsprachliche Quellcode-Anfragen / Lese-Aufträge an die Werkbank
 * (mit oder ohne Röntgen-/Lese-Stichwort), damit die Werkbank-KI exakt die gewünschten
 * Codezeilen an den Haupt-Chat liefert, ohne Dateien zu verändern.
 */
function detectNaturalCodeDeliveryIntent(reqText: string): boolean {
  const t = reqText.trim();
  if (!t) return false;
  // Explizite Überschriften / Marker
  if (/(?:werkbank-lese-auftrag|quellcode-anfrage|werkbank-röntgen|nur\s+auslesen|keine\s+datei(?:en)?\s+ändern|ohne\s+(?:etwas|was|dateien?)\s+zu\s+ändern|nichts\s+ändern)/i.test(t)) {
    return true;
  }
  // Natürliche Bitten um Codezeilen / Funktionen / Stellen (sofern kein klarer Umbau-Befehl überwiegt)
  const asksForCodeDelivery =
    /(?:liefer(?:e|n|t)?\s+(?:mir|uns|dem\s+chat)?[^.\n]{0,50}(?:code|zeilen|quellcode|funktion|stelle|ausschnitt)|zeig(?:e)?\s+(?:mir|uns)\s+(?:bitte\s+)?(?:die\s+)?(?:zeilen?|codezeilen|funktion|stelle|quellcode|inhalt)|gib\s+(?:mir|uns)\s+(?:bitte\s+)?[^.\n]{0,40}(?:zeilen?|code|quellcode|funktion|aus)|wo\s+(?:steht|sitzt|befindet\s+sich|wird)\b|wie\s+sieht\s+[^?\n]{2,60}\s+aus\??|suche\s+in\s+[^.\n]{2,60}\s+nach)/i.test(t);
  const explicitBuildVerb =
    /\b(?:baue\s+ein|implementiere|füge\s+hinzu|ersetze\s+in|repariere\s+jetzt|ändere\s+die\s+datei|speichere\s+in)\b/i.test(t);
  return asksForCodeDelivery && !explicitBuildVerb;
}

function extractExplicitlyMentionedSources(
  db: WorkbenchDatabase,
  reqText: string
): WorkbenchSourceRecord[] {
  const latest = db.sources.filter((s) => s.isLatest);
  const hits: WorkbenchSourceRecord[] = [];
  const seen = new Set<string>();
  const pathTokens = Array.from(
    reqText.matchAll(/([a-zA-Z0-9_./-]+\.(?:tsx?|jsx?|cjs|mjs|js|css|json|md|html))/g)
  ).map((m) => m[1].replace(/^`|`$/g, '').trim());
  for (const tok of pathTokens) {
    const low = tok.toLowerCase();
    const exact =
      latest.find((s) => s.filePath.toLowerCase() === low) ||
      latest.find((s) => s.filePath.toLowerCase().endsWith('/' + low) || s.filePath.toLowerCase().endsWith(low));
    if (exact && !seen.has(exact.sourceId)) {
      seen.add(exact.sourceId);
      hits.push(exact);
    }
  }
  return hits;
}

function isPlausibleRepoPath(fp: string): boolean {
  if (!fp || fp.length < 3 || fp.length > 160) return false;
  if (/[:*?"<>|\r\n]/.test(fp) || /\s{2,}/.test(fp)) return false;
  return /[./]/.test(fp) && !fp.startsWith(' ') && !fp.endsWith('.');
}

export async function executeWorkbenchTask(params: {
  requirement: string;
  sourceConversationId?: string;
  sourceConversationTitle?: string;
  profile: EngineProfile;
  model: string;
  availableProfiles?: EngineProfile[];
  validModelSpecs?: string[];
  thinkingLevel: ThinkingDepth;
  autoWrite: boolean;
  signal: AbortSignal;
  onProgress?: (step: {
    id: string;
    label: string;
    status: 'running' | 'done' | 'error';
    filePath?: string;
    detail?: string;
  }) => void;
}): Promise<WorkbenchTaskExecutionResult & {
  summaryText?: string;
  zipArtifact?: { fileName: string; downloadUrl: string };
  runStats?: WorkbenchRunStats;
}> {
  const {
    requirement,
    sourceConversationId,
    sourceConversationTitle,
    profile,
    model,
    thinkingLevel,
    autoWrite,
    signal,
    onProgress,
  } = params;

  const useLegacyV1 = Boolean((globalThis as Record<string, unknown>).__MATRIXEL_WB_V1__);
  if (!useLegacyV1) {
    const { runWorkbenchV2Orchestrator } = await import('./v2/wbOrchestrator');
    return runWorkbenchV2Orchestrator(params, {
      applyProposedChangesToWorkbench,
      detectNaturalCodeDeliveryIntent,
      stripWorkbenchThinking,
      getWorkbenchAgentSettings,
    });
  }

  const trimmedReq = requirement.trim();
  const now = Date.now();
  const lockHolder = sourceConversationTitle || sourceConversationId || 'Werkbank';
  const lockRes = await acquireWorkbenchLock(lockHolder);
  if (!lockRes.ok) {
    const busyMsg = `⏳ Diese Projekt-Werkstatt arbeitet gerade noch für „${lockRes.lockedBy || 'einen anderen Lauf'}“. Bitte kurz warten.`;
    onProgress?.({ id: 'lock', label: busyMsg, status: 'error' });
    const fallbackDb = await loadWorkbenchDb();
    return {
      ok: false,
      db: fallbackDb,
      openedSourceIds: [],
      proposedChanges: [],
      appliedFiles: [],
      summaryForMainChat: busyMsg,
      summaryText: busyMsg,
      rawAgentResponse: '',
      error: busyMsg,
    };
  }

  try {
    onProgress?.({
      id: 'source-sync',
      label: 'Gleiche Projekt-Quellen mit Festplatte ab…',
      status: 'running',
    });

    if (getActiveWorkbenchId() === MATRIXEL_CORE_WORKBENCH_ID) {
      try {
        const syncRes = await scanProjectFromServer((prog) => {
          if (prog.total > 0) {
            onProgress?.({
              id: 'source-sync',
              label: `Gleiche Projekt-Quellen ab… (${prog.processed}/${prog.total})`,
              status: 'running',
            });
          }
        });
        const changedTotal = syncRes.addedFiles + syncRes.updatedFiles;
        onProgress?.({
          id: 'source-sync',
          label:
            changedTotal > 0
              ? `Quellen aktualisiert (${syncRes.updatedFiles} geändert, ${syncRes.addedFiles} neu · ${syncRes.scannedCount} Dateien)`
              : `Quellen aktuell (${syncRes.unchangedFiles} Projekt-Dateien synchron)`,
          status: 'done',
        });
      } catch {
        onProgress?.({ id: 'source-sync', label: 'Vorhandenen Quellen-Stand verwendet', status: 'done' });
      }
    } else {
      onProgress?.({ id: 'source-sync', label: 'Projekt-Werkstatt bereit', status: 'done' });
    }

    onProgress?.({
      id: 'plan',
      label: 'Suche passende Dateien für deinen Auftrag…',
      status: 'running',
    });

    let db = await loadWorkbenchDb();
    if (Array.isArray(db.sources)) {
      db = {
        ...db,
        sources: db.sources.map((s: any, idx: number) => ({
          ...s,
          sourceId: s.sourceId || s.id || `SRC-${idx + 1}`,
          rawCode: typeof s.rawCode === 'string' ? s.rawCode : (typeof s.content === 'string' ? s.content : ''),
          symbols: Array.isArray(s.symbols) ? s.symbols : [],
        })),
      };
    }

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

    onProgress?.({
      id: 'plan',
      label: 'Kompass prüft Werkbank-Gedächtnis & Datei-Zusammenhänge…',
      status: 'running',
    });

    const _skipCmp = extractExplicitlyMentionedSources(db, trimmedReq).length > 0 && (detectNaturalCodeDeliveryIntent(trimmedReq) || profile.provider === "ollama" || profile.provider === "openai-compatible");
    const compass = _skipCmp ? { mode: detectNaturalCodeDeliveryIntent(trimmedReq) ? ("inquiry" as const) : ("build" as const), files: [], globalSearchTerms: [] } : await runMemoryCompassSelection({
      db,
      requirement: trimmedReq,
      profile,
      model,
      signal,
    });

    const fallbackResolved = resolveRelevantSourcesForRequirement(db, trimmedReq, {
      maxFiles: 6,
      maxTotalChars: 135_000,
    });
    const orderedLatestBlocks = fallbackResolved.orderedLatestBlocks;
    const compassPlanMap = new Map<string, CompassFilePlan>();
    const latestByPath = new Map<string, WorkbenchSourceRecord>();
    for (const s of db.sources.filter((x) => x.isLatest)) {
      latestByPath.set(s.filePath, s);
    }

    const naturalCodeInquiry = detectNaturalCodeDeliveryIntent(trimmedReq);
    const explicitMentionedSources = extractExplicitlyMentionedSources(db, trimmedReq);
    const isLocalModelRun = profile.provider === 'ollama' || profile.provider === 'openai-compatible';

    const mergedOpened: WorkbenchSourceRecord[] = [];
    const seenSourceIds = new Set<string>();

    for (const exSrc of explicitMentionedSources) {
      if (!seenSourceIds.has(exSrc.sourceId)) {
        seenSourceIds.add(exSrc.sourceId);
        mergedOpened.push(exSrc);
      }
    }

    // Bei lokalen Modellen oder reinen Quellcode-Anfragen mit explizit genannten Dateinamen KEINEN unnötigen 6-Dateien-Beifang laden!
    const restrictToExplicitFiles =
      explicitMentionedSources.length > 0 && (naturalCodeInquiry || isLocalModelRun);

    if (!restrictToExplicitFiles && compass && compass.files.length > 0) {
      for (const fpPlan of compass.files) {
        const exact =
          latestByPath.get(fpPlan.filePath) ||
          Array.from(latestByPath.values()).find((cand) =>
            cand.filePath.toLowerCase().endsWith(fpPlan.filePath.toLowerCase())
          );
        if (exact && !seenSourceIds.has(exact.sourceId)) {
          seenSourceIds.add(exact.sourceId);
          mergedOpened.push(exact);
          compassPlanMap.set(exact.filePath, fpPlan);
        }
      }
    }

    const maxAutoFiles = restrictToExplicitFiles
      ? explicitMentionedSources.length
      : isLocalModelRun
        ? 3
        : 7;

    for (const fb of fallbackResolved.openedSources) {
      if (mergedOpened.length >= maxAutoFiles) break;
      if (!seenSourceIds.has(fb.sourceId)) {
        seenSourceIds.add(fb.sourceId);
        mergedOpened.push(fb);
      }
    }

    const openedSources = mergedOpened;
    const openedSourceIds = openedSources.map((s) => s.sourceId);

    onProgress?.({
      id: 'plan',
      label:
        openedSources.length > 0
          ? `${openedSources.length} Projektdatei(en) im Hintergrund geladen: ${openedSources.map((s) => s.filePath).slice(0, 4).join(', ')}`
          : `Projekt-Übersicht geladen (${orderedLatestBlocks.length} Blöcke)`,
      status: 'done',
    });

    const agentLogId = `wb-agent-${now + 2}`;
    await appendWorkLogEntry(
      {
        id: agentLogId,
        kind: 'agent_output',
        title: `🔧 Werkbank-Ausführung (${model})`,
        body: 'Setze Änderungen um…',
        openedSourceIds,
        isStreaming: true,
        createdAt: now + 2,
      },
      { persist: false }
    );

    const agentSettings = getWorkbenchAgentSettings();
    const isDetailedMode = agentSettings.detailLevel === 'detailed';
    const maxRunMinutes = Math.min(180, Math.max(5, Math.round(agentSettings.maxRunMinutes || 60)));
    const wrapUpMinutes = maxRunMinutes <= 10 ? Math.max(2, maxRunMinutes - 2) : maxRunMinutes - Math.min(5, Math.max(2, Math.round(maxRunMinutes * 0.08)));
    const activeLang = getActiveWbLang();
    const languageAndTimeRule = `\n\nSPRACHE & ETAPPEN-ZEITRAHMEN:
- AKTIVE NUTZERSPRACHE: ${activeLang}. Schreibe Arbeitsplan, Überlegungen (<think>) und Ergebnis-Checkliste durchgehend auf ${activeLang}!
- ZEITBUDGET DIESER ETAPPE: Maximal ${maxRunMinutes}:00 min (geordneter Abschluss ab ${wrapUpMinutes}:00 min). Falls der Auftrag größer ist, stelle alles Begonnene vor Minute ${wrapUpMinutes} kompilierbar fertig, hake Erledigtes mit "- ✅ " ab und liste den Rest unter "### Offen für Anlauf 2:" auf!`;

    const styleInstruction = "\n\nWICHTIGE AUSGABE-REGELN:\n1. ALLERERSTER SCHRITT (BEVOR du nachblätterst oder Code ausgibst!): Schreibe sofort in 1–2 kurzen Sätzen in eigenen Worten, WELCHEN AUFTRAG du verstanden hast (das Ziel, NICHT deine technischen Schritte!).\n2. Gib danach deine === PATCH: dateipfad === Blöcke aus.\n3. Am Ende ehrliche Checkliste in Vergangenheitsform mit - ✅ oder - ❌.\n";
    notifyLocalModelSlotClaimed(profile.provider, model, '__workbench__');
    const isInquiryIntent = naturalCodeInquiry || compass?.mode === 'inquiry';
    const inquiryDeliveryInstruction = "\n\nREGELN QUELLCODE-LIEFERUNG (TURBO-ZEIGER-MODUS):\n1. Schreibe ZUERST in 1–2 Sätzen in eigenen Worten, welchen Auftrag du verstanden hast!\n2. Ändere KEINE Dateien!\n3. Schreibe danach === AUSKUNFT === und tippe NIEMALS lange Codeblöcke selbst ab! Gib stattdessen für jede gefundene Stelle nur 1 kurzen Erklärsatz und exakt den Zeiger:\n=== ZEIGE: exakter/dateipfad.ts:StartZeile-EndZeile ===\n(Das System fügt dort automatisch in 0,001 s die echten Originalzeilen ein! Maximal 15 Zeilen Text insgesamt ausgeben!)";
    const systemPrompt =
      buildWorkbenchSystemPrompt({
        db,
        orderedBlocks: orderedLatestBlocks,
        openedSources,
        requirementText: trimmedReq,
        compassPlanMap,
        globalSearchTerms: compass?.globalSearchTerms || [],
        isInquiryMode: isInquiryIntent,
      }) +
      languageAndTimeRule +
      (isInquiryIntent ? inquiryDeliveryInstruction : styleInstruction);
    const _stopWords = new Set(["bitte","liefere","zeigen","zeig","suche","alles","datei","dateien","zeile","zeilen","zeilennummern","original","originalzeilen","ohne","aenderung","änderung","quellcode","anfrage","architekt","haupt","chat","damit","prüfen","pruefen","kann","werden","wird","oder","sowie","rund","kontext","stellen","allen","alle","verwendet","vorkommen","projekt","werkbank","auskunft","read","search","patch"]);
    const _backtickTerms: string[] = [];
    const _btRe = /\x60([^\x60\n]{2,80})\x60|"([^"\n]{3,80})"/g;
    let _bm: RegExpExecArray | null;
    while ((_bm = _btRe.exec(trimmedReq)) !== null) {
      const raw = (_bm[1] || _bm[2] || "").trim();
      if (raw && !raw.includes("/") && !raw.startsWith("===")) _backtickTerms.push(raw);
    }
    const _camelTerms = (trimmedReq.match(/\b[a-zA-Z_$][a-zA-Z0-9_$]{3,}\b/g) || []).filter((w) => !_stopWords.has(w.toLowerCase()) && (/[A-Z_]/.test(w) || w.length >= 6));
    const _houndTerms = Array.from(new Set([..._backtickTerms, ..._camelTerms])).slice(0, 18);
    const _rangeRe = /\b(\d{1,5})\s*[-–]\s*(\d{1,5})\b/g;
    const _explicitRanges: Array<[number, number]> = [];
    let _rm: RegExpExecArray | null;
    while ((_rm = _rangeRe.exec(trimmedReq)) !== null) {
      const a = parseInt(_rm[1], 10), b = parseInt(_rm[2], 10);
      if (a > 0 && b >= a && b - a <= 900) _explicitRanges.push([a, b]);
    }
    if (isInquiryIntent && explicitMentionedSources.length === 0 && _houndTerms.length > 0) {
      const scored = Array.from(latestByPath.values()).map((cand) => {
        let score = 0;
        const low = cand.rawCode.toLowerCase();
        for (const ht of _houndTerms) {
          if (cand.rawCode.includes(ht)) score += _backtickTerms.includes(ht) ? 8 : 3;
          else if (low.includes(ht.toLowerCase())) score += 1;
        }
        return { cand, score };
      }).filter((x) => x.score >= 3).sort((a, b) => b.score - a.score).slice(0, 5);
      if (scored.length > 0) {
        openedSources.length = 0;
        openedSourceIds.length = 0;
        for (const sc of scored) { openedSources.push(sc.cand); openedSourceIds.push(sc.cand.sourceId); }
      }
    }
    const _buildHoundView = (src: WorkbenchSourceRecord, maxChars: number): { full: boolean; text: string } => {
      const lines = src.rawCode.split(/\r?\n/);
      const fullNum = lines.map((ln, i) => (i + 1) + ": " + ln).join("\n");
      if (fullNum.length <= maxChars) return { full: true, text: fullNum };
      const spans: Array<[number, number]> = [..._explicitRanges];
      const terms = _houndTerms.length > 0 ? _houndTerms : (compass?.globalSearchTerms || []);
      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        const lnLow = ln.toLowerCase();
        if (terms.some((t) => ln.includes(t) || (t.length >= 5 && lnLow.includes(t.toLowerCase())))) {
          spans.push([Math.max(1, i + 1 - 24), Math.min(lines.length, i + 1 + 28)]);
        }
      }
      if (spans.length === 0) {
        return { full: false, text: buildtargetedWindowForSource(src, trimmedReq, compassPlanMap?.get(src.filePath), compass?.globalSearchTerms || []).slice(0, maxChars) };
      }
      spans.sort((a, b) => a[0] - b[0]);
      const merged: Array<[number, number]> = [spans[0]];
      for (let k = 1; k < spans.length; k++) {
        const last = merged[merged.length - 1];
        if (spans[k][0] <= last[1] + 4) last[1] = Math.max(last[1], spans[k][1]);
        else merged.push(spans[k]);
      }
      const chunks = merged.map(([s, e]) => "// --- Fundstelle Zeilen " + s + "–" + e + " von " + lines.length + " ---\n" + lines.slice(s - 1, e).map((ln, idx) => (s + idx) + ": " + ln).join("\n"));
      return { full: false, text: chunks.join("\n\n").slice(0, maxChars) };
    };
    const openedFilesPayload = openedSources.map((src, idx) => {
      const maxCharsForSource = isInquiryIntent ? (openedSources.length === 1 ? 62_000 : Math.max(12_000, Math.floor(54_000 / openedSources.length))) : (src.lineCount > 450 ? 34_000 : idx === 0 ? 34_000 : 22_000);
      const hv = _buildHoundView(src, maxCharsForSource);
      const header = "### " + src.sourceId + ": " + src.filePath + " (v" + src.version + ", " + src.lineCount + " Zeilen, " + (hv.full ? "Vollständig" : "Alle Spürhund-Fundstellen 1–" + src.lineCount) + ", isLatest=true)";
      return header + "\n\x60\x60\x60\n" + hv.text + "\n\x60\x60\x60";
    }).join("\n\n");
    const initialUserPayload = [
      openedFilesPayload ? `=== AUTOMATISCH AUFGESCHLAGENE QUELLDATEIEN (${openedSources.length} aktuelle Dateien mit Zeilennummern) ===\n\n${openedFilesPayload}` : '=== KEINE QUELLDATEIEN AUTOMATISCH AUFGESCHLAGEN ===',
      isInquiryIntent ? '\n=== MODUS: REINE AUSKUNFT / DIAGNOSE (KEINE DATEI-ÄNDERUNG) ===' : '',
      `\n=== AKTUELLER AUFTRAG ===\n${trimmedReq}`,
    ].filter(Boolean).join('\n');
    const conversationTurns: ChatMessage[] = [{ id: `wb-prompt-${now}`, role: 'user', type: 'chat', content: initialUserPayload, createdAt: now }];

    const effectiveThinking: ThinkingDepth =
      (agentSettings.thinkingLevel as ThinkingDepth) || thinkingLevel;

    let finalAgentText = '';
    let streamError: string | null = null;
    let lastUiUpdateAt = 0;
    let capturedMetrics: any = undefined;
    let latestVisibleLen = 0;
    const llmStartedAt = Date.now();
    onProgress?.({
      id: 'plan',
      label: `${openedSources.length} Projekt-Dateien geladen`,
      status: 'done',
    });
    onProgress?.({ id: 'llm-live', label: `KI analysiert ${openedSources.length} Dateien… (0:01 / ${maxRunMinutes}:00 min)`, status: 'running' });
    const llmHeartbeatTimer = setInterval(() => {
      const dur = `${formatWorkbenchDuration(Date.now() - now)} / ${maxRunMinutes}:00 min`;
      onProgress?.({
        id: 'llm-live',
        label: latestVisibleLen > 20 ? `KI schreibt Code… (${latestVisibleLen.toLocaleString('de-DE')} Zeichen · ${dur})` : `KI denkt nach & prüft… (${dur})`,
        status: 'running',
      });
    }, 1000);

    const runAgentTurn = async (turnIndex: number) => {
      latestVisibleLen = 0;
      const isLocalEngine = profile.provider === 'ollama' || profile.provider === 'openai-compatible';
      const effectiveWbProfile = isLocalEngine
        ? { ...profile, numCtx: Math.max(profile.numCtx ?? 0, 32768), temperature: Math.min(profile.temperature ?? 0.2, 0.2) }
        : profile;
      const localModeHint = isInquiryIntent ? "\n\n[TURBO-REGEL: 1) Zuerst 1-2 Sätze Verstandener Auftrag! 2) Keine Datei ändern! 3) Schreibe === AUSKUNFT === und tippe KEINEN Code ab, sondern gib NUR Zeiger aus: === ZEIGE: dateipfad:vonZeile-bisZeile ===. Sei in unter 25 Zeilen fertig!]" : "\n\n[1) Schreibe ZUERST 1-2 Sätze, welchen Auftrag du verstanden hast! 2) Änderungen OHNE Markdown-Fences nur als:\n=== PATCH: pfad ===\n<<<SEARCH\n(Original OHNE Zeilennummern)\n===\n(Neu)\n>>>REPLACE\n=== END_PATCH ===]";
      const turnsForTurn = isLocalEngine && conversationTurns.length > 0
        ? conversationTurns.map((m, idx) =>
            idx === conversationTurns.length - 1 && m.role === 'user'
              ? {
                  ...m,
                  content: m.content + localModeHint,
                }
              : m
          )
        : conversationTurns;
      await streamChatCompletion({
        profile: effectiveWbProfile,
        model,
        messages: turnsForTurn,
        allowArchiveAccess: false,
        systemPrompt,
        thinkingLevel: effectiveThinking,
        maxOutputTokens: agentSettings.maxOutputTokens ?? 32768,
        webSearchEnabled: false,
        localWebSearch: false,
        signal,
        callbacks: {
          onToken: (accText) => {
            finalAgentText = accText;
            const noThinkLive = stripWorkbenchThinking(accText);
            latestVisibleLen = noThinkLive.length;
            const tNow = Date.now();
            if (tNow - lastUiUpdateAt > 160) {
              lastUiUpdateAt = tNow;
              const liveTh = extractWorkbenchThinking(accText);
              if (liveTh) onProgress?.({ id: 'thinking', label: 'Gedanken', detail: liveTh.slice(-4000), status: 'running' });
              const firstBlockMatch = noThinkLive.search(/===\s*(?:PATCH|FILE|READ|SEARCH):|===\s*AUSKUNFT\s*===/i);
              const introPlan = (firstBlockMatch >= 0 ? noThinkLive.slice(0, firstBlockMatch) : noThinkLive).replace(/^(?:===+\s*)+|(?:\s*=+)+$/g, '').trim();
              if (introPlan.length >= 8 && !/^(?:AUSKUNFT|PATCH|FILE|READ|SEARCH)\b/i.test(introPlan)) {
                onProgress?.({
                  id: 'understanding',
                  label: turnIndex > 0 ? 'Aktualisierter Plan nach Nachblättern' : 'Verständnis-Plan',
                  detail: introPlan,
                  status: firstBlockMatch >= 0 ? 'done' : 'running',
                });
              }
              const foundFiles = Array.from(
                noThinkLive.matchAll(/===\s*(?:PATCH|FILE):\s*([^=\n]+?)\s*===/gi)
              )
                .map((m) => m[1].trim())
                .filter(isPlausibleRepoPath);
              for (const fp of foundFiles) {
                onProgress?.({
                  id: `file-${fp}`,
                  label: fp,
                  filePath: fp,
                  status: 'running',
                });
              }
            }
          },
          onComplete: (finalText, metrics) => {
            finalAgentText = finalText;
            capturedMetrics = metrics;
          },
          onError: (errMsg) => {
            streamError = errMsg;
          },
        },
      });
    };
    const seenReadSignatures = new Set<string>();
    let stagnantRounds = 0;
    let wrapUpTriggered = false;
    for (let readRound = 0; ; readRound += 1) {
      await runAgentTurn(readRound);
      if (signal?.aborted || streamError) break;
      if (/===\s*(?:PATCH|FILE):/i.test(stripWorkbenchThinking(finalAgentText)) || wrapUpTriggered) break;
      const elapsedMs = Date.now() - now;
      if (elapsedMs >= maxRunMinutes * 60 * 1000) break;
      const allReqs = parseFollowUpReadRequests(finalAgentText);
      if (allReqs.length === 0) break;
      const freshReqs = allReqs.filter((r) => {
        const sig = `${r.kind}:${r.filePath}:${r.startLine || ''}-${r.endLine || ''}:${r.query || ''}`.toLowerCase();
        if (seenReadSignatures.has(sig)) return false;
        seenReadSignatures.add(sig);
        return true;
      });
      if (freshReqs.length === 0) {
        if (++stagnantRounds >= 2) break;
        conversationTurns.push(
          { id: `wb-dup-a-${Date.now()}`, role: 'assistant', type: 'chat', content: stripWorkbenchThinking(finalAgentText), createdAt: Date.now() },
          { id: `wb-dup-u-${Date.now()}`, role: 'user', type: 'chat', content: `[Laufzeit: ${formatWorkbenchDuration(elapsedMs)} / ${maxRunMinutes}:00 min] Diese Zeilen liegen dir schon vor. Blättere an einer neuen Stelle nach oder gib jetzt die === PATCH: ... === Blöcke + Checkliste aus!`, createdAt: Date.now() + 1 }
        );
        continue;
      }
      stagnantRounds = 0;
      const followUp = buildFollowUpExcerptMessage(db, freshReqs);
      for (const ns of followUp.newlyOpened) {
        if (!openedSources.some((o) => o.sourceId === ns.sourceId)) {
          openedSources.push(ns);
          openedSourceIds.push(ns.sourceId);
        }
      }
      onProgress?.({ id: `read-round-${readRound + 1}`, label: `Nachgeblättert (#${readRound + 1} · ${formatWorkbenchDuration(elapsedMs)}): ${followUp.labels.join(', ')}`, status: 'done' });
      let notice = `[Laufzeit: ${formatWorkbenchDuration(elapsedMs)} / ${maxRunMinutes}:00 min]\n\n`;
      if (elapsedMs >= wrapUpMinutes * 60 * 1000) {
        wrapUpTriggered = true;
        notice += `⏰ ETAPPEN-SCHLUSS NAHT (${formatWorkbenchDuration(elapsedMs)} / ${maxRunMinutes}:00 min): Öffne keine neuen Baustellen mehr! Stelle das Begonnene jetzt mit === PATCH: ... === fertig, hake Erledigtes mit "- ✅ " ab und schreibe den Rest unter "### Offen für Anlauf 2:" auf!\n\n`;
      }
      if (conversationTurns.length > 31) conversationTurns.splice(1, conversationTurns.length - 25);
      conversationTurns.push(
        { id: `wb-assistant-read-${Date.now()}-${readRound}`, role: 'assistant', type: 'chat', content: stripWorkbenchThinking(finalAgentText), createdAt: Date.now() },
        { id: `wb-user-read-res-${Date.now()}-${readRound}`, role: 'user', type: 'chat', content: notice + followUp.content, createdAt: Date.now() + 1 }
      );
    }

    clearInterval(llmHeartbeatTimer);
    {
      const totalLlmSec = Math.max(1, Math.round((Date.now() - llmStartedAt) / 1000));
      onProgress?.({
        id: 'llm-live',
        label: signal?.aborted ? 'KI-Lauf abgebrochen' : `KI-Entwurf fertig (${totalLlmSec} s)`,
        status: signal?.aborted || streamError ? 'error' : 'done',
      });
    }

    if (signal?.aborted) {
      onProgress?.({ id: 'abort', label: 'Vom Nutzer abgebrochen', status: 'error' });
      return {
        ok: false,
        db,
        openedSourceIds,
        proposedChanges: [],
        appliedFiles: [],
        summaryForMainChat: '⏹ Werkbank-Auftrag wurde abgebrochen.',
        summaryText: '⏹ Vom Nutzer abgebrochen.',
        rawAgentResponse: finalAgentText,
        error: 'Abgebrochen',
      };
    }

    if (streamError) {
      onProgress?.({ id: 'llm', label: `Fehler: ${streamError}`, status: 'error' });
      db = await updateWorkLogEntry(agentLogId, (prev) => ({
        ...prev,
        title: '⚠️ Werkbank-Ausführung unterbrochen',
        body: streamError!,
        isStreaming: false,
      }));
      return {
        ok: false,
        db,
        openedSourceIds,
        proposedChanges: [],
        appliedFiles: [],
        summaryForMainChat: `⚠️ Werkbank-Lauf abgebrochen: ${streamError}`,
        summaryText: `⚠️ Werkbank-Lauf abgebrochen: ${streamError}`,
        rawAgentResponse: finalAgentText,
        error: streamError,
      };
    }

    const noThinkFull = stripWorkbenchThinking(finalAgentText);
    const firstCodeIdx = noThinkFull.search(/===\s*(?:PATCH|FILE):|===\s*AUSKUNFT\s*===/i);
    const rawUnd = (firstCodeIdx >= 0 ? noThinkFull.slice(0, firstCodeIdx) : noThinkFull).replace(/^(?:===+\s*)+|(?:\s*=+)+$/g, '').trim();
    const understandingText = rawUnd.length >= 8 ? rawUnd : (isInquiryIntent ? ('Quellcode- & Inhaltsverzeichnis-Auswertung für ' + (openedSources.map((s) => s.filePath.split('/').pop()).join(', ') || 'Projekt') + ' durchgeführt.') : 'Code-Änderungen für ' + (openedSources.map((s) => s.filePath.split('/').pop()).join(', ') || 'Projekt') + ' ausgearbeitet.');
    if (understandingText) {
      onProgress?.({
        id: 'understanding',
        label: 'Verständnis-Plan',
        detail: understandingText,
        status: 'done',
      });
    }

    let proposedChanges = isInquiryIntent ? [] : parseWorkbenchFileBlocks(finalAgentText, db);

    // 1x Automatische Selbst-Reparatur, falls ein Patch an einer abweichenden Suchstelle abgelehnt wurde
    if (
      !signal?.aborted &&
      !streamError &&
      proposedChanges.some((c) => c.rejected) &&
      !isInquiryIntent
    ) {
      const rejectedFirstPass = proposedChanges.filter((c) => c.rejected);
      const repairHints: string[] = [];
      for (const rej of rejectedFirstPass) {
        const latest = getLatestSourceForPath(db, rej.filePath);
        if (!latest) {
          repairHints.push(`- ${rej.filePath}: ${rej.error || 'Datei nicht gefunden'}`);
          continue;
        }
        const searchAnchorMatch = finalAgentText.match(/<<<SEARCH\r?\n([\s\S]{10,240}?)(?:\r?\n|$)/);
        const firstAnchorLine = searchAnchorMatch
          ? searchAnchorMatch[1].split(/\r?\n/).map((l) => l.trim()).find((l) => l.length >= 6) || ''
          : '';
        let snippet = '';
        if (firstAnchorLine) {
          const srcLines = latest.rawCode.split(/\r?\n/);
          const hitIdx = srcLines.findIndex((l) => l.includes(firstAnchorLine.slice(0, 28)));
          if (hitIdx >= 0) {
            const s = Math.max(0, hitIdx - 25);
            const e = Math.min(srcLines.length - 1, hitIdx + 45);
            snippet = srcLines.slice(s, e + 1).map((l, k) => `${s + k + 1}: ${l}`).join('\n');
          }
        }
        repairHints.push(
          `- Datei ${rej.filePath}: ${rej.error || 'Suchstelle wich vom Original ab'}.` +
            (snippet ? `\nEchter Original-Ausschnitt aus ${rej.filePath}:\n\`\`\`\n${snippet}\n\`\`\`` : '')
        );
      }

      onProgress?.({
        id: 'self-repair',
        label: 'Korrigiere abweichende Patch-Stelle anhand Originaldatei…',
        status: 'running',
      });

      conversationTurns.push(
        {
          id: `wb-assistant-rej-${Date.now()}`,
          role: 'assistant',
          type: 'chat',
          content: stripWorkbenchThinking(finalAgentText),
          createdAt: Date.now(),
        },
        {
          id: `wb-user-repair-${Date.now()}`,
          role: 'user',
          type: 'chat',
          content: [
            'ACHTUNG: Mindestens ein Patch konnte nicht angewendet werden, weil <<<SEARCH nicht exakt mit der aktuellen Originaldatei übereinstimmte:',
            ...repairHints,
            '',
            'Falls dir noch Zeilen fehlen, nutze === SEARCH: datei:begriff === oder === READ: datei:von-bis ===. Andernfalls gib jetzt ALLE benötigten === PATCH: ... === Blöcke korrigiert aus (OHNE Zeilennummern im <<<SEARCH Block!) plus die ehrliche Ergebnis-Checkliste am Ende.',
          ].join('\n\n'),
          createdAt: Date.now() + 1,
        }
      );

      await runAgentTurn(99);
      const retryReadReqs = parseFollowUpReadRequests(finalAgentText);
      if (
        !signal?.aborted &&
        !streamError &&
        retryReadReqs.length > 0 &&
        !/===\s*(?:PATCH|FILE):/i.test(stripWorkbenchThinking(finalAgentText))
      ) {
        const followUp2 = buildFollowUpExcerptMessage(db, retryReadReqs);
        conversationTurns.push(
          {
            id: `wb-assistant-rread-${Date.now()}`,
            role: 'assistant',
            type: 'chat',
            content: stripWorkbenchThinking(finalAgentText),
            createdAt: Date.now(),
          },
          {
            id: `wb-user-rread-${Date.now()}`,
            role: 'user',
            type: 'chat',
            content: followUp2.content,
            createdAt: Date.now() + 1,
          }
        );
        await runAgentTurn(100);
      }

      proposedChanges = parseWorkbenchFileBlocks(finalAgentText, db);
      const fixedNow = !proposedChanges.some((c) => c.rejected) && proposedChanges.length > 0;
      onProgress?.({
        id: 'self-repair',
        label: fixedNow ? 'Patch-Stelle erfolgreich selbst korrigiert' : 'Selbst-Korrektur geprüft',
        status: fixedNow ? 'done' : 'error',
      });
    }

    const noThinkAfterRepair = stripWorkbenchThinking(finalAgentText);
    const validProposedChanges = proposedChanges.filter((c) => !c.rejected);

    const lastEndMatches = Array.from(noThinkAfterRepair.matchAll(/===\s*END[_ ](?:PATCH|FILE)\s*===/gi));
    const afterLastCode =
      lastEndMatches.length > 0
        ? noThinkAfterRepair
            .slice((lastEndMatches[lastEndMatches.length - 1].index || 0) + lastEndMatches[lastEndMatches.length - 1][0].length)
            .trim()
        : '';

    const displayAnalysisBody =
      [understandingText, afterLastCode].filter(Boolean).join('\n\n') ||
      `${validProposedChanges.length} Änderung(en) durchgeführt.`;

    db = await updateWorkLogEntry(agentLogId, (prev) => ({
      ...prev,
      body: displayAnalysisBody,
      proposedChanges: proposedChanges.length > 0 ? proposedChanges : undefined,
      isStreaming: false,
    }));

    let appliedFiles: Array<{ filePath: string; sourceId: string; version: number }> = [];
    let createdBlockId: number | undefined;
    let buildPassed: boolean | null = null;
    let zipArtifact: { fileName: string; downloadUrl: string } | undefined;

    const preWriteSnapshots = new Map<string, string | null>();
    for (const chg of validProposedChanges) {
      if (!preWriteSnapshots.has(chg.filePath)) {
        const orig = getLatestSourceForPath(db, chg.filePath);
        preWriteSnapshots.set(chg.filePath, orig ? orig.rawCode : null);
      }
    }

    if (autoWrite && !isInquiryIntent && validProposedChanges.length > 0) {
      for (const chg of validProposedChanges) {
        onProgress?.({
          id: `file-${chg.filePath}`,
          label: chg.filePath,
          filePath: chg.filePath,
          status: 'running',
        });
      }

      const applyRes = await applyProposedChangesToWorkbench({
        changes: validProposedChanges,
        reasonSummary: understandingText || trimmedReq,
        workLogEntryId: agentLogId,
      });
      db = applyRes.db;
      appliedFiles = applyRes.appliedFiles;
      createdBlockId = applyRes.createdBlockId;

      try {
        const diskPayload = appliedFiles
          .map((af) => {
            const latest = getLatestSourceForPath(db, af.filePath);
            return latest ? { filePath: af.filePath, content: latest.rawCode } : null;
          })
          .filter(Boolean);
        if (diskPayload.length > 0) {
          await fetch('/api/workbench/apply-files', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
            body: JSON.stringify({ files: diskPayload }),
          });
        }
      } catch {}

      for (const af of appliedFiles) {
        onProgress?.({
          id: `file-${af.filePath}`,
          label: `${af.filePath} (v${af.version})`,
          filePath: af.filePath,
          status: 'done',
        });
      }

      onProgress?.({
        id: 'build',
        label: 'Prüfe Programm-Start & Build…',
        status: 'running',
      });
      try {
        const bRes = await fetch('/api/workbench/test-build', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'matrixel' },
          body: JSON.stringify({}),
        });
        const bData = await bRes.json();
        buildPassed = Boolean(bRes.ok && bData.ok);
        // 🛡️ VERWÖHNT-GARANTIE: Bei TypeScript-/Build-Fehler bekommt die (lokale) Code-KI 1 gezielte Compiler-Reparatur-Chance;
        // falls es danach immer noch rot ist -> automatischer Sofort-Rollback auf den sauberen Vorher-Zustand!
        if (!buildPassed && !signal?.aborted) {
          const compilerLog = String(bData.stderr || bData.stdout || bData.error || '').slice(0, 3500);
          onProgress?.({
            id: 'compiler-heal',
            label: '🔧 Code-KI korrigiert gemeldeten Compiler-Hinweis automatisch…',
            status: 'running',
          });
          conversationTurns.push(
            {
              id: `wb-build-a-${Date.now()}`,
              role: 'assistant',
              type: 'chat',
              content: stripWorkbenchThinking(finalAgentText),
              createdAt: Date.now(),
            },
            {
              id: `wb-build-u-${Date.now()}`,
              role: 'user',
              type: 'chat',
              content: [
                'ACHTUNG – COMPILER-/BUILD-PRÜFUNG HAT EINEN FEHLER GEMELDET:',
                '```',
                compilerLog,
                '```',
                'Bitte repariere genau diesen Fehler jetzt mit einem präzisen === PATCH: dateipfad === Block auf dem aktuellen Stand der Datei!',
              ].join('\n'),
              createdAt: Date.now() + 1,
            }
          );
          await runAgentTurn(105);
          const healProposals = parseWorkbenchFileBlocks(finalAgentText, db).filter((c) => !c.rejected);
          if (healProposals.length > 0) {
            const healRes = await applyProposedChangesToWorkbench({
              changes: healProposals,
              reasonSummary: 'Automatische Compiler-Korrektur',
              workLogEntryId: agentLogId,
            });
            db = healRes.db;
            for (const hf of healRes.appliedFiles) {
              const exIdx = appliedFiles.findIndex((x) => x.filePath === hf.filePath);
              if (exIdx >= 0) appliedFiles[exIdx] = hf;
              else appliedFiles.push(hf);
            }
            const healPayload = healRes.appliedFiles
              .map((af) => {
                const latest = getLatestSourceForPath(db, af.filePath);
                return latest ? { filePath: af.filePath, content: latest.rawCode } : null;
              })
              .filter(Boolean);
            if (healPayload.length > 0) {
              await fetch('/api/workbench/apply-files', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
                body: JSON.stringify({ files: healPayload }),
              });
            }
            const bRes2 = await fetch('/api/workbench/test-build', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
              body: JSON.stringify({}),
            });
            const bData2 = await bRes2.json();
            buildPassed = Boolean(bRes2.ok && bData2.ok);
            if (buildPassed) {
              bData.stderr = '';
              bData.error = '';
            } else {
              bData.stderr = bData2.stderr || bData2.stdout || bData.stderr;
            }
          }
          onProgress?.({
            id: 'compiler-heal',
            label: buildPassed ? '✅ Compiler-Hinweis erfolgreich selbst behoben!' : '🛡️ Rollback-Schutz wird aktiviert…',
            status: buildPassed ? 'done' : 'error',
          });
        }

        // EISERNER AUTO-ROLLBACK, falls Build trotz Selbstreparatur rot blieb:
        if (!buildPassed) {
          const rollbackFiles: Array<{ filePath: string; content: string }> = [];
          const rollbackProposals: WorkbenchProposedFileChange[] = [];
          for (const [fp, origCode] of preWriteSnapshots.entries()) {
            if (typeof origCode === 'string') {
              rollbackFiles.push({ filePath: fp, content: origCode });
              rollbackProposals.push({ id: `rb-${fp}`, filePath: fp, content: origCode, mode: 'file' });
            }
          }
          if (rollbackFiles.length > 0) {
            try {
              await fetch('/api/workbench/apply-files', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
                body: JSON.stringify({ files: rollbackFiles }),
              });
              const rbDbRes = await applyProposedChangesToWorkbench({
                changes: rollbackProposals,
                reasonSummary: '🛡️ Automatischer Sicherheits-Rollback nach Build-Fehler',
                workLogEntryId: agentLogId,
              });
              db = rbDbRes.db;
            } catch {}
          }
          appliedFiles = [];
        }

        onProgress?.({
          id: 'build',
          label: buildPassed
            ? 'Fehlerfrei gebaut & aktiviert (tsc + vite build)'
            : `🛡️ Sicherheits-Rollback ausgeführt (Projekt unversehrt!): ${String(bData.stderr || bData.error || 'Build fehlgeschlagen').slice(0, 130)}`,
          status: buildPassed ? 'done' : 'error',
        });
      } catch (bErr) {
        buildPassed = false;
        onProgress?.({
          id: 'build',
          label: `Build-Aufruf fehlgeschlagen: ${bErr instanceof Error ? bErr.message : String(bErr)}`,
          status: 'error',
        });
      }

      if (buildPassed !== false && agentSettings.autoZipIntermediate) {
        try {
          const latestVerSrc = getLatestSourceForPath(db, 'src/version.ts');
          const verMatch = latestVerSrc?.rawCode?.match(/(\d+\.\d+\.\d+)/);
          const verStr = verMatch ? verMatch[1] : 'aktuell';
          const zRes = await fetch('/api/workbench/export-zip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
            body: JSON.stringify({ version: verStr }),
          });
          const zData = await zRes.json();
          if (zData.ok && zData.fileName) {
            zipArtifact = {
              fileName: zData.fileName,
              downloadUrl: zData.downloadUrl || `/api/workbench/download-artifact/${encodeURIComponent(zData.fileName)}`,
            };
          }
        } catch {}
      }
    }

    const rejectedChanges = proposedChanges.filter((c) => c.rejected);
    for (const rej of rejectedChanges) {
      if (isPlausibleRepoPath(rej.filePath)) {
        onProgress?.({
          id: `file-${rej.filePath}`,
          label: `${rej.filePath} (${rej.error || 'Patch nicht eindeutig'})`,
          filePath: rej.filePath,
          status: 'error',
        });
      }
    }
    const closingClean =
      afterLastCode ||
      (appliedFiles.length > 0
        ? 'Alles fertig eingebaut und geprüft – einmal neu laden (Strg+R) macht die Änderung sofort sichtbar!'
        : rejectedChanges.length > 0
          ? `Sicherheitsschutz hat eine Änderung gestoppt: ${rejectedChanges.map((r) => r.error || r.filePath).join('; ')}`
          : 'Prüfung abgeschlossen.');

    const _am = /===\s*AUSKUNFT\s*===/i.exec(noThinkAfterRepair);
    let _rawAns = (_am ? noThinkAfterRepair.slice(_am.index + _am[0].length) : noThinkAfterRepair).trim();
    const isPureInquiryResult = appliedFiles.length === 0 && proposedChanges.length === 0 && (isInquiryIntent || Boolean(_am));
    if (isPureInquiryResult) {
      const _idxCards: string[] = [];
      const _seenCardSrc = new Set<string>();
      for (const os of openedSources) {
        const latestBlk = orderedLatestBlocks.find((b) => b.linkedSourceIds.includes(os.sourceId));
        if (latestBlk && !_seenCardSrc.has(os.filePath)) {
          _seenCardSrc.add(os.filePath);
          _idxCards.push("- **" + os.filePath + "** (#" + latestBlk.blockId + "): " + latestBlk.summary.replace(/\s+/g, " ").slice(0, 650));
        }
      }
      if (_idxCards.length > 0) {
        _rawAns = "#### 🗺️ Werkbank-Gedächtnis-Index (Symbole & Zeilen)\n" + _idxCards.join("\n") + "\n\n" + _rawAns;
      }
      _rawAns = _rawAns.replace(/===\s*ZEIGE:\s*([^:=\n]+?):(\d{1,5})\s*[-–]\s*(\d{1,5})\s*===/gi, (_m, rawPath, sStr, eStr) => {
        const cleanP = String(rawPath).trim().replace(/^\x60|\x60$/g, "");
        const src = openedSources.find((x) => x.filePath === cleanP || x.filePath.endsWith(cleanP)) || Array.from(latestByPath.values()).find((x) => x.filePath === cleanP || x.filePath.endsWith(cleanP));
        if (!src) return "*(Datei nicht gefunden: " + cleanP + ")*";
        const lines = src.rawCode.split(/\r?\n/);
        const s = Math.max(1, parseInt(sStr, 10));
        const e = Math.min(lines.length, Math.max(s, parseInt(eStr, 10)));
        const body = lines.slice(s - 1, e).map((ln, idx) => (s + idx) + ": " + ln).join("\n");
        return "#### 📄 " + src.filePath + " (Zeilen " + s + "–" + e + ")\n\x60\x60\x60tsx\n" + body + "\n\x60\x60\x60";
      });
    }
    if (isPureInquiryResult && openedSources.length > 0) {
      let correctedCount = 0;
      let activeSrc: WorkbenchSourceRecord | undefined = openedSources[0];
      _rawAns = _rawAns.split(/\r?\n/).map((outLine) => {
        for (const s of openedSources) {
          if (outLine.includes(s.filePath) || outLine.includes(s.filePath.split("/").pop() || "__none__")) activeSrc = s;
        }
        const lm = /^(\s*)(\d{1,5}):\s?(.*)$/.exec(outLine);
        if (!lm || !activeSrc) return outLine;
        const lnNo = parseInt(lm[2], 10);
        const srcLines = activeSrc.rawCode.split(/\r?\n/);
        if (lnNo < 1 || lnNo > srcLines.length) return outLine;
        const realLine = srcLines[lnNo - 1];
        if (realLine.trim() !== lm[3].trim()) {
          correctedCount++;
          return lm[1] + lnNo + ": " + realLine;
        }
        return lm[1] + lnNo + ": " + realLine;
      }).join("\n");
      if (correctedCount > 0) {
        _rawAns += "\n\n*(🛡️ Echtheits-Wächter: " + correctedCount + " abweichende KI-Zeile(n) automatisch durch 100 % echte Originalzeilen von der Festplatte ersetzt!)*";
      }
    }
    const cleanFullAnswer = _rawAns;

    if (isPureInquiryResult) {
      onProgress?.({
        id: 'inquiry-done',
        label: 'Auskunft erstellt',
        status: 'done',
      });
    }

    const checklistBody = (() => {
      if (isPureInquiryResult) {
        return cleanFullAnswer || 'Auskunft abgeschlossen.';
      }
      let base = (afterLastCode || '').trim();
      const extraErrors: string[] = [];
      for (const rej of rejectedChanges) {
        extraErrors.push(`- ❌ Änderung an ${rej.filePath.split('/').pop() || rej.filePath} wurde vom Sicherheitsschutz abgelehnt (${rej.error || 'Suchstelle wich ab'}).`);
      }
      if (buildPassed === false) {
        extraErrors.push('- ❌ Die abschließende Programm-Prüfung (Build) hat einen Fehler gemeldet.');
      }

      // EISERNE EHRLICHKEITS-SPERRE: Wenn 0 Dateien geändert wurden, darf NIEMALS ein falsches ✅ erscheinen!
      if (appliedFiles.length === 0) {
        if (base) {
          base = base.replace(/^(\s*-\s*)✅/gm, '$1❌ (Nicht gespeichert – 0 Dateien geschrieben:)');
        }
        const fallbackVisible =
          base ||
          cleanFullAnswer
            .replace(/^(\s*-\s*)✅/gm, '$1❌ (Nicht gespeichert:)')
            .slice(0, 900)
            .trim();
        const reasonText =
          extraErrors.length > 0
            ? extraErrors.join('\n')
            : '- ❌ Es wurden keine Datei-Änderungen auf der Festplatte gespeichert.';
        return fallbackVisible ? `${reasonText}\n\n**Rückmeldung der Werkbank:**\n${fallbackVisible}` : reasonText;
      }

      if (base) {
        return extraErrors.length > 0 ? `${base}\n${extraErrors.join('\n')}` : base;
      }
      const autoLines = appliedFiles.map((f) => `- ✅ Anpassung in ${f.filePath} (v${f.version}) durchgeführt.`);
      return [...autoLines, ...extraErrors].join('\n');
    })();

    const hasCross = !isPureInquiryResult && (checklistBody.includes('❌') || rejectedChanges.length > 0 || buildPassed === false);
    const hasCheck = appliedFiles.length > 0;
    const headerLine = isPureInquiryResult
      ? '🔍 **Werkbank-Auskunft:**'
      : buildPassed === false
        ? '❌ **Werkbank-Ergebnis (Prüfung fehlgeschlagen):**'
        : hasCheck && !hasCross
          ? `🛠️ **Werkbank-Ergebnis (Alles umgesetzt · ${buildPassed === true ? 'Build ✅' : 'Vorschau'}):**`
          : hasCheck && hasCross
            ? `🛠️ **Werkbank-Ergebnis (Teilweise umgesetzt · ${buildPassed === true ? 'Build ✅' : 'Vorschau'}):**`
            : '⚠️ **Werkbank-Ergebnis (Keine Änderung geschrieben):**';

    const totalSec = Math.max(1, Math.round((Date.now() - now) / 1000));
    const techLines: string[] = [];
    if (!isPureInquiryResult) {
      if (appliedFiles.length > 0) {
        techLines.push('**Geänderte Dateien:** ' + appliedFiles.map((f) => `\`${f.filePath}\` (${f.sourceId}, v${f.version})`).join(', '));
      } else {
        techLines.push('**Geänderte Dateien:** *(keine)*');
      }
    }
    if (rejectedChanges.length > 0) {
      techLines.push('**Abgelehnte Patches:** ' + rejectedChanges.map((r) => `\`${r.filePath}\`: ${r.error || 'Abgelehnt'}`).join(' · '));
    }
    techLines.push('**Geöffnete Projekt-Quellen:** ' + (openedSources.map((src) => `\`${src.filePath}\` (${src.lineCount} Z.)`).join(', ') || '*(keine)*'));
    if (!isPureInquiryResult) {
      techLines.push(`**Build-Status:** ${buildPassed === true ? '✓ Fehlerfrei gebaut (vite build)' : buildPassed === false ? '✗ Fehlgeschlagen' : 'Nicht ausgeführt'}`);
    }
    const tokPart = capturedMetrics?.outputTokens ? ` · ${capturedMetrics.inputTokens || 0} in / ${capturedMetrics.outputTokens} out Tokens` : '';
    const speedPart = capturedMetrics?.tokensPerSec ? ` (${capturedMetrics.tokensPerSec.toFixed(1)} tok/s)` : '';
    techLines.push(`**Laufdaten:** Modell \`${model}\` · ${totalSec} s${tokPart}${speedPart}`);

    const detailsTag = isDetailedMode ? 'details-open' : 'details';
    const detailsTitle = isPureInquiryResult
      ? `Geprüfte Quellen · ${openedSources.length} ${openedSources.length === 1 ? 'Datei' : 'Dateien'} gelesen · ${totalSec} s`
      : `Technische Details · ${appliedFiles.length} ${appliedFiles.length === 1 ? 'Datei' : 'Dateien'} geändert · ${totalSec} s`;
    const mainChatSummary = `${headerLine}\n${checklistBody}\n\n:::${detailsTag}[${detailsTitle}]\n${techLines.join('\n\n')}\n:::`;

    return {
      ok: isPureInquiryResult ? true : buildPassed !== false && rejectedChanges.length === 0 && appliedFiles.length > 0,
      db,
      openedSourceIds,
      proposedChanges,
      appliedFiles,
      createdBlockId,
      summaryForMainChat: mainChatSummary,
      summaryText: closingClean,
      zipArtifact,
      runStats: {
        completedAt: Date.now(),
        model,
        inputTokens: capturedMetrics?.inputTokens,
        outputTokens: capturedMetrics?.outputTokens,
        thinkingTokens: capturedMetrics?.thinkingTokens,
        tokensPerSec: capturedMetrics?.tokensPerSec,
        llmDurationMs: capturedMetrics?.durationMs,
        totalDurationMs: Math.max(1, Date.now() - now),
        sourcesLoaded: openedSources.length,
        stenoBlocksCount: Array.isArray(db.stenoBlocks) ? db.stenoBlocks.length : 0,
      },
      rawAgentResponse: finalAgentText,
    };
  } finally {
    await releaseWorkbenchLock(lockHolder);
  }
}

export const WORKBENCH_SETTINGS_KEY = 'matrixel_workbench_agent_settings_v1';
export interface WorkbenchAgentSettings {
  maintenanceModel?: string;
  modelOverride: string;
  temperature?: number;
  maxRunMinutes?: number;
  maxOutputTokens?: number;
  thinkingLevel: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';
  detailLevel: 'compact' | 'medium' | 'detailed';
  autoZipIntermediate: boolean;
  forgeTargets: { zip: boolean; linux: boolean; android: boolean; windows: boolean };
}
export function getWorkbenchAgentSettings(): WorkbenchAgentSettings {
  const def: WorkbenchAgentSettings = {
    modelOverride: '',
    temperature: 0.2,
    maxRunMinutes: 60,
    maxOutputTokens: 32768,
    thinkingLevel: 'LOW',
    detailLevel: 'compact',
    autoZipIntermediate: true,
    forgeTargets: { zip: true, linux: true, android: false, windows: false },
  };
  try {
    if (typeof window === 'undefined') return def;
    const p = JSON.parse(window.localStorage.getItem(WORKBENCH_SETTINGS_KEY) || '{}') as Partial<WorkbenchAgentSettings>;
    return {
      modelOverride: typeof p.modelOverride === 'string' ? p.modelOverride : '',
      maxRunMinutes: typeof p.maxRunMinutes === 'number' && Number.isFinite(p.maxRunMinutes) ? Math.min(180, Math.max(5, Math.round(p.maxRunMinutes))) : 60,
      maxOutputTokens: typeof p.maxOutputTokens === 'number' && Number.isFinite(p.maxOutputTokens) ? Math.min(65536, Math.max(1024, Math.round(p.maxOutputTokens))) : 32768,
      temperature: typeof p.temperature === 'number' ? p.temperature : 0.2,
      thinkingLevel: p.thinkingLevel === 'MINIMAL' || p.thinkingLevel === 'LOW' || p.thinkingLevel === 'MEDIUM' || p.thinkingLevel === 'HIGH' ? p.thinkingLevel : 'LOW',
      detailLevel: p.detailLevel === 'compact' || p.detailLevel === 'medium' || p.detailLevel === 'detailed' ? p.detailLevel : 'compact',
      autoZipIntermediate: typeof p.autoZipIntermediate === 'boolean' ? p.autoZipIntermediate : true,
      forgeTargets: {
        zip: p.forgeTargets?.zip ?? true,
        linux: p.forgeTargets?.linux ?? true,
        android: p.forgeTargets?.android ?? false,
        windows: p.forgeTargets?.windows ?? false,
      },
    };
  } catch { return def; }
}
export function saveWorkbenchAgentSettings(next: Partial<WorkbenchAgentSettings>): WorkbenchAgentSettings {
  const m = { ...getWorkbenchAgentSettings(), ...next };
  try { if (typeof window !== 'undefined') window.localStorage.setItem(WORKBENCH_SETTINGS_KEY, JSON.stringify(m)); } catch {}
  return m;
}


// === 3E: 3-STUFEN-WERKBANK (Lokal / Turbo-Spar / Meister + Auto-Fallback) ===
export type WorkbenchExecutionTier = 'auto' | 'local' | 'flash' | 'flagship';
const WB_TIER_KEY = 'matrixel_workbench_execution_tier_v1';
const WB_TIER_EVENT = 'matrixel:workbench-tier-changed';

export function getWorkbenchExecutionTier(): WorkbenchExecutionTier {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(WB_TIER_KEY);
    if (raw === 'local' || raw === 'flash' || raw === 'flagship' || raw === 'auto') {
      return raw;
    }
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function setWorkbenchExecutionTier(tier: WorkbenchExecutionTier): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WB_TIER_KEY, tier);
    window.dispatchEvent(new CustomEvent(WB_TIER_EVENT, { detail: { tier } }));
  } catch {
    // ignore
  }
}

export function subscribeWorkbenchExecutionTier(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener(WB_TIER_EVENT, handler);
  return () => window.removeEventListener(WB_TIER_EVENT, handler);
}


export interface WorkbenchTierModels {
  local: string;
  flash: string;
  flagship: string;
}

const WB_TIER_MODELS_KEY = 'matrixel_workbench_tier_models_v1';

const WB_CONTEXT_BUDGET_KEY = 'matrixel_workbench_char_budget_v1';
export const WB_DEFAULT_CHAR_BUDGET = 56_000;

export function getWorkbenchContextBudget(): number {
  if (typeof window === 'undefined') return WB_DEFAULT_CHAR_BUDGET;
  try {
    const val = Number(window.localStorage.getItem(WB_CONTEXT_BUDGET_KEY));
    if (Number.isFinite(val) && val >= 20_000 && val <= 180_000) {
      return Math.round(val);
    }
  } catch {
    // ignore
  }
  return WB_DEFAULT_CHAR_BUDGET;
}

export function setWorkbenchContextBudget(chars: number): number {
  const clamped = Math.max(20_000, Math.min(180_000, Math.round(Number(chars) || WB_DEFAULT_CHAR_BUDGET)));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WB_CONTEXT_BUDGET_KEY, String(clamped));
      window.dispatchEvent(new CustomEvent(WB_TIER_EVENT, { detail: { charBudget: clamped } }));
    } catch {
      // ignore
    }
  }
  return clamped;
}

export function getWorkbenchTierModels(): WorkbenchTierModels {
  const defaults: WorkbenchTierModels = {
    local: '',
    flash: '',
    flagship: '',
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(WB_TIER_MODELS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      local: typeof parsed?.local === 'string' ? parsed.local.trim() : '',
      flash: typeof parsed?.flash === 'string' ? parsed.flash.trim() : '',
      flagship: typeof parsed?.flagship === 'string' ? parsed.flagship.trim() : '',
    };
  } catch {
    return defaults;
  }
}

export function setWorkbenchTierModels(next: Partial<WorkbenchTierModels>): WorkbenchTierModels {
  const current = getWorkbenchTierModels();
  const updated: WorkbenchTierModels = { ...current, ...next };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WB_TIER_MODELS_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent(WB_TIER_EVENT, { detail: { tierModels: updated } }));
    } catch {
      // ignore
    }
  }
  return updated;
}

export function purgeDeletedModelFromWorkbench(qualifiedOrRawId: string, rawModelId?: string): void {
  const targets = new Set([qualifiedOrRawId, rawModelId].map((x) => (x || '').trim().toLowerCase()).filter(Boolean));
  if (targets.size === 0) return;
  const hit = (val?: string): boolean => {
    const c = (val || '').trim().toLowerCase();
    if (!c) return false;
    if (targets.has(c)) return true;
    const noProf = c.includes('::') ? c.split('::').slice(1).join('::').trim() : c;
    if (targets.has(noProf)) return true;
    const noProv = noProf.includes(':') ? noProf.split(':').slice(1).join(':').trim() : noProf;
    return targets.has(noProv);
  };
  const tiers = getWorkbenchTierModels();
  const tp: Partial<WorkbenchTierModels> = {};
  if (hit(tiers.local)) tp.local = '';
  if (hit(tiers.flash)) tp.flash = '';
  if (hit(tiers.flagship)) tp.flagship = '';
  if (Object.keys(tp).length > 0) setWorkbenchTierModels(tp);
  const cfg = getWorkbenchAgentSettings();
  const cp: Partial<WorkbenchAgentSettings> = {};
  if (hit(cfg.modelOverride)) cp.modelOverride = '';
  if (hit(cfg.maintenanceModel)) cp.maintenanceModel = 'auto';
  if (Object.keys(cp).length > 0) saveWorkbenchAgentSettings(cp);
}
