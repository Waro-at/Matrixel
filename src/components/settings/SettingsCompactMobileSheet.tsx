import React, { useMemo, useState } from 'react';
import { Cpu, History, Lock, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { APP_FULL_VERSION } from '../../version';
import { MxIconButton } from '../../core/ui';
import {
  defaultSettingsRegistry,
  type SettingsTrustPolicy,
} from '../../core/settings/SettingsGovernanceRegistry';
import { SettingsSegmentedTabs } from './SettingsSegmentedTabs';
import { SettingsSimpleModeView } from './SettingsSimpleModeView';
import { SettingsMachineRoomTabsBody } from './SettingsMachineRoomTabsBody';
import { SettingsConferenceTab } from './SettingsConferenceTab';
import { SettingsWorkspaceFolderCard } from './SettingsWorkspaceFolderCard';
import type {
  SettingsModalProps,
  useSettingsModalController,
} from './useSettingsModalController';

export interface SettingsCompactMobileSheetProps {
  props: SettingsModalProps;
  ctrl: ReturnType<typeof useSettingsModalController>;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
  renderAppLockSection: () => React.ReactNode;
}

function renderMobileTrustSeal(policy: SettingsTrustPolicy) {
  if (policy === 'human-only') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 border border-amber-500/30">
        <Lock className="w-2.5 h-2.5" />
        Mensch
      </span>
    );
  }
  if (policy === 'ai-guided') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:text-sky-300 border border-sky-500/30">
        <Sparkles className="w-2.5 h-2.5" />
        Lotse
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
      <RotateCcw className="w-2.5 h-2.5" />
      Undo
    </span>
  );
}

