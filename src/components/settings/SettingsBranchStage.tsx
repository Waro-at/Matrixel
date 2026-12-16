import React from 'react';
import { Cpu, DownloadCloud, Shield, Sparkles, Terminal, Wifi, Wrench } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import { BenutzerUndRaeumeStage } from './BenutzerUndRaeumeStage';
import { EaselLocalServerCard } from './EaselLocalServerCard';
import { MeinKontoUndSchluesselStage } from './MeinKontoUndSchluesselStage';
import { SettingsAiRoleAssignmentsCard } from './SettingsAiRoleAssignmentsCard';
import { SettingsAppearanceAndVoiceStage } from './SettingsAppearanceAndVoiceStage';
import { SettingsCloudEnginesSection } from './SettingsCloudEnginesSection';
import { SettingsConferenceTab } from './SettingsConferenceTab';
import { SettingsEnginesOverviewHeader } from './SettingsEnginesOverviewHeader';
import { SettingsLocalEnginesSection } from './SettingsLocalEnginesSection';
import { SettingsLocalSetupGuideCard } from './SettingsEnginesOverviewHeader';
import { SettingsModulesAndLanguageCard } from './SettingsModulesAndLanguageCard';
import { SettingsWorkspaceFolderCard } from './SettingsWorkspaceFolderCard';
import { SystemUndSicherungStage } from './SystemUndSicherungStage';
import type {
  SettingsModalProps,
  useSettingsModalController,
} from './useSettingsModalController';
import { VerbindungenNetzwerkStage } from './VerbindungenNetzwerkStage';

export interface SettingsBranchStageProps {
  props: SettingsModalProps;
  ctrl: ReturnType<typeof useSettingsModalController>;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
  renderAppLockSection: () => React.ReactNode;
}

