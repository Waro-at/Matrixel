import type {
  OsSpeicherBereich,
  OsSpeicherPaket,
  OsTreiberKontext,
} from './IOsSpeicherTreiber';
import { OsIndexedDbTreiber } from './OsIndexedDbTreiber';
import { OsServerSsdTreiber } from './OsServerSsdTreiber';

type SchluesselListener = () => void;

const SESSION_TOKEN_KEY = 'mx.os.session.token.v1';
const LAST_USER_ID_KEY = 'mx.os.active.userid.v1';

/**
 * Zentraler OOP-Zustandskoordinator fuer Matrixel-OS (Client).
 * - 0 ms synchroner RAM-Zugriff fuer React-Komponenten
 * - Asynchrones Write-Behind auf echte Linux-SSD + IndexedDB (kein 5-MB-Limit!)
 * - Strikte Trennung pro aktivem OS-Benutzer + automatische localStorage-Entschlackung
 */
export class OsZustandsClient {
  private readonly ssdTreiber = new OsServerSsdTreiber();
  private readonly idbTreiber = new OsIndexedDbTreiber();
  private readonly ramSpeicher = new Map<string, OsSpeicherPaket<unknown>>();
  private readonly schreibTimer = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly hydriert = new Set<string>();
  private readonly laufendeHydrierung = new Map<string, Promise<void>>();
  private readonly registrierteUserKeys = new Set<string>();
  private readonly schluesselListener = new Map<string, Set<SchluesselListener>>();

  private kontext: OsTreiberKontext;

  public constructor() {
    this.kontext = this.ladeInitialenKontext();
    this.bereinigeLocalStorageAltlasten();
  }

  private ladeInitialenKontext(): OsTreiberKontext {
    if (typeof window === 'undefined') {
      return { userId: 'walter', sessionToken: null };
    }
    let userId = 'walter';
    let sessionToken: string | null = null;
    try {
      const tabUser = window.sessionStorage.getItem(LAST_USER_ID_KEY);
      const localUser = window.localStorage.getItem(LAST_USER_ID_KEY);
      if (tabUser) {
        userId = tabUser;
      } else if (localUser) {
        userId = localUser;
      } else {
        const rawUsers = window.localStorage.getItem('mx.os.users.v1');
        if (rawUsers) {
          const parsed = JSON.parse(rawUsers) as { aktiverBenutzerId?: string };
          if (parsed?.aktiverBenutzerId) userId = parsed.aktiverBenutzerId;
        }
      }
      sessionToken =
        window.sessionStorage.getItem(SESSION_TOKEN_KEY) ||
        window.localStorage.getItem(`${SESSION_TOKEN_KEY}.${userId}`) ||
        null;
    } catch {
      // Ignoriere gesperrten WebStorage
    }
    return { userId, sessionToken };
  }

  /**
   * Entfernt bekannte mehrfache Megabyte-Caches aus dem engen 5-MB-localStorage,
   * damit kleine Boot-Flags nie wieder in QuotaExceededError laufen.
   */
  public bereinigeLocalStorageAltlasten(): void {
    if (typeof window === 'undefined') return;
    try {
      const entfernteSchluessel = [
        'matrixel.openrouter.arch.v1',
        'OR_MODEL_ARCH_STORAGE_KEY',
      ];
      for (const k of entfernteSchluessel) {
        window.localStorage.removeItem(k);
      }
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (/openrouter.*arch/i.test(key)) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignoriere Storage-Zugriffsfehler
    }
  }

  public gibKontext(): OsTreiberKontext {
    return { ...this.kontext };
  }

  public gibAktiveBenutzerId(): string {
    return this.kontext.userId;
  }

  private baueRamKey(bereich: OsSpeicherBereich, schluessel: string, userId = this.kontext.userId): string {
    const owner = bereich === 'user' ? userId : bereich;
    return `${bereich}:${owner}:${schluessel}`;
  }

