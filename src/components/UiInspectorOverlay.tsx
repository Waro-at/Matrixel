import { skizzenUebergabePuffer } from '../modules/skizzenatelier/SkizzenUebergabePuffer';
import { MatrixelMedia } from '../utils/exportFile';
import React, { useEffect, useState, useCallback } from 'react';
import { Crosshair, PenTool, MessageSquarePlus, X, FileCode, Camera } from 'lucide-react';

interface InspectedTargetInfo {
  tsxFile: string;
  componentName: string;
  tagName: string;
  label: string;
  rect: { x: number; y: number; width: number; height: number };
  domSnippet: string;
}

export function detectTsxSourceForElement(el: HTMLElement | null): InspectedTargetInfo | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const chain: HTMLElement[] = [];
  let cur: HTMLElement | null = el;
  while (cur && chain.length < 15) {
    chain.push(cur);
    cur = cur.parentElement;
  }

  const fullClassAndId = chain
    .map((n) => `${n.tagName} ${n.id || ''} ${typeof n.className === 'string' ? n.className : ''} ${n.getAttribute('data-hebamme-spot') || ''} ${n.getAttribute('aria-label') || ''} ${n.getAttribute('title') || ''}`)
    .join(' ')
    .toLowerCase();

  let tsxFile = 'src/App.tsx';
  let componentName = 'App';

  const inTrueEaselScope = Boolean(el.closest('.easel-theme-scope'));
  if (el.closest('[data-mx-workspaces-bar="true"]')) {
    tsxFile = 'src/components/header/HeaderOpenWorkspacesBar.tsx';
    componentName = 'HeaderOpenWorkspacesBar';
  } else if (el.closest('[data-mx-desktop-kiosk="true"]') || el.closest('[data-mx-desktop-menu="true"]')) {
    tsxFile = 'src/modules/desktop/DesktopKioskSurface.tsx';
    componentName = 'DesktopKioskSurface';
  } else if (fullClassAndId.includes('main-hdr') || chain.some((n) => n.tagName === 'HEADER')) {
    tsxFile = 'src/components/header/AppTopHeaderBar.tsx';
    componentName = 'AppTopHeaderBar';
  } else if (inTrueEaselScope) {
    if (fullClassAndId.includes('lightbox') || fullClassAndId.includes('kontaktabzug')) {
      tsxFile = 'src/modules/easel/EaselLightboxGrid.tsx';
      componentName = 'EaselLightboxGrid';
    } else if (fullClassAndId.includes('portfolio') || fullClassAndId.includes('mappe')) {
      tsxFile = 'src/modules/easel/EaselPortfolioHeaderBar.tsx';
      componentName = 'EaselPortfolioHeaderBar';
    } else {
      tsxFile = 'src/modules/easel/EaselPanel.tsx';
      componentName = 'EaselPanel';
    }
  } else if (chain.some((n) => n.tagName === 'FOOTER') || fullClassAndId.includes('main-cmp') || fullClassAndId.includes('composer') || chain.some((n) => n.tagName === 'TEXTAREA')) {
    tsxFile = 'src/components/ChatComposer.tsx';
    componentName = 'ChatComposer';
  } else if (fullClassAndId.includes('whiteboard') || fullClassAndId.includes('skizze') || chain.some((n) => n.tagName === 'CANVAS')) {
    tsxFile = 'src/modules/skizzenatelier/SkizzenAtelierBuehne.tsx';
    componentName = 'SkizzenAtelierBuehne';
  } else if (fullClassAndId.includes('notes') || fullClassAndId.includes('todo') || fullClassAndId.includes('pinwand')) {
    tsxFile = 'src/components/NotesTodoBoardModal.tsx';
    componentName = 'NotesTodoBoardModal';
  } else if (fullClassAndId.includes('workbench') || fullClassAndId.includes('werkbank') || fullClassAndId.includes('trockendock')) {
    tsxFile = 'src/core/apps/AppSchrankOverlay.tsx';
    componentName = 'AppSchrankOverlay';
  } else if (fullClassAndId.includes('sidebar') || chain.some((n) => n.tagName === 'ASIDE')) {
    tsxFile = 'src/components/Sidebar.tsx';
    componentName = 'Sidebar';
  } else if (fullClassAndId.includes('composer') || chain.some((n) => n.tagName === 'TEXTAREA') || fullClassAndId.includes('büroklammer') || fullClassAndId.includes('senden')) {
    tsxFile = 'src/components/ChatComposer.tsx';
    componentName = 'ChatComposer';
  } else if (fullClassAndId.includes('settings') || fullClassAndId.includes('einstellungen')) {
    tsxFile = 'src/components/SettingsModal.tsx';
    componentName = 'SettingsModal';
  } else if (fullClassAndId.includes('memory') || fullClassAndId.includes('gedächtnis')) {
    tsxFile = 'src/components/MemoryInspectorModal.tsx';
    componentName = 'MemoryInspectorModal';
  } else if (fullClassAndId.includes('message') || fullClassAndId.includes('chat')) {
    tsxFile = 'src/components/ChatMessageList.tsx';
    componentName = 'ChatMessageList';
  }

  const rawText = (el.getAttribute('title') || el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 70);
  const tagName = el.tagName.toLowerCase();
  const domSnippet = `<${tagName}${el.id ? ` id="${el.id}"` : ''}${el.getAttribute('title') ? ` title="${el.getAttribute('title')}"` : ''}>`;

  return {
    tsxFile,
    componentName,
    tagName,
    label: rawText || `<${tagName}>`,
    rect: {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    domSnippet,
  };
}

