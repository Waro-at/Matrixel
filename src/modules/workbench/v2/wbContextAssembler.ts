import type { WorkbenchDatabase, WorkbenchSourceRecord } from '../workbenchDb';
import {
  getOrBuildRepoGraph,
  normalizeApiRoutePath,
  type RepoFileNode,
  type WorkbenchRepoGraph,
} from './wbRepoGraph';

export interface AssembledTargetFile {
  filePath: string;
  role: 'primary' | 'caller_neighbor' | 'api_peer';
  reason: string;
  lineCount: number;
  worksheet: string;
}

export interface AssembledWorkbenchContext {
  primaryFiles: AssembledTargetFile[];
  neighborFiles: AssembledTargetFile[];
  formattedPromptContext: string;
  totalChars: number;
}

export interface WorkbenchExplorationCall {
  tool: 'SEARCH' | 'READ';
  query?: string;
  fileFilter?: string;
  filePath?: string;
  startLine?: number;
  endLine?: number;
  symbolName?: string;
}

const STOPWORDS = new Set([
  'aber', 'alle', 'als', 'also', 'auch', 'auf', 'aus', 'bei', 'beim', 'bitte', 'code', 'dann',
  'dass', 'datei', 'dateien', 'dein', 'dem', 'den', 'der', 'des', 'die', 'dies', 'diese',
  'dieser', 'doch', 'dort', 'durch', 'ein', 'eine', 'einem', 'einen', 'einer', 'erst', 'etwa',
  'falls', 'fuer', 'für', 'ganz', 'genau', 'gibt', 'hier', 'immer', 'kann', 'keine', 'machen',
  'mehr', 'mein', 'mit', 'muss', 'nach', 'neue', 'neuen', 'nicht', 'noch', 'oder', 'ohne',
  'sein', 'sich', 'sind', 'soll', 'sollen', 'ueber', 'über', 'umbau', 'und', 'uns', 'unter',
  'vom', 'von', 'vor', 'wann', 'warum', 'was', 'weil', 'wenn', 'werden', 'wie', 'wieder',
  'wir', 'wird', 'wo', 'wollen', 'wurde', 'zeigen', 'zum', 'zur', 'the', 'and', 'with', 'from',
  'this', 'that', 'into', 'only', 'make', 'update', 'change', 'file', 'files', 'function',
]);

