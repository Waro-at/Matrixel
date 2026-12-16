import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { DesktopHomeFoldersStrip } from "../fileManager/DesktopHomeFoldersStrip";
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
import { dispatchOpenOsTerminal } from '../osDock/osDockWorkspaceBridge';

import {
  clearWallpaperDataUrlFromIdb,
  DEFAULT_WALLPAPER_STATE,
  DESKTOP_KIOSK_ITEMS_STORAGE_KEY,
  DESKTOP_WALLPAPER_STORAGE_KEY,
  getPresetDisplayMeta,
  loadWallpaperDataUrlFromIdb,
  loadWallpaperConfig,
  PRESET_GRADIENTS,
  saveWallpaperDataUrlToIdb,
  saveWallpaperConfig,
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

function getDefaultKioskItems(isEn: boolean): DesktopKioskItem[] {
  const now = Date.now();
  return [
    {
      id: 'shortcut-easel',
      kind: 'shortcut-easel',
      name: isEn ? 'Studio' : 'Atelier',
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
    {
      id: 'shortcut-terminal',
      kind: 'terminal',
      name: isEn ? 'Terminal' : 'Terminal',
      createdAt: now - 500,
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
      const items = (parsed as DesktopKioskItem[]).map((it) => (it.kind === 'shortcut-easel' && it.name === 'Atelier-Bühne' ? { ...it, name: 'Atelier' } : it));
      if (!items.some((it) => it.kind === 'terminal')) {
        const withTerminal: DesktopKioskItem[] = [
          ...items,
          {
            id: 'shortcut-terminal',
            kind: 'terminal',
            name: isEn ? 'Terminal' : 'Terminal',
            createdAt: Date.now(),
          },
        ];
        saveKioskItems(withTerminal);
        return withTerminal;
      }
      return items;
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
  onOpenTerminal?: () => void;
  onShowChat?: () => void;
  isChatCollapsed?: boolean;
}


export const DesktopKioskSurface: React.FC<DesktopKioskSurfaceProps> = ({
  onOpenEaselStage,
  onOpenWhiteboardStage,
  onOpenNotesTodoStage,
  onOpenTerminal,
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

  const triggerOpenTerminal = useCallback(() => {
    if (onOpenTerminal) {
      onOpenTerminal();
    } else {
      dispatchOpenOsTerminal();
    }
  }, [onOpenTerminal]);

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
    const isNative = Capacitor.isNativePlatform();
    const topSafe = isNative ? 74 : 64;
    const bottomSafe = isNative ? 98 : 24;
    const menuW = Math.min(300, vw - 24);
    const menuH = Math.min(505, Math.max(300, vh - topSafe - bottomSafe));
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
      triggerOpenTerminal();
      return;
    }
    if (item.kind === 'note') {
      setActiveNoteEditor(item);
      return;
    }
    if (item.kind === 'folder') {
      if (item.id === 'folder-projects') {
        window.dispatchEvent(new CustomEvent('matrixel:open-sidebar-files', { detail: { relPath: 'Dokumente' } }));
        return;
      }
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
      className="relative w-full h-full overflow-hidden select-none text-[var(--mx-card-fg)]"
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

      {/* Scrollbarer Schreibtisch-Flächenbereich (Icons können beliebig wachsen!) */}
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
          style={{ gridTemplateColumns: compactGrid ? 'repeat(auto-fill, 92px)' : 'repeat(auto-fill, 108px)' }}
          className="grid gap-3 justify-start content-start"
        >
          <DesktopHomeFoldersStrip />
          {kioskItems.map((item) => {
            const isDeletable = item.kind === 'folder' || item.kind === 'note';
            return (
              <div
                key={item.id}
                onClick={() => handleItemActivate(item)}
                className="mx-fs-tile group relative w-full aspect-square flex flex-col items-center justify-center gap-1.5 p-2 text-center cursor-pointer transition-all hover:-translate-y-0.5 active:scale-95 text-[var(--mx-card-fg)]"
              >
                {isDeletable && (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleDeleteKioskItem(item.id);
                    }}
                    title={isEn ? 'Remove from desktop' : 'Vom Schreibtisch entfernen'}
                    className="mx-btn opacity-0 group-hover:opacity-100 absolute top-1 right-1 w-5 h-5 flex items-center justify-center hover:bg-rose-600 hover:text-white transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}

                <div
                  style={{
                    borderRadius: 'min(14px, var(--mx-radius-card, 14px))',
                    background: 'var(--lumina-accent-soft)',
                    color: 'var(--lumina-accent-soft-fg, var(--lumina-accent-text))',
                    border: 'var(--mx-border-width, 1px) solid var(--mx-card-border)',
                  }}
                  className="w-11 h-11 flex items-center justify-center transition-transform group-hover:scale-105"
                >
                  {item.kind === 'shortcut-easel' && (
                    <Palette className="w-5 h-5 text-[var(--lumina-accent-text)]" />
                  )}
                  {item.kind === 'shortcut-whiteboard' && (
                    <PenTool className="w-5 h-5 text-[var(--lumina-accent-text)]" />
                  )}
                  {item.kind === 'shortcut-todo' && (
                    <ClipboardList className="w-5 h-5 text-[var(--lumina-accent-text)]" />
                  )}
                  {item.kind === 'folder' && (
                    <Folder className="w-5 h-5 text-[var(--lumina-accent-text)]" />
                  )}
                  {item.kind === 'note' && (
                    <FilePlus2 className="w-5 h-5 text-[var(--lumina-accent-text)]" />
                  )}
                  {item.kind === 'terminal' && (
                    <Terminal className="w-5 h-5 text-[var(--lumina-accent-text)]" />
                  )}
                </div>

                <span lang={isEn ? "en" : "de"} style={{ hyphens: "auto", WebkitHyphens: "auto" }} className="w-full text-[11px] sm:text-xs font-semibold leading-snug text-[var(--mx-card-fg)] line-clamp-2 px-0.5">
                  {item.name === 'Skizzenbrett' ? 'Skizzen\u00ADbrett' : item.name}
                </span>
              </div>
            );
          })}
        </div>

      </div>

      {/* Fest verankerte Schreibtisch-Pille rechts unten (unabhängig von Icon-Anzahl & Konferenz-Leiste!) */}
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
              openContextMenuAt(rect.right - 296, rect.top - 515);
            }}
            title={
              isEn
                ? 'Customize Desktop & Wallpaper (or right-click anywhere)'
                : 'Schreibtisch & Hintergrundbild anpassen (oder Rechtsklick auf die Fläche)'
            }
            className="mx-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
            <span>{isEn ? 'Desktop' : 'Schreibtisch'}</span>
          </button>
      </div>

      {/* Right-Click / Touch Context Menu (Portal z-[130] -> above orange roller pill & Android nav) */}
      {ctxMenu &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          data-mx-desktop-menu="true"
          style={{
            left: ctxMenu.x,
            top: ctxMenu.y,
            maxHeight: Capacitor.isNativePlatform()
              ? 'calc(100dvh - 172px)'
              : 'calc(100dvh - 92px)',
          }}
          className="mx-menu fixed z-[130] w-[296px] max-w-[calc(100vw-24px)] overflow-y-auto space-y-1.5 text-xs shadow-2xl"
        >
          <div className="mx-menu-header flex items-center justify-between">
            <span className="font-semibold text-[11px] uppercase tracking-wider text-[var(--lumina-accent-text)] flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5" />
              {isEn ? 'Matrixel Desktop' : 'Matrixel-Schreibtisch'}
            </span>
            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => setCtxMenu(null)}
              className="mx-btn p-1 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mx-menuitem gap-2.5 px-2.5 py-2 text-left font-medium transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Upload className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
              <span>
                {isEn ? 'Upload custom wallpaper…' : 'Eigenes Hintergrundbild hochladen…'}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              void refreshEaselGallery();
              setEaselPickerOpen(true);
              setCtxMenu(null);
            }}
            className="mx-menuitem gap-2.5 px-2.5 py-2 text-left font-medium transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
              <span>
                {isEn
                  ? 'Choose artwork from Studio…'
                  : 'Bild aus dem Atelier wählen…'}
              </span>
            </span>
          </button>

          {/* Preset Themes */}
          <div
            style={{ borderTop: '1px solid var(--mx-divider, var(--mx-card-border))' }}
            className="px-2.5 pt-2 pb-1.5 space-y-1.5"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
              {isEn ? 'Design-Harmonic Presets' : 'Design-Hintergrund-Vorlagen'}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {getPresetDisplayMeta(isEn).map((preset) => {
                const active = wallpaper.mode === 'preset' && wallpaper.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-active={active ? 'true' : undefined}
                    onClick={() =>
                      updateWallpaper({
                        mode: 'preset',
                        presetId: preset.id,
                      })
                    }
                    className="mx-choice group flex flex-col items-center gap-1 p-1 transition-all cursor-pointer"
                  >
                    <div
                      style={{
                        backgroundImage: PRESET_GRADIENTS[preset.id],
                        borderRadius: 'var(--mx-radius-btn)',
                        border: '1px solid var(--mx-card-border)',
                      }}
                      className="w-full h-6"
                    />
                    <span className="text-[10px] truncate max-w-full">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dimming & Blur Sliders */}
          <div
            style={{ borderTop: '1px solid var(--mx-divider, var(--mx-card-border))' }}
            className="px-2.5 py-1.5 space-y-2"
          >
            <div className="flex items-center justify-between text-[11px] opacity-85">
              <span className="flex items-center gap-1">
                <Sliders className="w-3 h-3 text-[var(--lumina-accent-text)]" />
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
              className="w-full accent-[var(--lumina-accent)] h-1.5 cursor-pointer"
            />

            <div className="flex items-center justify-between text-[11px] opacity-85">
              <span>{isEn ? 'Soft Blur' : 'Unschärfe (Blur)'}</span>
              <span className="font-mono text-[10px]">{wallpaper.blurPx}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              value={wallpaper.blurPx}
              onChange={(e) => updateWallpaper({ blurPx: Number(e.target.value) })}
              className="w-full accent-[var(--lumina-accent)] h-1.5 cursor-pointer"
            />
          </div>

          {/* File Kiosk Actions */}
          <div
            style={{ borderTop: '1px solid var(--mx-divider, var(--mx-card-border))' }}
            className="pt-1 space-y-0.5"
          >
            <button
              type="button"
              onClick={handleCreateFolder}
              className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <FolderPlus className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                <span>{isEn ? 'New Folder on Desktop' : 'Neuer Ordner auf Schreibtisch'}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={handleCreateNoteFile}
              className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <FilePlus2 className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                <span>{isEn ? 'New Note / Text File' : 'Neue Notiz / Textdatei'}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerOpenTerminal();
                setCtxMenu(null);
              }}
              className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Terminal className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                <span>{isEn ? 'Open Terminal Frame' : 'Terminal-Rahmen öffnen'}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCompactGrid((v) => !v);
                setCtxMenu(null);
              }}
              className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <LayoutGrid className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                <span>
                  {compactGrid
                    ? isEn
                      ? 'Standard Icon Size'
                      : 'Standard-Symbolgröße'
                    : isEn
                    ? 'Compact Desktop Grid'
                    : 'Schreibtisch kompakt anordnen'}
                </span>
              </span>
            </button>
          </div>

          {wallpaper.mode !== 'preset' && (
            <div
              style={{ borderTop: '1px solid var(--mx-divider, var(--mx-card-border))' }}
              className="pt-1"
            >
              <button
                type="button"
                onClick={() => void handleResetWallpaper()}
                className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-rose-500 text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Reset Wallpaper' : 'Hintergrundbild zurücksetzen'}</span>
                </span>
              </button>
            </div>
          )}
        </div>,
        document.body
      )}

      {/* Studio Artwork Wallpaper Picker Modal */}
      {easelPickerOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div
            data-mx-modal="window"
            className="mx-window w-full max-w-xl p-4 space-y-3 text-[var(--mx-card-fg)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--lumina-accent-text)]" />
                <span>
                  {isEn
                    ? 'Choose Studio Artwork as Desktop Wallpaper'
                    : 'Kunstwerk aus dem Atelier als Hintergrund wählen'}
                </span>
              </h3>
              <button
                type="button"
                data-mx-ghost="true"
                onClick={() => setEaselPickerOpen(false)}
                className="mx-btn p-1.5 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {easelCandidates.length === 0 ? (
              <div className="mx-card p-6 text-center space-y-2">
                <p className="text-xs opacity-80">
                  {isEn
                    ? 'No artworks stored in your Studio yet.'
                    : 'Im Atelier sind aktuell noch keine Kunstwerke gespeichert.'}
                </p>
                {onOpenEaselStage && (
                  <button
                    type="button"
                    data-variant="primary"
                    onClick={() => {
                      setEaselPickerOpen(false);
                      onOpenEaselStage();
                    }}
                    className="mx-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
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
                      data-active={selected ? 'true' : undefined}
                      onClick={() => {
                        updateWallpaper({
                          mode: 'easel',
                          easelMediaId: art.mediaId,
                          easelPreviewUrl: art.previewUrl,
                          easelTitle: art.title,
                        });
                        setEaselPickerOpen(false);
                      }}
                      className="mx-choice group relative overflow-hidden aspect-square text-left transition-all cursor-pointer"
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
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] flex items-center justify-center shadow">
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
          <div
            data-mx-modal="window"
            className="mx-window w-full max-w-md p-4 space-y-3 text-[var(--mx-card-fg)]"
          >
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={activeNoteEditor.name}
                onChange={(e) =>
                  setActiveNoteEditor({ ...activeNoteEditor, name: e.target.value })
                }
                className="mx-input flex-1 px-2.5 py-1 text-xs font-semibold outline-none"
              />
              <button
                type="button"
                data-mx-ghost="true"
                onClick={() => setActiveNoteEditor(null)}
                className="mx-btn p-1 opacity-75 hover:opacity-100 cursor-pointer"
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
              className="mx-input w-full p-2.5 text-xs outline-none"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleDeleteKioskItem(activeNoteEditor.id)}
                className="mx-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-500 hover:bg-rose-500/15 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isEn ? 'Delete' : 'Löschen'}</span>
              </button>
              <button
                type="button"
                data-variant="primary"
                onClick={() => {
                  const next = kioskItems.map((it) =>
                    it.id === activeNoteEditor.id ? activeNoteEditor : it
                  );
                  setKioskItems(next);
                  saveKioskItems(next);
                  setActiveNoteEditor(null);
                }}
                className="mx-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isEn ? 'Save' : 'Speichern'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};