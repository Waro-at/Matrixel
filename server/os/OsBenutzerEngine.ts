import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadServerWorkspaceState } from '../routes/workspaceFolderRoutes.ts';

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

const CONFIG_DIR = path.join(os.homedir(), '.config', 'matrixel');
const USERS_FILE = path.join(CONFIG_DIR, 'os-users.json');
const USER_SUBROOMS = ['Dokumente', 'Atelier', 'Privat', 'Papierkorb', 'Apps'] as const;

export class OsBenutzerEngine {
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
    try {
      if (!fs.existsSync(USERS_FILE)) {
        const init = this.baueStandardSpeicher();
        this.speichereDatei(init);
        this.sichereLinuxOrdnerFuerAlle(init.benutzer);
        return init;
      }
      const raw = JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8')) as Partial<OsBenutzerSpeicherDatei>;
      const benutzer = Array.isArray(raw.benutzer) && raw.benutzer.length > 0
        ? raw.benutzer
        : this.baueStandardSpeicher().benutzer;
      const aktiverBenutzerId =
        typeof raw.aktiverBenutzerId === 'string' && benutzer.some((u) => u.id === raw.aktiverBenutzerId)
          ? raw.aktiverBenutzerId
          : benutzer[0].id;
      const sauber = { aktiverBenutzerId, benutzer };
      this.sichereLinuxOrdnerFuerAlle(benutzer);
      return sauber;
    } catch {
      const fallback = this.baueStandardSpeicher();
      this.sichereLinuxOrdnerFuerAlle(fallback.benutzer);
      return fallback;
    }
  }

  private speichereDatei(daten: OsBenutzerSpeicherDatei): void {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(USERS_FILE, JSON.stringify(daten, null, 2), { encoding: 'utf-8', mode: 0o600 });
  }

  public holeBasisHeimatPfad(): string {
    const st = loadServerWorkspaceState();
    return path.resolve(st.resolvedHomePath);
  }

  public holeGemeinsamPfad(): string {
    const basis = this.holeBasisHeimatPfad();
    const gemeinsam = path.join(basis, 'Gemeinsam');
    fs.mkdirSync(gemeinsam, { recursive: true, mode: 0o770 });
    return gemeinsam;
  }

  public sichereLinuxOrdnerFuerBenutzer(userId: string): string {
    const safeId = userId.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'walter';
    const basis = this.holeBasisHeimatPfad();
    const gemeinsam = this.holeGemeinsamPfad();
    const usersRoot = path.join(basis, 'users');
    fs.mkdirSync(usersRoot, { recursive: true, mode: 0o755 });

    const userHome = path.join(usersRoot, safeId);
    fs.mkdirSync(userHome, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(userHome, 0o700);
    } catch {
      // Ignoriere Dateisysteme ohne POSIX-chmod
    }

    for (const room of USER_SUBROOMS) {
      const roomDir = path.join(userHome, room);
      fs.mkdirSync(roomDir, { recursive: true, mode: 0o700 });
      if (room === 'Privat') {
        try {
          fs.chmodSync(roomDir, 0o700);
        } catch {}
        const lockFile = path.join(roomDir, '.matrixel-ai-lock');
        if (!fs.existsSync(lockFile)) {
          fs.writeFileSync(
            lockFile,
            'Dieser private Linux-Raum (chmod 700) ist physisch und für jede KI hart gesperrt.\n',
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
        // Falls Symlink nicht möglich, Ordner anlegen
        fs.mkdirSync(gemeinsamLink, { recursive: true });
      }
    }

    return userHome;
  }

  private sichereLinuxOrdnerFuerAlle(benutzer: OsBenutzerProfil[]): void {
    for (const b of benutzer) {
      this.sichereLinuxOrdnerFuerBenutzer(b.id);
    }
  }

  public holeAktivenHeimatPfad(): string {
    const sp = this.ladeSpeicher();
    return this.sichereLinuxOrdnerFuerBenutzer(sp.aktiverBenutzerId);
  }

  public holeUebersicht() {
    const sp = this.ladeSpeicher();
    const basis = this.holeBasisHeimatPfad();
    return {
      ok: true,
      aktiverBenutzerId: sp.aktiverBenutzerId,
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
    const sp = this.ladeSpeicher();
    const ziel = sp.benutzer.find((b) => b.id === zielId);
    if (!ziel) return { ok: false, fehler: 'Benutzer nicht gefunden.' };
    if (ziel.pinHash) {
      if (!pin || this.hashPin(pin) !== ziel.pinHash) {
        return { ok: false, fehler: 'PIN erforderlich oder falsch.' };
      }
    }
    sp.aktiverBenutzerId = ziel.id;
    this.speichereDatei(sp);
    this.sichereLinuxOrdnerFuerBenutzer(ziel.id);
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
      return { ok: false, fehler: 'Ungültige Benutzer-Kennung.' };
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
      return { ok: false, fehler: 'Der letzte Administrator kann nicht gelöscht werden.' };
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
