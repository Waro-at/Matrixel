import { istNotepadTextDatei, oeffneDateiImNotepadDock } from '../../apps/notepad/NotepadDockApp';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MediaplayerDockApp,
  detectMediaKind,
  type MediaTrackItem,
} from '../../apps/mediaplayer/MediaplayerDockApp';
import { UniversalVorschauDockApp } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultOsDockAppRegistry } from '../osDock/OsDockAppRegistry';
import {
  sortiereDateiEintraege,
  type DateiSortierModus,
} from './DateiKontextMenue';
import {
  defaultDateiZwischenablage,
  type DateiClipboardEintrag,
} from './DateiZwischenablage';
import {
  defaultFileManagerClient,
  type DirectoryListingResponse,
  type HumanFilePreviewPayload,
  type MatrixelFileItem,
} from './fileManagerClient';
import type { DateiAnsichtModus } from './HeimatOrdnerKopfLeiste';
import { isNativeAndroidApp } from './tabletHomeVaultAdapter';

export const KERN_HAUPTORDNER = ['Gemeinsam', 'Wechselmedien', 'Apps', 'Privat', 'Papierkorb'];
const ANSICHT_SPEICHER_KEY = 'mx.fm.viewMode.v1';

export interface DateimanagerPickerConfig {
  mode: 'openFile' | 'saveFile' | 'pickFolder';
  acceptExtensions?: string[];
  forAi?: boolean;
  onSelectFile?: (item: MatrixelFileItem | null) => void;
  onConfirmFile?: (item: MatrixelFileItem) => void;
  onConfirmImportedRelPath?: (relPath: string) => void;
  onCurrentDirChange?: (relDir: string) => void;
}

export interface UseDateimanagerControllerParams {
  initialRelPath: string;
  onDirMetaChange?: (relDir: string) => void;
  allowSplitView: boolean;
  isSecondarySplitPane: boolean;
  listenGlobalNavEvent: boolean;
  pickerConfig?: DateimanagerPickerConfig;
}

