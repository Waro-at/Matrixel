import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadServerWorkspaceState } from '../routes/workspaceFolderRoutes.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';

export type OsBenutzerRolle = 'admin' | 'mitglied' | 'kind' | 'gast';

export interface OsBenutzerProfil {
  id: string;
  name: string;
  emoji: string;
  rolle: OsBenutzerRolle;
  pinHash?: string;
  standardRaum: 'mein-raum' | 'gemeinsam';
  erstelltAm: number;
}

interface OsBenutzerSpeicherDatei {
  aktiverBenutzerId: string;
  benutzer: OsBenutzerProfil[];
}

const USER_SUBROOMS = ['Dokumente', 'Atelier', 'Privat', 'Papierkorb', 'Apps'] as const;

export class OsBenutzerEngine {
  private holeBenutzerDateiPfad(): string {
    const neuPfad = path.join(osPfadArchitektur.holeSystemDatenOrdner(), 'os-users.json');
    if (!fs.existsSync(neuPfad)) {
      const legacyPfad = path.join(osPfadArchitektur.holeLegacyConfigOrdner(), 'os-users.json');
      if (fs.existsSync(legacyPfad)) {
        try {
          fs.copyFileSync(legacyPfad, neuPfad);
          fs.chmodSync(neuPfad, 0o600);
        } catch {
          // Fallback erstellt sauberen Standardspeicher
        }
      }
    }
    return neuPfad;
  }

  private hashPin(pin: string): string {
    return crypto.createHash('sha256').update(`mx-os-pin:${pin.trim()}`).digest('hex');
  }

  private baueStandardSpeicher(): OsBenutzerSpeicherDatei {
    const jetzt = Date.now();
    return {
      aktiverBenutzerId: 'walter',
      benutzer: [
        {
          id: 'walter',
          name: 'Walter',
          emoji: '🦊',
          rolle: 'admin',
          standardRaum: 'mein-raum',
          erstelltAm: jetzt,
        },
        {
          id: 'romana',
          name: 'Romana',
          emoji: '🌸',
          rolle: 'admin',
          standardRaum: 'mein-raum',
          erstelltAm: jetzt,
        },
        {
          id: 'junior',
          name: 'Kind / Junior',
          emoji: '🌱',
          rolle: 'kind',
          standardRaum: 'mein-raum',
          erstelltAm: jetzt,
        },
        {
          id: 'gast',
          name: 'Gast',
          emoji: '👋',
          rolle: 'gast',
          standardRaum: 'gemeinsam',
          erstelltAm: jetzt,
        },
      ],
    };
  }

  private ladeSpeicher(): OsBenutzerSpeicherDatei {
    const dateiPfad = this.holeBenutzerDateiPfad();
    const raw = osPfadArchitektur.leseJsonSicher<Partial<OsBenutzerSpeicherDatei>>(dateiPfad);
    if (!raw) {
      const init = this.baueStandardSpeicher();
      this.speichereDatei(init);
      this.sichereLinuxOrdnerFuerAlle(init.benutzer);
      return init;
    }
    const benutzer =
      Array.isArray(raw.benutzer) && raw.benutzer.length > 0
        ? raw.benutzer
        : this.baueStandardSpeicher().benutzer;
    const aktiverBenutzerId =
      typeof raw.aktiverBenutzerId === 'string' && benutzer.some((u) => u.id === raw.aktiverBenutzerId)
        ? raw.aktiverBenutzerId
        : benutzer[0].id;
    const sauber = { aktiverBenutzerId, benutzer };
    this.sichereLinuxOrdnerFuerAlle(benutzer);
    return sauber;
  }

  private speichereDatei(daten: OsBenutzerSpeicherDatei): void {
    osPfadArchitektur.schreibeJsonAtomar(this.holeBenutzerDateiPfad(), daten, 0o600);
  }

  public holeBasisHeimatPfad(): string {
    const st = loadServerWorkspaceState();
    return path.resolve(st.resolvedHomePath);
  }

  public holeGemeinsamPfad(): string {
    const basis = this.holeBasisHeimatPfad();
    const gemeinsam = path.join(basis, 'Gemeinsam');
    osPfadArchitektur.sichereOrdner(gemeinsam, 0o770);
    osPfadArchitektur.sichereOrdner(path.join(gemeinsam, '.os-state'), 0o770);
    return gemeinsam;
  }

