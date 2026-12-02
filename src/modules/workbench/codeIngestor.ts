import { getFirebaseAuthHeaders } from '../../firebase';
import {
  computeFastContentHash,
  formatSourceId,
  getLatestSourceForPath,
  getActiveWorkbenchId,
  loadWorkbenchDb,
  saveWorkbenchDb,
  type WorkbenchDatabase,
  type WorkbenchSourceRecord,
  type WorkbenchStenoBlock,
  type WorkbenchSymbol,
} from './workbenchDb';

export interface ScannedSourceFile {
  filePath: string;
  content: string;
}

export interface WorkbenchIngestProgress {
  phase: 'scanning' | 'parsing' | 'saving' | 'done';
  processed: number;
  total: number;
  currentFile?: string;
}

export interface WorkbenchIngestResult {
  db: WorkbenchDatabase;
  scannedCount: number;
  addedFiles: number;
  updatedFiles: number;
  unchangedFiles: number;
  skippedFiles: number;
  newBlocksCreated: number;
}

export const ALLOWED_WORKBENCH_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.cjs',
  '.mjs',
  '.json',
  '.sh',
  '.css',
  '.html',
  '.java',
]);

const IGNORED_PATH_SEGMENTS = new Set([
  'node_modules',
  'dist',
  'dist-server',
  '.git',
  '.gradle',
  'intermediates',
  'generated',
  '.matrixel-local-vault',
  '.cache',
  '.vite',
  'coverage',
  'build',
]);

const IGNORED_EXACT_FILENAMES = new Set([
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'yarn.lock',
  'pnpm-lock.yaml',
]);

function normalizeRelativeFilePath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .trim();
}

export function isEligibleWorkbenchFilePath(rawPath: string): boolean {
  const clean = normalizeRelativeFilePath(rawPath);
  if (!clean || clean.includes('..')) return false;
  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 0) return false;

  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i].toLowerCase();
    if (
      seg.startsWith('.') ||
      seg.startsWith('wb-') ||
      IGNORED_PATH_SEGMENTS.has(seg) ||
      seg.startsWith('release')
    ) {
      return false;
    }
  }

  const fileName = segments[segments.length - 1];
  const lowerName = fileName.toLowerCase();
  if (IGNORED_EXACT_FILENAMES.has(lowerName)) return false;
  if (lowerName.startsWith('.env') && lowerName !== '.env.example') return false;
  if (lowerName.endsWith('.enc.json')) return false;
  if (lowerName.includes('serviceaccount') && lowerName.endsWith('.json')) return false;

  const dotIdx = lowerName.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const ext = lowerName.slice(dotIdx);
  return ALLOWED_WORKBENCH_EXTENSIONS.has(ext);
}

/**
 * Extracts functions, React components, classes, interfaces, types, Express routes,
 * and top-level imports/exports with exact 1-based line numbers.
 */
