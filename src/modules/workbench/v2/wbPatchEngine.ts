export interface ParsedPatchHunk {
  search: string;
  replace: string;
}

export interface ParsedWorkbenchEditBlock {
  filePath: string;
  mode: 'patch' | 'file';
  hunks: ParsedPatchHunk[];
  fullContent?: string;
}

export interface FilePatchApplicationResult {
  ok: boolean;
  filePath: string;
  mode: 'patch' | 'file';
  finalContent: string;
  appliedHunks: number;
  matchStages: Array<'exact' | 'whitespace' | 'fuzzy'>;
  error?: string;
}

function normalizeRelPath(raw: string): string {
  return raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '');
}

function stripAccidentalLineNumbers(block: string, originalSource: string): string {
  const lines = block.split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return block;
  const linePrefixRe = /^\s*\d{1,5}\s\|\s?/;
  const prefixedCount = nonEmpty.filter((l) => linePrefixRe.test(l)).length;
  if (prefixedCount >= Math.ceil(nonEmpty.length * 0.75) && !linePrefixRe.test(originalSource)) {
    return lines.map((l) => l.replace(linePrefixRe, '')).join('\n');
  }
  return block;
}

function parseHunksFromBody(body: string): ParsedPatchHunk[] {
  const hunks: ParsedPatchHunk[] = [];
  const hunkRe =
    /<{3,9}\s*SEARCH[^\n]*\n([\s\S]*?)\n={3,9}\s*\n([\s\S]*?)\n>{3,9}\s*REPLACE/g;
  let m: RegExpExecArray | null;
  while ((m = hunkRe.exec(body)) !== null) {
    hunks.push({
      search: m[1].replace(/\r\n/g, '\n'),
      replace: m[2].replace(/\r\n/g, '\n'),
    });
  }
  return hunks;
}

