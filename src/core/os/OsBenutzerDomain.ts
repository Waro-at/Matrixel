import {
  getE2EEEnabled,
  getE2EEPassphrase,
  setE2EEEnabled,
  setE2EEPassphrase,
  setSecondaryE2EEPassphrases,
} from '../../services/cryptoService';
import { defaultSyncKeyRing } from '../sync/SyncKeyRing';
import { setSupabaseRoomId } from '../../supabase';
import { defaultOsZustandsClient } from './storage/OsZustandsClient';

export type OsBenutzerRolle = 'admin' | 'mitglied' | 'kind' | 'gast';

export interface OsClientBenutzer {
  id: string;
  name: string;
  emoji: string;
  rolle: OsBenutzerRolle;
  pinGesetzt: boolean;
  linuxPfad?: string;
  linuxModus?: string;
}

export interface OsBenutzerZustand {
  aktiverBenutzerId: string;
  basisHeimatPfad: string;
  gemeinsamPfad: string;
  benutzer: OsClientBenutzer[];
  serverVerbunden: boolean;
}

const LOCAL_STATE_KEY = 'mx.os.usersState.v1';
const KEY_PERSONAL_PREFIX = 'mx.os.e2ee.personal.';

const DEMO_FALLBACK_USERS: OsClientBenutzer[] = [
  {
    id: 'walter',
    name: 'Walter',
    emoji: '🦊',
    rolle: 'admin',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/walter',
    linuxModus: '0700 (Privat isoliert)',
  },
  {
    id: 'romana',
    name: 'Romana',
    emoji: '🌸',
    rolle: 'admin',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/romana',
    linuxModus: '0700 (Privat isoliert)',
  },
  {
    id: 'kind',
    name: 'Kind / Junior',
    emoji: '🌱',
    rolle: 'kind',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/kind',
    linuxModus: '0700 (Geschütztes Konto)',
  },
  {
    id: 'gast',
    name: 'Gast',
    emoji: '👋',
    rolle: 'gast',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/gast',
    linuxModus: '0700 (Gast-Konto)',
  },
];

export class OsBenutzerDomain {
  private zustand: OsBenutzerZustand;
  private listeners = new Set<() => void>();

  constructor() {
    this.zustand = this.ladeInitialLokal();
    this.aktiviereBenutzerSchluessel();
  }

  private ladeInitialLokal(): OsBenutzerZustand {
    const standard: OsBenutzerZustand = {
      aktiverBenutzerId: 'walter',
      basisHeimatPfad: '~/Matrixel-Heimat',
      gemeinsamPfad: '~/Matrixel-Heimat/Gemeinsam',
      benutzer: DEMO_FALLBACK_USERS,
      serverVerbunden: false,
    };

    if (typeof window === 'undefined') return standard;

    try {
      const raw = window.localStorage.getItem(LOCAL_STATE_KEY);
      if (!raw) return standard;
      const parsed = JSON.parse(raw) as Partial<OsBenutzerZustand>;
      const benutzer =
        Array.isArray(parsed.benutzer) && parsed.benutzer.length > 0
          ? parsed.benutzer
          : DEMO_FALLBACK_USERS;
      const aktiverBenutzerId =
        parsed.aktiverBenutzerId && benutzer.some((u) => u.id === parsed.aktiverBenutzerId)
          ? parsed.aktiverBenutzerId
          : benutzer[0].id;
      return {
        aktiverBenutzerId,
        basisHeimatPfad: parsed.basisHeimatPfad || standard.basisHeimatPfad,
        gemeinsamPfad: parsed.gemeinsamPfad || standard.gemeinsamPfad,
        benutzer,
        serverVerbunden: false,
      };
    } catch {
      return standard;
    }
  }

