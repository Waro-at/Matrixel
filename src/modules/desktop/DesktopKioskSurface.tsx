import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardList,
  Folder,
  FolderPlus,
  FilePlus2,
  Image as ImageIcon,
  LayoutGrid,
  Monitor,
  Palette,
  PenTool,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { loadEaselDb, subscribeEaselDbChange } from '../easel/easelDb';
import { readLocalMediaBase64 } from '../easel/easelRuntimeClient';

export const DESKTOP_WALLPAPER_STORAGE_KEY = 'matrixel_desktop_wallpaper_v1';
export const DESKTOP_KIOSK_ITEMS_STORAGE_KEY = 'matrixel_desktop_kiosk_items_v1';

export type DesktopPresetThemeId =
  | 'emerald-cosmos'
  | 'deep-ocean'
  | 'copper-nebula'
  | 'minimal-slate';

export interface DesktopWallpaperState {
  mode: 'preset' | 'custom' | 'easel';
  presetId: DesktopPresetThemeId;
  imageDataUrl?: string;
  easelMediaId?: string;
  easelPreviewUrl?: string;
  easelTitle?: string;
  dimPct: number;
  blurPx: number;
}

export interface DesktopKioskItem {
  id: string;
  kind: 'folder' | 'note' | 'shortcut-easel' | 'shortcut-whiteboard' | 'shortcut-todo' | 'terminal';
  name: string;
  content?: string;
  createdAt: number;
}

const DEFAULT_WALLPAPER_STATE: DesktopWallpaperState = {
  mode: 'preset',
  presetId: 'emerald-cosmos',
  dimPct: 28,
  blurPx: 0,
};

const IDB_NAME = 'matrixel_desktop_kiosk_idb';
const IDB_STORE = 'wallpaper_blobs';
const IDB_CUSTOM_KEY = 'active_custom_wallpaper';

function openDesktopIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveWallpaperDataUrlToIdb(dataUrl: string): Promise<void> {
  try {
    const db = await openDesktopIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dataUrl, IDB_CUSTOM_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IDB errors
  }
}

