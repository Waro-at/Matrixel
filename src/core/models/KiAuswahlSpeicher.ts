import type { MxModelEntry } from './ModelRegistry';

const FAVORITEN_STORAGE_KEY = 'matrixel_ki_favoriten_v1';
const ORT_SPEICHER_STORAGE_KEY = 'matrixel_ki_ort_speicher_v1';

export const KI_ORT_AUTO_SENTINEL = '__mx_auto__';

export interface KiOrtEintrag {
  value: string;
  updatedAt: number;
}

export interface DreistufigeModellGruppen {
  standard: MxModelEntry[];
  favoriten: MxModelEntry[];
  weitere: MxModelEntry[];
}

type SpeicherListener = () => void;

/**
 * Zentrale OOP-Instanz für:
 * 1. ⭐ KI-Favoriten (synchron über alle <MxModelSelector /> & den Haupt-Header)
 * 2. 🕘 Orts-Gedächtnis (jeder Auswahl-Ort merkt sich automatisch seine letzte KI-Wahl)
 * 3. 📌 3-Stufen-Sortierung: Standard-KI (#1) -> Favoriten (#2) -> Weitere Modelle (#3)
 */
export class KiAuswahlSpeicher {
  private static instance: KiAuswahlSpeicher | null = null;

  private favoriten = new Set<string>();
  private orte: Record<string, KiOrtEintrag> = {};
  private listeners = new Set<SpeicherListener>();
  private version = 0;

  private constructor() {
    this.ladeAusStorage();
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (
          e.key === FAVORITEN_STORAGE_KEY ||
          e.key === ORT_SPEICHER_STORAGE_KEY ||
          e.key === 'matrixel_default_model'
        ) {
          this.ladeAusStorage();
          this.benachrichtige();
        }
      });
      window.addEventListener('matrixel:default-ai-changed', () => {
        this.benachrichtige();
      });
    }
  }

  public static getInstance(): KiAuswahlSpeicher {
    if (!KiAuswahlSpeicher.instance) {
      KiAuswahlSpeicher.instance = new KiAuswahlSpeicher();
    }
    return KiAuswahlSpeicher.instance;
  }

  public static normalisiereKey(raw: string): string {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    return trimmed.startsWith('gemini-cloud::')
      ? trimmed.slice('gemini-cloud::'.length)
      : trimmed;
  }

  private ladeAusStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const rawFav = window.localStorage.getItem(FAVORITEN_STORAGE_KEY);
      if (rawFav) {
        const parsed = JSON.parse(rawFav);
        if (Array.isArray(parsed)) {
          this.favoriten = new Set(
            parsed
              .map((item) => KiAuswahlSpeicher.normalisiereKey(String(item || '')))
              .filter(Boolean)
          );
        }
      }
    } catch {
      // Speicher-Schutz
    }
    try {
      const rawOrte = window.localStorage.getItem(ORT_SPEICHER_STORAGE_KEY);
      if (rawOrte) {
        const parsed = JSON.parse(rawOrte);
        if (parsed && typeof parsed === 'object') {
          this.orte = parsed as Record<string, KiOrtEintrag>;
        }
      }
    } catch {
      // Speicher-Schutz
    }
  }

  private speichereFavoriten(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        FAVORITEN_STORAGE_KEY,
        JSON.stringify(Array.from(this.favoriten))
      );
    } catch {
      // Quota-Schutz
    }
  }

  private speichereOrte(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(ORT_SPEICHER_STORAGE_KEY, JSON.stringify(this.orte));
    } catch {
      // Quota-Schutz
    }
  }

  public subscribe = (listener: SpeicherListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public gibVersion(): number {
    return this.version;
  }

  public benachrichtige(): void {
    this.version += 1;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Listener-Fehler isolieren
      }
    }
  }

  public istFavorit(key: string, modelId?: string, providerId?: string): boolean {
    const cleanKey = KiAuswahlSpeicher.normalisiereKey(key);
    if (cleanKey && this.favoriten.has(cleanKey)) return true;
    const cleanModel = KiAuswahlSpeicher.normalisiereKey(modelId || '');
    if (cleanModel && this.favoriten.has(cleanModel)) return true;
    if (providerId && cleanModel) {
      if (this.favoriten.has(`${providerId}:${cleanModel}`)) return true;
      if (this.favoriten.has(`${providerId}::${cleanModel}`)) return true;
    }
    return false;
  }

  public schalteFavoritUm(entry: Pick<MxModelEntry, 'key' | 'modelId' | 'providerId'>): boolean {
    const cleanKey = KiAuswahlSpeicher.normalisiereKey(entry.key);
    if (!cleanKey) return false;

    const warFavorit = this.istFavorit(entry.key, entry.modelId, entry.providerId);
    if (warFavorit) {
      this.favoriten.delete(cleanKey);
      const cleanModel = KiAuswahlSpeicher.normalisiereKey(entry.modelId);
      if (cleanModel) {
        this.favoriten.delete(cleanModel);
        if (entry.providerId) {
          this.favoriten.delete(`${entry.providerId}:${cleanModel}`);
          this.favoriten.delete(`${entry.providerId}::${cleanModel}`);
        }
      }
    } else {
      this.favoriten.add(cleanKey);
    }

    this.speichereFavoriten();
    this.benachrichtige();
    return !warFavorit;
  }

  public merkeOrtAuswahl(ortId: string, rawValue: string, autoValue = ''): void {
    const cleanOrt = (ortId || '').trim();
    if (!cleanOrt) return;
    const trimmedVal = (rawValue || '').trim();
    const gespeicherterWert =
      !trimmedVal || trimmedVal === autoValue || trimmedVal === 'auto'
        ? KI_ORT_AUTO_SENTINEL
        : KiAuswahlSpeicher.normalisiereKey(trimmedVal);

    this.orte[cleanOrt] = {
      value: gespeicherterWert,
      updatedAt: Date.now(),
    };
    this.speichereOrte();
    this.benachrichtige();
  }

  public gibOrtAuswahl(ortId?: string): string | null {
    const cleanOrt = (ortId || '').trim();
    if (!cleanOrt) return null;
    return this.orte[cleanOrt]?.value ?? null;
  }

  public sortiereModelleDreistufig(
    entries: MxModelEntry[],
    istStandardFn?: (entry: MxModelEntry) => boolean
  ): DreistufigeModellGruppen {
    const standard: MxModelEntry[] = [];
    const favoriten: MxModelEntry[] = [];
    const weitere: MxModelEntry[] = [];

    for (const entry of entries) {
      if (istStandardFn && istStandardFn(entry)) {
        standard.push(entry);
      } else if (this.istFavorit(entry.key, entry.modelId, entry.providerId)) {
        favoriten.push(entry);
      } else {
        weitere.push(entry);
      }
    }

    return { standard, favoriten, weitere };
  }
}

export const defaultKiAuswahlSpeicher = KiAuswahlSpeicher.getInstance();
