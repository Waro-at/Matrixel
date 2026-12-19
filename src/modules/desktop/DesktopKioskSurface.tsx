import { dispatchOpenOsBrowser } from '../../apps/browser/BrowserDockApp';
import { Globe } from 'lucide-react';
import { oeffneDateiImNotepadDock } from '../../apps/notepad/NotepadDockApp';
import { Capacitor } from '@capacitor/core';
import {
  BookOpen,
  CalendarDays,
  Check,
  ClipboardList,
  FolderOpen,
  Image as ImageIcon,
  Palette,
  PenTool,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import { loadEaselDb, subscribeEaselDbChange } from '../easel/easelDb';
import { readLocalMediaBase64 } from '../easel/easelRuntimeClient';
import { DesktopHomeFoldersStrip } from '../fileManager/DesktopHomeFoldersStrip';
import {
  defaultFileManagerClient,
  type MatrixelFileItem,
} from '../fileManager/fileManagerClient';
import { MxSchreibtischKachel } from '../fileManager/MxSchreibtischKachel';
import {
  dispatchOpenOsAppSchrank,
  dispatchOpenOsBibliothekar,
  dispatchOpenOsDateimanager,
  dispatchOpenOsKalender,
  dispatchOpenOsPapierkorb,
  dispatchOpenOsTerminal,
} from '../osDock/osDockWorkspaceBridge';
import {
  DesktopHintergrundMenue,
  type EaselGalleryCandidate,
} from './DesktopHintergrundMenue';
import {
  DEFAULT_WALLPAPER_STATE,
  DESKTOP_KIOSK_ITEMS_STORAGE_KEY,
  DESKTOP_WALLPAPER_STORAGE_KEY,
  PRESET_GRADIENTS,
  clearWallpaperDataUrlFromIdb,
  loadWallpaperConfig,
  loadWallpaperDataUrlFromIdb,
  saveWallpaperConfig,
  saveWallpaperDataUrlToIdb,
  type DesktopKioskItem,
  type DesktopPresetThemeId,
  type DesktopWallpaperState,
} from './desktopWallpaperPresets';

export {
  DESKTOP_KIOSK_ITEMS_STORAGE_KEY,
  DESKTOP_WALLPAPER_STORAGE_KEY,
  type DesktopKioskItem,
  type DesktopPresetThemeId,
  type DesktopWallpaperState,
};

export interface DesktopKioskSurfaceProps {
  onOpenEaselStage?: () => void;
  onOpenWhiteboardStage?: () => void;
  onOpenNotesTodoStage?: () => void;
  onOpenTerminal?: () => void;
  onShowChat?: () => void;
  isChatCollapsed?: boolean;
}

interface RealNoteEditorState {
  origRelPath: string;
  origName: string;
  draftName: string;
  content: string;
}

const LEGACY_KIOSK_MIGRATED_KEY = 'matrixel.desktop.realFsMigrated.v1';

export const DesktopKioskSurface: React.FC<DesktopKioskSurfaceProps> = ({
  onOpenEaselStage,
  onOpenWhiteboardStage,
  onOpenNotesTodoStage,
  onOpenTerminal,
}) => {
  const { language, t } = useTranslation();
  const isEn = language === 'en';

  const [wallpaper, setWallpaper] = useState<DesktopWallpaperState>(() => loadWallpaperConfig());
  const [resolvedBgUrl, setResolvedBgUrl] = useState<string | null>(
    () => loadWallpaperConfig().imageDataUrl || loadWallpaperConfig().easelPreviewUrl || null
  );
  const [compactGrid, setCompactGrid] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [easelPickerOpen, setEaselPickerOpen] = useState(false);
  const [easelCandidates, setEaselCandidates] = useState<EaselGalleryCandidate[]>([]);
  const [noteEditor, setNoteEditor] = useState<RealNoteEditorState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onOpen = () => dispatchOpenOsAppSchrank();
    window.addEventListener('matrixel:open-app-schrank', onOpen);
    return () => window.removeEventListener('matrixel:open-app-schrank', onOpen);
  }, []);

  // Einmalige Rettung alter echter localStorage-Notizen in echte .md-Dateien & Bereinigung alter Fake-Ordner
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.localStorage.getItem(LEGACY_KIOSK_MIGRATED_KEY) === '1') return;
    window.localStorage.setItem(LEGACY_KIOSK_MIGRATED_KEY, '1');
    try {
      const raw = window.localStorage.getItem(DESKTOP_KIOSK_ITEMS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as DesktopKioskItem[];
      if (!Array.isArray(parsed)) return;
      void (async () => {
        for (const item of parsed) {
          if (item.kind === 'note' && item.content && item.content.trim().length > 0) {
            const safeName = item.name.endsWith('.md') || item.name.endsWith('.txt')
              ? item.name
              : `${item.name}.md`;
            await defaultFileManagerClient.writeTextFile(safeName, item.content);
          }
        }
        window.localStorage.removeItem(DESKTOP_KIOSK_ITEMS_STORAGE_KEY);
      })();
    } catch {
      // ignore
    }
  }, []);

  const triggerOpenTerminal = useCallback(() => {
    if (onOpenTerminal) {
      onOpenTerminal();
    } else {
      dispatchOpenOsTerminal();
    }
  }, [onOpenTerminal]);

  useEffect(() => {
    let cancelled = false;
    const resolveImage = async () => {
      if (wallpaper.mode === 'preset') {
        setResolvedBgUrl(null);
        return;
      }
      if (wallpaper.mode === 'custom') {
        if (wallpaper.imageDataUrl) {
          setResolvedBgUrl(wallpaper.imageDataUrl);
          return;
        }
        const fromIdb = await loadWallpaperDataUrlFromIdb();
        if (!cancelled) setResolvedBgUrl(fromIdb);
        return;
      }
      if (wallpaper.mode === 'easel') {
        if (wallpaper.easelMediaId) {
          const loaded = await readLocalMediaBase64(
            wallpaper.easelMediaId,
            wallpaper.easelPreviewUrl
          ).catch(() => null);
          if (!cancelled && loaded?.base64) {
            setResolvedBgUrl(`data:${loaded.mimeType || 'image/png'};base64,${loaded.base64}`);
            return;
          }
        }
        if (!cancelled) setResolvedBgUrl(wallpaper.easelPreviewUrl || null);
      }
    };
    void resolveImage();
    return () => {
      cancelled = true;
    };
  }, [wallpaper.mode, wallpaper.imageDataUrl, wallpaper.easelMediaId, wallpaper.easelPreviewUrl]);

  const refreshEaselGallery = useCallback(async () => {
    try {
      const edb = await loadEaselDb();
      const list: EaselGalleryCandidate[] = [];
      for (const th of edb.threads) {
        const latest = th.versions[th.versions.length - 1];
        if (latest && (latest.previewUrl || latest.mediaId)) {
          list.push({
            id: `${th.id}-${latest.version}`,
            title: th.title || latest.userWish || th.code,
            mediaId: latest.mediaId,
            previewUrl: latest.previewUrl,
          });
        }
        if (list.length >= 16) break;
      }
      setEaselCandidates(list);
    } catch {
      setEaselCandidates([]);
    }
  }, []);

  useEffect(() => {
    void refreshEaselGallery();
    return subscribeEaselDbChange(() => void refreshEaselGallery());
  }, [refreshEaselGallery]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-mx-desktop-menu="true"]')) return;
      setCtxMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  const updateWallpaper = (patch: Partial<DesktopWallpaperState>) => {
    setWallpaper((prev) => {
      const next = { ...prev, ...patch };
      saveWallpaperConfig(next);
      return next;
    });
  };

  const openContextMenuAt = (clientX: number, clientY: number) => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const isNative = Capacitor.isNativePlatform();
    const topSafe = isNative ? 74 : 64;
    const bottomSafe = isNative ? 98 : 24;
    const menuW = Math.min(300, vw - 24);
    const menuH = Math.min(525, Math.max(300, vh - topSafe - bottomSafe));
    const x = Math.max(12, Math.min(clientX, vw - menuW - 12));
    const y = Math.max(topSafe, Math.min(clientY, vh - menuH - bottomSafe));
    setCtxMenu({ x, y });
  };

  const handleUploadWallpaperFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:image/')) return;
      await saveWallpaperDataUrlToIdb(dataUrl);
      setResolvedBgUrl(dataUrl);
      updateWallpaper({
        mode: 'custom',
        imageDataUrl: dataUrl.length < 180_000 ? dataUrl : undefined,
      });
      setCtxMenu(null);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateRealFolder = async () => {
    setCtxMenu(null);
    const listing = await defaultFileManagerClient.list('');
    const existing = new Set((listing.entries || []).map((e) => e.name.toLowerCase()));
    const base = t('desktop.newFolderBase');
    let idx = 1;
    let candidate = `${base} ${idx}`;
    while (existing.has(candidate.toLowerCase())) {
      idx += 1;
      candidate = `${base} ${idx}`;
    }
    await defaultFileManagerClient.createFolder('', candidate);
  };

  const handleCreateRealNoteFile = async () => {
    setCtxMenu(null);
    const listing = await defaultFileManagerClient.list('');
    const existing = new Set((listing.entries || []).map((e) => e.name.toLowerCase()));
    const base = t('desktop.newNoteBase');
    let idx = 1;
    let candidate = `${base}-${idx}.md`;
    while (existing.has(candidate.toLowerCase())) {
      idx += 1;
      candidate = `${base}-${idx}.md`;
    }
    await defaultFileManagerClient.writeTextFile(candidate, '');
    oeffneDateiImNotepadDock({ relPath: candidate, name: candidate });
  };

  const handleOpenRealTextNote = async (item: MatrixelFileItem) => {
    oeffneDateiImNotepadDock({ relPath: item.relPath, name: item.name });
  };

  const handleSaveRealNote = async () => {
    if (!noteEditor) return;
    let targetRel = noteEditor.origRelPath;
    const cleanName = noteEditor.draftName.trim();
    if (cleanName && cleanName !== noteEditor.origName) {
      await defaultFileManagerClient.renameItem(noteEditor.origRelPath, cleanName, '');
      targetRel = cleanName;
    }
    await defaultFileManagerClient.writeTextFile(targetRel, noteEditor.content);
    setNoteEditor(null);
  };

  const handleTrashRealNote = async () => {
    if (!noteEditor) return;
    await defaultFileManagerClient.moveToTrash(noteEditor.origRelPath, '');
    setNoteEditor(null);
  };

  const handleResetWallpaper = async () => {
    await clearWallpaperDataUrlFromIdb();
    setResolvedBgUrl(null);
    setWallpaper(DEFAULT_WALLPAPER_STATE);
    saveWallpaperConfig(DEFAULT_WALLPAPER_STATE);
    setCtxMenu(null);
  };

  const appShortcuts = [
    {
      id: 'shortcut-easel',
      title: t('desktop.shortcut.easel'),
      icon: <Palette className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: () => onOpenEaselStage?.(),
    },
    {
      id: 'shortcut-filemanager',
      title: 'Dateien',
      icon: <FolderOpen className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: () => dispatchOpenOsDateimanager('', false),
    },
    {
      id: 'shortcut-whiteboard',
      title: t('desktop.shortcut.whiteboard'),
      icon: <PenTool className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: () => onOpenWhiteboardStage?.(),
    },
    {
      id: 'shortcut-calendar',
      title: t('desktop.shortcut.calendar'),
      icon: <CalendarDays className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: dispatchOpenOsKalender,
    },
    {
      id: 'shortcut-todo',
      title: t('desktop.shortcut.todo'),
      icon: <ClipboardList className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: () => onOpenNotesTodoStage?.(),
    },
    {
      id: 'shortcut-bibliothekar',
      title: t('desktop.shortcut.bibliothekar'),
      icon: <BookOpen className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: dispatchOpenOsBibliothekar,
    },
    {
      id: 'shortcut-browser',
      title: 'Browser',
      icon: <Globe className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: () => dispatchOpenOsBrowser(),
    },
    {
      id: 'shortcut-terminal',
      title: t('desktop.shortcut.terminal'),
      icon: <Terminal className="w-5 h-5 text-[var(--lumina-accent-text)]" />,
      onClick: triggerOpenTerminal,
    },
  ];

  return (
    <div
      data-mx-desktop-kiosk="true"
      onContextMenu={(e) => {
        e.preventDefault();
        openContextMenuAt(e.clientX, e.clientY);
      }}
      onTouchStart={(e) => {
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];
        const tx = touch.clientX;
        const ty = touch.clientY;
        if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = window.setTimeout(() => openContextMenuAt(tx, ty), 580);
      }}
      onTouchEnd={() => {
        if (longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }}
      onTouchMove={() => {
        if (longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }}
      className="relative w-full h-full overflow-hidden select-none text-[var(--mx-card-fg)]"
    >
      <div
        className="absolute inset-0 transition-all duration-500"
        style={{
          backgroundImage:
            resolvedBgUrl && wallpaper.mode !== 'preset'
              ? `url("${resolvedBgUrl}")`
              : PRESET_GRADIENTS[wallpaper.presetId] || PRESET_GRADIENTS['emerald-cosmos'],
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: wallpaper.blurPx > 0 ? `blur(${wallpaper.blurPx}px)` : undefined,
          transform: wallpaper.blurPx > 0 ? 'scale(1.04)' : undefined,
        }}
      />

      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-300"
        style={{ backgroundColor: `rgba(5, 10, 18, ${(wallpaper.dimPct / 100).toFixed(2)})` }}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadWallpaperFile(f);
          e.currentTarget.value = '';
        }}
      />

      <div
        style={{
          WebkitOverflowScrolling: 'touch',
          paddingBottom: Capacitor.isNativePlatform()
            ? 'calc(max(env(safe-area-inset-bottom, 0px), 48px) + 84px)'
            : '84px',
        }}
        className="relative z-10 h-full overflow-y-auto overscroll-y-contain p-4 sm:p-6"
      >
        <div
          style={{
            gridTemplateColumns: compactGrid ? 'repeat(auto-fill, 92px)' : 'repeat(auto-fill, 108px)',
          }}
          className="grid gap-3 justify-start content-start"
        >
          <DesktopHomeFoldersStrip onOpenTextNote={(it) => void handleOpenRealTextNote(it)} />
          {appShortcuts.map((sc) => (
            <MxSchreibtischKachel
              key={sc.id}
              titel={sc.title}
              icon={sc.icon}
              tooltip={t('desktop.shortcut.openTooltip', { name: sc.title })}
              onClick={sc.onClick}
            />
          ))}
        </div>
      </div>

      <div
        style={{
          bottom: Capacitor.isNativePlatform()
            ? 'calc(max(env(safe-area-inset-bottom, 0px), 48px) + 10px)'
            : '14px',
        }}
        className="absolute right-3.5 sm:right-5 z-20 flex items-center justify-end gap-2 pointer-events-auto"
      >
        <button
          type="button"
          data-shape="pill"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            openContextMenuAt(rect.right - 296, rect.top - 525);
          }}
          className="mx-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer"
        >
          <ImageIcon className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
          <span>{isEn ? 'Desktop' : 'Schreibtisch'}</span>
        </button>
      </div>

      <DesktopHintergrundMenue
        ctxMenu={ctxMenu}
        onCloseMenu={() => setCtxMenu(null)}
        wallpaper={wallpaper}
        onUpdateWallpaper={updateWallpaper}
        onResetWallpaper={() => void handleResetWallpaper()}
        onTriggerUploadWallpaper={() => fileInputRef.current?.click()}
        onOpenEaselPicker={() => {
          void refreshEaselGallery();
          setEaselPickerOpen(true);
          setCtxMenu(null);
        }}
        onCreateRealFolder={() => void handleCreateRealFolder()}
        onCreateRealNoteFile={() => void handleCreateRealNoteFile()}
        onOpenTerminal={triggerOpenTerminal}
        onOpenTrashWindow={dispatchOpenOsPapierkorb}
        compactGrid={compactGrid}
        onToggleCompactGrid={() => setCompactGrid((v) => !v)}
        easelPickerOpen={easelPickerOpen}
        onCloseEaselPicker={() => setEaselPickerOpen(false)}
        easelCandidates={easelCandidates}
        onOpenEaselStage={onOpenEaselStage}
      />

      {noteEditor && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4">
          <div
            data-mx-modal="window"
            className="mx-window w-full max-w-md p-4 space-y-3 text-[var(--mx-card-fg)]"
          >
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={noteEditor.draftName}
                onChange={(e) => setNoteEditor({ ...noteEditor, draftName: e.target.value })}
                className="mx-input flex-1 px-2.5 py-1 text-xs font-semibold outline-none"
              />
              <button
                type="button"
                data-mx-ghost="true"
                onClick={() => setNoteEditor(null)}
                className="mx-btn p-1 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={7}
              value={noteEditor.content}
              onChange={(e) => setNoteEditor({ ...noteEditor, content: e.target.value })}
              placeholder={t('desktop.noteModal.placeholder')}
              className="mx-input w-full p-2.5 text-xs outline-none font-mono"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => void handleTrashRealNote()}
                className="mx-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-500 hover:bg-rose-500/15 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('desktop.noteModal.moveToTrash')}</span>
              </button>
              <button
                type="button"
                data-variant="primary"
                onClick={() => void handleSaveRealNote()}
                className="mx-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t('desktop.noteModal.save')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
