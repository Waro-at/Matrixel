import type { EaselAspectRatio, EaselDarkroomState, EaselFontFamily, EaselTextLayer } from './easelTypes';

export const DEFAULT_DARKROOM: EaselDarkroomState = {
  exposure: 100, contrast: 100, highlights: 0, shadows: 0,
  saturation: 100, warmth: 0, sharpen: 0, grain: 0, vignette: 0,
};

export function createDefaultTextLayer(text = 'Dein Titel'): EaselTextLayer {
  return {
    id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text, xPct: 50, yPct: 86, fontFamily: 'sans', fontSize: 54,
    bold: true, italic: false, uppercase: false, letterSpacing: 1, lineHeight: 1.2,
    align: 'center', rotation: 0, color: '#ffffff', strokeColor: '#0f172a', strokeWidth: 4,
    shadowBlur: 14, shadowColor: 'rgba(0,0,0,0.85)',
    bgBox: false, bgColor: '#0f172a', bgOpacity: 62, bgRadius: 16,
  };
}

export function resolveFontStack(f: EaselFontFamily): string {
  if (f === 'serif') return 'Georgia, "Times New Roman", serif';
  if (f === 'script') return '"Segoe Script", "Brush Script MT", cursive';
  if (f === 'impact') return 'Impact, "Arial Black", sans-serif';
  if (f === 'mono') return '"JetBrains Mono", Consolas, monospace';
  return 'Inter, system-ui, sans-serif';
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => res(img); img.onerror = () => rej(new Error('Bildfehler')); img.src = src;
  });
}

export function drawTextLayersOnContext(ctx: CanvasRenderingContext2D, w: number, h: number, layers: EaselTextLayer[]): void {
  const sc = Math.min(w, h) / 1024;
  for (const l of layers) {
    if (!l.text.trim()) continue;
    ctx.save();
    ctx.translate((l.xPct / 100) * w, (l.yPct / 100) * h);
    if (l.rotation) ctx.rotate((l.rotation * Math.PI) / 180);
    const px = Math.max(12, Math.round(l.fontSize * sc));
    ctx.font = `${l.italic ? 'italic' : 'normal'} ${l.bold ? '800' : '500'} ${px}px ${resolveFontStack(l.fontFamily)}`;
    ctx.textBaseline = 'middle';
    const lines = (l.uppercase ? l.text.toUpperCase() : l.text).split('\n');
    const step = px * (l.lineHeight || 1.2), tr = l.letterSpacing * sc;
    const mLine = (s: string) => {
      if (!tr) return ctx.measureText(s).width;
      let sum = 0; for (let i = 0; i < s.length; i++) sum += ctx.measureText(s[i]).width + (i < s.length - 1 ? tr : 0);
      return sum;
    };
    const maxW = Math.max(...lines.map(mLine), 10), totH = lines.length * step;
    if (l.bgBox && l.bgOpacity > 0) {
      const pxP = px * 0.46, pyP = px * 0.26, bw = maxW + pxP * 2, bh = totH + pyP * 2;
      const bx = l.align === 'left' ? -pxP : l.align === 'right' ? -maxW - pxP : -bw / 2;
      ctx.save(); ctx.globalAlpha = l.bgOpacity / 100; ctx.fillStyle = l.bgColor || '#000';
      ctx.beginPath(); ctx.roundRect(bx, -totH / 2 - pyP, bw, bh, Math.min(l.bgRadius * sc, bh / 2)); ctx.fill(); ctx.restore();
    }
    for (let li = 0; li < lines.length; li++) {
      const ln = lines[li], lw = mLine(ln), y = -totH / 2 + li * step + step / 2;
      const sx = l.align === 'left' ? 0 : l.align === 'right' ? -lw : -lw / 2;
      const run = (st: boolean) => {
        if (!tr) { st ? ctx.strokeText(ln, sx, y) : ctx.fillText(ln, sx, y); return; }
        let cx = sx; for (let i = 0; i < ln.length; i++) { st ? ctx.strokeText(ln[i], cx, y) : ctx.fillText(ln[i], cx, y); cx += ctx.measureText(ln[i]).width + tr; }
      };
      ctx.shadowBlur = l.shadowBlur > 0 ? l.shadowBlur * sc : 0;
      ctx.shadowColor = l.shadowColor || 'rgba(0,0,0,0.85)';
      if (l.strokeWidth > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = l.strokeWidth * sc; ctx.strokeStyle = l.strokeColor || '#000'; run(true); }
      ctx.fillStyle = l.color || '#fff'; run(false);
    }
    ctx.restore();
  }
}

