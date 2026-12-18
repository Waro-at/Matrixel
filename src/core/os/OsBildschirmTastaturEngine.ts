export class OsBildschirmTastaturEngine {
  private offen = false;
  private gross = false;
  private zielEl: HTMLInputElement | HTMLTextAreaElement | null = null;
  private readonly listeners = new Set<() => void>();

  public constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('focusin', (e) => {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
          const inp = t as HTMLInputElement | HTMLTextAreaElement;
          if (!['checkbox', 'radio', 'file', 'range', 'color'].includes((inp as HTMLInputElement).type)) {
            this.zielEl = inp;
          }
        }
      });
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) { try { fn(); } catch {} }
  }

  public gibZustand() {
    return { offen: this.offen, gross: this.gross };
  }

  public schalteOffen(ziel?: boolean): void {
    this.offen = ziel !== undefined ? ziel : !this.offen;
    this.notify();
  }

  public schalteGross(): void {
    this.gross = !this.gross;
    this.notify();
  }

  public sendeTaste(taste: string): void {
    const el = this.zielEl;
    if (!el) return;
    el.focus();

    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    const alt = el.value || '';
    const start = el.selectionStart ?? alt.length;
    const ende = el.selectionEnd ?? alt.length;

    let neu = alt;
    let cursor = start;

    if (taste === 'BACKSPACE') {
      if (start !== ende) {
        neu = alt.slice(0, start) + alt.slice(ende);
        cursor = start;
      } else if (start > 0) {
        neu = alt.slice(0, start - 1) + alt.slice(ende);
        cursor = start - 1;
      }
    } else if (taste === 'ENTER') {
      if (el.tagName === 'TEXTAREA') {
        neu = alt.slice(0, start) + '\n' + alt.slice(ende);
        cursor = start + 1;
      } else {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        el.form?.requestSubmit?.();
        return;
      }
    } else {
      const zeichen = this.gross ? taste.toUpperCase() : taste;
      neu = alt.slice(0, start) + zeichen + alt.slice(ende);
      cursor = start + zeichen.length;
    }

    if (setter) setter.call(el, neu);
    else el.value = neu;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    try { el.setSelectionRange(cursor, cursor); } catch {}
  }
}

export const defaultOsBildschirmTastaturEngine = new OsBildschirmTastaturEngine();
