import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Zentrale Linux-XDG- & Heimat-Pfadarchitektur fuer Matrixel-OS im Dauerbetrieb.
 * Trennt Systemdaten (~/.local/share/matrixel), selbstreinigende Caches (~/.cache/matrixel)
 * und Benutzerraeume (~/Matrixel-Heimat/users/<id>/.os-state) strikt vom Chromium-Profil.
 */
export class OsPfadArchitektur {
  public holeSystemDatenOrdner(): string {
    const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    const ziel = path.join(xdgData, 'matrixel', 'system');
    this.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public holeSystemStoreOrdner(): string {
    const ziel = path.join(this.holeSystemDatenOrdner(), 'store');
    this.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public holeSystemCacheOrdner(): string {
    const xdgCache = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
    const ziel = path.join(xdgCache, 'matrixel');
    this.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public holeMedienTranscodeCacheOrdner(): string {
    const ziel = path.join(this.holeSystemCacheOrdner(), 'media-transcode');
    this.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public holeThumbnailCacheOrdner(): string {
    const ziel = path.join(this.holeSystemCacheOrdner(), 'thumbnails');
    this.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public holeLogOrdner(): string {
    const ziel = path.join(this.holeSystemCacheOrdner(), 'logs');
    this.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public holeLegacyConfigOrdner(): string {
    return path.join(os.homedir(), '.config', 'matrixel');
  }

  public sichereOrdner(zielPfad: string, modus = 0o700): void {
    fs.mkdirSync(zielPfad, { recursive: true, mode: modus });
    try {
      fs.chmodSync(zielPfad, modus);
    } catch {
      // Dateisysteme ohne POSIX-chmod tolerieren
    }
  }

  public bereinigeKennung(roh: string, fallback = 'default'): string {
    const sauber = String(roh || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .replace(/^\.+/, '')
      .slice(0, 64);
    return sauber || fallback;
  }

  /**
   * Absturzsicheres atomares Schreiben (tmp -> fsync -> .bak -> rename).
   * Verhindert halbgeschriebene JSON-Dateien selbst bei hartem Stromausfall.
   */
  public schreibeJsonAtomar(zielPfad: string, daten: unknown, dateiModus = 0o600): number {
    const ordner = path.dirname(zielPfad);
    this.sichereOrdner(ordner, 0o700);

    const kompakt = JSON.stringify(daten);
    const text = kompakt.length <= 32_768 ? JSON.stringify(daten, null, 2) : kompakt;
    const buffer = Buffer.from(text, 'utf-8');
    const tmpPfad = `${zielPfad}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;

    const fd = fs.openSync(tmpPfad, 'w', dateiModus);
    try {
      fs.writeSync(fd, buffer, 0, buffer.length, 0);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }

    if (fs.existsSync(zielPfad)) {
      try {
        fs.copyFileSync(zielPfad, `${zielPfad}.bak`);
      } catch {
        // Backup-Fehler blockiert nicht den atomaren Hauptschreibvorgang
      }
    }

    fs.renameSync(tmpPfad, zielPfad);
    return buffer.byteLength;
  }

  /**
   * Liest JSON mit automatischer Selbstheilung ueber .bak-Datei falls korrupt.
   */
  public leseJsonSicher<T>(zielPfad: string): T | null {
    for (const kandidat of [zielPfad, `${zielPfad}.bak`]) {
      try {
        if (!fs.existsSync(kandidat)) continue;
        const roh = fs.readFileSync(kandidat, 'utf-8');
        if (!roh.trim()) continue;
        return JSON.parse(roh) as T;
      } catch {
        // Versuche naechsten Kandidaten (.bak)
      }
    }
    return null;
  }
}

export const osPfadArchitektur = new OsPfadArchitektur();