export async function renderDarkroomAndTextToDataUrl(srcUrl: string, dk: EaselDarkroomState, layers: EaselTextLayer[], fmt: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png'): Promise<string> {
  const img = await loadHtmlImage(srcUrl);
  const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, w, h);
  if (dk.exposure !== 100 || dk.contrast !== 100 || dk.highlights || dk.shadows || dk.saturation !== 100 || dk.warmth || dk.sharpen > 0 || dk.grain > 0) {
    const id = ctx.getImageData(0, 0, w, h), d = id.data;
    const eg = dk.exposure / 100, cf = (dk.contrast / 100) ** 1.35, sf = dk.saturation / 100;
    const wr = dk.warmth * 0.9, wb = -dk.warmth * 0.9, hi = dk.highlights * 1.3, sh = dk.shadows * 1.3, gr = dk.grain * 0.9;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      let r = d[i] * eg + wr, g = d[i + 1] * eg, b = d[i + 2] * eg + wb;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (sh) { const k = (1 - lum) ** 2; r += sh * k; g += sh * k; b += sh * k; }
      if (hi) { const k = lum ** 2; r += hi * k; g += hi * k; b += hi * k; }
      r = (r - 128) * cf + 128; g = (g - 128) * cf + 128; b = (b - 128) * cf + 128;
      if (sf !== 1) { const gy = 0.299 * r + 0.587 * g + 0.114 * b; r = gy + (r - gy) * sf; g = gy + (g - gy) * sf; b = gy + (b - gy) * sf; }
      if (gr > 0) { const n = (Math.random() - 0.5) * 2 * gr; r += n; g += n; b += n; }
      d[i] = r < 0 ? 0 : r > 255 ? 255 : r; d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g; d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    if (dk.sharpen > 0) {
      const amt = (dk.sharpen / 100) * 0.3, cp = new Uint8ClampedArray(d);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const ix = (y * w + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const v = cp[ix + ch] + (cp[ix + ch] * 4 - cp[((y - 1) * w + x) * 4 + ch] - cp[((y + 1) * w + x) * 4 + ch] - cp[(y * w + x - 1) * 4 + ch] - cp[(y * w + x + 1) * 4 + ch]) * amt;
          d[ix + ch] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    }
    ctx.putImageData(id, 0, 0);
  }
  if (dk.vignette > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.24, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${Math.min(0.92, dk.vignette / 100)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  if (layers.length > 0) drawTextLayersOnContext(ctx, w, h, layers);
  return c.toDataURL(fmt, fmt === 'image/png' ? undefined : 0.94);
}

export async function removeBackgroundSmartToDataUrl(srcUrl: string, tolerance = 36): Promise<string> {
  const img = await loadHtmlImage(srcUrl);
  const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  const pts = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3], [w >> 1, 2], [w >> 1, h - 3], [2, h >> 1], [w - 3, h >> 1]];
  const samples = pts.map(([sx, sy]) => { const ix = (Math.max(0, sy) * w + Math.max(0, sx)) * 4; return [d[ix], d[ix + 1], d[ix + 2]]; });
  const tolSq = tolerance * tolerance * 3, softSq = (tolerance * 1.45) ** 2 * 3;
  const vis = new Uint8Array(w * h), bg = new Float32Array(w * h), q = new Int32Array(w * h);
  let qh = 0, qt = 0;
  const push = (x: number, y: number) => {
    const p = y * w + x; if (vis[p]) return;
    const ix = p * 4; let best = Infinity;
    for (const s of samples) { const v = (d[ix] - s[0]) ** 2 + (d[ix + 1] - s[1]) ** 2 + (d[ix + 2] - s[2]) ** 2; if (v < best) best = v; }
    if (best <= softSq) { vis[p] = 1; bg[p] = best <= tolSq ? 1 : 1 - (best - tolSq) / Math.max(1, softSq - tolSq); q[qt++] = p; }
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (qh < qt) { const p = q[qh++], x = p % w, y = (p - x) / w; if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1); }
  for (let p = 0; p < w * h; p++) if (bg[p] > 0) d[p * 4 + 3] = Math.round(d[p * 4 + 3] * (1 - bg[p]));
  ctx.putImageData(id, 0, 0);
  return c.toDataURL('image/png');
}

