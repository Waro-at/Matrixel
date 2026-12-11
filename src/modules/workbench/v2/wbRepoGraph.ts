import type {
  WorkbenchDatabase,
  WorkbenchSourceRecord,
  WorkbenchSymbolKind,
} from '../workbenchDb';

export interface RepoSymbolSpan {
  name: string;
  kind: WorkbenchSymbolKind;
  exported: boolean;
  startLine: number;
  endLine: number;
  signature: string;
}

export interface RepoApiEndpointDef {
  method: string;
  rawRoute: string;
  normalizedRoute: string;
  startLine: number;
  endLine: number;
}

export interface RepoApiCallSite {
  rawRoute: string;
  normalizedRoute: string;
  line: number;
}

export interface RepoFileNode {
  sourceId: string;
  filePath: string;
  lineCount: number;
  version: number;
  rawImports: string[];
  resolvedImports: string[];
  importedSymbolsByTarget: Record<string, string[]>;
  usedBy: string[];
  jsxUsedComponents: string[];
  apiDefs: RepoApiEndpointDef[];
  apiCalls: RepoApiCallSite[];
  apiLinkedFiles: string[];
  symbols: RepoSymbolSpan[];
}

export interface RepoApiBridgeEntry {
  normalizedRoute: string;
  definedIn: Array<{ filePath: string; method: string; startLine: number; endLine: number }>;
  calledBy: Array<{ filePath: string; line: number }>;
}

export interface WorkbenchRepoGraph {
  cacheKey: string;
  builtAt: number;
  buildDurationMs: number;
  nodes: Map<string, RepoFileNode>;
  symbolIndex: Map<string, Array<{ filePath: string; symbol: RepoSymbolSpan }>>;
  apiBridge: Map<string, RepoApiBridgeEntry>;
}

export function normalizeApiRoutePath(raw: string): string {
  const withoutQuery = raw.split('?')[0].split('#')[0].trim();
  const replacedTpl = withoutQuery
    .replace(/\$\{[^}]+\}/g, ':param')
    .replace(/:[a-zA-Z0-9_]+/g, ':param')
    .replace(/\/+$/g, '');
  return replacedTpl || '/api';
}

function findMatchingBraceEndLine(lines: string[], startIdx: number): number {
  let depth = 0;
  let opened = false;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inBlockComment = false;

  const maxIdx = Math.min(lines.length - 1, startIdx + 1800);
  for (let i = startIdx; i <= maxIdx; i++) {
    const line = lines[i];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      const next = c + 1 < line.length ? line[c + 1] : '';

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          c++;
        }
        continue;
      }
      if (!inSingle && !inDouble && !inTemplate) {
        if (ch === '/' && next === '/') break;
        if (ch === '/' && next === '*') {
          inBlockComment = true;
          c++;
          continue;
        }
      }
      if (ch === '\\') {
        c++;
        continue;
      }
      if (!inDouble && !inTemplate && ch === "'") {
        inSingle = !inSingle;
        continue;
      }
      if (!inSingle && !inTemplate && ch === '"') {
        inDouble = !inDouble;
        continue;
      }
      if (!inSingle && !inDouble && ch === '`') {
        inTemplate = !inTemplate;
        continue;
      }
      if (inSingle || inDouble || inTemplate) continue;

      if (ch === '{') {
        depth++;
        opened = true;
      } else if (ch === '}') {
        depth--;
        if (opened && depth <= 0) {
          return i + 1;
        }
      }
    }
    if (!opened && i > startIdx + 12 && line.trimEnd().endsWith(';')) {
      return i + 1;
    }
  }
  return Math.min(lines.length, startIdx + 1);
}

