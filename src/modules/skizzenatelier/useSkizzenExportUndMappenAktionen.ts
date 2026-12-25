import type React from 'react';
import { useCallback } from 'react';
import { defaultOsSpeicherortSpeicher } from '../../core/os/storage/OsSpeicherortSpeicher';
import { defaultOsUniversalTrashClient } from '../../core/os/trash/OsUniversalTrashClient';
import { saveBlobToMatrixelHome, saveImageBlobOnAndroidNative } from '../../utils/exportFile';
import { leinwandZeichenEngine } from './LeinwandZeichenEngine';
import { mappenVerwaltung } from './MappenVerwaltung';
import type {
  HintergrundBildLayout,
  PapierLineaturId,
  PapierStimmungId,
  Punkt,
  SkizzenBlatt,
  SkizzenMappe,
  SkizzenMappenSpeicher,
  SkizzenModusId,
  ZeichenElement,
} from './SkizzenModelle';
import { skizzenModusKatalog } from './SkizzenModusProfile';
import { skizzenRollerBruecke } from './SkizzenRollerBruecke';

export interface UseSkizzenExportUndMappenParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  storeRef: React.MutableRefObject<SkizzenMappenSpeicher>;
  setStore: React.Dispatch<React.SetStateAction<SkizzenMappenSpeicher>>;
  activePage: SkizzenBlatt;
  activeFolder: SkizzenMappe;
  elements: ZeichenElement[];
  bgImage: HTMLImageElement | null;
  bgLayout: HintergrundBildLayout | null;
  bgLayoutRef: React.MutableRefObject<HintergrundBildLayout | null>;
  paperMood: PapierStimmungId;
  paperPattern: PapierLineaturId;
  modus: SkizzenModusId;
  panOffset: Punkt;
  myThoughts: string;
  linkedConversationId: string | null;
  flushActivePageToStore: (explicitToast?: boolean) => SkizzenMappenSpeicher;
  hydratePageState: (target: SkizzenBlatt) => void;
  setSentFeedback: React.Dispatch<React.SetStateAction<boolean>>;
  onSendToChatReady?: () => void;
}

export function useSkizzenExportUndMappenAktionen(params: UseSkizzenExportUndMappenParams) {
  const {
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
  } = params;

  const handleSelectPage = (pageId: string) => {
    const basis = flushActivePageToStore(false);
    const target = basis.pages.find((p) => p.id === pageId);
    if (!target) return;
    hydratePageState(target);
    const next = mappenVerwaltung.speichern({ ...basis, activePageId: target.id, activeFolderId: target.folderId });
    storeRef.current = next;
    setStore(next);
  };

  const handleSelectFolder = (folderId: string) => {
    const basis = flushActivePageToStore(false);
    const inFolder = basis.pages.filter((p) => p.folderId === folderId);
    if (inFolder.length === 0) {
      const created = mappenVerwaltung.neuesBlattAnlegen(basis, folderId, paperMood, paperPattern, modus);
      hydratePageState(created.page);
      storeRef.current = created.store;
      setStore(created.store);
      return;
    }
    const target = inFolder[inFolder.length - 1];
    hydratePageState(target);
    const next = mappenVerwaltung.speichern({ ...basis, activeFolderId: folderId, activePageId: target.id });
    storeRef.current = next;
    setStore(next);
  };

  const handleQuickNewPage = (folderId = storeRef.current.activeFolderId) => {
    const basis = flushActivePageToStore(false);
    const created = mappenVerwaltung.neuesBlattAnlegen(basis, folderId, paperMood, paperPattern, modus);
    hydratePageState(created.page);
    storeRef.current = created.store;
    setStore(created.store);
  };

  const handleDuplicatePage = (pid: string) => {
    const dup = mappenVerwaltung.blattDuplizieren(storeRef.current, pid);
    if (dup.page) hydratePageState(dup.page);
    storeRef.current = dup.store;
    setStore(dup.store);
  };

  const handleMovePageToFolder = (pid: string, targetFld: string) => {
    const next = mappenVerwaltung.blattInMappeVerschieben(storeRef.current, pid, targetFld);
    storeRef.current = next;
    setStore(next);
  };

  const handleDeletePage = (pid: string) => {
    const blattZumRetten = storeRef.current.pages.find((p) => p.id === pid);
    if (blattZumRetten) {
      const mappe = storeRef.current.folders.find((f) => f.id === blattZumRetten.folderId);
      void defaultOsUniversalTrashClient.legeSkizzeInPapierkorb(blattZumRetten, mappe);
    }
    const next = mappenVerwaltung.blattLoeschen(storeRef.current, pid);
    const nextActive = next.pages.find((p) => p.id === next.activePageId) || next.pages[0];
    if (nextActive) hydratePageState(nextActive);
    storeRef.current = next;
    setStore(next);
  };

  const handleRenamePage = (pid: string, nextTitle: string) => {
    const next = mappenVerwaltung.blattAktualisieren(storeRef.current, pid, { title: nextTitle });
    storeRef.current = next;
    setStore(next);
  };

  const handleCreateFolder = (name: string) => {
    const next = mappenVerwaltung.mappeAnlegen(storeRef.current, name);
    const nextActive = next.pages.find((p) => p.id === next.activePageId);
    if (nextActive) hydratePageState(nextActive);
    storeRef.current = next;
    setStore(next);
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
  }, [containerRef, canvasRef, elements, bgImage, bgLayout, bgLayoutRef, paperMood, panOffset]);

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

  return {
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
  };
}
