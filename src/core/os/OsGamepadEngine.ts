export interface OsGamepadZustand {
  anzahl: number;
  namen: string[];
  letzterKnopf: string;
  couchSteuerungAktiv: boolean;
  cursorX: number;
  cursorY: number;
  cursorSichtbar: boolean;
}

const KNOPF_NAMEN: Record<number, string> = {
  0: 'A (Klick)',
  1: 'B (Zurück)',
  2: 'X',
  3: 'Y (Befehls-Bus)',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'Ansicht',
  9: 'Menü',
  12: '▲ Oben',
  13: '▼ Unten',
  14: '◀ Links',
  15: '▶ Rechts',
  16: 'Xbox-Guide',
};

/**
 * Universelle Linux/Browser Gamepad- & Xbox-Controller-Engine (USB & Bluetooth LE).
 * Erlaubt echte Wohnzimmer-Couch-Bedienung (Stick = Zeiger, A = Klick, B = Escape, Steuerkreuz = Scroll)
 * und unterstützt nahtlos auch den Microsoft Adaptive Controller.
 */
export class OsGamepadEngine {
  private zustand: OsGamepadZustand = {
    anzahl: 0,
    namen: [],
    letzterKnopf: '',
    couchSteuerungAktiv: true,
    cursorX: typeof window !== 'undefined' ? Math.round(window.innerWidth / 2) : 600,
    cursorY: typeof window !== 'undefined' ? Math.round(window.innerHeight / 2) : 400,
    cursorSichtbar: false,
  };

  private readonly listeners = new Set<() => void>();
  private rafId: number | null = null;
  private vorKnopfGedrueckt: Record<number, boolean> = {};
  private zeigerEl: HTMLDivElement | null = null;
  private versteckTimer: number | null = null;

  public constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', () => this.aktualisiereGeräte());
      window.addEventListener('gamepaddisconnected', () => this.aktualisiereGeräte());
      this.aktualisiereGeräte();
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    this.aktualisiereGeräte();
    return () => this.listeners.delete(fn);
  }

  public gibZustand(): OsGamepadZustand {
    return this.zustand;
  }

  public setzeCouchSteuerung(aktiv: boolean): void {
    this.zustand = { ...this.zustand, couchSteuerungAktiv: aktiv };
    if (!aktiv && this.zeigerEl) {
      this.zeigerEl.style.display = 'none';
    }
    this.benachrichtige();
  }

  private benachrichtige(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isolieren
      }
    }
  }

  private stelleZeigerElementSicher(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.zeigerEl) {
      const el = document.createElement('div');
      el.setAttribute('data-mx-gamepad-cursor', 'true');
      el.style.cssText =
        'position:fixed;z-index:9999;width:28px;height:28px;margin-left:-14px;margin-top:-14px;' +
        'border-radius:9999px;border:3px solid #34d399;background:rgba(16,185,129,0.22);' +
        'box-shadow:0 0 18px rgba(52,211,153,0.75);pointer-events:none;display:none;transition:transform 60ms ease;';
      document.body.appendChild(el);
      this.zeigerEl = el;
    }
    return this.zeigerEl;
  }

  public aktualisiereGeräte(): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p && p.connected));
    const namen = pads.map((p) => p.id.replace(/\s*\([^)]*\)/g, '').trim() || 'Gamecontroller');
    const geaendert =
      namen.length !== this.zustand.anzahl || namen.join('|') !== this.zustand.namen.join('|');
    if (geaendert) {
      this.zustand = { ...this.zustand, anzahl: namen.length, namen };
      this.benachrichtige();
    }
    if (pads.length > 0 && this.rafId === null) {
      this.starteSchleife();
    }
  }

  private starteSchleife(): void {
    const tick = () => {
      const pads =
        typeof navigator.getGamepads === 'function'
          ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p && p.connected))
          : [];
      if (pads.length === 0) {
        this.rafId = null;
        if (this.zeigerEl) this.zeigerEl.style.display = 'none';
        return;
      }

      const pad = pads[0];
      // Stick-Bewegung (Deadzone 0.16)
      const axX = Math.abs(pad.axes[0] || 0) > 0.16 ? pad.axes[0] : 0;
      const axY = Math.abs(pad.axes[1] || 0) > 0.16 ? pad.axes[1] : 0;

      if (this.zustand.couchSteuerungAktiv && (axX !== 0 || axY !== 0)) {
        const speed = 11;
        const nx = Math.max(8, Math.min(window.innerWidth - 8, this.zustand.cursorX + axX * speed));
        const ny = Math.max(8, Math.min(window.innerHeight - 8, this.zustand.cursorY + axY * speed));
        this.zustand.cursorX = nx;
        this.zustand.cursorY = ny;
        const el = this.stelleZeigerElementSicher();
        if (el) {
          el.style.display = 'block';
          el.style.left = `${Math.round(nx)}px`;
          el.style.top = `${Math.round(ny)}px`;
        }
        if (this.versteckTimer) window.clearTimeout(this.versteckTimer);
        this.versteckTimer = window.setTimeout(() => {
          if (this.zeigerEl) this.zeigerEl.style.display = 'none';
        }, 5000);
      }

      // Knöpfe prüfen (Flankenerkennung)
      pad.buttons.forEach((btn, idx) => {
        const gedrueckt = btn.pressed || btn.value > 0.65;
        const vorher = Boolean(this.vorKnopfGedrueckt[idx]);
        this.vorKnopfGedrueckt[idx] = gedrueckt;

        if (gedrueckt && !vorher) {
          const name = KNOPF_NAMEN[idx] || `Taste ${idx + 1}`;
          this.zustand = { ...this.zustand, letzterKnopf: name };
          this.benachrichtige();

          if (this.zustand.couchSteuerungAktiv) {
            this.fuehreKnopfAktionAus(idx);
          }
        }
      });

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private fuehreKnopfAktionAus(idx: number): void {
    if (idx === 0) {
      // A-Taste: Klick auf Element unter Couch-Zeiger
      const ziel = document.elementFromPoint(this.zustand.cursorX, this.zustand.cursorY) as HTMLElement | null;
      if (ziel) {
        const klickbar = (ziel.closest('button, a, input, select, [role="button"]') as HTMLElement) || ziel;
        klickbar.focus?.();
        klickbar.click();
        if (this.zeigerEl) {
          this.zeigerEl.style.transform = 'scale(0.75)';
          window.setTimeout(() => {
            if (this.zeigerEl) this.zeigerEl.style.transform = 'scale(1)';
          }, 120);
        }
      }
    } else if (idx === 1) {
      // B-Taste: Escape
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else if (idx === 3) {
      // Y-Taste: Strg+K Schnellstarter
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    } else if (idx === 12 || idx === 13) {
      // Steuerkreuz Oben/Unten: Sanft scrollen
      const ziel = document.elementFromPoint(this.zustand.cursorX, this.zustand.cursorY) as HTMLElement | null;
      const scroller = (ziel?.closest('.overflow-y-auto, .overflow-auto') as HTMLElement) || document.scrollingElement;
      scroller?.scrollBy({ top: idx === 12 ? -140 : 140, behavior: 'smooth' });
    }
  }
}

export const defaultOsGamepadEngine = new OsGamepadEngine();
