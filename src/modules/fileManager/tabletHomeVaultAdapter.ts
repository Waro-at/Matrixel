import { Capacitor } from '@capacitor/core';
import type {
  CoreRoomId,
  FolderAiAccessLevel,
  LiveRoomSnapshot,
  LiveWorkspaceServerStatus,
} from '../../core/settings/WorkspaceFolderDomain';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import type {
  DirectoryListingResponse,
  HumanFilePreviewPayload,
  MatrixelFileItem,
} from './fileManagerClient';

interface StoredVaultEntry {
  relPath: string;
  parentDir: string;
  name: string;
  isDir: boolean;
  mimeType: string;
  sizeBytes: number;
  mtimeMs: number;
  textContent?: string;
  dataBase64?: string;
  trashOrigin?: string;
}

const DB_NAME = 'matrixel_tablet_heimat_v1';
const STORE_ENTRIES = 'entries';
const LOCKS_STORAGE_KEY = 'matrixel.tablet.filelocks.v1';
const TABLET_HOME_LABEL = 'Android-Tablet · Matrixel-Heimat';

const DEFAULT_DIRS = ['Dokumente', 'Atelier', 'Screenshots', 'Privat', 'Papierkorb'];

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function normPath(raw: string): string {
  return (raw || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p && p !== '.' && p !== '..')
    .join('/');
}

function parentOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? '' : relPath.slice(0, idx);
}

function nameOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? relPath : relPath.slice(idx + 1);
}

function extOf(name: string, isDir: boolean): string {
  if (isDir) return '';
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function guessMime(name: string): string {
  const ext = extOf(name, false);
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return ext === 'jpg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
  }
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'json') return 'application/json';
  if (ext === 'csv') return 'text/csv';
  if (['md', 'txt', 'ts', 'tsx', 'js', 'css', 'html'].includes(ext)) return 'text/plain';
  return 'application/octet-stream';
}

function loadLocksMap(): Record<string, FolderAiAccessLevel> {
  try {
    const raw = window.localStorage.getItem(LOCKS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FolderAiAccessLevel>) : {};
  } catch {
    return {};
  }
}

