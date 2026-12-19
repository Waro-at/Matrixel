import { defaultOsSpeicherortSpeicher } from '../core/os/storage/OsSpeicherortSpeicher';
import { MxSpeicherortPille } from '../modules/fileManager/MxDateiDialog';
import { skizzenUebergabePuffer } from '../modules/skizzenatelier/SkizzenUebergabePuffer';
import React, { useEffect, useState, useRef } from 'react';
import { MatrixelMedia, saveBlobToMatrixelHome, saveImageBlobOnAndroidNative } from '../utils/exportFile';

interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type CaptureQualityMode = 'compact' | 'original';

async function saveCapturedImageBlob(blob: Blob, fileName: string): Promise<void> {
  try {
    const savedNatively = await saveImageBlobOnAndroidNative(blob, fileName);
    if (savedNatively) return;
  } catch {}
  const homeSaved = await saveBlobToMatrixelHome(blob, fileName, defaultOsSpeicherortSpeicher.gibOrdner('screenshots'));
  if (homeSaved.ok) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function getAncestorClipRect(el: HTMLElement, vw: number, vh: number): { left: number; top: number; right: number; bottom: number } | null {
  let left = 0;
  let top = 0;
  let right = vw;
  let bottom = vh;
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const cs = window.getComputedStyle(cur);
    const ov = `${cs.overflow} ${cs.overflowX} ${cs.overflowY}`;
    if (ov.includes('hidden') || ov.includes('auto') || ov.includes('scroll') || ov.includes('clip')) {
      const cr = cur.getBoundingClientRect();
      left = Math.max(left, cr.left);
      top = Math.max(top, cr.top);
      right = Math.min(right, cr.right);
      bottom = Math.min(bottom, cr.bottom);
      if (right <= left || bottom <= top) return null;
    }
    cur = cur.parentElement;
  }
  return { left, top, right, bottom };
}

async function drawSvgElementToCanvas(ctx: CanvasRenderingContext2D, svgEl: SVGSVGElement, r: DOMRect, color: string): Promise<void> {
  try {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(Math.max(1, Math.round(r.width))));
    clone.setAttribute('height', String(Math.max(1, Math.round(r.height))));
    clone.style.color = color;
    const xml = new XMLSerializer().serializeToString(clone).replace(/currentColor/g, color || '#475569');
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          ctx.drawImage(img, r.left, r.top, r.width, r.height);
        } catch {}
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      img.src = url;
    });
  } catch {}
}

