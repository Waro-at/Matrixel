import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  loadServerWorkspaceState,
  type FolderAiAccess,
  type RoomId,
} from '../routes/workspaceFolderRoutes.ts';

export interface FileEntrySnapshot {
  name: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
  mtimeMs: number;
  ext: string;
  aiAccess: FolderAiAccess;
  fixedLock: boolean;
  inheritedLock: boolean;
  trashOrigin?: string;
}

interface TrashManifestItem {
  trashName: string;
  originalRelPath: string;
  deletedAt: number;
}

const CONFIG_DIR = path.join(os.homedir(), '.config', 'matrixel');
const LOCKS_FILE = path.join(CONFIG_DIR, 'file-locks.json');
const TRASH_MANIFEST_FILE = path.join(CONFIG_DIR, 'trash-manifest.json');
const CORE_ROOM_NAMES = new Set(['Dokumente', 'Atelier', 'Privat', 'Papierkorb']);

const ROOM_NAME_TO_ID: Record<string, RoomId> = {
  Dokumente: 'dokumente',
  Atelier: 'atelier',
  Privat: 'privat',
  Papierkorb: 'papierkorb',
};

export class MatrixelFileGuard {
  private loadItemLocks(): Record<string, FolderAiAccess> {
    try {
      if (!fs.existsSync(LOCKS_FILE)) return {};
      const raw = JSON.parse(fs.readFileSync(LOCKS_FILE, 'utf-8'));
      return raw && typeof raw === 'object' ? (raw as Record<string, FolderAiAccess>) : {};
    } catch {
      return {};
    }
  }

  private saveItemLocks(locks: Record<string, FolderAiAccess>): void {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(LOCKS_FILE, JSON.stringify(locks, null, 2), 'utf-8');
  }

  private loadTrashManifest(): Record<string, TrashManifestItem> {
    try {
      if (!fs.existsSync(TRASH_MANIFEST_FILE)) return {};
      const raw = JSON.parse(fs.readFileSync(TRASH_MANIFEST_FILE, 'utf-8'));
      return raw && typeof raw === 'object' ? (raw as Record<string, TrashManifestItem>) : {};
    } catch {
      return {};
    }
  }

  private saveTrashManifest(manifest: Record<string, TrashManifestItem>): void {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(TRASH_MANIFEST_FILE, JSON.stringify(manifest, null, 2), 'utf-8');
  }

  public getHomeRoot(): string {
    const st = loadServerWorkspaceState();
    const root = path.resolve(st.resolvedHomePath);
    fs.mkdirSync(root, { recursive: true });
    for (const roomName of CORE_ROOM_NAMES) {
      fs.mkdirSync(path.join(root, roomName), { recursive: true });
    }
    return root;
  }

