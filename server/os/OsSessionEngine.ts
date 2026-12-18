import crypto from 'node:crypto';
import path from 'node:path';
import type { Request } from 'express';
import {
  osBenutzerEngine,
  type OsBenutzerProfil,
  type OsBenutzerRolle,
} from './OsBenutzerEngine.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';

export interface OsSitzung {
  token: string;
  userId: string;
  rolle: OsBenutzerRolle;
  geraeteName: string;
  erstelltAm: number;
  zuletztAktivAm: number;
  laeuftAbAm: number;
}

export interface OsAnfrageKontext {
  benutzer: OsBenutzerProfil;
  sitzung: OsSitzung | null;
  authentifiziertUeberToken: boolean;
}

interface OsSitzungsDatei {
  sitzungen: OsSitzung[];
}

const DAUER_STANDARD_MS = 90 * 24 * 60 * 60 * 1000; // 90 Tage gleitend (Wohnzimmer-OS)
const DAUER_GAST_MS = 12 * 60 * 60 * 1000; // 12 Stunden fuer Gast-Sandbox
const MAX_SITZUNGEN = 64;
const TOUCH_PERSIST_INTERVALL_MS = 5 * 60 * 1000;

/**
 * Kryptografische Multi-Geraete-Sitzungsverwaltung & Rollen-Waechter (OsPermissionGuard).
 * Erlaubt gleichzeitiges kollisionsfreies Arbeiten (z. B. Romana am Kiosk + Walter am PC).
 */
export class OsSessionEngine {
  private readonly sitzungen = new Map<string, OsSitzung>();
  private geladen = false;
  private letzterSchreibvorgang = 0;

  private holeDateiPfad(): string {
    return path.join(osPfadArchitektur.holeSystemDatenOrdner(), 'os-sessions.json');
  }

  private stelleGeladenSicher(): void {
    if (this.geladen) return;
    this.geladen = true;
    const daten = osPfadArchitektur.leseJsonSicher<OsSitzungsDatei>(this.holeDateiPfad());
    const jetzt = Date.now();
    if (daten && Array.isArray(daten.sitzungen)) {
      for (const s of daten.sitzungen) {
        if (s && typeof s.token === 'string' && s.laeuftAbAm > jetzt) {
          this.sitzungen.set(s.token, s);
        }
      }
    }
  }

  private speichereAufPlatte(): void {
    const jetzt = Date.now();
    for (const [tok, s] of this.sitzungen.entries()) {
      if (s.laeuftAbAm <= jetzt) {
        this.sitzungen.delete(tok);
      }
    }
    const liste = Array.from(this.sitzungen.values())
      .sort((a, b) => b.zuletztAktivAm - a.zuletztAktivAm)
      .slice(0, MAX_SITZUNGEN);

    this.sitzungen.clear();
    for (const s of liste) {
      this.sitzungen.set(s.token, s);
    }

    osPfadArchitektur.schreibeJsonAtomar(
      this.holeDateiPfad(),
      { sitzungen: liste } satisfies OsSitzungsDatei,
      0o600
    );
    this.letzterSchreibvorgang = jetzt;
  }

  public erstelleSitzung(
    userId: string,
    pin?: string,
    geraeteName = 'Matrixel-Client'
  ): { ok: boolean; sitzung?: OsSitzung; benutzer?: OsBenutzerProfil; fehler?: string } {
    this.stelleGeladenSicher();
    const pruefung = osBenutzerEngine.pruefeAnmeldung(userId, pin);
    if (!pruefung.ok || !pruefung.benutzer) {
      return { ok: false, fehler: pruefung.fehler || 'Anmeldung abgelehnt.' };
    }

    const benutzer = pruefung.benutzer;
    const jetzt = Date.now();
    const ttl = benutzer.rolle === 'gast' ? DAUER_GAST_MS : DAUER_STANDARD_MS;
    const sitzung: OsSitzung = {
      token: crypto.randomBytes(32).toString('hex'),
      userId: benutzer.id,
      rolle: benutzer.rolle,
      geraeteName: String(geraeteName || 'Matrixel-Client').slice(0, 80),
      erstelltAm: jetzt,
      zuletztAktivAm: jetzt,
      laeuftAbAm: jetzt + ttl,
    };

    this.sitzungen.set(sitzung.token, sitzung);
    this.speichereAufPlatte();
    return { ok: true, sitzung, benutzer };
  }

  public beendeSitzung(token: string): void {
    this.stelleGeladenSicher();
    const alt = this.sitzungen.get(token);
    if (!alt) return;
    this.sitzungen.delete(token);
    this.speichereAufPlatte();

    if (alt.userId === 'gast') {
      const weitereGastSitzung = Array.from(this.sitzungen.values()).some(
        (s) => s.userId === 'gast' && s.laeuftAbAm > Date.now()
      );
      if (!weitereGastSitzung) {
        osBenutzerEngine.bereinigeGastSandbox();
      }
    }
  }

  public loescheAlleSitzungenFuerBenutzer(userId: string): void {
    this.stelleGeladenSicher();
    let geaendert = false;
    for (const [tok, s] of this.sitzungen.entries()) {
      if (s.userId === userId) {
        this.sitzungen.delete(tok);
        geaendert = true;
      }
    }
    if (geaendert) this.speichereAufPlatte();
  }

  public loeseAnfrageKontextAuf(req: Request): OsAnfrageKontext {
    this.stelleGeladenSicher();
    const jetzt = Date.now();
    const queryToken = req.method === 'GET' && typeof req.query?.mxSession === 'string' ? req.query.mxSession : '';
    const rawToken = String(req.headers['x-matrixel-session'] || queryToken || '').trim();

    if (rawToken.length >= 32) {
      const sitzung = this.sitzungen.get(rawToken);
      if (sitzung && sitzung.laeuftAbAm > jetzt) {
        const benutzer = osBenutzerEngine.holeBenutzerNachId(sitzung.userId);
        if (benutzer) {
          const ttl = benutzer.rolle === 'gast' ? DAUER_GAST_MS : DAUER_STANDARD_MS;
          sitzung.zuletztAktivAm = jetzt;
          sitzung.laeuftAbAm = jetzt + ttl;
          sitzung.rolle = benutzer.rolle;
          if (jetzt - this.letzterSchreibvorgang > TOUCH_PERSIST_INTERVALL_MS) {
            this.speichereAufPlatte();
          }
          return {
            benutzer,
            sitzung,
            authentifiziertUeberToken: true,
          };
        }
      }
    }

    // Sicherer Fallback fuer PIN-freie lokale Konten (verhindert PIN-Spoofing ueber Header!)
    const queryUser = req.method === 'GET' && typeof req.query?.mxUser === 'string' ? req.query.mxUser : '';
    const headerUser = String(req.headers['x-matrixel-user'] || queryUser || '').trim().toLowerCase();
    if (headerUser) {
      const kandidat = osBenutzerEngine.holeBenutzerNachId(headerUser);
      if (kandidat && !kandidat.pinHash) {
        return {
          benutzer: kandidat,
          sitzung: null,
          authentifiziertUeberToken: false,
        };
      }
    }

    return {
      benutzer: osBenutzerEngine.holeStandardBenutzer(),
      sitzung: null,
      authentifiziertUeberToken: false,
    };
  }

  public hatRolle(kontext: OsAnfrageKontext, erlaubteRollen: readonly OsBenutzerRolle[]): boolean {
    return erlaubteRollen.includes(kontext.benutzer.rolle);
  }
}

export const osSessionEngine = new OsSessionEngine();
