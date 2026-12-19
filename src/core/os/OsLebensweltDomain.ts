import { defaultOsBenutzerDomain } from './OsBenutzerDomain';
import { defaultOsZustandsClient } from './storage/OsZustandsClient';

export type OsLebensweltId = 'kinder' | 'wohnzimmer' | 'hacker' | 'barrierefrei';

export interface OsLebensweltOption {
  readonly id: OsLebensweltId;
  readonly icon: string;
  readonly labelKey: string;
  readonly shortKey: string;
}

interface PersistierteLebenswelt {
  modus: OsLebensweltId;
  updatedAt: number;
}

const LEBENSWELT_SSD_KEY = 'os.lebenswelt.modus.v1';
export const LEBENSWELT_CHANGED_EVENT = 'matrixel:lebenswelt-changed';

export const OS_LEBENSWELT_OPTIONEN: readonly OsLebensweltOption[] = [
  {
    id: 'kinder',
    icon: '🖍️',
    labelKey: 'settings.lebenswelt.kinder',
    shortKey: 'settings.lebenswelt.kinderShort',
  },
  {
    id: 'wohnzimmer',
    icon: '🛋️',
    labelKey: 'settings.lebenswelt.wohnzimmer',
    shortKey: 'settings.lebenswelt.wohnzimmerShort',
  },
  {
    id: 'hacker',
    icon: '💻',
    labelKey: 'settings.lebenswelt.hacker',
    shortKey: 'settings.lebenswelt.hackerShort',
  },
  {
    id: 'barrierefrei',
    icon: '🐯',
    labelKey: 'settings.lebenswelt.barrierefrei',
    shortKey: 'settings.lebenswelt.barrierefreiShort',
  },
];

export class OsLebensweltDomain {
  private modus: OsLebensweltId;
  private tigerentenLiveAktiv = false;
  private readonly listeners = new Set<() => void>();

  public constructor() {
    this.modus = this.ermittleInitialModus();
    this.bindeWindowEvents();
  }

  private ermittleInitialModus(): OsLebensweltId {
    const gespeichert = defaultOsZustandsClient.leseSynchron<PersistierteLebenswelt>(
      'user',
      LEBENSWELT_SSD_KEY
    );
    if (gespeichert?.data?.modus && this.istGueltig(gespeichert.data.modus)) {
      return gespeichert.data.modus;
    }
    const aktUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
    return aktUser.rolle === 'kind' ? 'kinder' : 'wohnzimmer';
  }

  private istGueltig(val: unknown): val is OsLebensweltId {
    return (
      val === 'kinder' ||
      val === 'wohnzimmer' ||
      val === 'hacker' ||
      val === 'barrierefrei'
    );
  }

  private bindeWindowEvents(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('matrixel:tigerenten-state', (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === 'boolean' && this.tigerentenLiveAktiv !== detail.active) {
        this.tigerentenLiveAktiv = detail.active;
        this.benachrichtige();
      }
    });
  }

  public gibOptionen(): readonly OsLebensweltOption[] {
    return OS_LEBENSWELT_OPTIONEN;
  }

  public gibModus(): OsLebensweltId {
    return this.modus;
  }

  public istTigerentenAktiv(): boolean {
    return this.tigerentenLiveAktiv;
  }

  public istBarrierefreiPriorisiert(): boolean {
    return this.modus === 'barrierefrei' || this.tigerentenLiveAktiv;
  }

  public async hydriereFuerAktivenBenutzer(): Promise<OsLebensweltId> {
    await defaultOsZustandsClient.hydriereSchluessel('user', LEBENSWELT_SSD_KEY);
    const frisch = defaultOsZustandsClient.leseSynchron<PersistierteLebenswelt>(
      'user',
      LEBENSWELT_SSD_KEY
    );
    const aktUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
    const naechster: OsLebensweltId =
      frisch?.data?.modus && this.istGueltig(frisch.data.modus)
        ? frisch.data.modus
        : aktUser.rolle === 'kind'
        ? 'kinder'
        : 'wohnzimmer';
    if (naechster !== this.modus) {
      this.modus = naechster;
      this.benachrichtige();
    }
    return this.modus;
  }

  public setzeModus(next: OsLebensweltId): void {
    if (!this.istGueltig(next)) return;
    const vorher = this.modus;
    this.modus = next;
    defaultOsZustandsClient.schreibe<PersistierteLebenswelt>('user', LEBENSWELT_SSD_KEY, {
      modus: next,
      updatedAt: Date.now(),
    });

    if (typeof window !== 'undefined') {
      if (next === 'barrierefrei') {
        window.dispatchEvent(
          new CustomEvent('matrixel:toggle-tigerenten', { detail: { forceState: true } })
        );
      } else if (vorher === 'barrierefrei' && this.tigerentenLiveAktiv) {
        window.dispatchEvent(
          new CustomEvent('matrixel:toggle-tigerenten', { detail: { forceState: false } })
        );
      }
      window.dispatchEvent(
        new CustomEvent(LEBENSWELT_CHANGED_EVENT, { detail: { modus: next } })
      );
    }
    this.benachrichtige();
  }

  public abonniere(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private benachrichtige(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Listener-Fehler isolieren
      }
    }
  }
}

export const defaultOsLebensweltDomain = new OsLebensweltDomain();
