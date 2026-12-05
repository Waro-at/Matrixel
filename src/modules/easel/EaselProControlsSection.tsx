import React from 'react';
import { Dices, Download, Settings2, Upload } from 'lucide-react';
import {
  EASEL_CAMERA_MODIFIERS,
  EASEL_CLOUD_MODEL_PRESETS,
  EASEL_LIGHTING_MODIFIERS,
} from './easelDb';
import type {
  EaselCloudProvider,
  EaselEngineConfig,
  EaselLocalProtocol,
  EaselResolutionTier,
  EaselStyleRecipe,
} from './easelTypes';

interface Props {
  engineCfg: EaselEngineConfig;
  patchCfg: (p: Partial<EaselEngineConfig>) => void;
  // Camera & Optics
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
  // AI Generator Params
  denoiseStrength: number;
  setDenoiseStrength: (v: number) => void;
  cfgScale: number;
  setCfgScale: (v: number) => void;
  customSteps: number;
  setCustomSteps: (v: number) => void;
  manualSeed: string;
  setManualSeed: (v: string) => void;
  batchCount: 1 | 2 | 4;
  setBatchCount: (v: 1 | 2 | 4) => void;
  negativePrompt: string;
  setNegativePrompt: (v: string) => void;
  exactTextInImage: string;
  setExactTextInImage: (v: string) => void;
  inSceneMaterial: string;
  setInSceneMaterial: (v: string) => void;
  // Presets & Engine Test
  customStyles: EaselStyleRecipe[];
  onExportPresetsJson: () => void;
  onImportPresetsJson: (file: File) => void;
  onTestLocalConnection: () => void;
  connStatus: string | null;
}

