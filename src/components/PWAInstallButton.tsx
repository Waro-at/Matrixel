import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useTranslation } from '../i18n/LanguageContext';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const { t } = useTranslation();

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] font-medium transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lumina-accent)] whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[44px] px-3 py-2 text-xs' : 'w-full min-h-[44px] px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t('pwa.installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/10 px-4 py-2 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>{t('pwa.addToHome')}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1E1F20] border border-black/10 dark:border-white/10 p-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {t('pwa.installTitle')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5"
                  aria-label={t('common.close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                {t('pwa.iosStep1')}<br />
                {t('pwa.iosStep2')}
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#F0F4F9] dark:bg-[#282A2C] py-2.5 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                {t('common.understand')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
