import { KiStimmbuchEinstellungsKarte } from './KiStimmbuchEinstellungsKarte';
import React, { useEffect, useMemo, useState } from 'react';
import { Plug, Search, Theater } from 'lucide-react';
import type { KiBaugruppenId } from '../../../core/orchester/KiAnforderungsProfil';
import { defaultKiOrchesterRegistry } from '../../../core/orchester/KiOrchesterRegistry';
import { defaultOsKiOrchesterClient } from '../../../core/orchester/OsKiOrchesterClient';
import { useTranslation } from '../../../i18n/LanguageContext';
import { discoverLocalModels } from '../../../services/llmClient';
import type { ThinkingMode } from '../../../types/chat';
import { EaselLocalServerCard } from '../EaselLocalServerCard';
import { SettingsCloudEnginesSection } from '../SettingsCloudEnginesSection';
import {
  SettingsEnginesOverviewHeader,
  SettingsLocalSetupGuideCard,
} from '../SettingsEnginesOverviewHeader';
import { SettingsLocalEnginesSection } from '../SettingsLocalEnginesSection';
import type {
  SettingsModalProps,
  useSettingsModalController,
} from '../useSettingsModalController';
import { KiHardwareBegleiterBanner } from './KiHardwareBegleiterBanner';
import { MxKiPultFeld } from './MxKiPultFeld';

export interface MeinKiTeamStageProps {
  props: SettingsModalProps;
  ctrl: ReturnType<typeof useSettingsModalController>;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
}

type TeamUnterBereich = 'rollen' | 'anschluesse';

/**
 * Kompletter OOP-Neubau für „🧠 Mein KI-Team“ (Platz #1 der Einstellungen):
 * 1. Zweiteilung über .mx-segment:
 *    - 🎭 Rollen & Aufgaben (Wohnzimmer = 8 Hauptberufe; Cockpit = alle Baugruppen, Stationen & Steckdosen-Apps)
 *    - 🔌 Anschlüsse & Schlüssel (Sicherungskasten für API-Keys, lokales Ollama & Heim-Server)
 * 2. Jede einzelne Zeile nutzt exakt dasselbe <MxKiPultFeld /> mit <MxModelSelector />.
 */
