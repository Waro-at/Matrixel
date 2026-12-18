import React, { useEffect, useState } from 'react';
import { Command } from 'lucide-react';
import { initialisiereOsKernBefehle } from '../../core/os/commandBus/OsKernBefehle';
import { useTranslation } from '../../i18n/LanguageContext';
import { OsCommandPaletteModal } from '../os/OsCommandPaletteModal';

/**
 * Kopfleisten-Starter + globaler Strg+K / Cmd+K Tastatur-Waechter fuer den Matrixel-OS Befehlsbus.
 */
export const OsCommandLauncherButton: React.FC = () => {
  const { t } = useTranslation();
  const [offen, setOffen] = useState(false);

  useEffect(() => {
    initialisiereOsKernBefehle();
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOffen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <button
        data-mx-hdr-btn="true"
        type="button"
        onClick={() => setOffen(true)}
        className="min-h-[36px] px-2.5 inline-flex items-center gap-1 rounded-full border border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
        title={t('os.cmd.launcherTooltip')}
      >
        <Command className="w-3.5 h-3.5" />
        <span className="hidden xl:inline text-[11px] font-mono opacity-80">^K</span>
      </button>
      <OsCommandPaletteModal offen={offen} onClose={() => setOffen(false)} />
    </>
  );
};