export const SettingsBranchStage: React.FC<SettingsBranchStageProps> = ({
  props,
  ctrl,
  renderModelDefaultsEditor,
  renderAppLockSection,
}) => {
  const wsConfig = defaultWorkspaceFolderDomain.load();
  const activeOsUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
  const activeModuleCount = Object.values(ctrl.enabledModules).filter(Boolean).length;

  const livingCardShell =
    'rounded-[28px] bg-white/65 dark:bg-white/[0.045] backdrop-blur-xl border border-white/70 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06)] p-6 sm:p-7 space-y-4';

  return (
    <div
      ref={ctrl.bodyScrollRef}
      className="flex-1 overflow-y-auto p-4 sm:p-7 xl:p-8 pb-24 sm:pb-10 space-y-6"
    >
      {/* ⚡ Live Hacker-Cockpit Telemetrie-Deck (im Maschinenraum sichtbar) */}
      {!ctrl.isLivingRoom && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 font-mono">
          <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white/75 dark:bg-black/35 px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] text-[var(--lumina-accent)]">
              <Cpu className="w-3.5 h-3.5" />
              <span>USER // ACTIVE CORE</span>
            </div>
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate mt-1">
              {activeOsUser.emoji} {activeOsUser.name} · {ctrl.activeProfile.name}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/35 bg-white/75 dark:bg-black/35 px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-700 dark:text-emerald-400">
              <Terminal className="w-3.5 h-3.5" />
              <span>ROOT // LINUX CHMOD 700</span>
            </div>
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate mt-1">
              {activeOsUser.linuxPfad || wsConfig.homePath}
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/35 bg-white/75 dark:bg-black/35 px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] text-amber-700 dark:text-amber-400">
              <Shield className="w-3.5 h-3.5" />
              <span>SHIELD // AI-LOCK</span>
            </div>
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate mt-1">
              {wsConfig.defaultPolicy === 'zero-trust'
                ? 'ZERO-TRUST (LOCKED)'
                : 'GARDEN (🔒 PRIVAT SAFE)'}
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/35 bg-white/75 dark:bg-black/35 px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] text-cyan-700 dark:text-cyan-400">
              <Wifi className="w-3.5 h-3.5" />
              <span>ROOM // MODULES & PEERS</span>
            </div>
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate mt-1">
              {defaultOsBenutzerDomain.gibEffektivenSyncRaum()} · {activeModuleCount} Äste
            </div>
          </div>
        </div>
      )}

      {/* 0x01: Mein Konto, 2-Schlüssel-E2EE/P2P & PIN */}
      {ctrl.activeBranch === 'account' && (
        <MeinKontoUndSchluesselStage
          isLivingRoom={ctrl.isLivingRoom}
          isOpen={props.isOpen}
          settings={props.settings}
          syncProvider={props.syncProvider}
          userProfile={props.userProfile}
          onUpdateUserProfile={props.onUpdateUserProfile}
          onJumpToUsers={() => ctrl.setActiveBranch('users')}
          renderAppLockSection={renderAppLockSection}
        />
      )}

      {/* 0x02 & 0x03: Aussehen & Atmosphäre / Stimme, Sprache & KI-Charakter */}
      {(ctrl.activeBranch === 'appearance' || ctrl.activeBranch === 'voice') && (
        <SettingsAppearanceAndVoiceStage
          branch={ctrl.activeBranch}
          isLivingRoom={ctrl.isLivingRoom}
          settings={props.settings}
          onUpdateSettings={ctrl.trackedUpdateSettings}
          behaviorMachineProps={{
            profiles: props.profiles,
            cloudHealth: props.cloudHealth,
            visionTarget: props.visionTarget,
            onUpdateVisionTarget: props.onUpdateVisionTarget,
            enabledModules: ctrl.enabledModules,
            activeProfile: ctrl.activeProfile,
            renderModelDefaultsEditor,
          }}
        />
      )}

      {/* 0x04: Benutzer & Linux-Räume (chmod 700) */}
      {ctrl.activeBranch === 'users' && (
        <BenutzerUndRaeumeStage
          isLivingRoom={ctrl.isLivingRoom}
          userProfile={props.userProfile}
          onUpdateUserProfile={props.onUpdateUserProfile}
          onManualSync={props.onManualSync}
        />
      )}

      {/* 0x05: Verbindungen & Netzwerk (SSoT) + Voll-Übertragung */}
      {ctrl.activeBranch === 'network' && (
        <div className="space-y-5">
          <VerbindungenNetzwerkStage
            isLivingRoom={ctrl.isLivingRoom}
            cloudUser={props.cloudUser}
            cloudSyncStatus={props.cloudSyncStatus}
            cloudSyncError={props.cloudSyncError}
            firebaseAvailable={props.firebaseAvailable ?? false}
            onChangeSyncProvider={props.onChangeSyncProvider}
            onManualSync={props.onManualSync}
            onSignInGoogle={props.onSignInGoogle}
            onSignOutGoogle={props.onSignOutGoogle}
            onApplyOllamaUrl={(ollamaUrl) => {
              const localProf = props.profiles.find((p) => p.provider !== 'gemini');
              if (localProf) {
                props.onUpdateProfile({ ...localProf, baseUrl: ollamaUrl });
              }
            }}
          />

          {props.onTransferAllChatsToCloud && (
            <div className={ctrl.isLivingRoom ? livingCardShell : 'rounded-2xl bg-white/75 dark:bg-black/35 border border-[var(--lumina-accent)]/30 p-5 space-y-3'}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
                    <DownloadCloud className="w-4 h-4 text-[var(--lumina-accent)]" />
                    <span>Alle lokalen Gespräche in den aktiven Sync-Tresor schieben</span>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    Überträgt alle {props.totalChatsCount ?? 0} Chats verschlüsselt auf deinen
                    Raspberry-Heim-Server bzw. aktiven Sync-Raum.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={props.onTransferAllChatsToCloud}
                  className="rounded-xl bg-[var(--lumina-accent)] text-white px-4 py-2 text-xs font-semibold"
                >
                  Jetzt komplett synchronisieren
                </button>
              </div>
              {props.cloudTransferProgress?.active && (
                <div className="text-xs font-mono text-[var(--lumina-accent)]">
                  Übertrage {props.cloudTransferProgress.current}/{props.cloudTransferProgress.total}:{' '}
                  {props.cloudTransferProgress.title}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 0x06: KI-Motoren, Rollen & Bild-Atelier-Server */}
      {ctrl.activeBranch === 'intelligence' &&
        (ctrl.isLivingRoom ? (
          <div className="space-y-5">
            <div className={livingCardShell}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                    🧠 Wo soll deine KI denken?
                  </div>
                  <p className="text-xs sm:text-sm text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
                    Wähle mit einem Tipp zwischen lokaler Hardware (100 % daheim) oder Cloud-KIs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => ctrl.handleSwitchDepth(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/35 px-3.5 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-white"
                >
                  <Wrench className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                  <span>Schlüssel, Rollen & Modelle im Cockpit</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {props.profiles.map((prof) => {
                  const active = prof.id === props.settings.activeProfileId;
                  const isLocal = prof.provider !== 'gemini';
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => ctrl.trackedUpdateSettings({ activeProfileId: prof.id })}
                      className={`rounded-3xl border p-5 text-left transition-all ${
                        active
                          ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45 shadow-sm'
                          : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white">
                        {isLocal ? '🏠 ' : '☁️ '}
                        {prof.name}
                      </div>
                      <div className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-1">
                        {isLocal
                          ? 'Privat auf deiner eigenen Grafikkarte / Haus-Ollama'
                          : 'Schnelle Cloud-Modelle (Gemini & OpenRouter)'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={livingCardShell}>
              <SettingsAiRoleAssignmentsCard
                settings={props.settings}
                onUpdateSettings={ctrl.trackedUpdateSettings}
                profiles={props.profiles}
                cloudHealth={props.cloudHealth}
                visionTarget={props.visionTarget}
                onUpdateVisionTarget={props.onUpdateVisionTarget}
                enabledModules={ctrl.enabledModules}
                activeProfile={ctrl.activeProfile}
                renderModelDefaultsEditor={renderModelDefaultsEditor}
              />
            </div>
          </div>
        ) : (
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
            <SettingsAiRoleAssignmentsCard
              settings={props.settings}
              onUpdateSettings={ctrl.trackedUpdateSettings}
              profiles={props.profiles}
              cloudHealth={props.cloudHealth}
              visionTarget={props.visionTarget}
              onUpdateVisionTarget={props.onUpdateVisionTarget}
              enabledModules={ctrl.enabledModules}
              activeProfile={ctrl.activeProfile}
              renderModelDefaultsEditor={renderModelDefaultsEditor}
            />
            <EaselLocalServerCard />
            <SettingsLocalSetupGuideCard
              hebammeActiveSpot={ctrl.hebammeActiveSpot}
              copiedCmd={ctrl.copiedCmd}
              onCopyCommand={(cmd: string) => void ctrl.copyCommand(cmd)}
            />
          </div>
        ))}

      {/* 0x07: Speicher, Mounts & 🔒 KI-Schloss */}
      {ctrl.activeBranch === 'storage' && (
        <div className="space-y-6">
          <SettingsWorkspaceFolderCard
            isLivingRoom={ctrl.isLivingRoom}
            mode="folder"
            onCloseSettings={props.onClose}
          />
          <SettingsWorkspaceFolderCard isLivingRoom={ctrl.isLivingRoom} mode="policy" />
        </div>
      )}

      {/* 0x08: Sicherung, Hardware & System */}
      {ctrl.activeBranch === 'system' && (
        <div data-hebamme-spot="set-data-overview">
          <SystemUndSicherungStage
            isLivingRoom={ctrl.isLivingRoom}
            cloudUser={props.cloudUser}
            settings={props.settings}
            totalChatsCount={props.totalChatsCount ?? 0}
            onExportAllChats={props.onExportAllChats}
            onImportChats={props.onImportChats}
            onRefreshCloudHealth={props.onRefreshCloudHealth}
            onUpdateSettings={ctrl.trackedUpdateSettings}
            setConfirmClear={ctrl.setConfirmClear}
          />
        </div>
      )}

      {/* MOD: Werkzeuge & Eigene .mxapp-Programme */}
      {ctrl.activeBranch === 'modules' && (
        <div className="space-y-5">
          <div className={ctrl.isLivingRoom ? livingCardShell : 'space-y-5'}>
            <SettingsModulesAndLanguageCard
              enabledModules={ctrl.enabledModules}
              isOpen={props.isOpen}
              onUpdateSettings={ctrl.trackedUpdateSettings}
              setEnabledModules={ctrl.setEnabledModules}
              settings={props.settings}
            />
          </div>
          <div className={livingCardShell}>
            <div className="flex items-center gap-2 text-sm font-bold text-[#1F1F1F] dark:text-white">
              <Sparkles className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>Eigene Benutzer-Programme (.mxapp-Kapseln)</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Eigene Apps, die du mit der KI baust, landen künftig isoliert in deinem Benutzer-Raum{' '}
              <code className="font-mono">{activeOsUser.linuxPfad || '~/Matrixel-Heimat/users'}/Apps/</code>{' '}
              und bleiben bei jedem Matrixel-OS-Update zu 100 % unangetastet erhalten.
            </p>
          </div>
        </div>
      )}

      {/* NET: Konferenzraum & P2P-Direktfunk */}
      {ctrl.activeBranch === 'conference' && (
        <SettingsConferenceTab
          isOpen={props.isOpen}
          p2pStatus={ctrl.p2pStatus}
          userProfile={props.userProfile}
          matrixelDeviceId={props.matrixelDeviceId}
          onUpdateUserProfile={props.onUpdateUserProfile}
          activeConversationId={props.activeConversationId}
          activeConversationTitle={props.activeConversationTitle}
          onStartConferenceForActiveChat={props.onStartConferenceForActiveChat}
          onStopConference={props.onStopConference}
        />
      )}
    </div>
  );
};