async function loadWallpaperDataUrlFromIdb(): Promise<string | null> {
  try {
    const db = await openDesktopIdb();
    const res = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_CUSTOM_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

async function clearWallpaperDataUrlFromIdb(): Promise<void> {
  try {
    const db = await openDesktopIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_CUSTOM_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

function loadWallpaperConfig(): DesktopWallpaperState {
  if (typeof window === 'undefined') return DEFAULT_WALLPAPER_STATE;
  try {
    const raw = window.localStorage.getItem(DESKTOP_WALLPAPER_STORAGE_KEY);
    if (!raw) return DEFAULT_WALLPAPER_STATE;
    const parsed = JSON.parse(raw) as Partial<DesktopWallpaperState>;
    return {
      mode:
        parsed.mode === 'custom' || parsed.mode === 'easel' || parsed.mode === 'preset'
          ? parsed.mode
          : 'preset',
      presetId: parsed.presetId || 'emerald-cosmos',
      imageDataUrl: typeof parsed.imageDataUrl === 'string' ? parsed.imageDataUrl : undefined,
      easelMediaId: typeof parsed.easelMediaId === 'string' ? parsed.easelMediaId : undefined,
      easelPreviewUrl:
        typeof parsed.easelPreviewUrl === 'string' ? parsed.easelPreviewUrl : undefined,
      easelTitle: typeof parsed.easelTitle === 'string' ? parsed.easelTitle : undefined,
      dimPct: typeof parsed.dimPct === 'number' ? Math.max(0, Math.min(85, parsed.dimPct)) : 28,
      blurPx: typeof parsed.blurPx === 'number' ? Math.max(0, Math.min(24, parsed.blurPx)) : 0,
    };
  } catch {
    return DEFAULT_WALLPAPER_STATE;
  }
}

function saveWallpaperConfig(next: DesktopWallpaperState): void {
  if (typeof window === 'undefined') return;
  try {
    const slim: DesktopWallpaperState = {
      ...next,
      // Keep large base64 strings out of localStorage quota if stored in IDB
      imageDataUrl:
        next.imageDataUrl && next.imageDataUrl.length < 180_000 ? next.imageDataUrl : undefined,
    };
    window.localStorage.setItem(DESKTOP_WALLPAPER_STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // ignore storage quota errors
  }
}

function getDefaultKioskItems(isEn: boolean): DesktopKioskItem[] {
  const now = Date.now();
  return [
    {
      id: 'shortcut-easel',
      kind: 'shortcut-easel',
      name: isEn ? 'Studio Stage' : 'Atelier-Bühne',
      createdAt: now - 4000,
    },
    {
      id: 'shortcut-whiteboard',
      kind: 'shortcut-whiteboard',
      name: isEn ? 'Sketchboard' : 'Skizzenbrett',
      createdAt: now - 3000,
    },
    {
      id: 'shortcut-todo',
      kind: 'shortcut-todo',
      name: isEn ? 'Notes & To-Do' : 'Notizen & To-Do',
      createdAt: now - 2000,
    },
    {
      id: 'folder-projects',
      kind: 'folder',
      name: isEn ? 'Projects' : 'Projekte',
      createdAt: now - 1000,
    },
  ];
}

function loadKioskItems(isEn: boolean): DesktopKioskItem[] {
  if (typeof window === 'undefined') return getDefaultKioskItems(isEn);
  try {
    const raw = window.localStorage.getItem(DESKTOP_KIOSK_ITEMS_STORAGE_KEY);
    if (!raw) return getDefaultKioskItems(isEn);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as DesktopKioskItem[];
    }
  } catch {
    // ignore
  }
  return getDefaultKioskItems(isEn);
}

function saveKioskItems(items: DesktopKioskItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DESKTOP_KIOSK_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

interface EaselGalleryCandidate {
  id: string;
  title: string;
  mediaId: string;
  previewUrl: string;
}

export interface DesktopKioskSurfaceProps {
  onOpenEaselStage?: () => void;
  onOpenWhiteboardStage?: () => void;
  onOpenNotesTodoStage?: () => void;
  onShowChat?: () => void;
  isChatCollapsed?: boolean;
}

const PRESET_GRADIENTS: Record<DesktopPresetThemeId, string> = {
  'emerald-cosmos':
    'radial-gradient(circle at 22% 20%, rgba(16, 185, 129, 0.34), transparent 52%), radial-gradient(circle at 80% 75%, rgba(14, 116, 144, 0.36), transparent 55%), linear-gradient(145deg, #071318 0%, #0b1f24 48%, #09111e 100%)',
  'deep-ocean':
    'radial-gradient(circle at 75% 22%, rgba(56, 189, 248, 0.28), transparent 50%), radial-gradient(circle at 18% 80%, rgba(99, 102, 241, 0.26), transparent 55%), linear-gradient(155deg, #060d1f 0%, #0c1d36 52%, #071120 100%)',
  'copper-nebula':
    'radial-gradient(circle at 28% 24%, rgba(245, 158, 11, 0.28), transparent 50%), radial-gradient(circle at 78% 76%, rgba(225, 29, 72, 0.24), transparent 54%), linear-gradient(145deg, #180e0c 0%, #241519 50%, #110d16 100%)',
  'minimal-slate':
    'radial-gradient(circle at 50% 0%, rgba(148, 163, 184, 0.14), transparent 60%), linear-gradient(160deg, #0f1419 0%, #161d24 100%)',
};

export const DesktopKioskSurface: React.FC<DesktopKioskSurfaceProps> = ({
  onOpenEaselStage,
  onOpenWhiteboardStage,
  onOpenNotesTodoStage,
}) => {
  const { language } = useTranslation();
  const isEn = language === 'en';

  const [wallpaper, setWallpaper] = useState<DesktopWallpaperState>(() => loadWallpaperConfig());
  const [resolvedBgUrl, setResolvedBgUrl] = useState<string | null>(
    () => loadWallpaperConfig().imageDataUrl || loadWallpaperConfig().easelPreviewUrl || null
  );
  const [kioskItems, setKioskItems] = useState<DesktopKioskItem[]>(() => loadKioskItems(isEn));
  const [compactGrid, setCompactGrid] = useState(false);

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [easelPickerOpen, setEaselPickerOpen] = useState(false);
  const [easelCandidates, setEaselCandidates] = useState<EaselGalleryCandidate[]>([]);
  const [activeNoteEditor, setActiveNoteEditor] = useState<DesktopKioskItem | null>(null);
  const [terminalPreviewOpen, setTerminalPreviewOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  // Resolve custom IDB or Easel image URL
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
        if (!cancelled) {
          setResolvedBgUrl(fromIdb);
        }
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
        if (!cancelled) {
          setResolvedBgUrl(wallpaper.easelPreviewUrl || null);
        }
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
    return subscribeEaselDbChange(() => {
      void refreshEaselGallery();
    });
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
    const menuW = 300;
    const menuH = 420;
    const x = Math.max(12, Math.min(clientX, vw - menuW - 12));
    const y = Math.max(64, Math.min(clientY, vh - menuH - 12));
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

  const handleCreateFolder = () => {
    const folderCount = kioskItems.filter((i) => i.kind === 'folder').length + 1;
    const nextItem: DesktopKioskItem = {
      id: `folder-${Date.now()}`,
      kind: 'folder',
      name: isEn ? `New Folder ${folderCount}` : `Neuer Ordner ${folderCount}`,
      createdAt: Date.now(),
    };
    const next = [...kioskItems, nextItem];
    setKioskItems(next);
    saveKioskItems(next);
    setCtxMenu(null);
  };

  const handleCreateNoteFile = () => {
    const noteCount = kioskItems.filter((i) => i.kind === 'note').length + 1;
    const nextItem: DesktopKioskItem = {
      id: `note-${Date.now()}`,
      kind: 'note',
      name: isEn ? `Note-${noteCount}.md` : `Notiz-${noteCount}.md`,
      content: '',
      createdAt: Date.now(),
    };
    const next = [...kioskItems, nextItem];
    setKioskItems(next);
    saveKioskItems(next);
    setActiveNoteEditor(nextItem);
    setCtxMenu(null);
  };

  const handleDeleteKioskItem = (id: string) => {
    const next = kioskItems.filter((i) => i.id !== id);
    setKioskItems(next);
    saveKioskItems(next);
    if (activeNoteEditor?.id === id) setActiveNoteEditor(null);
  };

  const handleResetWallpaper = async () => {
    await clearWallpaperDataUrlFromIdb();
    setResolvedBgUrl(null);
    setWallpaper(DEFAULT_WALLPAPER_STATE);
    saveWallpaperConfig(DEFAULT_WALLPAPER_STATE);
    setCtxMenu(null);
  };

  const handleItemActivate = (item: DesktopKioskItem) => {
    if (item.kind === 'shortcut-easel') {
      onOpenEaselStage?.();
      return;
    }
    if (item.kind === 'shortcut-whiteboard') {
      onOpenWhiteboardStage?.();
      return;
    }
    if (item.kind === 'shortcut-todo') {
      onOpenNotesTodoStage?.();
      return;
    }
    if (item.kind === 'terminal') {
      setTerminalPreviewOpen(true);
      return;
    }
    if (item.kind === 'note') {
      setActiveNoteEditor(item);
      return;
    }
    if (item.kind === 'folder') {
      setActiveNoteEditor({
        ...item,
        content:
          item.content ||
          (isEn
            ? 'Folder prepared for Matrixel File Kiosk.'
            : 'Ordner vorbereitet für den Matrixel Datei-Kiosk.'),
      });
    }
  };

  return (
    <div
      ref={surfaceRef}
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
        longPressTimerRef.current = window.setTimeout(() => {
          openContextMenuAt(tx, ty);
        }, 580);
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
      className="relative w-full h-full overflow-hidden select-none text-white"
    >
      {/* Wallpaper Layer */}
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

      {/* Dimming & Subtle Grid Vignette */}
      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-300"
        style={{ backgroundColor: `rgba(5, 10, 18, ${(wallpaper.dimPct / 100).toFixed(2)})` }}
      />

      {/* Hidden File Input for Custom Wallpaper */}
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

      {/* Top-Left Desktop Kiosk Grid */}
      <div className="relative z-10 p-4 sm:p-6 flex flex-col h-full justify-between pointer-events-none">
        <div
          className={`grid ${
            compactGrid
              ? 'grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2.5'
              : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3.5'
          } max-w-5xl pointer-events-auto`}
        >
          {kioskItems.map((item) => {
            const isDeletable = item.kind === 'folder' || item.kind === 'note';
            return (
              <div
                key={item.id}
                onClick={() => handleItemActivate(item)}
                className="group relative flex flex-col items-center justify-start gap-1.5 rounded-2xl p-2.5 text-center cursor-pointer transition-all hover:bg-white/12 active:scale-95 border border-transparent hover:border-white/20 backdrop-blur-[2px]"
              >
                {isDeletable && (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleDeleteKioskItem(item.id);
                    }}
                    title={isEn ? 'Remove from desktop' : 'Vom Schreibtisch entfernen'}
                    className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 w-5 h-5 rounded-full bg-black/55 hover:bg-rose-600 text-white flex items-center justify-center transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}

                <div className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg border border-white/20 bg-slate-900/65 group-hover:bg-slate-900/85 transition-colors">
                  {item.kind === 'shortcut-easel' && (
                    <Palette className="w-6 h-6 text-amber-300" />
                  )}
                  {item.kind === 'shortcut-whiteboard' && (
                    <PenTool className="w-6 h-6 text-emerald-300" />
                  )}
                  {item.kind === 'shortcut-todo' && (
                    <ClipboardList className="w-6 h-6 text-sky-300" />
                  )}
                  {item.kind === 'folder' && (
                    <Folder className="w-6 h-6 text-amber-400 fill-amber-400/25" />
                  )}
                  {item.kind === 'note' && (
                    <FilePlus2 className="w-6 h-6 text-teal-200" />
                  )}
                  {item.kind === 'terminal' && (
                    <Terminal className="w-6 h-6 text-emerald-400" />
                  )}
                </div>

                <span className="text-[11px] sm:text-xs font-medium leading-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] line-clamp-2 px-1">
                  {item.name}
                </span>
              </div>
            );
          })}
        </div>

        {/* Subtle Bottom-Right Desktop Menu Pill (ideal for Touch / Tablet + Discoverability) */}
        <div className="flex items-center justify-end gap-2 pointer-events-auto pb-1">
          <button
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              openContextMenuAt(rect.left - 220, rect.top - 360);
            }}
            title={
              isEn
                ? 'Customize Desktop & Wallpaper (or right-click anywhere)'
                : 'Schreibtisch & Hintergrundbild anpassen (oder Rechtsklick auf die Fläche)'
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/65 hover:bg-slate-900/85 text-white/90 border border-white/20 px-3 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md transition-all"
          >
            <ImageIcon className="w-3.5 h-3.5 text-emerald-300" />
            <span>{isEn ? 'Desktop' : 'Schreibtisch'}</span>
          </button>
        </div>
      </div>

      {/* Right-Click / Touch Context Menu */}
      {ctxMenu && (
        <div
          data-mx-desktop-menu="true"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="fixed z-[90] w-[296px] rounded-2xl bg-slate-950/92 text-slate-100 border border-white/15 shadow-2xl backdrop-blur-xl p-2 space-y-1.5 text-xs"
        >
          <div className="px-2.5 py-1 flex items-center justify-between border-b border-white/10">
            <span className="font-semibold text-[11px] uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5" />
              {isEn ? 'Matrixel Desktop' : 'Matrixel-Schreibtisch'}
            </span>
            <button
              type="button"
              onClick={() => setCtxMenu(null)}
              className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-white/10 text-left font-medium transition-colors"
          >
            <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {isEn ? 'Upload custom wallpaper…' : 'Eigenes Hintergrundbild hochladen…'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              void refreshEaselGallery();
              setEaselPickerOpen(true);
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-white/10 text-left font-medium transition-colors"
          >
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {isEn
                ? 'Choose artwork from Studio…'
                : 'Bild aus dem Atelier wählen…'}
            </span>
          </button>

          {/* Preset Themes */}
          <div className="px-2.5 pt-1 pb-1.5 space-y-1.5 border-t border-white/10">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {isEn ? 'Cosmos Presets' : 'Kosmos-Hintergrund-Vorlagen'}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'emerald-cosmos', label: isEn ? 'Emerald' : 'Smaragd' },
                  { id: 'deep-ocean', label: isEn ? 'Ocean' : 'Tiefsee' },
                  { id: 'copper-nebula', label: isEn ? 'Copper' : 'Kupfer' },
                  { id: 'minimal-slate', label: isEn ? 'Slate' : 'Schlicht' },
                ] as const
              ).map((preset) => {
                const active = wallpaper.mode === 'preset' && wallpaper.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateWallpaper({
                        mode: 'preset',
                        presetId: preset.id,
                      })
                    }
                    className={`group flex flex-col items-center gap-1 rounded-xl p-1 border transition-all ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div
                      className="w-full h-6 rounded-lg border border-white/15"
                      style={{ backgroundImage: PRESET_GRADIENTS[preset.id] }}
                    />
                    <span className="text-[10px] truncate max-w-full">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dimming & Blur Sliders */}
          <div className="px-2.5 py-1.5 space-y-2 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1">
                <Sliders className="w-3 h-3 text-emerald-400" />
                {isEn ? 'Dimming' : 'Abdunkelung'}
              </span>
              <span className="font-mono text-[10px]">{wallpaper.dimPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              value={wallpaper.dimPct}
              onChange={(e) => updateWallpaper({ dimPct: Number(e.target.value) })}
              className="w-full accent-emerald-400 h-1.5 cursor-pointer"
            />

            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>{isEn ? 'Soft Blur' : 'Unschärfe (Blur)'}</span>
              <span className="font-mono text-[10px]">{wallpaper.blurPx}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              value={wallpaper.blurPx}
              onChange={(e) => updateWallpaper({ blurPx: Number(e.target.value) })}
              className="w-full accent-emerald-400 h-1.5 cursor-pointer"
            />
          </div>

          {/* File Kiosk Actions */}
          <div className="pt-1 border-t border-white/10 space-y-0.5">
            <button
              type="button"
              onClick={handleCreateFolder}
              className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-white/10 text-left transition-colors"
            >
              <FolderPlus className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{isEn ? 'New Folder on Desktop' : 'Neuer Ordner auf Schreibtisch'}</span>
            </button>
            <button
              type="button"
              onClick={handleCreateNoteFile}
              className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-white/10 text-left transition-colors"
            >
              <FilePlus2 className="w-4 h-4 text-sky-300 shrink-0" />
              <span>{isEn ? 'New Note / Text File' : 'Neue Notiz / Textdatei'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTerminalPreviewOpen(true);
                setCtxMenu(null);
              }}
              className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-white/10 text-left transition-colors"
            >
              <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{isEn ? 'Open Terminal Drawer' : 'Terminal-Ansicht öffnen'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCompactGrid((v) => !v);
                setCtxMenu(null);
              }}
              className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-white/10 text-left transition-colors"
            >
              <LayoutGrid className="w-4 h-4 text-purple-300 shrink-0" />
              <span>
                {compactGrid
                  ? isEn
                    ? 'Standard Icon Size'
                    : 'Standard-Symbolgröße'
                  : isEn
                  ? 'Compact Desktop Grid'
                  : 'Schreibtisch kompakt anordnen'}
              </span>
            </button>
          </div>

          {wallpaper.mode !== 'preset' && (
            <div className="pt-1 border-t border-white/10">
              <button
                type="button"
                onClick={() => void handleResetWallpaper()}
                className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-rose-500/20 text-rose-300 text-left transition-colors"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Reset Wallpaper' : 'Hintergrundbild zurücksetzen'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Studio Artwork Wallpaper Picker Modal */}
      {easelPickerOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl bg-slate-950 border border-white/15 p-4 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>
                  {isEn
                    ? 'Choose Studio Artwork as Desktop Wallpaper'
                    : 'Kunstwerk aus dem Atelier als Hintergrund wählen'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setEaselPickerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {easelCandidates.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center space-y-2">
                <p className="text-xs text-slate-300">
                  {isEn
                    ? 'No artworks stored in your Studio yet.'
                    : 'Im Atelier sind aktuell noch keine Kunstwerke gespeichert.'}
                </p>
                {onOpenEaselStage && (
                  <button
                    type="button"
                    onClick={() => {
                      setEaselPickerOpen(false);
                      onOpenEaselStage();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Open Studio' : 'Atelier öffnen'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-80 overflow-y-auto pr-1">
                {easelCandidates.map((art) => {
                  const selected =
                    wallpaper.mode === 'easel' && wallpaper.easelMediaId === art.mediaId;
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => {
                        updateWallpaper({
                          mode: 'easel',
                          easelMediaId: art.mediaId,
                          easelPreviewUrl: art.previewUrl,
                          easelTitle: art.title,
                        });
                        setEaselPickerOpen(false);
                      }}
                      className={`group relative rounded-xl overflow-hidden border aspect-square text-left transition-all ${
                        selected
                          ? 'border-emerald-400 ring-2 ring-emerald-400/60'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                    >
                      <img
                        src={art.previewUrl}
                        alt={art.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-1.5">
                        <div className="text-[10px] font-medium truncate text-white">
                          {art.title}
                        </div>
                      </div>
                      {selected && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Desktop Note / Folder Inspector */}
      {activeNoteEditor && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/15 p-4 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={activeNoteEditor.name}
                onChange={(e) =>
                  setActiveNoteEditor({ ...activeNoteEditor, name: e.target.value })
                }
                className="flex-1 bg-white/8 border border-white/15 rounded-lg px-2.5 py-1 text-xs font-semibold text-white outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                onClick={() => setActiveNoteEditor(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={6}
              value={activeNoteEditor.content || ''}
              onChange={(e) =>
                setActiveNoteEditor({ ...activeNoteEditor, content: e.target.value })
              }
              placeholder={
                isEn ? 'Write desktop note…' : 'Notiz direkt auf dem Schreibtisch festhalten…'
              }
              className="w-full rounded-xl bg-black/35 border border-white/15 p-2.5 text-xs text-slate-100 outline-none focus:border-emerald-400"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleDeleteKioskItem(activeNoteEditor.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isEn ? 'Delete' : 'Löschen'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = kioskItems.map((it) =>
                    it.id === activeNoteEditor.id ? activeNoteEditor : it
                  );
                  setKioskItems(next);
                  saveKioskItems(next);
                  setActiveNoteEditor(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isEn ? 'Save' : 'Speichern'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prepared Terminal Kiosk Drawer Preview */}
      {terminalPreviewOpen && (
        <div className="fixed inset-x-4 bottom-4 z-[92] max-w-2xl mx-auto rounded-2xl bg-slate-950/95 border border-emerald-500/40 p-3.5 text-emerald-300 font-mono text-xs shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
            <span className="flex items-center gap-2 font-bold text-emerald-400">
              <Terminal className="w-4 h-4" />
              Matrixel OS · Terminal-Schublade (Kiosk-Vorbereitung)
            </span>
            <button
              type="button"
              onClick={() => setTerminalPreviewOpen(false)}
              className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1 text-[11px] text-slate-300">
            <div>$ matrixel-os status --desktop</div>
            <div className="text-emerald-400">
              ✓ Datei-Kiosk & Schreibtisch-Ebene aktiv (permanenter Grundboden).
            </div>
          </div>
        </div>
      )}
    </div>
  );
};