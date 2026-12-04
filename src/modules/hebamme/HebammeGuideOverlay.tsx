import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { getHebammeUiStrings, resolveLocalizedHebammeStep } from './hebammeI18n';
import {
  HEBAMME_WINDOW_TOURS,
  type HebammeGuideCommandDetail,
  type HebammeTourStep,
  type HebammeWindowId,
} from './hebammeTourCatalog';
import {
  preloadGeminiTtsClipDetailed,
  stopAllActiveSpeech,
  type TtsPlaybackController,
} from '../../services/ttsService';

const VOICE_PREF_KEY = 'matrixel.hebamme.tourVoice.v1';

function findVisibleSpotEl(spotId: string): HTMLElement | null {
  const list = document.querySelectorAll(`[data-hebamme-spot="${spotId}"]`);
  for (let i = 0; i < list.length; i += 1) {
    const el = list[i];
    if (!(el instanceof HTMLElement)) continue;
    if (el.getClientRects().length === 0) continue;
    const parentAside = el.closest('aside');
    if (parentAside && parentAside.getBoundingClientRect().width < 16) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 4 && r.height >= 4) return el;
  }
  return null;
}

interface SpotBadgePos {
  spotId: string;
  title: string;
  top: number;
  right: number;
}

export const HebammeGuideOverlay: React.FC<{
  isMemoryModalOpen: boolean;
  isSettingsModalOpen: boolean;
  isWorkbenchOpen?: boolean;
  workbenchModuleEnabled: boolean;
  conferenceModuleEnabled?: boolean;
  geminiConfigured: boolean;
}> = ({ isMemoryModalOpen, isSettingsModalOpen, isWorkbenchOpen = false, workbenchModuleEnabled, conferenceModuleEnabled = true, geminiConfigured }) => {
  const { language } = useTranslation();
  const ui = getHebammeUiStrings(language);
  const [windowId, setWindowId] = useState<HebammeWindowId | null>(null);
  const [mode, setMode] = useState<'idle' | 'tour' | 'inspect'>('idle');
  const [stepIdx, setStepIdx] = useState(0);
  const navDirRef = useRef<1 | -1>(1);
  const [spotResolved, setSpotResolved] = useState(true);
  const stepForward = useCallback(() => {
    navDirRef.current = 1;
    setStepIdx((cur) => cur + 1);
  }, []);
  const stepBackward = useCallback(() => {
    navDirRef.current = -1;
    setStepIdx((cur) => Math.max(0, cur - 1));
  }, []);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(VOICE_PREF_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [bubblePos, setBubblePos] = useState<{
    top: number;
    left: number;
    width: number;
    tailSide: 'top' | 'bottom' | 'none';
    tailOffsetX: number;
  } | null>(null);
  const [inspectBadges, setInspectBadges] = useState<SpotBadgePos[]>([]);
  const modeLiveRef = useRef(mode);
  modeLiveRef.current = mode;
  useEffect(() => { if (mode !== 'inspect') document.querySelectorAll('.matrixel-hebamme-inspect-ready').forEach((el) => el.classList.remove('matrixel-hebamme-inspect-ready')); }, [mode]);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fallbackCtrlRef = useRef<TtsPlaybackController | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionAbortRef = useRef<AbortController | null>(null);
  const preloadTimerRef = useRef<number | null>(null);
  const [ttsQuotaOff, setTtsQuotaOff] = useState(false);
  const advanceTimerRef = useRef<number | null>(null);
  const preloadCacheRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const highlightedElRef = useRef<HTMLElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  const steps = useMemo<HebammeTourStep[]>(() => {
    if (!windowId) return [];
    const raw = HEBAMME_WINDOW_TOURS[windowId] || [];
    return raw.filter((s) => (mode !== 'tour' || !s.inspectOnly) && (!s.requiresWorkbench || workbenchModuleEnabled) && (!s.requiresConference || conferenceModuleEnabled));
  }, [windowId, mode, workbenchModuleEnabled, conferenceModuleEnabled]);

  const activeStep: HebammeTourStep | null = useMemo(() => {
    if (mode === 'tour') {
      return steps[stepIdx] ?? null;
    }
    if (mode === 'inspect' && selectedSpotId) {
      return steps.find((s) => s.spotId === selectedSpotId) ?? null;
    }
    return null;
  }, [mode, steps, stepIdx, selectedSpotId]);

  const clearAudioOnly = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (preloadTimerRef.current !== null) { window.clearTimeout(preloadTimerRef.current); preloadTimerRef.current = null; }
    abortRef.current?.abort();
    abortRef.current = null;
    fallbackCtrlRef.current?.stop();
    fallbackCtrlRef.current = null;
    if (audioElRef.current) {
      audioElRef.current.onplay = null;
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      try {
        audioElRef.current.pause();
      } catch {
        // ignore
      }
    }
    stopAllActiveSpeech();
    setIsPlayingAudio(false);
  }, []);

  const clearHighlight = useCallback(() => {
    if (highlightedElRef.current) {
      highlightedElRef.current.classList.remove('matrixel-hebamme-spotlight');
      highlightedElRef.current = null;
    }
    document.querySelectorAll('.matrixel-hebamme-spotlight,.matrixel-hebamme-inspect-ready').forEach((el) => el.classList.remove('matrixel-hebamme-spotlight', 'matrixel-hebamme-inspect-ready'));
  }, []);

  const stopGuide = useCallback(() => {
    window.dispatchEvent(new CustomEvent('matrixel:hebamme-active-spot', { detail: null }));
    clearAudioOnly();
    clearHighlight();
    preloadCacheRef.current.forEach((p) => {
      void p.then((u) => {
        if (u && u.startsWith('blob:')) URL.revokeObjectURL(u);
      });
    });
    sessionAbortRef.current?.abort(); sessionAbortRef.current = null;
    preloadCacheRef.current.clear();
    setTtsQuotaOff(false);
    setMode('idle');
    setWindowId(null);
    setSelectedSpotId(null);
    setBubblePos(null);
    setInspectBadges([]);
    setIsPaused(false);
  }, [clearAudioOnly, clearHighlight]);

  // Broadcast state to the small [?] button in the modal header
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('matrixel:hebamme-guide-state', {
        detail: { windowId, mode },
      })
    );
  }, [windowId, mode]);

  // Auto-stop when the underlying window closes
  React.useEffect(() => {
    if (windowId === 'memory-inspector' && !isMemoryModalOpen && mode !== 'idle') {
      stopGuide();
    }
    if (((isMemoryModalOpen && windowId !== 'memory-inspector') || (isSettingsModalOpen && windowId !== 'settings')) && mode !== 'idle') { stopGuide(); return; }
    if (windowId === 'settings' && !isSettingsModalOpen && mode !== 'idle') {
      stopGuide();
    }
    if (windowId === 'workbench' && (!isWorkbenchOpen || isMemoryModalOpen || isSettingsModalOpen) && mode !== 'idle') {
      stopGuide();
    }
    if (windowId === 'conference-bar' && (isMemoryModalOpen || isSettingsModalOpen) && mode !== 'idle') {
      stopGuide();
    }
  }, [windowId, isMemoryModalOpen, isSettingsModalOpen, isWorkbenchOpen, mode, stopGuide]);

  // Listen to commands from [?] menu or Chat buttons
  useEffect(() => {
    const onCmd = (ev: Event) => {
      const d = (ev as CustomEvent<HebammeGuideCommandDetail>).detail;
      if (!d) return;
      if (d.mode === 'stop') {
        stopGuide();
        return;
      }
      clearAudioOnly();
      clearHighlight();
      setWindowId(d.windowId);
      setIsPaused(false);
      sessionAbortRef.current?.abort(); sessionAbortRef.current = new AbortController(); setTtsQuotaOff(false);
      if (d.mode === 'tour') {
        setSelectedSpotId(null);
        const list = (HEBAMME_WINDOW_TOURS[d.windowId] || []).filter(
          (s) => (!s.inspectOnly && (!s.requiresWorkbench || workbenchModuleEnabled) && (!s.requiresConference || conferenceModuleEnabled))
        );
        const startIdx =
          d.startTab
            ? Math.max(
                0,
                list.findIndex((s) => s.tab === d.startTab)
              )
            : 0;
        setStepIdx(startIdx);
        setMode('tour');
      } else if (d.mode === 'inspect') {
        setSelectedSpotId(d.initialSpotId ?? null);
        setMode('inspect');
      }
    };
    window.addEventListener('matrixel:hebamme-guide-cmd', onCmd);
    return () => window.removeEventListener('matrixel:hebamme-guide-cmd', onCmd);
  }, [clearAudioOnly, clearHighlight, stopGuide, workbenchModuleEnabled, conferenceModuleEnabled]);

  // Im Feld-Info-Modus: Direkter Klick auf jedes beliebige Symbol (z.B. Mikrofon, Perlenkette, Modell) erklärt es sofort!
  useEffect(() => {
    if (mode !== 'inspect') return;
    const hitSpot = (x: number, y: number): string | null => {
      let bestId: string | null = null, best = Infinity;
      for (const s of steps) {
        if (s.isOverview) continue;
        const el = findVisibleSpotEl(s.spotId);
        if (!(el instanceof HTMLElement) || !el.classList.contains('matrixel-hebamme-inspect-ready')) continue;
        const r = el.getBoundingClientRect();
        if (x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3 && r.width * r.height < best) { best = r.width * r.height; bestId = s.spotId; }
      }
      return bestId;
    };
    const isUi = (t: EventTarget | null) => t instanceof Element && !!(bubbleRef.current?.contains(t) || t.closest('[data-hebamme-help-ui="1"]'));
    const onDown = (e: PointerEvent) => { if (e.button !== 0 || isUi(e.target)) return; const sid = hitSpot(e.clientX, e.clientY); if (!sid) return; e.preventDefault(); e.stopPropagation(); clearAudioOnly(); setSelectedSpotId((p) => (p === sid ? null : sid)); };
    const onClk = (e: MouseEvent) => { if (!isUi(e.target) && hitSpot(e.clientX, e.clientY)) { e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('pointerdown', onDown, true); document.addEventListener('click', onClk, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('click', onClk, true); };
  }, [mode, steps, clearAudioOnly]);

  // Keyboard navigation (← / → / Esc)
  useEffect(() => {
    if (mode === 'idle') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        stopGuide();
      } else if (mode === 'tour' && e.key === 'ArrowRight') {
        if (stepIdx + 1 < steps.length) {
          setIsPaused(false);
          stepForward();
        } else {
          stopGuide();
        }
      } else if (mode === 'tour' && e.key === 'ArrowLeft' && stepIdx > 0) {
        setIsPaused(false);
        setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mode, stepIdx, steps.length, stopGuide]);

  // Compute bubble geometry & inspect badges smoothly on scroll/resize
  const recomputePositions = useCallback(() => {
    if (mode === 'inspect') {
      const nextBadges: SpotBadgePos[] = [];
      for (const s of steps) {
        if (s.isOverview) continue;
        const el = findVisibleSpotEl(s.spotId);
        if (el instanceof HTMLElement) {
          const r = el.getBoundingClientRect();
          if (false) {
            nextBadges.push({
              spotId: s.spotId,
              title: s.title,
              top: r.top + 8,
              right: Math.max(12, window.innerWidth - r.right + 10),
            });
          }
        }
      }
      setInspectBadges(nextBadges);
      document.querySelectorAll('.matrixel-hebamme-inspect-ready').forEach((el) => el.classList.remove('matrixel-hebamme-inspect-ready'));
      if (modeLiveRef.current === 'inspect') { for (const s of steps) { if (s.isOverview) continue; const el = findVisibleSpotEl(s.spotId); if (!(el instanceof HTMLElement)) continue; const r = el.getBoundingClientRect(); if (r.width < 10 || r.height < 8 || (s.spotId === 'main-cmp-warners' && el.children.length === 0)) continue; el.classList.add('matrixel-hebamme-inspect-ready'); } }
    } else {
      setInspectBadges([]);
      document.querySelectorAll('.matrixel-hebamme-inspect-ready').forEach((el) => el.classList.remove('matrixel-hebamme-inspect-ready'));
    }

    if (!activeStep) {
      setBubblePos(null);
      return;
    }

    const target = findVisibleSpotEl(activeStep.spotId);
    if (!(target instanceof HTMLElement)) {
      setBubblePos(null);
      return;
    }

    const rect = target.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPhone = vw < 640;
    const marginX = isPhone ? 16 : 12;
    const gapY = isPhone ? 10 : 14;
    const bubbleW = isPhone ? Math.min(304, vw - 32) : Math.min(500, vw - 24);
    const bubbleH = bubbleRef.current?.offsetHeight || (isPhone ? 118 : 142);

    const centerX = rect.left + rect.width / 2;
    const idealLeft = rect.width < 90 ? centerX - bubbleW * 0.5 : rect.left + Math.min(32, Math.max(0, (rect.width - bubbleW) * 0.25));
    const left = Math.max(marginX, Math.min(vw - bubbleW - marginX, idealLeft));
    const targetAnchorX = rect.width < 90 ? centerX : Math.min(rect.right - 24, Math.max(rect.left + 24, left + (isPhone ? 58 : 76)));
    const tailOffsetX = Math.max(26, Math.min(bubbleW - 34, targetAnchorX - left));

    const spaceBelow = vh - rect.bottom;
    const spaceAbove = rect.top;

    if (activeStep.isOverview) {
      setBubblePos({
        top: Math.max(isPhone ? 68 : 92, Math.min(vh - bubbleH - 16, rect.top + 16)),
        left,
        width: bubbleW,
        tailSide: 'none',
        tailOffsetX,
      });
    } else if (spaceBelow >= bubbleH + gapY + 8) {
      setBubblePos({
        top: rect.bottom + gapY,
        left,
        width: bubbleW,
        tailSide: 'top',
        tailOffsetX,
      });
    } else if (spaceAbove >= bubbleH + gapY + 8) {
      setBubblePos({
        top: Math.max(10, rect.top - bubbleH - gapY),
        left,
        width: bubbleW,
        tailSide: 'bottom',
        tailOffsetX,
      });
    } else {
      // Sehr hohes Feld: Sprechblase ruhig im unteren Sichtbereich halten
      setBubblePos({
        top: Math.max(12, vh - bubbleH - (isPhone ? 12 : 18)),
        left,
        width: bubbleW,
        tailSide: 'none',
        tailOffsetX,
      });
    }
  }, [mode, steps, activeStep]);

  // Switch tab if needed, apply Warner-Breathing class & scroll smoothly into view
  useEffect(() => {
    clearHighlight();
    window.dispatchEvent(new CustomEvent('matrixel:hebamme-active-spot', { detail: activeStep?.spotId ?? null }));
    if (!activeStep) {
      recomputePositions();
      return;
    }

    if (windowId === 'memory-inspector' && activeStep.tab) {
      window.dispatchEvent(
        new CustomEvent('matrixel:hebamme-switch-inspector-tab', { detail: activeStep.tab })
      );
    }
    if (windowId === 'settings' && activeStep.tab) {
      window.dispatchEvent(
        new CustomEvent('matrixel:hebamme-switch-settings-tab', { detail: activeStep.tab })
      );
    }
    if (activeStep.onEnterAction === 'expand-conv-blocks') {
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('matrixel:hebamme-open-conv-blocks')), 70);
    } else if (activeStep.onEnterAction === 'expand-wb-block') {
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('matrixel:hebamme-open-wb-block')), 100);
    }

    const immediateEl = activeStep.isOverview ? true : Boolean(findVisibleSpotEl(activeStep.spotId));
    setSpotResolved(immediateEl);

    const timers: number[] = [];
    const attachAndScroll = (doScroll: boolean) => {
      const el = findVisibleSpotEl(activeStep.spotId);
      if (el instanceof HTMLElement) {
        setSpotResolved(true);
        if (highlightedElRef.current !== el) {
          clearHighlight();
          el.classList.add('matrixel-hebamme-spotlight');
          highlightedElRef.current = el;
        }
        if (doScroll) {
          const r = el.getBoundingClientRect();
          const blockMode = r.height > window.innerHeight * 0.52 ? 'start' : 'center';
          el.scrollIntoView({ behavior: 'smooth', block: blockMode });
        }
      } else if (activeStep.isOverview) {
        setSpotResolved(true);
      }
      recomputePositions();
    };

    timers.push(window.setTimeout(() => attachAndScroll(true), 40));
    timers.push(window.setTimeout(() => attachAndScroll(false), 140));
    timers.push(window.setTimeout(() => attachAndScroll(true), 235));
    timers.push(
      window.setTimeout(() => {
        if (mode === 'tour' && activeStep.optionalDom) {
          const found = findVisibleSpotEl(activeStep.spotId);
          if (!found) {
            if (navDirRef.current === -1) {
              if (stepIdx > 0) {
                setStepIdx((prevIdx) => Math.max(0, prevIdx - 1));
              } else {
                navDirRef.current = 1;
                if (steps.length > 1) setStepIdx(1);
              }
            } else {
              if (stepIdx + 1 < steps.length) setStepIdx((prevIdx) => prevIdx + 1);
              else stopGuide();
            }
            return;
          }
        }
        setSpotResolved(true);
        attachAndScroll(false);
      }, 270)
    );
    timers.push(window.setTimeout(() => attachAndScroll(false), 520));

    // Wenn der Nutzer direkt in das atmende Feld klickt, um etwas zu verstellen: Automatisches Weiterblättern höflich pausieren
    const onPointerInSpot = (e: PointerEvent) => {
      if (mode === 'tour' && highlightedElRef.current?.contains(e.target as Node)) {
        if (advanceTimerRef.current !== null) {
          window.clearTimeout(advanceTimerRef.current);
          advanceTimerRef.current = null;
        }
        if (audioElRef.current && !audioElRef.current.paused) {
          audioElRef.current.pause();
          setIsPlayingAudio(false);
          setIsPaused(true);
        }
      }
    };
    document.addEventListener('pointerdown', onPointerInSpot, true);

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      document.removeEventListener('pointerdown', onPointerInSpot, true);
    };
  }, [activeStep, windowId, mode, stepIdx, steps.length, stopGuide, clearHighlight, recomputePositions]);

  // Live reposition on any scroll or resize
  useEffect(() => {
    if (mode === 'idle') return;
    let raf = 0;
    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(recomputePositions);
    };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    let clickT = 0;
    const onClickAny = () => { if (clickT) window.clearTimeout(clickT); clickT = window.setTimeout(recomputePositions, 80); };
    window.addEventListener('click', onClickAny, true);
    onMove();
    return () => {
      if (clickT) window.clearTimeout(clickT);
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('click', onClickAny, true);
    };
  }, [mode, recomputePositions]);

  // Speak current step in Tour mode (with background preloading of step N+1!)
  const getStepClip = useCallback(async (step: HebammeTourStep, isFirst: boolean): Promise<string | null> => {
    const loc = resolveLocalizedHebammeStep(windowId, step, language);
    const cacheKey = `${loc.audioLang}:${step.spotId}`;
    const existing = preloadCacheRef.current.get(cacheKey);
    if (existing) {
      const hit = await existing;
      if (hit) return hit;
      preloadCacheRef.current.delete(cacheKey);
    }
    if (!sessionAbortRef.current || sessionAbortRef.current.signal.aborted) {
      sessionAbortRef.current = new AbortController();
    }
    const sig = sessionAbortRef.current.signal;
    const p = preloadGeminiTtsClipDetailed(loc.audioText, sig, isFirst ? 1.25 : 0.35).then((r) => {
      if (!r.url) preloadCacheRef.current.delete(cacheKey);
      return r.url;
    });
    preloadCacheRef.current.set(cacheKey, p);
    return p;
  }, [windowId, language]);

  const speakStep = useCallback(
    async (step: HebammeTourStep, idx: number, autoNext: boolean) => {
      clearAudioOnly();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      if (!audioElRef.current && typeof Audio !== 'undefined') audioElRef.current = new Audio();
      const audio = audioElRef.current;

      const curUrl = await getStepClip(step, idx === 0);
      if (ctrl.signal.aborted) return;

      if (!curUrl || !audio) {
        setTtsQuotaOff(true);
        setIsPlayingAudio(false);
        return;
      }
      setTtsQuotaOff(false);

      if (autoNext && idx + 1 < steps.length) {
        const nextStep = steps[idx + 1]!;
        preloadTimerRef.current = window.setTimeout(() => {
          const nextLoc = resolveLocalizedHebammeStep(windowId, nextStep, language);
          if (!ctrl.signal.aborted && !preloadCacheRef.current.has(`${nextLoc.audioLang}:${nextStep.spotId}`)) {
            void getStepClip(nextStep, false);
          }
        }, 850);
      }

      audio.onplay = () => { if (!ctrl.signal.aborted) setIsPlayingAudio(true); };
      audio.onended = () => {
        setIsPlayingAudio(false);
        if (!autoNext || ctrl.signal.aborted) return;
        advanceTimerRef.current = window.setTimeout(() => {
          if (ctrl.signal.aborted) return;
          if (idx + 1 < steps.length) setStepIdx(idx + 1);
          else stopGuide();
        }, 500);
      };
      audio.onerror = () => setIsPlayingAudio(false);
      audio.src = curUrl;
      audio.currentTime = 0;
      try { await audio.play(); } catch { setIsPlayingAudio(false); }
    },
    [clearAudioOnly, getStepClip, steps, stopGuide, windowId, language]
  );

  const locStep = activeStep ? resolveLocalizedHebammeStep(windowId, activeStep, language) : null;
  const showEnAudioBadge = Boolean(locStep && language !== 'de' && language !== 'en' && locStep.audioLang === 'en');

  useEffect(() => {
    if (mode !== 'tour' || !activeStep) return;
    if (!voiceEnabled || isPaused) {
      clearAudioOnly();
      return;
    }
    if (!spotResolved) {
      clearAudioOnly();
      return;
    }
    void speakStep(activeStep, stepIdx, true);
    return () => {
      clearAudioOnly();
    };
  }, [mode, activeStep, stepIdx, spotResolved, voiceEnabled, isPaused, speakStep, clearAudioOnly]);

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    setIsPaused(false);
    try {
      window.localStorage.setItem(VOICE_PREF_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    if (!next) {
      clearAudioOnly();
    }
  };

  const togglePause = () => {
    if (mode !== 'tour') return;
    if (isPaused) {
      setIsPaused(false);
      if (audioElRef.current && audioElRef.current.src && audioElRef.current.currentTime > 0 && !audioElRef.current.ended) {
        void audioElRef.current.play().then(() => setIsPlayingAudio(true)).catch(() => {});
      } else if (activeStep && voiceEnabled) {
        void speakStep(activeStep, stepIdx, true);
      }
    } else {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      if (audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause();
      } else {
        clearAudioOnly();
      }
      setIsPlayingAudio(false);
      setIsPaused(true);
    }
  };

  if (mode === 'idle') return null;

  return (
    <>
      {/* Im Feld-Info-Modus: Dezente kleine [? Info]-Abzeichen an jedem Bereich */}
      {mode === 'inspect' &&
        inspectBadges.map((b) => {
          const isSel = selectedSpotId === b.spotId;
          return (
            <button
              key={b.spotId}
              type="button"
              onClick={() => {
                clearAudioOnly();
                setSelectedSpotId(isSel ? null : b.spotId);
              }}
              style={{ top: b.top, right: b.right }}
              className={`fixed z-[9997] inline-flex items-center gap-1 rounded-full px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-semibold transition-all cursor-pointer shadow-sm ${
                isSel
                  ? 'bg-[#1F2937] text-white dark:bg-white dark:text-[#131314]'
                  : 'bg-white/95 dark:bg-[#282A2C]/95 text-[#374151] dark:text-[#E3E3E3] border border-black/20 dark:border-white/22 hover:scale-105'
              }`}
            >
              <span>? Info</span>
            </button>
          );
        })}

      {/* Hinweis-Pille oben, solange im Feld-Info-Modus noch kein Feld angeklickt wurde */}
      {mode === 'inspect' && (
        <div data-hebamme-help-ui="1" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[9998] flex items-center gap-2.5 rounded-full bg-white/97 dark:bg-[#222426]/97 backdrop-blur-md border border-black/22 dark:border-white/22 px-3 py-1.5 sm:px-4 sm:py-2 max-w-[92vw] sm:max-w-none shadow-[0_8px_24px_rgba(15,23,42,0.13)] text-[10.5px] sm:text-xs font-medium text-[#1F2937] dark:text-[#E3E3E3]">
          <span>Feld-Info aktiv: Klicke auf ein <strong>grün markiertes Feld</strong> (✕ zum Beenden)</span>
          <button
            type="button"
            onClick={stopGuide}
            className="rounded-full p-1 hover:bg-black/6 dark:hover:bg-white/10 text-[#6B7280] cursor-pointer"
            aria-label="Feld-Info beenden"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ECHTE GESCHWUNGENE SPRECHBLASE OHNE EULE – Zarter schwarzer Rahmen, klar getrennt vom atmenden Feld */}
      {activeStep && bubblePos && spotResolved && (
        <div
          ref={bubbleRef}
          role="dialog"
          aria-live="polite"
          style={{
            top: bubblePos.top,
            left: bubblePos.left,
            width: bubblePos.width,
          }}
          className="fixed z-[9999] transition-[top,left] duration-300 ease-out"
        >
          {/* Nahtloser geschwungener Sprechblasen-Schnabel nach oben */}
          {bubblePos.tailSide === 'top' && (
            <svg
              width="38"
              height="16"
              viewBox="0 0 38 16"
              style={{ left: bubblePos.tailOffsetX - 16 }}
              className="absolute -top-[15px] pointer-events-none overflow-visible"
            >
              <path
                d="M 2 16 Q 10 5 4 0 Q 20 4 34 16 Z"
                className="fill-white dark:fill-[#222426]"
              />
              <path
                d="M 2 15.5 Q 10 5 4 0 Q 20 4 34 15.5"
                fill="none"
                strokeWidth="1.1"
                className="stroke-black/24 dark:stroke-white/24"
              />
            </svg>
          )}

          {/* Sprechblasen-Körper mit hauchzartem dunklem Rahmen */}
          <div className="rounded-[18px] sm:rounded-[24px] bg-white/98 dark:bg-[#222426]/98 backdrop-blur-md border border-black/24 dark:border-white/24 shadow-[0_10px_30px_rgba(15,23,42,0.13)] px-3.5 py-2.5 sm:px-5 sm:py-3.5 space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-tight text-[#6B7280] dark:text-[#9AA0A6]">
                {mode === 'tour'
                  ? `${stepIdx + 1} / ${steps.length} · ${(locStep?.title ?? activeStep.title)}`
                  : `${ui.fieldInfoPrefix} · ${(locStep?.title ?? activeStep.title)}`}
              </span>
              <button
                type="button"
                onClick={stopGuide}
                className="rounded-full p-1 -mr-1 text-[#9CA3AF] hover:text-[#1F2937] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/8 transition-colors cursor-pointer"
                aria-label={ui.closeHelp}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[11.5px] leading-[1.42] sm:text-[13px] sm:leading-relaxed text-[#111827] dark:text-[#F1F3F4]">
              {locStep?.body ?? activeStep.spoken}
            </p>

            <p className="text-[10px] sm:text-[11.5px] leading-snug text-[#4B5563] dark:text-[#9AA0A6] pt-0.5">
              {locStep?.tip ?? activeStep.tip}
            </p>

            <div className="flex items-center justify-between gap-2 pt-1.5">
              {mode === 'tour' ? (
                <button
                  type="button"
                  onClick={toggleVoice}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] dark:bg-white/8 border border-black/12 dark:border-white/12 px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-[11px] font-semibold text-[#1F2937] dark:text-[#E3E3E3] hover:bg-black/8 dark:hover:bg-white/14 transition-colors cursor-pointer"
                >
                  {voiceEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{ttsQuotaOff ? ui.voicePausedText : ui.voiceOn}{showEnAudioBadge ? ' · EN' : ''}</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-[#6B7280]" />
                      <span>{ui.textOnly}</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (isPlayingAudio) {
                      clearAudioOnly();
                    } else {
                      void speakStep(activeStep, 0, false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] dark:bg-white/8 border border-black/12 dark:border-white/12 px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-[11px] font-semibold text-[#1F2937] dark:text-[#E3E3E3] hover:bg-black/8 dark:hover:bg-white/14 transition-colors cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{isPlayingAudio ? ui.stop : ui.readAloud}{showEnAudioBadge ? ' · EN' : ''}</span>
                </button>
              )}

              {mode === 'tour' && (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={stepIdx === 0}
                    onClick={() => {
                      setIsPaused(false);
                      stepBackward();
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] dark:bg-white/8 px-2.5 py-1 text-[11px] font-semibold text-[#374151] dark:text-[#D1D5DB] hover:bg-black/8 dark:hover:bg-white/14 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{ui.back}</span>
                  </button>

                  {voiceEnabled && (
                    <button
                      type="button"
                      onClick={togglePause}
                      title={isPaused ? ui.resumeReading : ui.pauseReading}
                      className="inline-flex items-center justify-center rounded-full bg-[#F3F4F6] dark:bg-white/8 w-6 h-6 sm:w-7 sm:h-7 text-[#374151] dark:text-[#D1D5DB] hover:bg-black/8 dark:hover:bg-white/14 transition-colors cursor-pointer"
                    >
                      {isPaused || !isPlayingAudio ? (
                        <Play className="w-3 h-3" />
                      ) : (
                        <Pause className="w-3 h-3" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsPaused(false);
                      if (stepIdx + 1 < steps.length) {
                        stepForward();
                      } else {
                        stopGuide();
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1F2937] dark:bg-[#E5E7EB] text-white dark:text-[#111827] px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <span>{stepIdx + 1 < steps.length ? ui.next : ui.done}</span>
                    {stepIdx + 1 < steps.length && <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Nahtloser geschwungener Sprechblasen-Schnabel nach unten (wenn die Blase über dem Feld sitzt) */}
          {bubblePos.tailSide === 'bottom' && (
            <svg
              width="38"
              height="16"
              viewBox="0 0 38 16"
              style={{ left: bubblePos.tailOffsetX - 16 }}
              className="absolute -bottom-[15px] pointer-events-none overflow-visible"
            >
              <path
                d="M 2 0 Q 10 11 4 16 Q 20 12 34 0 Z"
                className="fill-white dark:fill-[#222426]"
              />
              <path
                d="M 2 0.5 Q 10 11 4 16 Q 20 12 34 0.5"
                fill="none"
                strokeWidth="1.1"
                className="stroke-black/24 dark:stroke-white/24"
              />
            </svg>
          )}
        </div>
      )}
    </>
  );
};
