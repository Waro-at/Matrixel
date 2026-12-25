import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultFileManagerClient } from '../fileManager/fileManagerClient';
import { defaultMxDateiDialog } from '../fileManager/MxDateiDialog';
import { skizzenUebergabePuffer } from './SkizzenUebergabePuffer';
import { NotesBoardActionReceiptBus } from '../../services/notes/NotesBoardActionReceiptBus';
import './skizzenAtelierInsel.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronDown, MessageSquarePlus } from 'lucide-react';
import {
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
import { skizzenBildEngine, type AuswahlRechteck } from './SkizzenBildUndAusschnittEngine';
import { useSkizzenPointerSteuerung } from './useSkizzenPointerSteuerung';
import { useSkizzenExportUndMappenAktionen } from './useSkizzenExportUndMappenAktionen';
import { useSkizzenTastaturUndAusschnitt } from './useSkizzenTastaturUndAusschnitt';
import { stiftZeiger } from './StiftZeiger';
import { skizzenRollerBruecke } from './SkizzenRollerBruecke';
import { SkizzenWerkzeugLeiste } from './SkizzenWerkzeugLeiste';
import { SkizzenAtelierOverlays, type TextEditorState } from './SkizzenAtelierOverlays';
import { MappenAlbumFenster } from './MappenAlbumFenster';
import { GedankenBuchLeiste } from './GedankenBuchLeiste';

export interface SkizzenAtelierBuehneProps {
  onSendToChatReady?: () => void;
}

export const SkizzenAtelierBuehne: React.FC<SkizzenAtelierBuehneProps> = ({ onSendToChatReady }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [store, setStore] = useState<SkizzenMappenSpeicher>(() => mappenVerwaltung.laden());
  const storeRef = useRef<SkizzenMappenSpeicher>(store);
  useEffect(() => { storeRef.current = store; }, [store]);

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
  const [cropRect, setCropRect] = useState<AuswahlRechteck | null>(null);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [isToolbarCollapsed, setIsToolbarCollapsed] = useState(false);
  const [isTopHeaderCollapsed, setIsTopHeaderCollapsed] = useState<boolean>(() =>
    typeof document !== 'undefined' ? !document.querySelector('header.mx-header') : false
  );

  useEffect(() => {
    const syncTopState = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ collapsed?: boolean }> | undefined)?.detail;
      if (typeof detail?.collapsed === 'boolean') {
        setIsTopHeaderCollapsed(detail.collapsed);
        return;
      }
      const hdrMissing = !document.querySelector('header.mx-header');
      const fsActive = Boolean(document.fullscreenElement);
      setIsTopHeaderCollapsed(hdrMissing || fsActive || Capacitor.isNativePlatform());
    };
    syncTopState();
    window.addEventListener('matrixel:toggle-top-header', syncTopState);
    document.addEventListener('fullscreenchange', syncTopState);
    return () => {
      window.removeEventListener('matrixel:toggle-top-header', syncTopState);
      document.removeEventListener('fullscreenchange', syncTopState);
    };
  }, []);
  const [sentFeedback, setSentFeedback] = useState(false);
  const [savedBadge, setSavedBadge] = useState(false);
  const [wheelPos, setWheelPos] = useState<Punkt | null>(null);
  const [textEditor, setTextEditor] = useState<TextEditorState | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [textFontSize, setTextFontSize] = useState<number>(24);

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
      cropRect,
      modus,
    });
  }, [elements, activeDraft, bgImage, bgLayout, paperMood, paperPattern, panOffset, selectedElId, cropRect, modus]);

  useEffect(() => {
    skizzenBildEngine.setzeNeuzeichnenCallback(() => renderLive());
    return () => skizzenBildEngine.setzeNeuzeichnenCallback(null);
  }, [renderLive]);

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

  // Synchroner Direkt-Flush (funktioniert 100 % zuverlaessig auch beim Unmount / Blattwechsel!)
  const flushActivePageToStore = useCallback(
    (explicitToast = false): SkizzenMappenSpeicher => {
      const thumb = canvasRef.current ? leinwandZeichenEngine.erstelleMiniVorschau(canvasRef.current) : null;
      const aktStore = storeRef.current;
      const gesichert = mappenVerwaltung.blattAktualisieren(aktStore, aktStore.activePageId, {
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
      });
      storeRef.current = gesichert;
      setStore(gesichert);
      if (explicitToast) {
        setSavedBadge(true);
        window.setTimeout(() => setSavedBadge(false), 1500);
      }
      return gesichert;
    },
    [elements, bgDataUrl, bgLayout, paperMood, paperPattern, modus, linkedConversationId, myThoughts, aiReflection]
  );

  const flushActivePageRef = useRef(flushActivePageToStore);
  useEffect(() => { flushActivePageRef.current = flushActivePageToStore; }, [flushActivePageToStore]);

  useEffect(() => {
    const tmr = window.setTimeout(() => { flushActivePageToStore(false); }, 280);
    return () => window.clearTimeout(tmr);
  }, [flushActivePageToStore]);

  useEffect(() => {
    const onVisibilityHide = () => {
      if (document.visibilityState === 'hidden') flushActivePageRef.current(false);
    };
    document.addEventListener('visibilitychange', onVisibilityHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityHide);
      flushActivePageRef.current(false);
    };
  }, []);

  const { loescheMarkiertesElement, dupliziereMarkiertesElement, fuehreAusschnittAktionAus } =
    useSkizzenTastaturUndAusschnitt({
      containerRef,
      elements,
      setElements,
      setRedoStack,
      selectedElId,
      setSelectedElId,
      cropRect,
      setCropRect,
      bgImage,
      bgLayout,
      paperMood,
      panOffset,
      setSpacePressed,
      setIsToolbarCollapsed,
      setToolToSelect: () => setTool('select'),
    });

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
        const frisch = mappenVerwaltung.laden();
        storeRef.current = frisch;
        setStore(frisch);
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

  useEffect(() => {
    if (!bgDataUrl) {
      setBgImage(null);
      setBgLayout(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => { if (!cancelled) setBgImage(img); };
    img.src = bgDataUrl;
    return () => { cancelled = true; };
  }, [bgDataUrl]);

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
    setCropRect(null);
  }, []);

  useEffect(() => {
    const onRestored = () => {
      const reloaded = mappenVerwaltung.laden();
      if (reloaded.activePageId !== storeRef.current.activePageId || reloaded.pages.length !== storeRef.current.pages.length) {
        storeRef.current = reloaded;
        setStore(reloaded);
        const pg = reloaded.pages.find((p) => p.id === reloaded.activePageId) || reloaded.pages[0];
        if (pg) hydratePageState(pg);
      }
    };
    window.addEventListener('matrixel:sketch-store-restored', onRestored);
    return () => window.removeEventListener('matrixel:sketch-store-restored', onRestored);
  }, [hydratePageState]);

  const {
    handleSelectPage,
    handleSelectFolder,
    handleQuickNewPage,
    handleDuplicatePage,
    handleMovePageToFolder,
    handleDeletePage,
    handleRenamePage,
    handleCreateFolder,
    handleSendBoardToCurrentChat,
    handleStartRollerDialog,
    handleDownloadPng,
  } = useSkizzenExportUndMappenAktionen({
    containerRef,
    canvasRef,
    storeRef,
    setStore,
    activePage,
    activeFolder,
    elements,
    bgImage,
    bgLayout,
    bgLayoutRef,
    paperMood,
    paperPattern,
    modus,
    panOffset,
    myThoughts,
    linkedConversationId,
    flushActivePageToStore,
    hydratePageState,
    setSentFeedback,
    onSendToChatReady,
  });

  // Jedes neue Bild landet als eigenes verschieb- & skalierbares Bild-Objekt auf dem Blatt (mehrere Bilder gleichzeitig moeglich!)
  const loadImageFromBlob = useCallback(
    async (blob: Blob, idxOffset = 0) => {
      try {
        const box = containerRef.current?.getBoundingClientRect();
        const { dataUrl, layout } = await skizzenBildEngine.komprimiereBlobZuBildObjekt(
          blob,
          box?.width || 1100,
          box?.height || 720,
          panOffset,
          idxOffset
        );
        const newId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const bildEl: ZeichenElement = {
          id: newId,
          tool: 'image',
          color: '#38BDF8',
          width: 3,
          imageDataUrl: dataUrl,
          points: [
            { x: layout.x, y: layout.y },
            { x: layout.x + layout.width, y: layout.y + layout.height },
          ],
        };
        setElements((prev) => [...prev, bildEl]);
        setRedoStack([]);
        setSelectedElId(newId);
      } catch {}
    },
    [panOffset]
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      let count = 0;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            void loadImageFromBlob(blob, count++);
          }
        }
      }
    };
    const onExternalLoadFile = (ev: Event) => {
      const f = (ev as CustomEvent<{ file?: File | Blob }>).detail?.file;
      if (f) void loadImageFromBlob(f, 0);
    };
    const unsubPuffer = skizzenUebergabePuffer.abonniereUndHoleWartendeDatei((datei) => {
      void loadImageFromBlob(datei, 0);
    });
    window.addEventListener('paste', onPaste);
    window.addEventListener('matrixel:whiteboard-load-file', onExternalLoadFile);
    return () => {
      unsubPuffer();
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('matrixel:whiteboard-load-file', onExternalLoadFile);
    };
  }, [loadImageFromBlob]);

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

  const {
    isPanning,
    hoverSelectable,
    hoverResizeCursor,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  } = useSkizzenPointerSteuerung({
    canvasRef,
    containerRef,
    elements,
    setElements,
    setRedoStack,
    activeDraft,
    setActiveDraft,
    selectedElId,
    setSelectedElId,
    cropRect,
    setCropRect,
    panOffset,
    setPanOffset,
    spacePressed,
    modus,
    magnetSnap,
    tool,
    color,
    strokeWidth,
    activeStamp,
    wheelPos,
    setWheelPos,
    openColorWheelAt,
    textEditor,
    setTextEditor,
    textDraft,
    setTextDraft,
    commitTextEditor,
    openTextEditorForElement,
  });

  const activeMoodSpec = PAPIER_STIMMUNGEN[paperMood] || PAPIER_STIMMUNGEN.ivory;
  const cursorCss =
    hoverResizeCursor ||
    stiftZeiger.ermittleCursor(tool, color, strokeWidth, isPanning || spacePressed, hoverSelectable, modus);
  const selectedEl = selectedElId ? elements.find((e) => e.id === selectedElId) || null : null;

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
                if (r.ok && r.file && NotesBoardActionReceiptBus.isLikelyImageFile(r.file)) {
                  void loadImageFromBlob(r.file, 0);
                }
              });
            }
          } catch {}
          return;
        }
        const files = Array.from(e.dataTransfer?.files ?? []);
        files.forEach((f, idx) => {
          if (NotesBoardActionReceiptBus.isLikelyImageFile(f)) void loadImageFromBlob(f, idx);
        });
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
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          files.forEach((f, idx) => void loadImageFromBlob(f, idx));
          e.currentTarget.value = '';
        }}
      />

      {isToolbarCollapsed ? (
        <div
          data-mx-tint="studio"
          style={{
            top: isTopHeaderCollapsed
              ? 'max(2.85rem, calc(env(safe-area-inset-top, 0px) + 1.65rem))'
              : '0.65rem',
          }}
          className="absolute right-3 z-20 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setIsToolbarCollapsed(false)}
            title="Skizzen-Menüleiste einblenden (Tab-Taste)"
            aria-label="Skizzen-Menüleiste einblenden"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)', color: '#F8FAFC' }}
            className="w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md border border-white/20 shadow-xl hover:scale-105 transition cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <SkizzenWerkzeugLeiste
          activeFolderName={activeFolder?.name || 'Mappe'}
          activePageTitle={activePage?.title || 'Blatt'}
          modus={modus}
          onChangeModus={handleModusWechsel}
          tool={tool}
          onChangeTool={(t) => {
            setTool(t);
            if (t !== 'crop') setCropRect(null);
          }}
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
              setCropRect(null);
            }
          }}
          onOpenAlbum={() => {
            flushActivePageToStore(false);
            setAlbumOpen(true);
          }}
          onQuickNewPage={() => handleQuickNewPage(store.activeFolderId)}
          thoughtsOpen={thoughtsOpen}
          onToggleThoughts={() => setThoughtsOpen((v) => !v)}
          onTriggerImageUpload={() =>
            Capacitor.isNativePlatform()
              ? fileInputRef.current?.click()
              : void defaultMxDateiDialog
                  .openFile({
                    title: 'Bild ins Skizzenatelier laden (mehrfach einfügbar)',
                    initialDir: 'Atelier',
                    acceptExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
                  })
                  .then((r) => {
                    if (r?.file) void loadImageFromBlob(r.file, 0);
                  })
          }
          savedBadge={savedBadge}
          onSaveExplicit={() => flushActivePageToStore(true)}
          onDownloadPng={handleDownloadPng}
          sentFeedback={sentFeedback}
          onSendToCurrentChat={handleSendBoardToCurrentChat}
          onStartRollerModeDialog={() => handleStartRollerDialog()}
          onEnterZenMode={() => {
            setIsToolbarCollapsed(true);
          }}
          isFullscreenTop={isTopHeaderCollapsed}
          containerRef={containerRef}
        />
      )}

      <SkizzenAtelierOverlays
        modus={modus}
        isEmptyPage={elements.length === 0 && !bgDataUrl}
        isToolbarCollapsed={isToolbarCollapsed}
        containerRef={containerRef}
        onApplyTemplate={setElements}
        selectedEl={selectedEl}
        onDuplicateSelectedElement={dupliziereMarkiertesElement}
        onDeleteSelectedElement={loescheMarkiertesElement}
        cropRect={cropRect}
        panOffset={panOffset}
        onCopyCropArea={() => fuehreAusschnittAktionAus(false)}
        onCutCropArea={() => fuehreAusschnittAktionAus(true)}
        onCancelCropArea={() => setCropRect(null)}
        textEditor={textEditor}
        textDraft={textDraft}
        textFontSize={textFontSize}
        onChangeTextDraft={setTextDraft}
        onChangeTextFontSize={setTextFontSize}
        onCommitTextEditor={commitTextEditor}
        onCancelTextEditor={() => { setTextEditor(null); setTextDraft(''); }}
        wheelPos={wheelPos}
        color={color}
        tool={tool}
        strokeWidth={strokeWidth}
        onPickWheelColor={(hex) => {
          setColor(hex);
          if (tool === 'eraser' || tool === 'select' || tool === 'crop') setTool('pen');
          setWheelPos(null);
        }}
        onPickWheelStrokeWidth={(w) => {
          setStrokeWidth(w);
          setWheelPos(null);
        }}
      />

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
          onDuplicatePage={handleDuplicatePage}
          onMovePageToFolder={handleMovePageToFolder}
          onDeletePage={handleDeletePage}
          onRenamePage={handleRenamePage}
          onCreateFolder={handleCreateFolder}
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