function extractSymbolsWithSpans(lines: string[]): RepoSymbolSpan[] {
  const results: RepoSymbolSpan[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

    const indent = raw.length - raw.trimStart().length;
    if (indent > 4) continue;

    const exported = trimmed.startsWith('export ');
    let match: RegExpExecArray | null = null;
    let kind: WorkbenchSymbolKind = 'function';
    let name = '';

    if ((match = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*[<(]/.exec(trimmed))) {
      name = match[1];
      kind = /^[A-Z]/.test(name) ? 'component' : 'function';
    } else if ((match = /^(?:export\s+)?interface\s+([A-Za-z0-9_$]+)/.exec(trimmed))) {
      name = match[1];
      kind = 'interface';
    } else if ((match = /^(?:export\s+)?type\s+([A-Za-z0-9_$]+)\s*[<=]/.exec(trimmed))) {
      name = match[1];
      kind = 'type';
    } else if ((match = /^(?:export\s+)?class\s+([A-Za-z0-9_$]+)/.exec(trimmed))) {
      name = match[1];
      kind = 'class';
    } else if (
      (match =
        /^(?:export\s+)?const\s+([A-Za-z0-9_$]+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>/.exec(
          trimmed
        ))
    ) {
      name = match[1];
      kind = /^[A-Z]/.test(name) ? 'component' : 'function';
    } else if (
      (match =
        /^(?:export\s+)?const\s+([A-Z][A-Za-z0-9_$]*)\s*(?::[^=]+)?=\s*(?:React\.)?(?:memo|forwardRef|lazy)\s*[<(]/.exec(
          trimmed
        ))
    ) {
      name = match[1];
      kind = 'component';
    } else if (exported && (match = /^export\s+const\s+([A-Za-z0-9_$]+)\b/.exec(trimmed))) {
      name = match[1];
      kind = 'const';
    }

    if (!name) continue;
    const key = `${name}@${i + 1}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const endLine =
      kind === 'type' && !trimmed.includes('{')
        ? Math.min(lines.length, i + 4)
        : findMatchingBraceEndLine(lines, i);

    const sigParts = [lines[i].trim()];
    if (!sigParts[0].includes('{') && !sigParts[0].endsWith(';') && i + 1 < lines.length) {
      sigParts.push(lines[i + 1].trim());
    }
    const cleanSig = sigParts
      .join(' ')
      .replace(/\s*\{[\s\S]*$/, '')
      .replace(/\s+/g, ' ')
      .slice(0, 140);

    results.push({
      name,
      kind,
      exported,
      startLine: i + 1,
      endLine: Math.max(i + 1, endLine),
      signature: cleanSig,
    });
  }

  return results;
}

function parseFileImports(rawCode: string): Array<{ spec: string; names: string[] }> {
  const out: Array<{ spec: string; names: string[] }> = [];
  const staticImportRe = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = staticImportRe.exec(rawCode)) !== null) {
    const clause = m[1].replace(/\btype\b/g, ' ').trim();
    const spec = m[2].trim();
    const names: string[] = [];
    const braceMatch = /\{([^}]+)\}/.exec(clause);
    if (braceMatch) {
      for (const part of braceMatch[1].split(',')) {
        const clean = part.trim().split(/\s+as\s+/)[0].trim();
        if (clean && /^[A-Za-z0-9_$]+$/.test(clean)) names.push(clean);
      }
    }
    const defaultPart = clause.replace(/\{[^}]*\}/g, '').replace(/,/g, '').trim();
    if (defaultPart && /^[A-Za-z0-9_$]+$/.test(defaultPart)) {
      names.push(defaultPart);
    }
    out.push({ spec, names });
  }

  const dynRe = /(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((m = dynRe.exec(rawCode)) !== null) {
    out.push({ spec: m[1].trim(), names: [] });
  }
  return out;
}

function resolveRelativeImport(
  fromFilePath: string,
  spec: string,
  knownFiles: Set<string>
): string | null {
  if (!spec.startsWith('.')) return null;
  const fromParts = fromFilePath.split('/');
  fromParts.pop();
  for (const seg of spec.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') fromParts.pop();
    else fromParts.push(seg);
  }
  const base = fromParts.join('/');
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.cjs`,
    `${base}.mjs`,
    `${base}.css`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  const stripped = base.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, '');
  if (stripped !== base) {
    candidates.push(stripped, `${stripped}.ts`, `${stripped}.tsx`);
  }
  for (const c of candidates) {
    if (knownFiles.has(c)) return c;
  }
  return null;
}

function extractApiRoutesAndCalls(
  filePath: string,
  lines: string[]
): { defs: RepoApiEndpointDef[]; calls: RepoApiCallSite[] } {
  const defs: RepoApiEndpointDef[] = [];
  const calls: RepoApiCallSite[] = [];
  const isServerFile = filePath.startsWith('server/') || filePath === 'server.ts';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isServerFile) {
      const defRe = /\bapp\.(get|post|put|delete|patch)\s*\(\s*(\[[^\]]+\]|['"`][^'"`]+['"`])/g;
      let dm: RegExpExecArray | null;
      while ((dm = defRe.exec(line)) !== null) {
        const method = dm[1].toUpperCase();
        const routeExpr = dm[2];
        const routeStrRe = /['"`](\/api\/[^'"`]+)['"`]/g;
        let rm: RegExpExecArray | null;
        const endLine = findMatchingBraceEndLine(lines, i);
        while ((rm = routeStrRe.exec(routeExpr)) !== null) {
          defs.push({
            method,
            rawRoute: rm[1],
            normalizedRoute: normalizeApiRoutePath(rm[1]),
            startLine: i + 1,
            endLine,
          });
        }
      }
    } else if (line.includes('/api/')) {
      const callRe = /['"`](\/api\/[a-zA-Z0-9_\-/:${}.]+)['"`]/g;
      let cm: RegExpExecArray | null;
      while ((cm = callRe.exec(line)) !== null) {
        calls.push({
          rawRoute: cm[1],
          normalizedRoute: normalizeApiRoutePath(cm[1]),
          line: i + 1,
        });
      }
    }
  }
  return { defs, calls };
}

function extractJsxComponents(rawCode: string): string[] {
  const set = new Set<string>();
  const re = /<([A-Z][A-Za-z0-9_]+)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawCode)) !== null) {
    set.add(m[1]);
  }
  return Array.from(set);
}

let cachedGraph: WorkbenchRepoGraph | null = null;

function computeGraphCacheKey(latest: WorkbenchSourceRecord[], updatedAt: number): string {
  let lenSum = 0;
  for (const s of latest) lenSum += s.rawCode ? s.rawCode.length : s.lineCount;
  return `${updatedAt}:${latest.length}:${lenSum}`;
}

export function getOrBuildRepoGraph(db: WorkbenchDatabase): WorkbenchRepoGraph {
  const latest = (db.sources || []).filter((s) => s.isLatest);
  const cacheKey = computeGraphCacheKey(latest, db.updatedAt || 0);
  if (cachedGraph && cachedGraph.cacheKey === cacheKey) {
    return cachedGraph;
  }

  const t0 = Date.now();
  const knownFiles = new Set<string>(latest.map((s) => s.filePath));
  const nodes = new Map<string, RepoFileNode>();
  const symbolIndex = new Map<string, Array<{ filePath: string; symbol: RepoSymbolSpan }>>();
  const apiBridge = new Map<string, RepoApiBridgeEntry>();

  for (const src of latest) {
    const code = src.rawCode || '';
    const lines = code ? code.split('\n') : [];
    const parsedImports = code ? parseFileImports(code) : [];
    const resolvedSet = new Set<string>();
    const importedSymbolsByTarget: Record<string, string[]> = {};

    for (const imp of parsedImports) {
      const target = resolveRelativeImport(src.filePath, imp.spec, knownFiles);
      if (target && target !== src.filePath) {
        resolvedSet.add(target);
        if (imp.names.length > 0) {
          const prev = importedSymbolsByTarget[target] || [];
          importedSymbolsByTarget[target] = Array.from(new Set([...prev, ...imp.names]));
        }
      }
    }

    const symbols = lines.length > 0 ? extractSymbolsWithSpans(lines) : [];
    for (const sym of symbols) {
      const bucket = symbolIndex.get(sym.name) || [];
      bucket.push({ filePath: src.filePath, symbol: sym });
      symbolIndex.set(sym.name, bucket);
    }

    const { defs, calls } = lines.length > 0
      ? extractApiRoutesAndCalls(src.filePath, lines)
      : { defs: [], calls: [] };

    for (const d of defs) {
      const entry = apiBridge.get(d.normalizedRoute) || {
        normalizedRoute: d.normalizedRoute,
        definedIn: [],
        calledBy: [],
      };
      entry.definedIn.push({
        filePath: src.filePath,
        method: d.method,
        startLine: d.startLine,
        endLine: d.endLine,
      });
      apiBridge.set(d.normalizedRoute, entry);
    }
    for (const c of calls) {
      const entry = apiBridge.get(c.normalizedRoute) || {
        normalizedRoute: c.normalizedRoute,
        definedIn: [],
        calledBy: [],
      };
      entry.calledBy.push({ filePath: src.filePath, line: c.line });
      apiBridge.set(c.normalizedRoute, entry);
    }

    nodes.set(src.filePath, {
      sourceId: src.sourceId,
      filePath: src.filePath,
      lineCount: src.lineCount || lines.length,
      version: src.version,
      rawImports: parsedImports.map((p) => p.spec),
      resolvedImports: Array.from(resolvedSet),
      importedSymbolsByTarget,
      usedBy: [],
      jsxUsedComponents: src.filePath.endsWith('.tsx') && code ? extractJsxComponents(code) : [],
      apiDefs: defs,
      apiCalls: calls,
      apiLinkedFiles: [],
      symbols,
    });
  }

  for (const node of Array.from(nodes.values())) {
    for (const targetPath of node.resolvedImports) {
      const targetNode = nodes.get(targetPath);
      if (targetNode && !targetNode.usedBy.includes(node.filePath)) {
        targetNode.usedBy.push(node.filePath);
      }
    }
  }

  for (const bridge of Array.from(apiBridge.values())) {
    if (bridge.definedIn.length === 0 || bridge.calledBy.length === 0) continue;
    for (const def of bridge.definedIn) {
      const defNode = nodes.get(def.filePath);
      for (const caller of bridge.calledBy) {
        const callerNode = nodes.get(caller.filePath);
        if (defNode && caller.filePath !== def.filePath && !defNode.apiLinkedFiles.includes(caller.filePath)) {
          defNode.apiLinkedFiles.push(caller.filePath);
        }
        if (callerNode && def.filePath !== caller.filePath && !callerNode.apiLinkedFiles.includes(def.filePath)) {
          callerNode.apiLinkedFiles.push(def.filePath);
        }
      }
    }
  }

  cachedGraph = {
    cacheKey,
    builtAt: Date.now(),
    buildDurationMs: Math.max(1, Date.now() - t0),
    nodes,
    symbolIndex,
    apiBridge,
  };
  return cachedGraph;
}
