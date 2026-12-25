import {
  PAPIER_STIMMUNGEN,
  type HintergrundBildLayout,
  type PapierLineaturId,
  type PapierStimmungId,
  type Punkt,
  type SkizzenModusId,
  type ZeichenElement,
} from './SkizzenModelle';
import { skizzenBildEngine, type AuswahlRechteck } from './SkizzenBildUndAusschnittEngine';

export class LeinwandZeichenEngine {
  private tinteCanvas: HTMLCanvasElement | null = null;
  public messeTextBlock(
    ctx: CanvasRenderingContext2D,
    el: ZeichenElement
  ): { x: number; y: number; width: number; height: number; lines: string[]; lineHeight: number; fontSize: number } {
    const p0 = el.points[0] || { x: 40, y: 40 };
    const isStamp = el.tool === 'stamp';
    const fontSize = isStamp ? el.fontSize || 38 : el.fontSize || Math.max(16, el.width * 3.4);
    const lines = (el.text || '').split('\n');
    const lineHeight = Math.round(fontSize * 1.28);
    ctx.save();
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    let maxW = 28;
    for (const line of lines) {
      const w = ctx.measureText(line || ' ').width;
      if (w > maxW) maxW = w;
    }
    ctx.restore();
    const padX = el.tool === 'card' ? 16 : 8;
    const padY = el.tool === 'card' ? 12 : 6;
    const totalH = lines.length * lineHeight + padY * 2;
    return {
      x: p0.x - padX,
      y: p0.y - fontSize - padY + 4,
      width: maxW + padX * 2,
      height: totalH,
      lines,
      lineHeight,
      fontSize,
    };
  }

