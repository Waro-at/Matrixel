import React, { useState } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import type { ConnectionTransport } from '../../types/chat';

export const LINUX_ANDROID_PRESETS = [
  {
    labelKey: 'modal.preset.linuxOllama' as const,
    provider: 'ollama' as const,
    url: 'http://localhost:11434',
    transport: 'browser-direct' as ConnectionTransport,
  },
  {
    labelKey: 'modal.preset.lmStudio' as const,
    provider: 'openai-compatible' as const,
    url: 'http://localhost:1234/v1',
    transport: 'browser-direct' as ConnectionTransport,
  },
  {
    labelKey: 'modal.preset.llamaCpp' as const,
    provider: 'openai-compatible' as const,
    url: 'http://localhost:8080/v1',
    transport: 'browser-direct' as ConnectionTransport,
  },
];

export const SettingsLocalVpnTipCard: React.FC = () => {
  const { t } = useTranslation();
  const [selectedVpnTip, setSelectedVpnTip] = useState<
    'tailscale' | 'netbird' | 'wireguard' | 'zerotier'
  >('tailscale');

  return (
    <details className="rounded-xl border border-black/8 dark:border-white/10 bg-white/65 dark:bg-black/25 px-3 py-2">
      <summary className="cursor-pointer text-[11px] font-medium text-[#444746] dark:text-[#C4C7C5] select-none flex items-center gap-1.5">
        <Globe className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
        <span>{t('settings.ui.openSourceVpnGuide')}</span>
      </summary>
      <div className="mt-2.5 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'tailscale', label: 'Tailscale' },
              { id: 'netbird', label: t('settings.ui.netbirdOpenSourceEu') },
              { id: 'wireguard', label: t('settings.ui.wireguardFritzBoxNative') },
              { id: 'zerotier', label: 'ZeroTier / Headscale' },
            ] as const
          ).map((vpn) => {
            const activeVpn = selectedVpnTip === vpn.id;
            return (
              <button
                key={vpn.id}
                type="button"
                onClick={() => setSelectedVpnTip(vpn.id)}
                className={
                  'rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ' +
                  (activeVpn
                    ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-soft-fg)]'
                    : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6')
                }
              >
                {vpn.label}
              </button>
            );
          })}
        </div>
        <div className="rounded-lg bg-black/4 dark:bg-white/5 px-2.5 py-2 text-[11px] leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
          {selectedVpnTip === 'tailscale' && (
            <span>
              <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">Tailscale / Headscale:</strong>{' '}
              {t('settings.ui.enterYourVirtual100')}
            </span>
          )}
          {selectedVpnTip === 'netbird' && (
            <span>
              <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                NetBird (100 % Open Source, EU/DSGVO):
              </strong>{' '}
              {t('settings.ui.enterYourHomePc')}
            </span>
          )}
          {selectedVpnTip === 'wireguard' && (
            <span>
              <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                WireGuard (z. B. Fritz!Box VPN):
              </strong>{' '}
              {t('settings.ui.connectsDirectlyIntoYour')}
            </span>
          )}
          {selectedVpnTip === 'zerotier' && (
            <span>
              <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">ZeroTier / Headscale:</strong>{' '}
              {t('settings.ui.enterTheVirtualPeer')}
            </span>
          )}
        </div>
      </div>
    </details>
  );
};
