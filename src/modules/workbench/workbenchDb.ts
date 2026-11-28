import { getFirebaseAuthHeaders } from '../../firebase';
import { isNativeApp } from '../../services/secureKeyStore';

export type WorkbenchSymbolKind =
  | 'function'
  | 'component'
  | 'class'
  | 'interface'
  | 'type'
  | 'route'
  | 'const';

export interface WorkbenchSymbol {
  name: string;
  kind: WorkbenchSymbolKind;
  line: number;
  exported?: boolean;
}

export interface WorkbenchSourceRecord {
  sourceId: string; // e.g. SRC-0001
  filePath: string; // e.g. src/services/memoryService.ts
  version: number; // 1, 2, 3...
  isLatest: boolean;
  lineCount: number;
  symbols: WorkbenchSymbol[];
  rawCode: string;
  contentHash: string;
  imports?: string[];
  createdAt: number;
}

export type WorkbenchStenoBlockType = 'INITIAL_SCAN' | 'WORK_LOG';

export interface WorkbenchStenoBlock {
  blockId: number; // 1, 2, ..., N
  blockType: WorkbenchStenoBlockType;
  title: string;
  summary: string;
  linkedSourceIds: string[];
  createdAt: number;
}

export interface WorkbenchProposedFileChange {
  id: string;
  filePath: string;
  content: string;
  mode?: 'patch' | 'file';
  patchHunkCount?: number;
  rejected?: boolean;
  description?: string;
  applied?: boolean;
  appliedSourceId?: string;
  appliedVersion?: number;
  error?: string;
}

export type WorkbenchWorkLogKind =
  | 'requirement'
  | 'sources_opened'
  | 'agent_output'
  | 'steno_created'
  | 'build_result'
  | 'rollback';

export interface WorkbenchWorkLogEntry {
  id: string;
  kind: WorkbenchWorkLogKind;
  title: string;
  body: string;
  sourceConversationId?: string;
  sourceConversationTitle?: string;
  openedSourceIds?: string[];
  proposedChanges?: WorkbenchProposedFileChange[];
  createdBlockId?: number;
  buildOk?: boolean;
  isStreaming?: boolean;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  thinkingLabel?: string;
  stenoBlockCount?: number;
  tokensPerSecond?: number;
  latencyMs?: number;
  createdAt: number;
}

export interface WorkbenchDatabase {
  schemaVersion: 1;
  nextSourceSeq: number;
  nextBlockId: number;
  projectName: string;
  lastScanAt: number | null;
  updatedAt: number;
  sources: WorkbenchSourceRecord[];
  stenoBlocks: WorkbenchStenoBlock[];
  workLogMessages: WorkbenchWorkLogEntry[];
}

export interface WorkbenchDbStats {
  blockCount: number;
  fileCount: number;
  versionCount: number;
  symbolCount: number;
  totalLines: number;
  workLogCount: number;
  isPopulated: boolean;
  storageBackend: 'disk+idb' | 'idb';
}

export interface WorkbenchBuildResult {
  ok: boolean;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  summary: string;
}

const WORKBENCH_IDB_NAME = 'matrixel_workbench_db_v1';
const WORKBENCH_IDB_STORE = 'workbench';
const WORKBENCH_IDB_KEY = 'db_state';
const WORKBENCH_CHANGE_EVENT = 'matrixel:workbench-db-changed';

let cachedDb: WorkbenchDatabase | null = null;
let lastKnownStorageBackend: 'disk+idb' | 'idb' = 'idb';

export function createEmptyWorkbenchDb(projectName = 'Matrixel'): WorkbenchDatabase {
  return {
    schemaVersion: 1,
    nextSourceSeq: 1,
    nextBlockId: 1,
    projectName,
    lastScanAt: null,
    updatedAt: 0,
    sources: [],
    stenoBlocks: [],
    workLogMessages: [],
  };
}

export function formatSourceId(seq: number): string {
  const safe = Math.max(1, Math.floor(seq));
  return `SRC-${String(safe).padStart(4, '0')}`;
}

