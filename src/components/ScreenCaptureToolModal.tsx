import React, { useEffect, useState, useRef } from 'react';
import { saveImageBlobOnAndroidNative } from '../utils/exportFile';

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
  // 1. Auf Android-Tablet: Echter WebView-Hardware-Framebuffer
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.MatrixelMedia?.captureWebView) {
      const res = await cap.Plugins.MatrixelMedia.captureWebView();
      if (res?.ok && res?.dataUrl) return String(res.dataUrl);
    }
  } catch {}

  // 2. Auf Linux-PC: Echter Gdk/X11-GPU-Framebuffer via Vite/Local-Endpoint
  try {
    const resp = await fetch('/api/native-viewport-capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientX,
        clientY,
        vw: window.innerWidth,
        vh: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.ok && data?.dataUrl) {
        return String(data.dataUrl);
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

  // Bei "Kompakt" niedrigere Auflösung (0.7x) + JPG, bei "Original" 100% Original-Pixel + PNG!
  const resFactor = quality === 'original' ? 1.0 : 0.7;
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
  const [quality, setQuality] = useState<CaptureQualityMode>('original');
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
      // Sofort (BEVOR das Overlay gerendert wird!) den echten GPU-Framebuffer abgreifen!
      const hwSnap = await grabTrueHardwareFramebuffer(
        Number(detail.clientX || 0),
        Number(detail.clientY || 0)
      );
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
        window.dispatchEvent(
          new CustomEvent('matrixel:open-backdrop-stage', {
            detail: { stage: 'whiteboard' },
          })
        );
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('matrixel:whiteboard-load-file', {
              detail: { file },
            })
          );
        }, 80);
      }
      setActive(false);
      setFrozenSnapshotUrl(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={overlayRef}
      data-screen-capture-overlay="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="fixed inset-0 z-[99980] select-none cursor-crosshair"
      style={
        frozenSnapshotUrl
          ? {
              backgroundImage: `url(${frozenSnapshotUrl})`,
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
            }
          : { backgroundColor: 'rgba(15, 23, 42, 0.22)' }
      }
    >
      {selection && selection.w > 4 && selection.h > 4 && (
        <div
          className="fixed border-2 border-sky-400 bg-sky-400/10 pointer-events-none shadow-lg"
          style={{
            left: selection.x,
            top: selection.y,
            width: selection.w,
            height: selection.h,
          }}
        >
          <span className="absolute -top-6 left-0 rounded bg-sky-600 px-1.5 py-0.5 text-[11px] font-mono text-white shadow">
            {Math.round(selection.w)} × {Math.round(selection.h)} px ({quality === 'original' ? 'PNG Original' : 'JPG Kompakt'})
          </span>
        </div>
      )}

      <div
        data-capture-toolbar="true"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[99990] flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/95 px-3.5 py-2 text-xs text-white shadow-2xl backdrop-blur-md cursor-default"
      >
        <span className="font-semibold text-sky-400">📸 Screenshot:</span>

        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-800/90 p-0.5">
          <button
            type="button"
            onClick={() => setQuality('compact')}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
              quality === 'compact' ? 'bg-sky-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
            title="Kompaktes JPG (1x Auflösung) – ideal und schnell für den Chat"
          >
            ⚡ Kompakt (JPG)
          </button>
          <button
            type="button"
            onClick={() => setQuality('original')}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
              quality === 'original' ? 'bg-indigo-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
            title="Original-Auflösung (2x HD PNG)"
          >
            💎 Original (PNG)
          </button>
        </div>

        <span className="text-slate-600">|</span>

        <button
          type="button"
          disabled={busy}
          onClick={() => executeCapture('chat', true)}
          className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1.5 font-medium transition"
          title="Gesamtes Fenster fotografieren und in den Chat einfügen"
        >
          🖼️ Ganzes Fenster → Chat
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => executeCapture('sketchpad', true)}
          className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1.5 font-medium transition"
          title="Gesamtes Fenster auf dem Skizzenbrett öffnen"
        >
          ✏️ → Skizzenbrett
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => executeCapture('save', true)}
          className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1.5 font-medium transition"
          title="Gesamtes Fenster als Bilddatei (.jpg / .png) speichern"
        >
          💾 Speichern
        </button>

        <span className="text-slate-600">|</span>
        <span className="text-[11px] text-slate-300">
          {selection && selection.w > 12
            ? `✂️ Auswahl (${Math.round(selection.w)}×${Math.round(selection.h)}):`
            : '✂️ Oder Rechteck ziehen'}
        </span>

        {selection && selection.w > 12 && selection.h > 12 && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => executeCapture('chat', false)}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1.5 font-semibold transition"
            >
              💬 Auswahl → Chat
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => executeCapture('sketchpad', false)}
              className="rounded-lg bg-amber-600 hover:bg-amber-500 px-2.5 py-1.5 font-semibold transition"
            >
              ✏️ Auswahl → Skizzenbrett
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => executeCapture('save', false)}
              className="rounded-lg bg-sky-600 hover:bg-sky-500 px-2.5 py-1.5 font-semibold transition"
            >
              💾 Auswahl speichern
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setActive(false)}
          className="ml-1 rounded-lg bg-rose-600/80 hover:bg-rose-600 px-2 py-1.5 font-bold"
          title="Schließen (Esc)"
        >
          ✕
        </button>
      </div>
    </div>
  );
};
