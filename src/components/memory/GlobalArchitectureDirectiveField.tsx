import React from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export interface GlobalArchitectureDirectiveFieldProps {
  value: string;
  dirty: boolean;
  saved: boolean;
  wordCount: number;
  onChange: (val: string) => void;
  onSave: () => void;
}

export const GlobalArchitectureDirectiveField: React.FC<GlobalArchitectureDirectiveFieldProps> = ({
  value,
  dirty,
  saved,
  wordCount,
  onChange,
  onSave,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="global-architecture-directive"
          className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
        >
          {t('memoryInspector.ui.architectureDirectiveLabel')}
        </label>
        <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
          {wordCount} {t('memoryInspector.ui.words')}
        </span>
      </div>
      <textarea
        id="global-architecture-directive"
        rows={5}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('memoryInspector.ui.architectureDirectivePlaceholder')}
        className="w-full rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 p-3 text-xs sm:text-sm leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
      />
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onSave}
          disabled={!dirty && !saved}
          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-45 transition-colors"
        >
          {saved ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              <span>{t('common.saved')}</span>
            </>
          ) : (
            <span>{t('common.save')}</span>
          )}
        </button>
      </div>
    </div>
  );
};