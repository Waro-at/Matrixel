import React from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import type { AppSettings } from '../../types/chat';

export interface SettingsZoomCardProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

export const SettingsZoomCard: React.FC<SettingsZoomCardProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const { t } = useTranslation();
  const currentZoom = Math.min(160, Math.max(85, Math.round(settings.uiZoom ?? 100)));

  const applyStep = (delta: number) => {
    const next = Math.min(160, Math.max(85, Math.round((currentZoom + delta) / 5) * 5));
    onUpdateSettings({ uiZoom: next });
  };

  return (
    <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            {t('settings.zoom.title')}
          </div>
          <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
            {t('settings.zoom.desc')}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="rounded-lg bg-[var(--lumina-accent-soft)]/55 px-2.5 py-1 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
            {currentZoom}%
          </span>
          {currentZoom !== 100 && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ uiZoom: 100 })}
              className="min-h-[30px] rounded-lg border border-black/12 dark:border-white/12 px-2 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5"
            >
              {t('settings.zoom.reset')}
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => applyStep(-5)}
          disabled={currentZoom <= 85}
          className="min-h-[38px] min-w-[42px] rounded-xl border border-black/12 dark:border-white/12 px-2.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] disabled:opacity-40 hover:bg-black/5 dark:hover:bg-white/5"
        >
          A−
        </button>
        <input
          type="range"
          min={85}
          max={160}
          step={5}
          value={currentZoom}
          onChange={(e) => onUpdateSettings({ uiZoom: Number(e.target.value) })}
          aria-label={t('settings.zoom.title')}
          className="w-full accent-[var(--lumina-accent)] cursor-pointer"
        />
        <button
          type="button"
          onClick={() => applyStep(5)}
          disabled={currentZoom >= 160}
          className="min-h-[38px] min-w-[42px] rounded-xl border border-black/12 dark:border-white/12 px-2.5 text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] disabled:opacity-40 hover:bg-black/5 dark:hover:bg-white/5"
        >
          A+
        </button>
      </div>
    </div>
  );
};
