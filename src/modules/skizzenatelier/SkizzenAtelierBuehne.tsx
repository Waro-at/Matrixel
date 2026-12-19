import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultFileManagerClient } from '../fileManager/fileManagerClient';
import { defaultMxDateiDialog } from '../fileManager/MxDateiDialog';
import { defaultOsSpeicherortSpeicher } from '../../core/os/storage/OsSpeicherortSpeicher';
import { skizzenUebergabePuffer } from './SkizzenUebergabePuffer';
import { defaultOsUniversalTrashClient } from '../../core/os/trash/OsUniversalTrashClient';
import './skizzenAtelierInsel.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronDown, MessageSquarePlus, Trash2 } from 'lucide-react';
import {
  FARBRAD_FARBEN,
  PAPIER_STIMMUNGEN,
  type HintergrundBildLayout,
  type PapierLineaturId,
  type PapierStimmungId,
  type Punkt,
  type SkizzenMappenSpeicher,
  type SkizzenModusId,
  type SkizzenWerkzeug,
  type StrichStaerke,
  type ZeichenElement,
} from './SkizzenModelle';
import { skizzenModusKatalog } from './SkizzenModusProfile';
import { mappenVerwaltung } from './MappenVerwaltung';
import { leinwandZeichenEngine } from './LeinwandZeichenEngine';
import { stiftZeiger } from './StiftZeiger';
import { skizzenRollerBruecke } from './SkizzenRollerBruecke';
import { SkizzenWerkzeugLeiste } from './SkizzenWerkzeugLeiste';
import { MappenAlbumFenster } from './MappenAlbumFenster';
import { GedankenBuchLeiste } from './GedankenBuchLeiste';
import { saveBlobToMatrixelHome, saveImageBlobOnAndroidNative } from '../../utils/exportFile';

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

export interface SkizzenAtelierBuehneProps {
  onSendToChatReady?: () => void;
}