export function parseWorkbenchEditBlocks(rawOutput: string): ParsedWorkbenchEditBlock[] {
  const results: ParsedWorkbenchEditBlock[] = [];
  const normalized = rawOutput.replace(/\r\n/g, '\n');
  const fenceRe = /```(?:[a-zA-Z0-9_-]+\s+)?(patch|file)\s*:\s*([^\n`]+)\n([\s\S]*?)```/g;

  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(normalized)) !== null) {
    const declaredMode = m[1].toLowerCase() as 'patch' | 'file';
    const filePath = normalizeRelPath(m[2]);
    const body = m[3];
    if (!filePath) continue;

    const detectedHunks = parseHunksFromBody(body);
    if (declaredMode === 'patch' || detectedHunks.length > 0) {
      if (detectedHunks.length > 0) {
        results.push({ filePath, mode: 'patch', hunks: detectedHunks });
      }
    } else {
      results.push({
        filePath,
        mode: 'file',
        hunks: [],
        fullContent: body.replace(/\n$/, ''),
      });
    }
  }

  const mergedByPath = new Map<string, ParsedWorkbenchEditBlock>();
  const order: string[] = [];
  for (const item of results) {
    const prev = mergedByPath.get(item.filePath);
    if (!prev) {
      order.push(item.filePath);
      mergedByPath.set(item.filePath, { ...item, hunks: [...item.hunks] });
    } else if (prev.mode === 'patch' && item.mode === 'patch') {
      prev.hunks.push(...item.hunks);
    } else {
      mergedByPath.set(item.filePath, { ...item, hunks: [...item.hunks] });
    }
  }

  return order.map((fp) => mergedByPath.get(fp)!);
}

function leadingIndentOf(line: string): string {
  const m = /^([ \t]*)/.exec(line);
  return m ? m[1] : '';
}

function reindentReplacement(replaceBlock: string, searchFirstLine: string, actualFirstLine: string): string {
  const searchIndent = leadingIndentOf(searchFirstLine);
  const actualIndent = leadingIndentOf(actualFirstLine);
  if (searchIndent === actualIndent) return replaceBlock;

  return replaceBlock
    .split('\n')
    .map((line) => {
      if (!line.trim()) return '';
      if (searchIndent && line.startsWith(searchIndent)) {
        return actualIndent + line.slice(searchIndent.length);
      }
      if (!searchIndent) {
        return actualIndent + line;
      }
      return line;
    })
    .join('\n');
}

function lineSimilarity(a: string, b: string): number {
  const ta = a.trim().replace(/\s+/g, ' ');
  const tb = b.trim().replace(/\s+/g, ' ');
  if (ta === tb) return 1;
  if (!ta || !tb) return 0;
  const longer = ta.length >= tb.length ? ta : tb;
  const shorter = ta.length >= tb.length ? tb : ta;
  if (longer.includes(shorter) && shorter.length / longer.length >= 0.8) {
    return shorter.length / longer.length;
  }
  if (ta.length < 2 || tb.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < ta.length - 1; i++) {
    const bg = ta.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < tb.length - 1; i++) {
    const bg = tb.slice(i, i + 2);
    const cnt = bigrams.get(bg) || 0;
    if (cnt > 0) {
      bigrams.set(bg, cnt - 1);
      matches++;
    }
  }
  return (2 * matches) / (ta.length - 1 + (tb.length - 1));
}

function applySingleHunk3Stage(
  source: string,
  rawSearch: string,
  rawReplace: string
): { ok: boolean; nextSource: string; stage?: 'exact' | 'whitespace' | 'fuzzy'; error?: string } {
  const search = stripAccidentalLineNumbers(rawSearch, source);
  const replace = stripAccidentalLineNumbers(rawReplace, source);

  if (!search.trim()) {
    return { ok: false, nextSource: source, error: 'Leerer SEARCH-Block ist nicht erlaubt.' };
  }

  const firstIdx = source.indexOf(search);
  if (firstIdx !== -1) {
    const secondIdx = source.indexOf(search, firstIdx + 1);
    if (secondIdx !== -1) {
      return {
        ok: false,
        nextSource: source,
        error: `SEARCH-Block kommt mehrfach (${search.split('\n')[0].trim().slice(0, 50)}…) vor — bitte 2–3 Nachbarzeilen mehr Kontext angeben.`,
      };
    }
    const nextSource = source.slice(0, firstIdx) + replace + source.slice(firstIdx + search.length);
    return { ok: true, nextSource, stage: 'exact' };
  }

  const srcLines = source.split('\n');
  const searchLines = search.split('\n');
  const sTrimmed = searchLines.map((l) => l.trim());
  const wsMatches: Array<{ start: number; end: number }> = [];
  const nonEmptySearch = sTrimmed.filter(Boolean);

  if (nonEmptySearch.length > 0) {
    for (let i = 0; i < srcLines.length; i++) {
      if (srcLines[i].trim() !== nonEmptySearch[0]) continue;
      let sPtr = 0;
      while (sPtr < sTrimmed.length && !sTrimmed[sPtr]) sPtr++;
      let srcPtr = i;
      let matchedAll = true;

      while (sPtr < sTrimmed.length) {
        if (!sTrimmed[sPtr]) {
          sPtr++;
          if (srcPtr < srcLines.length && !srcLines[srcPtr].trim()) srcPtr++;
          continue;
        }
        while (srcPtr < srcLines.length && !srcLines[srcPtr].trim()) {
          srcPtr++;
        }
        if (srcPtr >= srcLines.length || srcLines[srcPtr].trim() !== sTrimmed[sPtr]) {
          matchedAll = false;
          break;
        }
        sPtr++;
        srcPtr++;
      }

      if (matchedAll) {
        wsMatches.push({ start: i, end: srcPtr });
      }
    }
  }

  if (wsMatches.length === 1) {
    const { start, end } = wsMatches[0];
    const firstNonEmptySearch = searchLines.find((l) => l.trim().length > 0) || searchLines[0];
    const firstNonEmptyActual =
      srcLines.slice(start, end).find((l) => l.trim().length > 0) || srcLines[start];
    const adjustedReplace = reindentReplacement(replace, firstNonEmptySearch, firstNonEmptyActual);
    const nextLines = [
      ...srcLines.slice(0, start),
      ...adjustedReplace.split('\n'),
      ...srcLines.slice(end),
    ];
    return { ok: true, nextSource: nextLines.join('\n'), stage: 'whitespace' };
  }
  if (wsMatches.length > 1) {
    return {
      ok: false,
      nextSource: source,
      error: `SEARCH-Block (Whitespace-Match) ist mehrdeutig (${wsMatches.length} Stellen).`,
    };
  }

  const winLen = searchLines.length;
  if (winLen >= 2 && winLen <= srcLines.length) {
    let bestScore = 0;
    let secondBestScore = 0;
    let bestStart = -1;

    const firstAnchor = sTrimmed.find(Boolean) || '';
    const lastAnchor = [...sTrimmed].reverse().find(Boolean) || '';

    for (let i = 0; i <= srcLines.length - winLen; i++) {
      const headSim = lineSimilarity(srcLines[i], firstAnchor);
      const tailSim = lineSimilarity(srcLines[i + winLen - 1], lastAnchor);
      if (headSim < 0.65 && tailSim < 0.65) continue;

      let sum = 0;
      for (let k = 0; k < winLen; k++) {
        sum += lineSimilarity(srcLines[i + k], searchLines[k]);
      }
      const avg = sum / winLen;
      if (avg > bestScore) {
        secondBestScore = bestScore;
        bestScore = avg;
        bestStart = i;
      } else if (avg > secondBestScore) {
        secondBestScore = avg;
      }
    }

    if (bestScore >= 0.88 && bestScore - secondBestScore >= 0.06 && bestStart >= 0) {
      const firstNonEmptySearch = searchLines.find((l) => l.trim().length > 0) || searchLines[0];
      const firstNonEmptyActual =
        srcLines.slice(bestStart, bestStart + winLen).find((l) => l.trim().length > 0) ||
        srcLines[bestStart];
      const adjustedReplace = reindentReplacement(replace, firstNonEmptySearch, firstNonEmptyActual);
      const nextLines = [
        ...srcLines.slice(0, bestStart),
        ...adjustedReplace.split('\n'),
        ...srcLines.slice(bestStart + winLen),
      ];
      return { ok: true, nextSource: nextLines.join('\n'), stage: 'fuzzy' };
    }
  }

  const preview = searchLines.slice(0, 2).map((l) => l.trim()).filter(Boolean).join(' / ');
  return {
    ok: false,
    nextSource: source,
    error: `SEARCH-Block nicht gefunden ("${preview.slice(0, 80)}").`,
  };
}

function validatePatchedContent(
  filePath: string,
  originalContent: string | undefined,
  nextContent: string,
  mode: 'patch' | 'file'
): string | null {
  if (/^<{5,9}\s*SEARCH\b/m.test(nextContent) || /^>{5,9}\s*REPLACE\b/m.test(nextContent)) {
    return `${filePath}: Ungelöste SEARCH/REPLACE-Marker im Ergebnis gefunden.`;
  }
  const lazyPlaceholderRe =
    /\/\/\s*\.\.\.\s*(?:rest\s+of|existing\s+code|unverändert|unchanged|bleibt\s+gleich)/i;
  if (mode === 'file' && originalContent && originalContent.length > 400) {
    if (lazyPlaceholderRe.test(nextContent) && nextContent.length < originalContent.length * 0.75) {
      return `${filePath}: Unvollständige Voll-Datei mit Auslassungs-Kommentar erkannt — nutze stattdessen patch:${filePath}!`;
    }
  }
  return null;
}

export function applyWorkbenchEditBlock(
  edit: ParsedWorkbenchEditBlock,
  originalContent: string | undefined
): FilePatchApplicationResult {
  if (edit.mode === 'file') {
    const cleaned = stripAccidentalLineNumbers(edit.fullContent ?? '', originalContent ?? '');
    const err = validatePatchedContent(edit.filePath, originalContent, cleaned, 'file');
    if (err) {
      return {
        ok: false,
        filePath: edit.filePath,
        mode: 'file',
        finalContent: originalContent ?? '',
        appliedHunks: 0,
        matchStages: [],
        error: err,
      };
    }
    return {
      ok: true,
      filePath: edit.filePath,
      mode: 'file',
      finalContent: cleaned,
      appliedHunks: 1,
      matchStages: ['exact'],
    };
  }

  if (originalContent === undefined) {
    return {
      ok: false,
      filePath: edit.filePath,
      mode: 'patch',
      finalContent: '',
      appliedHunks: 0,
      matchStages: [],
      error: `${edit.filePath}: Datei existiert noch nicht — für neue Dateien bitte \`\`\`file:${edit.filePath}\`\`\` verwenden.`,
    };
  }

  let working = originalContent.replace(/\r\n/g, '\n');
  const stages: Array<'exact' | 'whitespace' | 'fuzzy'> = [];

  for (let idx = 0; idx < edit.hunks.length; idx++) {
    const hunk = edit.hunks[idx];
    const res = applySingleHunk3Stage(working, hunk.search, hunk.replace);
    if (!res.ok) {
      return {
        ok: false,
        filePath: edit.filePath,
        mode: 'patch',
        finalContent: originalContent,
        appliedHunks: idx,
        matchStages: stages,
        error: `${edit.filePath} (Hunk #${idx + 1}/${edit.hunks.length}): ${res.error}`,
      };
    }
    working = res.nextSource;
    if (res.stage) stages.push(res.stage);
  }

  const sanityErr = validatePatchedContent(edit.filePath, originalContent, working, 'patch');
  if (sanityErr) {
    return {
      ok: false,
      filePath: edit.filePath,
      mode: 'patch',
      finalContent: originalContent,
      appliedHunks: 0,
      matchStages: stages,
      error: sanityErr,
    };
  }

  return {
    ok: true,
    filePath: edit.filePath,
    mode: 'patch',
    finalContent: working,
    appliedHunks: edit.hunks.length,
    matchStages: stages,
  };
}
