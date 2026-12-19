import React, { useEffect, useState } from 'react';
import { Cpu, Download, RefreshCw, Wand2 } from 'lucide-react';
import type {
  KiHardwareKontext,
  KiPullStatusSnapshot,
} from '../../../core/orchester/KiAnforderungsProfil';
import { defaultKiHardwareBerater } from '../../../core/orchester/KiHardwareBeraterEngine';
import { defaultKiOrchesterRegistry } from '../../../core/orchester/KiOrchesterRegistry';
import { defaultOsKiOrchesterClient } from '../../../core/orchester/OsKiOrchesterClient';
import { useTranslation } from '../../../i18n/LanguageContext';

export interface KiHardwareBegleiterBannerProps {
  hardware: KiHardwareKontext;
  ollamaBaseUrl?: string;
  onRefreshModels?: () => void;
}

/**
 * Aktiver, Hardware-ehrlicher Auswahl-Begleiter über dem KI-Orchester:
 * - Zeigt erkannte GPU + VRAM, installierte & gerade warme VRAM-Modelle.
 * - Bietet 1-Klick-Harmonie-Besetzung ohne VRAM-Ping-Pong.
 * - Bietet 1-Klick-Ollama-Download mit Live-Fortschrittsbalken komplett ohne Terminal.
 */
export const KiHardwareBegleiterBanner: React.FC<KiHardwareBegleiterBannerProps> = ({
  hardware,
  ollamaBaseUrl,
  onRefreshModels,
}) => {
  const { t } = useTranslation();
  const [installerOffen, setInstallerOffen] = useState(false);
  const [modellTag, setModellTag] = useState('');
  const [pullStatus, setPullStatus] = useState<KiPullStatusSnapshot | null>(null);
  const [harmonieMeldung, setHarmonieMeldung] = useState<string | null>(null);

  useEffect(() => {
    if (!pullStatus?.aktiv) return;
    const timer = window.setInterval(async () => {
      const st = await defaultOsKiOrchesterClient.leseDownloadStatus();
      if (st) {
        setPullStatus(st);
        if (!st.aktiv && st.fertig) {
          void defaultOsKiOrchesterClient.aktualisiereHardwareUndInventar(ollamaBaseUrl);
          onRefreshModels?.();
        }
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [pullStatus?.aktiv, ollamaBaseUrl, onRefreshModels]);

  const warmeModelle = hardware.ollamaModelle.filter((m) => m.vramLoadedBytes > 0);

  const besetzeLokalOptimal = () => {
    const plan = defaultKiHardwareBerater.berechneHarmonischeLokalBesetzung(
      defaultKiOrchesterRegistry.gibHauptberufe(),
      hardware
    );
    const anzahl = Object.keys(plan).length;
    if (anzahl > 0) {
      defaultKiOrchesterRegistry.wendeBesetzungsPlanAn(plan);
      setHarmonieMeldung(t('settings.orchester.advisor.autoAssignedToast', { count: anzahl }));
      window.setTimeout(() => setHarmonieMeldung(null), 4000);
    }
  };

  const starteDownload = async () => {
    const tag = modellTag.trim();
    if (!tag) return;
    const st = await defaultOsKiOrchesterClient.starteOllamaDownload(tag, ollamaBaseUrl);
    setPullStatus(st);
  };

  return (
    <div className="mx-card rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
            <span className="font-extrabold text-sm">
              {t('settings.orchester.advisor.title')}
            </span>
            {hardware.gpuErkannt && (
              <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent))]">
                🎮 {hardware.gpuModell}
                {hardware.vramGesamtGb > 0 ? ' · ' + hardware.vramGesamtGb + ' GB VRAM' : ''}
              </span>
            )}
          </div>
          <p className="text-xs opacity-80 leading-relaxed">
            {hardware.ollamaErreichbar
              ? t('settings.orchester.advisor.localReadySummary', {
                  count: hardware.ollamaModelle.length,
                  warm: warmeModelle.length,
                })
              : t('settings.orchester.advisor.remoteOrCloudSummary')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hardware.ollamaModelle.length > 0 && (
            <button
              type="button"
              onClick={besetzeLokalOptimal}
              className="mx-btn rounded-xl px-3 py-2 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
              data-variant="primary"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{t('settings.orchester.advisor.autoAssignBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setInstallerOffen((v) => !v)}
            className="mx-btn rounded-xl px-3 py-2 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>{t('settings.orchester.advisor.installModelBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void defaultOsKiOrchesterClient.aktualisiereHardwareUndInventar(ollamaBaseUrl);
              onRefreshModels?.();
            }}
            className="mx-btn rounded-xl p-2 text-xs cursor-pointer"
            title={t('settings.orchester.advisor.refreshHardwareTooltip')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {harmonieMeldung && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200">
          ✨ {harmonieMeldung}
        </div>
      )}

      {installerOffen && (
        <div className="rounded-xl border border-[var(--mx-card-border)] bg-black/[0.03] dark:bg-white/[0.04] p-3 space-y-2.5">
          <div className="text-xs font-bold">
            ⬇️ {t('settings.orchester.advisor.installerHeadline')}
          </div>
          <p className="text-[11px] opacity-75">
            {t('settings.orchester.advisor.installerHint')}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={modellTag}
              onChange={(e) => setModellTag(e.target.value)}
              placeholder={t('settings.orchester.advisor.installerPlaceholder')}
              style={{
                backgroundColor: 'var(--mx-input-bg, var(--lumina-surface))',
                color: 'var(--mx-card-fg, inherit)',
                borderColor: 'var(--mx-input-border, var(--mx-card-border))',
              }}
              className="flex-1 rounded-xl border px-3 py-2 text-xs font-mono outline-none focus:border-[var(--lumina-accent)]"
            />
            <button
              type="button"
              disabled={!modellTag.trim() || Boolean(pullStatus?.aktiv)}
              onClick={() => void starteDownload()}
              className="mx-btn rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer shrink-0"
              data-variant="primary"
            >
              {pullStatus?.aktiv
                ? t('settings.orchester.advisor.downloadingBtn')
                : t('settings.orchester.advisor.startDownloadBtn')}
            </button>
          </div>

          {pullStatus && (pullStatus.aktiv || pullStatus.fertig || pullStatus.fehler) && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span>
                  {pullStatus.modell} · {pullStatus.fehler || pullStatus.statusText}
                </span>
                <span className="tabular-nums">{pullStatus.prozent}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  style={{ width: pullStatus.prozent + '%' }}
                  className={
                    'h-full rounded-full transition-all ' +
                    (pullStatus.fehler ? 'bg-rose-500' : 'bg-[var(--lumina-accent)]')
                  }
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
