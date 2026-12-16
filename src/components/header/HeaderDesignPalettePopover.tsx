import React from 'react';
import { Palette } from 'lucide-react';
import type { AppSettings, ColorPaletteId } from '../../types/chat';
import { COLOR_PALETTES } from '../../constants/palettes';
import {
  applyActiveDesignToDom,
  BUILT_IN_ID_LIST,
  deleteCustomDesign,
  exportDesignTemplateJson,
  getAllAvailableDesigns,
  importCustomDesignFromJson,
} from '../../designs/designRegistry';
import type { DesignManifest } from '../../designs/designTypes';
import { localizePaletteName, localizePaletteSubtitle, type LanguageCode } from '../../i18n/translations';
import type { AppTranslationKey } from '../../i18n/LanguageContext';
import { MxPortalPopover } from '../../core/ui/MxPortalPopover';

export interface HeaderDesignPalettePopoverProps {
  palettePickerRef: React.RefObject<HTMLDivElement | null>;
  palettePickerOpen: boolean;
  setPalettePickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  activePaletteId: ColorPaletteId;
  t: (key: AppTranslationKey, varsOrFallback?: any) => string;
  language: LanguageCode;
}

const WORKSPACE_DESIGN_IDS = new Set<string>([
  'studio',
  'minimal',
  'sculpted',
  'shadow',
  'glass',
  'paper',
]);

