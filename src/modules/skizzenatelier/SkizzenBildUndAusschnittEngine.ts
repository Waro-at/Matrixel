import type { HintergrundBildLayout, Punkt, ZeichenElement } from './SkizzenModelle';

export type GriffRichtung = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface AuswahlRechteck {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BildGriffPunkt {
  dir: GriffRichtung;
  x: number;
  y: number;
  cursor: string;
}

/**
 * Autarke OOP-Engine fuer bewegliche/skalierbare Bild-Objekte,
 * WebP-Komprimierung und das Malprogramm-Ausschnitt-Werkzeug (Kopieren & Ausschneiden).
 */
export class SkizzenBildUndAusschnittEngine {
  private readonly bildCache = new Map<string, HTMLImageElement>();
  private onBildGeladenCallback: (() => void) | null = null;

  public setzeNeuzeichnenCallback(cb: (() => void) | null): void {
    this.onBildGeladenCallback = cb;
  }

  public holeGeladenesBild(dataUrl?: string): HTMLImageElement | null {
    if (!dataUrl || typeof Image === 'undefined') return null;
    const cached = this.bildCache.get(dataUrl);
    if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
    const img = new Image();
    img.onload = () => {
      this.onBildGeladenCallback?.();
    };
    img.src = dataUrl;
    this.bildCache.set(dataUrl, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  public async komprimiereBlobZuBildObjekt(
    blob: Blob,
    containerBreite: number,
    containerHoehe: number,
    panOffset: Punkt,
    versatzIndex = 0
  ): Promise<{ dataUrl: string; layout: HintergrundBildLayout }> {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
      reader.readAsDataURL(blob);
    });

    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const natW = img.naturalWidth || img.width || 320;
        const natH = img.naturalHeight || img.height || 240;
        const texScale = Math.min(1, 1600 / Math.max(natW, natH));
        const texW = Math.max(1, Math.round(natW * texScale));
        const texH = Math.max(1, Math.round(natH * texScale));

        const oc = document.createElement('canvas');
        oc.width = texW;
        oc.height = texH;
        const octx = oc.getContext('2d');
        let dataUrl = rawUrl;
        if (octx) {
          octx.drawImage(img, 0, 0, texW, texH);
          const webp = oc.toDataURL('image/webp', 0.84);
          dataUrl = webp.startsWith('data:image/webp') ? webp : oc.toDataURL('image/jpeg', 0.86);
        }

        const availW = Math.max(320, containerBreite - 100);
        const availH = Math.max(240, containerHoehe - 140);
        const viewScale = Math.min(1, Math.min(920, availW) / texW, Math.min(640, availH) / texH);
        const drawW = Math.max(48, Math.round(texW * viewScale));
        const drawH = Math.max(48, Math.round(texH * viewScale));
        const cascade = (versatzIndex % 6) * 26;
        const startX = Math.round((containerBreite - drawW) / 2 - panOffset.x) + cascade;
        const startY = Math.round((containerHoehe - drawH) / 2 - panOffset.y) + cascade;

        this.holeGeladenesBild(dataUrl);
        resolve({
          dataUrl,
          layout: { x: startX, y: startY, width: drawW, height: drawH },
        });
      };
      img.onerror = () => reject(new Error('Ungueltiges Bildformat'));
      img.src = rawUrl;
    });
  }

  public normalisiereRechteck(p0: Punkt, p1: Punkt): AuswahlRechteck {
    const x = Math.min(p0.x, p1.x);
    const y = Math.min(p0.y, p1.y);
    return {
      x,
      y,
      width: Math.abs(p1.x - p0.x),
      height: Math.abs(p1.y - p0.y),
    };
  }

  public rundeWinkelEinrasten(start: Punkt, ziel: Punkt): Punkt {
    const dx = ziel.x - start.x;
    const dy = ziel.y - start.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return ziel;
    const snapRad = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x: Math.round(start.x + Math.cos(snapRad) * dist),
      y: Math.round(start.y + Math.sin(snapRad) * dist),
    };
  }

  public berechneBildBox(el: ZeichenElement): AuswahlRechteck {
    const p0 = el.points[0] || { x: 0, y: 0 };
    const p1 = el.points[1] || { x: p0.x + 200, y: p0.y + 150 };
    return this.normalisiereRechteck(p0, p1);
  }

  public gibSkalierGriffe(box: AuswahlRechteck): BildGriffPunkt[] {
    const mx = box.x + box.width / 2;
    const my = box.y + box.height / 2;
    const r = box.x + box.width;
    const b = box.y + box.height;
    return [
      { dir: 'nw', x: box.x, y: box.y, cursor: 'nwse-resize' },
      { dir: 'n', x: mx, y: box.y, cursor: 'ns-resize' },
      { dir: 'ne', x: r, y: box.y, cursor: 'nesw-resize' },
      { dir: 'e', x: r, y: my, cursor: 'ew-resize' },
      { dir: 'se', x: r, y: b, cursor: 'nwse-resize' },
      { dir: 's', x: mx, y: b, cursor: 'ns-resize' },
      { dir: 'sw', x: box.x, y: b, cursor: 'nesw-resize' },
      { dir: 'w', x: box.x, y: my, cursor: 'ew-resize' },
    ];
  }

  public findeGetroffenenGriff(el: ZeichenElement, pt: Punkt, toleranz = 12): BildGriffPunkt | null {
    if (el.tool !== 'image' && el.tool !== 'rect' && el.tool !== 'circle') return null;
    const box = this.berechneBildBox(el);
    for (const g of this.gibSkalierGriffe(box)) {
      if (Math.hypot(pt.x - g.x, pt.y - g.y) <= toleranz) return g;
    }
    return null;
  }

  public berechneSkaliertesRechteck(
    orig: AuswahlRechteck,
    dir: GriffRichtung,
    dx: number,
    dy: number,
    proportional = false
  ): [Punkt, Punkt] {
    let x1 = orig.x;
    let y1 = orig.y;
    let x2 = orig.x + orig.width;
    let y2 = orig.y + orig.height;

    if (dir.includes('w')) x1 = Math.min(x2 - 24, x1 + dx);
    if (dir.includes('e')) x2 = Math.max(x1 + 24, x2 + dx);
    if (dir.includes('n')) y1 = Math.min(y2 - 24, y1 + dy);
    if (dir.includes('s')) y2 = Math.max(y1 + 24, y2 + dy);

    if (proportional && orig.width > 4 && orig.height > 4 && dir.length === 2) {
      const ratio = orig.width / orig.height;
      const newW = x2 - x1;
      const targetH = Math.max(24, Math.round(newW / ratio));
      if (dir.includes('n')) y1 = y2 - targetH;
      else y2 = y1 + targetH;
    }

    return [
      { x: Math.round(x1), y: Math.round(y1) },
      { x: Math.round(x2), y: Math.round(y2) },
    ];
  }

  public stanzeAusschnittAlsBildElement(
    szenenCanvasOhneGitter: HTMLCanvasElement,
    weltBox: AuswahlRechteck,
    panOffset: Punkt,
    versatzPx = 22
  ): ZeichenElement | null {
    const sx = Math.round(weltBox.x + panOffset.x);
    const sy = Math.round(weltBox.y + panOffset.y);
    const sw = Math.round(weltBox.width);
    const sh = Math.round(weltBox.height);
    if (sw < 8 || sh < 8) return null;

    const cut = document.createElement('canvas');
    cut.width = sw;
    cut.height = sh;
    const cctx = cut.getContext('2d');
    if (!cctx) return null;
    cctx.drawImage(szenenCanvasOhneGitter, sx, sy, sw, sh, 0, 0, sw, sh);
    const webp = cut.toDataURL('image/webp', 0.9);
    const dataUrl = webp.startsWith('data:image/webp') ? webp : cut.toDataURL('image/png');
    this.holeGeladenesBild(dataUrl);

    return {
      id: `img-cut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: 'image',
      color: '#38BDF8',
      width: 3,
      imageDataUrl: dataUrl,
      points: [
        { x: Math.round(weltBox.x + versatzPx), y: Math.round(weltBox.y + versatzPx) },
        { x: Math.round(weltBox.x + weltBox.width + versatzPx), y: Math.round(weltBox.y + weltBox.height + versatzPx) },
      ],
    };
  }
}

export const skizzenBildEngine = new SkizzenBildUndAusschnittEngine();