  private speichereLokal(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.zustand));
    } catch {
      defaultOsZustandsClient.bereinigeLocalStorageAltlasten();
    }
  }

  public gibAuthHeaders(mitJson = false): Record<string, string> {
    return this.baueOsAuthHeaders(mitJson);
  }

  private baueOsAuthHeaders(mitJson = false): Record<string, string> {
    const ctx = defaultOsZustandsClient.gibKontext();
    const headers: Record<string, string> = {
      'X-Matrixel-Client': 'os-v1',
      'X-Matrixel-User': this.zustand.aktiverBenutzerId || 'walter',
      'X-Matrixel-Lang': typeof document !== 'undefined' && document.documentElement.lang ? document.documentElement.lang : 'de',
    };
    if (ctx.sessionToken) {
      headers['X-Matrixel-Session'] = ctx.sessionToken;
    }
    if (mitJson) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private benachrichtige(): void {
    this.listeners.forEach((fn) => fn());
  }

  public gibZustand(): OsBenutzerZustand {
    return this.zustand;
  }

  public gibAktivenBenutzer(): OsClientBenutzer {
    return (
      this.zustand.benutzer.find((b) => b.id === this.zustand.aktiverBenutzerId) ||
      this.zustand.benutzer[0] ||
      DEMO_FALLBACK_USERS[0]
    );
  }

  public gibAktiveBenutzerId(): string {
    return (this.zustand.aktiverBenutzerId || 'walter').trim().toLowerCase();
  }

  public holePersoenlichenSchluessel(userId?: string): string {
    if (typeof window === 'undefined') return '';
    const id = userId || this.zustand.aktiverBenutzerId;
    const direct = window.localStorage.getItem(`${KEY_PERSONAL_PREFIX}${id}`);
    if (direct && direct.trim()) return direct;
    return getE2EEEnabled() ? getE2EEPassphrase() : '';
  }

  public speicherePersoenlichenSchluessel(persoenlich: string): void {
    if (typeof window === 'undefined') return;
    const id = this.zustand.aktiverBenutzerId;
    window.localStorage.setItem(`${KEY_PERSONAL_PREFIX}${id}`, persoenlich.trim());
    this.aktiviereBenutzerSchluessel();
    this.benachrichtige();
  }

  private aktiviereBenutzerSchluessel(): void {
    const uid = this.gibAktiveBenutzerId();
    setSupabaseRoomId(uid);

    const persKey = this.holePersoenlichenSchluessel().trim();
    setSecondaryE2EEPassphrases(persKey ? [persKey] : []);
    defaultSyncKeyRing.configure({
      enabled: Boolean(persKey),
      housePassphrase: '',
      personalByUser: { [this.zustand.aktiverBenutzerId]: persKey },
      legacyFallbackPassphrase: persKey,
    });

    if (persKey.length > 0) {
      setE2EEPassphrase(persKey);
      setE2EEEnabled(true);
    }
    if (
      typeof window !== 'undefined' &&
      (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
      persKey.length > 0
    ) {
      void fetch('/api/home-sync/v3/local-keyring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personalKey: persKey, userId: this.zustand.aktiverBenutzerId }),
      }).catch(() => {});
    }
  }

  public async ladeVomServer(): Promise<OsBenutzerZustand> {
    try {
      const res = await fetch('/api/os/session/me', {
        cache: 'no-store',
        headers: this.baueOsAuthHeaders(),
      });
      if (res.ok) {
        const meData = (await res.json()) as {
          ok?: boolean;
          session?: { userId?: string; sessionToken?: string };
          uebersicht?: {
            basisHeimatPfad: string;
            gemeinsamPfad: string;
            aktiverBenutzerId: string;
            benutzer: OsClientBenutzer[];
          };
        };
        if (meData.uebersicht && Array.isArray(meData.uebersicht.benutzer)) {
          const srvUserId =
            meData.session?.userId || meData.uebersicht.aktiverBenutzerId || this.zustand.aktiverBenutzerId;
          this.zustand = {
            ...this.zustand,
            basisHeimatPfad: meData.uebersicht.basisHeimatPfad,
            gemeinsamPfad: meData.uebersicht.gemeinsamPfad,
            aktiverBenutzerId: srvUserId,
            benutzer: meData.uebersicht.benutzer,
            serverVerbunden: true,
          };
          if (meData.session?.sessionToken) {
            await defaultOsZustandsClient.setzeAktiveSitzung(srvUserId, meData.session.sessionToken);
          }
          this.speichereLokal();
          this.aktiviereBenutzerSchluessel();
          this.benachrichtige();
          return this.zustand;
        }
      }

      const fallbackRes = await fetch('/api/os/users', {
        cache: 'no-store',
        headers: this.baueOsAuthHeaders(),
      });
      if (!fallbackRes.ok) throw new Error('Kein lokaler OS-Endpunkt');
      const data = (await fallbackRes.json()) as {
        basisHeimatPfad: string;
        gemeinsamPfad: string;
        aktiverBenutzerId: string;
        benutzer: OsClientBenutzer[];
      };
      if (Array.isArray(data.benutzer) && data.benutzer.length > 0) {
        this.zustand = {
          ...this.zustand,
          basisHeimatPfad: data.basisHeimatPfad,
          gemeinsamPfad: data.gemeinsamPfad,
          aktiverBenutzerId: data.aktiverBenutzerId || this.zustand.aktiverBenutzerId,
          benutzer: data.benutzer,
          serverVerbunden: true,
        };
        this.speichereLokal();
        this.aktiviereBenutzerSchluessel();
        this.benachrichtige();
      }
    } catch {
      this.zustand = { ...this.zustand, serverVerbunden: false };
    }
    return this.zustand;
  }

  public async wechsleBenutzer(
    userId: string,
    pin?: string,
    onProfileSync?: (neuerName: string) => void
  ): Promise<{ ok: boolean; fehler?: string }> {
    let empfangenesToken: string | undefined;
    try {
      const res = await fetch('/api/os/users/switch', {
        method: 'POST',
        headers: this.baueOsAuthHeaders(true),
        body: JSON.stringify({ userId, pin }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sessionToken?: string;
          uebersicht?: { benutzer: OsClientBenutzer[] };
        };
        empfangenesToken = data.sessionToken;
        if (data.uebersicht) {
          this.zustand = {
            ...this.zustand,
            aktiverBenutzerId: userId,
            benutzer: data.uebersicht.benutzer,
            serverVerbunden: true,
          };
        }
      } else if (res.status === 403) {
        const err = (await res.json()) as { fehler?: string };
        return { ok: false, fehler: err.fehler || 'PIN falsch.' };
      }
    } catch {
      const ziel = this.zustand.benutzer.find((b) => b.id === userId);
      if (!ziel) return { ok: false, fehler: 'Benutzer nicht gefunden.' };
      this.zustand = { ...this.zustand, aktiverBenutzerId: ziel.id };
    }

    await defaultOsZustandsClient.setzeAktiveSitzung(this.zustand.aktiverBenutzerId, empfangenesToken);

    const aktiv = this.gibAktivenBenutzer();
    this.speichereLokal();
    this.aktiviereBenutzerSchluessel();
    onProfileSync?.(aktiv.name);
    this.benachrichtige();
    return { ok: true };
  }

  public async speichereBenutzer(eingabe: {
    id?: string;
    name: string;
    emoji: string;
    rolle: OsBenutzerRolle;
    neuePin?: string | null;
  }): Promise<{ ok: boolean; fehler?: string }> {
    try {
      const res = await fetch('/api/os/users/upsert', {
        method: 'POST',
        headers: this.baueOsAuthHeaders(true),
        body: JSON.stringify(eingabe),
      });
      if (res.ok) {
        await this.ladeVomServer();
        return { ok: true };
      }
      const err = (await res.json()) as { fehler?: string };
      return { ok: false, fehler: err.fehler || 'Speichern fehlgeschlagen.' };
    } catch {
      const id =
        (eingabe.id || eingabe.name)
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 24) || `user-${Date.now()}`;
      const neu: OsClientBenutzer = {
        id,
        name: eingabe.name.trim(),
        emoji: eingabe.emoji || '👤',
        rolle: eingabe.rolle,
        pinGesetzt: Boolean(eingabe.neuePin),
        linuxPfad: `~/Matrixel-Heimat/users/${id}`,
        linuxModus: '0700 (Privat isoliert)',
      };
      const liste = [...this.zustand.benutzer.filter((b) => b.id !== id), neu];
      this.zustand = { ...this.zustand, benutzer: liste };
      this.speichereLokal();
      this.benachrichtige();
      return { ok: true };
    }
  }

  public async loescheBenutzer(userId: string): Promise<{ ok: boolean; fehler?: string }> {
    try {
      const res = await fetch(`/api/os/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: this.baueOsAuthHeaders(),
      });
      if (res.ok) {
        await this.ladeVomServer();
        return { ok: true };
      }
      const err = (await res.json()) as { fehler?: string };
      return { ok: false, fehler: err.fehler || 'Löschen fehlgeschlagen.' };
    } catch {
      if (userId === 'walter') return { ok: false, fehler: 'Hauptkonto kann nicht gelöscht werden.' };
      this.zustand = {
        ...this.zustand,
        benutzer: this.zustand.benutzer.filter((b) => b.id !== userId),
        aktiverBenutzerId:
          this.zustand.aktiverBenutzerId === userId ? 'walter' : this.zustand.aktiverBenutzerId,
      };
      this.speichereLokal();
      this.benachrichtige();
      return { ok: true };
    }
  }
}

export const defaultOsBenutzerDomain = new OsBenutzerDomain();