export function useDateimanagerController({
  initialRelPath,
  onDirMetaChange,
  allowSplitView,
  isSecondarySplitPane,
  listenGlobalNavEvent,
  pickerConfig,
}: UseDateimanagerControllerParams) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [paneWidth, setPaneWidth] = useState<number>(520);
  const [currentDir, setCurrentDir] = useState<string>(initialRelPath);
  const [showingLinuxDownloads, setShowingLinuxDownloads] = useState(false);
  const [listing, setListing] = useState<DirectoryListingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [suchFilter, setSuchFilter] = useState('');
  const [selectedRelPath, setSelectedRelPath] = useState<string | null>(null);
  const [splitAktiv, setSplitAktiv] = useState(false);
  const [clipboardItem, setClipboardItem] = useState<DateiClipboardEintrag | null>(() =>
    defaultDateiZwischenablage.gibEintrag()
  );
  const [isPinnedDir, setIsPinnedDir] = useState<boolean>(() =>
    defaultDateiZwischenablage.istFavorit(initialRelPath)
  );
  const [lastTrashed, setLastTrashed] = useState<{
    trashRelPath: string;
    originalRelPath: string;
  } | null>(null);
  const [createKind, setCreateKind] = useState<'folder' | 'note' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [activePreview, setActivePreview] = useState<HumanFilePreviewPayload | null>(null);
  const [ansichtModus, setAnsichtModus] = useState<DateiAnsichtModus>('liste');
  const [sortModus, setSortModus] = useState<DateiSortierModus>('name');
  const [ctxMenu, setCtxMenu] = useState<{
    item: MatrixelFileItem;
    x: number;
    y: number;
  } | null>(null);

  const showTempNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3400);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (typeof w === 'number' && w > 0) setPaneWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const loadDir = useCallback(
    async (targetDir: string) => {
      if (pickerConfig?.forAi && targetDir.toLowerCase().startsWith('privat')) {
        showTempNotice('🔒 Privat ist für jede KI gesperrt.');
        return;
      }
      setShowingLinuxDownloads(false);
      setLoading(true);
      try {
        const data = await defaultFileManagerClient.list(targetDir);
        if (data.ok) {
          setListing(data);
          setCurrentDir(data.currentRelDir);
          setSelectedRelPath(null);
          pickerConfig?.onSelectFile?.(null);
          pickerConfig?.onCurrentDirChange?.(data.currentRelDir);
          onDirMetaChange?.(data.currentRelDir);
          setIsPinnedDir(defaultDateiZwischenablage.istFavorit(data.currentRelDir));
        } else {
          showTempNotice(data.error || t('os.fm.errLoadFolder'));
        }
      } catch {
        showTempNotice(t('os.fm.errServerBridge'));
      } finally {
        setLoading(false);
      }
    },
    [t, pickerConfig, onDirMetaChange, showTempNotice]
  );

  const ladeAnsichtModusFuerBenutzer = useCallback(async () => {
    const paket = defaultOsZustandsClient.leseSynchron<DateiAnsichtModus>(
      'user',
      ANSICHT_SPEICHER_KEY
    );
    const modus = paket?.data;
    if (modus === 'liste' || modus === 'kacheln' || modus === 'kompakt') {
      setAnsichtModus(modus);
    }
  }, []);

  useEffect(() => {
    void loadDir(initialRelPath);
    void ladeAnsichtModusFuerBenutzer();
  }, [initialRelPath]);

  useEffect(() => {
    return defaultDateiZwischenablage.subscribe(() => {
      setClipboardItem(defaultDateiZwischenablage.gibEintrag());
      setIsPinnedDir(defaultDateiZwischenablage.istFavorit(currentDir));
    });
  }, [currentDir]);

  useEffect(() => {
    let gemerkteUserId = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
    return defaultOsBenutzerDomain.subscribe(() => {
      const neueUserId = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
      if (neueUserId !== gemerkteUserId) {
        gemerkteUserId = neueUserId;
        setLastTrashed(null);
        setActivePreview(null);
        void ladeAnsichtModusFuerBenutzer();
        void loadDir('');
      }
    });
  }, [loadDir, ladeAnsichtModusFuerBenutzer]);

  useEffect(() => {
    const onRefresh = () => {
      if (!showingLinuxDownloads) void loadDir(currentDir);
    };
    const onNav = (ev: Event) => {
      if (!listenGlobalNavEvent) return;
      const dir = (ev as CustomEvent<{ dir?: string }>).detail?.dir ?? '';
      void loadDir(dir);
    };
    window.addEventListener('matrixel:fm-navigate', onNav);
    window.addEventListener('matrixel:files-changed', onRefresh);
    window.addEventListener('matrixel:workspace-config-changed', onRefresh);
    return () => {
      window.removeEventListener('matrixel:fm-navigate', onNav);
      window.removeEventListener('matrixel:files-changed', onRefresh);
      window.removeEventListener('matrixel:workspace-config-changed', onRefresh);
    };
  }, [currentDir, loadDir, listenGlobalNavEvent, showingLinuxDownloads]);

  const handleCopyOrMove = useCallback(
    async (srcRelPath: string, destDir: string, mode: 'copy' | 'move') => {
      const res = await defaultFileManagerClient.copyOrMove(srcRelPath, destDir, mode, currentDir);
      if (res.ok) {
        setListing(res);
        showTempNotice(
          mode === 'move'
            ? `📦 Verschoben nach /${destDir || 'Heimat'}`
            : `📋 Kopiert nach /${destDir || 'Heimat'}`
        );
      } else {
        showTempNotice(res.error || 'Datei-Operation fehlgeschlagen.');
      }
    },
    [currentDir, showTempNotice]
  );

  const handlePasteClipboard = useCallback(async () => {
    const clip = defaultDateiZwischenablage.gibEintrag();
    if (!clip || currentDir === 'Papierkorb') return;
    await handleCopyOrMove(clip.relPath, currentDir, clip.mode);
    if (clip.mode === 'move') defaultDateiZwischenablage.leere();
  }, [currentDir, handleCopyOrMove]);

  const handleCycleAnsicht = () => {
    const reihenfolge: DateiAnsichtModus[] = ['liste', 'kacheln', 'kompakt'];
    const naechste = reihenfolge[(reihenfolge.indexOf(ansichtModus) + 1) % reihenfolge.length];
    setAnsichtModus(naechste);
    void defaultOsZustandsClient.schreibe('user', ANSICHT_SPEICHER_KEY, naechste);
  };

  const handleToggleAllZeroTrust = async () => {
    const nextPolicy = listing?.defaultPolicy === 'zero-trust' ? 'garden-open' : 'zero-trust';
    const nextCfg = defaultWorkspaceFolderDomain.updateDefaultPolicy(nextPolicy);
    await defaultWorkspaceFolderDomain.applyToServer(nextCfg);
    await loadDir(currentDir);
    showTempNotice(
      nextPolicy === 'zero-trust' ? t('os.fm.noticeAllLocked') : t('os.fm.noticeGardenOpen')
    );
  };

  const handleCreateSubmit = async () => {
    const clean = draftName.trim();
    if (!clean || !createKind) return;
    if (createKind === 'folder') {
      const res = await defaultFileManagerClient.createFolder(currentDir, clean);
      if (res.ok) setListing(res);
      else showTempNotice(res.error || t('os.fm.errCreate'));
    } else {
      const fileName = clean.includes('.') ? clean : `${clean}.md`;
      const rel = currentDir ? `${currentDir}/${fileName}` : fileName;
      const res = await defaultFileManagerClient.writeTextFile(rel, `# ${clean}\n\n`);
      if (res.ok) {
        setListing(res);
        const prev = await defaultFileManagerClient.fetchHumanPreview(rel);
        if (prev.ok) setActivePreview(prev);
      }
    }
    setDraftName('');
    setCreateKind(null);
  };

  const openQuickLook = useCallback(
    async (relPath: string) => {
      const prev = await defaultFileManagerClient.fetchHumanPreview(relPath);
      if (prev.ok) setActivePreview(prev);
      else showTempNotice(prev.error || 'Vorschau nicht verfügbar.');
    },
    [showTempNotice]
  );

  const handleOpenItem = async (item: MatrixelFileItem) => {
    if (item.isDir) {
      void loadDir(item.relPath);
      return;
    }

    if (pickerConfig) {
      if (pickerConfig.forAi && item.aiAccess === 'locked') {
        showTempNotice('🔒 KI-Schloss aktiv: Gesperrte Datei kann nicht an KI übergeben werden.');
        return;
      }
      pickerConfig.onSelectFile?.(item);
      if (pickerConfig.mode === 'openFile') {
        pickerConfig.onConfirmFile?.(item);
      }
      return;
    }

    if (!isNativeAndroidApp()) {
      if (istNotepadTextDatei(item.name)) {
        oeffneDateiImNotepadDock({ relPath: item.relPath, name: item.name });
        return;
      }
      const mediaKind = detectMediaKind(item.name);
      if (mediaKind) {
        const playlist: MediaTrackItem[] = (listing?.entries ?? [])
          .filter((e) => !e.isDir)
          .map((e) => {
            const k = detectMediaKind(e.name);
            return k ? { relPath: e.relPath, name: e.name, kind: k } : null;
          })
          .filter((x): x is MediaTrackItem => x !== null);
        const track: MediaTrackItem = { relPath: item.relPath, name: item.name, kind: mediaKind };
        const instanceId = `mediaplayer::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        defaultOsDockAppRegistry.register(new MediaplayerDockApp(instanceId, { track, playlist }));
        window.dispatchEvent(
          new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
        );
        defaultOsDockAppRegistry.openApp(instanceId);
        return;
      }

      const instanceId = `universal-vorschau::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      defaultOsDockAppRegistry.register(
        new UniversalVorschauDockApp(instanceId, { relPath: item.relPath, name: item.name })
      );
      window.dispatchEvent(
        new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
      );
      defaultOsDockAppRegistry.openApp(instanceId);
      return;
    }

    void openQuickLook(item.relPath);
  };

  const isTrashDir = currentDir === 'Papierkorb';
  const parentDir = currentDir.includes('/')
    ? currentDir.slice(0, currentDir.lastIndexOf('/'))
    : '';

  const gefilterteSortierteEintraege = useMemo(() => {
    const basis = (listing?.entries ?? []).filter((entry) => {
      if (pickerConfig?.forAi && entry.isDir && entry.name === 'Privat') return false;
      if (pickerConfig?.mode === 'pickFolder' && !entry.isDir) return false;
      if (
        pickerConfig?.acceptExtensions &&
        pickerConfig.acceptExtensions.length > 0 &&
        !entry.isDir
      ) {
        const lower = entry.name.toLowerCase();
        const hit = pickerConfig.acceptExtensions.some((ext) =>
          lower.endsWith(ext.toLowerCase())
        );
        if (!hit) return false;
      }
      if (suchFilter.trim()) {
        return entry.name.toLowerCase().includes(suchFilter.trim().toLowerCase());
      }
      return true;
    });
    return sortiereDateiEintraege(basis, sortModus);
  }, [listing?.entries, sortModus, suchFilter, pickerConfig]);

  const vorschauGeschwister = useMemo(
    () => gefilterteSortierteEintraege.filter((e) => !e.isDir),
    [gefilterteSortierteEintraege]
  );

  const previewIndex = activePreview
    ? vorschauGeschwister.findIndex((e) => e.relPath === activePreview.relPath)
    : -1;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'F3' && allowSplitView && !isSecondarySplitPane) {
      e.preventDefault();
      setSplitAktiv((v) => !v);
      return;
    }

    const selItem = gefilterteSortierteEintraege.find((it) => it.relPath === selectedRelPath);
    if (e.key === ' ' && selItem && !selItem.isDir) {
      e.preventDefault();
      void openQuickLook(selItem.relPath);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selItem && !isTrashDir) {
      e.preventDefault();
      defaultDateiZwischenablage.merke(selItem.relPath, selItem.name, selItem.isDir, 'copy');
      showTempNotice(`📋 „${selItem.name}“ kopiert (Strg+V zum Einfügen)`);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && selItem && !isTrashDir) {
      e.preventDefault();
      defaultDateiZwischenablage.merke(selItem.relPath, selItem.name, selItem.isDir, 'move');
      showTempNotice(`✂️ „${selItem.name}“ ausgeschnitten (Strg+V zum Verschieben)`);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !isTrashDir) {
      e.preventDefault();
      void handlePasteClipboard();
      return;
    }

    if (e.key === 'Delete' && selItem && !isTrashDir) {
      e.preventDefault();
      void (async () => {
        const res = await defaultFileManagerClient.moveToTrash(selItem.relPath, currentDir);
        if (res.ok) {
          setListing(res);
          if (res.trashedItem) setLastTrashed(res.trashedItem);
        }
      })();
    }
  };

  return {
    t,
    rootRef,
    paneWidth,
    currentDir,
    parentDir,
    isTrashDir,
    showingLinuxDownloads,
    setShowingLinuxDownloads,
    listing,
    setListing,
    loading,
    notice,
    suchFilter,
    setSuchFilter,
    selectedRelPath,
    setSelectedRelPath,
    splitAktiv,
    setSplitAktiv,
    clipboardItem,
    isPinnedDir,
    setIsPinnedDir,
    lastTrashed,
    setLastTrashed,
    createKind,
    setCreateKind,
    draftName,
    setDraftName,
    confirmEmptyTrash,
    setConfirmEmptyTrash,
    activePreview,
    setActivePreview,
    ansichtModus,
    sortModus,
    setSortModus,
    ctxMenu,
    setCtxMenu,
    gefilterteSortierteEintraege,
    vorschauGeschwister,
    previewIndex,
    showTempNotice,
    loadDir,
    handleCopyOrMove,
    handlePasteClipboard,
    handleCycleAnsicht,
    handleToggleAllZeroTrust,
    handleCreateSubmit,
    openQuickLook,
    handleOpenItem,
    handleKeyDown,
  };
}
