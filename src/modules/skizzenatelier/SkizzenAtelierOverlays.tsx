import React from 'react';
import { Copy, Scissors, Trash2, X } from 'lucide-react';
import {
  FARBRAD_FARBEN,
  type Punkt,
  type SkizzenModusId,
  type SkizzenWerkzeug,
  type StrichStaerke,
  type ZeichenElement,
} from './SkizzenModelle';
import { skizzenModusKatalog } from './SkizzenModusProfile';
import type { AuswahlRechteck } from './SkizzenBildUndAusschnittEngine';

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
  return ['M', p1.x, p1.y, 'A', rOuter, rOuter, 0, largeArc, 0, p2.x, p2.y, 'L', p3.x, p3.y, 'A', rInner, rInner, 0, largeArc, 1, p4.x, p4.y, 'Z'].join(' ');
}

export interface TextEditorState {
  x: number;
  y: number;
  canvasX: number;
  canvasY: number;
  mode: 'text' | 'card';
  editingId?: string;
}

export interface SkizzenAtelierOverlaysProps {
  modus: SkizzenModusId;
  isEmptyPage: boolean;
  isToolbarCollapsed: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onApplyTemplate: (elements: ZeichenElement[]) => void;
  selectedEl: ZeichenElement | null;
  onDuplicateSelectedElement: () => void;
  onDeleteSelectedElement: () => void;
  cropRect: AuswahlRechteck | null;
  panOffset: Punkt;
  onCopyCropArea: () => void;
  onCutCropArea: () => void;
  onCancelCropArea: () => void;
  textEditor: TextEditorState | null;
  textDraft: string;
  textFontSize: number;
  onChangeTextDraft: (v: string) => void;
  onChangeTextFontSize: (fs: number) => void;
  onCommitTextEditor: () => void;
  onCancelTextEditor: () => void;
  wheelPos: Punkt | null;
  color: string;
  tool: SkizzenWerkzeug;
  strokeWidth: StrichStaerke;
  onPickWheelColor: (hex: string) => void;
  onPickWheelStrokeWidth: (w: StrichStaerke) => void;
}

