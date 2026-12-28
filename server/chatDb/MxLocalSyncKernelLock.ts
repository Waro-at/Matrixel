import { loadMxCoreAddon } from '../sync/MxCoreAddonLoader';

export interface ForeignSyncLeaderState {
  active: boolean;
  holder: string;
}

/**
 * Node-Bruecke auf das POSIX-Kernel-flock (MxSyncFileLock in libmx_core).
 * Stellt sicher, dass pro Maschine/SQLite-Datei niemals Node-Server und
 * matrixel-native gleichzeitig Hintergrund-Sync fahren.
 */
export class MxLocalSyncKernelLock {
  public static checkForeignLeader(dbPath: string): ForeignSyncLeaderState {
    if (!dbPath) return { active: false, holder: '' };
    try {
      const addon = loadMxCoreAddon();
      if (!addon || typeof addon.syncIsForeignLeaderActive !== 'function') {
        return { active: false, holder: '' };
      }
      const parsed = JSON.parse(addon.syncIsForeignLeaderActive(dbPath)) as {
        ok?: boolean;
        active?: boolean;
        holder?: string;
      };
      return {
        active: Boolean(parsed?.ok && parsed?.active),
        holder: String(parsed?.holder || ''),
      };
    } catch {
      return { active: false, holder: '' };
    }
  }

  public static tryAcquireRunLock(
    dbPath: string,
    ownerTag = 'matrixel-node-run'
  ): { acquired: boolean; holder: string } {
    if (!dbPath) return { acquired: true, holder: '' };
    try {
      const addon = loadMxCoreAddon();
      if (!addon || typeof addon.syncTryAcquireRunLock !== 'function') {
        return { acquired: true, holder: '' };
      }
      const res = JSON.parse(addon.syncTryAcquireRunLock(dbPath, ownerTag)) as {
        acquired?: boolean;
        holder?: string;
      };
      return {
        acquired: Boolean(res?.acquired),
        holder: String(res?.holder || ''),
      };
    } catch {
      return { acquired: true, holder: '' };
    }
  }

  public static releaseRunLock(dbPath: string): void {
    if (!dbPath) return;
    try {
      const addon = loadMxCoreAddon();
      if (addon && typeof addon.syncReleaseRunLock === 'function') {
        addon.syncReleaseRunLock(dbPath);
      }
    } catch {
      // Kernel-FD wird bei Prozessende ohnehin geschlossen
    }
  }
}