function saveLocksMap(map: Record<string, FolderAiAccessLevel>): void {
  try {
    window.localStorage.setItem(LOCKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function resolveAccess(relPath: string, locks: Record<string, FolderAiAccessLevel>): {
  aiAccess: FolderAiAccessLevel;
  fixedLock: boolean;
  inheritedLock: boolean;
} {
  const cfg = defaultWorkspaceFolderDomain.load();
  const clean = normPath(relPath);
  const top = clean.split('/')[0]?.toLowerCase() || '';

  if (top === 'privat') {
    return { aiAccess: 'locked', fixedLock: true, inheritedLock: clean.includes('/') };
  }
  if (locks[clean]) {
    return { aiAccess: locks[clean], fixedLock: false, inheritedLock: false };
  }
  // Prüfe übergeordnete Ordner-Schlösser
  const parts = clean.split('/');
  for (let i = parts.length - 1; i >= 1; i--) {
    const ancestor = parts.slice(0, i).join('/');
    if (locks[ancestor] === 'locked') {
      return { aiAccess: 'locked', fixedLock: false, inheritedLock: true };
    }
  }
  if (top === 'dokumente' || top === 'atelier' || top === 'papierkorb') {
    const roomAccess = cfg.roomLocks[top as CoreRoomId];
    if (roomAccess) {
      return {
        aiAccess: roomAccess,
        fixedLock: false,
        inheritedLock: clean.includes('/') && roomAccess === 'locked',
      };
    }
  }
  return {
    aiAccess: cfg.defaultPolicy === 'zero-trust' ? 'locked' : 'read-write',
    fixedLock: false,
    inheritedLock: false,
  };
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        db.createObjectStore(STORE_ENTRIES, { keyPath: 'relPath' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB_OPEN_FAILED'));
  });
}

async function readAllEntries(): Promise<StoredVaultEntry[]> {
  const db = await openVaultDb();
  const all = await new Promise<StoredVaultEntry[]>((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const req = tx.objectStore(STORE_ENTRIES).getAll();
    req.onsuccess = () => resolve((req.result as StoredVaultEntry[]) || []);
    req.onerror = () => reject(req.error);
  });

  const existing = new Set(all.map((e) => e.relPath));
  const missing = DEFAULT_DIRS.filter((d) => !existing.has(d));
  if (missing.length > 0) {
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      const store = tx.objectStore(STORE_ENTRIES);
      for (const dir of missing) {
        const entry: StoredVaultEntry = {
          relPath: dir,
          parentDir: '',
          name: dir,
          isDir: true,
          mimeType: 'inode/directory',
          sizeBytes: 0,
          mtimeMs: now,
        };
        store.put(entry);
        all.push(entry);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  db.close();
  return all;
}

async function putEntry(entry: StoredVaultEntry): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    tx.objectStore(STORE_ENTRIES).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function deleteByPrefix(relPath: string): Promise<void> {
  const all = await readAllEntries();
  const targets = all.filter((e) => e.relPath === relPath || e.relPath.startsWith(`${relPath}/`));
  if (targets.length === 0) return;
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    for (const t of targets) store.delete(t.relPath);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export class TabletHomeVaultAdapter {
  public async list(
    dir: string = '',
    extra?: Partial<DirectoryListingResponse>
  ): Promise<DirectoryListingResponse> {
    const cleanDir = normPath(dir);
    const all = await readAllEntries();
    const locks = loadLocksMap();
    const cfg = defaultWorkspaceFolderDomain.load();

    const trashCount = all.filter((e) => e.parentDir === 'Papierkorb').length;
    const children = all
      .filter((e) => e.parentDir === cleanDir)
      .map((e): MatrixelFileItem => {
        const acc = resolveAccess(e.relPath, locks);
        return {
          name: e.name,
          relPath: e.relPath,
          isDir: e.isDir,
          sizeBytes: e.sizeBytes,
          mtimeMs: e.mtimeMs,
          ext: extOf(e.name, e.isDir),
          aiAccess: acc.aiAccess,
          fixedLock: acc.fixedLock,
          inheritedLock: acc.inheritedLock,
          trashOrigin: e.trashOrigin,
        };
      })
      .sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name, 'de')));

    return {
      ok: true,
      homePathInput: 'Matrixel-Heimat (Tablet)',
      resolvedHomePath: TABLET_HOME_LABEL,
      defaultPolicy: cfg.defaultPolicy,
      currentRelDir: cleanDir,
      trashCount,
      entries: children,
      ...extra,
    };
  }

  public async toggleLock(relPath: string, currentDir: string): Promise<DirectoryListingResponse> {
    const clean = normPath(relPath);
    if (clean.toLowerCase() === 'privat' || clean.toLowerCase().startsWith('privat/')) {
      return this.list(currentDir, {
        lockNotice: '🔒 Der Privat-Ordner ist auf dem Tablet dauerhaft KI-gesperrt.',
      });
    }
    const locks = loadLocksMap();
    const cur = resolveAccess(clean, locks).aiAccess;
    const next: FolderAiAccessLevel = cur === 'locked' ? 'read-write' : 'locked';
    locks[clean] = next;
    saveLocksMap(locks);
    return this.list(currentDir, {
      lockNotice:
        next === 'locked'
          ? `🔒 KI-Schloss aktiviert für „${nameOf(clean)}“`
          : `✍️ KI-Zugriff freigegeben für „${nameOf(clean)}“`,
    });
  }

  public async createFolder(parentDir: string, name: string): Promise<DirectoryListingResponse> {
    const cleanParent = normPath(parentDir);
    const cleanName = name.replace(/[\\/]/g, '').trim();
    if (!cleanName) return this.list(cleanParent, { error: 'Bitte Ordnernamen eingeben.' });
    const relPath = cleanParent ? `${cleanParent}/${cleanName}` : cleanName;
    await putEntry({
      relPath,
      parentDir: cleanParent,
      name: cleanName,
      isDir: true,
      mimeType: 'inode/directory',
      sizeBytes: 0,
      mtimeMs: Date.now(),
    });
    return this.list(cleanParent);
  }

  public async writeTextFile(relPath: string, content: string): Promise<DirectoryListingResponse> {
    const clean = normPath(relPath);
    const pDir = parentOf(clean);
    const fName = nameOf(clean);
    await putEntry({
      relPath: clean,
      parentDir: pDir,
      name: fName,
      isDir: false,
      mimeType: guessMime(fName),
      sizeBytes: new Blob([content]).size,
      mtimeMs: Date.now(),
      textContent: content,
    });
    return this.list(pDir);
  }

  public async saveBinaryOrTextToRoom(
    room: 'Dokumente' | 'Atelier' | 'Screenshots',
    fileName: string,
    opts: { content?: string; dataBase64?: string; mimeType?: string }
  ): Promise<string> {
    const all = await readAllEntries();
    const cleanBase = fileName.replace(/[\\/]/g, '').trim() || 'Datei.txt';
    const dot = cleanBase.lastIndexOf('.');
    const stem = dot > 0 ? cleanBase.slice(0, dot) : cleanBase;
    const ext = dot > 0 ? cleanBase.slice(dot) : '';
    let finalName = cleanBase;
    let n = 2;
    const taken = new Set(all.filter((e) => e.parentDir === room).map((e) => e.name));
    while (taken.has(finalName)) {
      finalName = `${stem}-${n}${ext}`;
      n++;
    }
    const relPath = `${room}/${finalName}`;
    const sizeBytes = opts.dataBase64
      ? Math.floor((opts.dataBase64.length * 3) / 4)
      : new Blob([opts.content || '']).size;
    await putEntry({
      relPath,
      parentDir: room,
      name: finalName,
      isDir: false,
      mimeType: opts.mimeType || guessMime(finalName),
      sizeBytes,
      mtimeMs: Date.now(),
      textContent: opts.content,
      dataBase64: opts.dataBase64,
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
    }
    return relPath;
  }

  public async uploadBrowserFile(parentDir: string, file: File): Promise<DirectoryListingResponse> {
    const cleanParent = normPath(parentDir);
    const buf = await file.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buf);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    const dataBase64 = window.btoa(binary);
    const cleanName = file.name.replace(/[\\/]/g, '').trim() || `Datei-${Date.now()}`;
    const relPath = cleanParent ? `${cleanParent}/${cleanName}` : cleanName;
    await putEntry({
      relPath,
      parentDir: cleanParent,
      name: cleanName,
      isDir: false,
      mimeType: file.type || guessMime(cleanName),
      sizeBytes: file.size,
      mtimeMs: Date.now(),
      dataBase64,
    });
    return this.list(cleanParent);
  }

  public async renameItem(
    relPath: string,
    newName: string,
    currentDir: string
  ): Promise<DirectoryListingResponse> {
    const clean = normPath(relPath);
    const cleanName = newName.trim().replace(/[\\/:*?"<>|\0]/g, '-').replace(/^\.+/, '');
    if (!clean || !cleanName) {
      return this.list(currentDir, { error: 'Bitte einen gültigen Namen eingeben.' });
    }
    if (DEFAULT_DIRS.includes(clean)) {
      return this.list(currentDir, { error: 'Haupt-Zimmer können nicht umbenannt werden.' });
    }
    const all = await readAllEntries();
    const target = all.find((e) => e.relPath === clean);
    if (!target) return this.list(currentDir, { error: 'Eintrag nicht gefunden.' });
    const nextRel = target.parentDir ? `${target.parentDir}/${cleanName}` : cleanName;
    if (nextRel !== clean && all.some((e) => e.relPath === nextRel)) {
      return this.list(currentDir, { error: 'Name existiert bereits.' });
    }
    if (nextRel === clean) return this.list(currentDir);
    const children = all.filter((e) => e.relPath.startsWith(`${clean}/`));
    await deleteByPrefix(clean);
    await putEntry({ ...target, relPath: nextRel, name: cleanName, mtimeMs: Date.now() });
    for (const ch of children) {
      const subRel = `${nextRel}${ch.relPath.slice(clean.length)}`;
      const subParent = subRel.includes('/') ? subRel.slice(0, subRel.lastIndexOf('/')) : '';
      await putEntry({ ...ch, relPath: subRel, parentDir: subParent });
    }
    return this.list(currentDir);
  }

  public async moveToTrash(relPath: string, currentDir: string): Promise<DirectoryListingResponse> {
    const clean = normPath(relPath);
    if (DEFAULT_DIRS.includes(clean)) {
      return this.list(currentDir, { error: 'Haupt-Zimmer können nicht gelöscht werden.' });
    }
    const all = await readAllEntries();
    const target = all.find((e) => e.relPath === clean);
    if (!target) return this.list(currentDir);
    const trashName = `${Date.now()}_${target.name}`;
    const trashRelPath = `Papierkorb/${trashName}`;
    await putEntry({
      ...target,
      relPath: trashRelPath,
      parentDir: 'Papierkorb',
      name: target.name,
      mtimeMs: Date.now(),
      trashOrigin: clean,
    });
    await deleteByPrefix(clean);
    return this.list(currentDir, {
      trashedItem: { trashRelPath, originalRelPath: clean },
    });
  }

  public async restoreFromTrash(
    trashRelPath: string,
    currentDir: string
  ): Promise<DirectoryListingResponse> {
    const cleanTrash = normPath(trashRelPath);
    const all = await readAllEntries();
    const item = all.find((e) => e.relPath === cleanTrash);
    if (!item) return this.list(currentDir);
    const dest = item.trashOrigin || `Dokumente/${item.name}`;
    await putEntry({
      ...item,
      relPath: dest,
      parentDir: parentOf(dest),
      name: nameOf(dest),
      trashOrigin: undefined,
      mtimeMs: Date.now(),
    });
    await deleteByPrefix(cleanTrash);
    return this.list(currentDir, { restoredRelPath: dest });
  }

  public async emptyTrash(): Promise<DirectoryListingResponse> {
    const all = await readAllEntries();
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      const store = tx.objectStore(STORE_ENTRIES);
      for (const e of all) {
        if (e.parentDir === 'Papierkorb') store.delete(e.relPath);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return this.list('Papierkorb');
  }

  public async fetchHumanPreview(relPath: string): Promise<HumanFilePreviewPayload> {
    const clean = normPath(relPath);
    const all = await readAllEntries();
    const entry = all.find((e) => e.relPath === clean);
    const locks = loadLocksMap();
    const acc = resolveAccess(clean, locks).aiAccess;
    if (!entry || entry.isDir) {
      return {
        ok: false,
        error: 'Datei nicht gefunden.',
        kind: 'binary',
        name: nameOf(clean),
        relPath: clean,
        sizeBytes: 0,
        aiAccess: acc,
      };
    }
    if (entry.mimeType.startsWith('image/') && entry.dataBase64) {
      return {
        ok: true,
        kind: 'image',
        name: entry.name,
        relPath: clean,
        sizeBytes: entry.sizeBytes,
        aiAccess: acc,
        dataUrl: `data:${entry.mimeType};base64,${entry.dataBase64}`,
      };
    }
    if (typeof entry.textContent === 'string') {
      return {
        ok: true,
        kind: 'text',
        name: entry.name,
        relPath: clean,
        sizeBytes: entry.sizeBytes,
        aiAccess: acc,
        textContent: entry.textContent,
      };
    }
    if (entry.dataBase64 && entry.mimeType.startsWith('text/')) {
      return {
        ok: true,
        kind: 'text',
        name: entry.name,
        relPath: clean,
        sizeBytes: entry.sizeBytes,
        aiAccess: acc,
        textContent: window.atob(entry.dataBase64),
      };
    }
    return {
      ok: true,
      kind: 'binary',
      name: entry.name,
      relPath: clean,
      sizeBytes: entry.sizeBytes,
      aiAccess: acc,
    };
  }

  public async sendFileToChat(relPath: string): Promise<{ ok: boolean; error?: string }> {
    const clean = normPath(relPath);
    const locks = loadLocksMap();
    const acc = resolveAccess(clean, locks).aiAccess;
    if (acc === 'locked') {
      return {
        ok: false,
        error: '🔒 KI-Schloss aktiv: Gesperrte Datei darf nicht an eine KI gesendet werden!',
      };
    }
    const all = await readAllEntries();
    const entry = all.find((e) => e.relPath === clean);
    if (!entry || entry.isDir) return { ok: false, error: 'Datei nicht gefunden.' };

    let file: File;
    if (entry.dataBase64) {
      const bin = window.atob(entry.dataBase64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      file = new File([arr], entry.name, { type: entry.mimeType });
    } else {
      file = new File([entry.textContent || ''], entry.name, { type: entry.mimeType });
    }
    window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
    return { ok: true };
  }

  public async buildWorkspaceStatus(): Promise<LiveWorkspaceServerStatus> {
    const all = await readAllEntries();
    const cfg = defaultWorkspaceFolderDomain.load();
    const mapRoom = (id: CoreRoomId, folderName: string): LiveRoomSnapshot => {
      const children = all.filter((e) => e.parentDir === folderName);
      return {
        id,
        folderName,
        fullPath: `${TABLET_HOME_LABEL}/${folderName}`,
        exists: true,
        fileCount: children.length,
        aiAccess: id === 'privat' ? 'locked' : cfg.roomLocks[id],
        files: children.slice(0, 8).map((c) => ({
          name: c.name,
          isDir: c.isDir,
          sizeBytes: c.sizeBytes,
        })),
      };
    };
    return {
      ok: true,
      connected: true,
      homePathInput: 'Matrixel-Heimat (Tablet)',
      resolvedHomePath: TABLET_HOME_LABEL,
      rooms: [
        mapRoom('dokumente', 'Dokumente'),
        mapRoom('atelier', 'Atelier'),
        mapRoom('privat', 'Privat'),
        mapRoom('papierkorb', 'Papierkorb'),
      ],
    };
  }
}

export const defaultTabletHomeVaultAdapter = new TabletHomeVaultAdapter();