export function computeFastContentHash(content: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < content.length; i += 1) {
    const ch = content.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}-${content.length}`;
}

function normalizeWorkbenchDb(raw: unknown): WorkbenchDatabase {
  const base = createEmptyWorkbenchDb();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  const rec = raw as Partial<WorkbenchDatabase>;
  const sources: WorkbenchSourceRecord[] = Array.isArray(rec.sources)
    ? rec.sources
        .filter(
          (s): s is WorkbenchSourceRecord =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof s.sourceId === 'string' &&
            typeof s.filePath === 'string' &&
            typeof s.rawCode === 'string'
        )
        .map((s) => ({
          sourceId: s.sourceId,
          filePath: s.filePath,
          version: typeof s.version === 'number' && s.version >= 1 ? Math.floor(s.version) : 1,
          isLatest: Boolean(s.isLatest),
          lineCount:
            typeof s.lineCount === 'number' && s.lineCount >= 0
              ? s.lineCount
              : s.rawCode.split(/\r?\n/).length,
          symbols: Array.isArray(s.symbols) ? s.symbols : [],
          rawCode: s.rawCode,
          contentHash:
            typeof s.contentHash === 'string' && s.contentHash
              ? s.contentHash
              : computeFastContentHash(s.rawCode),
          imports: Array.isArray(s.imports) ? s.imports : undefined,
          createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
        }))
    : [];

  const stenoBlocks: WorkbenchStenoBlock[] = Array.isArray(rec.stenoBlocks)
    ? rec.stenoBlocks
        .filter(
          (b): b is WorkbenchStenoBlock =>
            Boolean(b) &&
            typeof b === 'object' &&
            typeof b.blockId === 'number' &&
            typeof b.title === 'string' &&
            typeof b.summary === 'string'
        )
        .map((b) => ({
          blockId: Math.floor(b.blockId),
          blockType: b.blockType === 'WORK_LOG' ? 'WORK_LOG' : 'INITIAL_SCAN',
          title: b.title,
          summary: b.summary,
          linkedSourceIds: Array.isArray(b.linkedSourceIds)
            ? b.linkedSourceIds.filter((id): id is string => typeof id === 'string')
            : [],
          createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
        }))
    : [];

  const workLogMessages: WorkbenchWorkLogEntry[] = Array.isArray(rec.workLogMessages)
    ? rec.workLogMessages
        .filter(
          (m): m is WorkbenchWorkLogEntry =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof m.id === 'string' &&
            typeof m.kind === 'string' &&
            typeof m.title === 'string'
        )
        .slice(-200)
        .map((m) => ({
          ...m,
          body: typeof m.body === 'string' ? m.body : '',
          isStreaming: false,
          createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
        }))
    : [];

  let maxSourceSeq = 0;
  for (const s of sources) {
    const m = /^SRC-(\d+)$/i.exec(s.sourceId);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxSourceSeq) maxSourceSeq = n;
    }
  }
  const maxBlockId = stenoBlocks.reduce((m, b) => Math.max(m, b.blockId), 0);

  return {
    schemaVersion: 1,
    nextSourceSeq: Math.max(
      typeof rec.nextSourceSeq === 'number' ? Math.floor(rec.nextSourceSeq) : 1,
      maxSourceSeq + 1
    ),
    nextBlockId: Math.max(
      typeof rec.nextBlockId === 'number' ? Math.floor(rec.nextBlockId) : 1,
      maxBlockId + 1
    ),
    projectName:
      typeof rec.projectName === 'string' && rec.projectName.trim()
        ? rec.projectName.trim()
        : 'Matrixel',
    lastScanAt: typeof rec.lastScanAt === 'number' ? rec.lastScanAt : null,
    updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : 0,
    sources,
    stenoBlocks,
    workLogMessages,
  };
}

function openWorkbenchIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(WORKBENCH_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WORKBENCH_IDB_STORE)) {
          db.createObjectStore(WORKBENCH_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readWorkbenchFromIdb(): Promise<WorkbenchDatabase | null> {
  const db = await openWorkbenchIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKBENCH_IDB_STORE, 'readonly');
      const store = tx.objectStore(WORKBENCH_IDB_STORE);
      const req = store.get(WORKBENCH_IDB_KEY);
      req.onsuccess = () => {
        db.close();
        if (req.result && typeof req.result === 'object') {
          resolve(normalizeWorkbenchDb(req.result));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });
}

async function writeWorkbenchToIdb(data: WorkbenchDatabase): Promise<boolean> {
  const db = await openWorkbenchIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKBENCH_IDB_STORE, 'readwrite');
      const store = tx.objectStore(WORKBENCH_IDB_STORE);
      store.put(data, WORKBENCH_IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

async function readWorkbenchFromDisk(): Promise<WorkbenchDatabase | null> {
  if (typeof window === 'undefined' || isNativeApp()) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/local-vault/workbench-db', {
      method: 'GET',
      headers: {
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as
      | (Partial<WorkbenchDatabase> & { exists?: boolean })
      | null;
    if (!json || json.exists === false) return null;
    lastKnownStorageBackend = 'disk+idb';
    return normalizeWorkbenchDb(json);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function writeWorkbenchToDisk(
  data: WorkbenchDatabase,
  allowClear = false
): Promise<boolean> {
  if (typeof window === 'undefined' || isNativeApp()) return false;
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/local-vault/workbench-db', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify({
        ...data,
        allowClear,
      }),
    });
    if (res.ok) {
      lastKnownStorageBackend = 'disk+idb';
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function notifyWorkbenchChange(db: WorkbenchDatabase): void {
  cachedDb = db;
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<WorkbenchDatabase>(WORKBENCH_CHANGE_EVENT, { detail: db })
    );
  } catch {
    // ignore
  }
}

export function getCachedWorkbenchDb(): WorkbenchDatabase | null {
  return cachedDb;
}

export function subscribeWorkbenchDbChange(
  listener: (db: WorkbenchDatabase) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<WorkbenchDatabase>).detail;
    if (detail) {
      listener(detail);
    } else if (cachedDb) {
      listener(cachedDb);
    }
  };
  window.addEventListener(WORKBENCH_CHANGE_EVENT, handler);
  return () => window.removeEventListener(WORKBENCH_CHANGE_EVENT, handler);
}

export async function loadWorkbenchDb(): Promise<WorkbenchDatabase> {
  const [diskDb, idbDb] = await Promise.all([
    readWorkbenchFromDisk(),
    readWorkbenchFromIdb(),
  ]);

  let chosen: WorkbenchDatabase;
  if (diskDb && idbDb) {
    const diskScore =
      diskDb.sources.length + diskDb.stenoBlocks.length + diskDb.workLogMessages.length;
    const idbScore =
      idbDb.sources.length + idbDb.stenoBlocks.length + idbDb.workLogMessages.length;
    if (diskDb.updatedAt > idbDb.updatedAt && diskScore >= idbScore) {
      chosen = diskDb;
    } else if (idbDb.updatedAt > diskDb.updatedAt && idbScore >= diskScore) {
      chosen = idbDb;
    } else if (diskScore > idbScore) {
      chosen = diskDb;
    } else if (idbScore > diskScore) {
      chosen = idbDb;
    } else {
      chosen = diskDb.updatedAt >= idbDb.updatedAt ? diskDb : idbDb;
    }
  } else if (diskDb) {
    chosen = diskDb;
  } else if (idbDb) {
    chosen = idbDb;
  } else {
    chosen = createEmptyWorkbenchDb();
  }

  cachedDb = chosen;
  return chosen;
}

export async function saveWorkbenchDb(
  db: WorkbenchDatabase,
  options?: { allowClear?: boolean; skipDisk?: boolean }
): Promise<WorkbenchDatabase> {
  const normalized: WorkbenchDatabase = {
    ...normalizeWorkbenchDb(db),
    workLogMessages: Array.isArray(db.workLogMessages)
      ? db.workLogMessages.slice(-200)
      : [],
    updatedAt: Date.now(),
  };

  if (options?.skipDisk) {
    notifyWorkbenchChange(normalized);
    return normalized;
  }

  await Promise.allSettled([
    writeWorkbenchToIdb(normalized),
    writeWorkbenchToDisk(normalized, Boolean(options?.allowClear)),
  ]);

  notifyWorkbenchChange(normalized);
  return normalized;
}

export function getWorkbenchDbStats(db: WorkbenchDatabase | null | undefined): WorkbenchDbStats {
  if (!db) {
    return {
      blockCount: 0,
      fileCount: 0,
      versionCount: 0,
      symbolCount: 0,
      totalLines: 0,
      workLogCount: 0,
      isPopulated: false,
      storageBackend: lastKnownStorageBackend,
    };
  }
  const latestSources = db.sources.filter((s) => s.isLatest);
  const uniqueFiles = new Set(db.sources.map((s) => s.filePath));
  const symbolCount = latestSources.reduce((sum, s) => sum + (s.symbols?.length ?? 0), 0);
  const totalLines = latestSources.reduce((sum, s) => sum + (s.lineCount ?? 0), 0);

  return {
    blockCount: db.stenoBlocks.length,
    fileCount: uniqueFiles.size,
    versionCount: db.sources.length,
    symbolCount,
    totalLines,
    workLogCount: db.workLogMessages?.length ?? 0,
    isPopulated: db.stenoBlocks.length > 0 || db.sources.length > 0,
    storageBackend: lastKnownStorageBackend,
  };
}

export function getSourceById(
  db: WorkbenchDatabase,
  sourceId: string
): WorkbenchSourceRecord | undefined {
  return db.sources.find((s) => s.sourceId === sourceId);
}

export function getLatestSourceForPath(
  db: WorkbenchDatabase,
  filePath: string
): WorkbenchSourceRecord | undefined {
  const latest = db.sources.find((s) => s.filePath === filePath && s.isLatest);
  if (latest) return latest;
  const matching = db.sources
    .filter((s) => s.filePath === filePath)
    .sort((a, b) => b.version - a.version);
  return matching[0];
}

export function getVersionsForPath(
  db: WorkbenchDatabase,
  filePath: string
): WorkbenchSourceRecord[] {
  return db.sources
    .filter((s) => s.filePath === filePath)
    .sort((a, b) => b.version - a.version);
}

export async function appendWorkLogEntry(
  entry: WorkbenchWorkLogEntry,
  options?: { persist?: boolean }
): Promise<WorkbenchDatabase> {
  const current = cachedDb ?? (await loadWorkbenchDb());
  const nextDb: WorkbenchDatabase = {
    ...current,
    workLogMessages: [...current.workLogMessages, entry].slice(-200),
    updatedAt: Date.now(),
  };
  if (options?.persist === false) {
    notifyWorkbenchChange(nextDb);
    return nextDb;
  }
  return saveWorkbenchDb(nextDb);
}

export async function updateWorkLogEntry(
  entryId: string,
  updater: (prev: WorkbenchWorkLogEntry) => WorkbenchWorkLogEntry,
  options?: { persist?: boolean }
): Promise<WorkbenchDatabase> {
  const current = cachedDb ?? (await loadWorkbenchDb());
  const nextLog = current.workLogMessages.map((item) =>
    item.id === entryId ? updater(item) : item
  );
  const nextDb: WorkbenchDatabase = {
    ...current,
    workLogMessages: nextLog,
    updatedAt: Date.now(),
  };
  if (options?.persist === false) {
    notifyWorkbenchChange(nextDb);
    return nextDb;
  }
  return saveWorkbenchDb(nextDb);
}

export async function clearWorkLogMessages(): Promise<WorkbenchDatabase> {
  const current = cachedDb ?? (await loadWorkbenchDb());
  return saveWorkbenchDb(
    {
      ...current,
      workLogMessages: [],
    },
    { allowClear: current.sources.length === 0 && current.stenoBlocks.length === 0 }
  );
}

export async function writeWorkbenchFileToProject(
  filePath: string,
  content: string
): Promise<{
  ok: boolean;
  backupCreated?: boolean;
  backupFileName?: string;
  error?: string;
}> {
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/write-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify({ filePath, content }),
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      backupCreated?: boolean;
      backupFileName?: string;
      error?: string;
    } | null;
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        error:
          json?.error ||
          'Datei konnte nicht ins Projektverzeichnis geschrieben werden (lokaler Matrixel-Server erforderlich).',
      };
    }
    return {
      ok: true,
      backupCreated: Boolean(json.backupCreated),
      backupFileName: json.backupFileName,
    };
  } catch {
    return {
      ok: false,
      error:
        'Lokaler Matrixel-Server nicht erreichbar – Schreibzugriff auf die Festplatte ist nur lokal möglich.',
    };
  }
}

export async function runWorkbenchTestBuild(): Promise<{
  result: WorkbenchBuildResult;
  db: WorkbenchDatabase;
}> {
  const authHeaders = await getFirebaseAuthHeaders();
  let result: WorkbenchBuildResult;
  try {
    const res = await fetch('/api/workbench/test-build', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify({}),
    });
    const json = (await res.json().catch(() => null)) as
      | (Partial<WorkbenchBuildResult> & { error?: string })
      | null;
    if (!json || (!res.ok && !json.summary)) {
      result = {
        ok: false,
        exitCode: -1,
        durationMs: 0,
        stdout: '',
        stderr:
          json?.error ||
          'Build-Prüfung (/api/workbench/test-build) ist nicht erreichbar.',
        summary: 'Build-Prüfung fehlgeschlagen (Server nicht erreichbar)',
      };
    } else {
      result = {
        ok: Boolean(json.ok),
        exitCode: typeof json.exitCode === 'number' ? json.exitCode : -1,
        durationMs: typeof json.durationMs === 'number' ? json.durationMs : 0,
        stdout: typeof json.stdout === 'string' ? json.stdout : '',
        stderr: typeof json.stderr === 'string' ? json.stderr : '',
        summary:
          typeof json.summary === 'string'
            ? json.summary
            : json.ok
              ? 'npm run build erfolgreich'
              : 'npm run build fehlgeschlagen',
      };
    }
  } catch {
    result = {
      ok: false,
      exitCode: -1,
      durationMs: 0,
      stdout: '',
      stderr: 'Verbindung zum lokalen Matrixel-Server fehlgeschlagen.',
      summary: 'Build-Prüfung fehlgeschlagen',
    };
  }

  const outputCombined = [result.stderr, result.stdout].filter(Boolean).join('\n\n');
  const db = await appendWorkLogEntry({
    id: `wb-build-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'build_result',
    title: result.ok
      ? `✅ ${result.summary}`
      : `❌ ${result.summary}`,
    body: outputCombined || result.summary,
    buildOk: result.ok,
    createdAt: Date.now(),
  });

  return { result, db };
}