  public holeGemeinsamStateOrdner(): string {
    const ordner = path.join(this.holeGemeinsamPfad(), '.os-state');
    osPfadArchitektur.sichereOrdner(ordner, 0o770);
    return ordner;
  }

  public sichereLinuxOrdnerFuerBenutzer(userId: string): string {
    const safeId = userId.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'walter';
    const basis = this.holeBasisHeimatPfad();
    const gemeinsam = this.holeGemeinsamPfad();
    const usersRoot = path.join(basis, 'users');
    osPfadArchitektur.sichereOrdner(usersRoot, 0o755);

    const userHome = path.join(usersRoot, safeId);
    osPfadArchitektur.sichereOrdner(userHome, 0o700);
    osPfadArchitektur.sichereOrdner(path.join(userHome, '.os-state'), 0o700);

    for (const room of USER_SUBROOMS) {
      const roomDir = path.join(userHome, room);
      osPfadArchitektur.sichereOrdner(roomDir, 0o700);
      if (room === 'Privat') {
        const lockFile = path.join(roomDir, '.matrixel-ai-lock');
        if (!fs.existsSync(lockFile)) {
          fs.writeFileSync(
            lockFile,
            'Dieser private Linux-Raum (chmod 700) ist physisch und fuer jede KI hart gesperrt.\n',
            'utf-8'
          );
        }
      }
    }

    const gemeinsamLink = path.join(userHome, 'Gemeinsam');
    if (!fs.existsSync(gemeinsamLink)) {
      try {
        fs.symlinkSync(gemeinsam, gemeinsamLink, 'dir');
      } catch {
        fs.mkdirSync(gemeinsamLink, { recursive: true });
      }
    }

    return userHome;
  }

  public holeBenutzerStateOrdner(userId: string): string {
    const home = this.sichereLinuxOrdnerFuerBenutzer(userId);
    const stateDir = path.join(home, '.os-state');
    osPfadArchitektur.sichereOrdner(stateDir, 0o700);
    return stateDir;
  }

  private sichereLinuxOrdnerFuerAlle(benutzer: OsBenutzerProfil[]): void {
    for (const b of benutzer) {
      this.sichereLinuxOrdnerFuerBenutzer(b.id);
    }
  }

  public holeBenutzerNachId(userId: string): OsBenutzerProfil | null {
    const sp = this.ladeSpeicher();
    return sp.benutzer.find((b) => b.id === userId) || null;
  }

  public holeStandardBenutzer(): OsBenutzerProfil {
    const sp = this.ladeSpeicher();
    return (
      sp.benutzer.find((b) => b.id === sp.aktiverBenutzerId) ||
      sp.benutzer[0]
    );
  }

  public pruefeAnmeldung(
    zielId: string,
    pin?: string
  ): { ok: boolean; benutzer?: OsBenutzerProfil; fehler?: string } {
    const sp = this.ladeSpeicher();
    const ziel = sp.benutzer.find((b) => b.id === zielId);
    if (!ziel) return { ok: false, fehler: 'Benutzer nicht gefunden.' };
    if (ziel.pinHash) {
      if (!pin || this.hashPin(pin) !== ziel.pinHash) {
        return { ok: false, fehler: 'PIN erforderlich oder falsch.' };
      }
    }
    this.sichereLinuxOrdnerFuerBenutzer(ziel.id);
    return { ok: true, benutzer: ziel };
  }

  /**
   * Loescht beim Verlassen des Gast-Modus alle temporaeren Gast-Daten rueckstandslos.
   */
  public bereinigeGastSandbox(): void {
    const sp = this.ladeSpeicher();
    const gast = sp.benutzer.find((b) => b.rolle === 'gast' && b.id === 'gast');
    if (!gast) return;
    const basis = this.holeBasisHeimatPfad();
    const gastHome = path.join(basis, 'users', 'gast');
    try {
      if (fs.existsSync(gastHome)) {
        fs.rmSync(gastHome, { recursive: true, force: true });
      }
    } catch {
      // Ignoriere gesperrte Einzeldateien
    }
    this.sichereLinuxOrdnerFuerBenutzer('gast');
  }

  public holeAktivenHeimatPfad(): string {
    const sp = this.ladeSpeicher();
    return this.sichereLinuxOrdnerFuerBenutzer(sp.aktiverBenutzerId);
  }