export function HeaderDesignPalettePopover({
  palettePickerRef,
  palettePickerOpen,
  setPalettePickerOpen,
  settings,
  setSettings,
  activePaletteId,
  t,
}: HeaderDesignPalettePopoverProps) {
  const [, setCustomVersion] = React.useState(0);

  React.useEffect(() => {
    try {
      if (
        typeof document !== 'undefined' &&
        typeof window !== 'undefined' &&
        window.localStorage.getItem('matrixel_palette_override') === '1'
      ) {
        document.documentElement.setAttribute('data-palette-override', 'true');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const allDesigns = getAllAvailableDesigns();
  const workspaceDesigns = allDesigns.filter((d) => WORKSPACE_DESIGN_IDS.has(d.id));
  const themeAndCustomDesigns = allDesigns.filter((d) => !WORKSPACE_DESIGN_IDS.has(d.id));
  const activeDesignId = settings.design || 'studio';

  const renderDesignTile = (dsn: DesignManifest) => {
    const activeDsn = activeDesignId === dsn.id;
    const isCustom = !BUILT_IN_ID_LIST.includes(dsn.id as any);
    const dsnTitle = dsn.nameKey ? t(dsn.nameKey as AppTranslationKey) : dsn.fallbackName;
    const dsnSub = dsn.subtitleKey ? t(dsn.subtitleKey as AppTranslationKey) : dsn.fallbackSubtitle;

    return (
      <div key={dsn.id} className="relative group min-w-0">
        <button
          type="button"
          data-active={activeDsn ? 'true' : undefined}
          onClick={() => {
            try {
              window.localStorage.removeItem('matrixel_palette_override');
              document.documentElement.removeAttribute('data-palette-override');
            } catch {
              // ignore
            }
            setSettings((prev) => ({ ...prev, design: dsn.id }));
            applyActiveDesignToDom(dsn.id);
          }}
          className={`mx-choice w-full px-2.5 py-2 text-left transition-all cursor-pointer ${
            activeDsn
              ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))]'
              : 'hover:bg-black/5 dark:hover:bg-white/6'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm leading-none shrink-0">{dsn.icon}</span>
            <span className="text-[11.5px] font-semibold leading-tight truncate">{dsnTitle}</span>
          </div>
          <div className="text-[10px] opacity-75 line-clamp-1 mt-0.5">{dsnSub}</div>
        </button>
        {isCustom && (
          <button
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              deleteCustomDesign(dsn.id);
              setCustomVersion((v) => v + 1);
              if (activeDesignId === dsn.id) {
                setSettings((prev) => ({ ...prev, design: 'studio' }));
                applyActiveDesignToDom('studio');
              }
            }}
            className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/30 hover:bg-black/55 text-white text-[10px] leading-none flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            title="×"
          >
            ×
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="relative shrink-0" ref={palettePickerRef}>
      <button
        data-hebamme-spot="main-hdr-palette"
        data-mx-hdr-btn="true"
        data-active={palettePickerOpen ? 'true' : undefined}
        type="button"
        onClick={() => setPalettePickerOpen((prev) => !prev)}
        className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
        title={t('app.choosePaletteTitle')}
        aria-label={t('app.choosePaletteTitle')}
        aria-expanded={palettePickerOpen}
      >
        <Palette className="w-5 h-5" />
      </button>

      <MxPortalPopover
        isOpen={palettePickerOpen}
        onClose={() => setPalettePickerOpen(false)}
        anchorRef={palettePickerRef}
        width={356}
        align="right"
      >
        <div className="overflow-y-auto space-y-2.5 pr-0.5 text-xs">
          {/* Hell / Dunkel / System */}
          <div className="pb-2 border-b space-y-1.5" style={{ borderColor: 'var(--mx-card-border)' }}>
            <span className="block px-1 text-[10px] font-semibold uppercase tracking-wider opacity-70">
              {t('settings.designModeLabel')}
            </span>
            <div className="mx-segment grid grid-cols-3 gap-1 p-1">
              {(
                [
                  { id: 'system' as const, label: t('settings.themeSystemShort') },
                  { id: 'light' as const, label: t('settings.themeLight') },
                  { id: 'dark' as const, label: t('settings.themeDark') },
                ]
              ).map((opt) => {
                const active = (settings.theme ?? 'system') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-active={active ? 'true' : undefined}
                    onClick={() => setSettings((prev) => ({ ...prev, theme: opt.id }))}
                    className="mx-btn min-h-[30px] px-1.5 text-[11px] font-semibold transition-colors cursor-pointer truncate"
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Designs + JSON Import/Export */}
          <div className="space-y-1.5 pb-2 border-b" style={{ borderColor: 'var(--mx-card-border)' }}>
            <div className="px-1 flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70 truncate">
                {t('app.chooseDesignTitle')}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <label
                  className="mx-btn px-2 py-0.5 text-[10.5px] font-medium cursor-pointer text-[var(--lumina-accent-text)]"
                  title={t('design.importHint')}
                >
                  + {t('design.loadBtn')}
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      f.text().then((txt) => {
                        try {
                          const imported = importCustomDesignFromJson(txt);
                          setCustomVersion((v) => v + 1);
                          setSettings((prev) => ({ ...prev, design: imported.id }));
                          applyActiveDesignToDom(imported.id);
                        } catch (err) {
                          alert(err instanceof Error ? err.message : String(err));
                        }
                      });
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([exportDesignTemplateJson(settings.design)], {
                      type: 'application/json',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${settings.design || 'studio'}.matrixel-design.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="mx-btn px-2 py-0.5 text-[10.5px] font-medium cursor-pointer"
                  title={t('design.exportHint')}
                >
                  ↓ JSON
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {workspaceDesigns.map(renderDesignTile)}
            </div>

            {themeAndCustomDesigns.length > 0 && (
              <div className="pt-1.5 border-t grid grid-cols-2 gap-1.5" style={{ borderColor: 'var(--mx-card-border)' }}>
                {themeAndCustomDesigns.map(renderDesignTile)}
              </div>
            )}
          </div>

          {/* Farbwelten */}
          <div className="space-y-1">
            <span className="block px-1 text-[10px] font-semibold uppercase tracking-wider opacity-70">
              {t('app.choosePaletteTitle')}
            </span>
            {COLOR_PALETTES.map((pal) => {
              const isChosen = activePaletteId === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  data-active={isChosen ? 'true' : undefined}
                  onClick={() => {
                    try {
                      window.localStorage.setItem('matrixel_palette_override', '1');
                      document.documentElement.setAttribute('data-palette-override', 'true');
                    } catch {
                      // ignore
                    }
                    setSettings((prev) => ({ ...prev, palette: pal.id }));
                  }}
                  className={`mx-choice w-full min-h-[38px] flex items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    isChosen
                      ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))]'
                      : 'hover:bg-black/5 dark:hover:bg-white/6'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{localizePaletteName(pal.id, t)}</div>
                    <div className="text-[10.5px] opacity-75 truncate">{localizePaletteSubtitle(pal.id, t)}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {pal.swatches.map((hex, idx) => (
                      <span
                        key={idx}
                        className="mx-swatch w-3.5 h-3.5 inline-block rounded-full border"
                        style={{ backgroundColor: hex, borderColor: 'rgba(128,128,128,0.35)' }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </MxPortalPopover>
    </div>
  );
}
