import fs from 'fs';
import os from 'os';
import path from 'path';
import { osBenutzerEngine } from '../os/OsBenutzerEngine.ts';
import { osPfadArchitektur } from '../os/OsPfadArchitektur.ts';
import { osTrashEngine } from '../os/OsTrashEngine.ts';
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
  writable?: boolean;
  executable?: boolean;
}

const LEGACY_CONFIG_DIR = path.join(os.homedir(), '.config', 'matrixel');
const LEGACY_LOCKS_FILE = path.join(LEGACY_CONFIG_DIR, 'file-locks.json');
const CORE_ROOM_NAMES = new Set([
  'Dokumente',
  'Atelier',
  'Privat',
  'Papierkorb',
  'Gemeinsam',
  'Apps',
  'Wechselmedien',
]);

const ROOM_NAME_TO_ID: Record<string, RoomId> = {
  Dokumente: 'dokumente',
  Atelier: 'atelier',
  Privat: 'privat',
  Papierkorb: 'papierkorb',
};

export class MatrixelFileGuard {
  private migrierteLockBenutzer = new Set<string>();

  private holeEffektiveUserId(userId?: string): string {
    if (userId && userId.trim()) {
      return osPfadArchitektur.bereinigeKennung(userId, 'walter');
    }
    return osBenutzerEngine.holeUebersicht().aktiverBenutzerId;
  }

  private holeBenutzerLockDatei(userId?: string): string {
    const uid = this.holeEffektiveUserId(userId);
    const stateDir = osBenutzerEngine.holeBenutzerStateOrdner(uid);
    const lockDatei = path.join(stateDir, 'file-locks.json');

    if (!this.migrierteLockBenutzer.has(uid)) {
      this.migrierteLockBenutzer.add(uid);
      if (!fs.existsSync(lockDatei) && fs.existsSync(LEGACY_LOCKS_FILE)) {
        const standardUid = osBenutzerEngine.holeStandardBenutzer().id;
        if (uid === standardUid) {
          try {
            const alt = JSON.parse(fs.readFileSync(LEGACY_LOCKS_FILE, 'utf-8'));
            if (alt && typeof alt === 'object') {
              osPfadArchitektur.schreibeJsonAtomar(lockDatei, alt, 0o600);
            }
          } catch {
            // Ignoriere korrupte Altdatei
          }
        }
      }
    }
    return lockDatei;
  }

  private loadItemLocks(userId?: string): Record<string, FolderAiAccess> {
    return (
      osPfadArchitektur.leseJsonSicher<Record<string, FolderAiAccess>>(
        this.holeBenutzerLockDatei(userId)
      ) || {}
    );
  }

  private saveItemLocks(locks: Record<string, FolderAiAccess>, userId?: string): void {
    osPfadArchitektur.schreibeJsonAtomar(this.holeBenutzerLockDatei(userId), locks, 0o600);
  }

  public getHomeRoot(userId?: string): string {
    const uid = this.holeEffektiveUserId(userId);
    const home = osBenutzerEngine.sichereLinuxOrdnerFuerBenutzer(uid);
    osPfadArchitektur.sichereOrdner(path.join(home, 'Wechselmedien'), 0o700);
    return home;
  }