let lastInspectorTriggerX = 0;
let lastInspectorTriggerY = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('mousedown', (e) => {
    lastInspectorTriggerX = e.clientX;
    lastInspectorTriggerY = e.clientY;
  }, true);
}

async function grabTrueHardwareFramebuffer(clientX: number, clientY: number): Promise<string | null> {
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
    });
    const resp = await fetch(`/__matrixel_gpu_capture?${params.toString()}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.ok && typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        return data.dataUrl;
      }
    }
  } catch {}

  return null;
}

export async function renderUiDiagnosticSnapshotBlob(info: InspectedTargetInfo | null): Promise<Blob | null> {
  if (!info) return null;
  try {
    const vwNative = Math.max(320, window.innerWidth);
    const vhNative = Math.max(240, window.innerHeight);
    const hideStyle = document.createElement('style');
    hideStyle.id = '__matrixel_hide_inspector_shot__';
    hideStyle.textContent = '[data-mx-inspector-overlay], [data-mx-inspector-overlay="true"], [data-ui-inspector], [data-ui-inspector-overlay] { display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }';
    document.head.appendChild(hideStyle);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    await new Promise((r) => setTimeout(r, 220));
    const nativeDataUrl = await grabTrueHardwareFramebuffer(lastInspectorTriggerX, lastInspectorTriggerY);
    hideStyle.remove();

    if (nativeDataUrl) {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = (e) => reject(e);
        im.src = nativeDataUrl;
      });
      const canvas = document.createElement('canvas');
      const scale = 0.78;
      canvas.width = Math.round(vwNative * scale);
      canvas.height = Math.round(vhNative * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, vwNative, vhNative);

        const tr = info.rect;
        ctx.save();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 4]);
        ctx.strokeRect(tr.x, tr.y, tr.width, tr.height);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
        ctx.fillRect(tr.x, tr.y, tr.width, tr.height);

        const label = `${info.componentName} (${info.tsxFile})`;
        ctx.font = 'bold 13px monospace';
        const tw = ctx.measureText(label).width;
        const lx = Math.max(8, Math.min(tr.x, vwNative - tw - 24));
        const ly = tr.y > 34 ? tr.y - 28 : Math.min(vhNative - 30, tr.y + tr.height + 6);
        ctx.fillStyle = '#065f46';
        ctx.fillRect(lx, ly, tw + 16, 22);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([]);
        ctx.strokeRect(lx, ly, tw + 16, 22);
        ctx.fillStyle = '#ecfdf5';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx + 8, ly + 11);
        ctx.restore();

        return await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86)
        );
      }
    }
  } catch {}

  const vw = Math.max(window.innerWidth || 1280, 320);
  const vh = Math.max(window.innerHeight || 800, 240);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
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

  const all = Array.from(document.body.querySelectorAll('*')) as HTMLElement[];
  for (const el of all) {
    if (el.closest('[data-ui-inspector-overlay]') || el.closest('[data-inspector-overlay]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) continue;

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

    if (el.children.length === 0) for (let i = 0; i < el.childNodes.length; i++) {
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

  if (info) {
    const tr = info.rect;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
    ctx.fillRect(tr.x, tr.y, tr.width, tr.height);
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 3;
    ctx.strokeRect(tr.x, tr.y, tr.width, tr.height);

    const bannerH = 54;
    const bannerY = tr.y > bannerH + 16 ? 10 : Math.max(10, vh - bannerH - 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    roundRectPath(12, bannerY, Math.min(vw - 24, 760), bannerH, 10);
    ctx.fill();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.stroke();

    const filePath = (info as unknown as Record<string, string>)["tsxFile"] || 'src/App.tsx';
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 14px monospace';
    ctx.textBaseline = 'top';
    ctx.fillText(`🎯 QUELLE: ${filePath} (${info.componentName})`, 24, bannerY + 10);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px sans-serif';
    ctx.fillText(`Bauteil: ${info.label} · Tag: <${info.tagName}> · Position: ${Math.round(tr.x)},${Math.round(tr.y)} (${Math.round(tr.width)}×${Math.round(tr.height)}px)`, 24, bannerY + 32);
  }

  return await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export const UiInspectorOverlay: React.FC = () => {
  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState<InspectedTargetInfo | null>(null);
  const [locked, setLocked] = useState<InspectedTargetInfo | null>(null);

  useEffect(() => {
    const onToggle = () => {
      setActive((prev) => {
        const next = !prev;
        if (!next) {
          setHovered(null);
          setLocked(null);
        }
        return next;
      });
    };
    const onCaptureViewToWhiteboard = async () => {
      const blob = await renderUiDiagnosticSnapshotBlob(null);
      if (!blob) return;
      const file = new File([blob], `matrixel-ansicht-${Date.now()}.png`, { type: 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard', forceOpen: true } }));
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } }));
      }, 120);
    };
    window.addEventListener('matrixel:toggle-ui-inspector', onToggle);
    window.addEventListener('matrixel:capture-view-to-whiteboard', onCaptureViewToWhiteboard);
    return () => {
      window.removeEventListener('matrixel:toggle-ui-inspector', onToggle);
      window.removeEventListener('matrixel:capture-view-to-whiteboard', onCaptureViewToWhiteboard);
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: MouseEvent) => {
      if (!active || locked) return;
      const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (!target || target.closest('[data-mx-inspector-overlay="true"]')) return;
      setHovered(detectTsxSourceForElement(target));
    },
    [active, locked]
  );

  const handleClick = useCallback(
    (e: MouseEvent) => {
      if (!active || locked) return;
      const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (!target || target.closest('[data-mx-inspector-overlay="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
      const info = detectTsxSourceForElement(target);
      setHovered(info);
      setLocked(info);
    },
    [active, locked]
  );

  useEffect(() => {
    if (!active) return;
    window.addEventListener('mousemove', handlePointerMove, true);
    window.addEventListener('click', handleClick, true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActive(false);
        setHovered(null);
        setLocked(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove, true);
      window.removeEventListener('click', handleClick, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [active, handlePointerMove, handleClick]);

  if (!active) return null;

  const current = locked || hovered;

  const sendToWhiteboard = async () => {
    if (!current) return;
    const targetSnap = current;
    setActive(false);
    setLocked(null);
    setHovered(null);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const blob = await renderUiDiagnosticSnapshotBlob(targetSnap);
    if (!blob) return;
    const file = new File([blob], `inspektor-${targetSnap.componentName}-${Date.now()}.png`, { type: 'image/png' });
    window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard', forceOpen: true } }));
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } }));
    }, 140);
  };

  const sendToChat = async () => {
    if (!current) return;
    const targetSnap = current;
    setActive(false);
    setLocked(null);
    setHovered(null);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const blob = await renderUiDiagnosticSnapshotBlob(targetSnap);
    if (blob) {
      const file = new File([blob], `bauteil-${targetSnap.componentName}-${Date.now()}.png`, { type: 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
    }
    const snippet = `[🎯 UI-Inspektor · Datei: ${targetSnap.tsxFile} · Komponente: ${targetSnap.componentName} · Bauteil: "${targetSnap.label}" (${targetSnap.domSnippet})] `;
    window.dispatchEvent(new CustomEvent('matrixel:composer-insert-text', { detail: { text: snippet } }));
  };

  return (
    <div data-mx-inspector-overlay="true" className="fixed inset-0 z-[9998] pointer-events-none">
      {/* Obere Info-Leiste */}
      <div className="pointer-events-auto fixed top-3 left-1/2 -translate-x-1/2 z-[9999] flex flex-wrap items-center gap-2 rounded-2xl bg-slate-900/95 text-white border border-emerald-400/60 px-4 py-2.5 shadow-2xl">
        <Crosshair className="w-4 h-4 text-emerald-400 animate-pulse" />
        <span className="text-xs font-bold">
          {locked
            ? `🎯 Ausgewählt: ${locked.tsxFile}`
            : '🎯 Bauteil-Inspektor aktiv: Tippe oder klicke auf ein Element in Matrixel!'}
        </span>
        {current && (
          <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[11px] font-mono text-emerald-300">
            {current.tsxFile} · {current.label.slice(0, 32)}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            setActive(false);
            setLocked(null);
            setHovered(null);
          }}
          className="ml-2 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-xs font-semibold"
        >
          ✕ Schließen (Esc)
        </button>
      </div>

      {/* Roter Markierungsrahmen um das aktuell anvisierte Bauteil */}
      {current && (
        <div
          style={{
            left: current.rect.x,
            top: current.rect.y,
            width: current.rect.width,
            height: current.rect.height,
          }}
          className="fixed border-2 border-rose-500 bg-rose-500/10 rounded-lg transition-all duration-75 pointer-events-none"
        >
          <div className="absolute -top-7 left-0 whitespace-nowrap rounded-md bg-slate-900 text-emerald-300 border border-emerald-400/50 px-2 py-0.5 text-[11px] font-mono shadow-lg">
            📄 {current.tsxFile} ({current.componentName})
          </div>
        </div>
      )}

      {/* Aktions-Dialog nach dem Antippen eines Bauteils */}
      {locked && (
        <div className={`pointer-events-auto fixed ${locked.rect.y + locked.rect.height > (typeof window !== "undefined" ? window.innerHeight * 0.58 : 500) ? "top-16" : "bottom-6"} left-1/2 -translate-x-1/2 z-[9999] w-[92vw] max-w-xl rounded-2xl bg-slate-900/95 text-white border border-emerald-400/70 p-4 shadow-2xl transition-all duration-150`}>
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold uppercase tracking-wider">
                <FileCode className="w-4 h-4" />
                <span>Gefundene Quellcode-Datei (.tsx)</span>
              </div>
              <div className="font-mono text-sm font-bold text-white mt-0.5">{locked.tsxFile}</div>
              <div className="text-xs text-slate-300 mt-0.5">
                Komponente: <span className="font-semibold text-amber-300">{locked.componentName}</span> · Bauteil:{' '}
                <span className="font-mono text-slate-200">{locked.label}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLocked(null)}
              className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-slate-300"
              title="Anderes Bauteil wählen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => void sendToChat()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2.5 text-xs font-bold shadow-lg transition"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>📸 Screenshot + .tsx-Pfad in den Chat</span>
            </button>
            <button
              type="button"
              onClick={() => void sendToWhiteboard()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white px-3 py-2.5 text-xs font-bold shadow-lg transition"
            >
              <PenTool className="w-4 h-4" />
              <span>✏️ Im Skizzenbrett markieren</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
