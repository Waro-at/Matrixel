import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Eraser,
  ImagePlus,
  MessageSquarePlus,
  Pencil,
  Redo2,
  RotateCcw,
  Square,
  Type,
  Undo2,
} from 'lucide-react';

type WhiteboardTool = 'pen' | 'arrow' | 'rect' | 'circle' | 'text' | 'eraser';
type StrokeWidthPreset = 3 | 6 | 12;

interface Point {
  x: number;
  y: number;
}

interface DrawElement {
  id: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: Point[];
  text?: string;
}

const WHEEL_COLORS = [
  '#EF4444', '#F97316', '#F59E0B', '#EAB308',
  '#84CC16', '#22C55E', '#10B981', '#14B8A6',
  '#06B6D4', '#0EA5E9', '#3B82F6', '#6366F1',
  '#8B5CF6', '#A855F7', '#EC4899', '#F43F5E',
];

const QUICK_COLORS = ['#EF4444', '#22C55E', '#2563EB', '#F59E0B', '#9333EA', '#0F172A'];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeDonutSector(cx: number, cy: number, rOuter: number, rInner: number, startAngle: number, endAngle: number) {
  const p1 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p3 = polarToCartesian(cx, cy, rInner, startAngle);
  const p4 = polarToCartesian(cx, cy, rInner, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    'M', p1.x, p1.y,
    'A', rOuter, rOuter, 0, largeArc, 0, p2.x, p2.y,
    'L', p3.x, p3.y,
    'A', rInner, rInner, 0, largeArc, 1, p4.x, p4.y,
    'Z',
  ].join(' ');
}

export interface WorkbenchWhiteboardStageProps {
  onSendToChatReady?: () => void;
}

