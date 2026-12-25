import {
  getE2EEEnabled,
  getE2EEPassphrase,
  setE2EEEnabled,
  setE2EEPassphrase,
  setSecondaryE2EEPassphrases,
} from '../../services/cryptoService';
import { defaultSyncKeyRing } from '../sync/SyncKeyRing';
import { setSupabaseRoomId } from '../../supabase';
import { defaultSyncRaumWaechter } from '../../services/heimSync/SyncRaumWaechter';
import { defaultVerbindungenNetzwerkDomain } from '../settings/VerbindungenNetzwerkDomain';
import { defaultOsZustandsClient } from './storage/OsZustandsClient';

export type OsBenutzerRolle = 'admin' | 'mitglied' | 'kind' | 'gast';
export type OsRaumModus = 'mein-raum' | 'gemeinsam';

export interface OsClientBenutzer {
  id: string;
  name: string;
  emoji: string;
  rolle: OsBenutzerRolle;
  standardRaum: OsRaumModus;
  pinGesetzt: boolean;
  linuxPfad?: string;
  linuxModus?: string;
}

export interface OsBenutzerZustand {
  aktiverBenutzerId: string;
  aktiverRaumModus: OsRaumModus;
  basisHeimatPfad: string;
  gemeinsamPfad: string;
  benutzer: OsClientBenutzer[];
  serverVerbunden: boolean;
}

const LOCAL_STATE_KEY = 'mx.os.users.v1';
const KEY_PERSONAL_PREFIX = 'mx.os.e2ee.personal.';
const KEY_HOUSE_SHARED = 'mx.os.e2ee.house';

const DEMO_FALLBACK_USERS: OsClientBenutzer[] = [
  {
    id: 'walter',
    name: 'Walter',
    emoji: '🦊',
    rolle: 'admin',
    standardRaum: 'mein-raum',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/walter',
    linuxModus: '0700 (Privat isoliert)',
  },
  {
    id: 'romana',
    name: 'Romana',
    emoji: '🌸',
    rolle: 'admin',
    standardRaum: 'mein-raum',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/romana',
    linuxModus: '0700 (Privat isoliert)',
  },
  {
    id: 'junior',
    name: 'Kind / Junior',
    emoji: '🌱',
    rolle: 'kind',
    standardRaum: 'mein-raum',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/junior',
    linuxModus: '0700 (Kinder-Schutz)',
  },
  {
    id: 'gast',
    name: 'Gast',
    emoji: '👋',
    rolle: 'gast',
    standardRaum: 'gemeinsam',
    pinGesetzt: false,
    linuxPfad: '~/Matrixel-Heimat/users/gast',
    linuxModus: '0700 (Flüchtig)',
  },
];

export class OsBenutzerDomain {
  private readonly listeners = new Set<() => void>();
  private zustand: OsBenutzerZustand;

  public constructor() {
    defaultSyncRaumWaechter.stelleGemeinsamEinmaligSicher();
    this.zustand = this.ladeLokalenZustand();
    this.aktivierePassendenRaumUndSchluessel();
    void defaultOsZustandsClient.setzeAktiveSitzung(this.zustand.aktiverBenutzerId);
  }