function extractRequirementTokens(requirement: string): {
  words: string[];
  quotedLiterals: string[];
  apiRoutes: string[];
} {
  const quotedLiterals: string[] = [];
  const quoteRe = /["'„“»«`]([^"'„“»«`\n]{3,80})["'„“»«`]/g;
  let qm: RegExpExecArray | null;
  while ((qm = quoteRe.exec(requirement)) !== null) {
    const val = qm[1].trim();
    if (val && !val.includes(' ')) quotedLiterals.push(val);
    else if (val.length >= 4) quotedLiterals.push(val);
  }

  const apiRoutes: string[] = [];
  const apiRe = /\/api\/[a-zA-Z0-9_\-/:]+/g;
  let am: RegExpExecArray | null;
  while ((am = apiRe.exec(requirement)) !== null) {
    apiRoutes.push(normalizeApiRoutePath(am[0]));
  }

  const rawWords = requirement
    .replace(/[^A-Za-z0-9_ÄÖÜäöüß./-]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w.toLowerCase()));

  return {
    words: Array.from(new Set(rawWords)),
    quotedLiterals: Array.from(new Set(quotedLiterals)),
    apiRoutes: Array.from(new Set(apiRoutes)),
  };
}

function formatNumberedRange(lines: string[], startLine: number, endLine: number): string {
  const from = Math.max(1, startLine);
  const to = Math.min(lines.length, endLine);
  const out: string[] = [];
  for (let ln = from; ln <= to; ln++) {
    out.push(`${String(ln).padStart(4, ' ')} | ${lines[ln - 1]}`);
  }
  return out.join('\n');
}

function mergeRanges(ranges: Array<[number, number]>, gapMerge = 6): Array<[number, number]> {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr[0] <= prev[1] + gapMerge) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([curr[0], curr[1]]);
    }
  }
  return merged;
}

function buildCompactLocaleWorksheet(
  src: WorkbenchSourceRecord,
  focusTerms: string[],
  maxChars = 7500
): string {
  const code = src.rawCode || '';
  const lines = code.split('\n');
  const totalLines = lines.length;
  const header = `=== DATEI: ${src.filePath} (LOCALE-AUSZUG MAX 7.5KB | ${totalLines} Zeilen | v${src.version}) ===`;
  if (code.length + header.length <= maxChars) {
    return `${header}\n${formatNumberedRange(lines, 1, totalLines)}`;
  }
  const lowerTerms = focusTerms.map((t) => t.toLowerCase()).filter((t) => t.length >= 3);
  const ranges: Array<[number, number]> = [[1, Math.min(totalLines, 25)]];
  for (let i = 0; i < totalLines; i++) {
    const low = lines[i].toLowerCase();
    if (lowerTerms.some((t) => low.includes(t))) {
      ranges.push([Math.max(1, i + 1 - 10), Math.min(totalLines, i + 1 + 14)]);
      i += 8;
    }
  }
  ranges.push([Math.max(1, totalLines - 28), totalLines]);
  const merged = mergeRanges(ranges, 4);
  const out: string[] = [header];
  let used = header.length;
  let prevEnd = 0;
  for (const [s, e] of merged) {
    const chunk = formatNumberedRange(lines, s, e);
    if (used + chunk.length > maxChars) {
      out.push(`  ... [Locale-Auszug bei 7.500 Zeichen gedeckelt — gezielt per <wb_read file="${src.filePath}" start="${s}" end="${Math.min(totalLines, s + 120)}" /> lesbar] ...`);
      break;
    }
    if (prevEnd > 0 && s > prevEnd + 1) {
      out.push(`  ... [Z.${prevEnd + 1}–${s - 1} ausgeblendet] ...`);
    }
    out.push(chunk);
    used += chunk.length + 40;
    prevEnd = e;
  }
  return out.join('\n');
}

export function assembleFileWorksheet(
  src: WorkbenchSourceRecord,
  node: RepoFileNode | undefined,
  focusTerms: string[],
  role: 'primary' | 'caller_neighbor' | 'api_peer',
  maxBudgetChars = 32000
): string {
  const isLocaleJson =
    src.filePath.includes('i18n/locales/') && src.filePath.endsWith('.json');
  if (isLocaleJson) {
    return buildCompactLocaleWorksheet(src, focusTerms, Math.min(maxBudgetChars, 7500));
  }

  const code = src.rawCode || '';
  const lines = code.split('\n');
  const totalLines = lines.length;

  const headerMeta = [
    `=== DATEI: ${src.filePath} (${role.toUpperCase()} | ${totalLines} Zeilen | v${src.version}) ===`,
    node && node.usedBy.length > 0
      ? `Aufrufer (usedBy): ${node.usedBy.slice(0, 10).join(', ')}`
      : '',
    node && node.apiLinkedFiles.length > 0
      ? `API-Gegenstelle: ${node.apiLinkedFiles.join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (role === 'primary' && totalLines <= 750 && code.length + 400 <= maxBudgetChars) {
    return `${headerMeta}\n${formatNumberedRange(lines, 1, totalLines)}`;
  }

  const ranges: Array<[number, number]> = [];
  let importEnd = Math.min(totalLines, 45);
  for (let i = 0; i < Math.min(totalLines, 140); i++) {
    const t = lines[i].trim();
    if (t.startsWith('import ') || t.startsWith('} from ') || t.startsWith('export type ') || t.startsWith('export interface ')) {
      importEnd = Math.max(importEnd, i + 4);
    }
  }
  ranges.push([1, Math.min(totalLines, importEnd)]);

  const lowerTerms = focusTerms.map((t) => t.toLowerCase()).filter((t) => t.length >= 3);

  if (node) {
    for (const sym of node.symbols) {
      if (sym.kind === 'interface' || sym.kind === 'type') {
        if (role === 'primary' || sym.exported) {
          ranges.push([sym.startLine, Math.min(totalLines, sym.endLine)]);
        }
        continue;
      }
      const symLower = sym.name.toLowerCase();
      const bodyText = lines.slice(sym.startLine - 1, sym.endLine).join('\n').toLowerCase();
      const hits = lowerTerms.filter((t) => symLower.includes(t) || bodyText.includes(t)).length;
      if (hits > 0) {
        const spanLen = sym.endLine - sym.startLine + 1;
        if (spanLen <= 380) {
          ranges.push([Math.max(1, sym.startLine - 2), Math.min(totalLines, sym.endLine)]);
        } else {
          ranges.push([sym.startLine, Math.min(totalLines, sym.startLine + 30)]);
          ranges.push([Math.max(1, sym.endLine - 15), sym.endLine]);
        }
      }
    }

    for (const apiDef of node.apiDefs) {
      const routeLower = apiDef.normalizedRoute.toLowerCase();
      if (lowerTerms.some((t) => routeLower.includes(t))) {
        ranges.push([apiDef.startLine, Math.min(totalLines, apiDef.endLine)]);
      }
    }
  }

  const pad = role === 'primary' ? 24 : 16;
  let lineHitsAdded = 0;
  for (let i = 0; i < totalLines && lineHitsAdded < 14; i++) {
    const lowerLine = lines[i].toLowerCase();
    if (lowerTerms.some((t) => lowerLine.includes(t))) {
      ranges.push([Math.max(1, i + 1 - pad), Math.min(totalLines, i + 1 + pad)]);
      lineHitsAdded++;
      i += Math.floor(pad / 2);
    }
  }

  const merged = mergeRanges(ranges, 8);
  const tocLines: string[] = [];
  if (node && node.symbols.length > 0) {
    tocLines.push('[Symbol-Inhaltsverzeichnis dieser Datei]:');
    for (const s of node.symbols.slice(0, 45)) {
      tocLines.push(`  • ${s.kind} ${s.name} [Z.${s.startLine}–${s.endLine}]${s.exported ? ' (export)' : ''}`);
    }
  }

  const sections: string[] = [headerMeta];
  if (tocLines.length > 0) sections.push(tocLines.join('\n'));

  let charCount = sections.join('\n').length;
  let prevEnd = 0;
  for (const [start, end] of merged) {
    const chunk = formatNumberedRange(lines, start, end);
    if (charCount + chunk.length > maxBudgetChars) {
      sections.push(`  ... [Budget-Grenze erreicht — weitere Zeilen per <wb_read file="${src.filePath}" start="${start}" end="${Math.min(totalLines, start + 200)}" /> abrufbar] ...`);
      break;
    }
    if (prevEnd > 0 && start > prevEnd + 1) {
      sections.push(`  ... [Z.${prevEnd + 1}–${start - 1} ausgeblendet — per <wb_read file="${src.filePath}" start="${prevEnd + 1}" end="${start - 1}" /> abrufbar] ...`);
    }
    sections.push(chunk);
    charCount += chunk.length + 80;
    prevEnd = end;
  }
  if (prevEnd < totalLines) {
    sections.push(`  ... [Z.${prevEnd + 1}–${totalLines} am Dateiende ausgeblendet] ...`);
  }

  return sections.join('\n');
}

export function assembleWorkbenchContext(
  db: WorkbenchDatabase,
  requirement: string,
  extraFocusPaths: string[] = [],
  totalCharBudget = 56000
): AssembledWorkbenchContext {
  const latest = (db.sources || []).filter((s) => s.isLatest && Boolean(s.rawCode));
  const byPath = new Map<string, WorkbenchSourceRecord>(latest.map((s) => [s.filePath, s]));
  const graph: WorkbenchRepoGraph = getOrBuildRepoGraph(db);
  const { words, quotedLiterals, apiRoutes } = extractRequirementTokens(requirement);
  const reqLower = requirement.toLowerCase();

  const scores = new Map<string, { score: number; reasons: string[] }>();

  for (const src of latest) {
    if (src.filePath.includes('/i18n/') && !reqLower.includes('i18n') && !reqLower.includes('sprach')) {
      continue;
    }
    if (src.filePath.includes('.generated.') && !reqLower.includes('.generated.')) {
      continue;
    }
    let score = 0;
    const reasons: string[] = [];
    const fpLower = src.filePath.toLowerCase();
    const baseName = (src.filePath.split('/').pop() || '').toLowerCase();
    const stem = baseName.replace(/\.(tsx?|cjs|mjs|css|json)$/, '');

    if (extraFocusPaths.includes(src.filePath)) {
      score += 180;
      reasons.push('Fokus-Datei');
    }
    if (reqLower.includes(fpLower) || (baseName.length >= 5 && reqLower.includes(baseName))) {
      score += 140;
      reasons.push('Dateiname genannt');
    } else if (stem.length >= 6 && reqLower.includes(stem)) {
      score += 95;
      reasons.push(`Modul "${stem}" genannt`);
    }

    const node = graph.nodes.get(src.filePath);
    if (node) {
      for (const sym of node.symbols) {
        if (sym.name.length >= 4 && requirement.includes(sym.name)) {
          score += 85;
          reasons.push(`Symbol ${sym.name}`);
        }
      }
      for (const route of apiRoutes) {
        if (
          node.apiDefs.some((d) => d.normalizedRoute === route) ||
          node.apiCalls.some((c) => c.normalizedRoute === route)
        ) {
          score += 110;
          reasons.push(`API ${route}`);
        }
      }
    }

    const rawCode = src.rawCode || '';
    for (const lit of quotedLiterals) {
      if (lit.length >= 4 && rawCode.includes(lit)) {
        score += 75;
        reasons.push(`Text "${lit.slice(0, 24)}"`);
      }
    }

    const rawLower = rawCode.toLowerCase();
    let wordHits = 0;
    for (const w of words) {
      const wl = w.toLowerCase();
      if (fpLower.includes(wl)) wordHits += 3;
      else if (rawLower.includes(wl)) wordHits += 1;
    }
    score += Math.min(45, wordHits * 4);

    if (score > 0) {
      scores.set(src.filePath, { score, reasons });
    }
  }

  const explicitMatchedPaths = extraFocusPaths.filter((fp) => byPath.has(fp));
  const rankedPrimaryPaths =
    explicitMatchedPaths.length > 0
      ? explicitMatchedPaths
      : Array.from(scores.entries())
          .filter(([, v]) => v.score >= 1)
          .sort((a, b) => b[1].score - a[1].score)
          .slice(0, 5)
          .map(([fp]) => fp);

  const primarySet = new Set(rankedPrimaryPaths);
  const neighborCandidates: Array<{ filePath: string; role: 'caller_neighbor' | 'api_peer'; reason: string; focusSymbols: string[] }> = [];
  const seenNeighbors = new Set<string>();

  for (const pPath of rankedPrimaryPaths) {
    const pNode = graph.nodes.get(pPath);
    if (!pNode) continue;
    const pBaseStem = (pPath.split('/').pop() || '').replace(/\.(tsx?|cjs|mjs)$/, '');

    for (const apiPeer of pNode.apiLinkedFiles) {
      if (!primarySet.has(apiPeer) && !seenNeighbors.has(apiPeer)) {
        seenNeighbors.add(apiPeer);
        neighborCandidates.push({
          filePath: apiPeer,
          role: 'api_peer',
          reason: `API-Brücke zu ${pPath}`,
          focusSymbols: pNode.apiCalls.map((c) => c.normalizedRoute).concat(pNode.apiDefs.map((d) => d.normalizedRoute)),
        });
      }
    }

    for (const callerPath of pNode.usedBy.slice(0, 4)) {
      if (primarySet.has(callerPath) || seenNeighbors.has(callerPath)) continue;
      seenNeighbors.add(callerPath);
      const callerNode = graph.nodes.get(callerPath);
      const importedSyms = callerNode?.importedSymbolsByTarget[pPath] || [pBaseStem];
      neighborCandidates.push({
        filePath: callerPath,
        role: 'caller_neighbor',
        reason: `Importiert/nutzt ${importedSyms.join(', ')} aus ${pPath}`,
        focusSymbols: importedSyms,
      });
    }
  }

  const primaryFiles: AssembledTargetFile[] = [];
  const neighborFiles: AssembledTargetFile[] = [];
  let usedChars = 0;
  const allFocusTerms = [...quotedLiterals, ...apiRoutes, ...words];

  for (const fp of rankedPrimaryPaths) {
    const src = byPath.get(fp);
    if (!src) continue;
    const perFileBudget = Math.min(68000, Math.max(18000, totalCharBudget - usedChars - 14000));
    if (perFileBudget <= 4000) break;
    const ws = assembleFileWorksheet(src, graph.nodes.get(fp), allFocusTerms, 'primary', perFileBudget);
    usedChars += ws.length;
    primaryFiles.push({
      filePath: fp,
      role: 'primary',
      reason: (scores.get(fp)?.reasons || ['Relevant']).slice(0, 3).join(', '),
      lineCount: src.lineCount,
      worksheet: ws,
    });
  }

  const allowedNeighbors = explicitMatchedPaths.length > 0 ? [] : neighborCandidates.slice(0, 3);
  for (const nb of allowedNeighbors) {
    const src = byPath.get(nb.filePath);
    if (!src || src.lineCount > 900) continue;
    const rem = totalCharBudget - usedChars;
    if (rem < 5000) break;
    const ws = assembleFileWorksheet(
      src,
      graph.nodes.get(nb.filePath),
      [...nb.focusSymbols, ...quotedLiterals],
      nb.role,
      nb.role === 'caller_neighbor' ? Math.min(14000, rem) : Math.min(24000, rem)
    );
    usedChars += ws.length;
    neighborFiles.push({
      filePath: nb.filePath,
      role: nb.role,
      reason: nb.reason,
      lineCount: src.lineCount,
      worksheet: ws,
    });
  }

  const formattedPromptContext = [
    ...primaryFiles.map((f) => f.worksheet),
    ...neighborFiles.map((f) => f.worksheet),
  ].join('\n\n');

  return {
    primaryFiles,
    neighborFiles,
    formattedPromptContext,
    totalChars: formattedPromptContext.length,
  };
}

export function executeWorkbenchSearchTool(
  db: WorkbenchDatabase,
  query: string,
  fileFilter?: string
): string {
  const q = (query || '').trim();
  if (!q) return '[SEARCH] Leere Suchanfrage.';
  const latest = (db.sources || []).filter((s) => s.isLatest && Boolean(s.rawCode));
  const graph = getOrBuildRepoGraph(db);
  const filterLower = fileFilter ? fileFilter.trim().toLowerCase() : '';
  const qLower = q.toLowerCase();

  const hits: string[] = [];
  for (const src of latest) {
    if (filterLower && !src.filePath.toLowerCase().includes(filterLower)) continue;
    const lines = (src.rawCode || '').split('\n');
    const node = graph.nodes.get(src.filePath);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(qLower)) {
        const ln = i + 1;
        const enclosing = node?.symbols.find((s) => ln >= s.startLine && ln <= s.endLine);
        const symTag = enclosing ? ` (in ${enclosing.name} [Z.${enclosing.startLine}–${enclosing.endLine}])` : '';
        hits.push(`• ${src.filePath}:${ln}${symTag} -> ${lines[i].trim().slice(0, 160)}`);
        if (hits.length >= 40) break;
      }
    }
    if (hits.length >= 40) break;
  }

  if (hits.length === 0) {
    return `[SEARCH "${q}"] 0 Treffer im Projekt.`;
  }
  return `[SEARCH "${q}" — ${hits.length} Treffer]:\n${hits.join('\n')}`;
}