export function extractSymbolsAndImports(
  filePath: string,
  rawCode: string
): {
  symbols: WorkbenchSymbol[];
  imports: string[];
  exports: string[];
} {
  const lines = rawCode.split(/\r?\n/);
  const lowerPath = filePath.toLowerCase();
  const symbols: WorkbenchSymbol[] = [];
  const imports: string[] = [];
  const exportsList: string[] = [];
  const seenSymbols = new Set<string>();
  const seenImports = new Set<string>();
  const seenExports = new Set<string>();

  const pushSymbol = (sym: WorkbenchSymbol) => {
    const key = `${sym.kind}:${sym.name}:${sym.line}`;
    if (seenSymbols.has(key)) return;
    seenSymbols.add(key);
    symbols.push(sym);
    if (sym.exported && !seenExports.has(sym.name)) {
      seenExports.add(sym.name);
      exportsList.push(sym.name);
    }
  };

  if (lowerPath.endsWith('.json')) {
    try {
      const parsed = JSON.parse(rawCode) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const key of Object.keys(parsed).slice(0, 24)) {
          const lineIdx = lines.findIndex((ln) => ln.includes(`"${key}"`));
          pushSymbol({
            name: key,
            kind: 'const',
            line: lineIdx >= 0 ? lineIdx + 1 : 1,
          });
        }
      }
    } catch {
      // Ignore malformed JSON
    }
    return { symbols, imports, exports: exportsList };
  }

  if (lowerPath.endsWith('.sh')) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fnMatch = /^\s*(?:function\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*\)\s*\{?/.exec(line);
      if (fnMatch) {
        pushSymbol({ name: fnMatch[1], kind: 'function', line: i + 1 });
      }
    }
    return { symbols, imports, exports: exportsList };
  }

  if (lowerPath.endsWith('.css')) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      const varMatch = /^(--[a-zA-Z0-9_-]+)\s*:/.exec(line);
      if (varMatch && symbols.length < 40) {
        pushSymbol({ name: varMatch[1], kind: 'const', line: i + 1 });
        continue;
      }
      const keyframeMatch = /^@keyframes\s+([A-Za-z0-9_-]+)/.exec(line);
      if (keyframeMatch) {
        pushSymbol({ name: `@keyframes ${keyframeMatch[1]}`, kind: 'const', line: i + 1 });
      }
    }
    return { symbols, imports, exports: exportsList };
  }

  if (lowerPath.endsWith('.html')) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const scriptMatch = /<script[^>]+src=["']([^"']+)["']/i.exec(line);
      if (scriptMatch && !seenImports.has(scriptMatch[1])) {
        seenImports.add(scriptMatch[1]);
        imports.push(scriptMatch[1]);
      }
      const idMatch = /id=["']([A-Za-z0-9_-]+)["']/.exec(line);
      if (idMatch && symbols.length < 25) {
        pushSymbol({ name: `#${idMatch[1]}`, kind: 'const', line: i + 1 });
      }
    }
    return { symbols, imports, exports: exportsList };
  }

  // TypeScript / TSX / JS (.ts, .tsx, .mjs, .cjs)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNum = i + 1;

    // Imports (ES modules & CommonJS require)
    const esImport = /\bfrom\s+['"]([^'"]+)['"]/.exec(line);
    if (esImport && !seenImports.has(esImport[1])) {
      seenImports.add(esImport[1]);
      imports.push(esImport[1]);
    } else {
      const sideEffectImport = /^\s*import\s+['"]([^'"]+)['"]/.exec(line);
      if (sideEffectImport && !seenImports.has(sideEffectImport[1])) {
        seenImports.add(sideEffectImport[1]);
        imports.push(sideEffectImport[1]);
      } else {
        const reqMatch = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/.exec(line);
        if (reqMatch && !seenImports.has(reqMatch[1])) {
          seenImports.add(reqMatch[1]);
          imports.push(reqMatch[1]);
        }
      }
    }

    // Express / HTTP routes: app.get('/api/...', ...) or router.post(...)
    const routeMatch =
      /^\s*(?:app|router)\.(get|post|put|patch|delete|use)\(\s*['"]([^'"]+)['"]/.exec(line);
    if (routeMatch) {
      pushSymbol({
        name: `${routeMatch[1].toUpperCase()} ${routeMatch[2]}`,
        kind: 'route',
        line: lineNum,
      });
      continue;
    }

    // Function declarations
    const fnDecl =
      /^\s*(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*[<(]/.exec(
        line
      );
    if (fnDecl) {
      const isExported = Boolean(fnDecl[1]);
      const name = fnDecl[2];
      const isReactComp = lowerPath.endsWith('.tsx') && /^[A-Z]/.test(name);
      pushSymbol({
        name,
        kind: isReactComp ? 'component' : 'function',
        line: lineNum,
        exported: isExported,
      });
      continue;
    }

    // Class declarations
    const classDecl =
      /^\s*(export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(
        line
      );
    if (classDecl) {
      pushSymbol({
        name: classDecl[2],
        kind: 'class',
        line: lineNum,
        exported: Boolean(classDecl[1]),
      });
      continue;
    }

    // Interface declarations
    const ifaceDecl =
      /^\s*(export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(line);
    if (ifaceDecl) {
      pushSymbol({
        name: ifaceDecl[2],
        kind: 'interface',
        line: lineNum,
        exported: Boolean(ifaceDecl[1]),
      });
      continue;
    }

    // Type declarations
    const typeDecl =
      /^\s*(export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:<[^>]*>)?\s*=/.exec(line);
    if (typeDecl) {
      pushSymbol({
        name: typeDecl[2],
        kind: 'type',
        line: lineNum,
        exported: Boolean(typeDecl[1]),
      });
      continue;
    }

    // Arrow functions, React.FC components, and exported constants
    const constDecl =
      /^\s*(export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::\s*([^=]+?))?\s*=\s*(.+)$/.exec(
        line
      );
    if (constDecl) {
      const isExported = Boolean(constDecl[1]);
      const name = constDecl[2];
      const typeAnnot = (constDecl[3] || '').trim();
      const rhs = (constDecl[4] || '').trim();
      const isComponent =
        lowerPath.endsWith('.tsx') &&
        /^[A-Z]/.test(name) &&
        (/React\.FC|FC<|forwardRef|memo\(/.test(typeAnnot) ||
          /React\.memo|React\.forwardRef|^\(?.*=>/.test(rhs));
      const isArrowFn =
        /^(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=>/.test(rhs) ||
        /^(?:async\s+)?\(/.test(rhs) && line.includes('=>');
      const isTopLevelIndent = /^\s{0,2}(?:export\s+)?const\b/.test(line);

      if (isComponent) {
        pushSymbol({ name, kind: 'component', line: lineNum, exported: isExported });
      } else if (isArrowFn && (isExported || isTopLevelIndent)) {
        pushSymbol({ name, kind: 'function', line: lineNum, exported: isExported });
      } else if (isExported) {
        pushSymbol({ name, kind: 'const', line: lineNum, exported: true });
      }
    }
  }

  return { symbols, imports, exports: exportsList };
}

function inferFilePurpose(filePath: string, symbols: WorkbenchSymbol[]): string {
  const lower = filePath.toLowerCase();
  const routeCount = symbols.filter((s) => s.kind === 'route').length;
  const compCount = symbols.filter((s) => s.kind === 'component').length;

  if (lower === 'server.ts' || lower.endsWith('/server.ts')) {
    return `Backend-Express-Server & API-Router (${routeCount} Endpunkte erkannt).`;
  }
  if (lower.includes('/components/') && compCount > 0) {
    return `UI-Komponente (${symbols
      .filter((s) => s.kind === 'component')
      .map((s) => s.name)
      .slice(0, 3)
      .join(', ')}).`;
  }
  if (lower.includes('/modules/workbench/')) {
    return 'Werkbank-Modul (Code-Datenbank, Scanner & Versionierung).';
  }
  if (lower.includes('/modules/')) {
    return 'Matrixel-Erweiterungsmodul / Modul-Steuerung.';
  }
  if (lower.includes('/services/')) {
    return 'Service-Layer für Geschäftslogik, Persistenz oder externe Schnittstellen.';
  }
  if (lower.includes('/hooks/')) {
    return 'Wiederverwendbarer React-Hook.';
  }
  if (lower.includes('/utils/')) {
    return 'Hilfsfunktionen & plattformübergreifende Utilities.';
  }
  if (lower.includes('/types/')) {
    return 'Zentrale TypeScript-Typdefinitionen & Datenmodelle.';
  }
  if (lower.includes('/i18n/')) {
    return 'Mehrsprachigkeit & Lokalisierungs-Logik.';
  }
  if (lower.endsWith('package.json')) {
    return 'Projekt-Manifest, npm-Skripte & Abhängigkeiten.';
  }
  if (lower.endsWith('.sh')) {
    return 'Shell-Automatisierungs- / Build-Skript.';
  }
  if (lower.endsWith('.css')) {
    return 'Stylesheet, Theme-Tokens & Layout-Regeln.';
  }
  if (lower.endsWith('.html')) {
    return 'HTML-Einstiegspunkt & App-Metadaten.';
  }
  return 'Projekt-Quelldatei.';
}

export function buildFileStenoSummary(params: {
  filePath: string;
  version: number;
  lineCount: number;
  symbols: WorkbenchSymbol[];
  imports: string[];
  exports: string[];
  previousVersion?: WorkbenchSourceRecord;
}): string {
  const { filePath, version, lineCount, symbols, imports, exports: exportsList, previousVersion } =
    params;

  const lines: string[] = [];
  lines.push(`Aufgabe: ${inferFilePurpose(filePath, symbols)} (${lineCount} Zeilen, v${version})`);

  if (previousVersion) {
    const lineDelta = lineCount - previousVersion.lineCount;
    const deltaText = lineDelta === 0 ? '±0 Zeilen' : lineDelta > 0 ? `+${lineDelta} Zeilen` : `${lineDelta} Zeilen`;
    lines.push(
      `Änderung ggü. v${previousVersion.version} (${previousVersion.sourceId}): ${deltaText} (${previousVersion.symbols.length} → ${symbols.length} Symbole).`
    );
  }

  const routes = symbols.filter((s) => s.kind === 'route');
  const mainSymbols = symbols.filter((s) => s.kind !== 'route');

  if (mainSymbols.length > 0) {
    const formatted = mainSymbols
      .slice(0, 14)
      .map((s) => `${s.name} [Z.${s.line}]`)
      .join(', ');
    const overflow = mainSymbols.length > 14 ? ` (+${mainSymbols.length - 14} weitere)` : '';
    lines.push(`Symbole: ${formatted}${overflow}`);
  }

  if (routes.length > 0) {
    const formattedRoutes = routes
      .slice(0, 10)
      .map((r) => `${r.name} [Z.${r.line}]`)
      .join(', ');
    const overflow = routes.length > 10 ? ` (+${routes.length - 10} weitere)` : '';
    lines.push(`API-Routen: ${formattedRoutes}${overflow}`);
  }

  if (exportsList.length > 0) {
    const expText = exportsList.slice(0, 10).join(', ');
    const overflow = exportsList.length > 10 ? ` (+${exportsList.length - 10})` : '';
    lines.push(`Exports: ${expText}${overflow}`);
  }

  if (imports.length > 0) {
    const localImports = imports.filter((imp) => imp.startsWith('.'));
    const pkgImports = imports.filter((imp) => !imp.startsWith('.'));
    const parts: string[] = [];
    if (localImports.length > 0) {
      parts.push(
        `intern: ${localImports.slice(0, 6).join(', ')}${
          localImports.length > 6 ? ` (+${localImports.length - 6})` : ''
        }`
      );
    }
    if (pkgImports.length > 0) {
      parts.push(
        `Pakete: ${pkgImports.slice(0, 6).join(', ')}${
          pkgImports.length > 6 ? ` (+${pkgImports.length - 6})` : ''
        }`
      );
    }
    if (parts.length > 0) {
      lines.push(`Abhängigkeiten: ${parts.join(' | ')}`);
    }
  }

  return lines.join('\n');
}

export async function ingestFilesIntoWorkbenchDb(
  rawFiles: ScannedSourceFile[],
  options?: {
    projectName?: string;
    onProgress?: (progress: WorkbenchIngestProgress) => void;
  }
): Promise<WorkbenchIngestResult> {
  const existingDb = await loadWorkbenchDb();
  const now = Date.now();

  const sortedFiles = [...rawFiles]
    .map((f) => ({
      filePath: normalizeRelativeFilePath(f.filePath),
      content: typeof f.content === 'string' ? f.content : '',
    }))
    .sort((a, b) => a.filePath.localeCompare(b.filePath));

  let nextSourceSeq = existingDb.nextSourceSeq;
  let nextBlockId = existingDb.nextBlockId;
  const nextSources: WorkbenchSourceRecord[] = [...existingDb.sources];
  const nextBlocks: WorkbenchStenoBlock[] = [...existingDb.stenoBlocks];

  let addedFiles = 0;
  let updatedFiles = 0;
  let unchangedFiles = 0;
  let skippedFiles = 0;
  let newBlocksCreated = 0;

  // Build quick lookup of latest source by filePath
  const latestByPath = new Map<string, WorkbenchSourceRecord>();
  for (const s of nextSources) {
    if (s.isLatest) {
      latestByPath.set(s.filePath, s);
    }
  }

  const total = sortedFiles.length;
  for (let i = 0; i < total; i += 1) {
    const file = sortedFiles[i];
    if (i % 8 === 0 || i === total - 1) {
      options?.onProgress?.({
        phase: 'parsing',
        processed: i + 1,
        total,
        currentFile: file.filePath,
      });
    }

    if (!isEligibleWorkbenchFilePath(file.filePath)) {
      skippedFiles += 1;
      continue;
    }

    // Skip binary-looking files containing NUL bytes
    if (file.content.includes('\u0000')) {
      skippedFiles += 1;
      continue;
    }

    const contentHash = computeFastContentHash(file.content);
    const prevLatest =
      latestByPath.get(file.filePath) ?? getLatestSourceForPath(existingDb, file.filePath);

    if (prevLatest && prevLatest.contentHash === contentHash && prevLatest.rawCode === file.content) {
      unchangedFiles += 1;
      continue;
    }

    // Mark previous version(s) as non-latest without deleting anything
    if (prevLatest) {
      for (let idx = 0; idx < nextSources.length; idx += 1) {
        if (nextSources[idx].filePath === file.filePath && nextSources[idx].isLatest) {
          nextSources[idx] = { ...nextSources[idx], isLatest: false };
        }
      }
    }

    const version = prevLatest ? prevLatest.version + 1 : 1;
    const sourceId = formatSourceId(nextSourceSeq);
    nextSourceSeq += 1;

    const lineCount = file.content.length === 0 ? 0 : file.content.split(/\r?\n/).length;
    const { symbols, imports, exports: exportsList } = extractSymbolsAndImports(
      file.filePath,
      file.content
    );

    const sourceRecord: WorkbenchSourceRecord = {
      sourceId,
      filePath: file.filePath,
      version,
      isLatest: true,
      lineCount,
      symbols,
      rawCode: file.content,
      contentHash,
      imports: imports.slice(0, 40),
      createdAt: now + i,
    };

    nextSources.push(sourceRecord);
    latestByPath.set(file.filePath, sourceRecord);

    const blockType = prevLatest ? 'WORK_LOG' : 'INITIAL_SCAN';
    const summary = buildFileStenoSummary({
      filePath: file.filePath,
      version,
      lineCount,
      symbols,
      imports,
      exports: exportsList,
      previousVersion: prevLatest,
    });

    const stenoBlock: WorkbenchStenoBlock = {
      blockId: nextBlockId,
      blockType,
      title: prevLatest
        ? `${file.filePath} (v${version} aktualisiert)`
        : `${file.filePath} (v1)`,
      summary,
      linkedSourceIds: [sourceId],
      createdAt: now + i,
    };
    nextBlockId += 1;
    nextBlocks.push(stenoBlock);
    newBlocksCreated += 1;

    if (prevLatest) {
      updatedFiles += 1;
    } else {
      addedFiles += 1;
    }
  }

  if (addedFiles === 0 && updatedFiles === 0) {
    options?.onProgress?.({ phase: 'done', processed: total, total });
    return {
      db: existingDb,
      scannedCount: total,
      addedFiles: 0,
      updatedFiles: 0,
      unchangedFiles,
      skippedFiles,
      newBlocksCreated: 0,
    };
  }

  options?.onProgress?.({
    phase: 'saving',
    processed: total,
    total,
  });

  const updatedDb = await saveWorkbenchDb({
    ...existingDb,
    projectName: options?.projectName || existingDb.projectName || 'Matrixel',
    lastScanAt: now,
    nextSourceSeq,
    nextBlockId,
    sources: nextSources,
    stenoBlocks: nextBlocks,
  });

  options?.onProgress?.({
    phase: 'done',
    processed: total,
    total,
  });

  return {
    db: updatedDb,
    scannedCount: total,
    addedFiles,
    updatedFiles,
    unchangedFiles,
    skippedFiles,
    newBlocksCreated,
  };
}

/**
 * 1-click project scan via local Matrixel server endpoint (/api/workbench/scan-project).
 */
export async function scanProjectFromServer(
  onProgress?: (progress: WorkbenchIngestProgress) => void
): Promise<WorkbenchIngestResult> {
  onProgress?.({ phase: 'scanning', processed: 0, total: 0 });
  const authHeaders = await getFirebaseAuthHeaders();
  const activePid = getActiveWorkbenchId();
  const scanUrl = `/api/workbench/scan-project?projectId=${encodeURIComponent(activePid)}`;
  const res = await fetch(scanUrl, {
    method: 'GET',
    headers: {
      ...authHeaders,
      'X-Requested-With': 'Matrixel',
    },
    cache: 'no-store',
  });
  const payload = (await res.json().catch(() => null)) as {
    files?: ScannedSourceFile[];
    projectName?: string;
    error?: string;
  } | null;

  if (!res.ok || !payload || !Array.isArray(payload.files)) {
    throw new Error(
      payload?.error ||
        'Projekt-Scanner (/api/workbench/scan-project) nicht erreichbar. Bitte nutze „Dateien einwerfen“ oder starte Matrixel lokal.'
    );
  }

  const result = await ingestFilesIntoWorkbenchDb(payload.files, {
    projectName: payload.projectName || 'Matrixel',
    onProgress,
  });

  // Verwaiste/gelöschte Dateien (z. B. alte Backup-Ordner oder Geister-Quellen) sauber deaktivieren
  const diskPaths = new Set(
    payload.files
      .map((f) => normalizeRelativeFilePath(f.filePath))
      .filter((fp) => isEligibleWorkbenchFilePath(fp))
  );
  let prunedCount = 0;
  const cleanedSources = result.db.sources.map((src) => {
    const norm = normalizeRelativeFilePath(src.filePath);
    if (src.isLatest && (!diskPaths.has(norm) || !isEligibleWorkbenchFilePath(norm))) {
      prunedCount += 1;
      return { ...src, isLatest: false };
    }
    return src;
  });

  if (prunedCount > 0) {
    const saved = await saveWorkbenchDb({
      ...result.db,
      sources: cleanedSources,
    });
    return { ...result, db: saved };
  }

  return result;
}

// --- Lightweight dependency-free browser ZIP extractor (Store + Deflate-Raw) ---
async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('ZIP-Dekomprimierung wird in diesem Browser nicht unterstützt.');
  }
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy);
  void writer.close();

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  const MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalLen += value.byteLength;
      if (totalLen > MAX_SINGLE_FILE_BYTES) {
        throw new Error('ZIP_ENTRY_TOO_LARGE');
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function extractTextFilesFromZip(zipFile: File): Promise<ScannedSourceFile[]> {
  const buffer = await zipFile.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const minPos = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minPos; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const MAX_ENTRIES = 1500;
  const MAX_TOTAL_BYTES = 80 * 1024 * 1024;

  const extracted: ScannedSourceFile[] = [];
  let cursor = cdOffset;
  let totalExtractedBytes = 0;

  for (let idx = 0; idx < Math.min(totalEntries, MAX_ENTRIES); idx += 1) {
    if (cursor + 46 > bytes.length) break;
    if (view.getUint32(cursor, true) !== 0x02014b50) break;

    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const rawName = decoder.decode(nameBytes);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    // Strip optional top-level archive folder prefix (e.g. Matrixel-main/src/App.tsx -> src/App.tsx)
    const cleanName = normalizeRelativeFilePath(rawName);
    if (!isEligibleWorkbenchFilePath(cleanName)) continue;
    if (uncompressedSize > 5 * 1024 * 1024) continue;
    if (totalExtractedBytes + uncompressedSize > MAX_TOTAL_BYTES) break;

    if (localHeaderOffset + 30 > bytes.length) continue;
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) continue;

    const slice = bytes.subarray(dataStart, dataEnd);
    try {
      let plainBytes: Uint8Array;
      if (method === 0) {
        plainBytes = slice;
      } else if (method === 8) {
        plainBytes = await inflateRawBytes(slice);
      } else {
        continue;
      }
      totalExtractedBytes += plainBytes.byteLength;
      const text = decoder.decode(plainBytes);
      extracted.push({ filePath: cleanName, content: text });
    } catch {
      // Skip unreadable entry
    }
  }

  return extracted;
}

/**
 * Ingests user-selected files, folders (webkitdirectory), or .zip archives in the browser.
 */
export async function ingestUploadedFileList(
  fileList: FileList | File[],
  onProgress?: (progress: WorkbenchIngestProgress) => void
): Promise<WorkbenchIngestResult> {
  const files = Array.from(fileList);
  onProgress?.({ phase: 'scanning', processed: 0, total: files.length });

  const collected: ScannedSourceFile[] = [];

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const relPath = normalizeRelativeFilePath(
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    );

    if (file.name.toLowerCase().endsWith('.zip')) {
      const zipEntries = await extractTextFilesFromZip(file);
      collected.push(...zipEntries);
      continue;
    }

    if (!isEligibleWorkbenchFilePath(relPath)) continue;
    if (file.size > 5 * 1024 * 1024) continue;

    try {
      const content = await file.text();
      collected.push({ filePath: relPath, content });
    } catch {
      // Skip unreadable file
    }
  }

  return ingestFilesIntoWorkbenchDb(collected, { onProgress });
}
