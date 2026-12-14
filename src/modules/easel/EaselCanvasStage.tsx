import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Brush, Hand, MoveHorizontal, Scissors, Sliders, Type, ZoomIn, ZoomOut } from 'lucide-react';
import { Redo2, Undo2 as StepUndoIcon } from 'lucide-react';
import type { EaselAspectRatio, EaselDarkroomState, EaselTextLayer, EaselUiExperienceMode, EaselVersionEntry } from './easelTypes';
import {
  DEFAULT_DARKROOM,
  createDefaultTextLayer,
  drawTextLayersOnContext,
  loadHtmlImage,
  prepareOutpaintData,
  removeBackgroundSmartToDataUrl,
  renderDarkroomAndTextToDataUrl,
  transformGeometryToDataUrl,
} from './easelImageOps';
import { EaselStageToolDrawers } from './EaselStageToolDrawers';

export interface MaskExportBundle {
  maskBase64: string;
  guideBase64: string;
  regionHint: string;
}

interface Props {
  uiMode: EaselUiExperienceMode;
  isBackdropTheater?: boolean;
  currentVersion: EaselVersionEntry | null;
  previousVersion: EaselVersionEntry | null;
  canStepUndo?: boolean;
  canStepRedo?: boolean;
  onStepUndo?: () => void;
  onStepRedo?: () => void;
  onSaveDerivedVersion: (opts: { base64: string; mimeType: string; label: string; aspectRatio?: EaselAspectRatio }) => Promise<void>;
  onTriggerOutpaint: (data: { paddedBase64: string; mimeType: string; maskBase64: string; guideBase64: string; regionHint: string; aspectRatio: EaselAspectRatio }) => Promise<void>;
  onMaskChange: (hasMask: boolean, exporter: (() => Promise<MaskExportBundle | null>) | null) => void;
}

