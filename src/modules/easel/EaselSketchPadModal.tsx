import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PaintBucket, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';

interface Props {
  onClose: () => void;
  onUseSketch: (dataUrl: string, mode: 'canvas' | 'reference') => void;
}

const SWATCHES = ['#60a5fa', '#1d4ed8', '#facc15', '#f97316', '#dc2626', '#22c55e', '#15803d', '#92400e', '#64748b', '#ffffff', '#0f172a'];

export function EaselSketchPadModal({ onClose, onUseSketch }: Props) {
  const cRef = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState('#1d4ed8');
  const [size, setSize] = useState(14);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [drawing, setDrawing] = useState(false);
  const [undo, setUndo] = useState<ImageData[]>([]);
  const bgRef = useRef('#ffffff');

  useEffect(() => {
    const c = cRef.current, ctx = c?.getContext('2d');
    if (c && ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
  }, []);

  const pushUndo = () => {
    const c = cRef.current, ctx = c?.getContext('2d');
    if (c && ctx) setUndo((p) => [...p.slice(-14), ctx.getImageData(0, 0, c.width, c.height)]);
  };

  const popUndo = () => {
    const c = cRef.current, ctx = c?.getContext('2d');
    if (!c || !ctx || !undo.length) return;
    ctx.putImageData(undo[undo.length - 1], 0, 0);
    setUndo((p) => p.slice(0, -1));
  };

  const fillBg = (hex: string) => {
    const c = cRef.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    pushUndo(); bgRef.current = hex; ctx.fillStyle = hex; ctx.fillRect(0, 0, c.width, c.height);
  };

  const dot = (cx: number, cy: number) => {
    const c = cRef.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const r = c.getBoundingClientRect();
    ctx.fillStyle = tool === 'eraser' ? bgRef.current : color;
    ctx.beginPath();
    ctx.arc(((cx - r.left) / r.width) * c.width, ((cy - r.top) / r.height) * c.height, size, 0, Math.PI * 2);
    ctx.fill();
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3">
      <div className="w-full max-w-lg rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">✏️ Skizzen-Block (Kritzelei → Kunstwerk)</h3>
            <p className="text-[11px] text-gray-500">Male grobe Formen vor – die KI macht daraus ein echtes Bild!</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-3 space-y-2.5 bg-gray-50 dark:bg-gray-950/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {SWATCHES.map((hx) => (
              <button key={hx} type="button" onClick={() => { setColor(hx); setTool('pen'); }} style={{ backgroundColor: hx }}
                className={`w-6 h-6 rounded-full border ${tool === 'pen' && color === hx ? 'ring-2 ring-blue-500 scale-110' : 'border-gray-300 dark:border-gray-600'}`} />
            ))}
            <input type="color" value={color} onChange={(e) => { setColor(e.target.value); setTool('pen'); }} className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent" />
            <div className="ml-auto flex items-center gap-1">
              <button type="button" onClick={() => setTool(tool === 'eraser' ? 'pen' : 'eraser')} className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 ${tool === 'eraser' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700'}`}><Eraser className="w-3.5 h-3.5" /> Radierer</button>
              <button type="button" onClick={() => fillBg(color)} title="Hintergrund füllen" className="px-2 py-1 rounded-lg text-[11px] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center gap-1"><PaintBucket className="w-3.5 h-3.5" /> Fläche</button>
              <button type="button" onClick={popUndo} disabled={!undo.length} className="p-1.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 disabled:opacity-40"><Undo2 className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => fillBg('#ffffff')} className="p-1.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-rose-500"><RotateCcw className="w-3.5 h-3.5" /></button>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300">
            <span>Pinsel:</span>
            <input type="range" min={3} max={50} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-28 accent-blue-500" />
            <span>{size}px</span>
          </div>
          <div className="flex justify-center">
            <canvas ref={cRef} width={768} height={768}
              onPointerDown={(e) => { pushUndo(); setDrawing(true); dot(e.clientX, e.clientY); }}
              onPointerMove={(e) => { if (drawing) dot(e.clientX, e.clientY); }}
              onPointerUp={() => setDrawing(false)} onPointerLeave={() => setDrawing(false)}
              className="w-full max-w-[340px] aspect-square rounded-xl border-2 border-gray-300 dark:border-gray-700 bg-white cursor-crosshair touch-none" />
          </div>
        </div>
        <div className="px-4 py-2.5 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-2 bg-white dark:bg-gray-900">
          <button type="button" onClick={() => cRef.current && onUseSketch(cRef.current.toDataURL('image/png'), 'reference')} className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300">📐 Als Aufbau-Vorlage</button>
          <button type="button" onClick={() => cRef.current && onUseSketch(cRef.current.toDataURL('image/png'), 'canvas')} className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5" /> Auf die Leinwand</button>
        </div>
      </div>
    </div>
  );
}
