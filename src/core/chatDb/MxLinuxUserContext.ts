import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type MxVaultScope = 'personal' | 'guest';

export interface LinuxUserPaths {
  uid: number;
  gid: number;
  username: string;
  homeDir: string;
  xdgDataDir: string;
  xdgConfigDir: string;
  xdgCacheDir: string;
  xdgRuntimeDir: string;
  personalDbPath: string;
  guestDbPath: string;
  personalMediaDir: string;
}

/**
 * 100 % Linux-User-konforme Pfadauflösung nach POSIX (os.userInfo / getuid) & XDG Base Directory Specification.
 * Einziger Chat-Tresor pro Linux-Benutzer: matrixel-chats.sqlite (keine Schatten-family.sqlite).
 */
export class MxLinuxUserContext {
  public static resolve(): LinuxUserPaths {
    const info = os.userInfo();
    const uid = typeof process.getuid === 'function' ? process.getuid() : info.uid;
    const gid = typeof process.getgid === 'function' ? process.getgid() : info.gid;
    const homeDir = info.homedir || os.homedir();
    const username = info.username || path.basename(homeDir) || `uid-${uid}`;

    const xdgDataBase = process.env.XDG_DATA_HOME || path.join(homeDir, '.local', 'share');
    const xdgConfigBase = process.env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
    const xdgCacheBase = process.env.XDG_CACHE_HOME || path.join(homeDir, '.cache');
    const xdgRuntimeBase =
      process.env.XDG_RUNTIME_DIR ||
      (fs.existsSync(`/run/user/${uid}`) ? `/run/user/${uid}` : path.join(os.tmpdir(), `matrixel-run-${uid}`));

    const xdgDataDir = path.join(xdgDataBase, 'matrixel');
    const xdgConfigDir = path.join(xdgConfigBase, 'matrixel');
    const xdgCacheDir = path.join(xdgCacheBase, 'matrixel');
    const xdgRuntimeDir = path.join(xdgRuntimeBase, 'matrixel');
    const personalMediaDir = path.join(xdgDataDir, 'media', 'personal');

    for (const dir of [xdgDataDir, xdgConfigDir, xdgCacheDir, xdgRuntimeDir, personalMediaDir]) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      try { fs.chmodSync(dir, 0o700); } catch {}
    }

    return {
      uid,
      gid,
      username,
      homeDir,
      xdgDataDir,
      xdgConfigDir,
      xdgCacheDir,
      xdgRuntimeDir,
      personalDbPath: path.join(xdgDataDir, 'matrixel-chats-web.sqlite'),
      guestDbPath: path.join(xdgRuntimeDir, 'matrixel-chats-web-guest.sqlite'),
      personalMediaDir,
    };
  }

  public static isGuestLinuxUser(username = MxLinuxUserContext.resolve().username): boolean {
    const lower = username.toLowerCase();
    return lower === 'guest' || lower === 'gast' || lower.startsWith('guest-');
  }

  public static dbPathForScope(scope: MxVaultScope = 'personal'): string {
    const p = MxLinuxUserContext.resolve();
    if (scope === 'guest' || MxLinuxUserContext.isGuestLinuxUser(p.username)) return p.guestDbPath;
    return p.personalDbPath;
  }

  public static mediaDirForScope(scope: MxVaultScope = 'personal'): string {
    const p = MxLinuxUserContext.resolve();
    if (scope === 'guest' || MxLinuxUserContext.isGuestLinuxUser(p.username)) {
      const guestMedia = path.join(p.xdgRuntimeDir, 'media');
      fs.mkdirSync(guestMedia, { recursive: true, mode: 0o700 });
      return guestMedia;
    }
    return p.personalMediaDir;
  }
}