export function executeWorkbenchReadTool(
  db: WorkbenchDatabase,
  filePath: string,
  options?: { startLine?: number; endLine?: number; symbolName?: string }
): string {
  const targetClean = (filePath || '').trim().replace(/^\/+/, '');
  const latest = (db.sources || []).filter((s) => s.isLatest && Boolean(s.rawCode));
  const src =
    latest.find((s) => s.filePath === targetClean) ||
    latest.find((s) => s.filePath.toLowerCase().endsWith(targetClean.toLowerCase()));

  if (!src || !src.rawCode) {
    return `[READ] Datei "${filePath}" nicht gefunden.`;
  }

  const lines = src.rawCode.split('\n');
  const graph = getOrBuildRepoGraph(db);
  const node = graph.nodes.get(src.filePath);

  if (options?.symbolName && node) {
    const sym = node.symbols.find((s) => s.name === options.symbolName);
    if (sym) {
      const end = Math.min(sym.endLine, sym.startLine + 360);
      return `=== READ ${src.filePath} Symbol ${sym.name} [Z.${sym.startLine}–${end}] ===\n${formatNumberedRange(lines, Math.max(1, sym.startLine - 2), end)}`;
    }
  }

  const start = Math.max(1, options?.startLine ?? 1);
  const end = Math.min(lines.length, options?.endLine ?? start + 420, start + 950);
  return `=== READ ${src.filePath} [Z.${start}–${end} von ${lines.length}] ===\n${formatNumberedRange(lines, start, end)}`;
}

export function parseExplorationToolCalls(text: string): WorkbenchExplorationCall[] {
  const calls: WorkbenchExplorationCall[] = [];
  const tagRe = /<(wb_search|wb_read)\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  const readAttr = (attrs: string, name: string): string | undefined => {
    const am = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(attrs);
    return am ? am[1] : undefined;
  };
  while ((m = tagRe.exec(text)) !== null) {
    const kind = m[1].toLowerCase();
    const attrs = m[2] || '';
    if (kind === 'wb_search') {
      const query = readAttr(attrs, 'query');
      if (query) calls.push({ tool: 'SEARCH', query, fileFilter: readAttr(attrs, 'file') });
    } else if (kind === 'wb_read') {
      const filePath = readAttr(attrs, 'file') || readAttr(attrs, 'path');
      if (filePath) {
        const s = Number(readAttr(attrs, 'start') || '');
        const e = Number(readAttr(attrs, 'end') || '');
        calls.push({
          tool: 'READ',
          filePath,
          startLine: Number.isFinite(s) && s > 0 ? s : undefined,
          endLine: Number.isFinite(e) && e > 0 ? e : undefined,
          symbolName: readAttr(attrs, 'symbol'),
        });
      }
    }
  }
  return calls.slice(0, 6);
}