/**
 * Time-Machine Rollback:
 * Sets the selected archived version (vX / SRC-xxxx) back as `isLatest: true`,
 * writes it back to the local project directory via `/api/workbench/write-file`
 * (with automatic backup of the current disk file), and logs the rollback both
 * as a new WORK_LOG steno block and inside `workLogMessages`.
 */
export async function restoreSourceVersionToProject(
  db: WorkbenchDatabase,
  sourceId: string
): Promise<{
  ok: boolean;
  db: WorkbenchDatabase;
  restoredSource?: WorkbenchSourceRecord;
  createdBlockId?: number;
  backupCreated?: boolean;
  error?: string;
}> {
  const target = getSourceById(db, sourceId);
  if (!target) {
    return { ok: false, db, error: `Quelle ${sourceId} nicht gefunden.` };
  }

  const writeRes = await writeWorkbenchFileToProject(target.filePath, target.rawCode);
  if (!writeRes.ok) {
    return {
      ok: false,
      db,
      error: writeRes.error,
    };
  }

  const now = Date.now();
  // Set selected version back as isLatest: true, all other versions of this file as isLatest: false
  const updatedSources = db.sources.map((s) =>
    s.filePath === target.filePath
      ? { ...s, isLatest: s.sourceId === target.sourceId }
      : s
  );
  const restoredSource = updatedSources.find((s) => s.sourceId === target.sourceId)!;

  const nextBlockId = db.nextBlockId;
  const summaryText = [
    `Rollback (Zeitmaschine): \`${target.filePath}\` auf Version v${target.version} (\`${target.sourceId}\`, ${target.lineCount} Zeilen) zurückgesetzt.`,
    writeRes.backupCreated
      ? `Automatisches Sicherheits-Backup des vorherigen Projektstands unter ~/Matrixel-Tresor/workbench-backups/ angelegt.`
      : 'Datei erfolgreich ins Projektverzeichnis zurückgeschrieben.',
    `\`${target.sourceId}\` (v${target.version}) ist wieder als aktive Version (isLatest: true) markiert.`,
  ].join('\n');

  const newBlock: WorkbenchStenoBlock = {
    blockId: nextBlockId,
    blockType: 'WORK_LOG',
    title: `Rollback: ${target.filePath} → v${target.version} (${target.sourceId})`,
    summary: summaryText,
    linkedSourceIds: [target.sourceId],
    createdAt: now,
  };

  const rollbackLogEntry: WorkbenchWorkLogEntry = {
    id: `wb-rollback-${now}`,
    kind: 'rollback',
    title: `⏪ Rollback: ${target.filePath} auf v${target.version} (${target.sourceId})`,
    body: `${summaryText}\n\n🧠 Als Stenoblock #${nextBlockId} (WORK_LOG) protokolliert.`,
    openedSourceIds: [target.sourceId],
    createdBlockId: nextBlockId,
    createdAt: now,
  };

  const saved = await saveWorkbenchDb({
    ...db,
    nextBlockId: nextBlockId + 1,
    sources: updatedSources,
    stenoBlocks: [...db.stenoBlocks, newBlock],
    workLogMessages: [...db.workLogMessages, rollbackLogEntry].slice(-200),
  });

  return {
    ok: true,
    db: saved,
    restoredSource,
    createdBlockId: nextBlockId,
    backupCreated: writeRes.backupCreated,
  };
}

