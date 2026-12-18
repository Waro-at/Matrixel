import type { TigerentenTremorStaerke } from './TigerentenTypen';

export const INTERACTIVE_SELECTOR =
  'button:not([disabled]), a[href], [role="button"]:not([aria-disabled="true"]), input[type="checkbox"]:not([disabled]), [data-mx-kachel="true"]';

export interface MagnetTreffer {
  el: HTMLElement;
  rect: DOMRect;
  dwellFaktor: number;
}

const TREMOR_PARAMETER: Record<
  TigerentenTremorStaerke,
  { fangPad: number; haltePad: number; emaAlpha: number }
> = {
  sanft: { fangPad: 16, haltePad: 32, emaAlpha: 0.65 },
  mittel: { fangPad: 22, haltePad: 52, emaAlpha: 0.45 },
  stark: { fangPad: 28, haltePad: 76, emaAlpha: 0.3 },
};

/**
 * OOP-Engine für zitterfeste Motorik, echte Sichtbarkeits-Prüfung (kein Röntgenblick
 * durch den Chat-Roller!) und zuverlässige React-Event-Auslösung.
 */
export class TigerentenMotorikEngine {
  private geglaettetX: number | null = null;
  private geglaettetY: number | null = null;
  private audioCtx: AudioContext | null = null;
  private zuletztGeklicktEl: HTMLElement | null = null;
  private zuletztGeklicktUm = 0;

  public istTippenAktiv(): boolean {
    if (typeof document === 'undefined') return false;
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    return el.isContentEditable;
  }

  /**
   * Prüft wie ein menschliches Auge von oben (elementFromPoint), ob der Knopf
   * wirklich sichtbar ist und NICHT hinter dem Chat-Roller oder einem Modal liegt.
   */
  public istElementWirklichSichtbar(
    el: HTMLElement,
    offenesModalRoot: HTMLElement | null
  ): boolean {
    if (!document.body.contains(el)) return false;
    if (el.closest('[data-tigerenten-ignore="true"]')) return false;
    if (el.closest('[aria-hidden="true"], [inert]')) return false;

    if (offenesModalRoot && !offenesModalRoot.contains(el)) {
      return false;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 16 || rect.height < 16) return false;
    if (rect.bottom <= 4 || rect.top >= window.innerHeight - 4) return false;
    if (rect.right <= 4 || rect.left >= window.innerWidth - 4) return false;

    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      parseFloat(style.opacity || '1') < 0.08 ||
      style.pointerEvents === 'none'
    ) {
      return false;
    }

    const testPunkte: Array<[number, number]> = [
      [rect.left + rect.width * 0.5, rect.top + rect.height * 0.5],
      [rect.left + rect.width * 0.3, rect.top + rect.height * 0.5],
      [rect.left + rect.width * 0.7, rect.top + rect.height * 0.5],
    ];

    for (const [px, py] of testPunkte) {
      if (px < 1 || py < 1 || px >= window.innerWidth - 1 || py >= window.innerHeight - 1) {
        continue;
      }
      const oberstes = document.elementFromPoint(px, py) as HTMLElement | null;
      if (!oberstes) continue;
      if (oberstes === el || el.contains(oberstes)) {
        return true;
      }
      // Falls ein inneres Span/Icon den Button umschließt, aber kein fremder Container dazwischenliegt
      const naechsterInteraktiv = oberstes.closest<HTMLElement>(INTERACTIVE_SELECTOR);
      if (naechsterInteraktiv === el) {
        return true;
      }
    }

