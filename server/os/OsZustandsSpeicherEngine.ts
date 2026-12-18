import fs from 'node:fs';
import path from 'node:path';
import { osBenutzerEngine } from './OsBenutzerEngine.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';
import type { OsAnfrageKontext } from './OsSessionEngine.ts';

export type OsSpeicherBereich = 'user' | 'shared' | 'system';

export interface OsSpeicherDokument<T = unknown> {
  key: string;
  scope: OsSpeicherBereich;
  ownerId: string;
  updatedAt: number;
  revision: number;
  data: T;
}

/**
 * Persistente SSD-Dokumenten-Engine fuer Matrixel-OS.
 * Speichert Benutzer-, Haus- und Systemzustaende atomar ausserhalb des 5-MB-Browserlimits.
 */
export class OsZustandsSpeicherEngine {
  public istGueltigerBereich(wert: string): wert is OsSpeicherBereich {
    return wert === 'user' || wert === 'shared' || wert === 'system';
  }

  private loeseZielPfadUndRechteAuf(
    kontext: OsAnfrageKontext,
    bereich: OsSpeicherBereich,
    rohSchluessel: string,
    schreibend: boolean
  ): { ok: boolean; dateiPfad?: string; ownerId?: string; fehler?: string; status?: number } {
    const key = osPfadArchitektur.bereinigeKennung(rohSchluessel, '');
    if (!key) {
      return { ok: false, fehler: 'Ungueltiger Speicher-Schluessel.', status: 400 };
    }

    const rolle = kontext.benutzer.rolle;

    if (bereich === 'user') {
      const ordner = osBenutzerEngine.holeBenutzerStateOrdner(kontext.benutzer.id);
      return {
        ok: true,
        dateiPfad: path.join(ordner, `${key}.json`),
        ownerId: kontext.benutzer.id,
      };
    }

    if (bereich === 'shared') {
      if (schreibend && rolle === 'gast') {
        return {
          ok: false,
          fehler: 'Gaeste duerfen gemeinsame Haus-Daten nicht ueberschreiben.',
          status: 403,
        };
      }
      const ordner = osBenutzerEngine.holeGemeinsamStateOrdner();
      return {
        ok: true,
        dateiPfad: path.join(ordner, `${key}.json`),
        ownerId: 'gemeinsam',
      };
    }

    // bereich === 'system'
    if (schreibend && rolle !== 'admin' && rolle !== 'mitglied') {
      return {
        ok: false,
        fehler: 'Schreibzugriff auf System-Speicher erfordert Mitglieds- oder Admin-Rechte.',
        status: 403,
      };
    }
    const ordner = osPfadArchitektur.holeSystemStoreOrdner();
    return {
      ok: true,
      dateiPfad: path.join(ordner, `${key}.json`),
      ownerId: 'system',
    };
  }

  public leseDokument(
    kontext: OsAnfrageKontext,
    bereich: OsSpeicherBereich,
    rohSchluessel: string
  ): { ok: boolean; exists?: boolean; doc?: OsSpeicherDokument; fehler?: string; status?: number } {
    const ziel = this.loeseZielPfadUndRechteAuf(kontext, bereich, rohSchluessel, false);
    if (!ziel.ok || !ziel.dateiPfad) {
      return { ok: false, fehler: ziel.fehler, status: ziel.status };
    }

    const gelesen = osPfadArchitektur.leseJsonSicher<OsSpeicherDokument>(ziel.dateiPfad);
    if (!gelesen || typeof gelesen !== 'object' || !('data' in gelesen)) {
      return { ok: true, exists: false };
    }
    return { ok: true, exists: true, doc: gelesen };
  }

  public schreibeDokument(
    kontext: OsAnfrageKontext,
    bereich: OsSpeicherBereich,
    rohSchluessel: string,
    daten: unknown,
    clientUpdatedAt?: number
  ): {
    ok: boolean;
    updatedAt?: number;
    revision?: number;
    sizeBytes?: number;
    fehler?: string;
    status?: number;
  } {
    const ziel = this.loeseZielPfadUndRechteAuf(kontext, bereich, rohSchluessel, true);
    if (!ziel.ok || !ziel.dateiPfad || !ziel.ownerId) {
      return { ok: false, fehler: ziel.fehler, status: ziel.status };
    }

    const key = osPfadArchitektur.bereinigeKennung(rohSchluessel, 'doc');
    const alt = osPfadArchitektur.leseJsonSicher<OsSpeicherDokument>(ziel.dateiPfad);
    const naechsteRevision = (alt?.revision ?? 0) + 1;
    const jetzt = Date.now();
    const updatedAt =
      typeof clientUpdatedAt === 'number' && Number.isFinite(clientUpdatedAt) && clientUpdatedAt > 0
        ? clientUpdatedAt
        : jetzt;

    const dok: OsSpeicherDokument = {
      key,
      scope: bereich,
      ownerId: ziel.ownerId,
      updatedAt,
      revision: naechsteRevision,
      data: daten,
    };

    const dateiModus = bereich === 'shared' ? 0o660 : 0o600;
    const sizeBytes = osPfadArchitektur.schreibeJsonAtomar(ziel.dateiPfad, dok, dateiModus);
    return {
      ok: true,
      updatedAt,
      revision: naechsteRevision,
      sizeBytes,
    };
  }

  public loescheDokument(
    kontext: OsAnfrageKontext,
    bereich: OsSpeicherBereich,
    rohSchluessel: string
  ): { ok: boolean; fehler?: string; status?: number } {
    const ziel = this.loeseZielPfadUndRechteAuf(kontext, bereich, rohSchluessel, true);
    if (!ziel.ok || !ziel.dateiPfad) {
      return { ok: false, fehler: ziel.fehler, status: ziel.status };
    }
    for (const p of [ziel.dateiPfad, `${ziel.dateiPfad}.bak`]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignoriere bereits geloeschte Dateien
      }
    }
    return { ok: true };
  }
}

export const osZustandsSpeicherEngine = new OsZustandsSpeicherEngine();