  public resolveInsideHome(relPath: string = ''): { root: string; absPath: string; cleanRel: string } {
    const root = this.getHomeRoot();
    const cleaned = (relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const absPath = path.resolve(root, cleaned);
    if (absPath !== root && !absPath.startsWith(root + path.sep)) {
      throw new Error('Zugriff außerhalb des Matrixel-Heimatordners verweigert.');
    }
    const cleanRel = absPath === root ? '' : path.relative(root, absPath).replace(/\\/g, '/');
    return { root, absPath, cleanRel };
  }

  public getEffectiveAccess(cleanRel: string): {
    aiAccess: FolderAiAccess;
    fixedLock: boolean;
    inheritedLock: boolean;
  } {
    const st = loadServerWorkspaceState();
    if (!cleanRel) {
      return {
        aiAccess: st.defaultPolicy === 'zero-trust' ? 'locked' : 'read-write',
        fixedLock: false,
        inheritedLock: false,
      };
    }

    const parts = cleanRel.split('/').filter(Boolean);
    const topName = parts[0] || '';

    // Eisernes Gesetz: Privat und alles darin ist IMMER gesperrt!
    if (topName === 'Privat') {
      return {
        aiAccess: 'locked',
        fixedLock: true,
        inheritedLock: parts.length > 1,
      };
    }

    const itemLocks = this.loadItemLocks();

    // Prüfe, ob ein übergeordneter Ordner gesperrt ist (Vererbung nach unten)
    if (parts.length > 1) {
      const topRoomId = ROOM_NAME_TO_ID[topName];
      if (topRoomId && st.roomLocks[topRoomId] === 'locked') {
        return { aiAccess: 'locked', fixedLock: false, inheritedLock: true };
      }
      let prefix = '';
      for (let i = 0; i < parts.length - 1; i++) {
        prefix = prefix ? `${prefix}/${parts[i]}` : parts[i];
        if (itemLocks[prefix] === 'locked') {
          return { aiAccess: 'locked', fixedLock: false, inheritedLock: true };
        }
      }
    }

    // Direkte Sperre auf genau diesem Ordner / dieser Datei
    if (itemLocks[cleanRel]) {
      return { aiAccess: itemLocks[cleanRel], fixedLock: false, inheritedLock: false };
    }

    // Oberster Kern-Raum (Dokumente, Atelier, Papierkorb)
    if (parts.length === 1 && ROOM_NAME_TO_ID[topName]) {
      const rid = ROOM_NAME_TO_ID[topName];
      return { aiAccess: st.roomLocks[rid], fixedLock: false, inheritedLock: false };
    }

    // Unterelement in einem Kern-Raum erbt dessen Stufe
    if (ROOM_NAME_TO_ID[topName]) {
      const rid = ROOM_NAME_TO_ID[topName];
      return { aiAccess: st.roomLocks[rid], fixedLock: false, inheritedLock: false };
    }

    return {
      aiAccess: st.defaultPolicy === 'zero-trust' ? 'locked' : 'read-write',
      fixedLock: false,
      inheritedLock: false,
    };
  }

  public cycleAccess(cleanRel: string): {
    aiAccess: FolderAiAccess;
    notice?: string;
  } {
    if (!cleanRel) {
      return { aiAccess: 'read-write' };
    }
    const current = this.getEffectiveAccess(cleanRel);
    if (current.fixedLock) {
      return {
        aiAccess: 'locked',
        notice: '🔒 Privat ist durch das eiserne Matrixel-Gesetz dauerhaft KI-gesperrt.',
      };
    }
    if (current.inheritedLock) {
      return {
        aiAccess: 'locked',
        notice: 'Übergeordneter Ordner trägt ein 🔒 Schloss – öffne zuerst den Ordner darüber.',
      };
    }

    // 1 Klick auf Offen (read-write) knallt sofort das goldene 🔒 Schloss zu!
    const order: FolderAiAccess[] = ['read-write', 'locked', 'read-only'];
    const next = order[(order.indexOf(current.aiAccess) + 1) % order.length];

    // Falls es eines der Kern-Zimmer selbst ist -> workspace.json synchron aktualisieren
    if (ROOM_NAME_TO_ID[cleanRel]) {
      const rid = ROOM_NAME_TO_ID[cleanRel];
      const wsFile = path.join(CONFIG_DIR, 'workspace.json');
      const st = loadServerWorkspaceState();
      st.roomLocks[rid] = next;
      st.roomLocks.privat = 'locked';
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
      fs.writeFileSync(wsFile, JSON.stringify(st, null, 2), 'utf-8');
      return { aiAccess: next };
    }

    const locks = this.loadItemLocks();
    locks[cleanRel] = next;
    this.saveItemLocks(locks);
    return { aiAccess: next };
  }

  public listDirectory(relDir: string = '') {
    const { root, absPath, cleanRel } = this.resolveInsideHome(relDir);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory()) {
      throw new Error('Ordner existiert nicht.');
    }

    const inTrashRoot = cleanRel === 'Papierkorb';
    const trashManifest = inTrashRoot ? this.loadTrashManifest() : {};
    const rawEntries = fs
      .readdirSync(absPath, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.'));

    const entries: FileEntrySnapshot[] = rawEntries.map((ent) => {
      const entryRel = cleanRel ? `${cleanRel}/${ent.name}` : ent.name;
      const full = path.join(absPath, ent.name);
      let sizeBytes = 0;
      let mtimeMs = 0;
      try {
        const st = fs.statSync(full);
        sizeBytes = ent.isDirectory() ? 0 : st.size;
        mtimeMs = st.mtimeMs;
      } catch {
        // ignore stat errors
      }
      const acc = this.getEffectiveAccess(entryRel);
      return {
        name: ent.name,
        relPath: entryRel,
        isDir: ent.isDirectory(),
        sizeBytes,
        mtimeMs,
        ext: ent.isDirectory() ? '' : path.extname(ent.name).toLowerCase(),
        aiAccess: acc.aiAccess,
        fixedLock: acc.fixedLock,
        inheritedLock: acc.inheritedLock,
        trashOrigin: inTrashRoot ? trashManifest[ent.name]?.originalRelPath : undefined,
      };
    });

    const coreOrder = ['Dokumente', 'Atelier', 'Privat', 'Papierkorb'];
    entries.sort((a, b) => {
      if (cleanRel === '') {
        const ia = coreOrder.indexOf(a.name);
        const ib = coreOrder.indexOf(b.name);
        if (ia !== -1 || ib !== -1) {
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        }
      }
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name, 'de');
    });

    let trashCount = 0;
    try {
      trashCount = fs
        .readdirSync(path.join(root, 'Papierkorb'))
        .filter((n) => !n.startsWith('.')).length;
    } catch {
      // ignore
    }

    const ws = loadServerWorkspaceState();
    return {
      ok: true,
      homePathInput: ws.homePathInput,
      resolvedHomePath: root,
      defaultPolicy: ws.defaultPolicy,
      currentRelDir: cleanRel,
      dirAccess: this.getEffectiveAccess(cleanRel),
      trashCount,
      entries,
    };
  }