  private baueListenerKey(bereich: OsSpeicherBereich, schluessel: string): string {
    return `${bereich}:${schluessel}`;
  }

  public abonniereSchluessel(
    bereich: OsSpeicherBereich,
    schluessel: string,
    listener: SchluesselListener
  ): () => void {
    if (bereich === 'user') {
      this.registrierteUserKeys.add(schluessel);
    }
    const lk = this.baueListenerKey(bereich, schluessel);
    let gruppe = this.schluesselListener.get(lk);
    if (!gruppe) {
      gruppe = new Set();
      this.schluesselListener.set(lk, gruppe);
    }
    gruppe.add(listener);
    void this.hydriereSchluessel(bereich, schluessel);
    return () => {
      gruppe?.delete(listener);
    };
  }

  private benachrichtigeSchluessel(bereich: OsSpeicherBereich, schluessel: string): void {
    const gruppe = this.schluesselListener.get(this.baueListenerKey(bereich, schluessel));
    if (!gruppe) return;
    for (const fn of gruppe) {
      try {
        fn();
      } catch {
        // Isoliere Listener-Fehler
      }
    }
  }

  public leseSynchron<T>(bereich: OsSpeicherBereich, schluessel: string): OsSpeicherPaket<T> | null {
    if (bereich === 'user') {
      this.registrierteUserKeys.add(schluessel);
    }
    const rk = this.baueRamKey(bereich, schluessel);
    const eintrag = this.ramSpeicher.get(rk) as OsSpeicherPaket<T> | undefined;
    if (!this.hydriert.has(rk)) {
      void this.hydriereSchluessel(bereich, schluessel);
    }
    return eintrag ?? null;
  }

