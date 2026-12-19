import { defaultOsBenutzerDomain } from '../os/OsBenutzerDomain';
import { KiStimmbuchWerkzeuge, type KiStimmbuchDateiStatus, type KiStimmbuchDaten } from './KiStimmbuchSchema';

const LOKAL_FALLBACK_KEY = 'mx_ki_stimmbuch_apk_override_v1';

export class KiStimmbuchClient {
  private aktuellerStatus: KiStimmbuchDateiStatus = {
    ok: true,
    nutzerDateiPfad: '~/.local/share/matrixel/system/ki-stimmbuch.json',
    werksDateiPfad: 'config/ki-stimmbuch.default.json',
    dateiExistiert: false,
    zuletztGeaendertMs: 0,
    parseFehler: null,
    daten: this.ladeLokalenFallback(),
  };
  private readonly listeners = new Set<() => void>();

  private headers(json = true): Record<string, string> {
    return { ...defaultOsBenutzerDomain.gibAuthHeaders(json), 'X-Requested-With': 'Matrixel' };
  }

  private ladeLokalenFallback(): KiStimmbuchDaten {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(LOKAL_FALLBACK_KEY);
        if (raw) return KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(JSON.parse(raw));
      }
    } catch {}
    return KiStimmbuchWerkzeuge.kloneWerksvorlage();
  }

  private speichereLokalenFallback(daten: KiStimmbuchDaten): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LOKAL_FALLBACK_KEY, JSON.stringify(daten));
      }
    } catch {}
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  public gibDaten(): KiStimmbuchDaten {
    return this.aktuellerStatus.daten;
  }

  public gibStatus(): KiStimmbuchDateiStatus {
    return this.aktuellerStatus;
  }

  public async ladeVomServer(): Promise<KiStimmbuchDateiStatus> {
    try {
      const res = await fetch('/api/os/orchester/stimmbuch', { headers: this.headers(false) });
      if (res.ok) {
        const status = (await res.json()) as KiStimmbuchDateiStatus;
        if (status && status.daten) {
          const validiert = KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(status.daten);
          this.aktuellerStatus = { ...status, daten: validiert };
          this.speichereLokalenFallback(validiert);
          this.notify();
          return this.aktuellerStatus;
        }
      }
    } catch {}
    return this.aktuellerStatus;
  }

  public async speichere(daten: KiStimmbuchDaten): Promise<KiStimmbuchDateiStatus> {
    const validiert = KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(daten);
    this.speichereLokalenFallback(validiert);
    try {
      const res = await fetch('/api/os/orchester/stimmbuch', {
        method: 'PUT', headers: this.headers(true), body: JSON.stringify({ daten: validiert }),
      });
      if (res.ok) {
        const status = (await res.json()) as KiStimmbuchDateiStatus;
        this.aktuellerStatus = { ...status, daten: KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(status.daten) };
        this.notify();
        return this.aktuellerStatus;
      }
    } catch {}
    this.aktuellerStatus = { ...this.aktuellerStatus, ok: true, parseFehler: null, zuletztGeaendertMs: Date.now(), daten: validiert };
    this.notify();
    return this.aktuellerStatus;
  }

  public async setzeZurueck(): Promise<KiStimmbuchDateiStatus> {
    const werk = KiStimmbuchWerkzeuge.kloneWerksvorlage();
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.removeItem(LOKAL_FALLBACK_KEY);
      const res = await fetch('/api/os/orchester/stimmbuch/reset', { method: 'POST', headers: this.headers(true) });
      if (res.ok) {
        const status = (await res.json()) as KiStimmbuchDateiStatus;
        this.aktuellerStatus = { ...status, daten: KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(status.daten) };
        this.notify();
        return this.aktuellerStatus;
      }
    } catch {}
    this.aktuellerStatus = { ...this.aktuellerStatus, ok: true, parseFehler: null, zuletztGeaendertMs: Date.now(), daten: werk };
    this.notify();
    return this.aktuellerStatus;
  }
}

export const defaultKiStimmbuchClient = new KiStimmbuchClient();
