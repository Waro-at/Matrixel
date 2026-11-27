import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Optional keyword the user must type (case-insensitive) to unlock confirm. */
  requireText?: string;
  requireTextPlaceholder?: string;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel,
  requireText,
  requireTextPlaceholder,
  secondaryAction,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t('archive.deleteConfirm');
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTypedText('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const isConfirmEnabled = requireText
    ? typedText.trim().toUpperCase() === requireText.trim().toUpperCase()
    : true;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl p-5 space-y-4 pb-safe"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h3
                id="confirm-dialog-title"
                className="font-display text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                {title}
              </h3>
              <div className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#444746] dark:text-[#C4C7C5] space-y-1.5">
                {description}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#5F6368] dark:text-[#9AA0A6] shrink-0"
            aria-label={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {requireText && (
          <div className="space-y-1.5 pt-1">
            <label
              htmlFor="confirm-dialog-keyword"
              className="block text-xs font-medium text-[#444746] dark:text-[#C4C7C5]"
            >
              {t('modal.confirm.typePrefix')}
              <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                {requireText}
              </span>
              {t('modal.confirm.typeSuffix')}
            </label>
            <input
              id="confirm-dialog-keyword"
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isConfirmEnabled) {
                  onConfirm();
                }
              }}
              placeholder={requireTextPlaceholder ?? requireText}
              autoFocus
              className="w-full min-h-[42px] rounded-xl bg-[var(--lumina-bg)] border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-rose-500"
            />
          </div>
        )}

        {secondaryAction && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 px-3 py-2 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
            >
              {secondaryAction.label}
            </button>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            autoFocus={!requireText}
            className="min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 px-4 py-2 text-xs sm:text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
          >
            {resolvedCancelLabel}
          </button>
          <button
            type="button"
            disabled={!isConfirmEnabled}
            onClick={onConfirm}
            className="min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs sm:text-sm font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none"
          >
            {resolvedConfirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