  public setzeNurImRamFallsLeer<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    daten: T,
    updatedAt: number
  ): void {
    const rk = this.baueRamKey(bereich, schluessel);
    if (this.ramSpeicher.has(rk)) return;
    const ownerId = bereich === 'user' ? this.kontext.userId : bereich;
    this.ramSpeicher.set(rk, {
      key: schluessel,
      scope: bereich,
      ownerId,
      updatedAt,
      data: daten,
    });
  }

  public schreibe<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    daten: T,
    updatedAt = Date.now()
  ): void {
    if (bereich === 'user') {
      this.registrierteUserKeys.add(schluessel);
    }
    const aufnahmeKontext: OsTreiberKontext = { ...this.kontext };
    const rk = this.baueRamKey(bereich, schluessel, aufnahmeKontext.userId);
    const ownerId = bereich === 'user' ? aufnahmeKontext.userId : bereich;

    const paket: OsSpeicherPaket<T> = {
      key: schluessel,
      scope: bereich,
      ownerId,
      updatedAt,
      data: daten,
    };
    this.ramSpeicher.set(rk, paket);
    this.hydriert.add(rk);

    const bestehenderTimer = this.schreibTimer.get(rk);
    if (bestehenderTimer) {
      clearTimeout(bestehenderTimer);
    }

    const timer = setTimeout(() => {
      this.schreibTimer.delete(rk);
      void Promise.all([
        this.ssdTreiber.schreibe(bereich, schluessel, daten, updatedAt, aufnahmeKontext),
        this.idbTreiber.schreibe(bereich, schluessel, daten, updatedAt, aufnahmeKontext),
      ]);
    }, 80);

    this.schreibTimer.set(rk, timer);
  }

  public async hydriereSchluessel(
    bereich: OsSpeicherBereich,
    schluessel: string,
    erzwingeNeu = false
  ): Promise<void> {
    const zielKontext: OsTreiberKontext = { ...this.kontext };
    const rk = this.baueRamKey(bereich, schluessel, zielKontext.userId);
    if (!erzwingeNeu && this.hydriert.has(rk)) return;

    const laufend = this.laufendeHydrierung.get(rk);
    if (laufend) {
      await laufend;
      return;
    }

    const aufgabe = (async () => {
      try {
        const [ssdDok, idbDok] = await Promise.all([
          this.ssdTreiber.lese(bereich, schluessel, zielKontext),
          this.idbTreiber.lese(bereich, schluessel, zielKontext),
        ]);

        let gewinner: OsSpeicherPaket<unknown> | null = null;
        if (ssdDok && idbDok) {
          gewinner = ssdDok.updatedAt >= idbDok.updatedAt ? ssdDok : idbDok;
        } else {
          gewinner = ssdDok || idbDok;
        }

        this.hydriert.add(rk);
        if (!gewinner) return;

        const aktuellImRam = this.ramSpeicher.get(rk);
        if (!aktuellImRam || gewinner.updatedAt >= aktuellImRam.updatedAt) {
          this.ramSpeicher.set(rk, gewinner);
          // Synchronisiere hinterherhaengenden Zweitspeicher automatisch nach
          if (!ssdDok || gewinner.updatedAt > ssdDok.updatedAt) {
            void this.ssdTreiber.schreibe(
              bereich,
              schluessel,
              gewinner.data,
              gewinner.updatedAt,
              zielKontext
            );
          }
          if (!idbDok || gewinner.updatedAt > idbDok.updatedAt) {
            void this.idbTreiber.schreibe(
              bereich,
              schluessel,
              gewinner.data,
              gewinner.updatedAt,
              zielKontext
            );
          }
          if (zielKontext.userId === this.kontext.userId) {
            this.benachrichtigeSchluessel(bereich, schluessel);
          }
        } else if (aktuellImRam.updatedAt > gewinner.updatedAt) {
          // RAM hatte frische Migration/Aenderung -> auf SSD & IDB sichern
          void this.ssdTreiber.schreibe(
            bereich,
            schluessel,
            aktuellImRam.data,
            aktuellImRam.updatedAt,
            zielKontext
          );
          void this.idbTreiber.schreibe(
            bereich,
            schluessel,
            aktuellImRam.data,
            aktuellImRam.updatedAt,
            zielKontext
          );
        }
      } finally {
        this.laufendeHydrierung.delete(rk);
      }
    })();

    this.laufendeHydrierung.set(rk, aufgabe);
    await aufgabe;
  }

  public async setzeAktiveSitzung(userId: string, sessionToken?: string | null): Promise<void> {
    const sauberId = (userId || 'walter').trim().toLowerCase() || 'walter';
    const benutzerGewechselt = sauberId !== this.kontext.userId;

    const neuesToken =
      sessionToken !== undefined
        ? sessionToken
        : benutzerGewechselt
          ? this.leseGespeichertesTokenFuerBenutzer(sauberId)
          : this.kontext.sessionToken;

    this.kontext = {
      userId: sauberId,
      sessionToken: neuesToken,
    };

    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(LAST_USER_ID_KEY, sauberId);
        window.localStorage.setItem(LAST_USER_ID_KEY, sauberId);
        if (neuesToken) {
          window.sessionStorage.setItem(SESSION_TOKEN_KEY, neuesToken);
          window.localStorage.setItem(`${SESSION_TOKEN_KEY}.${sauberId}`, neuesToken);
        }
      } catch {
        // Ignoriere Storage-Quota
      }
    }

    if (benutzerGewechselt) {
      const schluesselListe = Array.from(this.registrierteUserKeys);
      await Promise.all(
        schluesselListe.map((key) => this.hydriereSchluessel('user', key, true))
      );
      for (const key of schluesselListe) {
        this.benachrichtigeSchluessel('user', key);
      }
    }
  }

  private leseGespeichertesTokenFuerBenutzer(userId: string): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(`${SESSION_TOKEN_KEY}.${userId}`) || null;
    } catch {
      return null;
    }
  }
}

export const defaultOsZustandsClient = new OsZustandsClient();
