import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultFileManagerClient } from '../fileManager/fileManagerClient';
import { defaultOsSpeicherortSpeicher } from '../../core/os/storage/OsSpeicherortSpeicher';
import { RomanasAtelierPlakette } from './RomanasAtelierPlakette';
import { saveBlobToMatrixelHome } from "../../utils/exportFile";
import {
  analyzeImageUniversal,
  enhancePromptUniversal,
  generateEaselArtworkUniversal,
  importMediaUniversal,
  } from './easelRuntimeClient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cpu, Sparkles, Wand2, X } from 'lucide-react';
import { EaselCanvasStage, type MaskExportBundle } from './EaselCanvasStage';
import { EaselCloudModelPicker } from './EaselCloudModelPicker';
import { EaselPortfolioHeaderBar } from './EaselPortfolioHeaderBar';
import { EaselLightboxGrid } from './EaselLightboxGrid';
import { saveImageBlobOnAndroidNative } from '../../utils/exportFile';
import { EaselProControlsSection } from './EaselProControlsSection';
import { EaselReferenceDrawer } from './EaselReferenceDrawer';
import { EaselSketchPadModal } from './EaselSketchPadModal';
import {
  BUILTIN_EASEL_STYLES,
  EASEL_CAMERA_MODIFIERS,
  EASEL_CLOUD_MODEL_PRESETS,
  EASEL_LIGHTING_MODIFIERS,
  EASEL_STYLE_CATEGORIES,
  loadEaselDb,
  loadEaselEngineConfig,
  resolveEffectiveEaselLocalUrl,
  saveEaselDb,
  saveEaselEngineConfig,
  subscribeEaselConfigChange,
} from './easelDb';
import { extractPngRecipeFromFile, injectPngRecipeChunk, sanitizeImageFileToBase64 } from './easelPngMetadata';
import { exportPortfolioStoryboardVideo } from './easelStoryboardVideo';
import type {
  EaselArtworkThread,
  EaselAspectRatio,
  EaselCloudProvider,
  EaselResolutionTier,
  EaselDatabase,
  EaselEngineConfig,
  EaselQualityTier,
  EaselReferenceCard,
  EaselStyleCategoryId,
  EaselStyleRecipe,
  EaselUiExperienceMode,
  EaselVersionEntry,
  EaselWorkspaceLayout,
  ExternalEaselImportPayload,
} from './easelTypes';

interface EaselPanelProps {
  isOpen: boolean;
  forceColumnMode?: boolean;
  onClose: () => void;
  onOpenLocalSettings: () => void;
  activeHomeRouteUrl?: string | null;
  activeOllamaModel?: string;
  pendingImport: ExternalEaselImportPayload | null;
  onConsumePendingImport: () => void;
  onSendImageToChat: (payload: { mediaId: string; previewUrl: string; mimeType: string; title: string; engineLabel: string }) => void;
}