export const SkizzenAtelierBuehne: React.FC<SkizzenAtelierBuehneProps> = ({ onSendToChatReady }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [store, setStore] = useState<SkizzenMappenSpeicher>(() => mappenVerwaltung.laden());
  const activePage = store.pages.find((p) => p.id === store.activePageId) || store.pages[0];
  const activeFolder = store.folders.find((f) => f.id === store.activeFolderId) || store.folders[0];

  const [modus, setModus] = useState<SkizzenModusId>(() => activePage?.modus || 'philosoph');
  const [tool, setTool] = useState<SkizzenWerkzeug>('pen');
  const [color, setColor] = useState<string>(() => skizzenModusKatalog.holeModus(activePage?.modus).standardFarbe);
  const [strokeWidth, setStrokeWidth] = useState<StrichStaerke>(() => skizzenModusKatalog.holeModus(activePage?.modus).standardStaerke);
  const [activeStamp, setActiveStamp] = useState<string>(() => skizzenModusKatalog.holeModus(activePage?.modus).stempel[0] || '①');
  const [magnetSnap, setMagnetSnap] = useState<boolean>(false);

  const [albumOpen, setAlbumOpen] = useState(false);
  const [thoughtsOpen, setThoughtsOpen] = useState(false);

  const [elements, setElements] = useState<ZeichenElement[]>(() => activePage?.elements || []);
  const [paperMood, setPaperMood] = useState<PapierStimmungId>(() => activePage?.paperMood || 'ivory');
  const [paperPattern, setPaperPattern] = useState<PapierLineaturId>(() => activePage?.paperPattern || 'dots');
  const [linkedConversationId, setLinkedConversationId] = useState<string | null>(() => activePage?.linkedConversationId || null);
  const [myThoughts, setMyThoughts] = useState<string>(() => activePage?.myThoughts || '');
  const [aiReflection, setAiReflection] = useState<string>(() => activePage?.aiReflection || '');
  const [redoStack, setRedoStack] = useState<ZeichenElement[][]>([]);
  const [activeDraft, setActiveDraft] = useState<ZeichenElement | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [bgDataUrl, setBgDataUrl] = useState<string | null>(() => activePage?.bgDataUrl || null);
  const [bgLayout, setBgLayout] = useState<HintergrundBildLayout | null>(() => activePage?.bgLayout || null);
  const bgLayoutRef = useRef<HintergrundBildLayout | null>(activePage?.bgLayout || null);
  useEffect(() => { bgLayoutRef.current = bgLayout; }, [bgLayout]);

  const [panOffset, setPanOffset] = useState<Punkt>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const movingElRef = useRef<{ index: number; startPt: Punkt; origPoints: Punkt[]; moved: boolean } | null>(null);
  const [hoverSelectable, setHoverSelectable] = useState(false);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);

  const [isToolbarCollapsed, setIsToolbarCollapsed] = useState(false);
  const [sentFeedback, setSentFeedback] = useState(false);
  const [savedBadge, setSavedBadge] = useState(false);
  const [wheelPos, setWheelPos] = useState<Punkt | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const holdSnapTimerRef = useRef<number | null>(null);

  const [textEditor, setTextEditor] = useState<{
    x: number;
    y: number;
    canvasX: number;
    canvasY: number;
    mode: 'text' | 'card';
    editingId?: string;
  } | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [textFontSize, setTextFontSize] = useState<number>(24);

  const loescheMarkiertesElement = useCallback(() => {
    if (!selectedElId) return;
    setElements((prev) => {
      const target = prev.find((e) => e.id === selectedElId);
      if (target) setRedoStack((r) => [[target], ...r]);
      return prev.filter((e) => e.id !== selectedElId);
    });
    setSelectedElId(null);
  }, [selectedElId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') setSpacePressed(true);
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElId) {
        e.preventDefault();
        loescheMarkiertesElement();
        return;
      }
      if (e.key === 'Escape' && selectedElId) setSelectedElId(null);
      if (e.key === 'Tab') {
        e.preventDefault();
        setIsToolbarCollapsed((prev) => {
          const next = !prev;
          window.dispatchEvent(new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: next } }));
          window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: next } }));
          return next;
        });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selectedElId, loescheMarkiertesElement]);

  useEffect(() => {
    return skizzenRollerBruecke.abonniereBlattAntwort((ev) => {
      const updated = mappenVerwaltung.hintergrundBlattPatch(ev.pageId, (blatt) => {
        const sollText = !ev.autoApplyIfEmpty || !blatt.aiReflection?.trim();
        return {
          linkedConversationId: ev.conversationId,
          ...(sollText && ev.latestAssistantText ? { aiReflection: ev.latestAssistantText } : {}),
        };
      });
      if (updated) {
        setStore(mappenVerwaltung.laden());
        if (ev.pageId === activePage?.id) {
          setLinkedConversationId(ev.conversationId);
          if ((!ev.autoApplyIfEmpty || !aiReflection.trim()) && ev.latestAssistantText) {
            setAiReflection(ev.latestAssistantText);
          }
        }
      }
    });
  }, [activePage?.id, aiReflection]);

  const handleModusWechsel = (neuerModus: SkizzenModusId) => {
    const def = skizzenModusKatalog.holeModus(neuerModus);
    setModus(neuerModus);
    setPaperMood(def.standardPapier);
    setPaperPattern(def.standardLineatur);
    setStrokeWidth(def.standardStaerke);
    setColor(def.standardFarbe);
    setActiveStamp(def.stempel[0] || '①');
    if (!def.sichtbareWerkzeuge.includes(tool) && tool !== 'stamp') setTool('pen');
    if (neuerModus === 'kind') setThoughtsOpen(false);
  };

  const computeProportionalBgLayout = useCallback((natW: number, natH: number): HintergrundBildLayout => {
    const boxRect = containerRef.current?.getBoundingClientRect();
    const availW = boxRect && boxRect.width > 120 ? boxRect.width - 80 : 1100;
    const availH = boxRect && boxRect.height > 120 ? boxRect.height - 120 : 720;
    const scale = Math.min(1, Math.min(1100, Math.max(320, availW)) / Math.max(1, natW), Math.min(720, Math.max(240, availH)) / Math.max(1, natH));
    const drawW = Math.round(natW * scale);
    const drawH = Math.round(natH * scale);
    return {
      x: boxRect && boxRect.width > drawW ? Math.max(40, Math.round((boxRect.width - drawW) / 2)) : 40,
      y: boxRect && boxRect.height > drawH ? Math.max(64, Math.round((boxRect.height - drawH) / 2)) : 64,
      width: drawW,
      height: drawH,
    };
  }, []);

  useEffect(() => {
    if (!bgDataUrl) {
      setBgImage(null);
      setBgLayout(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      if (!bgLayoutRef.current) {
        const computed = computeProportionalBgLayout(img.naturalWidth || img.width, img.naturalHeight || img.height);
        bgLayoutRef.current = computed;
        setBgLayout(computed);
      }
      setBgImage(img);
    };
    img.src = bgDataUrl;
    return () => { cancelled = true; };
  }, [bgDataUrl, computeProportionalBgLayout]);

  const renderLive = useCallback(() => {
    const canvas = canvasRef.current;
    const box = containerRef.current;
    if (!canvas || !box) return;
    const rect = box.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width) || box.clientWidth || 1200);
    const h = Math.max(1, Math.round(rect.height) || box.clientHeight || 800);
    leinwandZeichenEngine.zeichneSzene({
      canvas,
      width: w,
      height: h,
      elements,
      activeDraft,
      bgImage,
      bgLayout,
      paperMood,
      paperPattern,
      panOffset,
      selectedId: selectedElId,
      modus,
    });
  }, [elements, activeDraft, bgImage, bgLayout, paperMood, paperPattern, panOffset, selectedElId, modus]);

  useEffect(() => { renderLive(); }, [renderLive]);

  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => renderLive()) : null;
    ro?.observe(box);
    window.addEventListener('resize', renderLive);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', renderLive);
    };
  }, [renderLive]);

  const flushActivePageToStore = useCallback(
    (explicitToast = false) => {
      const thumb = canvasRef.current ? leinwandZeichenEngine.erstelleMiniVorschau(canvasRef.current) : null;
      setStore((prev) =>
        mappenVerwaltung.blattAktualisieren(prev, prev.activePageId, {
          elements,
          bgDataUrl,
          bgLayout,
          paperMood,
          paperPattern,
          modus,
          linkedConversationId,
          myThoughts,
          aiReflection,
          previewDataUrl: thumb ?? undefined,
        })
      );
      if (explicitToast) {
        setSavedBadge(true);
        window.setTimeout(() => setSavedBadge(false), 1500);
      }
    },
    [elements, bgDataUrl, bgLayout, paperMood, paperPattern, modus, linkedConversationId, myThoughts, aiReflection]
  );

  const flushActivePageRef = useRef(flushActivePageToStore);
  useEffect(() => {
    flushActivePageRef.current = flushActivePageToStore;
  }, [flushActivePageToStore]);

  useEffect(() => {
    const tmr = window.setTimeout(() => flushActivePageToStore(false), 320);
    return () => window.clearTimeout(tmr);
  }, [flushActivePageToStore]);

  // Synchroner Sicherungs-Flush beim Bühnenwechsel / Unmount -> niemals leeres Blatt beim Zurückkehren!
  useEffect(() => {
    const onVisibilityHide = () => {
      if (document.visibilityState === 'hidden') {
        flushActivePageRef.current(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityHide);
      flushActivePageRef.current(false);
    };
  }, []);

  const hydratePageState = useCallback((target: SkizzenMappenSpeicher['pages'][number]) => {
    const zielModus = target.modus || 'philosoph';
    const def = skizzenModusKatalog.holeModus(zielModus);
    bgLayoutRef.current = target.bgLayout || null;
    setBgLayout(target.bgLayout || null);
    setElements(target.elements || []);
    setBgDataUrl(target.bgDataUrl || null);
    setModus(zielModus);
    setPaperMood(target.paperMood || def.standardPapier);
    setPaperPattern(target.paperPattern || def.standardLineatur);
    setStrokeWidth(def.standardStaerke);
    setColor(def.standardFarbe);
    setActiveStamp(def.stempel[0] || '①');
    setLinkedConversationId(target.linkedConversationId || null);
    setMyThoughts(target.myThoughts || '');
    setAiReflection(target.aiReflection || '');
    setPanOffset({ x: 0, y: 0 });
    setRedoStack([]);
    setSelectedElId(null);
  }, []);

  useEffect(() => {
    const onRestored = () => {
      const reloaded = mappenVerwaltung.laden();
      setStore(reloaded);
      const pg = reloaded.pages.find((p) => p.id === reloaded.activePageId) || reloaded.pages[0];
      if (pg) hydratePageState(pg);
    };
    window.addEventListener("matrixel:sketch-store-restored", onRestored);
    return () => window.removeEventListener("matrixel:sketch-store-restored", onRestored);
  }, [hydratePageState]);

  const handleSelectPage = (pageId: string) => {
    flushActivePageToStore(false);
    setStore((prev) => {
      const target = prev.pages.find((p) => p.id === pageId);
      if (!target) return prev;
      hydratePageState(target);
      return mappenVerwaltung.speichern({ ...prev, activePageId: target.id, activeFolderId: target.folderId });
    });
  };

  const handleSelectFolder = (folderId: string) => {
    flushActivePageToStore(false);
    setStore((prev) => {
      const inFolder = prev.pages.filter((p) => p.folderId === folderId);
      if (inFolder.length === 0) {
        const created = mappenVerwaltung.neuesBlattAnlegen(prev, folderId, paperMood, paperPattern, modus);
        hydratePageState(created.page);
        return created.store;
      }
      const target = inFolder[inFolder.length - 1];
      hydratePageState(target);
      return mappenVerwaltung.speichern({ ...prev, activeFolderId: folderId, activePageId: target.id });
    });
  };

  const handleQuickNewPage = (folderId = store.activeFolderId) => {
    flushActivePageToStore(false);
    setStore((prev) => {
      const created = mappenVerwaltung.neuesBlattAnlegen(prev, folderId, paperMood, paperPattern, modus);
      hydratePageState(created.page);
      return created.store;
    });
  };

  const loadImageFromBlob = useCallback((blob: Blob) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const oc = document.createElement('canvas');
        oc.width = Math.round(img.width * scale);
        oc.height = Math.round(img.height * scale);
        const octx = oc.getContext('2d');
        const freshLayout = computeProportionalBgLayout(oc.width, oc.height);
        bgLayoutRef.current = freshLayout;
        setBgLayout(freshLayout);
        if (octx) {
          octx.fillStyle = '#FFFFFF';
          octx.fillRect(0, 0, oc.width, oc.height);
          octx.drawImage(img, 0, 0, oc.width, oc.height);
          setBgDataUrl(oc.toDataURL('image/jpeg', 0.86));
        } else {
          setBgDataUrl(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(blob);
  }, [computeProportionalBgLayout]);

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
    const onExternalLoadFile = (ev: Event) => {
      const f = (ev as CustomEvent<{ file?: File | Blob }>).detail?.file;
      if (f) loadImageFromBlob(f);
    };
    const unsubPuffer = skizzenUebergabePuffer.abonniereUndHoleWartendeDatei((datei) => {
      loadImageFromBlob(datei);
    });
    window.addEventListener('paste', onPaste);
    window.addEventListener('matrixel:whiteboard-load-file', onExternalLoadFile);
    return () => {
      unsubPuffer();
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('matrixel:whiteboard-load-file', onExternalLoadFile);
    };
  }, [loadImageFromBlob]);

  const snapIfMagnet = (p: Punkt): Punkt => {
    if (modus === 'technik' && magnetSnap && tool !== 'pen' && tool !== 'eraser') {
      return { x: Math.round(p.x / 24) * 24, y: Math.round(p.y / 24) * 24 };
    }
    return p;
  };

  const getWorldPoint = (clientX: number, clientY: number, allowSnap = false): Punkt => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const raw = !rect
      ? { x: clientX, y: clientY }
      : { x: clientX - rect.left - panOffset.x, y: clientY - rect.top - panOffset.y };
    return allowSnap ? snapIfMagnet(raw) : raw;
  };

  const clearTimers = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (holdSnapTimerRef.current !== null) {
      window.clearTimeout(holdSnapTimerRef.current);
      holdSnapTimerRef.current = null;
    }
  };

  const openColorWheelAt = (clientX: number, clientY: number) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const m = 122;
    setWheelPos({
      x: Math.max(m, Math.min(box.width - m, clientX - box.left)),
      y: Math.max(m, Math.min(box.height - m, clientY - box.top)),
    });
  };

  const openTextEditorForElement = (el: ZeichenElement) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const fs = el.fontSize || 24;
    setColor(el.color);
    setTextFontSize(fs);
    setTextDraft(el.text || '');
    setTextEditor({
      x: Math.max(12, Math.min(box.width - 290, el.points[0].x + panOffset.x)),
      y: Math.max(54, Math.min(box.height - 130, el.points[0].y + panOffset.y - fs)),
      canvasX: el.points[0].x,
      canvasY: el.points[0].y,
      mode: el.tool === 'card' ? 'card' : 'text',
      editingId: el.id,
    });
  };

  const commitTextEditor = () => {
    if (textEditor && textDraft.trim()) {
      setElements((prev) => {
        const filtered = textEditor.editingId ? prev.filter((e) => e.id !== textEditor.editingId) : prev;
        return [
          ...filtered,
          {
            id: textEditor.editingId || `txt-${Date.now()}`,
            tool: textEditor.mode,
            color,
            width: strokeWidth,
            fontSize: textFontSize,
            points: [{ x: textEditor.canvasX, y: textEditor.canvasY }],
            text: textDraft.replace(/\r\n/g, '\n').trimEnd(),
          },
        ];
      });
      setRedoStack([]);
    }
    setTextEditor(null);
    setTextDraft('');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (wheelPos) { setWheelPos(null); return; }
    if (e.button === 2 || e.buttons === 2 || e.buttons === 32) {
      e.preventDefault();
      openColorWheelAt(e.clientX, e.clientY);
      return;
    }

    if (spacePressed || e.button === 1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: panOffset.x, origY: panOffset.y };
      return;
    }

    const rawPt = getWorldPoint(e.clientX, e.clientY, false);
    const ctx = canvasRef.current?.getContext('2d') || null;
    const darfAlleStricheGreifen = tool === 'select' || e.altKey;
    const hitIdx = leinwandZeichenEngine.findeGetroffenesElement(elements, rawPt, ctx, !darfAlleStricheGreifen);

    if (hitIdx !== -1 && (darfAlleStricheGreifen || tool === 'text' || tool === 'card' || tool === 'stamp')) {
      const hitEl = elements[hitIdx];
      setSelectedElId(hitEl.id);
      e.currentTarget.setPointerCapture(e.pointerId);
      movingElRef.current = {
        index: hitIdx,
        startPt: rawPt,
        origPoints: hitEl.points.map((p) => ({ ...p })),
        moved: false,
      };
      return;
    }

    setSelectedElId(null);

    if (tool === 'select') {
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: panOffset.x, origY: panOffset.y };
      return;
    }

    const pt = getWorldPoint(e.clientX, e.clientY, true);

    if (tool === 'stamp') {
      setElements((prev) => [
        ...prev,
        {
          id: `st-${Date.now()}`,
          tool: 'stamp',
          color,
          width: strokeWidth,
          fontSize: modus === 'kind' ? 52 : 36,
          points: [pt],
          text: activeStamp,
        },
      ]);
      setRedoStack([]);
      return;
    }

    if (tool === 'text' || tool === 'card') {
      if (textEditor && textDraft.trim()) {
        commitTextEditor();
        return;
      }
      const box = containerRef.current?.getBoundingClientRect();
      if (!box) return;
      setTextEditor({
        x: Math.max(12, Math.min(box.width - 290, e.clientX - box.left)),
        y: Math.max(54, Math.min(box.height - 130, e.clientY - box.top)),
        canvasX: pt.x,
        canvasY: pt.y,
        mode: tool,
      });
      setTextDraft('');
      return;
    }

    if (e.pointerType === 'pen' || e.pointerType === 'touch') {
      const sx = e.clientX;
      const sy = e.clientY;
      clearTimers();
      longPressTimerRef.current = window.setTimeout(() => {
        setActiveDraft(null);
        openColorWheelAt(sx, sy);
      }, 460);
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDraft({ id: `el-${Date.now()}`, tool, color, width: strokeWidth, points: [pt] });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panDragRef.current) {
      const d = panDragRef.current;
      setPanOffset({ x: d.origX + (e.clientX - d.startX), y: d.origY + (e.clientY - d.startY) });
      return;
    }
    const rawPt = getWorldPoint(e.clientX, e.clientY, false);
    if (movingElRef.current) {
      const mv = movingElRef.current;
      const dx = rawPt.x - mv.startPt.x;
      const dy = rawPt.y - mv.startPt.y;
      if (Math.hypot(dx, dy) > 3) mv.moved = true;
      setElements((prev) =>
        prev.map((el, idx) =>
          idx === mv.index
            ? { ...el, points: mv.origPoints.map((op) => ({ x: op.x + dx, y: op.y + dy })) }
            : el
        )
      );
      return;
    }

    if (!activeDraft) {
      const ctx = canvasRef.current?.getContext('2d') || null;
      setHoverSelectable(leinwandZeichenEngine.findeGetroffenesElement(elements, rawPt, ctx, tool !== 'select') !== -1);
      return;
    }

    const pt = getWorldPoint(e.clientX, e.clientY, true);
    if (Math.hypot(pt.x - activeDraft.points[0].x, pt.y - activeDraft.points[0].y) > 8 && longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    setActiveDraft((prev) => {
      if (!prev) return null;
      const updated =
        prev.tool === 'pen' || prev.tool === 'eraser'
          ? { ...prev, points: [...prev.points, pt] }
          : { ...prev, points: [prev.points[0], pt] };

      if (updated.tool === 'pen' && updated.points.length > 12) {
        if (holdSnapTimerRef.current !== null) window.clearTimeout(holdSnapTimerRef.current);
        holdSnapTimerRef.current = window.setTimeout(() => {
          setActiveDraft((curr) => (curr && curr.tool === 'pen' ? leinwandZeichenEngine.erkenneGehalteneForm(curr) || curr : curr));
        }, 420);
      }
      return updated;
    });
  };

  const handlePointerUp = () => {
    clearTimers();
    if (panDragRef.current) { panDragRef.current = null; return; }
    if (movingElRef.current) {
      const mv = movingElRef.current;
      movingElRef.current = null;
      const el = elements[mv.index];
      if (!mv.moved && el && (el.tool === 'text' || el.tool === 'card')) openTextEditorForElement(el);
      return;
    }
    if (!activeDraft) return;
    setElements((prev) => [...prev, activeDraft]);
    setRedoStack([]);
    setActiveDraft(null);
  };

  const buildExportCanvas = useCallback((): HTMLCanvasElement | null => {
    const box = containerRef.current;
    const live = canvasRef.current;
    if (!box || !live) return null;
    const rect = box.getBoundingClientRect();
    return leinwandZeichenEngine.erstelleVollbildExportLeinwand({
      baseWidth: Math.max(live.width, Math.round(rect.width) || 1200),
      baseHeight: Math.max(live.height, Math.round(rect.height) || 800),
      elements,
      bgImage,
      bgLayout: bgLayout || bgLayoutRef.current,
      paperMood,
      currentPanOffset: panOffset,
    });
  }, [elements, bgImage, bgLayout, paperMood, panOffset]);

  const handleSendBoardToCurrentChat = () => {
    const expCanvas = buildExportCanvas();
    if (!expCanvas) return;
    expCanvas.toBlob((blob) => {
      if (!blob) return;
      const slug = (activePage?.title || 'skizze').toLowerCase().replace(/[^a-z0-9äöüß]+/gi, '-');
      const file = new File([blob], `${slug}-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`, { type: 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
      setSentFeedback(true);
      window.setTimeout(() => setSentFeedback(false), 2200);
      onSendToChatReady?.();
    }, 'image/png');
  };

  const handleStartRollerDialog = (chosenModelKey = skizzenRollerBruecke.ladeGewaeltesKiModell()) => {
    flushActivePageToStore(false);
    const expCanvas = buildExportCanvas();
    if (!expCanvas) return;
    expCanvas.toBlob((blob) => {
      if (!blob) return;
      const slug = (activePage?.title || 'skizze').toLowerCase().replace(/[^a-z0-9äöüß]+/gi, '-');
      const file = new File([blob], `${slug}.png`, { type: 'image/png' });
      const modusDef = skizzenModusKatalog.holeModus(modus);
      const prompt = modusDef.baueRollerPrompt(activePage?.title || 'Blatt', activeFolder?.name || 'Mappe', myThoughts);
      skizzenRollerBruecke.starteRollerGespraech({
        pageId: activePage.id,
        pageTitle: activePage.title,
        folderName: activeFolder?.name || 'Mappe',
        modus,
        linkedConversationId,
        selectedModelKey: chosenModelKey,
        prompt,
        sketchFile: file,
      });
    }, 'image/png');
  };

  const handleDownloadPng = () => {
    const expCanvas = buildExportCanvas();
    if (!expCanvas) return;
    expCanvas.toBlob((blob) => {
      if (!blob) return;
      const safe = (activePage?.title || 'Skizze').replace(/\s+/g, '_');
      void (async () => {
        const fileName = `${safe}.png`;
        try { if (await saveImageBlobOnAndroidNative(blob, fileName)) return; } catch {}
        const home = await saveBlobToMatrixelHome(blob, fileName, defaultOsSpeicherortSpeicher.gibOrdner('atelier'));
        if (home.ok) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      })();
    }, 'image/png');
  };

  const activeMoodSpec = PAPIER_STIMMUNGEN[paperMood] || PAPIER_STIMMUNGEN.ivory;
  const cursorCss = stiftZeiger.ermittleCursor(tool, color, strokeWidth, Boolean(panDragRef.current) || spacePressed, hoverSelectable, modus);

  return (
    <div
      id="mx-skizzen-atelier-insel"
      ref={containerRef}
      data-mx-studio-island="true"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer?.types.includes(MATRIXEL_FILE_DND_MIME)) {
          try {
            const parsed = JSON.parse(e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME)) as { relPath?: string };
            if (parsed?.relPath) {
              void defaultFileManagerClient.readAsBrowserFile(parsed.relPath, false).then((r) => {
                if (r.ok && r.file && r.file.type.startsWith('image/')) loadImageFromBlob(r.file);
              });
            }
          } catch {}
          return;
        }
        const f = e.dataTransfer?.files?.[0];
        if (f && f.type.startsWith('image/')) loadImageFromBlob(f);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openColorWheelAt(e.clientX, e.clientY);
      }}
      style={{ backgroundColor: activeMoodSpec.bgHex }}
      className="absolute inset-0 z-10 overflow-hidden select-none"
    >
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

      {isToolbarCollapsed ? (
        <div
          data-mx-tint="studio"
          style={{
            top: Capacitor.isNativePlatform() ? 'max(2.35rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' : '0.75rem',
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            color: '#FFFFFF',
          }}
          className="absolute right-3 z-20 flex items-center gap-1 px-2.5 py-1.5 rounded-full backdrop-blur-md border border-white/15 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setIsToolbarCollapsed(false);
              window.dispatchEvent(new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: false } }));
              window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: false } }));
            }}
            style={{ backgroundColor: 'transparent', color: '#F8FAFC' }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold hover:bg-white/15 transition"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Menü</span>
          </button>
          <div className="h-4 w-px bg-white/20" />
          <button
            type="button"
            onClick={handleSendBoardToCurrentChat}
            style={{ backgroundColor: '#D97706', color: '#FFFFFF' }}
            className="flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold shadow-xs hover:brightness-110 transition"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{sentFeedback ? '✅ Im Chat!' : 'In Chat'}</span>
          </button>
        </div>
      ) : (
        <SkizzenWerkzeugLeiste
          activeFolderName={activeFolder?.name || 'Mappe'}
          activePageTitle={activePage?.title || 'Blatt'}
          modus={modus}
          onChangeModus={handleModusWechsel}
          tool={tool}
          onChangeTool={setTool}
          color={color}
          onChangeColor={setColor}
          activeStamp={activeStamp}
          onSelectStamp={setActiveStamp}
          paperMood={paperMood}
          onChangePaperMood={setPaperMood}
          paperPattern={paperPattern}
          onChangePaperPattern={setPaperPattern}
          magnetSnap={magnetSnap}
          onToggleMagnetSnap={() => setMagnetSnap((v) => !v)}
          selectedElId={selectedElId}
          onDeleteSelectedElement={loescheMarkiertesElement}
          canUndo={elements.length > 0}
          canRedo={redoStack.length > 0}
          onUndo={() =>
            setElements((prev) => {
              if (!prev.length) return prev;
              setRedoStack((r) => [prev.slice(-1), ...r]);
              return prev.slice(0, -1);
            })
          }
          onRedo={() =>
            setRedoStack((prev) => {
              if (!prev.length) return prev;
              const [first, ...rest] = prev;
              setElements((e) => [...e, ...first]);
              return rest;
            })
          }
          onClearPage={() => {
            if (elements.length > 0 || bgDataUrl) {
              setRedoStack((r) => [elements, ...r]);
              setElements([]);
              setBgDataUrl(null);
              setBgLayout(null);
              bgLayoutRef.current = null;
              setSelectedElId(null);
            }
          }}
          onOpenAlbum={() => {
            flushActivePageToStore(false);
            setAlbumOpen(true);
          }}
          onQuickNewPage={() => handleQuickNewPage(store.activeFolderId)}
          thoughtsOpen={thoughtsOpen}
          onToggleThoughts={() => setThoughtsOpen((v) => !v)}
          onTriggerImageUpload={() => (Capacitor.isNativePlatform()
      ? fileInputRef.current?.click()
      : void defaultMxDateiDialog
          .openFile({
            title: 'Bild ins Skizzenatelier laden',
            initialDir: 'Atelier',
            acceptExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.svg'],
          })
          .then((r) => {
            if (r?.file) loadImageFromBlob(r.file);
          }))}
          savedBadge={savedBadge}
          onSaveExplicit={() => flushActivePageToStore(true)}
          onDownloadPng={handleDownloadPng}
          sentFeedback={sentFeedback}
          onSendToCurrentChat={handleSendBoardToCurrentChat}
          onStartRollerModeDialog={() => handleStartRollerDialog()}
          onEnterZenMode={() => {
            setIsToolbarCollapsed(true);
            window.dispatchEvent(new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: true } }));
            window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: true } }));
          }}
          containerRef={containerRef}
        />
      )}

      {/* PHILOSOPHIE-ÜBERRASCHUNG: 3 klassische Denkbühnen auf leeren Blättern */}
      {modus === 'philosoph' && elements.length === 0 && !bgDataUrl && !isToolbarCollapsed && (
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
                setElements(
                  skizzenModusKatalog.erstellePhilosophieVorlage(
                    id,
                    box?.width || 1100,
                    box?.height || 700
                  )
                );
              }}
              className="rounded-xl px-2.5 py-1 font-bold transition"
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {/* SCHWEBENDE SCHNELL-AKTION BEI MARKIERTEM STRICH */}
      {selectedElId && (
        <div
          data-mx-tint="studio"
          className="absolute bottom-3 right-3 z-20 flex items-center gap-2 rounded-2xl bg-slate-900 text-white px-3.5 py-2 shadow-2xl border border-sky-400/40 text-xs"
        >
          <span>Strich markiert (ziehen zum Verschieben)</span>
          <button
            type="button"
            onClick={loescheMarkiertesElement}
            style={{ backgroundColor: '#DC2626', color: '#FFFFFF' }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-bold hover:opacity-90"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Komplett löschen</span>
          </button>
        </div>
      )}

      {/* MEHRZEILIGER TEXT- & KÄRTCHEN-EDITOR */}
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
                  onClick={() => setTextFontSize(fs)}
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
            onChange={(e) => setTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                commitTextEditor();
              } else if (e.key === 'Escape') {
                setTextEditor(null);
                setTextDraft('');
              }
            }}
            placeholder="Schreiben… (Strg+Enter oder Fertig)"
            style={{ color: '#0F172A', backgroundColor: '#F8FAFC' }}
            className="rounded-xl border border-slate-200 p-2 text-sm font-semibold outline-none resize-both"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              data-insel-btn="werkzeug"
              onClick={() => { setTextEditor(null); setTextDraft(''); }}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={commitTextEditor}
              style={{ backgroundColor: '#D97706', color: '#FFFFFF' }}
              className="px-3 py-1 rounded-lg text-xs font-bold"
            >
              Fertig
            </button>
          </div>
        </div>
      )}

      {/* 360°-FARBRAD */}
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
                    setColor(hex);
                    if (tool === 'eraser' || tool === 'select') setTool('pen');
                    setWheelPos(null);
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
                    setColor(bw);
                    if (tool === 'eraser' || tool === 'select') setTool('pen');
                    setWheelPos(null);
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
                    setStrokeWidth(w);
                    setWheelPos(null);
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

      {thoughtsOpen && (
        <GedankenBuchLeiste
          pageId={activePage?.id || 'blatt'}
          pageTitle={activePage?.title || 'Blatt'}
          folderName={activeFolder?.name || 'Mappe'}
          modus={modus}
          linkedConversationId={linkedConversationId}
          myThoughts={myThoughts}
          aiReflection={aiReflection}
          onChangeMyThoughts={setMyThoughts}
          onChangeAiReflection={setAiReflection}
          onStartRollerDialog={(mKey) => handleStartRollerDialog(mKey)}
          onSendToCurrentChat={handleSendBoardToCurrentChat}
          onClose={() => setThoughtsOpen(false)}
        />
      )}

      {albumOpen && (
        <MappenAlbumFenster
          store={store}
          onClose={() => setAlbumOpen(false)}
          onSelectPage={handleSelectPage}
          onSelectFolder={handleSelectFolder}
          onCreatePage={(fldId) => handleQuickNewPage(fldId)}
          onDuplicatePage={(pid) =>
            setStore((prev) => {
              const dup = mappenVerwaltung.blattDuplizieren(prev, pid);
              if (dup.page) hydratePageState(dup.page);
              return dup.store;
            })
          }
          onMovePageToFolder={(pid, targetFld) =>
            setStore((prev) => mappenVerwaltung.blattInMappeVerschieben(prev, pid, targetFld))
          }
          onDeletePage={(pid) =>
            setStore((prev) => {
              const blattZumRetten = prev.pages.find((p) => p.id === pid);
              if (blattZumRetten) {
                const mappe = prev.folders.find((f) => f.id === blattZumRetten.folderId);
                void defaultOsUniversalTrashClient.legeSkizzeInPapierkorb(blattZumRetten, mappe);
              }
              const next = mappenVerwaltung.blattLoeschen(prev, pid);
              const nextActive = next.pages.find((p) => p.id === next.activePageId) || next.pages[0];
              if (nextActive) hydratePageState(nextActive);
              return next;
            })
          }
          onRenamePage={(pid, nextTitle) =>
            setStore((prev) => mappenVerwaltung.blattAktualisieren(prev, pid, { title: nextTitle }))
          }
          onCreateFolder={(name) =>
            setStore((prev) => {
              const next = mappenVerwaltung.mappeAnlegen(prev, name);
              const nextActive = next.pages.find((p) => p.id === next.activePageId);
              if (nextActive) hydratePageState(nextActive);
              return next;
            })
          }
          searchPages={(q) => mappenVerwaltung.blaetterDurchsuchen(store, q)}
        />
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ cursor: cursorCss }}
        className="w-full h-full touch-none block"
      />
    </div>
  );
};
