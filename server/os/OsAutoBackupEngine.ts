import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { APP_VERSION } from '../../src/version.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';

const execFileAsync = promisify(execFile);

export interface OsAutoBackupEintrag {
  fileName: string;
  sizeMb: number;
  createdAt: number;
  sha256: string;
}

export interface OsAutoBackupStatus {
  ordner: string;
  freierSpeicherMb: number;
  letztesBackupAm: number | null;
  anzahlBackups: number;
  uebersprungenGrund: string | null;
  backups: OsAutoBackupEintrag[];
}

/**
 * Stiller 7-Tage-Hintergrund-Sicherungsdienst mit SSD-Platzwächter.
 * Sichert automatisch 1x pro Kalendertag alle Datenbanken, Benutzer-Zustände (.os-state)
 * und Heimat-Dokumente nach ~/Matrixel-Tresor/Auto-Backups/ und rotiert ältere Stände.
 */
export class OsAutoBackupEngine {
  private laeuftGerade = false;
  private letzterUebersprungenGrund: string | null = null;
  private readonly minFreiMb = 1024; // Mindestens 1 GB freier SSD-Platz erforderlich
  private readonly maxTageAufbewahrung = 7;

  public holeBackupOrdner(): string {
    const ziel = path.join(os.homedir(), 'Matrixel-Tresor', 'Auto-Backups');
    osPfadArchitektur.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  public ermittleFreienSpeicherMb(): number {
    try {
      const st = fs.statfsSync(os.homedir());
      const bytes = Number(st.bavail) * Number(st.bsize);
      return Math.round(bytes / (1024 * 1024));
    } catch {
      return 99999;
    }
  }

  private tagesSchluesselHeute(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  public listeBackups(): OsAutoBackupEintrag[] {
    const ordner = this.holeBackupOrdner();
    const liste: OsAutoBackupEintrag[] = [];
    for (const ent of fs.readdirSync(ordner, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.startsWith('matrixel-auto-backup-') || !ent.name.endsWith('.tar.gz')) {
        continue;
      }
      const voll = path.join(ordner, ent.name);
      try {
        const st = fs.statSync(voll);
        const shaPfad = `${voll}.sha256`;
        const sha256 = fs.existsSync(shaPfad)
          ? fs.readFileSync(shaPfad, 'utf-8').trim().split(/\s+/)[0] || ''
          : '';
        liste.push({
          fileName: ent.name,
          sizeMb: Math.round((st.size / (1024 * 1024)) * 100) / 100,
          createdAt: st.mtimeMs,
          sha256,
        });
      } catch {
        // Ignoriere
      }
    }
    return liste.sort((a, b) => b.createdAt - a.createdAt);
  }

  private rotiereAlteBackups(): void {
    const alle = this.listeBackups();
    if (alle.length <= this.maxTageAufbewahrung) return;
    const ordner = this.holeBackupOrdner();
    for (const alt of alle.slice(this.maxTageAufbewahrung)) {
      const voll = path.join(ordner, alt.fileName);
      fs.rmSync(voll, { force: true });
      fs.rmSync(`${voll}.sha256`, { force: true });
    }
  }

  public async sichereFallsHeuteNochNicht(): Promise<boolean> {
    if (this.laeuftGerade) return false;
    const heute = this.tagesSchluesselHeute();
    const dateiName = `matrixel-auto-backup-${heute}.tar.gz`;
    const ordner = this.holeBackupOrdner();
    const zielPfad = path.join(ordner, dateiName);

    if (fs.existsSync(zielPfad)) {
      this.letzterUebersprungenGrund = null;
      return false;
    }

    const freiMb = this.ermittleFreienSpeicherMb();
    if (freiMb < this.minFreiMb) {
      this.letzterUebersprungenGrund = `SSD-Schutz aktiv: Nur ${freiMb} MB frei (< ${this.minFreiMb} MB)`;
      return false;
    }

    const home = os.homedir();
    const quellen = ['.local/share/matrixel', '.config/matrixel', 'Matrixel-Heimat'].filter((rel) =>
      fs.existsSync(path.join(home, rel))
    );
    if (quellen.length === 0) return false;

    this.laeuftGerade = true;
    const tmpPfad = `${zielPfad}.tmp.${process.pid}`;
    try {
      await execFileAsync(
        'tar',
        [
          '-czf',
          tmpPfad,
          '--exclude=*.tmp*',
          '--exclude=Papierkorb/*',
          '-C',
          home,
          ...quellen,
        ],
        { timeout: 180_000 }
      );

      const hash = crypto.createHash('sha256');
      const daten = fs.readFileSync(tmpPfad);
      hash.update(daten);
      const digest = hash.digest('hex');

      fs.renameSync(tmpPfad, zielPfad);
      fs.chmodSync(zielPfad, 0o600);
      fs.writeFileSync(`${zielPfad}.sha256`, `${digest}  ${dateiName}  # Matrixel v${APP_VERSION}\n`, {
        encoding: 'utf-8',
        mode: 0o600,
      });

      this.letzterUebersprungenGrund = null;
      this.rotiereAlteBackups();
      return true;
    } catch (err) {
      fs.rmSync(tmpPfad, { force: true });
      this.letzterUebersprungenGrund = err instanceof Error ? err.message : String(err);
      return false;
    } finally {
      this.laeuftGerade = false;
    }
  }

  public gibStatus(): OsAutoBackupStatus {
    const backups = this.listeBackups();
    return {
      ordner: this.holeBackupOrdner(),
      freierSpeicherMb: this.ermittleFreienSpeicherMb(),
      letztesBackupAm: backups[0]?.createdAt ?? null,
      anzahlBackups: backups.length,
      uebersprungenGrund: this.letzterUebersprungenGrund,
      backups,
    };
  }
}

export const osAutoBackupEngine = new OsAutoBackupEngine();
