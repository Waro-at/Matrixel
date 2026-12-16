import { SettingsCeilingPullTab } from "../settings/SettingsCeilingPullTab";
import React, { Suspense } from 'react';
import { buildAllAssistantModelGroups, checkMemoryHealthWarning, checkVisionTargetWarning, humanizeModelError, isEmbeddingOnlyModel } from '../../utils/modelHealth';
import {
  Ban,
  Brain,
  Check,
  ChevronDown,
  Cloud,
  Cpu,
  Download,
  Folder,
  KeyRound,
  Lock,
  Menu,
  Moon,
  Palette,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ActivityStep,
  AppSettings,
  Attachment,
  ChatMessage,
  CloudProvidersHealth,
  CloudUser,
  ColorPaletteId,
  Conversation,
  ConversationMemory,
  EngineProfile,
  MemorySummaryBlock,
  RecalledRangeMetadata,
  ResolvedThinkingTier,
  SyncProvider,
  ThinkingDepth,
  ThinkingMode,
  ThinkingRoutedBy,
} from '../../types/chat';
import {
  auth,
  formatCloudSyncErrorMessage,
  GoogleSignInError,
  isFirebaseConfigured,
  isFirestoreQuotaError,
  refreshCurrentUserAuth,
  resendVerificationEmail,
  signInWithGoogle,
  signOutFromCloud,
} from '../../firebase';
import {
  cancelAllDebouncedCloudTasks,
  clearFirestoreQuotaMute,
  deleteConversationInCloud,
  deleteMessageInCloud,
  deleteMessagesInCloud,
  fetchAllRemainingOlderMessages,
  fetchConversationMessagesDeltaOnce,
  fetchConversationMessagesFromProvider,
  fetchConversationMessagesOnce,
  fetchConversationsOnce,
  fetchOlderConversationMessages,
  getConversationSyncWatermark,
  getFirestoreQuotaMutedUntil,
  getQuotaMuteRemainingMinutes,
  getSyncProvider,
  INITIAL_MESSAGE_PAGE_SIZE,
  isCloudSyncEnabled,
  isFirestoreQuotaMuted,
  isLoadLimit30Enabled,
  isQuotaGuardEnabled,
  loadOfflineConversationsMirror,
  renameConversationInCloud,
  saveConversationMemoryToCloud,
  saveConversationSettingsToCloud,
  saveOfflineConversationsMirror,
  saveTurnMessageToCloud,
  scheduleDebouncedCloudTask,
  setCloudSyncEnabled,
  setConversationCategoryInCloud,
  setLoadLimit30Enabled,
  setQuotaGuardEnabled,
  setSyncProvider,
  batchSetConversationsCategoryInCloud,
  subscribeConversationMessages,
  subscribeConversations,
  subscribeQuotaMute,
  subscribeSyncConfigChange,
  toggleArchiveConversationInCloud,
  togglePinConversationInCloud,
  toSafeFirestoreId,
  transferAllConversationsToCloud,
  uploadLocalConversationsToCloud,
  type CloudConversationMeta,
  type ConversationMessagesDelta,
} from '../../services/chatSync';
import {
  loadEnabledModules,
  saveEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from '../../modules/moduleRegistry';
import { getWorkbenchDbStats,
  loadWorkbenchDb,
  subscribeWorkbenchDbChange,
  type WorkbenchDbStats, setActiveWorkbenchId, saveWorkbenchDb, createEmptyWorkbenchDb, MATRIXEL_CORE_WORKBENCH_ID, exportAllWorkbenchProjects, importAllWorkbenchProjects } from '../../modules/workbench/workbenchDb';
import {
  executeWorkbenchTask,
  getWorkbenchAgentSettings,
  extractDistilledRequirement,
} from '../../modules/workbench/workbenchAgent';
import { AppLockOverlay } from '../../components/AppLockOverlay';
import {
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  getOrCreateMatrixelDeviceId,
  getProviderDisplayMeta,
  loadLocalUserProfile,
  MATRIXEL_LOGO_PATH,
  resolveAssistantSenderInfo,
  saveLocalUserProfile,
  stripLeadingAssistantPrefixes,
  type LocalUserProfile,
} from '../../constants/avatars';

const LazyWorkbenchPanel = React.lazy(() =>
  import('../../modules/workbench/WorkbenchPanel').then((m) => ({ default: m.WorkbenchPanel }))
);
const LazyEaselPanel = React.lazy(() =>
  import('../../modules/easel/EaselPanel').then((m) => ({ default: m.EaselPanel }))
);
const LazySettingsModal = React.lazy(() =>
  import('../SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const LazyAuthModal = React.lazy(() =>
  import('../AuthModal').then((m) => ({ default: m.AuthModal }))
);
const LazyArchiveModal = React.lazy(() =>
  import('../ArchiveModal').then((m) => ({ default: m.ArchiveModal }))
);
const LazyMemoryInspectorModal = React.lazy(() =>
  import('../MemoryInspectorModal').then((m) => ({ default: m.MemoryInspectorModal }))
);
const LazyProfileModal = React.lazy(() =>
  import('../ProfileModal').then((m) => ({ default: m.ProfileModal }))
);

export interface LazyWorkbenchPaneProps {
  activeConvProjectId: any;
  activeConversation: Conversation | null | undefined;
  activeProfile: EngineProfile;
  activeThinkingMode: any;
  cloudHealth: CloudProvidersHealth;
  conversationsRef: React.MutableRefObject<Conversation[]>;
  createNewProjectForConversation: any;
  draftWorkbenchSettings: any;
  enabledModules: EnabledModulesState;
  handleStopWorkbenchRun: any;
  isWorkbenchRunning: any;
  linkConversationToProject: any;
  openSettings: any;
  pendingExternalWbOrder: any;
  profiles: EngineProfile[];
  projectChatCounts: any;
  resolveChatWorkbenchProfile: any;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setDraftWorkbenchId: any;
  setIsWorkbenchRunning: any;
  setMemoryInspectorInitialTab: any;
  setMemoryModalOpen: any;
  setPendingExternalWbOrder: any;
  setWorkbenchAutoWrite: React.Dispatch<React.SetStateAction<boolean>>;
  setWorkbenchDbStats: any;
  setWorkbenchPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settings: AppSettings;
  unlinkProjectFromConversation: any;
  updateConversationWbSettings: any;
  workbenchAbortRef: any;
  workbenchAutoWrite: any;
  workbenchModelOptions: any;
  workbenchPanelOpen: any;
}

export function LazyWorkbenchPane({ activeConvProjectId, activeConversation, activeProfile, activeThinkingMode, cloudHealth, conversationsRef, createNewProjectForConversation, draftWorkbenchSettings, enabledModules, handleStopWorkbenchRun, isWorkbenchRunning, linkConversationToProject, openSettings, pendingExternalWbOrder, profiles, projectChatCounts, resolveChatWorkbenchProfile, setConversations, setDraftWorkbenchId, setIsWorkbenchRunning, setMemoryInspectorInitialTab, setMemoryModalOpen, setPendingExternalWbOrder, setWorkbenchAutoWrite, setWorkbenchDbStats, setWorkbenchPanelOpen, settings, unlinkProjectFromConversation, updateConversationWbSettings, workbenchAbortRef, workbenchAutoWrite, workbenchModelOptions, workbenchPanelOpen }: LazyWorkbenchPaneProps) {
  if (!enabledModules.workbench || (!workbenchPanelOpen && !pendingExternalWbOrder)) {
    return null;
  }
  return (
    <Suspense fallback={null}>
            <LazyWorkbenchPanel
              isOpen={workbenchPanelOpen}
              activeProjectId={activeConvProjectId}
              isProjectLinked={Boolean(activeConvProjectId)}
              projectChatCounts={projectChatCounts}
              onLinkProject={(pid) => {
                if (activeConversation?.id) void linkConversationToProject(activeConversation.id, pid);
                else { setDraftWorkbenchId(pid); setActiveWorkbenchId(pid); void loadWorkbenchDb(pid).then((db) => setWorkbenchDbStats(getWorkbenchDbStats(db))); }
              }}
              onCreateProject={(name) => {
                if (activeConversation?.id) void createNewProjectForConversation(activeConversation.id, name);
                else {
                  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'projekt';
                  const newPid = `proj-${slug}-${Date.now().toString(36)}`;
                  setDraftWorkbenchId(newPid);
                  setActiveWorkbenchId(newPid);
                  const fresh = createEmptyWorkbenchDb(name.trim() || 'Neues Projekt');
                  void saveWorkbenchDb(fresh, { allowClear: true }).then(() => setWorkbenchDbStats(getWorkbenchDbStats(fresh)));
                }
              }}
              onUnlinkProject={() => {
                if (activeConversation?.id) unlinkProjectFromConversation(activeConversation.id);
                else { setDraftWorkbenchId(null); setActiveWorkbenchId(null); }
              }}
              availableModelOptions={workbenchModelOptions}
              chatWbSettings={activeConversation?.workbenchSettings ?? draftWorkbenchSettings}
              defaultMaintenanceModel={settings.workbenchMaintenanceModel ?? 'auto'}
              onUpdateChatWbSettings={(patch) => updateConversationWbSettings(activeConversation?.id, patch)}
              assistantModelGroups={buildAllAssistantModelGroups({ profiles, settings, cloudHealth, currentValue: (activeConversation?.workbenchSettings ?? draftWorkbenchSettings)?.modelOverride })}
              externalOrder={pendingExternalWbOrder ? { id: pendingExternalWbOrder.id, requirement: pendingExternalWbOrder.requirement } : null}
              onExternalOrderComplete={(summaryText, explicitConvId) => {
                const ord = pendingExternalWbOrder;
                setPendingExternalWbOrder(null);
                if (ord && ord.reportBack === false) return;
                const targetConvId = ord?.conversationId || explicitConvId || activeConversation?.id;
                if (!targetConvId || !summaryText) return;
                const targetConv = conversationsRef.current.find((c) => c.id === targetConvId);
                if (!targetConv) return;
                const doneNow = Date.now();
                const highestIdx = targetConv.messages
                  .filter((m) => m.type !== 'system_notice')
                  .reduce((mx, m, idx) => Math.max(mx, typeof m.msgIndex === 'number' ? m.msgIndex : idx + 1), 0);
                const completionMsg: ChatMessage = {
                  id: `a-wb-${doneNow}`,
                  role: 'assistant',
                  type: 'chat',
                  msgIndex: highestIdx + 1,
                  content: summaryText,
                  modelLabel: 'Werkbank-Protokoll',
                  modelProvider: '🛠️ Werkbank',
                  modelName: 'Werkbank-Protokoll',
                  senderName: '🛠️ Werkbank',
                  createdAt: doneNow,
                };
                const updatedMsgs = [...targetConv.messages, completionMsg];
                conversationsRef.current = conversationsRef.current.map((c) =>
                  c.id === targetConv.id ? { ...c, updatedAt: doneNow, messageCount: Math.max((c.messageCount ?? 0) + 1, updatedMsgs.length), messages: updatedMsgs } : c
                );
                setConversations((prev) =>
                  prev.map((c) => (c.id === targetConv.id ? { ...c, updatedAt: doneNow, messageCount: Math.max((c.messageCount ?? 0) + 1, updatedMsgs.length), messages: updatedMsgs } : c))
                );
                if (isCloudSyncEnabled()) {
                  void (saveTurnMessageToCloud as any)({ conversationId: targetConv.id, message: completionMsg });
                }
                const isProblemReport = summaryText.trimStart().startsWith('⚠️') || summaryText.includes('🛑 Not-Aus');
                if (isProblemReport && activeConversation?.id === targetConv.id) {
                  window.setTimeout(() => {
                    window.dispatchEvent(
                      new CustomEvent('matrixel:workbench-call-director', {
                        detail: { orderId: ord.id, conversationId: targetConv.id },
                      })
                    );
                  }, 320);
                }
              }}
              onClose={() => setWorkbenchPanelOpen(false)}
              autoWrite={workbenchAutoWrite}
              onToggleAutoWrite={() => setWorkbenchAutoWrite((prev) => !prev)}
              isRunning={isWorkbenchRunning}
              activeModelLabel={activeProfile.selectedModel}
              onRunOrder={async (instruction, onProgress) => {
                if (isWorkbenchRunning || workbenchAbortRef.current) return;
                if (
                  activeConversation?.id &&
                  (!activeConversation.workbenchLinked ||
                    !activeConversation.workbenchId ||
                    activeConversation.workbenchId.startsWith('proj-conv-'))
                ) {
                  await linkConversationToProject(activeConversation.id, MATRIXEL_CORE_WORKBENCH_ID);
                }
                const controller = new AbortController();
                workbenchAbortRef.current = controller;
                setIsWorkbenchRunning(true);
                try {
                  const wbBudget = (activeConversation?.workbenchSettings ?? draftWorkbenchSettings)?.thinkingBudget;
                  const thinkingLevel: ThinkingDepth = wbBudget === 'fast' ? 'LOW' : wbBudget === 'deep' ? 'HIGH' : (activeThinkingMode === 'off_min' ? 'LOW' : 'MEDIUM');
                  const resolvedProf = resolveChatWorkbenchProfile(activeConversation);
                  const res = await executeWorkbenchTask({
                    requirement: instruction,
                    sourceConversationId: activeConversation?.id,
                    sourceConversationTitle: activeConversation?.title,
                    profile: resolvedProf,
                    model: resolvedProf.selectedModel,
                    availableProfiles: profiles,
                    validModelSpecs: Array.isArray(workbenchModelOptions)
                      ? workbenchModelOptions.map((o: { value: string }) => o.value)
                      : undefined,
                    thinkingLevel,
                    autoWrite: workbenchAutoWrite,
                    signal: controller.signal,
                    onProgress,
                  } as any);
                  setWorkbenchDbStats(getWorkbenchDbStats(res.db));
                  return res;
                } finally {
                  workbenchAbortRef.current = null;
                  setIsWorkbenchRunning(false);
                }
              }}
              onStopRun={handleStopWorkbenchRun}
              onManageModels={() => openSettings('engines')}
              onOpenWorkbenchInspector={() => {
                setMemoryInspectorInitialTab('workbench');
                setMemoryModalOpen(true);
              }}
            />
    </Suspense>
  );
}

export interface AppModalsHostProps {
  activeConversation: Conversation | null | undefined;
  activeConversationId: any;
  activeFirebaseMappedUser: any;
  activeMemory: ConversationMemory;
  activeProfile: EngineProfile;
  activeSupabaseUser: any;
  archiveOpen: any;
  authModalOpen: any;
  cloudHealth: CloudProvidersHealth;
  cloudSyncAvailable: any;
  cloudSyncEnabled: any;
  cloudSyncError: any;
  cloudSyncStatus: any;
  cloudTransferProgress: any;
  cloudUser: any;
  compressingBlockId: any;
  conversations: Conversation[];
  conversationsRef: React.MutableRefObject<Conversation[]>;
  defaultAi: any;
  enqueueCloudWrite: any;
  explicitlyDeletedIdsRef: any;
  handleBulkArchiveOlderThan: any;
  handleChangeSyncProvider: any;
  handleClearDefaultAi: any;
  handleCompressNow: any;
  handleDeleteConversation: any;
  handleDeleteMemoryBlocks: any;
  handleExportAllJSON: any;
  handleExportConversation: any;
  handleExportConversationPdf: any;
  handleImportJSON: any;
  handleLoadAllOlderMessages: any;
  handleManualSyncNow: any;
  handleRecompressBlock: any;
  handleRefreshEmailVerification: any;
  handleResendEmailVerification: any;
  handleSetDefaultAi: any;
  handleSignInGoogle: any;
  handleSignOutGoogle: any;
  handleStartConferenceForActiveChat: any;
  handleStop: any;
  handleStopConference: any;
  handleToggleArchiveConversation: any;
  handleToggleCloudSyncEnabled: any;
  handleToggleQuotaGuard: any;
  handleTransferAllChatsToCloud: any;
  handleUpdateMemory: any;
  handleUpdateVisionTarget: any;
  hasUnloadedCloudHistory: any;
  hiddenSinceAtRef: any;
  isAppLocked: any;
  isCompressingMemory: any;
  isGenerating: any;
  lastExplicitDeleteAtRef: any;
  lastUserActivityAtRef: any;
  loadingOlderConvId: any;
  matrixelDeviceId: any;
  memoryError: any;
  memoryInspectorInitialTab: any;
  memoryModalOpen: any;
  openSettings: any;
  pendingVerificationUser: any;
  profileModalOpen: any;
  profiles: EngineProfile[];
  quotaGuardEnabled: any;
  refreshCloudHealth: any;
  resetNewChatCleanState: any;
  setActiveConversationId: any;
  setArchiveOpen: any;
  setAuthModalOpen: any;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setDraftChatConfig: any;
  setIsAppLocked: any;
  setMemoryError: any;
  setMemoryModalOpen: any;
  setProfileModalOpen: any;
  setProfiles: React.Dispatch<React.SetStateAction<EngineProfile[]>>;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setSettingsOpen: any;
  setUserProfile: any;
  settings: AppSettings;
  settingsOpen: any;
  settingsTab: any;
  supabaseConfiguredState: any;
  syncProvider: any;
  t: any;
  userProfile: any;
  visionTarget: any;
  isNotesOpen?: boolean;
  onCloseNotes?: () => void;
  onAttachNotesToChat?: (payload: { file: File; dataUrl: string; noteText: string }) => void;
}


export function AppModalsHost({ activeConversation, activeConversationId, activeFirebaseMappedUser, activeMemory, activeProfile, activeSupabaseUser, archiveOpen, authModalOpen, cloudHealth, cloudSyncAvailable, cloudSyncEnabled, cloudSyncError, cloudSyncStatus, cloudTransferProgress, cloudUser, compressingBlockId, conversations, conversationsRef, defaultAi, enqueueCloudWrite, explicitlyDeletedIdsRef, handleBulkArchiveOlderThan, handleChangeSyncProvider, handleClearDefaultAi, handleCompressNow, handleDeleteConversation, handleDeleteMemoryBlocks, handleExportAllJSON, handleExportConversation, handleExportConversationPdf, handleImportJSON, handleLoadAllOlderMessages, handleManualSyncNow, handleRecompressBlock, handleRefreshEmailVerification, handleResendEmailVerification, handleSetDefaultAi, handleSignInGoogle, handleSignOutGoogle, handleStartConferenceForActiveChat, handleStop, handleStopConference, handleToggleArchiveConversation, handleToggleCloudSyncEnabled, handleToggleQuotaGuard, handleTransferAllChatsToCloud, handleUpdateMemory, handleUpdateVisionTarget, hasUnloadedCloudHistory, hiddenSinceAtRef, isAppLocked, isCompressingMemory, isGenerating, lastExplicitDeleteAtRef, lastUserActivityAtRef, loadingOlderConvId, matrixelDeviceId, memoryError, memoryInspectorInitialTab, memoryModalOpen, openSettings, pendingVerificationUser, profileModalOpen, profiles, quotaGuardEnabled, refreshCloudHealth, resetNewChatCleanState, setActiveConversationId, setArchiveOpen, setAuthModalOpen, setConversations, setDraftChatConfig, setIsAppLocked, setMemoryError, setMemoryModalOpen, setProfileModalOpen, setProfiles, setSettings, setSettingsOpen, setUserProfile, settings, settingsOpen, settingsTab, supabaseConfiguredState, syncProvider, t, userProfile, visionTarget, isNotesOpen, onCloseNotes, onAttachNotesToChat }: AppModalsHostProps) {
  return (
    <>
      <SettingsCeilingPullTab
        isOpen={settingsOpen}
        isLivingRoom={settings.uiMode !== "full"}
        onPullOpen={() => openSettings()}
      />
      {settingsOpen && (
        <Suspense fallback={null}>
      <LazySettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        profiles={profiles}
        settings={settings}
        cloudHealth={cloudHealth}
        onRefreshCloudHealth={async () => {
          setMemoryError(null);
          await refreshCloudHealth();
        }}
        onUpdateProfile={(updated) => {
          setMemoryError(null);
          // Settings edits per-model defaults for new chats only — never mutate existing open chats.
          setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        }}
        onUpdateSettings={(partial) => {
          setMemoryError(null);
          setSettings((prev) => ({ ...prev, ...partial }));
        }}
        onExportAllChats={handleExportAllJSON}
        onImportChats={handleImportJSON}
        totalChatsCount={conversations.length}
        onClearAllChats={() => {
          lastExplicitDeleteAtRef.current = Date.now();
          const allIds = conversationsRef.current.map((c) => c.id);
          for (const id of allIds) {
            explicitlyDeletedIdsRef.current.add(toSafeFirestoreId(id, 'chat'));
          }
          conversationsRef.current = [];
          setConversations([]);
          setActiveConversationId(null);
          resetNewChatCleanState();
          if (cloudUser && allIds.length > 0) {
            const uid = cloudUser.uid;
            enqueueCloudWrite(async () => {
              for (const id of allIds) {
                await deleteConversationInCloud(uid, id);
              }
            });
          }
        }}
        syncProvider={syncProvider}
        onChangeSyncProvider={handleChangeSyncProvider}
        cloudSyncEnabled={cloudSyncEnabled}
        onToggleCloudSyncEnabled={handleToggleCloudSyncEnabled}
        firebaseAvailable={isFirebaseConfigured}
        supabaseConfigured={supabaseConfiguredState}
        firebaseUserEmail={activeFirebaseMappedUser?.email ?? null}
        supabaseConnectedLabel={
          activeSupabaseUser?.email || activeSupabaseUser?.displayName || null
        }
        cloudUser={cloudUser}
        pendingVerificationUser={pendingVerificationUser}
        cloudSyncAvailable={cloudSyncAvailable}
        cloudSyncStatus={cloudSyncStatus}
        cloudSyncError={cloudSyncError}
        onManualSync={() => void handleManualSyncNow()}
        onTransferAllChatsToCloud={() => void handleTransferAllChatsToCloud()}
        cloudTransferProgress={cloudTransferProgress}
        onSignInGoogle={() => setAuthModalOpen(true)}
        onSignOutGoogle={() => void handleSignOutGoogle()}
        defaultAi={defaultAi}
        onSetDefaultAi={handleSetDefaultAi}
        onClearDefaultAi={handleClearDefaultAi}
        visionTarget={visionTarget}
        onUpdateVisionTarget={handleUpdateVisionTarget}
        quotaGuardEnabled={quotaGuardEnabled}
        onToggleQuotaGuard={handleToggleQuotaGuard}
        onLockAppNow={() => setIsAppLocked(true)}
        userProfile={userProfile}
        matrixelDeviceId={matrixelDeviceId}
        onUpdateUserProfile={(nextProfile) => setUserProfile(saveLocalUserProfile(nextProfile))}
        activeConversationId={activeConversation?.id ?? null}
        activeConversationTitle={activeConversation?.title}
        onStartConferenceForActiveChat={handleStartConferenceForActiveChat}
        onStopConference={handleStopConference}
      />
        </Suspense>
      )}
      {authModalOpen && (
        <Suspense fallback={null}>
      <LazyAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        syncProvider={syncProvider}
        cloudUser={cloudUser}
        pendingVerificationUser={pendingVerificationUser}
        onGoogleSignIn={handleSignInGoogle}
        onRefreshVerification={handleRefreshEmailVerification}
        onResendVerification={handleResendEmailVerification}
        onSignOut={handleSignOutGoogle}
        externalError={cloudSyncError}
      />
        </Suspense>
      )}
      {archiveOpen && (
        <Suspense fallback={null}>
      <LazyArchiveModal
        isOpen={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        conversations={conversations}
        isCloudSynced={Boolean(cloudUser)}
        onOpenArchivedConversation={(id) => {
          if (isGenerating) handleStop();
          setDraftChatConfig(null);
          setActiveConversationId(id);
        }}
        onRestoreConversation={handleToggleArchiveConversation}
        onExportConversation={(id) => void handleExportConversation(id)}
        onExportConversationPdf={(id) => void handleExportConversationPdf(id)}
        onDeleteConversation={handleDeleteConversation}
        onBulkArchiveOlderThan={handleBulkArchiveOlderThan}
      />
        </Suspense>
      )}
      {memoryModalOpen && (
        <Suspense fallback={null}>
      <LazyMemoryInspectorModal
        isOpen={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        initialTab={memoryInspectorInitialTab}
        conversationId={activeConversationId ?? '__new__'}
        conversationTitle={activeConversation?.title ?? t('common.untitled')}
        hasActiveConversation={Boolean(activeConversation)}
        activeModelLabel={activeProfile.selectedModel}
        memory={activeMemory}
        messages={activeConversation?.messages ?? []}
        isCompressing={isCompressingMemory}
        compressingBlockId={compressingBlockId}
        memoryError={memoryError ? humanizeModelError(memoryError, t('modelHealth.selectedMemoryModel')) : null}
        utilityModel={settings.utilityModel ?? 'auto'}
        onChangeUtilityModel={(nextMod) => {
          setMemoryError(null);
          setSettings((prev) => ({ ...prev, utilityModel: nextMod }));
        }}
        assistantModelOptions={buildAllAssistantModelGroups({ profiles, settings, cloudHealth }).flatMap((g) => g.items)}
        onUpdateMemory={handleUpdateMemory}
        onDeleteMemoryBlocks={handleDeleteMemoryBlocks}
        onCompressNow={handleCompressNow}
        onRecompressBlock={handleRecompressBlock}
        onOpenSettings={() => openSettings('behavior')}
      />
        </Suspense>
      )}
      {profileModalOpen && (
        <Suspense fallback={null}>
      <LazyProfileModal
        isOpen={profileModalOpen}
        profile={userProfile}
        onClose={() => setProfileModalOpen(false)}
        onSave={(nextProfile) => setUserProfile(saveLocalUserProfile(nextProfile))}
      />
        </Suspense>
      )}
      <AppLockOverlay
        isOpen={isAppLocked}
        onUnlock={() => {
          lastUserActivityAtRef.current = Date.now();
          hiddenSinceAtRef.current = null;
          setIsAppLocked(false);
        }}
      />
    </>
  );
}


export interface LazyEaselPaneProps {
  isOpen: boolean;
  enabled: boolean;
  forceColumnMode?: boolean;
  onClose: () => void;
  onOpenLocalSettings: () => void;
  activeHomeRouteUrl?: string | null;
  activeOllamaModel?: string;
  pendingImport: any;
  onConsumePendingImport: () => void;
  onSendImageToChat: (payload: {
    mediaId: string;
    previewUrl: string;
    mimeType: string;
    title: string;
    engineLabel: string;
  }) => void;
}

export function LazyEaselPane(props: LazyEaselPaneProps) {
  if (!props.enabled || !props.isOpen) return null;
  return (
    <Suspense fallback={null}>
      <LazyEaselPanel
        isOpen={props.isOpen}
        forceColumnMode={props.forceColumnMode}
        onClose={props.onClose}
        onOpenLocalSettings={props.onOpenLocalSettings}
        activeHomeRouteUrl={props.activeHomeRouteUrl}
        activeOllamaModel={props.activeOllamaModel}
        pendingImport={props.pendingImport}
        onConsumePendingImport={props.onConsumePendingImport}
        onSendImageToChat={props.onSendImageToChat}
      />
    </Suspense>
  );
}