async function renderCleanWindowCanvas(
  crop?: SelectionRect | null,
  quality: CaptureQualityMode = 'compact'
): Promise<{ blob: Blob | null; ext: string; mime: string }> {
  const vw = Math.max(window.innerWidth || 1280, 320);
  const vh = Math.max(window.innerHeight || 800, 240);
  const dpr =
    quality === 'original'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : 1;

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.round(vw * dpr);
  fullCanvas.height = Math.round(vh * dpr);
  const ctx = fullCanvas.getContext('2d');
  if (!ctx) return { blob: null, ext: 'png', mime: 'image/png' };
  ctx.scale(dpr, dpr);

  const rootStyle = window.getComputedStyle(document.documentElement);
  const bodyStyle = window.getComputedStyle(document.body);
  const isDark = document.documentElement.classList.contains('dark');
  ctx.fillStyle =
    bodyStyle.backgroundColor && bodyStyle.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? bodyStyle.backgroundColor
      : rootStyle.backgroundColor && rootStyle.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? rootStyle.backgroundColor
      : isDark
      ? '#0f1117'
      : '#f4f5f8';
  ctx.fillRect(0, 0, vw, vh);

  const roundRectPath = (x: number, y: number, w: number, h: number, r: number) => {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  };

  // Zeichne in sauberer DOM-Reihenfolge (exakt wie in UiInspectorOverlay, aber OHNE dass Vollbild-Modals andere Kärtchen weiß übermalen)
  const all = Array.from(document.body.querySelectorAll('*')) as HTMLElement[];
  for (const el of all) {
    if (
      el.closest('[data-screen-capture-overlay]') ||
      el.closest('[data-ui-inspector-overlay]') ||
      el.closest('[data-inspector-overlay]')
    ) {
      continue;
    }
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) continue;
    const clipBox = getAncestorClipRect(el, vw, vh);
    if (!clipBox || r.right <= clipBox.left || r.left >= clipBox.right || r.bottom <= clipBox.top || r.top >= clipBox.bottom) continue;

    const radius = parseFloat(cs.borderTopLeftRadius || '0') || 0;
    const bg = cs.backgroundColor;
    const bgImg = cs.backgroundImage;

    if (bgImg && bgImg.includes('gradient')) {
      const grad = ctx.createLinearGradient(r.left, r.top, r.right, r.bottom);
      grad.addColorStop(0, '#6366f1');
      grad.addColorStop(1, '#9333ea');
      ctx.fillStyle = grad;
      roundRectPath(r.left, r.top, r.width, r.height, radius);
      ctx.fill();
    } else if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
      ctx.fillStyle = bg;
      roundRectPath(r.left, r.top, r.width, r.height, radius);
      ctx.fill();
    }

    const bw = parseFloat(cs.borderTopWidth || '0');
    if (bw > 0 && cs.borderTopStyle !== 'none' && cs.borderTopColor !== 'rgba(0, 0, 0, 0)') {
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = Math.min(bw, 3);
      roundRectPath(r.left, r.top, r.width, r.height, radius);
      ctx.stroke();
    }

    // Tailwind ring-2 (box-shadow Ring wie beim ausgewählten Farbpunkt) zeichnen
    if (cs.boxShadow && cs.boxShadow !== 'none' && cs.boxShadow.includes('0px 0px 0px')) {
      const mRing = cs.boxShadow.match(/(rgba?\([^)]+\))\s+0px\s+0px\s+0px\s+([0-9.]+)px/);
      if (mRing) {
        const ringW = parseFloat(mRing[2] || '2');
        if (ringW > 0 && ringW <= 4) {
          ctx.strokeStyle = mRing[1];
          ctx.lineWidth = ringW;
          roundRectPath(r.left - ringW / 2, r.top - ringW / 2, r.width + ringW, r.height + ringW, radius + ringW / 2);
          ctx.stroke();
        }
      }
    }

    if (el instanceof SVGSVGElement) {
      await drawSvgElementToCanvas(ctx, el, r, cs.color || (isDark ? '#e5e7eb' : '#334155'));
      continue;
    } else if (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0) {
      try {
        ctx.save();
        roundRectPath(r.left, r.top, r.width, r.height, radius);
        ctx.clip();
        ctx.drawImage(el, r.left, r.top, r.width, r.height);
        ctx.restore();
      } catch {}
    } else if (el instanceof HTMLCanvasElement && el.width > 0 && el.height > 0) {
      try {
        ctx.drawImage(el, r.left, r.top, r.width, r.height);
      } catch {}
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      const val = (el as HTMLInputElement).value || (el as HTMLInputElement).placeholder || '';
      if (val) {
        ctx.save();
        roundRectPath(r.left + 2, r.top + 2, Math.max(0, r.width - 4), Math.max(0, r.height - 4), radius);
        ctx.clip();
        ctx.fillStyle = (el as HTMLInputElement).value ? (cs.color || '#1e293b') : '#94a3b8';
        const fSize = Math.min(16, Math.max(10, parseFloat(cs.fontSize || '12')));
        const fFam = cs.fontFamily || 'sans-serif';
        ctx.font = `${cs.fontWeight || '400'} ${fSize}px ${fFam}`;
        ctx.textBaseline = 'middle';
        ctx.fillText(val.slice(0, 90), r.left + 10, r.top + r.height / 2);
        ctx.restore();
      }
    }

    // Text mit echten Zeilenumbrüchen (\n), echter Schriftart und großzügigem Clip-Rand (damit das K in GLÜCK nicht angeschnitten wird)
    for (let i = 0; i < el.childNodes.length; i++) {
      const node = el.childNodes[i];
      if (node.nodeType === Node.TEXT_NODE) {
        const rawText = node.textContent || '';
        if (!rawText.trim()) continue;
        // Wenn das Element keine echten Zeilenumbrüche (pre-line / pre-wrap) hat, Whitespace normalisieren, sonst \n behalten!
        const keepNewlines = cs.whiteSpace.includes('pre');
        const paragraphs = keepNewlines
          ? rawText.split('\n').map((p) => p.replace(/[ \t]+/g, ' ').trim())
          : [rawText.replace(/\s+/g, ' ').trim()];

        ctx.save();
        ctx.beginPath();
        // +6px horizontaler Spielraum verhindert, dass der letzte Buchstabe (wie das K in GLÜCK) durch Subpixel-Breitenunterschiede angeschnitten wird
        ctx.rect(r.left - 2, r.top - 2, r.width + 8, r.height + 6);
        ctx.clip();
        ctx.fillStyle = cs.color || (isDark ? '#e5e7eb' : '#1f2937');
        const fontSize = Math.min(24, Math.max(9, parseFloat(cs.fontSize || '13')));
        const fontFamily = cs.fontFamily || 'sans-serif';
        ctx.font = `${cs.fontWeight || '400'} ${fontSize}px ${fontFamily}`;
        ctx.textBaseline = 'top';
        const padL = Math.min(28, parseFloat(cs.paddingLeft || '0') || 0);
        const padT = Math.min(24, parseFloat(cs.paddingTop || '0') || 0);
        const maxW = Math.max(24, r.width - padL + 4);
        const rawLineH = parseFloat(cs.lineHeight || '0');
        const lineH = rawLineH > fontSize ? rawLineH : fontSize * 1.42;
        let yPos = r.top + padT + Math.max(0, (lineH - fontSize) * 0.35);

        for (const para of paragraphs) {
          if (!para) {
            yPos += lineH;
            continue;
          }
          const words = para.split(' ');
          let line = '';
          for (const w of words) {
            const testLine = line ? `${line} ${w}` : w;
            if (ctx.measureText(testLine).width > maxW && line) {
              ctx.fillText(line, r.left + padL, yPos);
              line = w;
              yPos += lineH;
              if (yPos > r.bottom + 2) break;
            } else {
              line = testLine;
            }
          }
          if (line && yPos <= r.bottom + 2) {
            ctx.fillText(line, r.left + padL, yPos);
            yPos += lineH;
          }
        }
        ctx.restore();
      }
    }
  }

  let outCanvas = fullCanvas;
  if (crop && crop.w > 12 && crop.h > 12) {
    outCanvas = document.createElement('canvas');
    outCanvas.width = Math.max(1, Math.round(crop.w * dpr));
    outCanvas.height = Math.max(1, Math.round(crop.h * dpr));
    const outCtx = outCanvas.getContext('2d');
    if (outCtx) {
      outCtx.drawImage(
        fullCanvas,
        Math.round(crop.x * dpr),
        Math.round(crop.y * dpr),
        Math.round(crop.w * dpr),
        Math.round(crop.h * dpr),
        0,
        0,
        outCanvas.width,
        outCanvas.height
      );
    }
  }

  // Echtes PNG für Original und echtes JPG für Kompakt (KEIN .webp mehr!)
  const mime = quality === 'original' ? 'image/png' : 'image/jpeg';
  const ext = quality === 'original' ? 'png' : 'jpg';
  const qVal = quality === 'original' ? undefined : 0.88;

  const blob = await new Promise<Blob | null>((resolve) => {
    outCanvas.toBlob((b) => resolve(b), mime, qVal);
  });
  return { blob, ext, mime };
}