  public resolveInsideHome(
    relPath: string = '',
    userId?: string
  ): { root: string; absPath: string; cleanRel: string } {
    const root = this.getHomeRoot(userId);
    const cleaned = (relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const absPath = path.resolve(root, cleaned);
    if (absPath !== root && !absPath.startsWith(root + path.sep)) {
      throw new Error('Zugriff außerhalb des Matrixel-Heimatordners verweigert.');
    }
    const cleanRel = absPath === root ? '' : path.relative(root, absPath).replace(/\\/g, '/');
    return { root, absPath, cleanRel };
  }

  public getEffectiveAccess(
    cleanRel: string,
    userId?: string
  ): {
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

    const itemLocks = this.loadItemLocks(userId);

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

    if (itemLocks[cleanRel]) {
      return { aiAccess: itemLocks[cleanRel], fixedLock: false, inheritedLock: false };
    }

    if (parts.length === 1 && ROOM_NAME_TO_ID[topName]) {
      const rid = ROOM_NAME_TO_ID[topName];
      return { aiAccess: st.roomLocks[rid], fixedLock: false, inheritedLock: false };
    }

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

  public cycleAccess(
    cleanRel: string,
    userId?: string
  ): {
    aiAccess: FolderAiAccess;
    notice?: string;
  } {
    if (!cleanRel) {
      return { aiAccess: 'read-write' };
    }
    const current = this.getEffectiveAccess(cleanRel, userId);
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

    const order: FolderAiAccess[] = ['read-write', 'locked', 'read-only'];
    const next = order[(order.indexOf(current.aiAccess) + 1) % order.length];

    if (ROOM_NAME_TO_ID[cleanRel]) {
      const rid = ROOM_NAME_TO_ID[cleanRel];
      const wsFile = path.join(LEGACY_CONFIG_DIR, 'workspace.json');
      const st = loadServerWorkspaceState();
      st.roomLocks[rid] = next;
      st.roomLocks.privat = 'locked';
      osPfadArchitektur.schreibeJsonAtomar(wsFile, st, 0o600);
      return { aiAccess: next };
    }

    const locks = this.loadItemLocks(userId);
    locks[cleanRel] = next;
    this.saveItemLocks(locks, userId);
    return { aiAccess: next };
  }


  public setHumanPermissions(
    relPath: string,
    patch: { writable?: boolean; executable?: boolean; aiAccess?: FolderAiAccess },
    userId?: string
  ): { notice: string } {
    const uid = this.holeEffektiveUserId(userId);
    const { absPath, cleanRel } = this.resolveInsideHome(relPath, uid);
    if (!cleanRel || !fs.existsSync(absPath)) {
      throw new Error('Eintrag wurde nicht gefunden.');
    }
    const st = fs.statSync(absPath);
    const isDir = st.isDirectory();
    let mode = st.mode & 0o777;

    if (typeof patch.writable === 'boolean') {
      if (['Papierkorb', 'Apps'].includes(cleanRel)) {
        throw new Error('System-Ordner behält seinen Standardschutz.');
      }
      if (patch.writable) {
        mode |= 0o200;
      } else {
        mode &= ~0o222;
        if (isDir) mode |= 0o500; // Ordner bleibt betretbar, aber schreibgeschützt
      }
    }

    if (!isDir && typeof patch.executable === 'boolean') {
      if (patch.executable) {
        mode |= 0o100;
      } else {
        mode &= ~0o111;
      }
    }

    fs.chmodSync(absPath, mode);

    if (patch.aiAccess) {
      const curr = this.getEffectiveAccess(cleanRel, uid);
      if (!curr.fixedLock && !curr.inheritedLock) {
        if (ROOM_NAME_TO_ID[cleanRel]) {
          const rid = ROOM_NAME_TO_ID[cleanRel];
          const wsFile = path.join(LEGACY_CONFIG_DIR, 'workspace.json');
          const ws = loadServerWorkspaceState();
          ws.roomLocks[rid] = patch.aiAccess;
          ws.roomLocks.privat = 'locked';
          osPfadArchitektur.schreibeJsonAtomar(wsFile, ws, 0o600);
        } else {
          const locks = this.loadItemLocks(uid);
          locks[cleanRel] = patch.aiAccess;
          this.saveItemLocks(locks, uid);
        }
      }
    }

    return { notice: '🛡️ Schutz & Rechte aktualisiert.' };
  }

  public listDirectory(relDir: string = '', userId?: string) {
    const uid = this.holeEffektiveUserId(userId);
    const { root, absPath, cleanRel } = this.resolveInsideHome(relDir, uid);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory()) {
      throw new Error('Ordner existiert nicht.');
    }

    const inTrashRoot = cleanRel === 'Papierkorb';
    const trashManifest = inTrashRoot ? osTrashEngine.ladeManifest(uid) : {};
    const rawEntries = fs
      .readdirSync(absPath, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.'));

    const entries: FileEntrySnapshot[] = [];
    for (const ent of rawEntries) {
      const entryRel = cleanRel ? `${cleanRel}/${ent.name}` : ent.name;
      const full = path.join(absPath, ent.name);
      let isDir = ent.isDirectory();
      let sizeBytes = 0;
      let mtimeMs = 0;
      let writable = true;
      let executable = false;
      try {
        const st = fs.statSync(full);
        isDir = st.isDirectory();
        sizeBytes = isDir ? 0 : st.size;
        mtimeMs = st.mtimeMs;
        writable = (st.mode & 0o200) !== 0;
        executable = !isDir && (st.mode & 0o100) !== 0;
      } catch {
        // Toter Symlink (z. B. abgezogener USB-Stick in Wechselmedien) -> sauber ausblenden/aufraeumen
        if (cleanRel === 'Wechselmedien') {
          try { fs.unlinkSync(full); } catch {}
          continue;
        }
      }
      const acc = this.getEffectiveAccess(entryRel, uid);
      entries.push({
        name: ent.name,
        relPath: entryRel,
        isDir,
        sizeBytes,
        mtimeMs,
        ext: isDir ? '' : path.extname(ent.name).toLowerCase(),
        aiAccess: acc.aiAccess,
        fixedLock: acc.fixedLock,
        inheritedLock: acc.inheritedLock,
        trashOrigin: inTrashRoot ? trashManifest[ent.name]?.originalRelPath : undefined,
        writable,
        executable,
      });
    }

    const coreOrder = ['Dokumente', 'Atelier', 'Gemeinsam', 'Wechselmedien', 'Apps', 'Privat', 'Papierkorb'];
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

    const trashStats = osTrashEngine.listePapierkorb(uid);
    const ws = loadServerWorkspaceState();
    return {
      ok: true,
      activeUserId: uid,
      homePathInput: ws.homePathInput,
      resolvedHomePath: root,
      defaultPolicy: ws.defaultPolicy,
      currentRelDir: cleanRel,
      dirAccess: this.getEffectiveAccess(cleanRel, uid),
      trashCount: trashStats.count,
      entries,
    };
  }

  public moveToTrash(
    relPath: string,
    userId?: string
  ): { trashRelPath: string; originalRelPath: string } {
    const uid = this.holeEffektiveUserId(userId);
    const { absPath, cleanRel } = this.resolveInsideHome(relPath, uid);
    if (!cleanRel || CORE_ROOM_NAMES.has(cleanRel)) {
      throw new Error('Die Grund-Zimmer des Heimatordners können nicht gelöscht werden.');
    }
    if (!fs.existsSync(absPath)) {
      throw new Error('Datei oder Ordner nicht gefunden.');
    }
    const erg = osTrashEngine.verschiebePfadInPapierkorb(absPath, cleanRel, uid);
    return { trashRelPath: erg.trashRelPath, originalRelPath: erg.originalRelPath };
  }

  public restoreFromTrash(trashRelPath: string, userId?: string): { restoredRelPath: string } {
    const uid = this.holeEffektiveUserId(userId);
    const { cleanRel } = this.resolveInsideHome(trashRelPath, uid);
    if (!cleanRel.startsWith('Papierkorb/')) {
      throw new Error('Element liegt nicht im Papierkorb.');
    }
    const erg = osTrashEngine.stellePfadWiederHer(
      path.basename(cleanRel),
      (zielRel) => this.resolveInsideHome(zielRel, uid),
      uid
    );
    return { restoredRelPath: erg.restoredRelPath };
  }

  public bereinigeAbgelaufenePapierkoerbe(
    maxAlterMs: number = 30 * 24 * 60 * 60 * 1000
  ): number {
    return osTrashEngine.bereinigeAbgelaufeneAlleBenutzer(maxAlterMs);
  }

  public emptyTrash(userId?: string): number {
    return osTrashEngine.leerePapierkorb(this.holeEffektiveUserId(userId));
  }
}

export const defaultMatrixelFileGuard = new MatrixelFileGuard();

export function isAbsolutePathLockedForAi(absCandidate: string): boolean {
  try {
    const resolved = path.resolve(absCandidate);
    const basis = osBenutzerEngine.holeBasisHeimatPfad();
    if (resolved !== basis && !resolved.startsWith(basis + path.sep)) {
      return false;
    }
    const relZuBasis = path.relative(basis, resolved).replace(/\\/g, '/');
    const teile = relZuBasis.split('/').filter(Boolean);

    // Prüfe jeden isolierten Benutzer-Raum users/<uid>/...
    if (teile[0] === 'users' && teile[1]) {
      const uid = teile[1];
      const userRel = teile.slice(2).join('/');
      if (teile[2] === 'Privat') return true;
      return defaultMatrixelFileGuard.getEffectiveAccess(userRel, uid).aiAccess === 'locked';
    }

    if (teile[0] === 'Privat') return true;
    const activeRoot = defaultMatrixelFileGuard.getHomeRoot();
    if (resolved === activeRoot || resolved.startsWith(activeRoot + path.sep)) {
      const rel = resolved === activeRoot ? '' : path.relative(activeRoot, resolved).replace(/\\/g, '/');
      return defaultMatrixelFileGuard.getEffectiveAccess(rel).aiAccess === 'locked';
    }
    return false;
  } catch {
    return false;
  }
}
