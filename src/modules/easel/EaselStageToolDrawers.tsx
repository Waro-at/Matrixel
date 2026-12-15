import React from 'react';
import { Eraser, FlipHorizontal, FlipVertical, Plus, RotateCw, Scissors, Sparkles, Trash2, Undo2 } from 'lucide-react';
import type { EaselAspectRatio, EaselDarkroomState, EaselFontFamily, EaselTextLayer, EaselUiExperienceMode } from './easelTypes';
import { DEFAULT_DARKROOM, createDefaultTextLayer } from './easelImageOps';

interface Props {
  uiMode: EaselUiExperienceMode;
  activeTool: 'none' | 'brush' | 'text' | 'darkroom' | 'transform';
  // Brush
  brushSubTool: 'paint' | 'erase';
  setBrushSubTool: (t: 'paint' | 'erase') => void;
  brushSize: number;
  setBrushSize: (n: number) => void;
  canUndoMask: boolean;
  onUndoMask: () => void;
  onClearMask: () => void;
  // Text
  textLayers: EaselTextLayer[];
  setTextLayers: React.Dispatch<React.SetStateAction<EaselTextLayer[]>>;
  selectedTextId: string | null;
  setSelectedTextId: (id: string | null) => void;
  // Darkroom
  darkroom: EaselDarkroomState;
  setDarkroom: React.Dispatch<React.SetStateAction<EaselDarkroomState>>;
  exportFormat: 'image/png' | 'image/jpeg' | 'image/webp';
  setExportFormat: (f: 'image/png' | 'image/jpeg' | 'image/webp') => void;
  onApplyDarkroomAndText: () => void;
  busyOp: boolean;
  // Transform / Cutout / Outpaint
  bgTolerance: number;
  setBgTolerance: (n: number) => void;
  onRemoveBg: () => void;
  onGeometryOp: (op: 'rotate90' | 'flipH' | 'flipV' | { cropRatio: EaselAspectRatio }) => void;
  onOutpaint: (mode: '16:9' | '9:16' | 'zoom140') => void;
}

