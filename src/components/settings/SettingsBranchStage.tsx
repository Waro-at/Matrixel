import { SettingsAiRoleAssignmentsCard } from './SettingsAiRoleAssignmentsCard';
import React from 'react';
import { Cpu, Shield, Terminal, Wifi, Wrench } from 'lucide-react';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import { SettingsAppearanceAndVoiceStage } from './SettingsAppearanceAndVoiceStage';
import { SettingsWorkspaceFolderCard } from './SettingsWorkspaceFolderCard';
import { SettingsEnginesOverviewHeader, SettingsLocalSetupGuideCard } from './SettingsEnginesOverviewHeader';
import { SettingsCloudEnginesSection } from './SettingsCloudEnginesSection';
import { SettingsLocalEnginesSection } from './SettingsLocalEnginesSection';
import { SettingsModulesAndLanguageCard } from './SettingsModulesAndLanguageCard';
import { SettingsCloudSyncSection } from './SettingsCloudSyncSection';
import { SettingsDataVaultSection } from './SettingsDataVaultSection';
import { SettingsConferenceTab } from './SettingsConferenceTab';
import type {
  SettingsModalProps,
  useSettingsModalController,
} from './useSettingsModalController';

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
  const activeModuleCount = Object.values(ctrl.enabledModules).filter(Boolean).length;

  const livingCardShell =
    'rounded-[28px] bg-white/65 dark:bg-white/[0.045] backdrop-blur-xl border border-white/70 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.82)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.1)] p-6 sm:p-7 space-y-4';

  return (
    <div
      ref={ctrl.bodyScrollRef}
      className="flex-1 overflow-y-auto p-5 sm:p-7 xl:p-9 space-y-6 pb-safe"
    >
      {/* ⚡ Live Hacker-Cockpit Telemetrie-Deck (nur im Maschinenraum sichtbar) */}
      {!ctrl.isLivingRoom && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 font-mono">
          <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-black/35 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[10px] text-[var(--lumina-accent)]">
              <Cpu className="w-3.5 h-3.5" />
              <span>CORE // ACTIVE ENGINE</span>
            </div>
            <div className="text-xs font-semibold text-white truncate mt-1">
              {ctrl.activeProfile.name} ({ctrl.activeProfile.provider.toUpperCase()})
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/35 bg-black/35 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400">
              <Terminal className="w-3.5 h-3.5" />
              <span>ROOT // HOME MOUNT</span>
            </div>
            <div className="text-xs font-semibold text-white truncate mt-1">
              {wsConfig.homePath}
              {wsConfig.extraMounts.length > 0 ? ` (+${wsConfig.extraMounts.length})` : ''}
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/35 bg-black/35 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[10px] text-amber-400">
              <Shield className="w-3.5 h-3.5" />
              <span>SHIELD // AI-LOCK</span>
            </div>
            <div className="text-xs font-semibold text-white truncate mt-1">
              {wsConfig.defaultPolicy === 'zero-trust'
                ? 'ZERO-TRUST (LOCKED)'
                : 'GARDEN (🔒 PRIVAT SAFE)'}
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/35 bg-black/35 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[10px] text-cyan-400">
              <Wifi className="w-3.5 h-3.5" />
              <span>MESH // MODULES & PEERS</span>
            </div>
            <div className="text-xs font-semibold text-white truncate mt-1">
              {activeModuleCount} Äste aktiv · {ctrl.p2pStatus.connectedPeers.length} Peers
            </div>
          </div>
        </div>
      )}

      {/* AST 1 & AST 2: Aussehen & Atmosphäre / Sprache & Klang */}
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

      {/* AST 3: Meine KIs */}
      {ctrl.activeBranch === 'intelligence' &&
        (ctrl.isLivingRoom ? (
          <div className={livingCardShell}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                  🧠 Wo soll deine KI denken?
                </div>
                <p className="text-xs sm:text-sm text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
                  Wähle mit einem Tipp zwischen lokaler Hardware (100 % daheim) oder verbundenen
                  Cloud-KIs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => ctrl.handleSwitchDepth(false)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/35 px-3.5 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-white hover:opacity-90"
              >
                <Wrench className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                <span>Schlüssel & Modelle im Cockpit</span>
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
                        ? 'Läuft privat auf deiner eigenen Grafikkarte (Ollama / Lokal)'
                        : 'Schnelle Cloud-Modelle (Gemini & OpenRouter)'}
                    </div>
                  </button>
                );
              })}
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
            <SettingsLocalSetupGuideCard
              hebammeActiveSpot={ctrl.hebammeActiveSpot}
              copiedCmd={ctrl.copiedCmd}
              onCopyCommand={(cmd) => void ctrl.copyCommand(cmd)}
            />
          </div>
        ))}

      {/* AST 4: Schutz & KI-Schloss */}
      {ctrl.activeBranch === 'security' && (
        <div className="space-y-6">
          <SettingsWorkspaceFolderCard isLivingRoom={ctrl.isLivingRoom} mode="policy" />
          <div className={ctrl.isLivingRoom ? livingCardShell : ''}>{renderAppLockSection()}</div>
        </div>
      )}

      {/* AST 5: Heimat-Ordner & Geräte */}
      {ctrl.activeBranch === 'storage' && (
        <div data-hebamme-spot="set-data-overview" className="space-y-6">
          <SettingsWorkspaceFolderCard isLivingRoom={ctrl.isLivingRoom} mode="folder" onCloseSettings={props.onClose} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            <SettingsCloudSyncSection
              cloudSyncAvailable={props.cloudSyncAvailable ?? true}
              cloudSyncEnabled={props.cloudSyncEnabled}
              cloudSyncError={props.cloudSyncError}
              cloudSyncStatus={props.cloudSyncStatus}
              cloudTransferProgress={props.cloudTransferProgress ?? null}
              cloudUser={props.cloudUser}
              firebaseAvailable={props.firebaseAvailable ?? false}
              firebaseUserEmail={props.firebaseUserEmail ?? null}
              isOpen={props.isOpen}
              onChangeSyncProvider={props.onChangeSyncProvider}
              onManualSync={props.onManualSync}
              onSignInGoogle={props.onSignInGoogle}
              onSignOutGoogle={props.onSignOutGoogle}
              onToggleCloudSyncEnabled={props.onToggleCloudSyncEnabled}
              onToggleQuotaGuard={props.onToggleQuotaGuard}
              onTransferAllChatsToCloud={props.onTransferAllChatsToCloud}
              onUpdateSettings={ctrl.trackedUpdateSettings}
              pendingVerificationUser={props.pendingVerificationUser ?? null}
              quotaGuardEnabled={props.quotaGuardEnabled}
              setActiveTab={ctrl.setActiveTab}
              settings={props.settings}
              supabaseConfigured={props.supabaseConfigured ?? false}
              supabaseConnectedLabel={props.supabaseConnectedLabel ?? null}
              syncProvider={props.syncProvider}
              totalChatsCount={props.totalChatsCount ?? 0}
            />

            <SettingsDataVaultSection
              cloudUser={props.cloudUser}
              onExportAllChats={props.onExportAllChats}
              onImportChats={props.onImportChats}
              onRefreshCloudHealth={props.onRefreshCloudHealth}
              onUpdateSettings={ctrl.trackedUpdateSettings}
              renderAppLockSection={() => null}
              setConfirmClear={ctrl.setConfirmClear}
              settings={props.settings}
              totalChatsCount={props.totalChatsCount ?? 0}
            />
          </div>
        </div>
      )}

      {/* WACHSENDER AST 6: Programme & Äste */}
      {ctrl.activeBranch === 'modules' && (
        <div className={ctrl.isLivingRoom ? livingCardShell : 'space-y-5'}>
          <SettingsModulesAndLanguageCard
            enabledModules={ctrl.enabledModules}
            isOpen={props.isOpen}
            onUpdateSettings={ctrl.trackedUpdateSettings}
            setEnabledModules={ctrl.setEnabledModules}
            settings={props.settings}
          />
        </div>
      )}

      {/* WACHSENDER AST 7: Konferenzraum */}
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
