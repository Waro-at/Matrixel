import React, { useState } from 'react';
import { Music, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react';
import { MxModelSelector } from '../../../core/models/MxModelSelector';
import {
  KI_PULT_INHERIT,
  type AbstraktesKiPult,
} from '../../../core/orchester/AbstraktesKiPult';
import type {
  KiHardwareKontext,
  KiKlangprobeErgebnis,
} from '../../../core/orchester/KiAnforderungsProfil';
import { defaultKiHardwareBerater } from '../../../core/orchester/KiHardwareBeraterEngine';
import { defaultOsKiOrchesterClient } from '../../../core/orchester/OsKiOrchesterClient';
import { useTranslation } from '../../../i18n/LanguageContext';

export interface MxKiPultFeldProps {
  pult: AbstraktesKiPult;
  hardware: KiHardwareKontext;
  ollamaBaseUrl?: string;
  eingerueckt?: boolean;
  onOpenConnections?: () => void;
}

/**
 * EINZIGES wiederverwendbares UI-Bauteil für JEDEN KI-Arbeitsplatz in Matrixel:
 * Wird identisch für die 8 Hauptberufe im Wohnzimmer, die Baugruppen-Anker im Cockpit,
 * alle 31 Einzel-Stationen und alle automatisch entdeckten Steckdosen-Apps genutzt.
 *
 * 100 % Matrixel-Design-CSS (.mx-card, .mx-btn, .mx-choice, var(--lumina-accent)).
 */
export const MxKiPultFeld: React.FC<MxKiPultFeldProps> = ({
  pult,
  hardware,
  ollamaBaseUrl,
  eingerueckt = false,
  onOpenConnections,
}) => {
  const { t, language } = useTranslation();
  const istEn = (language || 'de').toLowerCase().startsWith('en');

  const [probeLaeuft, setProbeLaeuft] = useState(false);
  const [probeErgebnis, setProbeErgebnis] = useState<KiKlangprobeErgebnis | null>(null);

  const diagnose = defaultKiHardwareBerater.diagnostizierePult(pult, hardware, t);
  const istEigen = pult.istEigeneUeberschreibung();
  const vererbtesModell = pult.gibVererbtesModell();

  const starteKlangprobe = async () => {
    const zielModell = pult.gibEffektivesModell();
    if (!zielModell) return;
    setProbeLaeuft(true);
    const erg = await defaultOsKiOrchesterClient.starteKlangprobe({
      modellKey: zielModell,
      prompt: pult.gibKlangprobePrompt(istEn),
      ollamaBaseUrl,
    });
    setProbeErgebnis(erg);
    setProbeLaeuft(false);
  };

  const diagnoseFarbKlasse =
    diagnose.stufe === 'warnung'
      ? 'text-rose-700 dark:text-rose-300 bg-rose-500/12 border-rose-500/35'
      : diagnose.stufe === 'hinweis'
      ? 'text-amber-800 dark:text-amber-200 bg-amber-500/12 border-amber-500/35'
      : 'opacity-85 bg-black/[0.03] dark:bg-white/[0.04] border-[var(--mx-card-border)]';

  return (
    <div
      data-hebamme-spot={pult.hebammeSpot}
      className={
        eingerueckt
          ? 'ml-2 sm:ml-5 pl-3 border-l-2 border-[var(--lumina-accent)]/35'
          : ''
      }
    >
      <div className="mx-card rounded-2xl p-3.5 sm:p-4 space-y-2.5 transition-colors">
        {/* Zeile 1 & 2: Beruf/Station + Erklärung links | Einheitliche Modell-Auswahlbox + 3s-Probe rechts */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base leading-none select-none">{pult.icon}</span>
              <span className="font-bold text-sm">{pult.gibTitel(t)}</span>
              {pult.anforderung.zwingendLokal && (
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35">
                  <ShieldCheck className="w-3 h-3" />
                  {t('settings.orchester.badgeLocalOnly')}
                </span>
              )}
              {!pult.istHauptberuf() && !istEigen && (
                <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold opacity-70 border border-[var(--mx-card-border)]">
                  {t('settings.orchester.badgeInherited')}
                </span>
              )}
            </div>
            <p className="text-xs opacity-75 leading-relaxed">{pult.gibBeschreibung(t)}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full lg:w-auto lg:min-w-[300px] lg:max-w-[360px]">
            <div className="flex-1 min-w-0">
              <MxModelSelector
                compact={false}
                fullWidth
                slotId={pult.gibSlotId()}
                value={pult.gibSelectorValue()}
                autoOptionValue={KI_PULT_INHERIT}
                autoOptionLabel={pult.gibStandardOptionLabel(t)}
                sourceFilter={pult.gibSelectorSourceFilter()}
                capability={pult.anforderung.selectorCapability}
                includeEmbeddings={pult.anforderung.includeEmbeddings}
                pinnedModelValue={vererbtesModell || undefined}
                useGlobalDefaultPin={pult.istHauptberuf()}
                onManageModels={onOpenConnections}
                onChange={(val) => pult.setzeWahl(val || KI_PULT_INHERIT)}
              />
            </div>

            {istEigen && (
              <button
                type="button"
                onClick={() => pult.setzeAufVererbungZurueck()}
                className="mx-btn min-h-[38px] px-2.5 rounded-xl text-xs font-bold cursor-pointer shrink-0 inline-flex items-center gap-1"
                title={t('settings.orchester.resetToInheritTooltip')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void starteKlangprobe()}
              disabled={probeLaeuft}
              className="mx-btn min-h-[38px] px-2.5 rounded-xl text-xs font-extrabold cursor-pointer shrink-0 inline-flex items-center gap-1.5"
              title={t('settings.orchester.soundcheckTooltip')}
            >
              <Music className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
              <span className="hidden sm:inline">
                {probeLaeuft
                  ? t('settings.orchester.soundcheckRunning')
                  : t('settings.orchester.soundcheckBtn')}
              </span>
            </button>
          </div>
        </div>

        {/* Zeile 3: Ehrliche Hardware- & Kosten-Diagnose + 1-Klick-Empfehlung */}
        <div
          className={
            'rounded-xl border px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 ' +
            diagnoseFarbKlasse
          }
        >
          <span className="font-medium">{diagnose.statusText}</span>

          {diagnose.empfehlungModellKey && diagnose.empfehlungLabel && (
            <button
              type="button"
              onClick={() => {
                if (diagnose.empfehlungModellKey) {
                  pult.setzeWahl(diagnose.empfehlungModellKey);
                }
              }}
              className="mx-choice rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1"
              data-active="true"
            >
              <Sparkles className="w-3 h-3" />
              <span>
                {t('settings.orchester.applyRecommendation', {
                  model: diagnose.empfehlungLabel,
                })}
              </span>
            </button>
          )}
        </div>

        {/* Live-Ergebnis der 3-Sekunden-Klangprobe */}
        {probeErgebnis && (
          <div
            className={
              'rounded-xl border px-3 py-2 text-xs flex items-start justify-between gap-3 ' +
              (probeErgebnis.ok
                ? 'border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/30'
                : 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300')
            }
          >
            <div className="space-y-0.5 min-w-0">
              <div className="font-extrabold text-[11px] text-[var(--lumina-accent-text,var(--lumina-accent))]">
                🎵 {(probeErgebnis.dauerMs / 1000).toFixed(2)} s
                {probeErgebnis.tokensProSekunde !== null
                  ? ' · ' + probeErgebnis.tokensProSekunde + ' Tok/s'
                  : ''}
              </div>
              <div className="italic break-words">
                {probeErgebnis.ok ? '„' + probeErgebnis.antwort + '“' : probeErgebnis.fehler}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProbeErgebnis(null)}
              className="mx-btn px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