export function EaselProControlsSection(p: Props) {
  const resTier: EaselResolutionTier = p.engineCfg.resolutionTier || '1K';

  return (
    <div className="space-y-3 rounded-2xl border border-indigo-500/30 bg-indigo-950/10 dark:bg-slate-900/70 p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
          <Settings2 className="w-3.5 h-3.5" /> Studio-Profi-Labor
        </span>
        <div className="flex items-center gap-1">
          {(['1K', '2K', '4K'] as EaselResolutionTier[]).map((tr) => (
            <button key={tr} type="button" onClick={() => p.patchCfg({ resolutionTier: tr })}
              className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${resTier === tr ? 'bg-indigo-600 text-white shadow' : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>
              {tr}
            </button>
          ))}
        </div>
      </div>

      {/* Kamera, Brennweite, Blende & Analogfilm */}
      <div className="grid grid-cols-2 gap-1.5">
        <select value={p.focalLength} onChange={(e) => p.setFocalLength(e.target.value)}
          className="rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]">
          <option value="">🔭 Brennweite (Auto)</option>
          <option value="14mm ultra-wide angle lens">14mm Ultra-Weitwinkel</option>
          <option value="24mm reportage wide lens">24mm Reportage</option>
          <option value="35mm street photography lens">35mm Street-Klassiker</option>
          <option value="50mm natural human-eye lens">50mm Normalobjektiv</option>
          <option value="85mm prime portrait lens">85mm Porträt-Objektiv</option>
          <option value="135mm telephoto compression">135mm Tele-Porträt</option>
          <option value="200mm wildlife telephoto lens">200mm Wildlife-Tele</option>
          <option value="100mm extreme macro close-up lens">100mm Makro-Nahaufnahme</option>
        </select>

        <select value={p.aperture} onChange={(e) => p.setAperture(e.target.value)}
          className="rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]">
          <option value="">🔘 Blende / Bokeh (Auto)</option>
          <option value="f/1.2 razor-thin depth of field, creamy bokeh">f/1.2 Extremes Bokeh</option>
          <option value="f/1.8 soft blurred background">f/1.8 Weicher Hintergrund</option>
          <option value="f/4 balanced sharpness">f/4 Ausgewogen</option>
          <option value="f/8 crisp editorial sharpness">f/8 Durchgehend klar</option>
          <option value="f/16 deep landscape focus front to back">f/16 Landschafts-Schärfe</option>
        </select>

        <select value={p.filmStock} onChange={(e) => p.setFilmStock(e.target.value)}
          className="rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]">
          <option value="">🎞️ Film-Charakter (Neutral)</option>
          <option value="Kodak Portra 400 warm skin tones">Kodak Portra 400 (Warm)</option>
          <option value="Fuji Velvia 50 rich vivid colors">Fuji Velvia 50 (Brillant)</option>
          <option value="Ilford HP5 silver gelatin black and white">Ilford HP5 Schwarzweiß</option>
          <option value="CineStill 800T halation night film">CineStill 800T Kino-Nacht</option>
          <option value="35mm anamorphic cinema widescreen stock">35mm Anamorphic Kino</option>
        </select>

        <select value={p.lightingId} onChange={(e) => p.setLightingId(e.target.value)}
          className="rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]">
          <option value="">💡 Licht-Regie (Auto)</option>
          {EASEL_LIGHTING_MODIFIERS.map((m) => <option key={m.id} value={m.id}>{m.icon} {m.label}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <select value={p.cameraId} onChange={(e) => p.setCameraId(e.target.value)}
          className="rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]">
          <option value="">📐 Perspektive (Auto)</option>
          {EASEL_CAMERA_MODIFIERS.map((m) => <option key={m.id} value={m.id}>{m.icon} {m.label}</option>)}
        </select>

        <div className="flex items-center justify-between rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]">
          <span>Varianten:</span>
          <div className="flex gap-1">
            {([1, 2, 4] as const).map((cnt) => (
              <button key={cnt} type="button" onClick={() => p.setBatchCount(cnt)}
                className={`px-1.5 py-0.2 rounded font-bold ${p.batchCount === cnt ? 'bg-indigo-600 text-white' : 'text-gray-500'}`}>
                {cnt}×
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KI-Feinregler: Änderungs-Stärke, CFG, Steps & Seed */}
      <div className="grid grid-cols-3 gap-2 text-[11px]">
        <label className="flex flex-col">
          <span className="text-gray-500 dark:text-gray-400">Änderung {Math.round(p.denoiseStrength * 100)}%</span>
          <input type="range" min={15} max={100} value={Math.round(p.denoiseStrength * 100)}
            onChange={(e) => p.setDenoiseStrength(Number(e.target.value) / 100)} className="accent-indigo-500" />
        </label>
        <label className="flex flex-col">
          <span className="text-gray-500 dark:text-gray-400">CFG {p.cfgScale}</span>
          <input type="range" min={1} max={15} step={0.5} value={p.cfgScale}
            onChange={(e) => p.setCfgScale(Number(e.target.value))} className="accent-indigo-500" />
        </label>
        <label className="flex flex-col">
          <span className="text-gray-500 dark:text-gray-400">Steps {p.customSteps}</span>
          <input type="range" min={4} max={50} value={p.customSteps}
            onChange={(e) => p.setCustomSteps(Number(e.target.value))} className="accent-indigo-500" />
        </label>
      </div>

      <div className="flex items-center gap-1.5">
        <input type="text" value={p.manualSeed} onChange={(e) => p.setManualSeed(e.target.value.replace(/[^0-9]/g, ''))}
          placeholder="Seed-Zahl (leer = Zufall)"
          className="flex-1 rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2.5 py-1 text-[11px] font-mono" />
        <button type="button" onClick={() => p.setManualSeed(String(Math.floor(Math.random() * 2147483647)))}
          className="px-2 py-1 rounded-lg bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700" title="Zufalls-Seed würfeln">
          <Dices className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* KI-Text IM Gemälde (Schild, Neon, Goldprägung) */}
      <div className="grid grid-cols-5 gap-1.5">
        <input type="text" value={p.exactTextInImage} onChange={(e) => p.setExactTextInImage(e.target.value)}
          placeholder='Schild-/Objekttext im Bild (z.B. "Bäckerei")'
          className="col-span-3 rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]" />
        <select value={p.inSceneMaterial} onChange={(e) => p.setInSceneMaterial(e.target.value)}
          className="col-span-2 rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-1.5 py-1 text-[11px]">
          <option value="">Material (Auto)</option>
          <option value="carved in rustic wood">Holzschnitzerei</option>
          <option value="glowing neon sign">Neon-Leuchtschrift</option>
          <option value="gold foil embossed">Goldprägung</option>
          <option value="embroidered on fabric">Gestickt</option>
          <option value="handwritten white chalk">Kreidetafel</option>
        </select>
      </div>

      {/* Negativ-Prompt + Schnell-Filter */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-gray-500">Negativ-Filter (Was NICHT ins Bild darf):</span>
          <button type="button" onClick={() => p.setNegativePrompt('blurry, watermark, text artifacts, deformed hands, extra fingers, low quality')}
            className="text-[10px] text-indigo-500 hover:underline">+ Qualitäts-Schutz</button>
        </div>
        <input type="text" value={p.negativePrompt} onChange={(e) => p.setNegativePrompt(e.target.value)}
          placeholder="z.B. Wasserzeichen, Unschärfe, Textfehler..."
          className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px]" />
      </div>

      {/* Engine-Wahl (Lokal ComfyUI / A1111 / OpenAI-Images vs. Cloud) */}
      <details className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white/60 dark:bg-gray-950/50 p-2">
        <summary className="cursor-pointer font-semibold text-[11px] text-gray-700 dark:text-gray-200">
          🔌 Bild-Engine, Datenschutz & Community-Pakete
        </summary>
        <div className="mt-2 space-y-2 text-[11px]">
          <div className="flex gap-1">
            {([['auto', '⚡ Auto'], ['cloud', '☁️ Cloud'], ['local', '🖥️ Lokal (0 €)']] as const).map(([m, lbl]) => (
              <button key={m} type="button" onClick={() => p.patchCfg({ engineMode: m, localEnabled: m === 'local' ? true : p.engineCfg.localEnabled })}
                className={`flex-1 py-1 rounded-lg font-semibold ${p.engineCfg.engineMode === m ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-gray-800'}`}>{lbl}</button>
            ))}
          </div>

          {p.engineCfg.engineMode !== 'local' && (
            <div className="grid grid-cols-2 gap-1.5">
              <select value={p.engineCfg.cloudProvider} onChange={(e) => {
                const prov = e.target.value as EaselCloudProvider;
                const first = EASEL_CLOUD_MODEL_PRESETS[prov]?.[0]?.id || '';
                p.patchCfg({ cloudProvider: prov, cloudModel: first });
              }} className="rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1">
                <option value="gemini">Google Gemini</option>
                <option value="openrouter">OpenRouter</option>
                <option value="openai">OpenAI</option>
              </select>
              <select value={p.engineCfg.cloudModel} onChange={(e) => p.patchCfg({ cloudModel: e.target.value })}
                className="rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1">
                {(EASEL_CLOUD_MODEL_PRESETS[p.engineCfg.cloudProvider] || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>
          )}

          {p.engineCfg.engineMode !== 'cloud' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <select value={p.engineCfg.localProtocol} onChange={(e) => p.patchCfg({ localProtocol: e.target.value as EaselLocalProtocol })}
                  className="rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1">
                  <option value="comfyui">ComfyUI (:8188)</option>
                  <option value="a1111">Forge / A1111 (:7860)</option>
                  <option value="openai-images">/v1/images Server</option>
                </select>
                <input type="text" value={p.engineCfg.localUrl} onChange={(e) => p.patchCfg({ localUrl: e.target.value })}
                  placeholder="http://localhost:8188"
                  className="rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-2 py-1 font-mono" />
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={p.engineCfg.freeOllamaVramBeforePaint}
                    onChange={(e) => p.patchCfg({ freeOllamaVramBeforePaint: e.target.checked })} />
                  <span>Ollama-VRAM vor dem Malen freigeben</span>
                </label>
                <button type="button" onClick={p.onTestLocalConnection} className="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold">Testen</button>
              </div>
              {p.connStatus && <p className="text-[10px] text-emerald-500">{p.connStatus}</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-200 dark:border-gray-800">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={p.engineCfg.stripExifBeforeUpload !== false}
                onChange={(e) => p.patchCfg({ stripExifBeforeUpload: e.target.checked })} />
              <span>🛡️ GPS/EXIF vor Upload löschen</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={p.engineCfg.embedRecipeInPng !== false}
                onChange={(e) => p.patchCfg({ embedRecipeInPng: e.target.checked })} />
              <span>🧬 Rezept ins PNG einbetten</span>
            </label>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button type="button" onClick={p.onExportPresetsJson} className="flex-1 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center gap-1">
              <Download className="w-3 h-3" /> Stile als JSON teilen ({p.customStyles.length})
            </button>
            <label className="flex-1 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center gap-1 cursor-pointer">
              <Upload className="w-3 h-3" /> JSON-Stile laden
              <input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImportPresetsJson(f); e.target.value = ''; }} />
            </label>
          </div>
        </div>
      </details>
    </div>
  );
}