export async function transformGeometryToDataUrl(srcUrl: string, op: 'rotate90' | 'flipH' | 'flipV' | { cropRatio: EaselAspectRatio }): Promise<string> {
  const img = await loadHtmlImage(srcUrl);
  const sw = img.naturalWidth || 1024, sh = img.naturalHeight || 1024;
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  if (op === 'rotate90') { c.width = sh; c.height = sw; ctx.translate(sh, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(img, 0, 0); }
  else if (op === 'flipH') { c.width = sw; c.height = sh; ctx.translate(sw, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); }
  else if (op === 'flipV') { c.width = sw; c.height = sh; ctx.translate(0, sh); ctx.scale(1, -1); ctx.drawImage(img, 0, 0); }
  else {
    const [rw, rh] = op.cropRatio.split(':').map(Number);
    const tr = (rw || 1) / (rh || 1), cr = sw / sh;
    const cw = cr > tr ? Math.round(sh * tr) : sw, ch = cr > tr ? sh : Math.round(sw / tr);
    c.width = cw; c.height = ch; ctx.drawImage(img, (sw - cw) >> 1, (sh - ch) >> 1, cw, ch, 0, 0, cw, ch);
  }
  return c.toDataURL('image/png');
}

export async function prepareOutpaintData(srcUrl: string, mode: '16:9' | '9:16' | 'zoom140') {
  const img = await loadHtmlImage(srcUrl);
  const sw = img.naturalWidth || 1024, sh = img.naturalHeight || 1024;
  let tw = sw, th = sh, aspectRatio: EaselAspectRatio = '1:1';
  if (mode === 'zoom140') { tw = Math.round(sw * 1.4); th = Math.round(sh * 1.4); }
  else if (mode === '16:9') { aspectRatio = '16:9'; if (sw / sh < 16 / 9) tw = Math.round(sh * (16 / 9)); else th = Math.round(sw / (16 / 9)); }
  else { aspectRatio = '9:16'; if (sw / sh > 9 / 16) th = Math.round(sw / (9 / 16)); else tw = Math.round(sh * (9 / 16)); }
  const ox = (tw - sw) >> 1, oy = (th - sh) >> 1;
  const pc = document.createElement('canvas'); pc.width = tw; pc.height = th;
  const pctx = pc.getContext('2d')!;
  pctx.save(); pctx.filter = 'blur(28px)'; pctx.drawImage(img, -20, -20, tw + 40, th + 40); pctx.restore();
  pctx.drawImage(img, ox, oy, sw, sh);
  const mc = document.createElement('canvas'); mc.width = tw; mc.height = th;
  const mctx = mc.getContext('2d')!; mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, tw, th); mctx.fillStyle = '#000'; mctx.fillRect(ox + 8, oy + 8, sw - 16, sh - 16);
  const gc = document.createElement('canvas'); gc.width = tw; gc.height = th;
  const gctx = gc.getContext('2d')!; gctx.drawImage(pc, 0, 0); gctx.strokeStyle = '#ff00dc'; gctx.lineWidth = 5; gctx.strokeRect(ox + 4, oy + 4, sw - 8, sh - 8);
  const pu = pc.toDataURL('image/jpeg', 0.94), mu = mc.toDataURL('image/png'), gu = gc.toDataURL('image/jpeg', 0.9);
  return { paddedBase64: pu.slice(pu.indexOf(',') + 1), mimeType: 'image/jpeg', maskBase64: mu.slice(mu.indexOf(',') + 1), guideBase64: gu.slice(gu.indexOf(',') + 1), regionHint: 'outer expanded border regions outside the magenta frame', aspectRatio };
}