export const WorkbenchWhiteboardStage: React.FC<WorkbenchWhiteboardStageProps> = ({ onSendToChatReady }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState<string>('#EF4444');
  const [strokeWidth, setStrokeWidth] = useState<StrokeWidthPreset>(6);
  const [elements, setElements] = useState<DrawElement[]>([]);
  const [redoStack, setRedoStack] = useState<DrawElement[][]>([]);
  const [activeDraft, setActiveDraft] = useState<DrawElement | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [sentFeedback, setSentFeedback] = useState<boolean>(false);

  // Profi-Radial-Farbenrad (Rechtsklick oder Tablet-Stift-Langdruck)
  const [wheelPos, setWheelPos] = useState<{ x: number; y: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  // Text-Direkteingabe auf dem Brett
  const [textPromptPos, setTextPromptPos] = useState<{ x: number; y: number; canvasX: number; canvasY: number } | null>(null);
  const [textDraft, setTextDraft] = useState('');

  const loadImageFromBlob = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      setBgImage(img);
    };
    img.src = url;
  }, []);

  // Strg+V für direkten Screenshot-Import aufs Skizzenbrett
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            loadImageFromBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadImageFromBlob]);

  const drawSingleElement = (ctx: CanvasRenderingContext2D, el: DrawElement) => {
    if (el.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (el.tool === 'eraser') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = el.width * 3.2;
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.strokeStyle = el.color;
    ctx.fillStyle = el.color;
    ctx.lineWidth = el.width;

    if (el.tool === 'pen') {
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
      if (el.points.length === 1) ctx.arc(el.points[0].x, el.points[0].y, el.width / 2, 0, Math.PI * 2);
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
      const rx = Math.abs(p1.x - p0.x) / 2;
      const ry = Math.abs(p1.y - p0.y) / 2;
      const cx = (p0.x + p1.x) / 2;
      const cy = (p0.y + p1.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (el.tool === 'text' && el.text) {
      const fontSize = Math.max(16, el.width * 3.4);
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const metrics = ctx.measureText(el.text);
      const pad = 6;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(el.points[0].x - pad, el.points[0].y - fontSize, metrics.width + pad * 2, fontSize + pad * 1.4);
      ctx.fillStyle = el.color;
      ctx.fillText(el.text, el.points[0].x, el.points[0].y);
    }
    ctx.restore();
  };

  const renderBoard = useCallback((forExport = false) => {
    const canvas = canvasRef.current;
    const box = containerRef.current;
    if (!canvas || !box) return;
    const w = box.clientWidth || 1200;
    const h = box.clientHeight || 800;
    if (!forExport && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (showGrid && !forExport) {
      ctx.fillStyle = '#CBD5E1';
      for (let gx = 24; gx < canvas.width; gx += 24) {
        for (let gy = 24; gy < canvas.height; gy += 24) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }
    }

    if (bgImage) {
      const pad = 28;
      const maxW = canvas.width - pad * 2;
      const maxH = canvas.height - pad * 2;
      const ratio = Math.min(maxW / bgImage.width, maxH / bgImage.height, 1);
      const dw = bgImage.width * ratio;
      const dh = bgImage.height * ratio;
      const dx = (canvas.width - dw) / 2;
      const dy = (canvas.height - dh) / 2;
      ctx.drawImage(bgImage, dx, dy, dw, dh);
    }

    for (const el of elements) drawSingleElement(ctx, el);
    if (activeDraft) drawSingleElement(ctx, activeDraft);
  }, [elements, activeDraft, bgImage, showGrid]);

  useEffect(() => {
    renderBoard(false);
  }, [renderBoard]);

  useEffect(() => {
    const onResize = () => renderBoard(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [renderBoard]);

  const getCanvasPoint = (clientX: number, clientY: number): Point => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const openColorWheelAt = (clientX: number, clientY: number) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const margin = 122;
    const x = Math.max(margin, Math.min(box.width - margin, clientX - box.left));
    const y = Math.max(margin, Math.min(box.height - margin, clientY - box.top));
    setWheelPos({ x, y });
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (wheelPos) {
      setWheelPos(null);
      return;
    }
    // Rechtsklick ODER Tablet-Stift-Seitentaste (button === 2 oder buttons === 2 / 32) -> Profi-Farbrad!
    if (e.button === 2 || e.buttons === 2 || e.buttons === 32) {
      e.preventDefault();
      openColorWheelAt(e.clientX, e.clientY);
      return;
    }

    const pt = getCanvasPoint(e.clientX, e.clientY);

    // Bei Stift oder Touch: 420ms ruhiges Halten auf einer Stelle öffnet ebenfalls das Profi-Farbrad!
    if (e.pointerType === 'pen' || e.pointerType === 'touch') {
      const startX = e.clientX;
      const startY = e.clientY;
      clearLongPress();
      longPressTimerRef.current = window.setTimeout(() => {
        setActiveDraft(null);
        openColorWheelAt(startX, startY);
      }, 420);
    }

    if (tool === 'text') {
      const box = containerRef.current?.getBoundingClientRect();
      if (box) {
        setTextPromptPos({ x: e.clientX - box.left, y: e.clientY - box.top, canvasX: pt.x, canvasY: pt.y });
        setTextDraft('');
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDraft({
      id: `el-${Date.now()}`,
      tool,
      color,
      width: strokeWidth,
      points: [pt],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeDraft) return;
    const pt = getCanvasPoint(e.clientX, e.clientY);
    const p0 = activeDraft.points[0];
    if (Math.hypot(pt.x - p0.x, pt.y - p0.y) > 8) {
      clearLongPress();
    }
    setActiveDraft((prev) => {
      if (!prev) return null;
      if (prev.tool === 'pen' || prev.tool === 'eraser') {
        return { ...prev, points: [...prev.points, pt] };
      }
      return { ...prev, points: [prev.points[0], pt] };
    });
  };

  const handlePointerUp = () => {
    clearLongPress();
    if (!activeDraft) return;
    setElements((prev) => [...prev, activeDraft]);
    setRedoStack([]);
    setActiveDraft(null);
  };

  const handleUndo = () => {
    setElements((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      setRedoStack((r) => [[prev[prev.length - 1]], ...r]);
      return next;
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const [first, ...rest] = prev;
      setElements((els) => [...els, ...first]);
      return rest;
    });
  };

  const handleSendBoardToChat = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderBoard(true);
    canvas.toBlob((blob) => {
      renderBoard(false);
      if (!blob) return;
      const file = new File([blob], `werkbank-skizze-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`, {
        type: 'image/png',
      });
      window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
      setSentFeedback(true);
      window.setTimeout(() => setSentFeedback(false), 2200);
      onSendToChatReady?.();
    }, 'image/png');
  };

  const commitTextOverlay = () => {
    if (textPromptPos && textDraft.trim()) {
      setElements((prev) => [
        ...prev,
        {
          id: `txt-${Date.now()}`,
          tool: 'text',
          color,
          width: strokeWidth,
          points: [{ x: textPromptPos.canvasX, y: textPromptPos.canvasY }],
          text: textDraft.trim(),
        },
      ]);
      setRedoStack([]);
    }
    setTextPromptPos(null);
    setTextDraft('');
  };

  const toolItems: Array<{ id: WhiteboardTool; label: string; icon: React.ReactNode }> = [
    { id: 'pen', label: 'Stift', icon: <Pencil className="w-4 h-4" /> },
    { id: 'arrow', label: 'Pfeil', icon: <ArrowUpRight className="w-4 h-4" /> },
    { id: 'rect', label: 'Rahmen', icon: <Square className="w-4 h-4" /> },
    { id: 'circle', label: 'Kreis', icon: <Circle className="w-4 h-4" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-4 h-4" /> },
    { id: 'eraser', label: 'Radierer', icon: <Eraser className="w-4 h-4" /> },
  ];

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer?.files?.[0];
        if (f && f.type.startsWith('image/')) loadImageFromBlob(f);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openColorWheelAt(e.clientX, e.clientY);
      }}
      className="absolute inset-0 z-10 bg-white overflow-hidden select-none"
    >
      {/* Schwebende kompakte Werkzeugleiste oben */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-lg px-2.5 py-1.5 text-slate-800">
          {toolItems.map((tItem) => (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTool(tItem.id)}
              title={tItem.label}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                tool === tItem.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {tItem.icon}
              <span className="hidden xl:inline">{tItem.label}</span>
            </button>
          ))}

          <div className="h-5 w-px bg-slate-200 mx-1" />

          {/* Schnellfarben + Hinweis aufs Rechtsklick-Profi-Rad */}
          <div className="flex items-center gap-1" title="Tipp: Rechtsklick oder Stift-Halten auf dem Blatt öffnet das Profi-Farbenrad!">
            {QUICK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c);
                  if (tool === 'eraser') setTool('pen');
                }}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border transition-transform ${
                  color === c && tool !== 'eraser' ? 'scale-125 ring-2 ring-offset-1 ring-slate-900 border-white' : 'border-black/15 hover:scale-110'
                }`}
              />
            ))}
          </div>

          <div className="h-5 w-px bg-slate-200 mx-1" />

          {/* Strichstärke S / M / L */}
          {([3, 6, 12] as StrokeWidthPreset[]).map((wVal, idx) => (
            <button
              key={wVal}
              type="button"
              onClick={() => setStrokeWidth(wVal)}
              title={idx === 0 ? 'Fein' : idx === 1 ? 'Mittel' : 'Kräftig'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                strokeWidth === wVal ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <span
                style={{ width: idx === 0 ? 5 : idx === 1 ? 9 : 13, height: idx === 0 ? 5 : idx === 1 ? 9 : 13, backgroundColor: color }}
                className="rounded-full block"
              />
            </button>
          ))}

          <div className="h-5 w-px bg-slate-200 mx-1" />

          <button type="button" onClick={handleUndo} disabled={elements.length === 0} title="Rückgängig" className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35">
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} title="Wiederherstellen" className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35">
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setElements([]);
              setBgImage(null);
              setRedoStack([]);
            }}
            title="Blatt komplett leeren"
            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Rechts: Screenshot laden + In den Chat übernehmen */}
        <div className="pointer-events-auto flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadImageFromBlob(f);
              e.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Screenshot oder Bild aufs Brett laden (oder einfach Strg+V drücken!)"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-white/95 border border-slate-200 shadow-lg px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition"
          >
            <ImagePlus className="w-4 h-4 text-blue-600" />
            <span>Screenshot / Bild (Strg+V)</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className="rounded-2xl bg-white/95 border border-slate-200 shadow px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            title="Punktraster ein/aus"
          >
            {showGrid ? '⠿ Raster' : '⬜ Reinweiß'}
          </button>

          <button
            type="button"
            onClick={handleSendBoardToChat}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg px-3.5 py-2 text-xs font-bold transition"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>{sentFeedback ? '✅ Im Chat bereit!' : '💬 In den Chat übernehmen'}</span>
          </button>
        </div>
      </div>

      {/* Dezenter Wasserzeichen-Hinweis unten links, solange noch nichts gezeichnet wurde */}
      {elements.length === 0 && !bgImage && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-10 rounded-xl bg-slate-900/5 px-3 py-1.5 text-[11px] font-medium text-slate-500">
          ✏️ Skizzen- & Markier-Brett · Screenshot mit <b>Strg+V</b> einfügen · <b>Rechtsklick / Stift-Halten</b> = Profi-Farbenrad 🎨
        </div>
      )}

      {/* Zeichen-Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
        className="w-full h-full cursor-crosshair block"
      />

      {/* Direktes Textschild-Eingabefeld */}
      {textPromptPos && (
        <div
          style={{ left: textPromptPos.x, top: textPromptPos.y }}
          className="absolute z-30 flex items-center gap-1 rounded-xl bg-white shadow-xl border-2 border-slate-900 p-1.5"
        >
          <input
            autoFocus
            type="text"
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTextOverlay();
              if (e.key === 'Escape') setTextPromptPos(null);
            }}
            placeholder="Text eingeben + Enter…"
            className="px-2 py-1 text-xs font-semibold text-slate-900 outline-none w-44"
          />
          <button
            type="button"
            onClick={commitTextOverlay}
            className="rounded-lg bg-slate-900 text-white px-2 py-1 text-xs font-bold"
          >
            OK
          </button>
        </div>
      )}

      {/* 🎡 DAS PROFI-RADIAL-FARBENRAD (Rechtsklick / Tablet-Stift-Klick) */}
      {wheelPos && (
        <div
          style={{ left: wheelPos.x - 115, top: wheelPos.y - 115, width: 230, height: 230 }}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute z-40 rounded-full bg-slate-900/92 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.45)] border border-white/20 flex items-center justify-center animate-in fade-in zoom-in-95 duration-100"
        >
          <svg width="230" height="230" viewBox="0 0 230 230" className="overflow-visible">
            {WHEEL_COLORS.map((segColor, idx) => {
              const stepAngle = 360 / WHEEL_COLORS.length;
              const a0 = idx * stepAngle + 1.2;
              const a1 = (idx + 1) * stepAngle - 1.2;
              const d = describeDonutSector(115, 115, 108, 72, a0, a1);
              const isSelected = color.toLowerCase() === segColor.toLowerCase() && tool !== 'eraser';
              return (
                <path
                  key={segColor}
                  d={d}
                  fill={segColor}
                  stroke={isSelected ? '#FFFFFF' : 'rgba(15,23,42,0.5)'}
                  strokeWidth={isSelected ? 3 : 1}
                  className="cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() => {
                    setColor(segColor);
                    if (tool === 'eraser') setTool('pen');
                    setWheelPos(null);
                  }}
                />
              );
            })}
          </svg>

          {/* Innerer Profi-Werkzeug- & Stärken-Kern */}
          <div className="absolute inset-[46px] rounded-full bg-slate-950/90 border border-white/15 flex flex-col items-center justify-center gap-1.5 p-2">
            <div className="grid grid-cols-3 gap-1">
              {toolItems.map((ti) => (
                <button
                  key={ti.id}
                  type="button"
                  title={ti.label}
                  onClick={() => {
                    setTool(ti.id);
                    setWheelPos(null);
                  }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition ${
                    tool === ti.id ? 'bg-white text-slate-950 shadow' : 'text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {ti.icon}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              {/* Schwarz / Weiß Schnellpunkte + 3 Stärken */}
              <button
                type="button"
                onClick={() => { setColor('#0F172A'); if (tool === 'eraser') setTool('pen'); setWheelPos(null); }}
                className="w-4 h-4 rounded-full bg-slate-950 border border-white/60"
                title="Tiefschwarz"
              />
              <button
                type="button"
                onClick={() => { setColor('#FFFFFF'); if (tool === 'eraser') setTool('pen'); setWheelPos(null); }}
                className="w-4 h-4 rounded-full bg-white border border-slate-400"
                title="Reinweiß"
              />
              {([3, 6, 12] as StrokeWidthPreset[]).map((sw, i) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => { setStrokeWidth(sw); setWheelPos(null); }}
                  className={`w-5 h-5 rounded-full flex items-center justify-center ${strokeWidth === sw ? 'bg-white/25' : 'hover:bg-white/10'}`}
                  title={i === 0 ? 'Fein' : i === 1 ? 'Mittel' : 'Breit'}
                >
                  <span style={{ width: 4 + i * 3, height: 4 + i * 3, backgroundColor: color }} className="rounded-full block" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
