import { getFirebaseAuthHeaders } from '../../firebase';
import { isNativeApp } from '../../services/secureKeyStore';
import {
  fetchCloudWorkbenchMeta,
  getWorkbenchCloudSyncUid,
  listCloudWorkbenchProjects,
  deleteWorkbenchFromCloud,
  pullWorkbenchFromCloud,
  pushWorkbenchToCloud,
} from './workbenchCloudSync';

const MOBILE_MODIFIED_KEY_PREFIX = 'matrixel_wb_mobile_mods_v1__';
let cloudPushTimer: ReturnType<typeof setTimeout> | null = null;

function readMobileModifiedPaths(projectId: string): string[] {
  try {
    const raw = window.localStorage.getItem(MOBILE_MODIFIED_KEY_PREFIX + projectId);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function addMobileModifiedPath(projectId: string, filePath: string): void {
  try {
    const set = new Set(readMobileModifiedPaths(projectId));
    set.add(filePath);
    window.localStorage.setItem(MOBILE_MODIFIED_KEY_PREFIX + projectId, JSON.stringify(Array.from(set)));
  } catch {}
}

function clearMobileModifiedPaths(projectId: string): void {
  try {
    window.localStorage.removeItem(MOBILE_MODIFIED_KEY_PREFIX + projectId);
  } catch {}
}

function scheduleBackgroundCloudPush(projectId: string, db: WorkbenchDatabase): void {
  if (!getWorkbenchCloudSyncUid() || !projectId || projectId === '__unlinked__') return;
  const hasContent = (db.sources && db.sources.length > 0) || (db.stenoBlocks && db.stenoBlocks.length > 0) || (db.queuedOrders && db.queuedOrders.length > 0);
  if (!hasContent) return;
  if (cloudPushTimer) clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(() => {
    const mods = isNativeApp() ? readMobileModifiedPaths(projectId) : [];
    void pushWorkbenchToCloud(projectId, db, { mobileModifiedPaths: mods });
  }, 2200);
}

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

export interface WorkbenchQueuedOrder {
  id: string;
  title: string;
  requirement: string;
  sourceConversationId?: string;
  createdFrom?: 'mobile' | 'desktop';
  createdAt: number;
}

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
  zipFileName?: string;
  zipDownloadUrl?: string;
  zipFullPath?: string;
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
  queuedOrders?: WorkbenchQueuedOrder[];
  removedOrderIds?: string[];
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

export const MATRIXEL_CORE_WORKBENCH_ID = 'matrixel-core';
export interface WorkbenchProjectSummary { projectId: string; projectName: string; blockCount: number; fileCount: number; updatedAt: number; isCore: boolean; lockedBy?: string; }
let activeWorkbenchProjectId: string = MATRIXEL_CORE_WORKBENCH_ID;
let cachedDb: WorkbenchDatabase | null = null;
const cachedDbByProject = new Map<string, WorkbenchDatabase>();
const inflightLoadsByProject = new Map<string, Promise<WorkbenchDatabase>>();
const lastLoadedAtByProject = new Map<string, number>();
let lastKnownStorageBackend: 'disk+idb' | 'idb' = 'idb';
export function sanitizeClientWorkbenchId(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return MATRIXEL_CORE_WORKBENCH_ID;
  const cl = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return cl || MATRIXEL_CORE_WORKBENCH_ID;
}
export function getActiveWorkbenchId(): string { return activeWorkbenchProjectId; }
export function setActiveWorkbenchId(projectId: string | null): string {
  if (!projectId) { activeWorkbenchProjectId = '__unlinked__'; cachedDb = null; return activeWorkbenchProjectId; }
  const next = sanitizeClientWorkbenchId(projectId);
  if (next !== activeWorkbenchProjectId) { activeWorkbenchProjectId = next; cachedDb = cachedDbByProject.get(next) ?? null; }
  return activeWorkbenchProjectId;
}
function getIdbKeyForProject(pid: string): string { return pid === MATRIXEL_CORE_WORKBENCH_ID ? WORKBENCH_IDB_KEY : `${WORKBENCH_IDB_KEY}__${pid}`; }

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
    queuedOrders: [],
    removedOrderIds: [],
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

  const stenoBlocks: WorkbenchStenoBlock[] = [];

  const removedOrderIds = Array.isArray(rec.removedOrderIds)
    ? rec.removedOrderIds.filter((id): id is string => typeof id === 'string').slice(-50)
    : [];

  const queuedOrders: WorkbenchQueuedOrder[] = Array.isArray(rec.queuedOrders)
    ? rec.queuedOrders
        .filter(
          (o): o is WorkbenchQueuedOrder =>
            Boolean(o) &&
            typeof o === 'object' &&
            typeof o.id === 'string' &&
            typeof o.title === 'string' &&
            typeof o.requirement === 'string' &&
            !removedOrderIds.includes(o.id)
        )
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
        .slice(-30)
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
        .slice(-40)
        .map((m) => ({
          ...m,
          body: typeof m.body === 'string' ? m.body : '',
          isStreaming: false,
          createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
        }))
    : [];

  let maxSourceSeq = 0;
  const byPath = new Map<string, WorkbenchSourceRecord[]>();
  for (const s of sources) {
    const m = /^SRC-(\d+)$/i.exec(s.sourceId);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxSourceSeq) maxSourceSeq = n;
    }
    const list = byPath.get(s.filePath) || [];
    list.push(s);
    byPath.set(s.filePath, list);
  }

  const compactedSources: WorkbenchSourceRecord[] = [];
  for (const [_, list] of byPath.entries()) {
    list.sort((a, b) => b.version - a.version);
    const latest = list[0];
    if (latest) {
      compactedSources.push({ ...latest, isLatest: true });
      if (list.length > 1) {
        compactedSources.push({ ...list[1], isLatest: false });
      }
    }
  }

  return {
    schemaVersion: 1,
    nextSourceSeq: Math.max(
      typeof rec.nextSourceSeq === 'number' ? Math.floor(rec.nextSourceSeq) : 1,
      maxSourceSeq + 1
    ),
    nextBlockId: 1,
    projectName:
      typeof rec.projectName === 'string' && rec.projectName.trim()
        ? rec.projectName.trim()
        : 'Matrixel',
    lastScanAt: typeof rec.lastScanAt === 'number' ? rec.lastScanAt : null,
    updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : 0,
    sources: compactedSources,
    stenoBlocks,
    workLogMessages,
    queuedOrders,
    removedOrderIds,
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

async function readWorkbenchFromIdb(projectId = activeWorkbenchProjectId): Promise<WorkbenchDatabase | null> {
  if (projectId === "__unlinked__") return null;
  const db = await openWorkbenchIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKBENCH_IDB_STORE, 'readonly');
      const store = tx.objectStore(WORKBENCH_IDB_STORE);
      const req = store.get(getIdbKeyForProject(projectId));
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

async function writeWorkbenchToIdb(data: WorkbenchDatabase, projectId = activeWorkbenchProjectId): Promise<boolean> {
  if (projectId === "__unlinked__") return false;
  const db = await openWorkbenchIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKBENCH_IDB_STORE, 'readwrite');
      const store = tx.objectStore(WORKBENCH_IDB_STORE);
      store.put(data, getIdbKeyForProject(projectId));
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

async function readWorkbenchFromDisk(projectId = activeWorkbenchProjectId): Promise<WorkbenchDatabase | null> {
  if (projectId === "__unlinked__") return null;
  if (typeof window === 'undefined' || isNativeApp()) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch(`/api/local-vault/workbench-db?projectId=${encodeURIComponent(projectId)}`, {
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
  allowClear = false,
  projectId = activeWorkbenchProjectId
): Promise<boolean> {
  if (projectId === "__unlinked__") return false;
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
      body: JSON.stringify({ ...data, projectId, allowClear }),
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
  if (activeWorkbenchProjectId !== "__unlinked__") cachedDbByProject.set(activeWorkbenchProjectId, db);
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
  return cachedDb ? ensureValidSources(cachedDb) : null;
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

export async function loadWorkbenchDb(explicitProjectId?: string | null): Promise<WorkbenchDatabase> {
  const targetProjectId = explicitProjectId === null ? '__unlinked__' : (explicitProjectId ? sanitizeClientWorkbenchId(explicitProjectId) : activeWorkbenchProjectId);
  if (targetProjectId === "__unlinked__") { const empty = createEmptyWorkbenchDb("Nicht angedockt"); cachedDb = empty; return empty; }

  const now = Date.now();
  const lastLoaded = lastLoadedAtByProject.get(targetProjectId) || 0;
  const existingCache = cachedDbByProject.get(targetProjectId);
  if (existingCache && (now - lastLoaded < 2000)) {
    if (targetProjectId === activeWorkbenchProjectId) cachedDb = existingCache;
    return existingCache;
  }

  const inflight = inflightLoadsByProject.get(targetProjectId);
  if (inflight) {
    const res = await inflight;
    if (targetProjectId === activeWorkbenchProjectId) cachedDb = res;
    return res;
  }

  const loadPromise = (async () => {
    const [diskDb, idbDb] = await Promise.all([readWorkbenchFromDisk(targetProjectId), readWorkbenchFromIdb(targetProjectId)]);

    let chosen: WorkbenchDatabase;
  if (diskDb && idbDb) {
    const diskScore = diskDb.sources.filter((s) => s.isLatest).length;
    const idbScore = idbDb.sources.filter((s) => s.isLatest).length;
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
    chosen = createEmptyWorkbenchDb(targetProjectId === MATRIXEL_CORE_WORKBENCH_ID ? 'Matrixel' : targetProjectId);
  }
  // Verschlüsselter Cloud-Abgleich (Tablet/Handy-Mitnahme & PC-Heimkomm-Übernahme)
  if (getWorkbenchCloudSyncUid()) {
    try {
      const localLatestCount = (chosen.sources || []).filter((s) => s.isLatest).length;
      const cloudMeta = await fetchCloudWorkbenchMeta(targetProjectId);
      const shouldPull =
        cloudMeta &&
        cloudMeta.chunkCount > 0 &&
        (localLatestCount === 0 || cloudMeta.updatedAt > (chosen.updatedAt || 0) + 1500);

      if (shouldPull) {
        const pulled = await pullWorkbenchFromCloud(targetProjectId);
        if (pulled?.db) {
          const cloudNorm = normalizeWorkbenchDb(pulled.db);
          // Ältere lokale Dateiversionen am PC bewahren (max 1 Vorgänger pro Datei)
          const historicalLocal = (chosen.sources || []).filter((s) => !s.isLatest);
          const mergedSources = [...historicalLocal, ...(cloudNorm.sources || [])];
          
          const byPath = new Map<string, WorkbenchSourceRecord[]>();
          for (const s of mergedSources) {
            const list = byPath.get(s.filePath) || [];
            list.push(s);
            byPath.set(s.filePath, list);
          }
          const compactedSources: WorkbenchSourceRecord[] = [];
          for (const [_, list] of byPath.entries()) {
            list.sort((a, b) => b.version - a.version);
            const latest = list[0];
            if (latest) {
              compactedSources.push({ ...latest, isLatest: true });
              if (list.length > 1) {
                compactedSources.push({ ...list[1], isLatest: false });
              }
            }
          }

          const combinedRemovedIds = Array.from(new Set([
            ...(chosen.removedOrderIds || []),
            ...(cloudNorm.removedOrderIds || [])
          ])).slice(-50);

          const mergedOrdersMap = new Map<string, WorkbenchQueuedOrder>();
          for (const o of [...(chosen.queuedOrders || []), ...(cloudNorm.queuedOrders || [])]) {
            if (!combinedRemovedIds.includes(o.id)) {
              mergedOrdersMap.set(o.id, o);
            }
          }
          const mergedOrders = Array.from(mergedOrdersMap.values()).sort((a, b) => a.createdAt - b.createdAt).slice(-30);

          const mergedDb: WorkbenchDatabase = {
            ...cloudNorm,
            sources: compactedSources,
            queuedOrders: mergedOrders,
            removedOrderIds: combinedRemovedIds,
            updatedAt: pulled.meta.updatedAt || cloudNorm.updatedAt,
          };
          chosen = mergedDb;
          await writeWorkbenchToIdb(chosen, targetProjectId);

          // PC-Heimkomm-Schutz: Wurden am Tablet Dateien geändert, vorab Tresor-ZIP sichern & auf PC-Platte schreiben!
          if (!isNativeApp() && pulled.meta.mobileModifiedPaths.length > 0) {
            await exportProjectSourceZip(chosen.projectName || targetProjectId).catch(() => null);
            for (const relPath of pulled.meta.mobileModifiedPaths) {
              const latestRec = (cloudNorm.sources || []).find((s) => s.isLatest && s.filePath === relPath);
              if (latestRec && typeof latestRec.rawCode === 'string') {
                await writeWorkbenchFileToProject(relPath, latestRec.rawCode);
              }
            }
            await writeWorkbenchToDisk(chosen, false, targetProjectId);
            clearMobileModifiedPaths(targetProjectId);
            void pushWorkbenchToCloud(targetProjectId, chosen, { mobileModifiedPaths: [] });
          }
        }
      }
    } catch {}
  }

    cachedDbByProject.set(targetProjectId, chosen);
    lastLoadedAtByProject.set(targetProjectId, Date.now());
    inflightLoadsByProject.delete(targetProjectId);
    if (targetProjectId === activeWorkbenchProjectId) {
      cachedDb = chosen;
      notifyWorkbenchChange(chosen);
    }
    return chosen;
  })();

  inflightLoadsByProject.set(targetProjectId, loadPromise);
  return loadPromise;
}

export function buildRepoMapMarkdown(sources: WorkbenchSourceRecord[], projectName = 'Matrixel'): string {
  const latest = sources.filter((s) => s.isLatest && s.filePath !== '__REPO_MAP__.md');
  if (latest.length === 0) return `# ${projectName} - Projekt-Landkarte\n\nKeine Dateien vorhanden.`;

  const byFolder = new Map<string, WorkbenchSourceRecord[]>();
  for (const s of latest) {
    const parts = s.filePath.split('/');
    const folder = parts.length > 1 ? parts.slice(0, -1).join('/') + '/' : '/ (Root)';
    const list = byFolder.get(folder) || [];
    list.push(s);
    byFolder.set(folder, list);
  }

  const sortedFolders = Array.from(byFolder.keys()).sort();
  const lines: string[] = [`# ${projectName} - Projekt-Landkarte\n`];

  for (const folder of sortedFolders) {
    lines.push(`## ${folder}`);
    const files = byFolder.get(folder)!.sort((a, b) => a.filePath.localeCompare(b.filePath));
    for (const f of files) {
      const topSymbols = (f.symbols || [])
        .filter((sym) => sym.exported || sym.kind === 'component' || sym.kind === 'function')
        .slice(0, 12)
        .map((sym) => `${sym.name}:L${sym.line}`)
        .join(', ');
      lines.push(`- \`${f.filePath}\` (${f.lineCount} Z.)${topSymbols ? ' — ' + topSymbols : ''}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export async function saveWorkbenchDb(
  db: WorkbenchDatabase,
  options?: { allowClear?: boolean; skipDisk?: boolean }
): Promise<WorkbenchDatabase> {
  let normalized: WorkbenchDatabase = {
    ...normalizeWorkbenchDb(db),
    workLogMessages: Array.isArray(db.workLogMessages)
      ? db.workLogMessages.slice(-40)
      : [],
    updatedAt: Date.now(),
  };

  const realFiles = normalized.sources.filter((s) => s.isLatest && s.filePath !== '__REPO_MAP__.md');
  if (realFiles.length > 0) {
    const mapMd = buildRepoMapMarkdown(realFiles, normalized.projectName);
    const mapHash = computeFastContentHash(mapMd);
    const existingMap = normalized.sources.find((s) => s.filePath === '__REPO_MAP__.md' && s.isLatest);
    
    if (!existingMap || existingMap.contentHash !== mapHash) {
      const newMapRec: WorkbenchSourceRecord = {
        sourceId: existingMap ? existingMap.sourceId : formatSourceId(normalized.nextSourceSeq++),
        filePath: '__REPO_MAP__.md',
        version: existingMap ? existingMap.version + 1 : 1,
        isLatest: true,
        lineCount: mapMd.split('\n').length,
        symbols: [],
        rawCode: mapMd,
        contentHash: mapHash,
        createdAt: Date.now(),
      };
      const filteredSources = normalized.sources.map(s => s.filePath === '__REPO_MAP__.md' ? { ...s, isLatest: false } : s);
      filteredSources.push(newMapRec);
      normalized.sources = filteredSources;
    }
  }

  if (options?.skipDisk) {
    notifyWorkbenchChange(normalized);
    return normalized;
  }

  const tPid = activeWorkbenchProjectId;
  await Promise.allSettled([writeWorkbenchToIdb(normalized, tPid), writeWorkbenchToDisk(normalized, Boolean(options?.allowClear), tPid)]);
  scheduleBackgroundCloudPush(tPid, normalized);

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

// __normalizedRawCodeGuard
function ensureValidSources(db: WorkbenchDatabase): WorkbenchDatabase {
  if (!db || !Array.isArray(db.sources)) return db;
  let touched = false;
  const fixed = db.sources.map((s: any, idx: number) => {
    const rawCode = typeof s.rawCode === 'string' ? s.rawCode : (typeof s.content === 'string' ? s.content : '');
    const symbols = Array.isArray(s.symbols) ? s.symbols : [];
    const sourceId = typeof s.sourceId === 'string' && s.sourceId ? s.sourceId : (s.id || `SRC-${idx + 1}`);
    if (s.rawCode !== rawCode || s.symbols !== symbols || s.sourceId !== sourceId) {
      touched = true;
      return { ...s, sourceId, rawCode, symbols, createdAt: s.createdAt || s.updatedAt || Date.now() };
    }
    return s;
  });
  return touched ? { ...db, sources: fixed } : db;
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
    workLogMessages: [...current.workLogMessages, entry].slice(-40),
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
  if (isNativeApp()) {
    addMobileModifiedPath(activeWorkbenchProjectId || MATRIXEL_CORE_WORKBENCH_ID, filePath);
    return { ok: true, backupCreated: false };
  }
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/write-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify({ filePath, content, projectId: activeWorkbenchProjectId }),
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
      body: JSON.stringify({ projectId: activeWorkbenchProjectId }),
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

  const rollbackLogEntry: WorkbenchWorkLogEntry = {
    id: `wb-rollback-${now}`,
    kind: 'rollback',
    title: `⏪ Rollback: ${target.filePath} auf v${target.version} (${target.sourceId})`,
    body: summaryText,
    openedSourceIds: [target.sourceId],
    createdAt: now,
  };

  const saved = await saveWorkbenchDb({
    ...db,
    sources: updatedSources,
    stenoBlocks: [],
    workLogMessages: [...db.workLogMessages, rollbackLogEntry].slice(-40),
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
    workLogMessages: [...(current.workLogMessages || []), nextEntry].slice(-40),
    updatedAt: Date.now(),
  };
  void saveWorkbenchDb(nextDb);
  return nextDb;
}

export async function listWorkbenchProjects(): Promise<WorkbenchProjectSummary[]> {
  const byId = new Map<string, WorkbenchProjectSummary>();
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/projects', { method: 'GET', headers: { ...authHeaders, 'X-Requested-With': 'Matrixel' }, cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as { projects?: WorkbenchProjectSummary[] } | null;
      for (const pr of json?.projects || []) byId.set(pr.projectId, pr);
    }
  } catch {}
  try {
    const idb = await openWorkbenchIdb();
    if (idb) {
      await new Promise<void>((resolve) => {
        const tx = idb.transaction(WORKBENCH_IDB_STORE, 'readonly');
        const st = tx.objectStore(WORKBENCH_IDB_STORE);
        const kReq = st.getAllKeys();
        kReq.onsuccess = () => {
          const keys = (kReq.result || []).map(String);
          let pending = keys.length;
          if (pending === 0) { idb.close(); resolve(); return; }
          for (const k of keys) {
            const pid = k === WORKBENCH_IDB_KEY ? MATRIXEL_CORE_WORKBENCH_ID : (k.startsWith(WORKBENCH_IDB_KEY + '__') ? k.slice((WORKBENCH_IDB_KEY + '__').length) : '');
            if (!pid) { if (--pending === 0) { idb.close(); resolve(); } continue; }
            const gReq = st.get(k);
            gReq.onsuccess = () => {
              const val = normalizeWorkbenchDb(gReq.result);
              const latestCount = val.sources.filter((s) => s.isLatest).length;
              if (pid === MATRIXEL_CORE_WORKBENCH_ID || latestCount > 0 || val.stenoBlocks.length > 0) {
                const ex = byId.get(pid);
                if (!ex || val.stenoBlocks.length > ex.blockCount) {
                  byId.set(pid, {
                    projectId: pid,
                    projectName: val.projectName || (pid === MATRIXEL_CORE_WORKBENCH_ID ? 'Matrixel' : pid),
                    blockCount: val.stenoBlocks.length,
                    fileCount: latestCount,
                    updatedAt: val.updatedAt || 0,
                    isCore: pid === MATRIXEL_CORE_WORKBENCH_ID,
                  });
                }
              }
              if (--pending === 0) { idb.close(); resolve(); }
            };
            gReq.onerror = () => { if (--pending === 0) { idb.close(); resolve(); } };
          }
        };
        kReq.onerror = () => { idb.close(); resolve(); };
      });
    }
  } catch {}
  if (!byId.has(MATRIXEL_CORE_WORKBENCH_ID)) {
    const diskCore = await readWorkbenchFromDisk(MATRIXEL_CORE_WORKBENCH_ID);
    if (diskCore && (diskCore.stenoBlocks.length > 0 || diskCore.sources.length > 0)) {
      byId.set(MATRIXEL_CORE_WORKBENCH_ID, {
        projectId: MATRIXEL_CORE_WORKBENCH_ID,
        projectName: diskCore.projectName || 'Matrixel',
        blockCount: diskCore.stenoBlocks.length,
        fileCount: diskCore.sources.filter((s) => s.isLatest).length,
        updatedAt: diskCore.updatedAt || 0,
        isCore: true,
      });
    }
  }
  try {
    const cloudList = await listCloudWorkbenchProjects();
    for (const cp of cloudList) {
      const ex = byId.get(cp.projectId);
      if (!ex || cp.updatedAt > ex.updatedAt || (ex.fileCount === 0 && cp.fileCount > 0)) {
        byId.set(cp.projectId, {
          projectId: cp.projectId,
          projectName: cp.projectName || ex?.projectName || cp.projectId,
          fileCount: Math.max(cp.fileCount, ex?.fileCount || 0),
          blockCount: Math.max(cp.blockCount, ex?.blockCount || 0),
          updatedAt: Math.max(cp.updatedAt, ex?.updatedAt || 0),
          isCore: cp.projectId === MATRIXEL_CORE_WORKBENCH_ID || Boolean(ex?.isCore),
        });
      }
    }
  } catch {}
  return Array.from(byId.values()).sort((a, b) => (a.isCore === b.isCore ? b.updatedAt - a.updatedAt : a.isCore ? -1 : 1));
}
export async function acquireWorkbenchLock(holder: string): Promise<{ ok: boolean; lockedBy?: string }> {
  if (activeWorkbenchProjectId === '__unlinked__') return { ok: true };
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/lock', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Requested-With': 'Matrixel' }, body: JSON.stringify({ projectId: activeWorkbenchProjectId, action: 'acquire', holder }) });
    if (res.status === 409) { const j = (await res.json().catch(() => null)) as { lockedBy?: string } | null; return { ok: false, lockedBy: j?.lockedBy || 'anderem Chat' }; }
    return { ok: true };
  } catch { return { ok: true }; }
}
export async function releaseWorkbenchLock(holder: string): Promise<void> {
  if (activeWorkbenchProjectId === '__unlinked__') return;
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    await fetch('/api/workbench/lock', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Requested-With': 'Matrixel' }, body: JSON.stringify({ projectId: activeWorkbenchProjectId, action: 'release', holder }) });
  } catch {}
}

export async function exportProjectSourceZip(projectName?: string): Promise<{
  ok: boolean;
  fileName?: string;
  fullPath?: string;
  sizeBytes?: number;
  downloadUrl?: string;
  error?: string;
}> {
  if (activeWorkbenchProjectId === '__unlinked__') return { ok: false, error: 'Kein Projekt angedockt.' };
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/export-zip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ projectId: activeWorkbenchProjectId, projectName }),
    });
    const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !j?.ok) return { ok: false, error: String(j?.error || 'ZIP-Export fehlgeschlagen.') };
    return {
      ok: true,
      fileName: String(j.fileName || ''),
      fullPath: String(j.fullPath || ''),
      sizeBytes: Number(j.sizeBytes || 0),
      downloadUrl: String(j.downloadUrl || ''),
    };
  } catch {
    return { ok: false, error: 'Server für ZIP-Export nicht erreichbar.' };
  }
}

export async function forgeProjectPackages(
  targets: { zip?: boolean; linux?: boolean; android?: boolean; windows?: boolean },
  projectName?: string
): Promise<{ ok: boolean; created: string[]; notes: string[]; error?: string }> {
  if (activeWorkbenchProjectId === '__unlinked__') return { ok: false, created: [], notes: [], error: 'Kein Projekt angedockt.' };
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/forge-packages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders, 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ projectId: activeWorkbenchProjectId, projectName, targets }),
    });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; created?: string[]; notes?: string[]; error?: string } | null;
    if (!res.ok || !j?.ok) return { ok: false, created: [], notes: [], error: j?.error || 'Schmiede fehlgeschlagen.' };
    return { ok: true, created: j.created || [], notes: j.notes || [] };
  } catch {
    return { ok: false, created: [], notes: [], error: 'Server für Paket-Schmiede nicht erreichbar.' };
  }
}

export async function exportAllWorkbenchProjects(): Promise<Record<string, WorkbenchDatabase>> {
  const result: Record<string, WorkbenchDatabase> = {};
  try {
    const list = await listWorkbenchProjects();
    const ids = new Set<string>([MATRIXEL_CORE_WORKBENCH_ID, ...list.map((p) => p.projectId)]);
    for (const pid of ids) {
      if (!pid || pid === '__unlinked__') continue;
      const [diskDb, idbDb] = await Promise.all([readWorkbenchFromDisk(pid), readWorkbenchFromIdb(pid)]);
      const chosen = diskDb && idbDb
        ? (diskDb.stenoBlocks.length >= idbDb.stenoBlocks.length ? diskDb : idbDb)
        : (diskDb || idbDb);
      if (chosen && (pid !== MATRIXEL_CORE_WORKBENCH_ID || chosen.stenoBlocks.length > 0 || chosen.sources.length > 0 || chosen.workLogMessages.length > 0)) {
        result[pid] = chosen;
      }
    }
  } catch {}
  return result;
}


export async function importWorkbenchDbFromJson(rawJsonText: string): Promise<WorkbenchDatabase> {
  const parsed: unknown = JSON.parse(rawJsonText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON root');
  }
  const rec = parsed as Record<string, unknown>;
  // Fall A: Direktes WorkbenchDatabase-Backup (hat sources oder stenoBlocks Array)
  if (Array.isArray(rec.sources) || Array.isArray(rec.stenoBlocks)) {
    const normalized = normalizeWorkbenchDb(rec);
    await saveWorkbenchDb(normalized, { allowClear: true });
    return normalized;
  }
  // Fall B: Multi-Projekt-Map (z. B. aus Gesamt-Backup)
  const entries = Object.entries(rec).filter(
    ([, v]) => v && typeof v === 'object' && !Array.isArray(v) &&
      (Array.isArray((v as Record<string, unknown>).sources) || Array.isArray((v as Record<string, unknown>).stenoBlocks))
  );
  if (entries.length > 0) {
    await importAllWorkbenchProjects(rec);
    return await loadWorkbenchDb(activeWorkbenchProjectId);
  }
  throw new Error('Unrecognized Workbench backup structure');
}

export async function importAllWorkbenchProjects(projectsMap: Record<string, unknown>): Promise<void> {
  if (!projectsMap || typeof projectsMap !== 'object') return;
  for (const [rawPid, rawDb] of Object.entries(projectsMap)) {
    const pid = sanitizeClientWorkbenchId(rawPid);
    if (!pid || pid === '__unlinked__') continue;
    const normalized = normalizeWorkbenchDb(rawDb);
    cachedDbByProject.set(pid, normalized);
    await Promise.allSettled([
      writeWorkbenchToIdb(normalized, pid),
      writeWorkbenchToDisk(normalized, true, pid),
    ]);
  }
  if (activeWorkbenchProjectId && activeWorkbenchProjectId !== '__unlinked__') {
    const current = await loadWorkbenchDb(activeWorkbenchProjectId);
    notifyWorkbenchChange(current);
  }
}

export type StudioChamberType = 'code' | 'image' | 'gui';
export interface WorkbenchProjectMeta {
  id: string;
  title: string;
  chamberType?: StudioChamberType;
  updatedAt?: number;
  fileCount?: number;
  blockCount?: number;
}
export function listKnownWorkbenchProjects(): WorkbenchProjectMeta[] {
  return [{ id: MATRIXEL_CORE_WORKBENCH_ID, title: 'Matrixel' }];
}

export async function syncWorkbenchWithCloudNow(explicitProjectId?: string): Promise<{
  ok: boolean;
  direction?: 'pushed' | 'pulled';
  fileCount?: number;
  blockCount?: number;
  error?: string;
}> {
  const pid = explicitProjectId ? sanitizeClientWorkbenchId(explicitProjectId) : activeWorkbenchProjectId;
  if (!pid || pid === '__unlinked__') return { ok: false, error: 'Kein Projekt ausgewählt.' };
  if (!getWorkbenchCloudSyncUid()) return { ok: false, error: 'Bitte zuerst Cloud-Sync (Supabase) verbinden.' };

  const localDb = await loadWorkbenchDb(pid);
  const localFiles = (localDb.sources || []).filter((s) => s.isLatest).length;
  const localBlocks = (localDb.stenoBlocks || []).length;
  const cloudMeta = await fetchCloudWorkbenchMeta(pid);

  if (cloudMeta && cloudMeta.chunkCount > 0 && (localFiles === 0 || cloudMeta.updatedAt > (localDb.updatedAt || 0) + 1500)) {
    const pulled = await pullWorkbenchFromCloud(pid);
    if (pulled?.db) {
      const merged = normalizeWorkbenchDb(pulled.db);
      await writeWorkbenchToIdb(merged, pid);
      cachedDb = merged;
      cachedDbByProject.set(pid, merged);
      notifyWorkbenchChange(merged);
      return {
        ok: true,
        direction: 'pulled',
        fileCount: (merged.sources || []).filter((s) => s.isLatest).length,
        blockCount: (merged.stenoBlocks || []).length,
      };
    }
  }

  const mods = isNativeApp() ? readMobileModifiedPaths(pid) : [];
  const pushRes = await pushWorkbenchToCloud(pid, localDb, { mobileModifiedPaths: mods });
  if (!pushRes.ok) return { ok: false, error: pushRes.error || 'Sync fehlgeschlagen.' };
  return { ok: true, direction: 'pushed', fileCount: localFiles, blockCount: localBlocks };
}

export async function enqueueWorkbenchOrder(order: Omit<WorkbenchQueuedOrder, 'id' | 'createdAt'>): Promise<WorkbenchQueuedOrder> {
  const db = await loadWorkbenchDb();
  const newOrder: WorkbenchQueuedOrder = {
    ...order,
    id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const nextDb = {
    ...db,
    queuedOrders: [...(db.queuedOrders || []), newOrder],
  };
  await saveWorkbenchDb(nextDb);
  return newOrder;
}

export async function removeQueuedWorkbenchOrder(orderId: string): Promise<WorkbenchDatabase> {
  const db = await loadWorkbenchDb();
  const nextDb = {
    ...db,
    queuedOrders: (db.queuedOrders || []).filter((o) => o.id !== orderId),
    removedOrderIds: [...(db.removedOrderIds || []), orderId].slice(-50),
  };
  return saveWorkbenchDb(nextDb);
}

export async function deleteWorkbenchProject(projectId: string): Promise<boolean> {
  const cleanId = (projectId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!cleanId || cleanId === 'matrixel-core' || cleanId === '__unlinked__') return false;
  cachedDbByProject.delete(cleanId);
  try {
    const db = await openWorkbenchIdb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(WORKBENCH_IDB_STORE, 'readwrite');
        tx.objectStore(WORKBENCH_IDB_STORE).delete(getIdbKeyForProject(cleanId));
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      });
    }
  } catch {}
  try {
    if (typeof window !== 'undefined' && !isNativeApp()) {
      const authHeaders = await getFirebaseAuthHeaders();
      await fetch(`/api/workbench/projects/${encodeURIComponent(cleanId)}`, {
        method: 'DELETE',
        headers: { ...authHeaders, 'X-Requested-With': 'matrixel' },
      });
    }
  } catch {}
  void deleteWorkbenchFromCloud(cleanId);
  return true;
}