  private abstandPunktZuStrecke(p: Punkt, a: Punkt, b: Punkt): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.001) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  public berechneRahmenBox(
    el: ZeichenElement,
    ctx: CanvasRenderingContext2D | null
  ): { x: number; y: number; width: number; height: number } {
    if (el.tool === 'image') {
      return skizzenBildEngine.berechneBildBox(el);
    }
    if ((el.tool === 'text' || el.tool === 'card' || el.tool === 'stamp') && el.text && ctx) {
      const b = this.messeTextBlock(ctx, el);
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of el.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
    const pad = el.tool === 'rect' || el.tool === 'circle' ? 0 : Math.max(6, el.width);
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(12, maxX - minX + pad * 2),
      height: Math.max(12, maxY - minY + pad * 2),
    };
  }

  public findeGetroffenesElement(
    elements: ZeichenElement[],
    pt: Punkt,
    ctx: CanvasRenderingContext2D | null,
    nurTexte = false
  ): number {
    for (let i = elements.length - 1; i >= 0; i--) {
      const el = elements[i];
      if (el.tool === 'eraser' || el.tool === 'fillRect') continue;

      if ((el.tool === 'text' || el.tool === 'card' || el.tool === 'stamp') && el.text && el.points[0]) {
        if (ctx) {
          const box = this.messeTextBlock(ctx, el);
          if (
            pt.x >= box.x - 6 &&
            pt.x <= box.x + box.width + 6 &&
            pt.y >= box.y - 6 &&
            pt.y <= box.y + box.height + 6
          ) {
            return i;
          }
        }
        continue;
      }

      if (nurTexte || el.points.length === 0) continue;
      const tol = Math.max(11, el.width + 7);

      if (el.tool === 'image' && el.points.length >= 2) {
        const b = skizzenBildEngine.berechneBildBox(el);
        if (pt.x >= b.x - 6 && pt.x <= b.x + b.width + 6 && pt.y >= b.y - 6 && pt.y <= b.y + b.height + 6) {
          return i;
        }
      } else if (el.tool === 'pen') {
        if (el.points.length === 1) {
          if (Math.hypot(pt.x - el.points[0].x, pt.y - el.points[0].y) <= tol) return i;
        } else {
          for (let j = 0; j < el.points.length - 1; j++) {
            if (this.abstandPunktZuStrecke(pt, el.points[j], el.points[j + 1]) <= tol) return i;
          }
        }
      } else if ((el.tool === 'arrow' || el.tool === 'line') && el.points.length >= 2) {
        if (this.abstandPunktZuStrecke(pt, el.points[0], el.points[el.points.length - 1]) <= tol) return i;
      } else if (el.tool === 'rect' && el.points.length >= 2) {
        const p0 = el.points[0];
        const p1 = el.points[el.points.length - 1];
        const c1 = { x: p0.x, y: p0.y };
        const c2 = { x: p1.x, y: p0.y };
        const c3 = { x: p1.x, y: p1.y };
        const c4 = { x: p0.x, y: p1.y };
        if (
          this.abstandPunktZuStrecke(pt, c1, c2) <= tol ||
          this.abstandPunktZuStrecke(pt, c2, c3) <= tol ||
          this.abstandPunktZuStrecke(pt, c3, c4) <= tol ||
          this.abstandPunktZuStrecke(pt, c4, c1) <= tol
        ) {
          return i;
        }
      } else if (el.tool === 'circle' && el.points.length >= 2) {
        const p0 = el.points[0];
        const p1 = el.points[el.points.length - 1];
        const cx = (p0.x + p1.x) / 2;
        const cy = (p0.y + p1.y) / 2;
        const rx = Math.max(6, Math.abs(p1.x - p0.x) / 2);
        const ry = Math.max(6, Math.abs(p1.y - p0.y) / 2);
        const norm = Math.hypot((pt.x - cx) / rx, (pt.y - cy) / ry);
        if (Math.abs(norm - 1) * Math.min(rx, ry) <= tol + 2 || (Math.min(rx, ry) < 22 && norm <= 1.2)) {
          return i;
        }
      }
    }
    return -1;
  }

  public erkenneGehalteneForm(entwurf: ZeichenElement): ZeichenElement | null {
    if (entwurf.tool !== 'pen' || entwurf.points.length < 10) return null;
    const pts = entwurf.points;
    const start = pts[0];
    const ende = pts[pts.length - 1];

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let pfadLaenge = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) pfadLaenge += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    }

    const boxW = maxX - minX;
    const boxH = maxY - minY;
    const diag = Math.hypot(boxW, boxH);
    if (diag < 26) return null;

    const luftlinie = Math.hypot(ende.x - start.x, ende.y - start.y);
    if (luftlinie / Math.max(1, pfadLaenge) > 0.89) {
      return { ...entwurf, tool: 'line', points: [start, ende] };
    }

    if (luftlinie < diag * 0.34 && boxW > 20 && boxH > 20) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const rx = boxW / 2;
      const ry = boxH / 2;
      let fehlerSumme = 0;
      for (const p of pts) {
        const norm = Math.hypot((p.x - cx) / Math.max(1, rx), (p.y - cy) / Math.max(1, ry));
        fehlerSumme += Math.abs(norm - 1);
      }
      if (fehlerSumme / pts.length < 0.22) {
        return { ...entwurf, tool: 'circle', points: [{ x: minX, y: minY }, { x: maxX, y: maxY }] };
      }
      return { ...entwurf, tool: 'rect', points: [{ x: minX, y: minY }, { x: maxX, y: maxY }] };
    }
    return null;
  }

  public zeichneElement(
    ctx: CanvasRenderingContext2D,
    el: ZeichenElement,
    dunklesPapier: boolean,
    markierteId?: string | null,
    papierBgHex = '#FDFBF7'
  ): void {
    if (!el.points || el.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (el.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = el.width * 3.2;
      this.zeichneWeicheKurve(ctx, el.points, el.width * 3.2);
      ctx.restore();
      return;
    }

    if (el.tool === 'fillRect' && el.points.length >= 2) {
      const b = skizzenBildEngine.berechneBildBox(el);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = papierBgHex;
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.restore();
      return;
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = el.color;
    ctx.fillStyle = el.color;
    ctx.lineWidth = el.width;

    if (el.tool === 'image' && el.points.length >= 2) {
      const b = skizzenBildEngine.berechneBildBox(el);
      const img = skizzenBildEngine.holeGeladenesBild(el.imageDataUrl);
      if (img) {
        ctx.drawImage(img, b.x, b.y, b.width, b.height);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
        ctx.fillRect(b.x, b.y, b.width, b.height);
      }
    } else if (el.tool === 'pen') {
      this.zeichneWeicheKurve(ctx, el.points, el.width);
    } else if (el.tool === 'line' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    } else if (el.tool === 'arrow' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      const headLen = Math.max(14, el.width * 3.2);
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p1.x - headLen * Math.cos(angle - Math.PI / 6), p1.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(p1.x - headLen * Math.cos(angle + Math.PI / 6), p1.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (el.tool === 'rect' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    } else if (el.tool === 'circle' && el.points.length >= 2) {
      const p0 = el.points[0];
      const p1 = el.points[el.points.length - 1];
      ctx.beginPath();
      ctx.ellipse(
        (p0.x + p1.x) / 2,
        (p0.y + p1.y) / 2,
        Math.max(2, Math.abs(p1.x - p0.x) / 2),
        Math.max(2, Math.abs(p1.y - p0.y) / 2),
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    } else if ((el.tool === 'text' || el.tool === 'card' || el.tool === 'stamp') && el.text) {
      const box = this.messeTextBlock(ctx, el);
      if (el.tool === 'card') {
        ctx.fillStyle = dunklesPapier ? 'rgba(30, 41, 59, 0.94)' : 'rgba(255, 252, 240, 0.96)';
        this.rundeBox(ctx, box.x, box.y, box.width, box.height, 14);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = el.color;
        ctx.stroke();
      } else if (el.tool === 'text') {
        ctx.fillStyle = dunklesPapier ? 'rgba(19, 25, 36, 0.78)' : 'rgba(255, 255, 255, 0.82)';
        this.rundeBox(ctx, box.x, box.y, box.width, box.height, 8);
        ctx.fill();
      }
      ctx.font = `700 ${box.fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = el.color;
      box.lines.forEach((zeile, idx) => {
        ctx.fillText(zeile, el.points[0].x, el.points[0].y + idx * box.lineHeight);
      });
    }

    if (markierteId && markierteId === el.id) {
      const sBox = this.berechneRahmenBox(el, ctx);
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      this.rundeBox(ctx, sBox.x - 4, sBox.y - 4, sBox.width + 8, sBox.height + 8, 8);
      ctx.stroke();
      ctx.setLineDash([]);

      if (el.tool === 'image' || el.tool === 'rect' || el.tool === 'circle') {
        for (const g of skizzenBildEngine.gibSkalierGriffe(sBox)) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#0284C7';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.rect(g.x - 5, g.y - 5, 10, 10);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private zeichneTechnikMassband(ctx: CanvasRenderingContext2D, draft: ZeichenElement): void {
    if (draft.points.length < 2) return;
    if (draft.tool !== 'rect' && draft.tool !== 'circle' && draft.tool !== 'arrow' && draft.tool !== 'line') return;
    const p0 = draft.points[0];
    const p1 = draft.points[draft.points.length - 1];
    const dx = Math.round(Math.abs(p1.x - p0.x));
    const dy = Math.round(Math.abs(p1.y - p0.y));
    if (dx < 8 && dy < 8) return;

    let label = `${dx} × ${dy} px`;
    if (draft.tool === 'arrow' || draft.tool === 'line') {
      const dist = Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y));
      const deg = Math.round((Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI);
      label = `${dist} px · ${deg}°`;
    }

    ctx.save();
    ctx.font = '700 11px ui-monospace, monospace';
    const tw = ctx.measureText(label).width + 14;
    const bx = p1.x + 12;
    const by = p1.y - 26;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    this.rundeBox(ctx, bx, by, tw, 22, 7);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.fillText(label, bx + 7, by + 15);
    ctx.restore();
  }

  private zeichneWeicheKurve(ctx: CanvasRenderingContext2D, pts: Punkt[], staerke: number): void {
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(pts[0].x, pts[0].y, staerke / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
      return;
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  private rundeBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  public zeichneSzene(params: {
    canvas: HTMLCanvasElement;
    width: number;
    height: number;
    elements: ZeichenElement[];
    activeDraft: ZeichenElement | null;
    bgImage: HTMLImageElement | null;
    bgLayout: HintergrundBildLayout | null;
    paperMood: PapierStimmungId;
    paperPattern: PapierLineaturId;
    panOffset: Punkt;
    selectedId?: string | null;
    cropRect?: AuswahlRechteck | null;
    hidePattern?: boolean;
    modus?: SkizzenModusId;
  }): void {
    const {
      canvas,
      width,
      height,
      elements,
      activeDraft,
      bgImage,
      bgLayout,
      paperMood,
      paperPattern,
      panOffset,
      selectedId,
      cropRect,
      hidePattern,
      modus,
    } = params;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const spec = PAPIER_STIMMUNGEN[paperMood] || PAPIER_STIMMUNGEN.ivory;

    // Ebene 1: Papier, Lineatur & alle Hintergrund-/Foto-Objekte (geschützt vor Radiergummi!)
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = spec.bgHex;
    ctx.fillRect(0, 0, width, height);

    if (!hidePattern && paperPattern !== 'blank') {
      const step = 24;
      const offX = ((panOffset.x % step) + step) % step;
      const offY = ((panOffset.y % step) + step) % step;
      if (paperPattern === 'dots') {
        ctx.fillStyle = spec.dotHex;
        for (let gx = offX; gx < width; gx += step) {
          for (let gy = offY; gy < height; gy += step) ctx.fillRect(gx, gy, 1.6, 1.6);
        }
      } else if (paperPattern === 'grid') {
        ctx.strokeStyle = spec.gridHex;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = offX; gx < width; gx += step) { ctx.moveTo(gx, 0); ctx.lineTo(gx, height); }
        for (let gy = offY; gy < height; gy += step) { ctx.moveTo(0, gy); ctx.lineTo(width, gy); }
        ctx.stroke();
      }
    }

    if (bgImage) {
      const natW = bgImage.naturalWidth || bgImage.width || 1;
      const natH = bgImage.naturalHeight || bgImage.height || 1;
      const scale = Math.min(1, 1100 / natW, 720 / natH);
      const layout = bgLayout || { x: 40, y: 64, width: Math.round(natW * scale), height: Math.round(natH * scale) };
      ctx.drawImage(bgImage, layout.x + panOffset.x, layout.y + panOffset.y, layout.width, layout.height);
    }

    ctx.save();
    ctx.translate(panOffset.x, panOffset.y);
    for (const el of elements) {
      if (el.tool === 'image') this.zeichneElement(ctx, el, spec.isDark, selectedId, spec.bgHex);
    }
    if (activeDraft?.tool === 'image') this.zeichneElement(ctx, activeDraft, spec.isDark, null, spec.bgHex);
    ctx.restore();

    // Ebene 2: Separate Tinte-Schicht -> Radiergummi (destination-out) löscht NUR Vordergrund-Striche!
    if (!this.tinteCanvas && typeof document !== 'undefined') this.tinteCanvas = document.createElement('canvas');
    const inkCanvas = this.tinteCanvas;
    const inkCtx = inkCanvas ? inkCanvas.getContext('2d') : null;
    if (inkCanvas && inkCtx) {
      if (inkCanvas.width !== width || inkCanvas.height !== height) {
        inkCanvas.width = width;
        inkCanvas.height = height;
      }
      inkCtx.globalCompositeOperation = 'source-over';
      inkCtx.clearRect(0, 0, width, height);
      inkCtx.save();
      inkCtx.translate(panOffset.x, panOffset.y);
      for (const el of elements) {
        if (el.tool !== 'image') this.zeichneElement(inkCtx, el, spec.isDark, selectedId, spec.bgHex);
      }
      if (activeDraft && activeDraft.tool !== 'image') {
        this.zeichneElement(inkCtx, activeDraft, spec.isDark, null, spec.bgHex);
      }
      inkCtx.restore();
      ctx.drawImage(inkCanvas, 0, 0);
    }

    // Ebene 3: UI-Overlays (Technik-Maßband & Ausschnitt-Rahmen)
    ctx.save();
    ctx.translate(panOffset.x, panOffset.y);
    if (activeDraft && modus === 'technik') this.zeichneTechnikMassband(ctx, activeDraft);
    if (cropRect && cropRect.width > 3 && cropRect.height > 3) {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.12)';
      ctx.fillRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  public erstelleVollbildExportLeinwand(params: {
    baseWidth: number;
    baseHeight: number;
    elements: ZeichenElement[];
    bgImage: HTMLImageElement | null;
    bgLayout: HintergrundBildLayout | null;
    paperMood: PapierStimmungId;
    currentPanOffset?: Punkt;
  }): HTMLCanvasElement | null {
    const { baseWidth, baseHeight, elements, bgImage, bgLayout, paperMood, currentPanOffset } = params;
    const panX = currentPanOffset?.x || 0;
    const panY = currentPanOffset?.y || 0;
    const messLeinwand = document.createElement('canvas');
    const mctx = messLeinwand.getContext('2d');
    if (!mctx) return null;

    let minX = Math.min(0, -panX);
    let minY = Math.min(0, -panY);
    let maxX = Math.max(800, baseWidth, baseWidth - panX);
    let maxY = Math.max(560, baseHeight, baseHeight - panY);

    for (const el of elements) {
      for (const pt of el.points) {
        if (pt.x - 36 < minX) minX = Math.floor(pt.x - 36);
        if (pt.y - 36 < minY) minY = Math.floor(pt.y - 36);
        if (pt.x + 56 > maxX) maxX = Math.ceil(pt.x + 56);
        if (pt.y + 56 > maxY) maxY = Math.ceil(pt.y + 56);
      }
      if ((el.tool === 'text' || el.tool === 'card' || el.tool === 'stamp') && el.text) {
        const box = this.messeTextBlock(mctx, el);
        if (box.x - 24 < minX) minX = Math.floor(box.x - 24);
        if (box.y - 24 < minY) minY = Math.floor(box.y - 24);
        if (box.x + box.width + 44 > maxX) maxX = Math.ceil(box.x + box.width + 44);
        if (box.y + box.height + 44 > maxY) maxY = Math.ceil(box.y + box.height + 44);
      }
    }

    const bw = Math.max(1, bgImage?.naturalWidth || bgImage?.width || 800);
    const bh = Math.max(1, bgImage?.naturalHeight || bgImage?.height || 600);
    const bs = Math.min(1, 1100 / bw, 720 / bh);
    const effectiveBgLayout = bgImage && !bgLayout ? { x: 40, y: 64, width: Math.round(bw * bs), height: Math.round(bh * bs) } : bgLayout;
    if (bgImage && effectiveBgLayout) {
      if (effectiveBgLayout.x - 24 < minX) minX = Math.floor(effectiveBgLayout.x - 24);
      if (effectiveBgLayout.y - 24 < minY) minY = Math.floor(effectiveBgLayout.y - 24);
      if (effectiveBgLayout.x + effectiveBgLayout.width + 48 > maxX) maxX = Math.ceil(effectiveBgLayout.x + effectiveBgLayout.width + 48);
      if (effectiveBgLayout.y + effectiveBgLayout.height + 48 > maxY) maxY = Math.ceil(effectiveBgLayout.y + effectiveBgLayout.height + 48);
    }

    const shiftX = minX < 0 ? -minX : 0;
    const shiftY = minY < 0 ? -minY : 0;
    const expCanvas = document.createElement('canvas');
    this.zeichneSzene({ canvas: expCanvas, width: maxX + shiftX, height: maxY + shiftY, elements, activeDraft: null, bgImage, bgLayout: effectiveBgLayout, paperMood, paperPattern: 'blank', panOffset: { x: shiftX, y: shiftY }, hidePattern: true });
    return expCanvas;
  }

  public erstelleMiniVorschau(quellCanvas: HTMLCanvasElement): string | null {
    try {
      if (quellCanvas.width < 10 || quellCanvas.height < 10) return null;
      const thumb = document.createElement('canvas');
      thumb.width = 320;
      thumb.height = 200;
      const tctx = thumb.getContext('2d');
      if (!tctx) return null;
      tctx.drawImage(quellCanvas, 0, 0, thumb.width, thumb.height);
      return thumb.toDataURL('image/jpeg', 0.68);
    } catch {
      return null;
    }
  }
}

export const leinwandZeichenEngine = new LeinwandZeichenEngine();
