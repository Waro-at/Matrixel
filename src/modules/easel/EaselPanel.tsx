import {
  analyzeImageUniversal,
  enhancePromptUniversal,
  generateEaselArtworkUniversal,
  importMediaUniversal,
  testLocalEaselServerUniversal,
} from './easelRuntimeClient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Wand2, X } from 'lucide-react';
import { EaselCanvasStage, type MaskExportBundle } from './EaselCanvasStage';
import { EaselPortfolioHeaderBar } from './EaselPortfolioHeaderBar';
import { EaselProControlsSection } from './EaselProControlsSection';
import { EaselReferenceDrawer } from './EaselReferenceDrawer';
import { EaselSketchPadModal } from './EaselSketchPadModal';
import {
  BUILTIN_EASEL_STYLES,
  EASEL_CAMERA_MODIFIERS,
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
  const [batchCount, setBatchCount] = useState<1 | 2 | 4>(1);
  const [negativePrompt, setNegativePrompt] = useState('');
  const [exactTextInImage, setExactTextInImage] = useState('');
  const [inSceneMaterial, setInSceneMaterial] = useState('');

  // Status & Modals
  const [busyPaint, setBusyPaint] = useState(false);
  const [busyEnhance, setBusyEnhance] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<string | null>(null);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [xrayText, setXrayText] = useState<string | null>(null);
  const [sbProgress, setSbProgress] = useState<number | null>(null);
  const [sbDone, setSbDone] = useState<string | null>(null);

  const maskExporterRef = useRef<(() => Promise<MaskExportBundle | null>) | null>(null);
  const [hasMask, setHasMask] = useState(false);

  const uiMode: EaselUiExperienceMode = cfg.uiMode || 'simple';
  const layout: EaselWorkspaceLayout = cfg.workspaceLayout || 'backdrop';

  const patchCfg = (p: Partial<EaselEngineConfig>) => {
    const next = saveEaselEngineConfig(p);
    setCfg(next);
    if (p.workspaceLayout) {
      window.dispatchEvent(new CustomEvent('matrixel:easel-layout', { detail: p.workspaceLayout }));
    }
  };

  useEffect(() => {
    void loadEaselDb().then(setDb);
    return subscribeEaselConfigChange(setCfg);
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('matrixel:easel-layout', { detail: props.isOpen ? layout : 'closed' }));
  }, [props.isOpen, layout]);

  const persistDb = async (next: EaselDatabase) => {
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
    if (!db) return;
    const now = Date.now();
    if (!forceNew && activeThread) {
      const nextVer = (activeThread.versions[activeThread.versions.length - 1]?.version || 0) + 1;
      const vEntry: EaselVersionEntry = { ...entry, version: nextVer, id: `ver-${now}-${nextVer}`, createdAt: now };
      const nextThreads = db.threads.map((t) =>
        t.id === activeThread.id ? { ...t, versions: [...t.versions, vEntry], activeVersion: nextVer, updatedAt: now } : t
      );
      await persistDb({ ...db, threads: nextThreads });
    } else {
      const code = `IMG-${String(db.threads.length + 1).padStart(4, '0')}`;
      const vEntry: EaselVersionEntry = { ...entry, version: 1, id: `ver-${now}-1`, createdAt: now };
      const nThread: EaselArtworkThread = {
        id: `th-${now}`, code, portfolioId: db.activePortfolioId,
        title: entry.userWish.slice(0, 48) || 'Neues Kunstwerk',
        lockedSeed: null, versions: [vEntry], activeVersion: 1, createdAt: now, updatedAt: now,
      };
      await persistDb({ ...db, threads: [nThread, ...db.threads], activeThreadId: nThread.id });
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
      const clean = await sanitizeImageFileToBase64(file, cfg.stripExifBeforeUpload !== false);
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
      const runs = uiMode === 'pro' && !overrideOutpaint ? batchCount : 1;

      for (let r = 0; r < runs; r++) {
        const baseSeed = activeThread?.lockedSeed ?? (manualSeed ? Number(manualSeed) : undefined);
        const seedForRun = typeof baseSeed === 'number' ? baseSeed + r : undefined;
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
        }, !continueCurrent && !overrideOutpaint && r > 0);
      }
    } catch (e: any) { setErrorMsg(e?.message || 'Fehler beim Malen'); }
    finally { setBusyPaint(false); }
  };

  if (!props.isOpen || !db) return null;

  const isBackdrop = layout === 'backdrop';

  const headerNode = (
    <EaselPortfolioHeaderBar
      uiMode={uiMode}
      onChangeUiMode={(m) => patchCfg({ uiMode: m })}
      layout={layout}
      onChangeLayout={(l) => patchCfg({ workspaceLayout: l })}
      portfolios={db.portfolios}
      activePortfolioId={db.activePortfolioId}
      onSelectPortfolio={(pid) => {
        const first = db.threads.find((t) => t.portfolioId === pid) || null;
        void persistDb({ ...db, activePortfolioId: pid, activeThreadId: first?.id || null });
      }}
      onCreatePortfolio={() => {
        const nm = window.prompt('Name der neuen Kunst-Mappe:');
        if (!nm?.trim()) return;
        const id = `pf-${Date.now()}`;
        void persistDb({ ...db, portfolios: [...db.portfolios, { id, name: nm.trim(), icon: '🎨', createdAt: Date.now(), updatedAt: Date.now() }], activePortfolioId: id, activeThreadId: null });
      }}
      threads={activeThreads}
      activeThread={activeThread}
      currentVersion={currentVersion}
      onSelectThread={(tid) => void persistDb({ ...db, activeThreadId: tid })}
      onNewThread={() => {
        setWish(''); setContinueCurrent(false);
        void persistDb({ ...db, activeThreadId: null });
      }}
      onSelectVersion={(ver) => {
        if (!activeThread) return;
        void persistDb({ ...db, threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, activeVersion: ver } : t)) });
      }}
      onToggleLockSeed={() => {
        if (!activeThread || !currentVersion) return;
        const nextSeed = activeThread.lockedSeed !== null ? null : currentVersion.seed;
        void persistDb({ ...db, threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, lockedSeed: nextSeed } : t)) });
      }}
      onDeleteSingleVersion={() => {
        if (!activeThread || !currentVersion || activeThread.versions.length <= 1) return;
        const rem = activeThread.versions.filter((v) => v.version !== currentVersion.version);
        const nextAct = rem[rem.length - 1].version;
        void persistDb({ ...db, threads: db.threads.map((t) => (t.id === activeThread.id ? { ...t, versions: rem, activeVersion: nextAct } : t)) });
      }}
      onDeleteWholeThread={(tid) => {
        const target = tid || activeThread?.id;
        if (!target) return;
        const rem = db.threads.filter((t) => t.id !== target);
        const nextAct = db.activeThreadId === target ? (rem.find((t) => t.portfolioId === db.activePortfolioId)?.id || null) : db.activeThreadId;
        void persistDb({ ...db, threads: rem, activeThreadId: nextAct });
      }}
      onUploadPhoto={handleUploadFile}
      onOpenSketchPad={() => setSketchOpen(true)}
      onExportStoryboard={async () => {
        setSbProgress(1); setSbDone(null);
        try {
          const pf = db.portfolios.find((p) => p.id === db.activePortfolioId);
          const out = await exportPortfolioStoryboardVideo(activeThreads, pf?.name || 'Atelier', setSbProgress, {
            secondsPerSlide: cfg.storyboardSecondsPerSlide || 3.5,
            resolution: cfg.storyboardResolution || '1080p',
            showSubtitles: cfg.storyboardSubtitles !== false,
          });
          setSbDone(out.filename);
          setTimeout(() => setSbDone(null), 8000);
        } catch (e: any) { setErrorMsg(e?.message || 'Film-Export fehlgeschlagen'); }
        finally { setSbProgress(null); }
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
      onDownloadCurrent={async () => {
        if (!currentVersion) return;
        const res = await fetch(currentVersion.previewUrl);
        let blob = await res.blob();
        if (cfg.embedRecipeInPng !== false && blob.type.includes('png')) {
          blob = await injectPngRecipeChunk(blob, {
            generator: 'Matrixel Studio v2.10', userWish: currentVersion.userWish,
            compiledPrompt: currentVersion.compiledPrompt, negativePrompt: currentVersion.negativePrompt,
            styleId: currentVersion.styleId, aspectRatio: currentVersion.aspectRatio,
            seed: currentVersion.seed, steps: customSteps, cfgScale, engineLabel: currentVersion.engineLabel,
          });
        }
        const u = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = u; a.download = `${activeThread?.code || 'Matrixel'}-v${currentVersion.version}.png`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 3000);
      }}
      onSendToChat={() => {
        if (!currentVersion) return;
        props.onSendImageToChat({
          mediaId: currentVersion.mediaId, previewUrl: currentVersion.previewUrl,
          mimeType: currentVersion.mimeType, title: currentVersion.userWish, engineLabel: currentVersion.engineLabel,
        });
      }}
      onClose={props.onClose}
    />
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

  const stageNode = (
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
      {infoBanner && <div className="rounded-xl bg-blue-500/15 border border-blue-500/40 px-3 py-2 text-xs text-blue-700 dark:text-blue-200">{infoBanner}</div>}
      {errorMsg && <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">{errorMsg}</div>}

      {/* Wunsch-Eingabe */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-gray-800 dark:text-gray-200">
            {hasMask ? '🖌️ Was soll an der markierten Stelle passieren?' : '✨ Dein Bildwunsch'}
          </span>
          <button type="button" disabled={busyEnhance || !wish.trim()} onClick={async () => {
            setBusyEnhance(true);
            try {
              const nextPrompt = await enhancePromptUniversal(wish);
              if (nextPrompt) setWish(nextPrompt);
            } finally { setBusyEnhance(false); }
          }} className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 flex items-center gap-1 disabled:opacity-40">
            <Wand2 className="w-3 h-3" /> {busyEnhance ? 'Veredle…' : 'KI-Drehbuch'}
          </button>
        </div>

        <textarea rows={3} value={wish} onChange={(e) => setWish(e.target.value)}
          placeholder="Beschreibe auf Deutsch, was du sehen oder am aktuellen Bild verändern möchtest…"
          className="w-full rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-2 text-xs text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none" />

        {currentVersion && (
          <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none">
            <input type="checkbox" checked={continueCurrent} onChange={(e) => setContinueCurrent(e.target.checked)} className="rounded accent-blue-600" />
            <span>🔄 Am sichtbaren Bild weiterarbeiten (statt komplett neu zu beginnen)</span>
          </label>
        )}
      </div>

      {/* Haupt-Zauber-Knopf direkt griffbereit! */}
      <button type="button" disabled={busyPaint} onClick={() => void handleGenerate()}
        className="easel-magic-btn w-full py-2.5 rounded-xl font-bold text-sm shadow-lg hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-2 transition">
        <Sparkles className="w-4 h-4" />
        {busyPaint ? 'Atelier malt dein Werk…' : uiMode === 'pro' && batchCount > 1 ? `${batchCount}× Varianten malen` : currentVersion && continueCurrent ? 'Änderung ins Bild malen' : 'Kunstwerk erschaffen'}
      </button>

      {/* 1-Tipp Bild-KI Schnellwahl (Cloud unterwegs & Heim-GPU per IP) */}
      <div className="flex items-center gap-1 flex-wrap text-[11px]">
        <span className="text-gray-500 dark:text-gray-400 font-medium mr-0.5">Motor:</span>
        {([
          { id: 'gemini', label: '☁️ Gemini', defaultModel: 'gemini-2.5-flash-image' },
          { id: 'openrouter', label: '🌐 OpenRouter', defaultModel: 'black-forest-labs/flux.2-pro' },
          { id: 'openai', label: '🤖 OpenAI', defaultModel: 'gpt-image-1' },
        ] as const).map((item) => {
          const active = cfg.engineMode !== 'local' && cfg.cloudProvider === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                patchCfg({
                  engineMode: 'cloud',
                  cloudProvider: item.id,
                  cloudModel: cfg.cloudProvider === item.id ? cfg.cloudModel : item.defaultModel,
                })
              }
              className={`px-2 py-0.5 rounded-lg border transition ${
                active
                  ? 'border-blue-500 bg-blue-500/15 font-bold text-blue-700 dark:text-blue-200'
                  : 'border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 text-gray-600 dark:text-gray-300'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => patchCfg({ engineMode: 'local', localEnabled: true, uiMode: 'pro' })}
          className={`px-2 py-0.5 rounded-lg border transition ${
            cfg.engineMode === 'local'
              ? 'border-emerald-500 bg-emerald-500/15 font-bold text-emerald-700 dark:text-emerald-200'
              : 'border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 text-gray-600 dark:text-gray-300'
          }`}
          title="Lokalen Bild-Server am Heim-PC (oder per Heim-/VPN-IP) nutzen"
        >
          🏠 Heim-GPU
        </button>
      </div>

      {/* Format & Qualitäts-Wahl */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-1">
          {(['1:1', '16:9', '9:16', '4:3', '3:4', ...(uiMode === 'pro' ? (['21:9', '2:3'] as EaselAspectRatio[]) : [])] as EaselAspectRatio[]).map((ar) => (
            <button key={ar} type="button" onClick={() => setAspectRatio(ar)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${aspectRatio === ar ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>
              {ar}
            </button>
          ))}
          <div className="ml-auto inline-flex rounded-lg bg-gray-100 dark:bg-gray-800 p-0.5 text-[11px] font-semibold">
            <button type="button" onClick={() => setQuality('draft')} className={`px-2 py-0.5 rounded-md ${quality === 'draft' ? 'bg-white dark:bg-gray-700 shadow' : ''}`}>⚡ Entwurf</button>
            <button type="button" onClick={() => setQuality('masterpiece')} className={`px-2 py-0.5 rounded-md ${quality === 'masterpiece' ? 'bg-amber-500 text-slate-950 font-bold' : ''}`}>💎 Meisterwerk</button>
          </div>
        </div>
      </div>

      {/* 30+ Stil-Rezepte */}
      <div className="space-y-1.5">
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {EASEL_STYLE_CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => setCatId(c.id)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${catId === c.id ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>
              {c.icon} {c.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
          {visibleStyles.map((st) => (
            <button key={st.id} type="button" onClick={() => setStyleId(st.id)}
              className={`text-left px-2.5 py-1.5 rounded-xl border text-[11px] transition truncate ${
                styleId === st.id ? 'border-blue-500 bg-blue-500/15 font-bold text-blue-700 dark:text-blue-200' : 'border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/60 text-gray-700 dark:text-gray-300'
              }`}>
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
            const clean = await sanitizeImageFileToBase64(file, cfg.stripExifBeforeUpload !== false);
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

      {/* Studio-Profi-Labor (nur wenn 🎛️ Profi gewählt ist!) */}
      {uiMode === 'pro' && (
        <EaselProControlsSection
          engineCfg={cfg}
          patchCfg={patchCfg}
          focalLength={focalLength} setFocalLength={setFocalLength}
          aperture={aperture} setAperture={setAperture}
          filmStock={filmStock} setFilmStock={setFilmStock}
          lightingId={lightingId} setLightingId={setLightingId}
          cameraId={cameraId} setCameraId={setCameraId}
          denoiseStrength={denoiseStrength} setDenoiseStrength={setDenoiseStrength}
          cfgScale={cfgScale} setCfgScale={setCfgScale}
          customSteps={customSteps} setCustomSteps={setCustomSteps}
          manualSeed={manualSeed} setManualSeed={setManualSeed}
          batchCount={batchCount} setBatchCount={setBatchCount}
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
          onTestLocalConnection={async () => {
            setConnStatus('Prüfe Verbindung…');
            try {
              const tc = await testLocalEaselServerUniversal(cfg.localProtocol, resolveEffectiveEaselLocalUrl(cfg, props.activeHomeRouteUrl));
              setConnStatus(tc.ok ? `✅ ${tc.message}` : `❌ ${tc.message}`);
            } catch { setConnStatus('❌ Verbindung fehlgeschlagen'); }
          }}
          connStatus={connStatus}
        />
      )}
    </div>
  );

  return (
    <>
      {isBackdrop ? (
        /* 🖥️ GROSS-BÜHNEN-MODUS: Bild riesig links im Hintergrund + Regiepult rechts (Chat schwebt versenkbar darüber!) */
        <aside
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void handleUploadFile(f); }}
          className="easel-theme-scope absolute inset-0 z-10 flex overflow-hidden"
        >
          <div className="flex-1 min-w-0 flex flex-col p-3 gap-2 overflow-hidden">
            {stageNode}
          </div>
          <div data-mx-panel="right" className="easel-control-rail w-[395px] shrink-0 border-l border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 p-3 overflow-y-auto space-y-3">
            {headerNode}
            {controlsNode}
          </div>
        </aside>
      ) : (
        /* 📐 KLASSISCHER SEITEN-MODUS NEBEN DEM CHAT */
        <aside
          style={{ width: `${Math.max(380, Math.min(780, cfg.panelWidthPx || 500))}px` }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void handleUploadFile(f); }}
          data-mx-panel="right" className="easel-theme-scope easel-control-rail shrink-0 border-l border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 h-full overflow-y-auto p-3 space-y-3"
        >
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
                className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold">Ins Wunschfeld übernehmen</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
