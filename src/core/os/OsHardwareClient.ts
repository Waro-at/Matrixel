import { translateGlobal } from '../../i18n/LanguageContext';
import { defaultOsBenutzerDomain } from './OsBenutzerDomain';

export interface OsAudioSnapshot {
  verfuegbar: boolean;
  backend: string;
  lautstaerkeProzent: number;
  stumm: boolean;
  mikroStumm: boolean;
  ausgabeGeraet: string;
}

export interface OsLaufwerkSnapshot {
  geraetPfad: string;
  name: string;
  label: string;
  dateisystem: string;
  gesamtGb: number;
  freiGb: number;
  belegtProzent: number;
  mountpunkt: string;
  eingehaengt?: boolean;
  istWechselmedium: boolean;
  modell?: string;
}

export interface OsNetzwerkSnapshot {
  online: boolean;
  lanIp: string | null;
  aktiveVerbindung: string;
  verbindungstyp: 'ethernet' | 'wifi' | 'loopback';
  wlanSignalProzent?: number;
  tailscale: {
    installiert: boolean;
    aktiv: boolean;
    eigeneIp: string | null;
    hostname: string | null;
    peers: Array<{ hostname: string; ip: string; online: boolean }>;
  };
}

export interface OsHardwareOverview {
  verbunden: boolean;
  audio: OsAudioSnapshot;
  netzwerk: OsNetzwerkSnapshot;
  laufwerke: OsLaufwerkSnapshot[];
  power: {
    autoLockMinuten: number;
    bildschirmSparMinuten: number;
  };
  housekeeping?: {
    letzterBericht?: {
      mediaCacheBelegtMb: number;
      vorschaubilderBelegtMb: number;
      papierkorbAbgelaufenEntfernt: number;
    } | null;
  };
}

const LEERER_ZUSTAND: OsHardwareOverview = {
  verbunden: false,
  audio: {
    verfuegbar: false,
    backend: 'none',
    lautstaerkeProzent: 0,
    stumm: false,
    mikroStumm: false,
    ausgabeGeraet: 'Nicht verbunden',
  },
  netzwerk: {
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    lanIp: null,
    aktiveVerbindung: 'Browser',
    verbindungstyp: 'ethernet',
    tailscale: { installiert: false, aktiv: false, eigeneIp: null, hostname: null, peers: [] },
  },
  laufwerke: [],
  power: { autoLockMinuten: 0, bildschirmSparMinuten: 30 },
};

/**
 * Reaktiver OOP-Client fuer Linux-Hardware-Steuerung (Audio, Laufwerke, Netzwerk/Tailscale)
 * sowie den Kiosk-Sperrbildschirm inkl. optionalem Leerlauf-Waechter.
 */
export class OsHardwareClient {
  private zustand: OsHardwareOverview = LEERER_ZUSTAND;
  private gesperrt = false;
  private letzteAktivitaetMs = Date.now();
  private readonly listeners = new Set<() => void>();
  private initialisiert = false;

  public constructor() {
    if (typeof window !== 'undefined') {
      this.starteLeerlaufWaechter();
    }
  }