export const SkizzenAtelierOverlays: React.FC<SkizzenAtelierOverlaysProps> = ({
  modus,
  isEmptyPage,
  isToolbarCollapsed,
  containerRef,
  onApplyTemplate,
  selectedEl,
  onDuplicateSelectedElement,
  onDeleteSelectedElement,
  cropRect,
  panOffset,
  onCopyCropArea,
  onCutCropArea,
  onCancelCropArea,
  textEditor,
  textDraft,
  textFontSize,
  onChangeTextDraft,
  onChangeTextFontSize,
  onCommitTextEditor,
  onCancelTextEditor,
  wheelPos,
  color,
  tool,
  strokeWidth,
  onPickWheelColor,
  onPickWheelStrokeWidth,
}) => {
  return (
    <>
      {modus === 'philosoph' && isEmptyPage && !isToolbarCollapsed && (
        <div
          data-mx-tint="studio"
          data-insel-flaeche="leiste"
          className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border px-3 py-1.5 shadow-md text-[11px]"
        >
          <span className="font-bold text-amber-800">🌿 Denkbühne vorzeichnen:</span>
          {([
            ['polaritaet', '⚖️ Polarität & Mitte'],
            ['dreiheit', '🔺 Dreiheit (Geist · Seele · Leib)'],
            ['verwandlung', '🌀 Ursprung → Prozess → Frucht'],
          ] as const).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              data-insel-btn="werkzeug"
              onClick={() => {
                const box = containerRef.current?.getBoundingClientRect();
                onApplyTemplate(skizzenModusKatalog.erstellePhilosophieVorlage(id, box?.width || 1100, box?.height || 700));
              }}
              className="rounded-xl px-2.5 py-1 font-bold transition"
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {cropRect && cropRect.width >= 10 && cropRect.height >= 10 && (
        <div
          data-mx-tint="studio"
          style={{
            left: Math.max(12, Math.round(cropRect.x + panOffset.x)),
            top: Math.max(58, Math.round(cropRect.y + cropRect.height + panOffset.y + 10)),
          }}
          className="absolute z-30 flex items-center gap-1.5 rounded-2xl bg-slate-900/95 text-white px-3 py-2 shadow-2xl border border-sky-400/50 text-xs"
        >
          <button
            type="button"
            onClick={onCopyCropArea}
            style={{ backgroundColor: '#0284C7', color: '#FFFFFF' }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-bold hover:brightness-110 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Kopieren (Strg+C)</span>
          </button>
          <button
            type="button"
            onClick={onCutCropArea}
            style={{ backgroundColor: '#D97706', color: '#FFFFFF' }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-bold hover:brightness-110 cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Ausschneiden (Strg+X)</span>
          </button>
          <button
            type="button"
            onClick={onCancelCropArea}
            className="inline-flex items-center justify-center rounded-xl p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
            title="Auswahl aufheben (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {selectedEl && (
        <div
          data-mx-tint="studio"
          className="absolute bottom-3 right-3 z-20 flex items-center gap-2 rounded-2xl bg-slate-900 text-white px-3.5 py-2 shadow-2xl border border-sky-400/40 text-xs"
        >
          <span>
            {selectedEl.tool === 'image'
              ? '🖼️ Bild markiert (verschieben oder an den 8 Griffen skalieren)'
              : 'Element markiert (ziehen zum Verschieben)'}
          </span>
          <button
            type="button"
            onClick={onDuplicateSelectedElement}
            style={{ backgroundColor: '#0284C7', color: '#FFFFFF' }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-bold hover:opacity-90 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplizieren</span>
          </button>
          <button
            type="button"
            onClick={onDeleteSelectedElement}
            style={{ backgroundColor: '#DC2626', color: '#FFFFFF' }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-bold hover:opacity-90 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Löschen</span>
          </button>
        </div>
      )}

      {textEditor && (
        <div
          data-mx-tint="studio"
          data-insel-flaeche="karte"
          style={{ left: textEditor.x, top: textEditor.y }}
          className="absolute z-30 rounded-2xl border-2 border-amber-500 shadow-2xl p-2.5 flex flex-col gap-1.5 min-w-[250px]"
        >
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-500">
            <span>{textEditor.mode === 'card' ? '🗂️ Gedanken-Kärtchen' : '🔤 Freier Text'} (Enter = neue Zeile)</span>
            <div className="flex items-center gap-1">
              {[18, 24, 34].map((fs, i) => (
                <button
                  key={fs}
                  type="button"
                  data-insel-btn={textFontSize === fs ? 'werkzeug-aktiv' : 'werkzeug'}
                  onClick={() => onChangeTextFontSize(fs)}
                  className="px-1.5 py-0.5 rounded text-[10px]"
                >
                  {['S', 'M', 'L'][i]}
                </button>
              ))}
            </div>
          </div>
          <textarea
            autoFocus
            rows={3}
            value={textDraft}
            onChange={(e) => onChangeTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                onCommitTextEditor();
              } else if (e.key === 'Escape') {
                onCancelTextEditor();
              }
            }}
            placeholder="Schreiben… (Strg+Enter oder Fertig)"
            style={{ color: '#0F172A', backgroundColor: '#F8FAFC' }}
            className="rounded-xl border border-slate-200 p-2 text-sm font-semibold outline-none resize-both"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button type="button" data-insel-btn="werkzeug" onClick={onCancelTextEditor} className="px-2.5 py-1 rounded-lg text-xs font-semibold">
              Abbrechen
            </button>
            <button
              type="button"
              onClick={onCommitTextEditor}
              style={{ backgroundColor: '#D97706', color: '#FFFFFF' }}
              className="px-3 py-1 rounded-lg text-xs font-bold"
            >
              Fertig
            </button>
          </div>
        </div>
      )}

      {wheelPos && (
        <div
          style={{ left: wheelPos.x - 118, top: wheelPos.y - 118, width: 236, height: 236 }}
          className="absolute z-40 rounded-full bg-slate-900/95 backdrop-blur-xl shadow-2xl border border-white/15 flex items-center justify-center"
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg width="236" height="236" viewBox="0 0 236 236" className="overflow-visible">
            {FARBRAD_FARBEN.map((hex, idx) => {
              const step = 360 / FARBRAD_FARBEN.length;
              const pathD = describeDonutSector(118, 118, 108, 66, idx * step + 1.2, (idx + 1) * step - 1.2);
              const isSel = color.toLowerCase() === hex.toLowerCase() && tool !== 'eraser';
              return (
                <path
                  key={hex}
                  d={pathD}
                  fill={hex}
                  stroke={isSel ? '#FFFFFF' : 'rgba(15,23,42,0.55)'}
                  strokeWidth={isSel ? 3 : 1}
                  className="cursor-pointer hover:opacity-90"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    onPickWheelColor(hex);
                  }}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-1.5">
            <div className="pointer-events-auto flex items-center gap-2 bg-white/10 rounded-full px-2.5 py-1">
              {(['#FFFFFF', '#0F172A'] as const).map((bw) => (
                <button
                  key={bw}
                  type="button"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    onPickWheelColor(bw);
                  }}
                  style={{ backgroundColor: bw }}
                  className="w-5 h-5 rounded-full border border-slate-400"
                />
              ))}
            </div>
            <div className="pointer-events-auto flex items-center gap-1.5 bg-white/10 rounded-full px-2.5 py-1">
              {([3, 6, 12] as StrichStaerke[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    onPickWheelStrokeWidth(w);
                  }}
                  style={{ backgroundColor: strokeWidth === w ? '#F59E0B' : 'transparent' }}
                  className="w-6 h-6 rounded-full flex items-center justify-center"
                >
                  <span style={{ width: w + 3, height: w + 3, backgroundColor: '#FFFFFF' }} className="rounded-full block" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