export const MeinKiTeamStage: React.FC<MeinKiTeamStageProps> = ({
  props,
  ctrl,
  renderModelDefaultsEditor,
}) => {
  const { t } = useTranslation();
  const [bereich, setBereich] = useState<TeamUnterBereich>('rollen');
  const [suche, setSuche] = useState('');
  const [aktiveBaugruppe, setAktiveBaugruppe] = useState<'alle' | KiBaugruppenId>('alle');
  const [, setTick] = useState(0);
  const [hardware, setHardware] = useState(() => defaultOsKiOrchesterClient.gibHardwareKontext());

  const ollamaProfile = useMemo(
    () => props.profiles.find((p) => p.provider === 'ollama'),
    [props.profiles]
  );

  // Verbinde Registry live mit den echten System-Kanälen
  defaultKiOrchesterRegistry.verbindeLiveSettings({
    settings: props.settings,
    profiles: props.profiles,
    visionTarget: props.visionTarget,
    onUpdateSettings: ctrl.trackedUpdateSettings,
    onUpdateVisionTarget: props.onUpdateVisionTarget,
    onSetDefaultAi: props.onSetDefaultAi,
  });

  useEffect(() => {
    const unsubReg = defaultKiOrchesterRegistry.subscribe(() => setTick((v) => v + 1));
    const unsubHw = defaultOsKiOrchesterClient.subscribe(() =>
      setHardware(defaultOsKiOrchesterClient.gibHardwareKontext())
    );
    void defaultKiOrchesterRegistry.aktualisiereLaufzeitApps();
    void defaultOsKiOrchesterClient.aktualisiereHardwareUndInventar(ollamaProfile?.baseUrl);
    return () => {
      unsubReg();
      unsubHw();
    };
  }, [ollamaProfile?.baseUrl]);

  const aktualisiereOllamaListe = () => {
    if (!ollamaProfile) return;
    void discoverLocalModels(ollamaProfile).then((res) => {
      if (res.models.length > 0) {
        props.onUpdateProfile({ ...ollamaProfile, discoveredModels: res.models });
      }
    });
  };

  const hauptberufe = defaultKiOrchesterRegistry.gibHauptberufe();
  const cockpitGruppen = defaultKiOrchesterRegistry.gibGruppierteCockpitBaugruppen();
  const suchBegriff = suche.trim().toLowerCase();

  return (
    <div className="space-y-5">
      {/* Obere Zweiteilung wie in der Chat-Liste: Rollen & Aufgaben | Anschlüsse & Schlüssel */}
      <div className="mx-segment grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setBereich('rollen')}
          className={
            'rounded-xl py-2.5 px-3 text-xs sm:text-sm font-extrabold cursor-pointer transition inline-flex items-center justify-center gap-2 ' +
            (bereich === 'rollen'
              ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)] shadow-xs'
              : 'opacity-80 hover:opacity-100')
          }
        >
          <Theater className="w-4 h-4 shrink-0" />
          <span>{t('settings.orchester.tabRoles')}</span>
        </button>

        <button
          type="button"
          onClick={() => setBereich('anschluesse')}
          className={
            'rounded-xl py-2.5 px-3 text-xs sm:text-sm font-extrabold cursor-pointer transition inline-flex items-center justify-center gap-2 ' +
            (bereich === 'anschluesse'
              ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)] shadow-xs'
              : 'opacity-80 hover:opacity-100')
          }
        >
          <Plug className="w-4 h-4 shrink-0" />
          <span>{t('settings.orchester.tabConnections')}</span>
        </button>
      </div>

      {bereich === 'rollen' ? (
        <div className="space-y-5">
          {/* 1. Hardware-ehrlicher Auswahl-Begleiter */}
          <KiHardwareBegleiterBanner
            hardware={hardware}
            ollamaBaseUrl={ollamaProfile?.baseUrl}
            onRefreshModels={aktualisiereOllamaListe}
          />

          {ctrl.isLivingRoom ? (
            /* 🛋️ WOHNZIMMER-ANSICHT: Die 8 klaren Hauptberufe – jedes mit <MxKiPultFeld /> */
            <div className="space-y-3">
              <div className="px-1">
                <h3 className="text-sm font-extrabold">
                  {t('settings.orchester.livingHeadline')}
                </h3>
                <p className="text-xs opacity-75">
                  {t('settings.orchester.livingSubline')}
                </p>
              </div>
              {hauptberufe.map((hb) => (
                <MxKiPultFeld
                  key={hb.id}
                  pult={hb}
                  hardware={hardware}
                  ollamaBaseUrl={ollamaProfile?.baseUrl}
                  onOpenConnections={() => setBereich('anschluesse')}
                />
              ))}
            </div>
          ) : (
            /* 🎛️ COCKPIT-ANSICHT: Alle Hauptberufe + 31 Einzel-Stationen + alle Steckdosen-Apps untereinander */
            <div className="space-y-4">
              <div className="mx-card rounded-2xl p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <div className="text-sm font-extrabold">
                      {t('settings.orchester.cockpitHeadline')}
                    </div>
                    <div className="text-xs opacity-75">
                      {t('settings.orchester.cockpitSubline')}
                    </div>
                  </div>
                  <div className="relative min-w-[220px]">
                    <Search className="w-3.5 h-3.5 opacity-60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={suche}
                      onChange={(e) => setSuche(e.target.value)}
                      placeholder={t('settings.orchester.searchPlaceholder')}
                      style={{
                        backgroundColor: 'var(--mx-input-bg, var(--lumina-surface))',
                        color: 'var(--mx-card-fg, inherit)',
                        borderColor: 'var(--mx-input-border, var(--mx-card-border))',
                      }}
                      className="w-full rounded-xl border pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[var(--lumina-accent)]"
                    />
                  </div>
                </div>

                {/* Baugruppen-Schnellfilter */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    data-active={aktiveBaugruppe === 'alle' ? 'true' : 'false'}
                    onClick={() => setAktiveBaugruppe('alle')}
                    className="mx-choice rounded-xl px-2.5 py-1 text-xs font-bold cursor-pointer"
                  >
                    {t('settings.orchester.filterAll')}
                  </button>
                  {cockpitGruppen.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      data-active={aktiveBaugruppe === g.id ? 'true' : 'false'}
                      onClick={() => setAktiveBaugruppe(g.id)}
                      className="mx-choice rounded-xl px-2.5 py-1 text-xs font-bold cursor-pointer"
                    >
                      {g.id === 'steckdosen'
                        ? '🔌 ' + t('settings.orchester.groupApps')
                        : g.hauptberuf.icon + ' ' + g.hauptberuf.gibTitel(t)}
                    </button>
                  ))}
                </div>
              </div>

              {cockpitGruppen
                .filter((g) => aktiveBaugruppe === 'alle' || aktiveBaugruppe === g.id)
                .map((gruppe) => {
                  const passtPult = (titel: string, beschr: string) =>
                    !suchBegriff ||
                    titel.toLowerCase().includes(suchBegriff) ||
                    beschr.toLowerCase().includes(suchBegriff);

                  const hbTitel = gruppe.hauptberuf.gibTitel(t);
                  const hbBeschr = gruppe.hauptberuf.gibBeschreibung(t);
                  const gefilterteStationen = gruppe.stationen.filter((s) =>
                    passtPult(s.gibTitel(t), s.gibBeschreibung(t))
                  );
                  const zeigeHb =
                    gruppe.id !== 'steckdosen' &&
                    (passtPult(hbTitel, hbBeschr) || gefilterteStationen.length > 0);

                  if (!zeigeHb && gefilterteStationen.length === 0) return null;

                  return (
                    <div key={gruppe.id} className="space-y-2.5">
                      <div className="px-1 pt-1 text-xs font-extrabold uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))]">
                        {gruppe.id === 'steckdosen'
                          ? '🔌 ' + t('settings.orchester.groupApps')
                          : gruppe.hauptberuf.icon + ' ' + hbTitel}
                      </div>

                      {zeigeHb && (
                        <MxKiPultFeld
                          pult={gruppe.hauptberuf}
                          hardware={hardware}
                          ollamaBaseUrl={ollamaProfile?.baseUrl}
                          onOpenConnections={() => setBereich('anschluesse')}
                        />
                      )}

                      {gefilterteStationen.map((station) => (
                        <MxKiPultFeld
                          key={station.id}
                          pult={station}
                          hardware={hardware}
                          ollamaBaseUrl={ollamaProfile?.baseUrl}
                          eingerueckt
                          onOpenConnections={() => setBereich('anschluesse')}
                        />
                      ))}
                    </div>
                  );
                })}
            </div>
          )}

          {/* Denktiefe & System-Anweisung des Dirigenten im Design-CSS */}
          <div className="mx-card rounded-2xl p-4 sm:p-5 space-y-4">
            <div data-hebamme-spot="set-beh-thinking" className="space-y-2">
              <div className="text-xs font-bold">{t('settings.behavior.thinkingDefaultLabel')}</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'auto', label: t('settings.behavior.thinkingAuto') },
                    { id: 'off_min', label: t('settings.behavior.thinkingOff') },
                    { id: 'medium', label: t('settings.behavior.thinkingMedium') },
                    { id: 'high', label: t('settings.behavior.thinkingHigh') },
                  ] as Array<{ id: ThinkingMode; label: string }>
                ).map((opt) => {
                  const activeMode: ThinkingMode = props.settings.thinkingMode ?? 'auto';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-active={activeMode === opt.id ? 'true' : 'false'}
                      onClick={() => ctrl.trackedUpdateSettings({ thinkingMode: opt.id })}
                      className="mx-choice min-h-[42px] rounded-xl px-2.5 text-xs font-bold cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] opacity-75">{t('settings.behavior.thinkingHint')}</p>
            </div>

            <div data-hebamme-spot="set-beh-prompt" className="space-y-1.5">
              <label htmlFor="system-prompt-input" className="block text-xs font-bold">
                {t('settings.behavior.systemPromptLabel')}
              </label>
              <textarea
                id="system-prompt-input"
                rows={3}
                value={props.settings.systemPrompt}
                onChange={(e) => ctrl.trackedUpdateSettings({ systemPrompt: e.target.value })}
                placeholder={t('settings.behavior.systemPromptPlaceholder')}
                style={{
                  backgroundColor: 'var(--mx-input-bg, var(--lumina-surface))',
                  color: 'var(--mx-card-fg, inherit)',
                  borderColor: 'var(--mx-input-border, var(--mx-card-border))',
                }}
                className="w-full rounded-2xl border p-3 text-sm outline-none focus:border-[var(--lumina-accent)]"
              />
            </div>
          </div>

          <KiStimmbuchEinstellungsKarte />
        </div>
      ) : (
        /* 🔌 ANSCHLÜSSE & SCHLÜSSEL: Der aufgeräumte Sicherungskasten */
        <div data-hebamme-spot="set-engines-overview" className="space-y-5">
          <SettingsEnginesOverviewHeader
            profiles={props.profiles}
            activeProfile={ctrl.activeProfile}
            settings={props.settings}
            defaultAi={props.defaultAi}
            onSelectProfile={(profileId) => {
              ctrl.trackedUpdateSettings({ activeProfileId: profileId });
              ctrl.setTestStatus(null);
            }}
            onSetDefaultAi={props.onSetDefaultAi}
            onClearDefaultAi={props.onClearDefaultAi}
          />
          {ctrl.activeProfile.provider === 'gemini' ? (
            <SettingsCloudEnginesSection
              activeProfile={ctrl.activeProfile}
              baselineCloudThinking={ctrl.baselineCloudThinking}
              cloudHealth={props.cloudHealth}
              copiedCmd={ctrl.copiedCmd}
              copyCommand={ctrl.copyCommand}
              currentModelId={ctrl.currentModelId}
              defaultAi={props.defaultAi}
              draftDefaults={ctrl.draftDefaults}
              editingModelId={ctrl.editingModelId}
              effectiveCloudThinking={ctrl.effectiveCloudThinking}
              handleResetModelDefaultToBaseline={ctrl.handleResetModelDefaultToBaseline}
              handleSaveModelDefaults={ctrl.handleSaveModelDefaults}
              isDefaultsDirty={ctrl.defaultsDomain.isDirty(ctrl.draftDefaults)}
              isOpen={props.isOpen}
              modelDefaultsEditorRef={ctrl.modelDefaultsEditorRef}
              onClearDefaultAi={props.onClearDefaultAi}
              onRefreshCloudHealth={props.onRefreshCloudHealth}
              onSetDefaultAi={props.onSetDefaultAi}
              onUpdateProfile={props.onUpdateProfile}
              onUpdateSettings={ctrl.trackedUpdateSettings}
              openInlineModelEditor={ctrl.openInlineModelEditor}
              savedCustomEntry={ctrl.savedCustomEntry}
              savedDefaultsToast={ctrl.savedDefaultsToast}
              savedModelDefaults={ctrl.savedModelDefaults}
              setDraftDefaults={ctrl.setDraftDefaults}
              setEditingModelId={ctrl.setEditingModelId}
              settings={props.settings}
              targetCloudMeta={ctrl.targetCloudMeta}
              targetEditModelId={ctrl.targetEditModelId}
            />
          ) : (
            <SettingsLocalEnginesSection
              activeProfile={ctrl.activeProfile}
              defaultAi={props.defaultAi}
              editingModelId={ctrl.editingModelId}
              onClearDefaultAi={props.onClearDefaultAi}
              onSetDefaultAi={props.onSetDefaultAi}
              onUpdateProfile={props.onUpdateProfile}
              openInlineModelEditor={ctrl.openInlineModelEditor}
              renderModelDefaultsEditor={renderModelDefaultsEditor}
              setEditingModelId={ctrl.setEditingModelId}
              setTestStatus={ctrl.setTestStatus}
              settings={props.settings}
              targetEditModelId={ctrl.targetEditModelId}
              testStatus={ctrl.testStatus}
            />
          )}
          {ctrl.activeProfile.provider === 'gemini' && <EaselLocalServerCard />}
          <SettingsLocalSetupGuideCard
            hebammeActiveSpot={ctrl.hebammeActiveSpot}
            copiedCmd={ctrl.copiedCmd}
            onCopyCommand={(cmd: string) => void ctrl.copyCommand(cmd)}
          />
        </div>
      )}
    </div>
  );
};
