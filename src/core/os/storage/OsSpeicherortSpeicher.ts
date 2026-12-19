import { defaultOsZustandsClient } from './OsZustandsClient';

export type MatrixelSpeicherortTyp = 'atelier' | 'screenshots' | 'dokumente';

export interface MatrixelSpeicherorteState {
  atelier: string;
  screenshots: string;
  dokumente: string;
}

const STORAGE_KEY = 'matrixel_os_speicherorte_v1';
const CHANGE_EVENT = 'matrixel:speicherorte-changed';

const DEFAULT_STATE: MatrixelSpeicherorteState = {
  atelier: 'Atelier',
  screenshots: 'Screenshots',
  dokumente: 'Dokumente',
};

export function sanitizeRelHeimatDir(raw: string, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..' && !seg.startsWith('.trash'))
    .join('/');
  return cleaned || fallback;
}

export class OsSpeicherortSpeicher {
  private cache: MatrixelSpeicherorteState | null = null;

  public constructor() {
    void defaultOsZustandsClient.hydriereSchluessel('user' as any, STORAGE_KEY).then(() => {
      this.cache = null;
    }).catch(() => {});
  }

  public ladeAlle(): MatrixelSpeicherorteState {
    if (this.cache) return { ...this.cache };
    try {
      const paket = defaultOsZustandsClient.leseSynchron<MatrixelSpeicherorteState>('user' as any, STORAGE_KEY);
      const raw =
        paket?.data ??
        (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object') {
          this.cache = {
            atelier: sanitizeRelHeimatDir((parsed as any).atelier, DEFAULT_STATE.atelier),
            screenshots: sanitizeRelHeimatDir((parsed as any).screenshots, DEFAULT_STATE.screenshots),
            dokumente: sanitizeRelHeimatDir((parsed as any).dokumente, DEFAULT_STATE.dokumente),
          };
          return { ...this.cache };
        }
      }
    } catch {}
    this.cache = { ...DEFAULT_STATE };
    return { ...this.cache };
  }

  public gibOrdner(typ: MatrixelSpeicherortTyp): string {
    return this.ladeAlle()[typ];
  }

  public setzeOrdner(typ: MatrixelSpeicherortTyp, relOrdner: string): MatrixelSpeicherorteState {
    const aktuell = this.ladeAlle();
    const sauber = sanitizeRelHeimatDir(relOrdner, DEFAULT_STATE[typ]);
    const neu: MatrixelSpeicherorteState = { ...aktuell, [typ]: sauber };
    this.cache = neu;
    try { defaultOsZustandsClient.schreibe('user' as any, STORAGE_KEY, neu); } catch {}
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(neu)); } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: neu }));
    }
    return { ...neu };
  }

  public abonniere(listener: (state: MatrixelSpeicherorteState) => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const handler = () => listener(this.ladeAlle());
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }
}

export const defaultOsSpeicherortSpeicher = new OsSpeicherortSpeicher();
