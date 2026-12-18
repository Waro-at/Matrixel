import { osAutoBackupEngine } from './OsAutoBackupEngine.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultMatrixelFileGuard } from '../core/MatrixelFileGuard.ts';
import { osBenutzerEngine } from './OsBenutzerEngine.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';

export interface OsHousekeepingKonfiguration {
  intervallMinuten: number;
  mediaCacheMaxMb: number;
  vorschaubilderCacheMaxMb: number;
  logsMaxMb: number;
  papierkorbAufbewahrungTage: number;
  verwaisteTmpAlterMinuten: number;
}

export interface OsHousekeepingBericht {
  ausgefuehrtAm: number;
  dauerMs: number;
  mediaCacheBelegtMb: number;
  mediaCacheBereinigtDateien: number;
  mediaCacheBereinigtMb: number;
  vorschaubilderBelegtMb: number;
  vorschaubilderBereinigtDateien: number;
  papierkorbAbgelaufenEntfernt: number;
  verwaisteTmpEntfernt: number;
  logsRotiert: number;
  altesTmpRamBereinigt: boolean;
}

const STANDARD_KONFIG: OsHousekeepingKonfiguration = {
  intervallMinuten: 60,
  mediaCacheMaxMb: 4096, // 4 GB LRU-Deckel auf SSD
  vorschaubilderCacheMaxMb: 512, // 512 MB LRU-Deckel fuer Thumbnails
  logsMaxMb: 50, // 50 MB Deckel fuer rotierende OS-Logs
  papierkorbAufbewahrungTage: 30, // 30 Tage Auto-Papierkorb
  verwaisteTmpAlterMinuten: 30, // Abgebrochene .tmp-Artefakte > 30 Min.
};

function istTemporaeresArtefakt(dateiName: string): boolean {
  return dateiName.includes('.tmp.') || dateiName.endsWith('.tmp');
}

/**
 * 24/7-Selbstreinigungs-Waechter fuer monatelangen Linux-Dauerbetrieb ohne Wartungseingriff.
 * - LRU-Bereinigung fuer Medien-Transcodes & Vorschaubilder in ~/.cache/matrixel/
 * - Automatische 30-Tage-Papierkorb-Entleerung
 * - Bereinigung verwaister .tmp-Dateien & alter /tmp/mx-media-cache-Reste
 * - Automatische Log-Rotation
 */
export class OsHousekeepingDaemon {
  private dienstAktiv = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private letzterBericht: OsHousekeepingBericht | null = null;

  private holeKonfigPfad(): string {
    return path.join(osPfadArchitektur.holeSystemDatenOrdner(), 'housekeeping-config.json');
  }

  public ladeKonfiguration(): OsHousekeepingKonfiguration {
    const roh = osPfadArchitektur.leseJsonSicher<Partial<OsHousekeepingKonfiguration>>(
      this.holeKonfigPfad()
    );
    if (!roh || typeof roh !== 'object') {
      return { ...STANDARD_KONFIG };
    }
    return {
      intervallMinuten: Math.max(
        5,
        Math.min(1440, Number(roh.intervallMinuten) || STANDARD_KONFIG.intervallMinuten)
      ),
      mediaCacheMaxMb: Math.max(
        256,
        Math.min(65536, Number(roh.mediaCacheMaxMb) || STANDARD_KONFIG.mediaCacheMaxMb)
      ),
      vorschaubilderCacheMaxMb: Math.max(
        64,
        Math.min(8192, Number(roh.vorschaubilderCacheMaxMb) || STANDARD_KONFIG.vorschaubilderCacheMaxMb)
      ),
      logsMaxMb: Math.max(10, Math.min(1024, Number(roh.logsMaxMb) || STANDARD_KONFIG.logsMaxMb)),
      papierkorbAufbewahrungTage: Math.max(
        1,
        Math.min(365, Number(roh.papierkorbAufbewahrungTage) || STANDARD_KONFIG.papierkorbAufbewahrungTage)
      ),
      verwaisteTmpAlterMinuten: Math.max(
        5,
        Math.min(1440, Number(roh.verwaisteTmpAlterMinuten) || STANDARD_KONFIG.verwaisteTmpAlterMinuten)
      ),
    };
  }