  public moveToTrash(relPath: string): { trashRelPath: string; originalRelPath: string } {
    const { root, absPath, cleanRel } = this.resolveInsideHome(relPath);
    if (!cleanRel || CORE_ROOM_NAMES.has(cleanRel)) {
      throw new Error('Die 4 Grund-Zimmer des Heimatordners können nicht gelöscht werden.');
    }
    if (!fs.existsSync(absPath)) {
      throw new Error('Datei oder Ordner nicht gefunden.');
    }

    const trashDir = path.join(root, 'Papierkorb');
    fs.mkdirSync(trashDir, { recursive: true });
    const base = path.basename(cleanRel);
    let trashName = base;
    if (fs.existsSync(path.join(trashDir, trashName))) {
      const ext = path.extname(base);
      const stem = base.slice(0, base.length - ext.length);
      trashName = `${stem}-${Date.now().toString().slice(-5)}${ext}`;
    }

    fs.renameSync(absPath, path.join(trashDir, trashName));
    const manifest = this.loadTrashManifest();
    manifest[trashName] = {
      trashName,
      originalRelPath: cleanRel,
      deletedAt: Date.now(),
    };
    this.saveTrashManifest(manifest);
    return { trashRelPath: `Papierkorb/${trashName}`, originalRelPath: cleanRel };
  }

  public restoreFromTrash(trashRelPath: string): { restoredRelPath: string } {
    const { root, absPath, cleanRel } = this.resolveInsideHome(trashRelPath);
    if (!cleanRel.startsWith('Papierkorb/')) {
      throw new Error('Element liegt nicht im Papierkorb.');
    }
    if (!fs.existsSync(absPath)) {
      throw new Error('Element im Papierkorb nicht gefunden.');
    }
    const trashName = path.basename(cleanRel);
    const manifest = this.loadTrashManifest();
    const targetRel = manifest[trashName]?.originalRelPath || `Dokumente/${trashName}`;
    const { absPath: targetAbs, cleanRel: safeTargetRel } = this.resolveInsideHome(targetRel);

    fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
    const finalAbs = fs.existsSync(targetAbs)
      ? path.join(path.dirname(targetAbs), `Wiederhergestellt-${path.basename(targetAbs)}`)
      : targetAbs;
    fs.renameSync(absPath, finalAbs);
    delete manifest[trashName];
    this.saveTrashManifest(manifest);

    return {
      restoredRelPath: path.relative(root, finalAbs).replace(/\\/g, '/'),
    };
  }

  public emptyTrash(): number {
    const root = this.getHomeRoot();
    const trashDir = path.join(root, 'Papierkorb');
    if (!fs.existsSync(trashDir)) return 0;
    let removed = 0;
    for (const name of fs.readdirSync(trashDir)) {
      if (name.startsWith('.')) continue;
      fs.rmSync(path.join(trashDir, name), { recursive: true, force: true });
      removed++;
    }
    this.saveTrashManifest({});
    return removed;
  }
}

export const defaultMatrixelFileGuard = new MatrixelFileGuard();

export function isAbsolutePathLockedForAi(absCandidate: string): boolean {
  try {
    const root = defaultMatrixelFileGuard.getHomeRoot();
    const resolved = path.resolve(absCandidate);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      return false;
    }
    const rel = resolved === root ? '' : path.relative(root, resolved).replace(/\\/g, '/');
    return defaultMatrixelFileGuard.getEffectiveAccess(rel).aiAccess === 'locked';
  } catch {
    return false;
  }
}