  private benachrichtige(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isoliere UI-Listener
      }
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    if (!this.initialisiert && typeof window !== 'undefined') {
      this.initialisiert = true;
      void this.ladeUebersicht(false);
    }
    return () => this.listeners.delete(fn);
  }

  public gibZustand(): OsHardwareOverview {
    return this.zustand;
  }

  public istBildschirmGesperrt(): boolean {
    return this.gesperrt;
  }

  public sperreBildschirm(): void {
    this.gesperrt = true;
    this.benachrichtige();
  }

  public async entsperreMitBenutzer(
    userId: string,
    pin?: string
  ): Promise<{ ok: boolean; fehler?: string }> {
    const erg = await defaultOsBenutzerDomain.wechsleBenutzer(userId, pin);
    if (!erg.ok) {
      return erg;
    }
    this.gesperrt = false;
    this.letzteAktivitaetMs = Date.now();
    this.benachrichtige();
    return { ok: true };
  }

  private starteLeerlaufWaechter(): void {
    const merkeAktivitaet = () => {
      this.letzteAktivitaetMs = Date.now();
    };
    window.addEventListener('pointerdown', merkeAktivitaet, { passive: true });
    window.addEventListener('keydown', merkeAktivitaet, { passive: true });

    window.setInterval(() => {
      const autoMin = this.zustand.power.autoLockMinuten;
      if (!this.gesperrt && autoMin > 0) {
        if (Date.now() - this.letzteAktivitaetMs >= autoMin * 60 * 1000) {
          this.sperreBildschirm();
        }
      }
    }, 15_000);
  }

  public async ladeUebersicht(frisch = false): Promise<OsHardwareOverview> {
    try {
      const qs = frisch ? '?fresh=true' : '';
      const res = await fetch(`/api/os/hardware/overview${qs}`, {
        method: 'GET',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) return this.zustand;
      const json = (await res.json()) as Partial<OsHardwareOverview> & { ok?: boolean };
      if (!json.ok) return this.zustand;

      this.zustand = {
        verbunden: true,
        audio: json.audio || this.zustand.audio,
        netzwerk: json.netzwerk || this.zustand.netzwerk,
        laufwerke: Array.isArray(json.laufwerke) ? json.laufwerke : [],
        power: json.power || this.zustand.power,
        housekeeping: json.housekeeping,
      };
      this.benachrichtige();
    } catch {
      // Offline / Android-APK ohne lokalen Linux-Host
    }
    return this.zustand;
  }

  public async setzeAudio(aktion: {
    volume?: number;
    mute?: boolean | 'toggle';
    micMute?: boolean | 'toggle';
  }): Promise<void> {
    if (typeof aktion.volume === 'number') {
      this.zustand = {
        ...this.zustand,
        audio: { ...this.zustand.audio, lautstaerkeProzent: aktion.volume },
      };
      this.benachrichtige();
    }
    try {
      const res = await fetch('/api/os/hardware/audio', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
        body: JSON.stringify(aktion),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; audio?: OsAudioSnapshot };
      if (json.ok && json.audio) {
        this.zustand = { ...this.zustand, audio: json.audio };
        this.benachrichtige();
      }
    } catch {
      // Ignoriere
    }
  }

  public async haengeLaufwerkEin(
    geraetPfad: string
  ): Promise<{ ok: boolean; nachricht: string }> {
    try {
      const res = await fetch('/api/os/hardware/storage/mount', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
        body: JSON.stringify({ geraetPfad }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        nachricht?: string;
        laufwerke?: OsLaufwerkSnapshot[];
      };
      if (Array.isArray(json.laufwerke)) {
        this.zustand = { ...this.zustand, laufwerke: json.laufwerke };
        this.benachrichtige();
      }
      return {
        ok: Boolean(json.ok),
        nachricht: json.nachricht || translateGlobal('os.storage.mountSuccess', { label: geraetPfad }),
      };
    } catch {
      return { ok: false, nachricht: translateGlobal('os.err.serverUnreachable') };
    }
  }

  public async wirfLaufwerkAus(
    geraetPfad: string
  ): Promise<{ ok: boolean; nachricht: string }> {
    try {
      const res = await fetch('/api/os/hardware/storage/eject', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
        body: JSON.stringify({ geraetPfad }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        nachricht?: string;
        laufwerke?: OsLaufwerkSnapshot[];
      };
      if (Array.isArray(json.laufwerke)) {
        this.zustand = { ...this.zustand, laufwerke: json.laufwerke };
        this.benachrichtige();
      }
      return {
        ok: Boolean(json.ok),
        nachricht: json.nachricht || translateGlobal('os.storage.ejectSuccess', { label: geraetPfad }),
      };
    } catch {
      return { ok: false, nachricht: translateGlobal('os.err.serverUnreachable') };
    }
  }

  public async setzePowerOptionen(optionen: {
    screenOn?: boolean;
    autoLockMinuten?: number;
  }): Promise<void> {
    try {
      const res = await fetch('/api/os/hardware/power-config', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
        body: JSON.stringify(optionen),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
        power?: OsHardwareOverview['power'];
      };
      if (json.ok && json.power) {
        this.zustand = { ...this.zustand, power: json.power };
        this.letzteAktivitaetMs = Date.now();
        this.benachrichtige();
      }
    } catch {
      // Ignoriere
    }
  }

  public async starteSofortWartung(): Promise<string> {
    try {
      const res = await fetch('/api/os/housekeeping/run', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
      });
      if (!res.ok) return translateGlobal('os.err.memberOrAdminOnly');
      await this.ladeUebersicht(true);
      return translateGlobal('os.housekeeping.runSuccess');
    } catch {
      return translateGlobal('os.housekeeping.runFailed');
    }
  }
}

export const defaultOsHardwareClient = new OsHardwareClient();
