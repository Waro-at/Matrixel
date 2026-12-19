import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  DEFAULT_WOL_URL_VPN,
  loadWolConfig,
  saveWolConfig,
  subscribeWolConfigChange,
  triggerWakePc,
  type WolConfig,
} from '../../services/llmClient';
import { WakePcIcon } from '../WakePcIcon';

export const SettingsLocalWakeOnLanCard: React.FC = () => {
  const { t } = useTranslation();
  const [wolConfig, setWolConfig] = useState<WolConfig>(() => loadWolConfig());
  const [wolTestBusy, setWolTestBusy] = useState(false);
  const [wolTestFeedback, setWolTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    return subscribeWolConfigChange(() => {
      setWolConfig(loadWolConfig());
    });
  }, []);

  const handleUpdateWolConfig = (patch: Partial<WolConfig>) => {
    const next = saveWolConfig(patch);
    setWolConfig(next);
  };

  const handleTestWakePc = async () => {
    setWolTestBusy(true);
    setWolTestFeedback(null);
    try {
      const allMacs = (wolConfig.devices || []).map((d) => d.mac).filter(Boolean);
      const res = await triggerWakePc(
        allMacs.length > 0 ? { ...wolConfig, targetMacs: allMacs } : wolConfig
      );
      setWolTestFeedback({
        ok: res.ok,
        message: res.ok
          ? t('settings.ui.wakeSignalSent', { v1: res.detail })
          : t('settings.ui.wakeCommandFailed', { v1: res.detail }),
      });
    } catch (err: unknown) {
      setWolTestFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('settings.ui.errorSendingWakeSignal'),
      });
    } finally {
      setWolTestBusy(false);
    }
  };

  return (
    <div
      data-hebamme-spot="set-local-wol"
      className="pt-3 border-t border-black/8 dark:border-white/8 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-1.5">
            <WakePcIcon className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
            <span>{t('settings.ui.showWakeHomePc')}</span>
          </div>
          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
            {t('settings.ui.optionalWakesYourLocal')}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={wolConfig.enabled}
          onClick={() => handleUpdateWolConfig({ enabled: !wolConfig.enabled })}
          className={
            'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ' +
            (wolConfig.enabled ? 'bg-[var(--lumina-accent)]' : 'bg-black/20 dark:bg-white/20')
          }
          aria-label={t('settings.ui.toggleWakeHomePc')}
        >
          <span
            className={
              'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ' +
              (wolConfig.enabled ? 'translate-x-5' : 'translate-x-0')
            }
          />
        </button>
      </div>

      {wolConfig.enabled && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white/70 dark:bg-black/25 p-3 space-y-3">
          <div className="space-y-1">
            <label
              htmlFor="wol-url-vpn"
              className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
            >
              {t('settings.ui.wakeServerUrlVpn')}
            </label>
            <input
              id="wol-url-vpn"
              type="url"
              value={wolConfig.urlVpn}
              onChange={(e) => handleUpdateWolConfig({ urlVpn: e.target.value })}
              placeholder={DEFAULT_WOL_URL_VPN}
              className="w-full min-h-[40px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="wol-url-lan"
              className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
            >
              {t('settings.ui.wakeServerUrlHome')}
            </label>
            <input
              id="wol-url-lan"
              type="url"
              value={wolConfig.urlLan}
              onChange={(e) => handleUpdateWolConfig({ urlLan: e.target.value })}
              placeholder="http://192.168.0.10:8080/wake"
              className="w-full min-h-[40px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <button
              type="button"
              onClick={() =>
                handleUpdateWolConfig({
                  urlLan: 'http://192.168.0.145:3000/api/wake-pc',
                  urlVpn: 'http://100.122.208.56:3000/api/wake-pc',
                  mac: '30:C5:99:CF:5F:DB',
                  devices: [
                    { id: 'walter-pc', name: 'Walters PC (Tempel)', mac: '30:C5:99:CF:5F:DB' },
                    { id: 'romana-pc', name: 'Romanas Linux-PC', mac: '9C:6B:00:C1:4C:76' },
                  ],
                })
              }
              className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
            >
              🍓⚡ 1-TB-Raspberry-Pi + Walters & Romanas PC eintragen
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#5F6368] dark:text-[#9AA0A6]">
                🖥️ Aufweckbare PCs im Heimnetz (über Raspberry Pi weckbar)
              </span>
              <button
                type="button"
                onClick={() => {
                  const cur =
                    wolConfig.devices && wolConfig.devices.length > 0
                      ? wolConfig.devices
                      : [{ id: 'pc-1', name: 'Heim-PC', mac: wolConfig.mac || '' }];
                  handleUpdateWolConfig({
                    devices: [
                      ...cur,
                      { id: 'pc-' + Date.now(), name: 'PC ' + (cur.length + 1), mac: '' },
                    ],
                  });
                }}
                className="rounded-lg border border-black/15 dark:border-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                + Weiterer PC
              </button>
            </div>

            {(wolConfig.devices && wolConfig.devices.length > 0
              ? wolConfig.devices
              : [{ id: 'pc-1', name: 'Heim-PC', mac: wolConfig.mac }]
            ).map((dev, idx, arr) => (
              <div key={dev.id} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                <input
                  type="text"
                  value={dev.name}
                  onChange={(e) => {
                    const next = arr.map((item, i) =>
                      i === idx ? { ...item, name: e.target.value } : item
                    );
                    handleUpdateWolConfig({ devices: next, mac: next[0]?.mac || wolConfig.mac });
                  }}
                  placeholder="Name (z. B. Romanas PC)"
                  className="sm:col-span-5 min-h-[38px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-2.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
                />
                <input
                  type="text"
                  value={dev.mac}
                  onChange={(e) => {
                    const next = arr.map((item, i) =>
                      i === idx ? { ...item, mac: e.target.value } : item
                    );
                    handleUpdateWolConfig({ devices: next, mac: next[0]?.mac || wolConfig.mac });
                  }}
                  placeholder="AA:BB:CC:DD:EE:FF"
                  className="sm:col-span-5 min-h-[38px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-2.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3]"
                />
                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    title={(dev.name || 'PC') + ' jetzt wecken'}
                    onClick={() => void triggerWakePc({ ...wolConfig, targetMacs: [dev.mac] })}
                    className="min-h-[36px] px-2.5 rounded-xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] text-xs font-bold hover:brightness-95 cursor-pointer"
                  >
                    ⚡
                  </button>
                  {arr.length > 1 && (
                    <button
                      type="button"
                      title="Gerät entfernen"
                      onClick={() => {
                        const next = arr.filter((_, i) => i !== idx);
                        handleUpdateWolConfig({ devices: next, mac: next[0]?.mac || '' });
                      }}
                      className="min-h-[36px] px-2 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              disabled={wolTestBusy}
              onClick={() => void handleTestWakePc()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              <WakePcIcon className={'w-4 h-4 shrink-0 ' + (wolTestBusy ? 'animate-pulse' : '')} />
              <span>
                {wolTestBusy
                  ? t('settings.ui.sendingWakeSignal')
                  : t('settings.ui.testNowWakePc')}
              </span>
            </button>
            {wolTestFeedback && (
              <span
                className={
                  'inline-flex items-center gap-1 text-[11px] font-medium ' +
                  (wolTestFeedback.ok
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-rose-700 dark:text-rose-300')
                }
              >
                {wolTestFeedback.ok && <WakePcIcon className="w-3.5 h-3.5 shrink-0" />}
                <span>{wolTestFeedback.message}</span>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
