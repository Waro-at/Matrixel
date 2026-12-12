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

function getEffectiveZOrder(el: HTMLElement): number {
  let cur: HTMLElement | null = el;
  let score = 0;
  let depth = 0;
  while (cur && cur !== document.body) {
    const cs = window.getComputedStyle(cur);
    const z = parseInt(cs.zIndex || '0', 10);
    if (!Number.isNaN(z) && z !== 0) {
      score += z * 1000;
    }
    if (cs.position === 'fixed' || cs.position === 'sticky') {
      score += 50000;
    } else if (cs.position === 'absolute') {
      score += 5000;
    }
    cur = cur.parentElement;
    depth++;
  }
  return score + depth;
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
      : vw > 1600
      ? 0.85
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

  // Overlay kurz unsichtbar machen für sauberes elementFromPoint-Sampling
  const overlayEl = document.querySelector('[data-screen-capture-overlay]') as HTMLElement | null;
  if (overlayEl) overlayEl.style.pointerEvents = 'none';

  const rawEls = Array.from(document.body.querySelectorAll('*')) as HTMLElement[];
  const visibleItems: Array<{ el: HTMLElement; r: DOMRect; cs: CSSStyleDeclaration; zScore: number; area: number; idx: number }> = [];

  for (let idx = 0; idx < rawEls.length; idx++) {
    const el = rawEls[idx];
    if (el.closest('[data-screen-capture-overlay]') || el.closest('[data-ui-inspector-overlay]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) continue;

    visibleItems.push({
      el,
      r,
      cs,
      zScore: getEffectiveZOrder(el),
      area: r.width * r.height,
      idx,
    });
  }

  if (overlayEl) overlayEl.style.pointerEvents = '';

  // Sortierung: Zuerst niedrigere Z-Layer, innerhalb desselben Z-Layers große Hintergrundflächen ZUERST
  // und kleinere Kärtchen/Buttons/Texte IMMER OBENAUF!
  visibleItems.sort((a, b) => {
    const zDiff = Math.floor(a.zScore / 1000) - Math.floor(b.zScore / 1000);
    if (zDiff !== 0) return zDiff;
    if (a.el.contains(b.el)) return -1;
    if (b.el.contains(a.el)) return 1;
    return a.idx - b.idx;
  });

  for (const item of visibleItems) {
    const { el, r, cs } = item;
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

    if (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0) {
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
        const fSize = Math.min(15, Math.max(10, parseFloat(cs.fontSize || '12')));
        ctx.font = `${cs.fontWeight || '400'} ${fSize}px sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillText(val.slice(0, 90), r.left + 10, r.top + r.height / 2);
        ctx.restore();
      }
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      const node = el.childNodes[i];
      if (node.nodeType === Node.TEXT_NODE) {
        const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.left, r.top, r.width, r.height);
        ctx.clip();
        ctx.fillStyle = cs.color || (isDark ? '#e5e7eb' : '#1f2937');
        const fontSize = Math.min(20, Math.max(9, parseFloat(cs.fontSize || '12')));
        ctx.font = `${cs.fontWeight || '400'} ${fontSize}px sans-serif`;
        ctx.textBaseline = 'top';
        const padL = Math.min(24, parseFloat(cs.paddingLeft || '0') || 2);
        const padT = Math.min(20, parseFloat(cs.paddingTop || '0') || 2);
        const maxW = Math.max(20, r.width - padL - 4);
        const words = txt.split(' ');
        let line = '';
        let yPos = r.top + padT;
        const lineH = fontSize * 1.3;
        for (const w of words) {
          const testLine = line ? `${line} ${w}` : w;
          if (ctx.measureText(testLine).width > maxW && line) {
            ctx.fillText(line, r.left + padL, yPos);
            line = w;
            yPos += lineH;
            if (yPos > r.bottom - 2) break;
          } else {
            line = testLine;
          }
        }
        if (line && yPos <= r.bottom) {
          ctx.fillText(line, r.left + padL, yPos);
        }
        ctx.restore();
      }
    }
  }

  let outCanvas = fullCanvas;
  if (crop && crop.w > 12 && crop.h > 12) {
    outCanvas = document.createElement('canvas');
    outCanvas.width = Math.round(crop.w * dpr);
    outCanvas.height = Math.round(crop.h * dpr);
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
        Math.round(crop.w * dpr),
        Math.round(crop.h * dpr)
      );
    }
  }

  const mime = quality === 'original' ? 'image/png' : 'image/webp';
  const ext = quality === 'original' ? 'png' : 'webp';
  const qVal = quality === 'original' ? undefined : 0.86;

  const blob = await new Promise<Blob | null>((resolve) => {
    outCanvas.toBlob((b) => resolve(b), mime, qVal);
  });
  return { blob, ext, mime };
}

export const ScreenCaptureToolModal: React.FC = () => {
  const [active, setActive] = useState(false);
  const [quality, setQuality] = useState<CaptureQualityMode>('compact');
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [busy, setBusy] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleToggle = () => {
      setActive((prev) => {
        const next = !prev;
        if (next) {
          setSelection(null);
          setDragStart(null);
        }
        return next;
      });
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && active) setActive(false);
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
      const { blob, ext, mime } = await renderCleanWindowCanvas(crop, quality);
      if (!blob) return;
      const fileName = `screenshot-${quality}-${Date.now()}.${ext}`;
      if (target === 'save') {
        await saveCapturedImageBlob(blob, fileName);
      } else if (target === 'chat') {
        const file = new File([blob], fileName, { type: mime });
        window.dispatchEvent(
          new CustomEvent('matrixel:ui-inspector-to-chat', {
            detail: { file, note: '' },
          })
        );
      } else if (target === 'sketchpad') {
        const dataUrl = await blobToDataUrl(blob);
        window.dispatchEvent(
          new CustomEvent('matrixel:ui-inspector-to-whiteboard', {
            detail: { dataUrl, title: fileName },
          })
        );
      }
      setActive(false);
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
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.22)' }}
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
            {Math.round(selection.w)} × {Math.round(selection.h)} px ({quality === 'original' ? 'Original HD' : 'Kompakt'})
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
            title="Niedrigere Spar-Auflösung (WebP) – ideal und schnell für den Chat"
          >
            ⚡ Kompakt
          </button>
          <button
            type="button"
            onClick={() => setQuality('original')}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
              quality === 'original' ? 'bg-indigo-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
            title="Volle Original-Auflösung (2x HD PNG)"
          >
            💎 Original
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
          title="Gesamtes Fenster als Bilddatei speichern"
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