export function EaselStageToolDrawers(p: Props) {
  const isPro = p.uiMode === 'pro';
  const curLayer = p.textLayers.find((l) => l.id === p.selectedTextId) || p.textLayers[0] || null;

  const patchLayer = (patch: Partial<EaselTextLayer>) => {
    if (!curLayer) {
      const fresh = { ...createDefaultTextLayer(''), ...patch };
      p.setTextLayers([fresh]);
      p.setSelectedTextId(fresh.id);
      return;
    }
    p.setTextLayers((prev) => prev.map((l) => (l.id === curLayer.id ? { ...l, ...patch } : l)));
  };

  if (p.activeTool === 'none') return null;

  if (p.activeTool === 'brush') {
    return (
      <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/90 dark:bg-emerald-950/40 p-2.5 space-y-2 text-[11px] text-gray-800 dark:text-gray-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => p.setBrushSubTool('paint')}
            className={`px-2.5 py-1 rounded-lg font-semibold ${p.brushSubTool === 'paint' ? 'bg-emerald-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
            🖌️ Stelle markieren
          </button>
          <button type="button" onClick={() => p.setBrushSubTool('erase')}
            className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 ${p.brushSubTool === 'erase' ? 'bg-amber-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
            <Eraser className="w-3.5 h-3.5" /> Radierer
          </button>
          <button type="button" onClick={p.onUndoMask} disabled={!p.canUndoMask}
            className="px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40 flex items-center gap-1" title="Strg+Z">
            <Undo2 className="w-3.5 h-3.5" /> Zurück
          </button>
          <button type="button" onClick={p.onClearMask} className="px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-rose-600 dark:text-rose-300 hover:bg-gray-200 dark:hover:bg-gray-700 ml-auto">
            Markierung leeren
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span>Pinselgröße:</span>
          <input type="range" min={8} max={110} value={p.brushSize} onChange={(e) => p.setBrushSize(Number(e.target.value))} className="flex-1 accent-emerald-400" />
          <span className="font-mono w-10 text-right">{p.brushSize}px</span>
        </div>
        <p className="text-[10px] text-emerald-700 dark:text-emerald-300/90">
          Male grün über die gewünschte Stelle im Bild und beschreibe im Wunschfeld, was genau dort erscheinen oder sich ändern soll.
        </p>
      </div>
    );
  }

  if (p.activeTool === 'text') {
    return (
      <div className="rounded-xl border border-blue-500/40 bg-white/95 dark:bg-slate-900/90 p-2.5 space-y-2 text-[11px] text-gray-800 dark:text-gray-200">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-blue-700 dark:text-blue-300">
            🔤 {isPro ? 'Profi-Typografie (Text direkt auf dem Bild mit Maus ziehen!)' : 'Grußkarten- & Bild-Text'}
          </span>
          <div className="flex items-center gap-1">
            {isPro && (
              <button type="button" onClick={() => {
                const nl = createDefaultTextLayer('Neuer Text');
                nl.yPct = 20 + (p.textLayers.length * 16) % 65;
                p.setTextLayers((prev) => [...prev, nl]);
                p.setSelectedTextId(nl.id);
              }} className="px-2 py-0.5 rounded-lg bg-blue-600 text-white font-semibold flex items-center gap-1">
                <Plus className="w-3 h-3" /> Ebene
              </button>
            )}
            {curLayer && p.textLayers.length > 0 && (
              <button type="button" onClick={() => {
                p.setTextLayers((prev) => prev.filter((l) => l.id !== curLayer.id));
                p.setSelectedTextId(null);
              }} className="p-1 rounded bg-gray-100 dark:bg-gray-800 text-rose-600 dark:text-rose-300 hover:bg-gray-200 dark:hover:bg-gray-700" title="Text-Ebene entfernen"><Trash2 className="w-3.5 h-3.5" /></button>
            )}
          </div>
        </div>

        {isPro && p.textLayers.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {p.textLayers.map((l, idx) => (
              <button key={l.id} type="button" onClick={() => p.setSelectedTextId(l.id)}
                className={`px-2 py-0.5 rounded text-[10px] ${curLayer?.id === l.id ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
                #{idx + 1} {l.text.slice(0, 14) || 'Leer'}
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-1.5">
          <textarea rows={isPro ? 2 : 1} value={curLayer?.text || ''} onChange={(e) => patchLayer({ text: e.target.value })}
            placeholder="Text eingeben (z. B. Herzlichen Glückwunsch!)"
            className="flex-1 rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-700 px-2.5 py-1.5 text-xs text-gray-900 dark:text-white" />
          <input type="color" value={curLayer?.color || '#ffffff'} onChange={(e) => patchLayer({ color: e.target.value })}
            title="Textfarbe" className="w-9 h-9 rounded cursor-pointer bg-transparent border-0" />
        </div>

        {!isPro ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1">
              {([['Oben', 14], ['Mitte', 50], ['Unten', 86]] as const).map(([lbl, yp]) => (
                <button key={lbl} type="button" onClick={() => patchLayer({ yPct: yp, xPct: 50 })}
                  className={`px-2.5 py-1 rounded-lg ${Math.abs((curLayer?.yPct ?? 86) - yp) < 10 ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>{lbl}</button>
              ))}
            </div>
            <button type="button" disabled={p.busyOp || !curLayer?.text.trim()} onClick={p.onApplyDarkroomAndText}
              className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40">
              Als neue Version sichern
            </button>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-1.5">
              <select value={curLayer?.fontFamily || 'sans'} onChange={(e) => patchLayer({ fontFamily: e.target.value as EaselFontFamily })}
                className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-700 px-2 py-1 text-xs text-gray-900 dark:text-white">
                <option value="sans">Modern Klar (Sans)</option>
                <option value="serif">Edel Buchdruck (Serif)</option>
                <option value="script">Handschrift / Karte</option>
                <option value="impact">Kino-Plakat (Impact)</option>
                <option value="mono">Technisch (Mono)</option>
              </select>
              <div className="flex gap-1">
                <button type="button" onClick={() => patchLayer({ bold: !curLayer?.bold })} className={`flex-1 rounded font-bold ${curLayer?.bold ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>B</button>
                <button type="button" onClick={() => patchLayer({ italic: !curLayer?.italic })} className={`flex-1 rounded italic ${curLayer?.italic ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>I</button>
                <button type="button" onClick={() => patchLayer({ uppercase: !curLayer?.uppercase })} className={`flex-1 rounded ${curLayer?.uppercase ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>AA</button>
                <button type="button" onClick={() => patchLayer({ bgBox: !curLayer?.bgBox })} className={`px-2 rounded ${curLayer?.bgBox ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`} title="Milchglas-Banner">Box</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              <label className="flex items-center justify-between gap-1"><span>Größe {curLayer?.fontSize ?? 54}</span><input type="range" min={14} max={160} value={curLayer?.fontSize ?? 54} onChange={(e) => patchLayer({ fontSize: Number(e.target.value) })} className="w-24 accent-blue-500" /></label>
              <label className="flex items-center justify-between gap-1"><span>Abstand {curLayer?.letterSpacing ?? 1}</span><input type="range" min={-2} max={22} value={curLayer?.letterSpacing ?? 1} onChange={(e) => patchLayer({ letterSpacing: Number(e.target.value) })} className="w-24 accent-blue-500" /></label>
              <label className="flex items-center justify-between gap-1"><span>Kontur {curLayer?.strokeWidth ?? 4}</span><input type="range" min={0} max={16} value={curLayer?.strokeWidth ?? 4} onChange={(e) => patchLayer({ strokeWidth: Number(e.target.value) })} className="w-24 accent-blue-500" /></label>
              <label className="flex items-center justify-between gap-1"><span>Drehung {curLayer?.rotation ?? 0}°</span><input type="range" min={-45} max={45} value={curLayer?.rotation ?? 0} onChange={(e) => patchLayer({ rotation: Number(e.target.value) })} className="w-24 accent-blue-500" /></label>
              <label className="flex items-center justify-between gap-1"><span>Schatten {curLayer?.shadowBlur ?? 14}</span><input type="range" min={0} max={40} value={curLayer?.shadowBlur ?? 14} onChange={(e) => patchLayer({ shadowBlur: Number(e.target.value) })} className="w-24 accent-blue-500" /></label>
              <label className="flex items-center justify-between gap-1"><span>Konturfarbe</span><input type="color" value={curLayer?.strokeColor || '#0f172a'} onChange={(e) => patchLayer({ strokeColor: e.target.value })} className="w-6 h-5 bg-transparent border-0" /></label>
            </div>
            <div className="flex justify-end">
              <button type="button" disabled={p.busyOp} onClick={p.onApplyDarkroomAndText}
                className="px-3.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold">
                Text & Look als neue Version einbrennen
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (p.activeTool === 'darkroom') {
    const sliders: Array<{ key: keyof EaselDarkroomState; label: string; min: number; max: number; proOnly?: boolean }> = [
      { key: 'exposure', label: 'Belichtung', min: 55, max: 145 },
      { key: 'contrast', label: 'Kontrast', min: 55, max: 150 },
      { key: 'warmth', label: 'Wärme', min: -50, max: 50 },
      { key: 'vignette', label: 'Vignette', min: 0, max: 80 },
      { key: 'highlights', label: 'Lichter', min: -50, max: 50, proOnly: true },
      { key: 'shadows', label: 'Tiefen', min: -50, max: 50, proOnly: true },
      { key: 'saturation', label: 'Sättigung', min: 0, max: 190, proOnly: true },
      { key: 'sharpen', label: 'Schärfe', min: 0, max: 100, proOnly: true },
      { key: 'grain', label: 'Filmkorn', min: 0, max: 55, proOnly: true },
    ];
    return (
      <div className="rounded-xl border border-amber-500/40 bg-white/95 dark:bg-slate-900/90 p-2.5 space-y-2 text-[11px] text-gray-800 dark:text-gray-200">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-amber-700 dark:text-amber-300">🎚️ {isPro ? 'Lightroom-Dunkelkammer' : 'Licht & Stimmung'}</span>
          <button type="button" onClick={() => p.setDarkroom(DEFAULT_DARKROOM)} className="text-[10px] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white">Zurücksetzen</button>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {sliders.filter((s) => isPro || !s.proOnly).map((s) => (
            <label key={s.key} className="flex items-center justify-between gap-1.5">
              <span className="truncate">{s.label}</span>
              <input type="range" min={s.min} max={s.max} value={p.darkroom[s.key]}
                onChange={(e) => p.setDarkroom((prev) => ({ ...prev, [s.key]: Number(e.target.value) }))}
                className="w-24 accent-amber-400" />
            </label>
          ))}
        </div>
        <div className="flex items-center justify-between pt-1">
          {isPro ? (
            <div className="flex items-center gap-1">
              {(['image/png', 'image/jpeg', 'image/webp'] as const).map((fmt) => (
                <button key={fmt} type="button" onClick={() => p.setExportFormat(fmt)}
                  className={`px-2 py-0.5 rounded text-[10px] uppercase ${p.exportFormat === fmt ? 'bg-amber-500 text-black font-bold' : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
                  {fmt.replace('image/', '')}
                </button>
              ))}
            </div>
          ) : <span />}
          <button type="button" disabled={p.busyOp} onClick={p.onApplyDarkroomAndText}
            className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold disabled:opacity-40">
            Als neue Version sichern
          </button>
        </div>
      </div>
    );
  }

  // Transform / Freisteller / Outpainting
  return (
    <div className="rounded-xl border border-purple-500/40 bg-white/95 dark:bg-slate-900/90 p-2.5 space-y-2.5 text-[11px] text-gray-800 dark:text-gray-200">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-purple-700 dark:text-purple-300 mr-1">✂️ Freisteller:</span>
        <input type="range" min={12} max={75} value={p.bgTolerance} onChange={(e) => p.setBgTolerance(Number(e.target.value))} title="Farb-Toleranz" className="w-20 accent-purple-400" />
        <button type="button" disabled={p.busyOp} onClick={p.onRemoveBg}
          className="px-2.5 py-1 rounded-lg bg-purple-600 text-white font-semibold flex items-center gap-1 disabled:opacity-40">
          <Scissors className="w-3.5 h-3.5" /> Hintergrund transparent machen
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-indigo-700 dark:text-indigo-300 mr-1">↔️ KI-Anbau (Outpaint):</span>
        <button type="button" disabled={p.busyOp} onClick={() => p.onOutpaint('16:9')} className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white flex items-center gap-1"><Sparkles className="w-3 h-3" /> Auf 16:9 verbreitern</button>
        <button type="button" disabled={p.busyOp} onClick={() => p.onOutpaint('9:16')} className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white">Auf 9:16 erhöhen</button>
        <button type="button" disabled={p.busyOp} onClick={() => p.onOutpaint('zoom140')} className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white">1.4× Herauszoomen</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-gray-600 dark:text-gray-400 mr-1">Geometrie:</span>
        <button type="button" onClick={() => p.onGeometryOp('rotate90')} className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 flex items-center gap-1"><RotateCw className="w-3 h-3" /> 90°</button>
        <button type="button" onClick={() => p.onGeometryOp('flipH')} className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 flex items-center gap-1"><FlipHorizontal className="w-3 h-3" /> Spiegeln H</button>
        <button type="button" onClick={() => p.onGeometryOp('flipV')} className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 flex items-center gap-1"><FlipVertical className="w-3 h-3" /> Spiegeln V</button>
        {(['1:1', '16:9', '9:16', '4:3'] as EaselAspectRatio[]).map((r) => (
          <button key={r} type="button" onClick={() => p.onGeometryOp({ cropRatio: r })} className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700">Zuschnitt {r}</button>
        ))}
      </div>
    </div>
  );
}