  private ladeLokalenZustand(): OsBenutzerZustand {
    const standard: OsBenutzerZustand = {
      aktiverBenutzerId: 'walter',
      aktiverRaumModus: 'mein-raum',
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
        aktiverRaumModus: 'mein-raum',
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

  public gibEffektivenSyncRaum(): string {
    return defaultSyncRaumWaechter.berechneEffektivenHeimRaum(
      undefined,
      this.zustand.aktiverRaumModus,
      this.zustand.aktiverBenutzerId
    );
  }

  /**
   * 2-Schlüssel-E2EE: Trennt persönlichen Benutzerschlüssel und gemeinsamen Haus-Schlüssel.
   */
  public holePersoenlichenSchluessel(userId?: string): string {
    if (typeof window === 'undefined') return '';
    const id = userId || this.zustand.aktiverBenutzerId;
    const direct = window.localStorage.getItem(`${KEY_PERSONAL_PREFIX}${id}`);
    if (direct && direct.trim()) return direct;
    const legacyHouse = window.localStorage.getItem(KEY_HOUSE_SHARED);
    if (legacyHouse && legacyHouse.trim()) return legacyHouse;
    return getE2EEEnabled() ? getE2EEPassphrase() : '';
  }

  public holeHausSchluessel(): string {
    if (typeof window === 'undefined') return '';
    const gespeichert = window.localStorage.getItem(KEY_HOUSE_SHARED);
    if (gespeichert !== null) return gespeichert;
    return getE2EEEnabled() ? getE2EEPassphrase() : '';
  }

  public speichereZweiSchluessel(persoenlich: string, haus: string): void {
    if (typeof window === 'undefined') return;
    const id = this.zustand.aktiverBenutzerId;
    window.localStorage.setItem(`${KEY_PERSONAL_PREFIX}${id}`, persoenlich.trim());
    window.localStorage.setItem(KEY_HOUSE_SHARED, haus.trim());
    this.aktivierePassendenRaumUndSchluessel();
    this.benachrichtige();
  }

  private aktivierePassendenRaumUndSchluessel(): void {
    const zielRaum = this.gibEffektivenSyncRaum();
    setSupabaseRoomId(zielRaum);

    const hausKey = this.holeHausSchluessel().trim();
    const persKey = this.holePersoenlichenSchluessel().trim();
    const passenderKey =
      this.zustand.aktiverRaumModus === 'gemeinsam'
        ? hausKey || persKey
        : persKey || hausKey;

    setSecondaryE2EEPassphrases([hausKey, persKey].filter(Boolean));
    defaultSyncKeyRing.configure({
      enabled: Boolean(passenderKey),
      housePassphrase: hausKey,
      personalByUser: { [this.zustand.aktiverBenutzerId]: persKey },
      legacyFallbackPassphrase: passenderKey,
    });

    if (passenderKey.length > 0) {
      setE2EEPassphrase(passenderKey);
      setE2EEEnabled(true);
    }
    if (typeof window !== "undefined" && (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost") && (persKey.length > 0 || hausKey.length > 0)) {
      void fetch("/api/home-sync/v2/local-keyring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personalKey: persKey, houseKey: hausKey, userId: this.zustand.aktiverBenutzerId }),
      }).catch(() => {});
    }
  }

  public setzeRaumModus(_modus: OsRaumModus): void {
    this.zustand.aktiverRaumModus = 'mein-raum';
    this.speichereLokal();
    this.aktivierePassendenRaumUndSchluessel();
    this.benachrichtige();
  }

  public async ladeVomServer(): Promise<OsBenutzerZustand> {
    try {
      const res = await fetch('/api/os/session/me', {
        cache: 'no-store',
        headers: this.baueOsAuthHeaders(),
      });
      if (!res.ok) throw new Error('Kein lokaler OS-Session-Endpunkt');
      const raw = (await res.json()) as {
        ok?: boolean;
        sessionToken?: string | null;
        uebersicht?: {
          aktiverBenutzerId?: string;
          basisHeimatPfad?: string;
          gemeinsamPfad?: string;
          benutzer?: OsClientBenutzer[];
        };
      };
      const data = raw.uebersicht;
      if (raw.ok && data && Array.isArray(data.benutzer) && data.benutzer.length > 0) {
        const naechsterId = data.aktiverBenutzerId || this.zustand.aktiverBenutzerId;
        this.zustand = {
          ...this.zustand,
          aktiverBenutzerId: naechsterId,
          basisHeimatPfad: data.basisHeimatPfad || this.zustand.basisHeimatPfad,
          gemeinsamPfad: data.gemeinsamPfad || this.zustand.gemeinsamPfad,
          benutzer: data.benutzer,
          serverVerbunden: true,
        };
        await defaultOsZustandsClient.setzeAktiveSitzung(naechsterId, raw.sessionToken);
        this.speichereLokal();
        this.benachrichtige();
      }
    } catch {
      // Offline / Android-APK: Lokale OS-Benutzer laufen autark ueber IndexedDB weiter
    }
    return this.zustand;
  }

  public async wechsleBenutzer(
    userId: string,
    pin?: string,
    onProfileSync?: (name: string) => void
  ): Promise<{ ok: boolean; fehler?: string }> {
    let empfangenesToken: string | null | undefined = undefined;
    try {
      const res = await fetch('/api/os/users/switch', {
        method: 'POST',
        headers: this.baueOsAuthHeaders(true),
        body: JSON.stringify({ userId, pin }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sessionToken?: string | null;
          uebersicht?: Partial<OsBenutzerZustand>;
        };
        empfangenesToken = data.sessionToken ?? null;
        if (data.uebersicht?.benutzer) {
          this.zustand = {
            ...this.zustand,
            aktiverBenutzerId: userId,
            benutzer: data.uebersicht.benutzer as OsClientBenutzer[],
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
    if (aktiv.rolle === 'gast') {
      this.zustand.aktiverRaumModus = 'gemeinsam';
    }
    this.speichereLokal();
    this.aktivierePassendenRaumUndSchluessel();
    onProfileSync?.(aktiv.name);
    this.benachrichtige();
    return { ok: true };
  }

  public async speichereBenutzer(eingabe: {
    id?: string;
    name: string;
    emoji: string;
    rolle: OsBenutzerRolle;
    standardRaum?: OsRaumModus;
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
      // Offline / APK-Demo Fallback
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
        standardRaum: eingabe.standardRaum || 'mein-raum',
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
      const rest = this.zustand.benutzer.filter((b) => b.id !== userId);
      if (rest.length === 0) return { ok: false, fehler: 'Mindestens 1 Benutzer nötig.' };
      this.zustand = {
        ...this.zustand,
        benutzer: rest,
        aktiverBenutzerId:
          this.zustand.aktiverBenutzerId === userId ? rest[0].id : this.zustand.aktiverBenutzerId,
      };
      this.speichereLokal();
      this.benachrichtige();
      return { ok: true };
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private benachrichtige(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {}
    }
  }
}

export const defaultOsBenutzerDomain = new OsBenutzerDomain();