async function grabTrueHardwareFramebuffer(clientX: number, clientY: number): Promise<string | null> {
  // 1. Android APK Bridge (echter WebView-Framebuffer für Romana & alle Android-Nutzer)
  try {
    const winAny = window as any;
    const bridge = (MatrixelMedia as unknown as { captureWebView?: () => Promise<{ dataUrl?: string }> }) || winAny?.MatrixelMedia || winAny?.Capacitor?.Plugins?.MatrixelMedia;
    if (bridge && typeof bridge.captureWebView === 'function') {
      const res = await bridge.captureWebView();
      if (res && typeof res.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')) {
        return res.dataUrl;
      }
    }
  } catch {}

  // 2. Electron Desktop-App (AppImage / Windows / macOS über webContents.capturePage)
  try {
    const winAny = window as any;
    const ipc = winAny?.electron?.ipcRenderer || winAny?.require?.('electron')?.ipcRenderer;
    if (ipc && typeof ipc.invoke === 'function') {
      const res = await ipc.invoke('matrixel-capture-page');
      if (res?.ok && typeof res.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')) {
        return res.dataUrl;
      }
    }
  } catch {}

  // 3. Vite / Linux X11-Gdk Framebuffer per blitzschnellem GET ohne Body-Stream-Deadlock
  try {
    const params = new URLSearchParams({
      clientX: String(clientX || 0),
      clientY: String(clientY || 0),
      vw: String(window.innerWidth),
      vh: String(window.innerHeight),
      screenX: String(window.screenX || 0),
      screenY: String(window.screenY || 0),
      outerWidth: String(window.outerWidth || window.innerWidth),
      outerHeight: String(window.outerHeight || window.innerHeight),
      dpr: String(window.devicePixelRatio || 1),
    });
    const ctrl = new AbortController();
    const abortTimer = window.setTimeout(() => ctrl.abort(), 2500);
    const resp = await fetch(`/__matrixel_gpu_capture?${params.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: ctrl.signal,
    }).finally(() => window.clearTimeout(abortTimer));
    if (resp.ok) {
      const data = await resp.json();
      if (data?.ok && typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        return data.dataUrl;
      }
    }
  } catch {}

  return null;
}

async function cropAndEncodeSnapshot(
  sourceDataUrl: string,
  crop: SelectionRect | null,
  quality: CaptureQualityMode
): Promise<{ blob: Blob | null; ext: string; mime: string }> {
  const vw = Math.max(window.innerWidth || 1280, 320);
  const vh = Math.max(window.innerHeight || 800, 240);

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = sourceDataUrl;
  });
  if (!img) return { blob: null, ext: 'png', mime: 'image/png' };

  const scaleX = img.naturalWidth / vw;
  const scaleY = img.naturalHeight / vh;

  const sx = crop && crop.w > 12 && crop.h > 12 ? Math.max(0, Math.round(crop.x * scaleX)) : 0;
  const sy = crop && crop.w > 12 && crop.h > 12 ? Math.max(0, Math.round(crop.y * scaleY)) : 0;
  const sw =
    crop && crop.w > 12 && crop.h > 12
      ? Math.min(img.naturalWidth - sx, Math.max(1, Math.round(crop.w * scaleX)))
      : img.naturalWidth;
  const sh =
    crop && crop.w > 12 && crop.h > 12
      ? Math.min(img.naturalHeight - sy, Math.max(1, Math.round(crop.h * scaleY)))
      : img.naturalHeight;

  const resFactor = quality === 'original' ? 1.0 : 0.68;
  const outW = Math.max(1, Math.round(sw * resFactor));
  const outH = Math.max(1, Math.round(sh * resFactor));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { blob: null, ext: 'png', mime: 'image/png' };
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  const mime = quality === 'original' ? 'image/png' : 'image/jpeg';
  const ext = quality === 'original' ? 'png' : 'jpg';
  const qVal = quality === 'original' ? undefined : 0.85;

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), mime, qVal);
  });
  return { blob, ext, mime };
}

export const ScreenCaptureToolModal: React.FC = () => {
  const [active, setActive] = useState(false);
  const [frozenSnapshotUrl, setFrozenSnapshotUrl] = useState<string | null>(null);
  const [quality, setQuality] = useState<CaptureQualityMode>('compact');
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [busy, setBusy] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleToggle = async (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (active) {
        setActive(false);
        setFrozenSnapshotUrl(null);
        return;
      }
      const cx = Number(detail.clientX || 0);
      const cy = Number(detail.clientY || 0);
      // 1. Hardware-Framebuffer vor dem Einblenden der Leiste abgreifen (max 700ms, meist 15ms)
      const hwSnap = await grabTrueHardwareFramebuffer(cx, cy);
      setFrozenSnapshotUrl(hwSnap);
      setSelection(null);
      setDragStart(null);
      setActive(true);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && active) {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setActive(false);
        setFrozenSnapshotUrl(null);
      }
    };
    window.addEventListener('matrixel:toggle-screen-capture', handleToggle);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('matrixel:toggle-screen-capture', handleToggle);
      window.removeEventListener('keydown', handleKey);
    };
  }, [active]);

  if (!active) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-capture-toolbar]')) return;
    setDragStart({ x: e.clientX, y: e.clientY });
    setSelection({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const x = Math.min(dragStart.x, e.clientX);
    const y = Math.min(dragStart.y, e.clientY);
    const w = Math.abs(e.clientX - dragStart.x);
    const h = Math.abs(e.clientY - dragStart.y);
    setSelection({ x, y, w, h });
  };

  const handlePointerUp = () => {
    setDragStart(null);
  };

  const executeCapture = async (target: 'chat' | 'sketchpad' | 'save', forceFull?: boolean) => {
    setBusy(true);
    try {
      const crop = forceFull ? null : selection;
      const { blob, ext, mime } = frozenSnapshotUrl
        ? await cropAndEncodeSnapshot(frozenSnapshotUrl, crop, quality)
        : await renderCleanWindowCanvas(crop, quality);
      if (!blob) return;
      const fileName = `screenshot-${quality}-${Date.now()}.${ext}`;
      const file = new File([blob], fileName, { type: mime });
      if (target === 'save') {
        await saveCapturedImageBlob(blob, fileName);
      } else if (target === 'chat') {
        window.dispatchEvent(
          new CustomEvent('matrixel:composer-attach-file', {
            detail: { file },
          })
        );
      } else if (target === 'sketchpad') {
        skizzenUebergabePuffer.uebergibBildAnsSkizzenbrett(file, true);
      }
      setActive(false);
      setFrozenSnapshotUrl(null);
    } finally {
      setBusy(false);
    }
  };

  const hasValidSelection = Boolean(selection && selection.w > 12 && selection.h > 12);

  return (
    <div
      ref={overlayRef}
      data-screen-capture-overlay="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="fixed inset-0 z-[99998] cursor-crosshair select-none"
      style={
        frozenSnapshotUrl
          ? {
              backgroundImage: `url(${frozenSnapshotUrl})`,
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
            }
          : { backgroundColor: 'rgba(15, 23, 42, 0.18)' }
      }
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed top-3 left-3 z-[99999] flex items-center gap-1.5 rounded-full bg-slate-900/85 text-white px-3 py-1.5 text-xs shadow-xl border border-white/15"
      >
        <span className="opacity-80">📸 Ziel:</span>
        <MxSpeicherortPille typ="screenshots" compact className="text-white border-white/25" />
      </div>
      {/* Leichte Abdunklung über dem eingefrorenen Bild, damit das Auswahl-Rechteck leuchtet */}
      <div className="pointer-events-none fixed inset-0 bg-slate-950/15" />

      {/* Edle, einzeilige Matrixel-Werkzeugleiste oben mittig */}
      <div
        data-capture-toolbar="true"
        data-mx-modal="window"
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          boxShadow: 'var(--mx-card-shadow), 0 12px 40px rgba(15, 23, 42, 0.28)',
        }}
        className="mx-window fixed top-3 left-1/2 -translate-x-1/2 z-[99999] px-3 py-1.5 flex flex-nowrap items-center gap-2 backdrop-blur-xl text-xs whitespace-nowrap max-w-[98vw] overflow-x-auto"
      >
        {/* Zone 1: Qualität (Kompakt = Standard) */}
        <div
          className="mx-segment p-0.5 inline-flex items-center gap-0.5"
          title="Kompakt = kleinere Auflösung (JPG) | Original = 100% volle Auflösung (PNG)"
        >
          <button
            type="button"
            data-active={quality === 'compact' ? 'true' : undefined}
            onClick={() => setQuality('compact')}
            className="mx-btn px-2.5 py-1 font-semibold transition-all cursor-pointer"
          >
            ⚡ Kompakt
          </button>
          <button
            type="button"
            data-active={quality === 'original' ? 'true' : undefined}
            onClick={() => setQuality('original')}
            className="mx-btn px-2.5 py-1 font-semibold transition-all cursor-pointer"
          >
            💎 Original
          </button>
        </div>

        <div className="h-4 w-px bg-black/12 dark:bg-white/15" />

        {/* Zone 2: Aktiver Bereich (Ganzes Fenster vs. Gezogener Rahmen) */}
        {!hasValidSelection ? (
          <div
            style={{ borderRadius: 'var(--mx-radius-pill)' }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))] border border-[var(--lumina-accent)]/35 font-semibold"
            title="Aktuell wird das ganze Fenster aufgenommen. Ziehe mit der Maus einen Rahmen auf dem Bildschirm, wenn du nur einen Ausschnitt möchtest."
          >
            <span>🖼️</span>
            <span>Ganzes Fenster</span>
            <span className="text-[11px] font-normal opacity-80">
              (oder Rahmen ziehen ✂️)
            </span>
          </div>
        ) : (
          <div
            style={{ borderRadius: 'var(--mx-radius-pill)' }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold"
          >
            <span>✂️</span>
            <span>
              Ausschnitt ({Math.round(selection!.w)}×{Math.round(selection!.h)})
            </span>
            <button
              type="button"
              onClick={() => setSelection(null)}
              style={{ borderRadius: 'var(--mx-radius-pill)' }}
              className="ml-0.5 px-1.5 py-0.5 bg-emerald-200/70 hover:bg-emerald-300 dark:bg-emerald-800 dark:hover:bg-emerald-700 text-emerald-900 dark:text-emerald-100 text-[10px] font-bold transition cursor-pointer"
              title="Rahmen aufheben und wieder das ganze Fenster wählen"
            >
              ↺ Ganzes Fenster
            </button>
          </div>
        )}

        <div className="h-4 w-px bg-black/12 dark:bg-white/15" />

        {/* Zone 3: Wohin senden? (Immer dieselben 3 glasklaren Aktions-Buttons!) */}
        <button
          type="button"
          data-variant="primary"
          disabled={busy}
          onClick={() => executeCapture('chat', !hasValidSelection)}
          className="mx-btn px-3 py-1 hover:brightness-110 font-semibold transition flex items-center gap-1.5 cursor-pointer"
          title={hasValidSelection ? 'Gezogenen Ausschnitt in den Chat einfügen' : 'Ganzes Fenster in den Chat einfügen'}
        >
          <span>💬</span>
          <span>In den Chat</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => executeCapture('sketchpad', !hasValidSelection)}
          className="mx-btn px-3 py-1 hover:brightness-97 dark:hover:brightness-110 font-semibold transition flex items-center gap-1.5 cursor-pointer"
          title={hasValidSelection ? 'Gezogenen Ausschnitt im Skizzenbrett öffnen' : 'Ganzes Fenster im Skizzenbrett öffnen'}
        >
          <span>✏️</span>
          <span>Ins Skizzenbrett</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => executeCapture('save', !hasValidSelection)}
          className="mx-btn px-3 py-1 hover:brightness-97 dark:hover:brightness-110 font-semibold transition flex items-center gap-1.5 cursor-pointer"
          title={hasValidSelection ? 'Gezogenen Ausschnitt als Bilddatei speichern' : 'Ganzes Fenster als Bilddatei speichern'}
        >
          <span>💾</span>
          <span>Speichern</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            setActive(false);
            setFrozenSnapshotUrl(null);
          }}
          className="mx-btn ml-0.5 w-7 h-7 !bg-rose-50 hover:!bg-rose-500 !text-rose-600 hover:!text-white dark:!bg-rose-950/60 dark:!text-rose-300 dark:hover:!bg-rose-600 dark:hover:!text-white flex items-center justify-center font-bold transition cursor-pointer"
          title="Schließen (Esc)"
        >
          ✕
        </button>
      </div>

      {/* Auswahl-Rechteck */}
      {selection && selection.w > 4 && selection.h > 4 && (
        <div
          className="pointer-events-none fixed border-2 border-[var(--lumina-accent)] bg-white/5 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)] rounded-xl"
          style={{
            left: selection.x,
            top: selection.y,
            width: selection.w,
            height: selection.h,
          }}
        />
      )}
    </div>
  );
};