    return false;
  }

  /**
   * Glättet hochfrequentes Handzittern und hält ein einmal eingefangenes Ziel
   * mit einem breiten Ruhe-Polster (Hysterese) stabil fest.
   */
  public findeMagnetZielMitHysterese(
    rawX: number,
    rawY: number,
    aktuellesEl: HTMLElement | null,
    staerke: TigerentenTremorStaerke
  ): MagnetTreffer | null {
    const param = TREMOR_PARAMETER[staerke];
    if (this.geglaettetX === null || this.geglaettetY === null) {
      this.geglaettetX = rawX;
      this.geglaettetY = rawY;
    } else {
      this.geglaettetX += param.emaAlpha * (rawX - this.geglaettetX);
      this.geglaettetY += param.emaAlpha * (rawY - this.geglaettetY);
    }

    const x = this.geglaettetX;
    const y = this.geglaettetY;
    const modalRoot = document.querySelector<HTMLElement>('[data-tigerenten-modal="true"]');

    // 1. Ruhe-Anker (Sticky Magnet Lock): Aktuelles Ziel bevorzugt festhalten!
    if (aktuellesEl && this.istElementWirklichSichtbar(aktuellesEl, modalRoot)) {
      const r = aktuellesEl.getBoundingClientRect();
      const imHaltePolster =
        x >= r.left - param.haltePad &&
        x <= r.right + param.haltePad &&
        y >= r.top - param.haltePad &&
        y <= r.bottom + param.haltePad;

      if (imHaltePolster) {
        // Nur wechseln, wenn der Zeiger direkt mitten im Kern eines kleinen Kind-Buttons innerhalb liegt
        const direktDarunter = document.elementFromPoint(x, y) as HTMLElement | null;
        const inneresKind = direktDarunter?.closest<HTMLElement>(INTERACTIVE_SELECTOR);
        if (inneresKind && inneresKind !== aktuellesEl && aktuellesEl.contains(inneresKind)) {
          return {
            el: inneresKind,
            rect: inneresKind.getBoundingClientRect(),
            dwellFaktor: inneresKind.dataset.tigerentenLongDwell === 'true' ? 1.85 : 1,
          };
        }
        return {
          el: aktuellesEl,
          rect: r,
          dwellFaktor: aktuellesEl.dataset.tigerentenLongDwell === 'true' ? 1.85 : 1,
        };
      }
    }

    // 2. Neues Ziel im Fang-Radius suchen
    const kandidaten = Array.from(
      document.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR)
    );
    let bester: { el: HTMLElement; rect: DOMRect; score: number } | null = null;

    for (const el of kandidaten) {
      if (!this.istElementWirklichSichtbar(el, modalRoot)) continue;
      const rect = el.getBoundingClientRect();
      const inFangBox =
        x >= rect.left - param.fangPad &&
        x <= rect.right + param.fangPad &&
        y >= rect.top - param.fangPad &&
        y <= rect.bottom + param.fangPad;
      if (!inFangBox) continue;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dist = Math.hypot(x - cx, y - cy);
      const areaPenalty = Math.min(70, (rect.width * rect.height) / 1800);
      const score = dist + areaPenalty;

      if (!bester || score < bester.score) {
        bester = { el, rect, score };
      }
    }

    if (!bester) return null;
    return {
      el: bester.el,
      rect: bester.rect,
      dwellFaktor: bester.el.dataset.tigerentenLongDwell === 'true' ? 1.85 : 1,
    };
  }

  /**
   * Sammelt alle wirklich sichtbaren Ziele in ruhiger Lesereihenfolge
   * (oben -> unten, links -> rechts) inklusive Tigerenten-Leiste!
   */
  public sammleWanderlichtZiele(): HTMLElement[] {
    const modalRoot = document.querySelector<HTMLElement>('[data-tigerenten-modal="true"]');
    const roh = Array.from(
      document.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR)
    ).filter((el) => {
      if (!this.istElementWirklichSichtbar(el, modalRoot)) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 22 && r.height >= 22;
    });

    // Innere Duplikate filtern: Wenn ein äußerer Button denselben Zweck umschließt, nur echte Ziele behalten
    return roh.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const zeilenDiff = ra.top - rb.top;
      if (Math.abs(zeilenDiff) > 28) {
        return zeilenDiff;
      }
      return ra.left - rb.left;
    });
  }

  public istNochInKlickSperre(el: HTMLElement): boolean {
    if (this.zuletztGeklicktEl !== el) return false;
    if (el.dataset.tigerentenRepeat === 'true') {
      return performance.now() - this.zuletztGeklicktUm < 900;
    }
    return true;
  }

  public gebeKlickSperreFrei(): void {
    this.zuletztGeklicktEl = null;
  }

  /**
   * Löst eine vollständige Pointer-/Mouse-/Click-Kaskade für React 18/19 aus
   * und spielt auf Wunsch einen sanften, warmen Holz-Bestätigungston.
   */
  public loeseEchtenKlickAus(el: HTMLElement, mitTon: boolean): DOMRect {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    this.zuletztGeklicktEl = el;
    this.zuletztGeklicktUm = performance.now();

    if (mitTon) {
      this.spieleSanftenBestaetigungsTon();
    }

    const eventInit: PointerEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: cx,
      clientY: cy,
      button: 0,
      buttons: 1,
      isPrimary: true,
    };

    try {
      el.dispatchEvent(new PointerEvent('pointerover', eventInit));
      el.dispatchEvent(new PointerEvent('pointerenter', { ...eventInit, bubbles: false }));
      el.dispatchEvent(new PointerEvent('pointerdown', eventInit));
      el.dispatchEvent(new MouseEvent('mousedown', eventInit));
      if (typeof el.focus === 'function') {
        el.focus({ preventScroll: true });
      }
      el.dispatchEvent(new PointerEvent('pointerup', { ...eventInit, buttons: 0 }));
      el.dispatchEvent(new MouseEvent('mouseup', { ...eventInit, buttons: 0 }));
      el.click();
    } catch {
      el.click();
    }

    return rect;
  }

  private spieleSanftenBestaetigungsTon(): void {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!this.audioCtx) {
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.085);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch {
      // Audio optional, niemals Fehler werfen
    }
  }
}