const HEADERS = { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' };

export function EaselPanel(props: EaselPanelProps) {
  const [db, setDb] = useState<EaselDatabase | null>(null);
  const [cfg, setCfg] = useState<EaselEngineConfig>(() => loadEaselEngineConfig());
  const [wish, setWish] = useState('');
  const [continueCurrent, setContinueCurrent] = useState(true);
  const [catId, setCatId] = useState<EaselStyleCategoryId>('photo');
  const [styleId, setStyleId] = useState('photo-natural');
  const [aspectRatio, setAspectRatio] = useState<EaselAspectRatio>('1:1');
  const [quality, setQuality] = useState<EaselQualityTier>('draft');
  const [selectedRefIds, setSelectedRefIds] = useState<string[]>([]);

  // Profi-Labor-States
  const [focalLength, setFocalLength] = useState('');
  const [aperture, setAperture] = useState('');
  const [filmStock, setFilmStock] = useState('');
  const [lightingId, setLightingId] = useState('');
  const [cameraId, setCameraId] = useState('');
  const [denoiseStrength, setDenoiseStrength] = useState(0.62);
  const [cfgScale, setCfgScale] = useState(7);
  const [customSteps, setCustomSteps] = useState(24);
  const [manualSeed, setManualSeed] = useState('');
  const [batchCount, setBatchCount] = useState<1 | 2 | 4 | 8 | 10>(1);
  const [batchStepInfo, setBatchStepInfo] = useState<string | null>(null);
  const [negativePrompt, setNegativePrompt] = useState('');
  const [exactTextInImage, setExactTextInImage] = useState('');
  const [inSceneMaterial, setInSceneMaterial] = useState('');

  // Status & Modals
  const [busyPaint, setBusyPaint] = useState(false);
  const [busyEnhance, setBusyEnhance] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
    const [sketchOpen, setSketchOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [xrayText, setXrayText] = useState<string | null>(null);
  const [sbProgress, setSbProgress] = useState<number | null>(null);
  const [sbDone, setSbDone] = useState<string | null>(null);

  const maskExporterRef = useRef<(() => Promise<MaskExportBundle | null>) | null>(null);
  const [hasMask, setHasMask] = useState(false);

  const [studioSettingsOpen, setStudioSettingsOpen] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const uiMode: EaselUiExperienceMode = 'pro';
  const layout: EaselWorkspaceLayout = isCompactViewport || props.forceColumnMode ? 'split' : 'backdrop';

  const patchCfg = (p: Partial<EaselEngineConfig>) => {
    const next = saveEaselEngineConfig(p);
    setCfg(next);
    if (p.workspaceLayout) {
      window.dispatchEvent(new CustomEvent('matrixel:easel-layout', { detail: p.workspaceLayout }));
    }
  };

  const dbRef = useRef<EaselDatabase | null>(null);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    void loadEaselDb().then((loaded) => {
      dbRef.current = loaded;
      setDb(loaded);
    });
    return subscribeEaselConfigChange(setCfg);
  }, []);

  const maxAllowedRailW =
    typeof window !== 'undefined' ? Math.max(340, Math.min(760, window.innerWidth - 320)) : 760;
  const effectiveRailWidthPx = Math.max(320, Math.min(maxAllowedRailW, cfg.panelWidthPx || 390));

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--mx-easel-rail-w', `${effectiveRailWidthPx}px`);
    }
  }, [effectiveRailWidthPx, props.isOpen]);

  useEffect(() => {
    const onExternalLayout = (ev: Event) => {
      const mode = (ev as CustomEvent<string>).detail;
      if ((mode === 'split' || mode === 'backdrop') && mode !== cfg.workspaceLayout) {
        const next = saveEaselEngineConfig({ workspaceLayout: mode });
        setCfg(next);
      }
    };
    window.addEventListener('matrixel:easel-layout', onExternalLayout);
    return () => window.removeEventListener('matrixel:easel-layout', onExternalLayout);
  }, [cfg.workspaceLayout]);



  const persistDb = async (next: EaselDatabase) => {
    dbRef.current = next;
    setDb(next);
    await saveEaselDb(next);
  };

  const activeThreads = useMemo(
    () => (db ? db.threads.filter((t) => t.portfolioId === db.activePortfolioId) : []),
    [db]
  );
  const activeThread = useMemo(
    () => (db && db.activeThreadId ? db.threads.find((t) => t.id === db.activeThreadId) || null : null),
    [db]
  );
  const currentVersion = useMemo(() => {
    if (!activeThread || !activeThread.versions.length) return null;
    return activeThread.versions.find((v) => v.version === activeThread.activeVersion) || activeThread.versions[activeThread.versions.length - 1];
  }, [activeThread]);
  const previousVersion = useMemo(() => {
    if (!activeThread || !currentVersion || activeThread.versions.length < 2) return null;
    const idx = activeThread.versions.findIndex((v) => v.version === currentVersion.version);
    return idx > 0 ? activeThread.versions[idx - 1] : activeThread.versions[0];
  }, [activeThread, currentVersion]);

  const allStyles = useMemo(() => [...BUILTIN_EASEL_STYLES, ...(db?.customStyles || [])], [db?.customStyles]);
  const visibleStyles = useMemo(() => allStyles.filter((s) => s.category === catId), [allStyles, catId]);

  const importBase64ToVault = async (base64: string, mimeType: string) => {
    return importMediaUniversal(base64, mimeType);
  };

  const appendVersionToActiveOrNewThread = async (entry: Omit<EaselVersionEntry, 'version' | 'id' | 'createdAt'>, forceNew = false) => {
    const curDb = dbRef.current || db;
    if (!curDb) return;
    const curActiveThread = curDb.activeThreadId
      ? curDb.threads.find((t) => t.id === curDb.activeThreadId) || null
      : null;
    const now = Date.now();
    const randSuffix = Math.random().toString(36).slice(2, 6);
    if (!forceNew && curActiveThread) {
      const nextVer = (curActiveThread.versions[curActiveThread.versions.length - 1]?.version || 0) + 1;
      const vEntry: EaselVersionEntry = { ...entry, version: nextVer, id: `ver-${now}-${nextVer}-${randSuffix}`, createdAt: now };
      const nextThreads = curDb.threads.map((t) =>
        t.id === curActiveThread.id ? { ...t, versions: [...t.versions, vEntry], activeVersion: nextVer, updatedAt: now } : t
      );
      await persistDb({ ...curDb, threads: nextThreads });
    } else {
      const code = `IMG-${String(curDb.threads.length + 1).padStart(4, '0')}`;
      const vEntry: EaselVersionEntry = { ...entry, version: 1, id: `ver-${now}-1-${randSuffix}`, createdAt: now };
      const nThread: EaselArtworkThread = {
        id: `th-${now}-${randSuffix}`, code, portfolioId: curDb.activePortfolioId,
        title: entry.userWish.slice(0, 48) || 'Neues Kunstwerk',
        lockedSeed: null, versions: [vEntry], activeVersion: 1, createdAt: now, updatedAt: now,
      };
      await persistDb({ ...curDb, threads: [nThread, ...curDb.threads], activeThreadId: nThread.id });
    }
  };

  // Pending Import aus Chat
  useEffect(() => {
    if (!props.pendingImport || !db) return;
    const imp = props.pendingImport;
    props.onConsumePendingImport();
    void (async () => {
      try {
        if (imp.dataUrl) {
          const comma = imp.dataUrl.indexOf(',');
          const up = await importBase64ToVault(comma !== -1 ? imp.dataUrl.slice(comma + 1) : imp.dataUrl, imp.mimeType || 'image/png');
          await appendVersionToActiveOrNewThread({
            userWish: imp.title || 'Aus dem Chat übernommen', compiledPrompt: imp.title || '', styleId,
            aspectRatio: '1:1', quality: 'draft', seed: 0, mediaId: up.mediaId, previewUrl: up.previewUrl,
            mimeType: imp.mimeType || 'image/png', width: up.width, height: up.height, engineLabel: 'Chat-Import', durationMs: 0,
          }, true);
        }
      } catch (e: any) { setErrorMsg(e?.message || 'Chat-Import fehlgeschlagen'); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pendingImport, db]);

  const handleUploadFile = async (file: File) => {
    try {
      setErrorMsg(null);
      const recipe = await extractPngRecipeFromFile(file);
      if (recipe?.userWish) {
        setWish(recipe.userWish);
        if (recipe.negativePrompt) setNegativePrompt(recipe.negativePrompt);
        if (recipe.seed) setManualSeed(String(recipe.seed));
        setInfoBanner('🧬 Eingebettetes PNG-Rezept erkannt und ins Regiepult übernommen!');
        setTimeout(() => setInfoBanner(null), 5000);
      }
      const clean = await sanitizeImageFileToBase64(file, true);
      const up = await importBase64ToVault(clean.base64, clean.mimeType);
      await appendVersionToActiveOrNewThread({
        userWish: file.name.replace(/\.[^.]+$/, ''), compiledPrompt: '', styleId, aspectRatio,
        quality: 'draft', seed: 0, mediaId: up.mediaId, previewUrl: up.previewUrl, mimeType: clean.mimeType,
        width: up.width, height: up.height, engineLabel: 'Foto-Import (EXIF-geschützt)', durationMs: 0,
      }, true);
    } catch (e: any) { setErrorMsg(e?.message || 'Datei konnte nicht geladen werden'); }
  };

  const compileFullPrompt = () => {
    const selCards = (db?.referenceCards || []).filter((c) => selectedRefIds.includes(c.id));
    let cleanedWish = wish.trim();
    for (const c of selCards) {
      if ((c.roleKind === 'character' || c.roleKind === 'object') && c.name.trim()) {
        const subjectLabel = c.traitsPrompt?.trim() || 'the reference subject';
        cleanedWish = cleanedWish.split('@' + c.name).join(subjectLabel).split(c.name).join(subjectLabel);
      }
    }
    const parts: string[] = [cleanedWish];
    const st = allStyles.find((s) => s.id === styleId);
    if (st?.promptSuffix) parts.push(st.promptSuffix);
    if (uiMode === 'pro') {
      if (focalLength) parts.push(focalLength);
      if (aperture) parts.push(aperture);
      if (filmStock) parts.push(filmStock);
      const lm = EASEL_LIGHTING_MODIFIERS.find((x) => x.id === lightingId);
      if (lm) parts.push(lm.promptFragment);
      const cm = EASEL_CAMERA_MODIFIERS.find((x) => x.id === cameraId);
      if (cm) parts.push(cm.promptFragment);
    }
    for (const c of selCards) {
      if (c.roleKind === 'style') parts.push(`matching the artistic style and color palette of the reference${c.traitsPrompt ? ' (' + c.traitsPrompt + ')' : ''}`);
      else if (c.roleKind === 'structure') parts.push(`following the spatial composition and sketch layout of the reference${c.traitsPrompt ? ' (' + c.traitsPrompt + ')' : ''}`);
      else parts.push(`visually depicting the exact same subject from the reference image${c.traitsPrompt ? ' (' + c.traitsPrompt + ')' : ''}`);
    }
    const wantsText = (uiMode === 'pro' && exactTextInImage.trim().length > 0) || /(text|schrift|schild|titel|wort|aufschrift)/i.test(wish);
    if (uiMode === 'pro' && exactTextInImage.trim()) {
      parts.push(`with clearly legible text "${exactTextInImage.trim()}"${inSceneMaterial ? ' ' + inSceneMaterial : ''}`);
    } else if (!wantsText) {
      parts.push('pure visual scene without any text, captions, nameplates, HUD labels, subtitles, or watermarks');
    }
    return parts.filter(Boolean).join(', ');
  };

  const handleGenerate = async (overrideOutpaint?: { paddedBase64: string; mimeType: string; maskBase64: string; guideBase64: string; regionHint: string; aspectRatio: EaselAspectRatio }) => {
    if (!overrideOutpaint && !wish.trim()) { setErrorMsg('Bitte gib kurz ein, was gemalt oder geändert werden soll.'); return; }
    setBusyPaint(true); setErrorMsg(null);
    try {
      let initMediaId = continueCurrent && currentVersion ? currentVersion.mediaId : undefined;
      let maskBundle: MaskExportBundle | null = null;
      if (overrideOutpaint) {
        const up = await importBase64ToVault(overrideOutpaint.paddedBase64, overrideOutpaint.mimeType);
        initMediaId = up.mediaId;
        maskBundle = { maskBase64: overrideOutpaint.maskBase64, guideBase64: overrideOutpaint.guideBase64, regionHint: overrideOutpaint.regionHint };
      } else if (hasMask && maskExporterRef.current) {
        maskBundle = await maskExporterRef.current();
      }

      const effPrompt = overrideOutpaint ? (wish.trim() || 'Seamlessly extend the natural environment, sky, lighting and scenery outward') : compileFullPrompt();
      const effLocalUrl = resolveEffectiveEaselLocalUrl(cfg, props.activeHomeRouteUrl);
      const runs = !overrideOutpaint ? batchCount : 1;

      for (let r = 0; r < runs; r++) {
        if (runs > 1) setBatchStepInfo(`${r + 1}/${runs}`);
        const baseSeed = activeThread?.lockedSeed ?? (manualSeed ? Number(manualSeed) : undefined);
        const seedForRun =
          typeof baseSeed === 'number' && !Number.isNaN(baseSeed)
            ? baseSeed + r
            : Math.floor(100000 + Math.random() * 2147000000) + r * 997;
        const refCardsSelected = (db?.referenceCards || []).filter((c) => selectedRefIds.includes(c.id) && c.mediaId);
        const refPreviewMap: Record<string, string | undefined> = {};
        for (const rc of refCardsSelected) {
          if (rc.mediaId) refPreviewMap[rc.mediaId] = rc.previewUrl;
        }
        const effOllamaUrl = resolveEffectiveEaselLocalUrl(
          { ...cfg, localUrl: cfg.ollamaUrlForVramRelease || 'http://localhost:11434' },
          props.activeHomeRouteUrl
        );
        const data = await generateEaselArtworkUniversal({
          initPreviewUrl: continueCurrent && currentVersion ? currentVersion.previewUrl : undefined,
          referencePreviewMap: refPreviewMap,
          ollamaResolvedUrl: effOllamaUrl,
          payload: {
            prompt: effPrompt,
            negativePrompt: uiMode === 'pro' ? negativePrompt : undefined,
            aspectRatio: overrideOutpaint ? overrideOutpaint.aspectRatio : aspectRatio,
            quality,
            resolutionTier: uiMode === 'pro' ? (cfg.resolutionTier || '1K') : '1K',
            customSteps: uiMode === 'pro' ? customSteps : undefined,
            customCfgScale: uiMode === 'pro' ? cfgScale : undefined,
            denoiseStrength: uiMode === 'pro' ? denoiseStrength : undefined,
            seed: seedForRun,
            engineMode: cfg.engineMode,
            localEnabled: cfg.localEnabled,
            localProtocol: cfg.localProtocol,
            localUrl: effLocalUrl,
            freeOllamaVram: cfg.freeOllamaVramBeforePaint,
            ollamaUrl: effOllamaUrl,
            cloudProvider: cfg.cloudProvider,
            cloudModel: cfg.cloudModel,
            initImageMediaId: initMediaId,
            referenceMediaIds: refCardsSelected.map((c) => c.mediaId!),
            maskBase64: maskBundle?.maskBase64,
            maskGuideBase64: maskBundle?.guideBase64,
            maskRegionHint: maskBundle?.regionHint,
          },
        });
        await appendVersionToActiveOrNewThread({
          userWish: wish.trim() || 'Leinwand-Erweiterung', compiledPrompt: effPrompt,
          negativePrompt: negativePrompt || undefined, exactTextInImage: exactTextInImage || undefined,
          styleId, lightingId: lightingId || undefined, cameraId: cameraId || undefined,
          referenceIds: selectedRefIds, aspectRatio: overrideOutpaint ? overrideOutpaint.aspectRatio : aspectRatio,
          quality, resolutionTier: cfg.resolutionTier || '1K', seed: data.seed || 0,
          mediaId: data.mediaId, previewUrl: data.previewUrl, mimeType: data.mimeType || 'image/png',
          width: data.width || 1024, height: data.height || 1024,
          engineLabel: data.engineLabel || 'Studio-KI', durationMs: data.durationMs || 0,
        }, false);
      }
      if (runs > 1) {
        setInfoBanner(`✨ ${runs} Varianten auf diesem Blatt gespeichert! Tipp: Oben auf „⊞ Leuchttisch“ klicken zum Vergleichen.`);
        setTimeout(() => setInfoBanner(null), 5500);
      }
    } catch (e: any) { setErrorMsg(e?.message || 'Fehler beim Malen'); }
    finally { setBusyPaint(false); setBatchStepInfo(null); }
  };

  if (!props.isOpen || !db) return null;

  const isBackdrop = layout === 'backdrop' && !isCompactViewport && !props.forceColumnMode;
  const resTier: EaselResolutionTier = cfg.resolutionTier || '1K';
  const activeEngineSummary =
    cfg.engineMode === 'local'
      ? `Heim-GPU (${cfg.localProtocol === 'comfyui' ? 'ComfyUI' : cfg.localProtocol === 'a1111' ? 'Forge' : 'Lokal'})`
      : cfg.cloudProvider === 'openrouter'
      ? `OpenRouter · ${(cfg.cloudModel || 'FLUX').split('/').pop()}`
      : cfg.cloudProvider === 'openai'
      ? `OpenAI · ${cfg.cloudModel || 'gpt-image-1'}`
      : `Gemini · ${(cfg.cloudModel || '2.5 Flash').replace('gemini-', '').replace('-preview', '')}`;

  const downloadEaselVersionEntry = async (targetVer: EaselVersionEntry) => {
    try {
      let blob: Blob | null = null;
      const srcUrl = targetVer.previewUrl || '';
      if (srcUrl.startsWith('data:')) {
        const commaIdx = srcUrl.indexOf(',');
        const header = srcUrl.slice(0, commaIdx);
        const mimeMatch = header.match(/data:([^;]+)/);
        const mime = mimeMatch ? mimeMatch[1] : (targetVer.mimeType || 'image/png');
        const binStr = atob(srcUrl.slice(commaIdx + 1));
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        blob = new Blob([bytes], { type: mime });
      } else if (srcUrl) {
        try {
          const res = await fetch(srcUrl);
          if (res.ok) blob = await res.blob();
        } catch {}
      }
      if ((!blob || blob.size === 0) && targetVer.mediaId) {
        const vaultRes = await fetch(`/api/vault/media/${encodeURIComponent(targetVer.mediaId)}`);
        if (vaultRes.ok) blob = await vaultRes.blob();
      }
      if (!blob || blob.size === 0) {
        throw new Error('Bilddaten konnten nicht geladen werden.');
      }
      if (blob.type.includes('png')) {
        blob = await injectPngRecipeChunk(blob, {
          generator: 'Matrixel Studio v2.11.24',
          userWish: targetVer.userWish,
          compiledPrompt: targetVer.compiledPrompt,
          negativePrompt: targetVer.negativePrompt,
          styleId: targetVer.styleId,
          aspectRatio: targetVer.aspectRatio,
          seed: targetVer.seed,
          steps: customSteps,
          cfgScale,
          engineLabel: targetVer.engineLabel,
        });
      }
      const filename = `${activeThread?.code || 'Matrixel'}-v${targetVer.version}.png`;
      const savedOnAndroid = await saveImageBlobOnAndroidNative(blob, filename);
      if (savedOnAndroid) {
        setInfoBanner(`✅ Bild v${targetVer.version} in Android-Galerie (Pictures/Matrixel) gespeichert!`);
        setTimeout(() => setInfoBanner(null), 3500);
        return;
      }
      const homeSaved = await saveBlobToMatrixelHome(blob, filename, defaultOsSpeicherortSpeicher.gibOrdner('atelier'));
      if (homeSaved.ok) {
        setInfoBanner(`✅ Gespeichert in ~/Matrixel-Heimat/${homeSaved.relPath}`);
        setTimeout(() => setInfoBanner(null), 3500);
        return;
      }
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setInfoBanner(`✅ Bild v${targetVer.version} (${filename}) gespeichert!`);
      setTimeout(() => setInfoBanner(null), 3500);
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    }
  };

  const studioSettingsDrawerNode = studioSettingsOpen ? (
    <div data-mx-modal="window" className="mx-window p-3 space-y-2.5 text-xs z-20">
      <div className="mx-segment grid grid-cols-2 gap-1 p-1">
        <button
          type="button"
          data-active={cfg.engineMode !== 'local' ? 'true' : undefined}
          onClick={() => patchCfg({ engineMode: 'cloud' })}
          className="mx-btn py-1.5 px-2 text-[11px] font-medium transition-colors"
        >
          ☁️ Cloud-Bild-KI
        </button>
        <button
          type="button"
          data-active={cfg.engineMode === 'local' ? 'true' : undefined}
          onClick={() => patchCfg({ engineMode: 'local', localEnabled: true })}
          className="mx-btn py-1.5 px-2 text-[11px] font-medium transition-colors"
        >
          🏠 Lokale Heim-GPU
        </button>
      </div>

      {cfg.engineMode !== 'local' ? (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1">
            {([
              ['gemini', 'Gemini'],
              ['openrouter', 'OpenRouter'],
              ['openai', 'OpenAI'],
            ] as const).map(([prov, lbl]) => {
              const active = cfg.cloudProvider === prov;
              return (
                <button
                  key={prov}
                  type="button"
                  data-active={active ? 'true' : undefined}
                  onClick={() => {
                    const memKey = 'matrixel.easel.lastModel.' + prov;
                    const remembered = (typeof window !== 'undefined' && window.localStorage.getItem(memKey)) || '';
                    const first = remembered || EASEL_CLOUD_MODEL_PRESETS[prov as EaselCloudProvider]?.[0]?.id || '';
                    if (cfg.cloudProvider && cfg.cloudModel && typeof window !== 'undefined') {
                      window.localStorage.setItem('matrixel.easel.lastModel.' + cfg.cloudProvider, cfg.cloudModel);
                    }
                    patchCfg({ cloudProvider: prov as EaselCloudProvider, cloudModel: first });
                  }}
                  className="mx-choice py-1.5 px-2 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                >
                  <span>{lbl}</span>
                  {active && <Check className="w-3 h-3 shrink-0" />}
                </button>
              );
            })}
          </div>

          <EaselCloudModelPicker
            provider={cfg.cloudProvider}
            value={cfg.cloudModel}
            onChange={(modelId) => {
              if (typeof window !== 'undefined') {
                window.localStorage.setItem('matrixel.easel.lastModel.' + cfg.cloudProvider, modelId);
              }
              patchCfg({ cloudModel: modelId });
            }}
          />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#141518] px-2.5 py-2 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
            Nutzt deinen zentral eingerichteten Bild-Server aus dem Matrixel-Herz ({resolveEffectiveEaselLocalUrl(cfg, props.activeHomeRouteUrl)}).
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <label className="flex flex-col">
              <span className="text-[#5F6368] dark:text-[#9AA0A6]">Schritte (Steps): {customSteps}</span>
              <input type="range" min={4} max={50} value={customSteps}
                onChange={(e) => setCustomSteps(Number(e.target.value))} className="accent-[var(--lumina-accent)]" />
            </label>
            <label className="flex flex-col">
              <span className="text-[#5F6368] dark:text-[#9AA0A6]">CFG-Stärke: {cfgScale}</span>
              <input type="range" min={1} max={15} step={0.5} value={cfgScale}
                onChange={(e) => setCfgScale(Number(e.target.value))} className="accent-[var(--lumina-accent)]" />
            </label>
          </div>
        </div>
      )}

      {/* Einheitlicher Sprung ins Matrixel-Herz (wie in der Werkbank!) */}
      <div className="pt-1.5 border-t border-black/8 dark:border-white/8">
        <button
          type="button"
          onClick={() => {
            setStudioSettingsOpen(false);
            props.onOpenLocalSettings();
          }}
          className="w-full py-1.5 px-2 rounded-xl flex items-center gap-2 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6"
        >
          <Cpu className="w-4 h-4 shrink-0" />
          <span>Anbieter & Heim-Server in Einstellungen verwalten…</span>
        </button>
      </div>
    </div>
  ) : null;

  const headerNode = (
    <>
      <EaselPortfolioHeaderBar
        layout={layout}
        isCompactViewport={isCompactViewport}
        onChangeLayout={(l) => patchCfg({ workspaceLayout: l })}
        settingsOpen={studioSettingsOpen}
        onToggleSettings={() => setStudioSettingsOpen((v) => !v)}
        activeEngineSummary={activeEngineSummary}
        studioSettingsDrawer={studioSettingsDrawerNode}
        portfolios={db.portfolios}
        activePortfolioId={db.activePortfolioId}
        onSelectPortfolio={(id) => {
          const firstTh = db.threads.find((t) => t.portfolioId === id)?.id || null;
          void persistDb({ ...db, activePortfolioId: id, activeThreadId: firstTh });
        }}
        onCreatePortfolio={() => {
          const name = window.prompt('Name der neuen Mappe:');
          if (!name?.trim()) return;
          const id = `pf-${Date.now()}`;
          void persistDb({
            ...db,
            portfolios: [...db.portfolios, { id, name: name.trim(), icon: '🎨', createdAt: Date.now(), updatedAt: Date.now() }],
            activePortfolioId: id,
            activeThreadId: null,
          });
        }}
        threads={activeThreads}
        activeThread={activeThread}
        currentVersion={currentVersion}
        onSelectThread={(id) => void persistDb({ ...db, activeThreadId: id })}
        onNewThread={() => {
          void persistDb({ ...db, activeThreadId: null });
          setContinueCurrent(false);
        }}
        onSelectVersion={(ver) => {
          if (!activeThread) return;
          void persistDb({
            ...db,
            threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, activeVersion: ver } : t)),
          });
        }}
        onToggleLockSeed={() => {
          if (!activeThread || !currentVersion) return;
          const nextSeed = activeThread.lockedSeed !== null ? null : currentVersion.seed;
          void persistDb({
            ...db,
            threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, lockedSeed: nextSeed } : t)),
          });
        }}
        onDeleteSingleVersion={() => {
          if (!activeThread || !currentVersion) return;
          const rem = activeThread.versions.filter((v) => v.version !== currentVersion.version);
          const nextActive = rem[rem.length - 1]?.version || 1;
          void persistDb({
            ...db,
            threads: db.threads.map((t) =>
              t.id === activeThread.id ? { ...t, versions: rem, activeVersion: nextActive } : t
            ),
          });
        }}
        onDeleteWholeThread={(tid) => {
          const targetId = tid || activeThread?.id;
          if (!targetId) return;
          const rem = db.threads.filter((t) => t.id !== targetId);
          const nextTh = rem.find((t) => t.portfolioId === db.activePortfolioId)?.id || null;
          void persistDb({ ...db, threads: rem, activeThreadId: nextTh });
        }}
        onUploadPhoto={(f) => void handleUploadFile(f)}
        onOpenSketchPad={() => setSketchOpen(true)}
        onExportStoryboard={async () => {
          setSbProgress(1);
          setSbDone(null);
          try {
            const pfName = db.portfolios.find((p) => p.id === db.activePortfolioId)?.name || 'Atelier';
            const res = await exportPortfolioStoryboardVideo(activeThreads, pfName, (pct) => setSbProgress(pct));
            setSbDone(res.filename);
          } catch (e: unknown) {
            setErrorMsg(e instanceof Error ? e.message : 'Storyboard-Export fehlgeschlagen.');
          } finally {
            setSbProgress(null);
          }
        }}
        storyboardProgress={sbProgress}
        storyboardDoneBanner={sbDone}
        onAnalyzeImage={async () => {
          if (!currentVersion) return;
          setXrayText('🔍 Analysiere Bildkomposition, Stil & Licht…');
          try {
            const text = await analyzeImageUniversal(currentVersion.mediaId, currentVersion.previewUrl);
            setXrayText(text);
          } catch { setXrayText('Analyse fehlgeschlagen.'); }
        }}
        lightboxOpen={lightboxOpen}
        onToggleLightbox={() => setLightboxOpen((prev) => !prev)}
        onDownloadCurrent={async () => {
          if (!currentVersion) return;
          await downloadEaselVersionEntry(currentVersion);
        }}
        onSendToChat={() => {
          if (!currentVersion || !activeThread) return;
          props.onSendImageToChat({
            mediaId: currentVersion.mediaId,
            previewUrl: currentVersion.previewUrl,
            mimeType: currentVersion.mimeType,
            title: activeThread.title,
            engineLabel: currentVersion.engineLabel,
          });
        }}
        onClose={props.onClose}
      />
    </>
  );

  const stepVersionBy = (delta: -1 | 1) => {
    if (!activeThread || !currentVersion) return;
    const idx = activeThread.versions.findIndex((v) => v.version === currentVersion.version);
    const target = activeThread.versions[idx + delta];
    if (!target) return;
    const nextVersionNumber: number = target.version;
    void persistDb({
      ...db,
      threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, activeVersion: nextVersionNumber } : t)),
    });
  };
  const activeVerIdx = activeThread && currentVersion ? activeThread.versions.findIndex((v) => v.version === currentVersion.version) : -1;
  const canStepUndo = activeVerIdx > 0;
  const canStepRedo = activeThread ? activeVerIdx >= 0 && activeVerIdx < activeThread.versions.length - 1 : false;

  const stageNode = lightboxOpen && activeThread && currentVersion ? (
    <EaselLightboxGrid
      thread={activeThread}
      currentVersionNumber={currentVersion.version}
      onSelectVersion={(ver) => {
        void persistDb({
          ...db,
          threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, activeVersion: ver } : t)),
        });
      }}
      onDownloadVersion={downloadEaselVersionEntry}
      onDeleteVersions={(versToDelete: number[]) => {
        const rem = activeThread.versions.filter((v) => !versToDelete.includes(v.version));
        const nextActive = rem.some((v) => v.version === currentVersion.version)
          ? currentVersion.version
          : rem[rem.length - 1]?.version || 1;
        void persistDb({
          ...db,
          threads: db.threads.map((t) =>
            t.id === activeThread.id ? { ...t, versions: rem, activeVersion: nextActive } : t
          ),
        });
      }}
      onClose={() => setLightboxOpen(false)}
    />
  ) : (
    <EaselCanvasStage
      uiMode={uiMode}
      isBackdropTheater={isBackdrop}
      currentVersion={currentVersion}
      previousVersion={previousVersion}
      canStepUndo={canStepUndo}
      canStepRedo={canStepRedo}
      onStepUndo={() => stepVersionBy(-1)}
      onStepRedo={() => stepVersionBy(1)}
      onSaveDerivedVersion={async ({ base64, mimeType, label, aspectRatio: ar }) => {
        const up = await importBase64ToVault(base64, mimeType);
        await appendVersionToActiveOrNewThread({
          userWish: label, compiledPrompt: currentVersion?.compiledPrompt || '', styleId,
          aspectRatio: ar || currentVersion?.aspectRatio || aspectRatio, quality,
          seed: currentVersion?.seed || 0, mediaId: up.mediaId, previewUrl: up.previewUrl,
          mimeType, width: up.width, height: up.height, engineLabel: 'Studio-Bearbeitung', durationMs: 0,
        });
      }}
      onTriggerOutpaint={handleGenerate}
      onMaskChange={(hm, exp) => { setHasMask(hm); maskExporterRef.current = exp; }}
    />
  );

  const controlsNode = (
    <div className="space-y-3">
      {infoBanner && <div className="rounded-xl bg-[var(--lumina-accent-soft)]/55 border border-[var(--lumina-accent)]/40 px-3 py-2 text-xs text-[var(--lumina-accent-text)] font-medium">{infoBanner}</div>}
      {errorMsg && <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">{errorMsg}</div>}

      {/* Wunsch-Eingabe */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-gray-800 dark:text-gray-200">
            {hasMask ? '🖌️ Was soll an der markierten Stelle passieren?' : '✨ Dein Bildwunsch'}
          </span>
          <div className="flex items-center gap-2">
            {wish.length > 0 && (
              <button
                type="button"
                onClick={() => setWish('')}
                className="px-2 py-0.5 rounded-md bg-gray-200/80 dark:bg-gray-800 hover:bg-rose-500/20 text-gray-600 dark:text-gray-300 hover:text-rose-500 text-[11px] font-semibold transition"
                title="Prompt-Eingabefeld leeren"
              >
                ✕ Leeren
              </button>
            )}
            <button type="button" disabled={busyEnhance || !wish.trim()} onClick={async () => {
              setBusyEnhance(true);
              try {
                const nextPrompt = await enhancePromptUniversal(wish);
                if (nextPrompt) setWish(nextPrompt);
              } finally { setBusyEnhance(false); }
            }} className="text-[11px] font-semibold text-[var(--lumina-accent-text)] flex items-center gap-1 disabled:opacity-40">
              <Wand2 className="w-3 h-3" /> {busyEnhance ? 'Veredle…' : 'KI-Drehbuch'}
            </button>
          </div>
        </div>

        <div className="relative">
          <textarea
            rows={3}
            value={wish}
            onChange={(e) => setWish(e.target.value)}
            placeholder="Beschreibe auf Deutsch, was du sehen oder am aktuellen Bild verändern möchtest…"
            style={{ backgroundColor: 'var(--mx-input-bg, var(--mx-card-bg))', color: 'var(--mx-input-fg, var(--mx-card-fg))' }}
            className="mx-input w-full rounded-xl border border-[var(--mx-input-border)] pl-3 pr-8 py-2 text-xs outline-none"
          />
          {wish.length > 0 && (
            <button
              type="button"
              onClick={() => setWish('')}
              title="Prompt schnell leeren"
              aria-label="Prompt schnell leeren"
              className="absolute top-2 right-2 w-6 h-6 rounded-lg flex items-center justify-center opacity-60 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-opacity"
            >
              ✕
            </button>
          )}
        </div>

        {currentVersion && (
          <label className="flex items-center gap-2 text-xs opacity-85 cursor-pointer select-none">
            <input type="checkbox" checked={continueCurrent} onChange={(e) => setContinueCurrent(e.target.checked)} className="rounded accent-[var(--lumina-accent)]" />
            <span>🔄 Am sichtbaren Bild weiterarbeiten (statt komplett neu zu beginnen)</span>
          </label>
        )}
      </div>

      {/* Haupt-Zauber-Knopf direkt griffbereit! */}
      <button type="button" disabled={busyPaint} onClick={() => void handleGenerate()}
        className="easel-magic-btn w-full py-2.5 rounded-xl font-bold text-sm shadow-lg hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-2 transition">
        <Sparkles className="w-4 h-4" />
        {busyPaint ? (batchStepInfo ? `Atelier malt Serie (${batchStepInfo})…` : 'Atelier malt dein Werk…') : batchCount > 1 ? `${batchCount}× Varianten in Serie malen` : currentVersion && continueCurrent ? 'Änderung ins Bild malen' : 'Kunstwerk erschaffen'}
      </button>

      {/* Format + Auflösung (1K/2K/4K) + Varianten sichtbar beisammen */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {(['1:1', '16:9', '9:16', '4:3', '3:4', '21:9', '2:3'] as EaselAspectRatio[]).map((ar) => (
            <button
              key={ar}
              type="button"
              data-active={aspectRatio === ar ? 'true' : undefined}
              onClick={() => setAspectRatio(ar)}
              className={`mx-btn px-2 py-1 text-[11px] font-semibold ${
                aspectRatio === ar ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]' : ''
              }`}
            >
              {ar}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="mx-segment inline-flex items-center gap-0.5 p-0.5 font-semibold" title="Auflösung wählen">
            {(['1K', '2K', '4K'] as EaselResolutionTier[]).map((tr) => (
              <button
                key={tr}
                type="button"
                data-active={resTier === tr ? 'true' : undefined}
                onClick={() => patchCfg({ resolutionTier: tr })}
                className={`mx-btn px-2 py-0.5 font-bold transition ${
                  resTier === tr ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]' : ''
                }`}
              >
                {tr}
              </button>
            ))}
          </div>

          <div className="mx-segment inline-flex items-center gap-0.5 p-0.5 font-semibold" title="Anzahl Varianten pro Durchgang">
            {([1, 2, 4, 8, 10] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                data-active={batchCount === cnt ? 'true' : undefined}
                onClick={() => setBatchCount(cnt)}
                className={`mx-btn px-1.5 py-0.5 transition ${
                  batchCount === cnt ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] font-bold' : ''
                }`}
              >
                {cnt}×
              </button>
            ))}
          </div>

          <div className="mx-segment inline-flex items-center gap-0.5 p-0.5 font-semibold">
            <button
              type="button"
              data-active={quality === 'draft' ? 'true' : undefined}
              onClick={() => setQuality('draft')}
              className={`mx-btn px-2 py-0.5 ${
                quality === 'draft' ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] font-bold' : ''
              }`}
            >
              ⚡ Entwurf
            </button>
            <button
              type="button"
              data-active={quality === 'masterpiece' ? 'true' : undefined}
              onClick={() => setQuality('masterpiece')}
              className={`mx-btn px-2 py-0.5 ${
                quality === 'masterpiece' ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] font-bold' : ''
              }`}
            >
              💎 Meister
            </button>
          </div>
        </div>
      </div>

      {/* 30+ Stil-Rezepte */}
      <div className="space-y-1.5">
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {EASEL_STYLE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              data-active={catId === c.id ? 'true' : undefined}
              onClick={() => setCatId(c.id)}
              className={`mx-btn px-2 py-1 text-[11px] font-semibold shrink-0 ${
                catId === c.id ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]' : ''
              }`}
            >
              {c.icon} {c.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
          {visibleStyles.map((st) => (
            <button
              key={st.id}
              type="button"
              data-active={styleId === st.id ? 'true' : undefined}
              onClick={() => setStyleId(st.id)}
              className={`mx-choice text-left px-2.5 py-1.5 rounded-xl border text-[11px] transition truncate ${
                styleId === st.id
                  ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 font-bold text-[var(--lumina-accent-text)]'
                  : 'border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/60 text-gray-700 dark:text-gray-300'
              }`}
            >
              {st.icon} {st.name}
            </button>
          ))}
        </div>
      </div>

      {/* 3-Rollen Figuren-, Stil- & Skizzen-Tresor */}
      <EaselReferenceDrawer
        cards={db.referenceCards}
        selectedIds={selectedRefIds}
        onToggleSelect={(id) => setSelectedRefIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
        onAddCard={async ({ name, roleKind, traitsPrompt, file, useCurrentCanvas }) => {
          let mediaId: string | undefined, previewUrl: string | undefined;
          if (file) {
            const clean = await sanitizeImageFileToBase64(file, true);
            const up = await importBase64ToVault(clean.base64, clean.mimeType);
            mediaId = up.mediaId; previewUrl = up.previewUrl;
          } else if (useCurrentCanvas && currentVersion) {
            mediaId = currentVersion.mediaId; previewUrl = currentVersion.previewUrl;
          }
          const nc: EaselReferenceCard = { id: `ref-${Date.now()}`, name, roleKind, traitsPrompt, mediaId, previewUrl, createdAt: Date.now() };
          await persistDb({ ...db, referenceCards: [...db.referenceCards, nc] });
          setSelectedRefIds((p) => [...p, nc.id]);
        }}
        onDeleteCard={(id) => {
          setSelectedRefIds((p) => p.filter((x) => x !== id));
          void persistDb({ ...db, referenceCards: db.referenceCards.filter((c) => c.id !== id) });
        }}
        hasActiveImage={Boolean(currentVersion)}
      />

      {/* Zuklappbare Kreativ-Schublade: Kamera, Licht, Schildtext & Ausschluss */}
      <EaselProControlsSection
        focalLength={focalLength} setFocalLength={setFocalLength}
        aperture={aperture} setAperture={setAperture}
        filmStock={filmStock} setFilmStock={setFilmStock}
        lightingId={lightingId} setLightingId={setLightingId}
        cameraId={cameraId} setCameraId={setCameraId}
        denoiseStrength={denoiseStrength} setDenoiseStrength={setDenoiseStrength}
        manualSeed={manualSeed} setManualSeed={setManualSeed}
        negativePrompt={negativePrompt} setNegativePrompt={setNegativePrompt}
        exactTextInImage={exactTextInImage} setExactTextInImage={setExactTextInImage}
        inSceneMaterial={inSceneMaterial} setInSceneMaterial={setInSceneMaterial}
        customStyles={db.customStyles}
        onExportPresetsJson={() => {
          const blob = new Blob([JSON.stringify({ matrixelEaselPresets: db.customStyles }, null, 2)], { type: 'application/json' });
          const u = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = u; a.download = 'matrixel-atelier-stile.json'; a.click();
        }}
        onImportPresetsJson={async (file) => {
          try {
            const j = JSON.parse(await file.text());
            const arr: EaselStyleRecipe[] = Array.isArray(j?.matrixelEaselPresets) ? j.matrixelEaselPresets : [];
            if (arr.length) await persistDb({ ...db, customStyles: [...db.customStyles, ...arr] });
          } catch { setErrorMsg('JSON-Stilpaket ungültig.'); }
        }}
      />

      <RomanasAtelierPlakette />
    </div>
  );

  const startPanelResize = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const limitMax = Math.max(340, Math.min(760, (window.innerWidth || 1280) - 320));
    const cssNow = parseInt(document.documentElement.style.getPropertyValue('--mx-easel-rail-w'), 10);
    const startW = Number.isFinite(cssNow) && cssNow >= 300 ? cssNow : effectiveRailWidthPx;
    let latestW = startW;
    document.body.style.userSelect = 'none';
    const onMove = (ev: PointerEvent) => {
      latestW = Math.max(320, Math.min(limitMax, Math.round(startW + (startX - ev.clientX))));
      document.documentElement.style.setProperty('--mx-easel-rail-w', `${latestW}px`);
    };
    const onUp = () => {
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      patchCfg({ panelWidthPx: latestW });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <>
      {isBackdrop ? (
        /* 🖥️ GROSS-BÜHNEN-MODUS: Bild riesig links + Regiepult rechts (mit Touch-Ziehgriff!) */
        <aside
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes(MATRIXEL_FILE_DND_MIME)) {
              try {
                const parsed = JSON.parse(e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME)) as { relPath?: string };
                if (parsed?.relPath) {
                  void defaultFileManagerClient.readAsBrowserFile(parsed.relPath, false).then((r) => {
                    if (r.ok && r.file) void handleUploadFile(r.file);
                  });
                }
              } catch {}
              return;
            }
            const f = e.dataTransfer.files?.[0];
            if (f) void handleUploadFile(f);
          }}
          className="easel-theme-scope absolute inset-0 z-10 flex overflow-hidden"
        >
          <div className="flex-1 min-w-0 flex flex-col p-3 gap-2 overflow-hidden">
            {stageNode}
          </div>
          <div
            style={{ width: 'var(--mx-easel-rail-w, 390px)' }}
            data-mx-panel="right"
            className="relative easel-control-rail shrink-0 border-l border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 p-3 overflow-y-auto space-y-3"
          >
            <div
              role="separator"
              aria-orientation="vertical"
              title="Ziehen zum Verbreitern/Verkleinern"
              onPointerDown={startPanelResize}
              className="absolute top-0 left-0 z-30 h-full w-3 touch-none cursor-col-resize hover:bg-[var(--lumina-accent)]/35 active:bg-[var(--lumina-accent)]/55"
            />
            {headerNode}
            {controlsNode}
          </div>
        </aside>
      ) : (
        /* 📐 KOMPAKT- / SPALTEN-MODUS (auf Handy < 768px automatisch volle Breite mit kleiner Leinwand oben!) */
        <aside
          style={isCompactViewport ? undefined : { width: 'var(--mx-easel-rail-w, 390px)' }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes(MATRIXEL_FILE_DND_MIME)) {
              try {
                const parsed = JSON.parse(e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME)) as { relPath?: string };
                if (parsed?.relPath) {
                  void defaultFileManagerClient.readAsBrowserFile(parsed.relPath, false).then((r) => {
                    if (r.ok && r.file) void handleUploadFile(r.file);
                  });
                }
              } catch {}
              return;
            }
            const f = e.dataTransfer.files?.[0];
            if (f) void handleUploadFile(f);
          }}
          data-mx-panel="right"
          className={`relative easel-theme-scope easel-control-rail shrink-0 border-l border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 h-full overflow-y-auto p-3 space-y-3 ${
            isCompactViewport ? 'w-full' : ''
          }`}
        >
          {!isCompactViewport && (
            <div
              role="separator"
              aria-orientation="vertical"
              title="Ziehen zum Verbreitern/Verkleinern"
              onPointerDown={startPanelResize}
              className="absolute top-0 left-0 z-30 h-full w-3 touch-none cursor-col-resize hover:bg-[var(--lumina-accent)]/35 active:bg-[var(--lumina-accent)]/55"
            />
          )}
          {headerNode}
          {stageNode}
          {controlsNode}
        </aside>
      )}

      {sketchOpen && (
        <EaselSketchPadModal
          onClose={() => setSketchOpen(false)}
          onUseSketch={async (dataUrl, mode) => {
            setSketchOpen(false);
            const cleanB64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
            const up = await importBase64ToVault(cleanB64, 'image/png');
            if (mode === 'reference') {
              const nc: EaselReferenceCard = { id: `ref-${Date.now()}`, name: 'Skizze', roleKind: 'structure', traitsPrompt: 'rough composition layout', mediaId: up.mediaId, previewUrl: up.previewUrl, createdAt: Date.now() };
              await persistDb({ ...db, referenceCards: [...db.referenceCards, nc] });
              setSelectedRefIds((p) => [...p, nc.id]);
            } else {
              await appendVersionToActiveOrNewThread({
                userWish: 'Eigene Skizze', compiledPrompt: '', styleId, aspectRatio: '1:1', quality: 'draft',
                seed: 0, mediaId: up.mediaId, previewUrl: up.previewUrl, mimeType: 'image/png', width: up.width, height: up.height,
                engineLabel: 'Skizzen-Block', durationMs: 0,
              }, true);
              setContinueCurrent(true);
            }
          }}
        />
      )}

      {xrayText && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/65 p-4">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm">🔍 Foto-Röntgenblick (Stil- & Bildanalyse)</h4>
              <button onClick={() => setXrayText(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs whitespace-pre-wrap text-gray-700 dark:text-gray-200 max-h-72 overflow-y-auto">{xrayText}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setWish(xrayText); setXrayText(null); }}
                className="px-3 py-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] text-xs font-semibold">Ins Wunschfeld übernehmen</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