export function appendWorkLogMessage(a: any, b?: any): any {
  const msg = b !== undefined ? b : a;
  const current = cachedDb ?? createEmptyWorkbenchDb();
  const now = typeof msg?.createdAt === 'number' ? msg.createdAt : Date.now();
  const nextEntry: WorkbenchWorkLogEntry = {
    id: msg?.id || `wl-${now}-${Math.random().toString(36).slice(2, 7)}`,
    kind: msg?.kind || 'agent_output',
    title: msg?.title || msg?.role || 'Werkbank',
    body: msg?.body ?? msg?.content ?? '',
    openedSourceIds: Array.isArray(msg?.openedSourceIds)
      ? msg.openedSourceIds
      : Array.isArray(msg?.relatedSourceIds)
        ? msg.relatedSourceIds
        : undefined,
    model: typeof msg?.model === 'string' ? msg.model : undefined,
    inputTokens: typeof msg?.inputTokens === 'number' ? msg.inputTokens : undefined,
    outputTokens: typeof msg?.outputTokens === 'number' ? msg.outputTokens : undefined,
    thinkingLabel: typeof msg?.thinkingLabel === 'string' ? msg.thinkingLabel : undefined,
    stenoBlockCount: typeof msg?.stenoBlockCount === 'number' ? msg.stenoBlockCount : undefined,
    tokensPerSecond: typeof msg?.tokensPerSecond === 'number' ? msg.tokensPerSecond : undefined,
    latencyMs: typeof msg?.latencyMs === 'number' ? msg.latencyMs : undefined,
    createdAt: now,
  };
  const nextDb: WorkbenchDatabase = {
    ...current,
    workLogMessages: [...(current.workLogMessages || []), nextEntry].slice(-200),
    updatedAt: Date.now(),
  };
  void saveWorkbenchDb(nextDb);
  return nextDb;
}
