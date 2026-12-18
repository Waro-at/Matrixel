import { defaultOsZustandsClient } from './storage/OsZustandsClient';

export interface BildschirmLupeZustand {
  zoomProzent: number;
  folgeLinseAktiv: boolean;
}

const SPEICHER_KEY = 'os.magnifier.v1';

/**
 * Systemweite Bildschirmlupe & Wohnzimmer-Skalierung (100 % bis 160 % + schwebende Fadenkreuz-Lupe).
 * Funktioniert komplett ohne Fremd-Desktop direkt im Kiosk-Browser.
 */
export class OsBildschirmLupeEngine {
  private zustand: BildschirmLupeZustand = { zoomProzent: 100, folgeLinseAktiv: false };
  private readonly listeners = new Set<() => void>();
  private linseEl: HTMLDivElement | null = null;

  public constructor() {
    if (typeof window !== 'undefined') {
      const gespeicherter = defaultOsZustandsClient.leseSynchron<BildschirmLupeZustand>('user', SPEICHER_KEY);
      if (gespeicherter?.data?.zoomProzent) {
        this.zustand = gespeicherter.data;
        this.wendeZoomAn();
      }
      window.addEventListener('pointermove', (e) => this.bewegeLinse(e.clientX, e.clientY), { passive: true });
      window.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === '+' || e.key === '=')) {
          e.preventDefault();
          this.setzeZoom(this.zustand.zoomProzent + 15);
        } else if (e.altKey && e.key === '-') {
          e.preventDefault();
          this.setzeZoom(this.zustand.zoomProzent - 15);
        } else if (e.altKey && e.key.toLowerCase() === 'l') {
          e.preventDefault();
          this.schalteFolgeLinse(!this.zustand.folgeLinseAktiv);
        }
      });
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public gibZustand(): BildschirmLupeZustand {
    return this.zustand;
  }

  public setzeZoom(prozent: number): void {
    const sicher = Math.max(90, Math.min(175, Math.round(prozent)));
    this.zustand = { ...this.zustand, zoomProzent: sicher };
    this.wendeZoomAn();
    defaultOsZustandsClient.schreibe('user', SPEICHER_KEY, this.zustand);
    this.benachrichtige();
  }

  public schalteFolgeLinse(aktiv: boolean): void {
    this.zustand = { ...this.zustand, folgeLinseAktiv: aktiv };
    this.aktualisiereLinseDom();
    defaultOsZustandsClient.schreibe('user', SPEICHER_KEY, this.zustand);
    this.benachrichtige();
  }

  private wendeZoomAn(): void {
    if (typeof document === 'undefined') return;
    document.documentElement.style.fontSize = `${(this.zustand.zoomProzent / 100) * 16}px`;
  }

  private aktualisiereLinseDom(): void {
    if (typeof document === 'undefined') return;
    if (!this.zustand.folgeLinseAktiv) {
      if (this.linseEl) this.linseEl.style.display = 'none';
      return;
    }
    if (!this.linseEl) {
      const el = document.createElement('div');
      el.setAttribute('data-mx-magnifier-lens', 'true');
      el.style.cssText =
        'position:fixed;z-index:9998;width:190px;height:190px;margin-left:-95px;margin-top:-95px;' +
        'border-radius:9999px;border:3px solid #fbbf24;box-shadow:0 0 35px rgba(251,191,36,0.55),inset 0 0 22px rgba(251,191,36,0.35);' +
        'pointer-events:none;backdrop-filter:contrast(1.18) brightness(1.06);display:flex;align-items:flex-end;justify-content:center;padding-bottom:8px;';
      el.innerHTML = '<span style="background:#09090b;color:#fde68a;font-size:10px;font-weight:800;padding:2px 8px;border-radius:99px;">🔍 Fokus-Ring (Alt+L)</span>';
      document.body.appendChild(el);
      this.linseEl = el;
    }
    this.linseEl.style.display = 'flex';
  }

  private bewegeLinse(x: number, y: number): void {
    if (!this.zustand.folgeLinseAktiv || !this.linseEl) return;
    this.linseEl.style.left = `${x}px`;
    this.linseEl.style.top = `${y}px`;
  }

  private benachrichtige(): void {
    for (const fn of this.listeners) {
      try { fn(); } catch { /* ignore */ }
    }
  }
}

export const defaultOsBildschirmLupeEngine = new OsBildschirmLupeEngine();
