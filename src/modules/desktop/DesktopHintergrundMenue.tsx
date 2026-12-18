import { Capacitor } from '@capacitor/core';
import {
  Check,
  FilePlus2,
  FolderPlus,
  LayoutGrid,
  Monitor,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  PRESET_GRADIENTS,
  getPresetDisplayMeta,
  type DesktopWallpaperState,
} from './desktopWallpaperPresets';

export interface EaselGalleryCandidate {
  id: string;
  title: string;
  mediaId: string;
  previewUrl: string;
}

export interface DesktopHintergrundMenueProps {
  ctxMenu: { x: number; y: number } | null;
  onCloseMenu: () => void;
  wallpaper: DesktopWallpaperState;
  onUpdateWallpaper: (patch: Partial<DesktopWallpaperState>) => void;
  onResetWallpaper: () => void;
  onTriggerUploadWallpaper: () => void;
  onOpenEaselPicker: () => void;
  onCreateRealFolder: () => void;
  onCreateRealNoteFile: () => void;
  onOpenTerminal: () => void;
  onOpenTrashWindow: () => void;
  compactGrid: boolean;
  onToggleCompactGrid: () => void;
  easelPickerOpen: boolean;
  onCloseEaselPicker: () => void;
  easelCandidates: EaselGalleryCandidate[];
  onOpenEaselStage?: () => void;
}

export const DesktopHintergrundMenue: React.FC<DesktopHintergrundMenueProps> = ({
  ctxMenu,
  onCloseMenu,
  wallpaper,
  onUpdateWallpaper,
  onResetWallpaper,
  onTriggerUploadWallpaper,
  onOpenEaselPicker,
  onCreateRealFolder,
  onCreateRealNoteFile,
  onOpenTerminal,
  onOpenTrashWindow,
  compactGrid,
  onToggleCompactGrid,
  easelPickerOpen,
  onCloseEaselPicker,
  easelCandidates,
  onOpenEaselStage,
}) => {
  const { language, t } = useTranslation();
  const isEn = language === 'en';

  return (
    <>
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
                onClick={onCloseMenu}
                className="mx-btn p-1 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onTriggerUploadWallpaper}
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
              onClick={onOpenEaselPicker}
              className="mx-menuitem gap-2.5 px-2.5 py-2 text-left font-medium transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                <span>
                  {isEn ? 'Choose artwork from Studio…' : 'Bild aus dem Atelier wählen…'}
                </span>
              </span>
            </button>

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
                      onClick={() => onUpdateWallpaper({ mode: 'preset', presetId: preset.id })}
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
                onChange={(e) => onUpdateWallpaper({ dimPct: Number(e.target.value) })}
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
                onChange={(e) => onUpdateWallpaper({ blurPx: Number(e.target.value) })}
                className="w-full accent-[var(--lumina-accent)] h-1.5 cursor-pointer"
              />
            </div>

            <div
              style={{ borderTop: '1px solid var(--mx-divider, var(--mx-card-border))' }}
              className="pt-1 space-y-0.5"
            >
              <button
                type="button"
                onClick={onCreateRealFolder}
                className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <FolderPlus className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                  <span>{isEn ? 'New Folder on Desktop' : 'Neuer Ordner auf Schreibtisch'}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={onCreateRealNoteFile}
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
                  onOpenTrashWindow();
                  onCloseMenu();
                }}
                className="mx-menuitem gap-2.5 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Trash2 className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                  <span>{t('os.trash.windowTitle')}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenTerminal();
                  onCloseMenu();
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
                  onToggleCompactGrid();
                  onCloseMenu();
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
                  onClick={onResetWallpaper}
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
                onClick={onCloseEaselPicker}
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
                      onCloseEaselPicker();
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
                        onUpdateWallpaper({
                          mode: 'easel',
                          easelMediaId: art.mediaId,
                          easelPreviewUrl: art.previewUrl,
                          easelTitle: art.title,
                        });
                        onCloseEaselPicker();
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
    </>
  );
};