  public speichereKonfiguration(
    teil: Partial<OsHousekeepingKonfiguration>
  ): OsHousekeepingKonfiguration {
    const zusammen = {
      ...this.ladeKonfiguration(),
      ...teil,
    };
    osPfadArchitektur.schreibeJsonAtomar(this.holeKonfigPfad(), zusammen, 0o600);
    const bereinigt = this.ladeKonfiguration();
    if (this.dienstAktiv) {
      this.starteIntervallNeu(bereinigt.intervallMinuten);
    }
    return bereinigt;
  }

  public starteDienst(): void {
    if (this.dienstAktiv) return;
    this.dienstAktiv = true;
    osPfadArchitektur.holeMedienTranscodeCacheOrdner();
    osPfadArchitektur.holeThumbnailCacheOrdner();
    osPfadArchitektur.holeLogOrdner();

    const konfig = this.ladeKonfiguration();
    const initial = setTimeout(() => {
      this.fuehreWartungslaufAus();
    }, 8_000);
    initial.unref?.();

    this.starteIntervallNeu(konfig.intervallMinuten);
  }

  private starteIntervallNeu(minuten: number): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
    this.timer = setInterval(() => {
      this.fuehreWartungslaufAus();
    }, minuten * 60 * 1000);
    this.timer.unref?.();
  }

  private bereinigeOrdnerNachLru(
    ordner: string,
    maxBytes: number,
    verwaistTmpAlterMs: number
  ): {
    verbleibendBytes: number;
    geloeschteDateien: number;
    geloeschteBytes: number;
    tmpEntfernt: number;
  } {
    if (!fs.existsSync(ordner)) {
      return { verbleibendBytes: 0, geloeschteDateien: 0, geloeschteBytes: 0, tmpEntfernt: 0 };
    }

    const jetzt = Date.now();
    let tmpEntfernt = 0;
    const dateien: Array<{ pfad: string; groesse: number; mtimeMs: number }> = [];

    for (const eintrag of fs.readdirSync(ordner, { withFileTypes: true })) {
      if (!eintrag.isFile()) continue;
      const vollPfad = path.join(ordner, eintrag.name);
      try {
        const stat = fs.statSync(vollPfad);
        if (istTemporaeresArtefakt(eintrag.name) && jetzt - stat.mtimeMs >= verwaistTmpAlterMs) {
          fs.rmSync(vollPfad, { force: true });
          tmpEntfernt += 1;
          continue;
        }
        if (!istTemporaeresArtefakt(eintrag.name)) {
          dateien.push({ pfad: vollPfad, groesse: stat.size, mtimeMs: stat.mtimeMs });
        }
      } catch {
        // Ignoriere parallel verschobene Datei
      }
    }

    let gesamtBytes = dateien.reduce((sum, d) => sum + d.groesse, 0);
    let geloeschteDateien = 0;
    let geloeschteBytes = 0;

    if (gesamtBytes > maxBytes) {
      dateien.sort((a, b) => a.mtimeMs - b.mtimeMs);
      const zielSchwelle = Math.floor(maxBytes * 0.85);
      for (const d of dateien) {
        if (gesamtBytes <= zielSchwelle) break;
        try {
          fs.rmSync(d.pfad, { force: true });
          gesamtBytes -= d.groesse;
          geloeschteBytes += d.groesse;
          geloeschteDateien += 1;
        } catch {
          // Ignoriere
        }
      }
    }

    return {
      verbleibendBytes: Math.max(0, gesamtBytes),
      geloeschteDateien,
      geloeschteBytes,
      tmpEntfernt,
    };
  }

  private bereinigeVerwaisteZustandsTmpDateien(verwaistAlterMs: number): number {
    const jetzt = Date.now();
    let entfernt = 0;
    const suchOrdner: string[] = [
      osPfadArchitektur.holeSystemDatenOrdner(),
      osPfadArchitektur.holeSystemStoreOrdner(),
      osPfadArchitektur.holeSystemCacheOrdner(),
    ];

    const basisHeimat = osBenutzerEngine.holeBasisHeimatPfad();
    suchOrdner.push(path.join(basisHeimat, 'Gemeinsam', '.os-state'));
    const usersWurzel = path.join(basisHeimat, 'users');
    if (fs.existsSync(usersWurzel)) {
      try {
        for (const uid of fs.readdirSync(usersWurzel)) {
          if (!uid.startsWith('.')) {
            suchOrdner.push(path.join(usersWurzel, uid, '.os-state'));
          }
        }
      } catch {
        // Ignoriere
      }
    }

    for (const ordner of suchOrdner) {
      if (!fs.existsSync(ordner)) continue;
      try {
        for (const name of fs.readdirSync(ordner)) {
          if (!istTemporaeresArtefakt(name)) continue;
          const voll = path.join(ordner, name);
          const stat = fs.statSync(voll);
          if (stat.isFile() && jetzt - stat.mtimeMs >= verwaistAlterMs) {
            fs.rmSync(voll, { force: true });
            entfernt += 1;
          }
        }
      } catch {
        // Ignoriere
      }
    }
    return entfernt;
  }

  private rotiereLogOrdner(maxBytes: number): number {
    const logOrdner = osPfadArchitektur.holeLogOrdner();
    if (!fs.existsSync(logOrdner)) return 0;

    let rotiert = 0;
    const einzelLimit = Math.max(2 * 1024 * 1024, Math.floor(maxBytes / 4));

    try {
      for (const name of fs.readdirSync(logOrdner)) {
        if (name.endsWith('.old')) continue;
        const voll = path.join(logOrdner, name);
        const stat = fs.statSync(voll);
        if (stat.isFile() && stat.size > einzelLimit) {
          const altPfad = `${voll}.old`;
          fs.rmSync(altPfad, { force: true });
          fs.renameSync(voll, altPfad);
          rotiert += 1;
        }
      }
    } catch {
      // Ignoriere
    }
    return rotiert;
  }

  private entferneAltlastTmpMediaCache(): boolean {
    const altTmp = path.join(os.tmpdir(), 'mx-media-cache');
    if (!fs.existsSync(altTmp)) return false;
    try {
      fs.rmSync(altTmp, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  }

  public fuehreWartungslaufAus(): OsHousekeepingBericht {
    const start = Date.now();
    const konfig = this.ladeKonfiguration();
    const tmpAlterMs = konfig.verwaisteTmpAlterMinuten * 60 * 1000;

    const altesTmpRamBereinigt = this.entferneAltlastTmpMediaCache();

    const mediaLru = this.bereinigeOrdnerNachLru(
      osPfadArchitektur.holeMedienTranscodeCacheOrdner(),
      konfig.mediaCacheMaxMb * 1024 * 1024,
      tmpAlterMs
    );

    const vorschauLru = this.bereinigeOrdnerNachLru(
      osPfadArchitektur.holeThumbnailCacheOrdner(),
      konfig.vorschaubilderCacheMaxMb * 1024 * 1024,
      tmpAlterMs
    );

    const zustandsTmp = this.bereinigeVerwaisteZustandsTmpDateien(tmpAlterMs);
    const logsRotiert = this.rotiereLogOrdner(konfig.logsMaxMb * 1024 * 1024);

    const papierkorbAbgelaufenEntfernt = defaultMatrixelFileGuard.bereinigeAbgelaufenePapierkoerbe(
      konfig.papierkorbAufbewahrungTage * 24 * 60 * 60 * 1000
    );

    const bericht: OsHousekeepingBericht = {
      ausgefuehrtAm: Date.now(),
      dauerMs: Date.now() - start,
      mediaCacheBelegtMb: Math.round((mediaLru.verbleibendBytes / 1024 / 1024) * 100) / 100,
      mediaCacheBereinigtDateien: mediaLru.geloeschteDateien,
      mediaCacheBereinigtMb: Math.round((mediaLru.geloeschteBytes / 1024 / 1024) * 100) / 100,
      vorschaubilderBelegtMb: Math.round((vorschauLru.verbleibendBytes / 1024 / 1024) * 100) / 100,
      vorschaubilderBereinigtDateien: vorschauLru.geloeschteDateien,
      papierkorbAbgelaufenEntfernt,
      verwaisteTmpEntfernt: mediaLru.tmpEntfernt + vorschauLru.tmpEntfernt + zustandsTmp,
      logsRotiert,
      altesTmpRamBereinigt,
    };

    this.letzterBericht = bericht;
    void osAutoBackupEngine.sichereFallsHeuteNochNicht();
    return bericht;
  }

  public gibStatus() {
    return {
      ok: true,
      dienstAktiv: this.dienstAktiv,
      pfade: {
        mediaCache: osPfadArchitektur.holeMedienTranscodeCacheOrdner(),
        vorschaubilderCache: osPfadArchitektur.holeThumbnailCacheOrdner(),
        logs: osPfadArchitektur.holeLogOrdner(),
      },
      konfiguration: this.ladeKonfiguration(),
      letzterBericht: this.letzterBericht,
      autoBackup: osAutoBackupEngine.gibStatus(),
    };
  }
}

export const osHousekeepingDaemon = new OsHousekeepingDaemon();