  public holeUebersicht(ueberschreibeAktivenId?: string) {
    const sp = this.ladeSpeicher();
    const basis = this.holeBasisHeimatPfad();
    const effektiverAktivId =
      ueberschreibeAktivenId && sp.benutzer.some((b) => b.id === ueberschreibeAktivenId)
        ? ueberschreibeAktivenId
        : sp.aktiverBenutzerId;
    return {
      ok: true,
      aktiverBenutzerId: effektiverAktivId,
      basisHeimatPfad: basis,
      gemeinsamPfad: this.holeGemeinsamPfad(),
      benutzer: sp.benutzer.map((b) => ({
        id: b.id,
        name: b.name,
        emoji: b.emoji,
        rolle: b.rolle,
        standardRaum: b.standardRaum,
        pinGesetzt: Boolean(b.pinHash),
        linuxPfad: this.sichereLinuxOrdnerFuerBenutzer(b.id),
        linuxModus: '0700 (Privat isoliert)',
      })),
    };
  }

  public wechsleBenutzer(zielId: string, pin?: string): { ok: boolean; fehler?: string } {
    const pruefung = this.pruefeAnmeldung(zielId, pin);
    if (!pruefung.ok || !pruefung.benutzer) {
      return { ok: false, fehler: pruefung.fehler || 'Anmeldung fehlgeschlagen.' };
    }
    const sp = this.ladeSpeicher();
    const vorherId = sp.aktiverBenutzerId;
    sp.aktiverBenutzerId = pruefung.benutzer.id;
    this.speichereDatei(sp);
    if (vorherId === 'gast' && pruefung.benutzer.id !== 'gast') {
      this.bereinigeGastSandbox();
    }
    return { ok: true };
  }

  public speichereBenutzer(eingabe: {
    id?: string;
    name: string;
    emoji: string;
    rolle: OsBenutzerRolle;
    standardRaum?: 'mein-raum' | 'gemeinsam';
    neuePin?: string | null;
  }): { ok: boolean; fehler?: string; benutzerId?: string } {
    const sp = this.ladeSpeicher();
    const sauberName = eingabe.name.trim();
    if (sauberName.length < 2) {
      return { ok: false, fehler: 'Name muss mindestens 2 Zeichen lang sein.' };
    }
    const id = (eingabe.id || sauberName)
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 24);
    if (id.length < 2) {
      return { ok: false, fehler: 'Ungueltige Benutzer-Kennung.' };
    }

    const idx = sp.benutzer.findIndex((b) => b.id === id);
    const pinHash =
      eingabe.neuePin === null
        ? undefined
        : eingabe.neuePin && eingabe.neuePin.trim().length >= 3
          ? this.hashPin(eingabe.neuePin)
          : idx >= 0
            ? sp.benutzer[idx].pinHash
            : undefined;

    const profil: OsBenutzerProfil = {
      id,
      name: sauberName,
      emoji: (eingabe.emoji || '👤').trim().slice(0, 4),
      rolle: eingabe.rolle,
      standardRaum: eingabe.standardRaum || 'mein-raum',
      pinHash,
      erstelltAm: idx >= 0 ? sp.benutzer[idx].erstelltAm : Date.now(),
    };

    if (idx >= 0) {
      sp.benutzer[idx] = profil;
    } else {
      sp.benutzer.push(profil);
    }
    this.speichereDatei(sp);
    this.sichereLinuxOrdnerFuerBenutzer(id);
    return { ok: true, benutzerId: id };
  }

  public loescheBenutzer(zielId: string): { ok: boolean; fehler?: string } {
    const sp = this.ladeSpeicher();
    const ziel = sp.benutzer.find((b) => b.id === zielId);
    if (!ziel) return { ok: false, fehler: 'Benutzer existiert nicht.' };
    const admins = sp.benutzer.filter((b) => b.rolle === 'admin');
    if (ziel.rolle === 'admin' && admins.length <= 1) {
      return { ok: false, fehler: 'Der letzte Administrator kann nicht geloescht werden.' };
    }
    sp.benutzer = sp.benutzer.filter((b) => b.id !== zielId);
    if (sp.aktiverBenutzerId === zielId) {
      sp.aktiverBenutzerId = sp.benutzer[0].id;
    }
    this.speichereDatei(sp);
    return { ok: true };
  }
}

export const osBenutzerEngine = new OsBenutzerEngine();
