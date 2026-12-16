import { testLocalEaselServerUniversal } from '../../modules/easel/easelRuntimeClient';
import React, { useState } from 'react';
import { Palette, RefreshCw } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  loadEaselEngineConfig,
  resolveEffectiveEaselLocalUrl,
  saveEaselEngineConfig,
  subscribeEaselConfigChange,
} from '../../modules/easel/easelDb';
import { type EaselEngineConfig, type EaselLocalProtocol } from '../../modules/easel/easelTypes';

export interface EaselLocalServerCardProps {
  activeHomeRouteUrl?: string | null;
}

export const EaselLocalServerCard: React.FC<EaselLocalServerCardProps> = ({
  activeHomeRouteUrl,
}) => {
  const { t } = useTranslation();
  const [cfg, setCfg] = useState<EaselEngineConfig>(() => loadEaselEngineConfig());
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  React.useEffect(() => {
    return subscribeEaselConfigChange((next) => setCfg(next));
  }, []);

  const update = (patch: Partial<EaselEngineConfig>) => {
    const next = saveEaselEngineConfig(patch);
    setCfg(next);
  };

  const handleProtocolSelect = (proto: EaselLocalProtocol) => {
    const nextPatch: Partial<EaselEngineConfig> = { localProtocol: proto };
    if (proto === 'comfyui' && cfg.localUrl === 'http://localhost:7860') {
      nextPatch.localUrl = 'http://localhost:8188';
    } else if (proto !== 'comfyui' && cfg.localUrl === 'http://localhost:8188') {
      nextPatch.localUrl = 'http://localhost:7860';
    }
    update(nextPatch);
    setFeedback(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const effectiveUrl = resolveEffectiveEaselLocalUrl(cfg, activeHomeRouteUrl);
      const data = await testLocalEaselServerUniversal(cfg.localProtocol, effectiveUrl);
      setFeedback({
        ok: Boolean(data.ok),
        message: data.message || (data.ok ? t('easel.settings.testOk') : t('easel.settings.testFail')),
      });
    } catch (err: unknown) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('easel.settings.testFail'),
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      data-hebamme-spot="set-mod-easel-local"
      className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Palette className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)] mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('easel.settings.localTitle')}
            </div>
            <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed mt-0.5">
              {t('easel.settings.localSubtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={cfg.localEnabled}
          aria-label={t('easel.settings.localTitle')}
          onClick={() => update({ localEnabled: !cfg.localEnabled })}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors cursor-pointer ${
            cfg.localEnabled ? 'bg-[var(--lumina-accent)]' : 'bg-black/20 dark:bg-white/20'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
              cfg.localEnabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {cfg.localEnabled && (
        <div className="space-y-3 pt-2 border-t border-black/8 dark:border-white/10">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            {(
              [
                { id: 'openai-images', label: '⚡ sd-server (FLUX / GGUF)' },
                { id: 'a1111', label: '🛠️ Forge / A1111' },
                { id: 'comfyui', label: '🧩 ComfyUI (:8188)' },
              ] as const
            ).map((opt) => {
              const active = cfg.localProtocol === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleProtocolSelect(opt.id)}
                  className={`min-h-[36px] rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-text)]'
                      : 'border-black/10 dark:border-white/10 bg-white/85 dark:bg-black/35 text-[#5F6368] dark:text-[#9AA0A6]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
              {t('easel.settings.serverUrlLabel')}
            </label>
            <input
              type="text"
              value={cfg.localUrl}
              onChange={(e) => update({ localUrl: e.target.value })}
              placeholder={
                cfg.localProtocol === 'comfyui'
                  ? 'http://localhost:8188'
                  : 'http://localhost:7860'
              }
              className="w-full min-h-[40px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
            />
            {cfg.localProtocol === 'openai-images' && (
              <p className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] px-1">
                {t('easel.settings.serverUrlLabel')} · {t('settings.engines.localPresets')}
              </p>
            )}
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none text-[11px] text-[#1F1F1F] dark:text-[#E3E3E3]">
            <input
              type="checkbox"
              checked={cfg.useHomePcFallbackIp}
              onChange={(e) => update({ useHomePcFallbackIp: e.target.checked })}
              className="mt-0.5 rounded accent-[var(--lumina-accent)]"
            />
            <span>{t('easel.settings.followHomeIp')}</span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none text-[11px] text-[#1F1F1F] dark:text-[#E3E3E3]">
            <input
              type="checkbox"
              checked={cfg.freeOllamaVramBeforePaint}
              onChange={(e) => update({ freeOllamaVramBeforePaint: e.target.checked })}
              className="mt-0.5 rounded accent-[var(--lumina-accent)]"
            />
            <span>{t('easel.settings.freeVramLabel')}</span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${testing ? 'animate-spin' : ''}`} />
              <span>{t('easel.settings.testBtn')}</span>
            </button>

            {feedback && (
              <span
                className={`text-[11px] font-medium ${
                  feedback.ok
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {feedback.message}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
