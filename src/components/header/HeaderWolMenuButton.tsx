import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, RefreshCw, Zap } from 'lucide-react';
import { WakePcIcon } from '../WakePcIcon';
import type { WolConfig, WolTargetDevice } from '../../services/llmClient';

export interface HeaderWolMenuButtonProps {
  wolConfig: WolConfig;
  wolButtonState: 'idle' | 'waking' | 'awake';
  onWake: (targetMacs?: string[]) => void;
  t: (key: string) => string;
}

export const HeaderWolMenuButton: React.FC<HeaderWolMenuButtonProps> = ({
  wolConfig,
  wolButtonState,
  onWake,
  t,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 56, right: 16 });
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const validDevices: WolTargetDevice[] = (wolConfig.devices || []).filter(
    (d) => d.mac && d.mac.trim().length >= 11
  );

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (btnRef.current?.contains(target as Node)) return;
      if (target?.closest('[data-mx-wol-popover="true"]')) return;
      setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [menuOpen]);

  const handleClick = () => {
    if (validDevices.length <= 1) {
      onWake(validDevices[0] ? [validDevices[0].mac] : undefined);
      return;
    }
    if (btnRef.current && typeof window !== 'undefined') {
      const rect = btnRef.current.getBoundingClientRect();
      setCoords({
        top: Math.round(rect.bottom + 8),
        right: Math.max(8, Math.round(window.innerWidth - rect.right)),
      });
    }
    setMenuOpen((prev) => !prev);
  };

  return (
    <>
      <button
        ref={btnRef}
        data-hebamme-spot="main-hdr-wol"
        data-mx-hdr-btn="true"
        data-active={wolButtonState === 'awake' || wolButtonState === 'waking' || menuOpen ? 'true' : undefined}
        type="button"
        onClick={handleClick}
        disabled={wolButtonState === 'waking'}
        className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1 rounded-full transition-colors shrink-0 ${
          wolButtonState === 'awake'
            ? 'px-2.5 text-emerald-600 dark:text-emerald-400 bg-emerald-500/12 hover:bg-emerald-500/18'
            : wolButtonState === 'waking'
            ? 'px-2.5 text-[var(--lumina-accent-text)] bg-[var(--lumina-accent-soft)]/50 cursor-wait'
            : 'text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
        }`}
        title={
          wolButtonState === 'waking'
            ? t('app.wolWakingTitle')
            : wolButtonState === 'awake'
            ? t('app.wolAwakeTitle')
            : validDevices.length > 1
            ? `PC über Raspberry Pi aufwecken (${validDevices.length} Geräte)`
            : t('app.wolIdleTitle')
        }
        aria-label={t('app.wolAriaLabel')}
      >
        {wolButtonState === 'idle' && <WakePcIcon className="w-5 h-5 shrink-0" />}
        {wolButtonState === 'waking' && (
          <>
            <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            <span className="hidden sm:inline text-[11px] font-semibold">{t('app.wolWakingShort')}</span>
          </>
        )}
        {wolButtonState === 'awake' && (
          <>
            <Check className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline text-[11px] font-semibold">{t('app.wolAwakeShort')}</span>
          </>
        )}
      </button>

      {menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-mx-wol-popover="true"
            data-mx-modal="window"
            style={{ top: coords.top, right: coords.right }}
            className="mx-menu fixed z-[140] w-64 rounded-2xl p-2 shadow-2xl border border-black/15 dark:border-white/15 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-xl space-y-1 text-xs"
          >
            <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--lumina-accent-text)] border-b border-black/10 dark:border-white/10">
              🍓⚡ PC über Raspberry Pi wecken
            </div>
            {validDevices.map((dev) => (
              <button
                key={dev.id}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onWake([dev.mac]);
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-black/6 dark:hover:bg-white/10 text-left font-semibold text-[#1F1F1F] dark:text-white transition-colors cursor-pointer"
              >
                <span className="truncate flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">{dev.name || 'PC'}</span>
                </span>
                <span className="text-[10px] font-mono opacity-60 shrink-0">{dev.mac.slice(-5)}</span>
              </button>
            ))}
            <div className="pt-1 border-t border-black/10 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onWake(validDevices.map((d) => d.mac));
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] font-bold hover:brightness-95 transition-all cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Alle {validDevices.length} PCs aufwecken</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
