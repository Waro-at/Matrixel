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

  if (fullClassAndId.includes('main-hdr') || fullClassAndId.includes('header') || chain.some((n) => n.tagName === 'HEADER')) {
    tsxFile = 'src/components/header/AppTopHeaderBar.tsx';
    componentName = 'AppTopHeaderBar';
  } else if (fullClassAndId.includes('easel') || fullClassAndId.includes('atelier') || fullClassAndId.includes('leuchttisch') || fullClassAndId.includes('staffelei')) {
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
  } else if (fullClassAndId.includes('whiteboard') || fullClassAndId.includes('skizze') || chain.some((n) => n.tagName === 'CANVAS')) {
    tsxFile = 'src/modules/workbench/WorkbenchWhiteboardStage.tsx';
    componentName = 'WorkbenchWhiteboardStage';
  } else if (fullClassAndId.includes('notes') || fullClassAndId.includes('todo') || fullClassAndId.includes('pinwand')) {
    tsxFile = 'src/components/NotesTodoBoardModal.tsx';
    componentName = 'NotesTodoBoardModal';
  } else if (fullClassAndId.includes('workbench') || fullClassAndId.includes('werkbank') || fullClassAndId.includes('trockendock')) {
    tsxFile = 'src/modules/workbench/WorkbenchPanel.tsx';
    componentName = 'WorkbenchPanel';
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

export async function renderUiDiagnosticSnapshotBlob(info: InspectedTargetInfo | null): Promise<Blob | null> {
  const vw = Math.max(800, window.innerWidth || 1280);
  const vh = Math.max(600, window.innerHeight || 800);
  const canvas = document.createElement('canvas');
  canvas.width = vw;
  canvas.height = vh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Hintergrund im aktuellen Matrixel-Look zeichnen
  const isDark = document.documentElement.classList.contains('dark');
  ctx.fillStyle = isDark ? '#14171c' : '#f7f4eb';
  ctx.fillRect(0, 0, vw, vh);

  // 2. Falls ein <canvas> (z.B. Skizzenbrett) oder <img> im Viewport sichtbar ist, originalgetreu einzeichnen
  document.querySelectorAll('canvas, img').forEach((node) => {
    try {
      const r = node.getBoundingClientRect();
      if (r.width > 10 && r.height > 10 && r.bottom > 0 && r.top < vh) {
        ctx.drawImage(node as CanvasImageSource, r.left, r.top, r.width, r.height);
      }
    } catch {
      // Cross-origin image ignorieren
    }
  });

  // 3. Alle sichtbaren UI-Boxen & Texte als scharfe Röntgen-Skizze der aktuellen Matrixel-Ansicht einzeichnen
  const uiNodes = Array.from(document.querySelectorAll('header, aside, main, section, button, input, textarea, [role="dialog"], h1, h2, h3, p, span'));
  for (const node of uiNodes.slice(0, 350)) {
    const el = node as HTMLElement;
    if (el.closest('[data-mx-inspector-overlay="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;

    if (['HEADER', 'ASIDE', 'BUTTON', 'INPUT', 'TEXTAREA'].includes(el.tagName) || el.getAttribute('role') === 'dialog') {
      ctx.fillStyle = isDark ? 'rgba(38, 43, 54, 0.78)' : 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(r.left, r.top, r.width, r.height);
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(r.left, r.top, r.width, r.height);
    }

    if (el.children.length === 0 && el.innerText && el.innerText.trim().length > 0) {
      const txt = el.innerText.trim().replace(/\s+/g, ' ').slice(0, 65);
      ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
      ctx.font = '12px sans-serif';
      ctx.fillText(txt, r.left + 4, r.top + Math.min(r.height - 4, 16));
    }
  }

  // 4. Wenn ein spezifisches Bauteil mit dem Fadenkreuz ausgewählt wurde: Leuchtend rot markieren + Quellcode-Banner!
  if (info) {
    const { x, y, width, height } = info.rect;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
    ctx.fillRect(x, y, width, height);

    // Info-Banner oben ins Bild zeichnen
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, 16, Math.min(vw - 32, 760), 74);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, Math.min(vw - 32, 760), 74);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`🎯 QUELLE: ${info.tsxFile} (${info.componentName})`, 30, 44);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '13px sans-serif';
    ctx.fillText(`Bauteil: ${info.label} · Tag: <${info.tagName}> · Position: ${x},${y} (${width}×${height}px)`, 30, 72);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, 16, 520, 44);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`📸 Matrixel Ansichts-Aufnahme (${new Date().toLocaleTimeString('de-DE')})`, 28, 44);
  }

  return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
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
      window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard' } }));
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
    const blob = await renderUiDiagnosticSnapshotBlob(current);
    setActive(false);
    setLocked(null);
    setHovered(null);
    if (!blob) return;
    const file = new File([blob], `inspektor-${current.componentName}-${Date.now()}.png`, { type: 'image/png' });
    window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard' } }));
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } }));
    }, 140);
  };

  const sendToChat = async () => {
    if (!current) return;
    const blob = await renderUiDiagnosticSnapshotBlob(current);
    setActive(false);
    setLocked(null);
    setHovered(null);
    if (blob) {
      const file = new File([blob], `bauteil-${current.componentName}-${Date.now()}.png`, { type: 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
    }
    const snippet = `[🎯 UI-Inspektor · Datei: ${current.tsxFile} · Komponente: ${current.componentName} · Bauteil: "${current.label}" (${current.domSnippet})] `;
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
        <div className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] w-[92vw] max-w-xl rounded-2xl bg-slate-900/95 text-white border border-emerald-400/70 p-4 shadow-2xl">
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