export const SettingsCompactMobileSheet: React.FC<SettingsCompactMobileSheetProps> = ({
  props,
  ctrl,
  renderModelDefaultsEditor,
  renderAppLockSection,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const results = useMemo(() => defaultSettingsRegistry.search(query), [query]);
  const latestChange = ctrl.journalEntries[0] ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
      className="w-full max-h-[92vh] flex flex-col rounded-t-3xl bg-[color-mix(in_srgb,var(--lumina-surface,#ffffff)_94%,transparent)] backdrop-blur-2xl border-t border-x border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
    >
      <div className="pt-2.5 pb-1 flex justify-center">
        <div className="w-10 h-1.5 rounded-full bg-black/15 dark:bg-white/25" />
      </div>

      {/* Kompakter Header unserer ersten Version */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/8 dark:border-white/10">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            {ctrl.isLivingRoom ? t('settings.titleSimple') : t('settings.title')}
          </h2>
          <div className="text-[10px] font-mono text-[#5F6368] dark:text-[#9AA0A6]">
            {APP_FULL_VERSION}
          </div>
        </div>
        <MxIconButton
          icon={<X className="w-5 h-5" />}
          title={t('settings.closeAria')}
          size="lg"
          onClick={props.onClose}
          className="rounded-full"
        />
      </div>

      {/* Unser beliebtes Version-1-Steuerdeck: Wohnzimmer / Maschinenraum + Lotsen-Suche + 1-Klick-Undo */}
      <div className="px-4 py-2.5 border-b border-black/8 dark:border-white/10 space-y-2 bg-black/[0.02] dark:bg-white/[0.02]">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex flex-1 rounded-xl p-0.5 bg-black/[0.05] dark:bg-white/[0.07] border border-black/6 dark:border-white/10">
            <button
              type="button"
              onClick={() => ctrl.handleSwitchDepth(true)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                ctrl.isLivingRoom
                  ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                  : 'text-[#5F6368] dark:text-[#9AA0A6]'
              }`}
            >
              🛋️ Wohnzimmer
            </button>
            <button
              type="button"
              onClick={() => ctrl.handleSwitchDepth(false)}
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                !ctrl.isLivingRoom
                  ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                  : 'text-[#5F6368] dark:text-[#9AA0A6]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Maschinenraum</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Einstellung suchen (z. B. Sprache, Ordner, PIN)…"
            className="w-full rounded-xl pl-8 pr-7 py-1.5 text-xs bg-white/80 dark:bg-black/30 border border-black/10 dark:border-white/12 text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {results.length > 0 && (
          <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#11161F] divide-y divide-black/6 dark:divide-white/8 max-h-44 overflow-y-auto">
            {results.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  ctrl.handleJumpToCard(card);
                  setQuery('');
                }}
                className="w-full px-3 py-2 text-left flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate">
                  {card.title}
                </span>
                {renderMobileTrustSeal(card.trustPolicy)}
              </button>
            ))}
          </div>
        )}

        {latestChange && (
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/30 px-2.5 py-1 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-[11px] text-[#1F1F1F] dark:text-[#E2E8F0] truncate">
              <History className="w-3 h-3 text-emerald-500 shrink-0" />
              <strong className="truncate">{latestChange.label}</strong>
            </span>
            <button
              type="button"
              onClick={ctrl.handleUndoLastChange}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-semibold shrink-0"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Zurück
            </button>
          </div>
        )}
      </div>

      {/* Segmented Tabs unserer ersten Version */}
      <SettingsSegmentedTabs
        isSimpleMode={ctrl.isLivingRoom}
        activeTab={ctrl.activeTab}
        conferenceEnabled={ctrl.enabledModules.conference}
        connectedPeersCount={ctrl.p2pStatus.connectedPeers.length}
        onSelectTab={ctrl.setActiveTab}
      />

      {/* Scrollbarer Body */}
      <div ref={ctrl.bodyScrollRef} className="flex-1 overflow-y-auto p-4 space-y-5 pb-safe">
        {ctrl.activeTab === 'conference' && ctrl.enabledModules.conference ? (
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
        ) : ctrl.isLivingRoom ? (
          <>
            <SettingsSimpleModeView
              settings={props.settings}
              profiles={props.profiles}
              onUpdateSettings={ctrl.trackedUpdateSettings}
              onOpenMachineRoom={() => {
                ctrl.trackedUpdateSettings({ uiMode: 'full' });
                ctrl.setActiveTab('engines');
              }}
              renderAppLockSection={renderAppLockSection}
              cloudSyncAvailable={props.cloudSyncAvailable ?? true}
              cloudUser={props.cloudUser}
              pendingVerificationUser={props.pendingVerificationUser ?? null}
              cloudSyncError={props.cloudSyncError}
              onSignInGoogle={props.onSignInGoogle}
              onSignOutGoogle={props.onSignOutGoogle}
            />
            {/* Heimat-Ordnerkarte ist für Tablet/PC/Pi (>= 768px im Panorama-Rollo) reserviert */}
          </>
        ) : (
          <>
            {ctrl.activeTab === 'data' && (
              {/* Heimat-Ordnerkarte ist für Tablet/PC/Pi (>= 768px im Panorama-Rollo) reserviert */}
            )}
            <SettingsMachineRoomTabsBody
              controller={{
                activeTab: ctrl.activeTab,
                profiles: props.profiles,
                activeProfile: ctrl.activeProfile,
                settings: props.settings,
                defaultAi: props.defaultAi,
                cloudHealth: props.cloudHealth,
                visionTarget: props.visionTarget,
                enabledModules: ctrl.enabledModules,
                hebammeActiveSpot: ctrl.hebammeActiveSpot,
                copiedCmd: ctrl.copiedCmd,
                onSelectProfile: (profileId) => {
                  ctrl.trackedUpdateSettings({ activeProfileId: profileId });
                  ctrl.setTestStatus(null);
                },
                onSetDefaultAi: props.onSetDefaultAi,
                onClearDefaultAi: props.onClearDefaultAi,
                onUpdateSettings: ctrl.trackedUpdateSettings,
                onUpdateVisionTarget: props.onUpdateVisionTarget,
                onCopyCommand: (cmd) => void ctrl.copyCommand(cmd),
                renderModelDefaultsEditor,
                cloudEnginesProps: {
                  activeProfile: ctrl.activeProfile,
                  baselineCloudThinking: ctrl.baselineCloudThinking,
                  cloudHealth: props.cloudHealth,
                  copiedCmd: ctrl.copiedCmd,
                  copyCommand: ctrl.copyCommand,
                  currentModelId: ctrl.currentModelId,
                  defaultAi: props.defaultAi,
                  draftDefaults: ctrl.draftDefaults,
                  editingModelId: ctrl.editingModelId,
                  effectiveCloudThinking: ctrl.effectiveCloudThinking,
                  handleResetModelDefaultToBaseline: ctrl.handleResetModelDefaultToBaseline,
                  handleSaveModelDefaults: ctrl.handleSaveModelDefaults,
                  isDefaultsDirty: ctrl.defaultsDomain.isDirty(ctrl.draftDefaults),
                  isOpen: props.isOpen,
                  modelDefaultsEditorRef: ctrl.modelDefaultsEditorRef,
                  onClearDefaultAi: props.onClearDefaultAi,
                  onRefreshCloudHealth: props.onRefreshCloudHealth,
                  onSetDefaultAi: props.onSetDefaultAi,
                  onUpdateProfile: props.onUpdateProfile,
                  onUpdateSettings: ctrl.trackedUpdateSettings,
                  openInlineModelEditor: ctrl.openInlineModelEditor,
                  savedCustomEntry: ctrl.savedCustomEntry,
                  savedDefaultsToast: ctrl.savedDefaultsToast,
                  savedModelDefaults: ctrl.savedModelDefaults,
                  setDraftDefaults: ctrl.setDraftDefaults,
                  setEditingModelId: ctrl.setEditingModelId,
                  settings: props.settings,
                  targetCloudMeta: ctrl.targetCloudMeta,
                  targetEditModelId: ctrl.targetEditModelId,
                },
                localEnginesProps: {
                  activeProfile: ctrl.activeProfile,
                  defaultAi: props.defaultAi,
                  editingModelId: ctrl.editingModelId,
                  onClearDefaultAi: props.onClearDefaultAi,
                  onSetDefaultAi: props.onSetDefaultAi,
                  onUpdateProfile: props.onUpdateProfile,
                  openInlineModelEditor: ctrl.openInlineModelEditor,
                  renderModelDefaultsEditor,
                  setEditingModelId: ctrl.setEditingModelId,
                  setTestStatus: ctrl.setTestStatus,
                  settings: props.settings,
                  targetEditModelId: ctrl.targetEditModelId,
                  testStatus: ctrl.testStatus,
                },
                modulesCardProps: {
                  enabledModules: ctrl.enabledModules,
                  isOpen: props.isOpen,
                  onUpdateSettings: ctrl.trackedUpdateSettings,
                  setEnabledModules: ctrl.setEnabledModules,
                  settings: props.settings,
                },
                cloudSyncProps: {
                  cloudSyncAvailable: props.cloudSyncAvailable ?? true,
                  cloudSyncEnabled: props.cloudSyncEnabled,
                  cloudSyncError: props.cloudSyncError,
                  cloudSyncStatus: props.cloudSyncStatus,
                  cloudTransferProgress: props.cloudTransferProgress ?? null,
                  cloudUser: props.cloudUser,
                  firebaseAvailable: props.firebaseAvailable ?? false,
                  firebaseUserEmail: props.firebaseUserEmail ?? null,
                  isOpen: props.isOpen,
                  onChangeSyncProvider: props.onChangeSyncProvider,
                  onManualSync: props.onManualSync,
                  onSignInGoogle: props.onSignInGoogle,
                  onSignOutGoogle: props.onSignOutGoogle,
                  onToggleCloudSyncEnabled: props.onToggleCloudSyncEnabled,
                  onToggleQuotaGuard: props.onToggleQuotaGuard,
                  onTransferAllChatsToCloud: props.onTransferAllChatsToCloud,
                  onUpdateSettings: ctrl.trackedUpdateSettings,
                  pendingVerificationUser: props.pendingVerificationUser ?? null,
                  quotaGuardEnabled: props.quotaGuardEnabled,
                  setActiveTab: ctrl.setActiveTab,
                  settings: props.settings,
                  supabaseConfigured: props.supabaseConfigured ?? false,
                  supabaseConnectedLabel: props.supabaseConnectedLabel ?? null,
                  syncProvider: props.syncProvider,
                  totalChatsCount: props.totalChatsCount ?? 0,
                },
                dataVaultProps: {
                  cloudUser: props.cloudUser,
                  onExportAllChats: props.onExportAllChats,
                  onImportChats: props.onImportChats,
                  onRefreshCloudHealth: props.onRefreshCloudHealth,
                  onUpdateSettings: ctrl.trackedUpdateSettings,
                  renderAppLockSection,
                  setConfirmClear: ctrl.setConfirmClear,
                  settings: props.settings,
                  totalChatsCount: props.totalChatsCount ?? 0,
                },
              }}
            />
          </>
        )}
      </div>
    </div>
  );
};