export function EaselCanvasStage({
  uiMode,
  isBackdropTheater,
  currentVersion,
  previousVersion, canStepUndo, canStepRedo, onStepUndo, onStepRedo,
  onSaveDerivedVersion,
  onTriggerOutpaint,
  onMaskChange,
}: Props) {
  const [activeTool, setActiveTool] = useState<'none' | 'brush' | 'text' | 'darkroom' | 'transform'>('none');
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(50);

  // Lupe / Zoom & Pan
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [handMode, setHandMode] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // Pinsel & Radierer + Undo
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [brushSubTool, setBrushSubTool] = useState<'paint' | 'erase'>('paint');
  const [brushSize, setBrushSize] = useState(34);
  const [isPainting, setIsPainting] = useState(false);
  const [hasMask, setHasMask] = useState(false);
  const [maskUndo, setMaskUndo] = useState<ImageData[]>([]);

  // Text-Ebenen (Drag & Drop direkt auf dem Bild!)
  const textPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const [textLayers, setTextLayers] = useState<EaselTextLayer[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const draggingTextIdRef = useRef<string | null>(null);

  // Dunkelkammer & Umbau
  const [darkroom, setDarkroom] = useState<EaselDarkroomState>(DEFAULT_DARKROOM);
  const [exportFormat, setExportFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [bgTolerance, setBgTolerance] = useState(36);
  const [busyOp, setBusyOp] = useState(false);

  // Reset bei Bildwechsel
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCompareMode(false);
    setDarkroom(DEFAULT_DARKROOM);
    setTextLayers([]);
    setSelectedTextId(null);
    clearMaskInternal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVersion?.id]);

  // Text-Live-Overlay zeichnen
  useEffect(() => {
    const tc = textPreviewRef.current;
    if (!tc) return;
    const ctx = tc.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, tc.width, tc.height);
    if (textLayers.length > 0) {
      drawTextLayersOnContext(ctx, tc.width, tc.height, textLayers);
    }
  }, [textLayers, currentVersion?.width, currentVersion?.height]);

  const exportMaskBundle = useCallback(async (): Promise<MaskExportBundle | null> => {
    const mc = maskCanvasRef.current;
    if (!mc || !currentVersion) return null;
    const mctx = mc.getContext('2d');
    if (!mctx) return null;
    const w = mc.width, h = mc.height;
    const raw = mctx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = 0, maxY = 0, hits = 0;

    const bwCanvas = document.createElement('canvas'); bwCanvas.width = w; bwCanvas.height = h;
    const bwCtx = bwCanvas.getContext('2d')!;
    const bwImg = bwCtx.createImageData(w, h);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const on = raw[i + 3] > 20;
        if (on) {
          hits++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
        const v = on ? 255 : 0;
        bwImg.data[i] = v; bwImg.data[i + 1] = v; bwImg.data[i + 2] = v; bwImg.data[i + 3] = 255;
      }
    }
    if (hits < 12) return null;
    bwCtx.putImageData(bwImg, 0, 0);

    // Dünne Magenta-Kontur auf Originalbild (Inneres 100% sauber & unverdeckt!)
    const orig = await loadHtmlImage(currentVersion.previewUrl);
    const gCanvas = document.createElement('canvas'); gCanvas.width = w; gCanvas.height = h;
    const gCtx = gCanvas.getContext('2d')!;
    gCtx.drawImage(orig, 0, 0, w, h);
    const gData = gCtx.getImageData(0, 0, w, h);
    const r = 3;
    for (let y = Math.max(0, minY - r); y <= Math.min(h - 1, maxY + r); y++) {
      for (let x = Math.max(0, minX - r); x <= Math.min(w - 1, maxX + r); x++) {
        const i = (y * w + x) * 4;
        if (raw[i + 3] > 20) continue;
        let near = false;
        for (let dy = -r; dy <= r && !near; dy++) {
          const ny = y + dy; if (ny < 0 || ny >= h) continue;
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx; if (nx < 0 || nx >= w) continue;
            if (raw[(ny * w + nx) * 4 + 3] > 20) { near = true; break; }
          }
        }
        if (near) {
          gData.data[i] = 255; gData.data[i + 1] = 0; gData.data[i + 2] = 220; gData.data[i + 3] = 255;
        }
      }
    }
    gCtx.putImageData(gData, 0, 0);

    const cxPct = Math.round(((minX + maxX) / 2 / w) * 100);
    const cyPct = Math.round(((minY + maxY) / 2 / h) * 100);
    const horiz = cxPct < 36 ? 'left' : cxPct > 64 ? 'right' : 'center';
    const vert = cyPct < 36 ? 'upper' : cyPct > 64 ? 'lower' : 'middle';
    const bUrl = bwCanvas.toDataURL('image/png');
    const gUrl = gCanvas.toDataURL('image/jpeg', 0.92);
    return {
      maskBase64: bUrl.slice(bUrl.indexOf(',') + 1),
      guideBase64: gUrl.slice(gUrl.indexOf(',') + 1),
      regionHint: `${vert}-${horiz} area (around x=${cxPct}%, y=${cyPct}%)`,
    };
  }, [currentVersion]);

  const clearMaskInternal = () => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (mc && ctx) ctx.clearRect(0, 0, mc.width, mc.height);
    setHasMask(false);
    setMaskUndo([]);
    onMaskChange(false, null);
  };

  const paintStroke = (clientX: number, clientY: number) => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx) return;
    const rect = mc.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * mc.width;
    const y = ((clientY - rect.top) / rect.height) * mc.height;
    ctx.save();
    if (brushSubTool === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(16, 185, 129, 0.52)';
    }
    ctx.beginPath();
    ctx.arc(x, y, (brushSize * mc.width) / 700, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    setHasMask(true);
    onMaskChange(true, exportMaskBundle);
  };

  const handleUndoMask = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx || !maskUndo.length) return;
    ctx.putImageData(maskUndo[maskUndo.length - 1], 0, 0);
    setMaskUndo((prev) => prev.slice(0, -1));
  }, [maskUndo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && activeTool === 'brush') {
        e.preventDefault();
        handleUndoMask();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, handleUndoMask]);

  const applyDarkroomAndText = async () => {
    if (!currentVersion) return;
    setBusyOp(true);
    try {
      const dataUrl = await renderDarkroomAndTextToDataUrl(currentVersion.previewUrl, darkroom, textLayers, exportFormat);
      await onSaveDerivedVersion({
        base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
        mimeType: exportFormat,
        label: textLayers.length > 0 ? 'Typografie & Feinschliff' : 'Dunkelkammer-Feinschliff',
      });
      setTextLayers([]);
      setDarkroom(DEFAULT_DARKROOM);
      setActiveTool('none');
    } finally {
      setBusyOp(false);
    }
  };

  const handleRemoveBg = async () => {
    if (!currentVersion) return;
    setBusyOp(true);
    try {
      const dataUrl = await removeBackgroundSmartToDataUrl(currentVersion.previewUrl, bgTolerance);
      await onSaveDerivedVersion({ base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mimeType: 'image/png', label: 'Freigestellt (Transparentes PNG)' });
    } finally {
      setBusyOp(false);
    }
  };

  const handleGeometry = async (op: 'rotate90' | 'flipH' | 'flipV' | { cropRatio: EaselAspectRatio }) => {
    if (!currentVersion) return;
    setBusyOp(true);
    try {
      const dataUrl = await transformGeometryToDataUrl(currentVersion.previewUrl, op);
      await onSaveDerivedVersion({
        base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
        mimeType: 'image/png',
        label: typeof op === 'string' ? op : `Zuschnitt ${op.cropRatio}`,
        aspectRatio: typeof op === 'object' ? op.cropRatio : undefined,
      });
    } finally {
      setBusyOp(false);
    }
  };

  const handleOutpaint = async (mode: '16:9' | '9:16' | 'zoom140') => {
    if (!currentVersion) return;
    setBusyOp(true);
    try {
      const data = await prepareOutpaintData(currentVersion.previewUrl, mode);
      await onTriggerOutpaint(data);
      setActiveTool('none');
    } finally {
      setBusyOp(false);
    }
  };

  if (!currentVersion) {
    return (
      <div className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 dark:border-gray-700/80 bg-gray-50/60 dark:bg-gray-900/40 text-center p-8 ${isBackdropTheater ? 'h-full min-h-[420px]' : 'min-h-[240px]'}`}>
        <div className="text-4xl mb-2">🎨</div>
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">Deine Leinwand ist bereit</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mt-1">
          Beschreibe rechts dein Wunschmotiv, öffne den ✏️ Skizzen-Block oder ziehe ein Foto direkt hierher.
        </p>
      </div>
    );
  }

  const imgW = currentVersion.width || 1024;
  const imgH = currentVersion.height || 1024;
  const cssFilter = `brightness(${darkroom.exposure}%) contrast(${darkroom.contrast}%) saturate(${darkroom.saturation}%) sepia(${Math.max(0, darkroom.warmth) * 0.45}%) hue-rotate(${darkroom.warmth < 0 ? darkroom.warmth * 0.4 : 0}deg)`;

  return (
    <div className={`flex flex-col gap-2 ${isBackdropTheater ? 'h-full min-h-0' : ''}`}>
      {/* Haupt-Leuchttisch mit Schachbrett-Transparenz & 50%-400% Mausrad-Lupe */}
      <div
        onWheel={(e) => {
          if (e.ctrlKey || isBackdropTheater || zoom > 1) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.16 : -0.16;
            setZoom((z) => {
              const next = Math.max(0.5, Math.min(4, Number((z + delta).toFixed(2))));
              if (next <= 1) setPan({ x: 0, y: 0 });
              return next;
            });
          }
        }}
        onPointerDown={(e) => {
          if (handMode || (zoom > 1 && activeTool !== 'brush' && activeTool !== 'text')) {
            panStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          }
        }}
        onPointerMove={(e) => {
          if (panStartRef.current) {
            setPan({ x: panStartRef.current.px + (e.clientX - panStartRef.current.x), y: panStartRef.current.py + (e.clientY - panStartRef.current.y) });
          }
        }}
        onPointerUp={() => { panStartRef.current = null; }}
        onPointerLeave={() => { panStartRef.current = null; }}
        style={{
          backgroundImage: 'linear-gradient(45deg, #161a24 25%, transparent 25%), linear-gradient(-45deg, #161a24 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #161a24 75%), linear-gradient(-45deg, transparent 75%, #161a24 75%)',
          backgroundSize: '20px 20px',
          backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
          backgroundColor: '#0d1017',
        }}
        className={`relative overflow-hidden rounded-2xl border border-gray-800 flex items-center justify-center select-none ${
          isBackdropTheater ? 'flex-1 min-h-0' : 'max-h-[390px] min-h-[240px]'
        } ${handMode || zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <div
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center center' }}
          className="relative inline-flex items-center justify-center transition-transform duration-75"
        >
          <img
            src={currentVersion.previewUrl}
            alt={currentVersion.userWish}
            style={{ filter: cssFilter }}
            draggable={false}
            className={`block object-contain rounded-lg shadow-2xl ${isBackdropTheater ? 'max-h-[calc(100vh-195px)] max-w-full' : 'max-h-[375px] max-w-full'}`}
          />

          {/* Vignette-Vorschau */}
          {darkroom.vignette > 0 && (
            <div
              style={{ background: `radial-gradient(circle, transparent 35%, rgba(0,0,0,${darkroom.vignette / 100}) 100%)` }}
              className="pointer-events-none absolute inset-0 rounded-lg"
            />
          )}

          {/* Vorher/Nachher-Vorhang */}
          {compareMode && previousVersion && (
            <div style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }} className="absolute inset-0 pointer-events-none">
              <img src={previousVersion.previewUrl} alt="Vorher" draggable={false} className={`block object-contain w-full h-full rounded-lg`} />
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold text-white">Vorher v{previousVersion.version}</span>
            </div>
          )}

          {/* Live-Typografie-Canvas (Drag & Drop direkt auf dem Bild!) */}
          <canvas
            ref={textPreviewRef}
            width={imgW}
            height={imgH}
            onPointerDown={(e) => {
              if (activeTool !== 'text' || textLayers.length === 0) return;
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const xp = ((e.clientX - rect.left) / rect.width) * 100;
              const yp = ((e.clientY - rect.top) / rect.height) * 100;
              let best = textLayers[0];
              let bestD = Infinity;
              for (const l of textLayers) {
                const d = (l.xPct - xp) ** 2 + (l.yPct - yp) ** 2;
                if (d < bestD) { bestD = d; best = l; }
              }
              setSelectedTextId(best.id);
              draggingTextIdRef.current = best.id;
            }}
            onPointerMove={(e) => {
              if (!draggingTextIdRef.current) return;
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const xp = Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
              const yp = Math.max(4, Math.min(96, ((e.clientY - rect.top) / rect.height) * 100));
              const tid = draggingTextIdRef.current;
              setTextLayers((prev) => prev.map((l) => (l.id === tid ? { ...l, xPct: xp, yPct: yp } : l)));
            }}
            onPointerUp={() => { draggingTextIdRef.current = null; }}
            className={`absolute inset-0 w-full h-full ${activeTool === 'text' ? 'cursor-move pointer-events-auto' : 'pointer-events-none'}`}
          />

          {/* Inpainting-Masken-Canvas */}
          <canvas
            ref={maskCanvasRef}
            width={imgW}
            height={imgH}
            onPointerDown={(e) => {
              if (activeTool !== 'brush') return;
              e.stopPropagation();
              const mc = maskCanvasRef.current, ctx = mc?.getContext('2d');
              if (mc && ctx) setMaskUndo((p) => [...p.slice(-11), ctx.getImageData(0, 0, mc.width, mc.height)]);
              setIsPainting(true);
              paintStroke(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (activeTool === 'brush' && isPainting) {
                e.stopPropagation();
                paintStroke(e.clientX, e.clientY);
              }
            }}
            onPointerUp={() => setIsPainting(false)}
            onPointerLeave={() => setIsPainting(false)}
            className={`absolute inset-0 w-full h-full touch-none ${activeTool === 'brush' ? 'cursor-crosshair pointer-events-auto' : 'pointer-events-none'}`}
          />
        </div>

        {/* Lupen- & Hand-Steuerung unten links auf der Bühne */}
        <div className="easel-overlay-hud absolute bottom-2 left-2 z-10 flex items-center gap-1 rounded-full backdrop-blur-md px-2.5 py-1 text-[11px] font-medium">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))} title="Verkleinern" className="p-0.5 hover:opacity-75"><ZoomOut className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Einpassen (100%)" className="px-1.5 font-mono text-[10px] font-semibold hover:opacity-75">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))} title="Lupe vergrößern (bis 400%)" className="p-0.5 hover:opacity-75"><ZoomIn className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => setHandMode((v) => !v)} title="Bild mit Hand verschieben" className={`p-0.5 rounded ${handMode ? 'is-active bg-blue-600 text-white' : 'hover:opacity-75'}`}><Hand className="w-3.5 h-3.5" /></button>
        </div>

        {/* Vorher/Nachher-Schieberegler */}
        {compareMode && previousVersion && (
          <div className="easel-overlay-hud absolute bottom-2 right-2 z-10 flex items-center gap-2 rounded-full backdrop-blur-md px-3 py-1 text-[11px] font-medium">
            <span>Vorhang</span>
            <input type="range" min={0} max={100} value={compareSplit} onChange={(e) => setCompareSplit(Number(e.target.value))} className="w-24 accent-blue-400" />
          </div>
        )}
      </div>

      {/* Kompakte Bühnen-Werkzeugleiste */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {previousVersion && (
          <button type="button" onClick={() => setCompareMode((v) => !v)}
            className={`px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 border ${compareMode ? 'bg-blue-600 text-white border-blue-500' : 'bg-gray-100 dark:bg-gray-800/90 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'}`}>
            <MoveHorizontal className="w-3.5 h-3.5" /> Vergleich
          </button>
        )}
        <button type="button" onClick={() => setActiveTool(activeTool === 'brush' ? 'none' : 'brush')}
          className={`px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 border ${activeTool === 'brush' || hasMask ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-gray-100 dark:bg-gray-800/90 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'}`}>
          <Brush className="w-3.5 h-3.5" /> Pinsel{hasMask ? ' ✓' : ''}
        </button>
        <button type="button" onClick={() => {
          if (activeTool === 'text') setActiveTool('none');
          else {
            setActiveTool('text');
            if (!textLayers.length) {
              const first = createDefaultTextLayer('');
              setTextLayers([first]);
              setSelectedTextId(first.id);
            }
          }
        }} className={`px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 border ${activeTool === 'text' ? 'bg-blue-600 text-white border-blue-500' : 'bg-gray-100 dark:bg-gray-800/90 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'}`}>
          <Type className="w-3.5 h-3.5" /> Text
        </button>
        <button type="button" onClick={() => setActiveTool(activeTool === 'darkroom' ? 'none' : 'darkroom')}
          className={`px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 border ${activeTool === 'darkroom' ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-gray-100 dark:bg-gray-800/90 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'}`}>
          <Sliders className="w-3.5 h-3.5" /> Feinschliff
        </button>
        <button type="button" onClick={() => setActiveTool(activeTool === 'transform' ? 'none' : 'transform')}
          className={`px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 border ${activeTool === 'transform' ? 'bg-purple-600 text-white border-purple-500' : 'bg-gray-100 dark:bg-gray-800/90 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'}`}>
          <Scissors className="w-3.5 h-3.5" /> Freistellen & Umbau
        </button>
      </div>

      <EaselStageToolDrawers
        uiMode={uiMode}
        activeTool={activeTool}
        brushSubTool={brushSubTool}
        setBrushSubTool={setBrushSubTool}
        brushSize={brushSize}
        setBrushSize={setBrushSize}
        canUndoMask={maskUndo.length > 0}
        onUndoMask={handleUndoMask}
        onClearMask={clearMaskInternal}
        textLayers={textLayers}
        setTextLayers={setTextLayers}
        selectedTextId={selectedTextId}
        setSelectedTextId={setSelectedTextId}
        darkroom={darkroom}
        setDarkroom={setDarkroom}
        exportFormat={exportFormat}
        setExportFormat={setExportFormat}
        onApplyDarkroomAndText={applyDarkroomAndText}
        busyOp={busyOp}
        bgTolerance={bgTolerance}
        setBgTolerance={setBgTolerance}
        onRemoveBg={handleRemoveBg}
        onGeometryOp={handleGeometry}
        onOutpaint={handleOutpaint}
      />
    </div>
  );
}
