import { MxSelect } from '../../core/ui/MxSelect';
import React from 'react';
import { Camera, Dices, Download, Upload } from 'lucide-react';
import {
  EASEL_CAMERA_MODIFIERS,
  EASEL_LIGHTING_MODIFIERS,
} from './easelDb';
import type { EaselStyleRecipe } from './easelTypes';

interface Props {
  focalLength: string;
  setFocalLength: (v: string) => void;
  aperture: string;
  setAperture: (v: string) => void;
  filmStock: string;
  setFilmStock: (v: string) => void;
  lightingId: string;
  setLightingId: (v: string) => void;
  cameraId: string;
  setCameraId: (v: string) => void;
  denoiseStrength: number;
  setDenoiseStrength: (v: number) => void;
  manualSeed: string;
  setManualSeed: (v: string) => void;
  negativePrompt: string;
  setNegativePrompt: (v: string) => void;
  exactTextInImage: string;
  setExactTextInImage: (v: string) => void;
  inSceneMaterial: string;
  setInSceneMaterial: (v: string) => void;
  customStyles: EaselStyleRecipe[];
  onExportPresetsJson: () => void;
  onImportPresetsJson: (file: File) => void;
}

export function EaselProControlsSection(p: Props) {
  const hasActiveFilter = Boolean(
    p.focalLength || p.aperture || p.filmStock || p.lightingId || p.cameraId ||
    p.exactTextInImage || p.negativePrompt || p.manualSeed
  );

  return (
    <details className="group rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] p-2.5 text-xs">
      <summary className="cursor-pointer list-none flex items-center justify-between font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
        <span className="inline-flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
          <span>Kamera, Licht, Schildtext & Feinschliff</span>
          {hasActiveFilter && (
            <span className="px-1.5 py-0.2 rounded-full bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] text-[10px]">
              Aktiv
            </span>
          )}
        </span>
        <span className="text-[11px] opacity-60 group-open:rotate-180 transition-transform">▾</span>
      </summary>

      <div className="mt-3 space-y-2.5 pt-2 border-t border-black/8 dark:border-white/8">
        <div className="grid grid-cols-2 gap-1.5">
          <MxSelect value={p.focalLength} onChange={p.setFocalLength} options={[
            { value: '', label: '🔭 Brennweite (Auto)' },
            { value: '14mm ultra-wide angle lens', label: '14mm Ultra-Weitwinkel' },
            { value: '24mm reportage wide lens', label: '24mm Reportage' },
            { value: '35mm street photography lens', label: '35mm Street-Klassiker' },
            { value: '50mm natural human-eye lens', label: '50mm Normalobjektiv' },
            { value: '85mm prime portrait lens', label: '85mm Porträt-Objektiv' },
            { value: '135mm telephoto compression', label: '135mm Tele-Porträt' },
            { value: '200mm wildlife telephoto lens', label: '200mm Wildlife-Tele' },
            { value: '100mm extreme macro close-up lens', label: '100mm Makro-Nahaufnahme' },
          ]} />

          <MxSelect value={p.aperture} onChange={p.setAperture} options={[
            { value: '', label: '🔘 Blende / Bokeh (Auto)' },
            { value: 'f/1.2 razor-thin depth of field, creamy bokeh', label: 'f/1.2 Extremes Bokeh' },
            { value: 'f/1.8 soft blurred background', label: 'f/1.8 Weicher Hintergrund' },
            { value: 'f/4 balanced sharpness', label: 'f/4 Ausgewogen' },
            { value: 'f/8 crisp editorial sharpness', label: 'f/8 Durchgehend klar' },
            { value: 'f/16 deep landscape focus front to back', label: 'f/16 Landschafts-Schärfe' },
          ]} />

          <MxSelect value={p.filmStock} onChange={p.setFilmStock} options={[
            { value: '', label: '🎞️ Film-Charakter (Neutral)' },
            { value: 'Kodak Portra 400 warm skin tones', label: 'Kodak Portra 400 (Warm)' },
            { value: 'Fuji Velvia 50 rich vivid colors', label: 'Fuji Velvia 50 (Brillant)' },
            { value: 'Ilford HP5 silver gelatin black and white', label: 'Ilford HP5 Schwarzweiß' },
            { value: 'CineStill 800T halation night film', label: 'CineStill 800T Kino-Nacht' },
            { value: '35mm anamorphic cinema widescreen stock', label: '35mm Anamorphic Kino' },
          ]} />

          <MxSelect value={p.lightingId} onChange={p.setLightingId} options={[
            { value: '', label: '💡 Licht-Regie (Auto)' },
            ...EASEL_LIGHTING_MODIFIERS.map((m) => ({ value: m.id, label: `${m.icon} ${m.label}` })),
          ]} />
        </div>

        <MxSelect value={p.cameraId} onChange={p.setCameraId} options={[
          { value: '', label: '📐 Kamerawinkel & Perspektive (Auto)' },
          ...EASEL_CAMERA_MODIFIERS.map((m) => ({ value: m.id, label: `${m.icon} ${m.label}` })),
        ]} />

        {/* Schild-/Objekttext im Bild */}
        <div className="grid grid-cols-5 gap-1.5">
          <input type="text" value={p.exactTextInImage} onChange={(e) => p.setExactTextInImage(e.target.value)}
            placeholder='Schild-/Objekttext im Bild (z.B. "Bäckerei")'
            className="col-span-3 rounded-lg bg-white dark:bg-[#131314] border border-black/12 dark:border-white/12 px-2.5 py-1.5 text-[11px]" />
          <MxSelect className="col-span-2" value={p.inSceneMaterial} onChange={p.setInSceneMaterial} options={[
            { value: '', label: 'Material (Auto)' },
            { value: 'carved in rustic wood', label: 'Holzschnitzerei' },
            { value: 'glowing neon sign', label: 'Neon-Leuchtschrift' },
            { value: 'gold foil embossed', label: 'Goldprägung' },
            { value: 'embroidered on fabric', label: 'Gestickt' },
            { value: 'handwritten white chalk', label: 'Kreidetafel' },
          ]} />
        </div>

        {/* Änderungs-Stärke & Zufalls-Seed */}
        <div className="grid grid-cols-2 gap-2 items-center text-[11px]">
          <label className="flex flex-col">
            <span className="text-[#5F6368] dark:text-[#9AA0A6]">Änderungs-Stärke: {Math.round(p.denoiseStrength * 100)}%</span>
            <input type="range" min={15} max={100} value={Math.round(p.denoiseStrength * 100)}
              onChange={(e) => p.setDenoiseStrength(Number(e.target.value) / 100)} className="accent-[var(--lumina-accent)]" />
          </label>
          <div className="flex items-center gap-1">
            <input type="text" value={p.manualSeed} onChange={(e) => p.setManualSeed(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="Seed (leer = Zufall)"
              className="flex-1 min-w-0 rounded-lg bg-white dark:bg-[#131314] border border-black/12 dark:border-white/12 px-2 py-1 text-[11px] font-mono" />
            <button type="button" onClick={() => p.setManualSeed(String(Math.floor(Math.random() * 2147483647)))}
              className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5" title="Zufalls-Seed würfeln">
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Negativ-Prompt */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">Nicht im Bild (Ausschluss):</span>
            <button type="button" onClick={() => p.setNegativePrompt('blurry, watermark, text artifacts, deformed hands, extra fingers, low quality')}
              className="text-[10px] text-[var(--lumina-accent-text)] hover:underline">+ Qualitäts-Schutz</button>
          </div>
          <input type="text" value={p.negativePrompt} onChange={(e) => p.setNegativePrompt(e.target.value)}
            placeholder="z.B. Wasserzeichen, Unschärfe, Textfehler..."
            className="w-full rounded-lg bg-white dark:bg-[#131314] border border-black/12 dark:border-white/12 px-2.5 py-1.5 text-[11px]" />
        </div>

        {/* Eigene Stil-Pakete teilen */}
        <div className="flex items-center justify-between pt-1.5 border-t border-black/8 dark:border-white/8 text-[11px]">
          <span className="text-[#5F6368] dark:text-[#9AA0A6]">Eigene Stile ({p.customStyles.length}):</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={p.onExportPresetsJson}
              className="px-2 py-0.5 rounded-md border border-black/10 dark:border-white/10 inline-flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5">
              <Download className="w-3 h-3" /> Export
            </button>
            <label className="px-2 py-0.5 rounded-md border border-black/10 dark:border-white/10 inline-flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer">
              <Upload className="w-3 h-3" /> Import
              <input type="file" accept=".json,application/json" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImportPresetsJson(f); e.target.value = ''; }} />
            </label>
          </div>
        </div>
      </div>
    </details>
  );
}
