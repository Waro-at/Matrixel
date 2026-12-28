import React from 'react';
import { ChevronUp, Settings } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import { ConfirmDialog } from './ConfirmDialog';
import { HebammeWindowHelpButton } from '../modules/hebamme/HebammeWindowHelpButton';
import { APP_FULL_VERSION } from '../version';
import { SettingsAppLockCard } from './settings/SettingsAppLockCard';
import { ResizableModalFrame } from './ui/ResizableModalFrame';
import { SettingsModelDefaultsCard } from './settings/SettingsModelDefaultsCard';
import { SettingsControlDeckBar } from './settings/SettingsControlDeckBar';
import { SettingsTreeTrunkNav } from './settings/SettingsTreeTrunkNav';
import { SettingsBranchStage } from './settings/SettingsBranchStage';
import { SettingsCompactMobileSheet } from './settings/SettingsCompactMobileSheet';
import {
  useSettingsModalController,
  type SettingsModalProps,
} from './settings/useSettingsModalController';

export type { SettingsModalProps };

export const SettingsModal: React.FC<SettingsModalProps> = (props) => {
  const { t } = useTranslation();
  const ctrl = useSettingsModalController(props);
  const computeIsCompactPhoneViewport = React.useCallback((): boolean => {
    if (typeof window === 'undefined') return false;
    if (window.innerWidth < 768) return true;
    // Nur echte Handys im Querformat (kurze physische Bildschirmseite < 600px),
    // NIEMALS ein Tablet/PC, bei dem nur die Bildschirmtastatur innerHeight verkleinert!
    const screenShortSide = Math.min(
      window.screen?.width || window.innerWidth,
      window.screen?.height || window.innerHeight
    );
    return window.innerHeight <= 540 && screenShortSide < 600;
  }, []);

  const [isMobileViewport, setIsMobileViewport] = React.useState<boolean>(() =>
    computeIsCompactPhoneViewport()
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      const active = document.activeElement as HTMLElement | null;
      const isEditingField =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable);
      // Waehrend ein Eingabefeld fokussiert ist (virtuelle Tastatur offen),
      // niemals das Layout-Geruest wechseln/unmounten (verhindert Scroll-Reset auf 0!).
      if (isEditingField) return;
      const next = computeIsCompactPhoneViewport();
      setIsMobileViewport((prev) => (prev === next ? prev : next));
    };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, [computeIsCompactPhoneViewport]);

  if (!props.isOpen) return null;

  const renderModelDefaultsEditor = (inputIdPrefix: string, attachRef: boolean) => (
    <SettingsModelDefaultsCard
      inputIdPrefix={inputIdPrefix}
      editorRef={attachRef ? ctrl.modelDefaultsEditorRef : undefined}
      controller={{
        activeProfile: ctrl.activeProfile,
        currentModelId: ctrl.currentModelId,
        editingModelId: ctrl.editingModelId,
        targetEditModelId: ctrl.targetEditModelId,
        draftDefaults: ctrl.draftDefaults,
        savedModelDefaults: ctrl.savedModelDefaults,
        hasSavedCustomEntry: Boolean(ctrl.savedCustomEntry),
        isTempDirty: ctrl.defaultsDomain.isTempDirty(ctrl.draftDefaults),
        isNumCtxDirty: ctrl.defaultsDomain.isNumCtxDirty(ctrl.draftDefaults),
        isDefaultsDirty: ctrl.defaultsDomain.isDirty(ctrl.draftDefaults),
        savedDefaultsToast: ctrl.savedDefaultsToast,
        onSelectActiveModel: () => ctrl.setEditingModelId(null),
        onChangeDraft: ctrl.setDraftDefaults,
        onResetToBaseline: ctrl.handleResetModelDefaultToBaseline,
        onSave: ctrl.handleSaveModelDefaults,
      }}
    />
  );

  const renderAppLockSection = () => (
    <SettingsAppLockCard
      isOpen={props.isOpen}
      onClose={props.onClose}
      onLockAppNow={props.onLockAppNow}
      settings={props.settings}
    />
  );

  // Echtes Design-Glas: erbt exakt den Unterton des aktiven Designs (Matrix, Aqua, Studio, Cosmos) – null Braunstich!
  const surfaceSoulClass = ctrl.isLivingRoom
    ? 'bg-[color-mix(in_srgb,var(--lumina-surface,#ffffff)_85%,transparent)] backdrop-blur-3xl border border-black/10 dark:border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.34),inset_0_1px_1px_rgba(255,255,255,0.22)]'
    : 'bg-[color-mix(in_srgb,var(--lumina-surface,#ffffff)_92%,transparent)] text-[var(--mx-card-fg,#1F1F1F)] dark:text-[#E2E8F0] backdrop-blur-3xl border border-[var(--lumina-accent)]/45 shadow-[0_30px_90px_rgba(0,0,0,0.38)]';

  const innerDeck = (
    <div className="relative flex flex-col flex-1 min-h-0 overflow-hidden">
      {ctrl.isLivingRoom ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/4 w-[520px] h-[220px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'var(--lumina-accent)' }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.5) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
      )}

      <SettingsControlDeckBar
        isLivingRoom={ctrl.isLivingRoom}
        lebenswelt={ctrl.lebenswelt}
        dockMode={ctrl.dockMode}
        latestChange={ctrl.journalEntries[0] ?? null}
        recentChanges={ctrl.journalEntries}
        onSwitchDepth={ctrl.handleSwitchDepth}
        onSelectLebenswelt={ctrl.handleSelectLebenswelt}
        onChangeDockMode={ctrl.handleChangeDockMode}
        onUndoLastChange={ctrl.handleUndoLastChange}
        onJumpToCard={ctrl.handleJumpToCard}
        onClose={props.onClose}
      />

      <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <SettingsTreeTrunkNav
          activeBranch={ctrl.activeBranch}
          isLivingRoom={ctrl.isLivingRoom}
          prioritizeAccessibility={ctrl.prioritizeAccessibility}
          conferenceEnabled={ctrl.enabledModules.conference}
          connectedPeersCount={ctrl.p2pStatus.connectedPeers.length}
          branchSummaries={ctrl.branchSummaries}
          onSelectBranch={ctrl.setActiveBranch}
        />

        <SettingsBranchStage
          props={props}
          ctrl={ctrl}
          renderModelDefaultsEditor={renderModelDefaultsEditor}
          renderAppLockSection={renderAppLockSection}
        />
      </div>

      {ctrl.dockMode === 'panorama-rollo' ? (
        <div
          onPointerDown={ctrl.handleRolloPointerDown}
          onPointerMove={ctrl.handleRolloPointerMove}
          onPointerUp={ctrl.handleRolloPointerUp}
          onPointerCancel={ctrl.handleRolloPointerUp}
          title="Ziehen für mehr/weniger Weite – ganz raufziehen zum Schließen"
          className={`relative px-6 py-2 flex items-center justify-between select-none cursor-ns-resize touch-none ${
            ctrl.isLivingRoom
              ? 'border-t border-black/8 dark:border-white/10 bg-white/35 dark:bg-white/[0.025]'
              : 'border-t border-[var(--lumina-accent)]/30 bg-white/45 dark:bg-black/40'
          }`}
        >
          <span className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
            {APP_FULL_VERSION}
          </span>

          <div className="flex items-center gap-2 rounded-full px-4 py-1 bg-black/[0.05] dark:bg-white/[0.07] hover:bg-[var(--lumina-accent-soft)]/50 transition-colors">
            <div className="w-8 h-1 rounded-full bg-black/25 dark:bg-white/30" />
            <Settings className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                props.onClose();
              }}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1] hover:text-[var(--lumina-accent)]"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Raufziehen</span>
            </button>
            <div className="w-8 h-1 rounded-full bg-black/25 dark:bg-white/30" />
          </div>

          <div className="flex items-center gap-2">
            {!ctrl.isLivingRoom && (
              <HebammeWindowHelpButton windowId="settings" currentTab={ctrl.activeTab} />
            )}
            <span className="hidden sm:inline text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              {t('settings.footerVault')}
            </span>
          </div>
        </div>
      ) : (
        <div className="px-5 py-2 border-t border-black/8 dark:border-white/10 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
          <span className="font-mono">{APP_FULL_VERSION}</span>
          <span>{t('settings.footerVault')}</span>
        </div>
      )}
    </div>
  );

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          props.onClose();
        }
      }}
      className={
        isMobileViewport
          ? 'fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs'
          : ctrl.dockMode === 'panorama-rollo'
            ? 'fixed inset-0 z-50 flex items-start justify-center bg-black/22 dark:bg-black/40 backdrop-blur-[2px] px-1.5 sm:px-5'
            : 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs sm:p-4'
      }
    >
      {isMobileViewport ? (
        <SettingsCompactMobileSheet
          props={props}
          ctrl={ctrl}
          renderModelDefaultsEditor={renderModelDefaultsEditor}
          renderAppLockSection={renderAppLockSection}
        />
      ) : ctrl.dockMode === 'panorama-rollo' ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={t('settings.title')}
          style={{ height: `${ctrl.rolloHeightVh}vh` }}
          className={`w-full max-w-[1680px] flex flex-col overflow-hidden border-t-0 ${
            ctrl.isLivingRoom ? 'rounded-b-[38px]' : 'rounded-b-2xl'
          } ${
            ctrl.isDraggingRollo ? '' : 'transition-[height] duration-200 ease-out'
          } ${surfaceSoulClass}`}
        >
          {innerDeck}
        </div>
      ) : (
        <ResizableModalFrame
          storageKey="settings"
          defaultWidth={1180}
          minWidth={680}
          maxWidth={1580}
          ariaLabel={t('settings.title')}
          className={`w-full max-h-[90vh] max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-[34px] overflow-hidden ${surfaceSoulClass}`}
        >
          {innerDeck}
        </ResizableModalFrame>
      )}

      <ConfirmDialog
        isOpen={ctrl.confirmClear}
        title={t('settings.danger.confirmTitle')}
        description={
          <>
            <div>
              {t('settings.danger.confirmDescCount', { count: props.totalChatsCount ?? 0 })}
            </div>
            <div>
              {props.cloudUser
                ? t('settings.danger.confirmDescCloud')
                : t('settings.danger.confirmDescLocal')}
            </div>
          </>
        }
        requireText={t('settings.danger.confirmKeyword')}
        secondaryAction={{
          label: t('settings.danger.backupFirst'),
          onClick: props.onExportAllChats,
        }}
        confirmLabel={t('settings.danger.confirmBtn')}
        onConfirm={() => {
          props.onClearAllChats();
          ctrl.setConfirmClear(false);
        }}
        onCancel={() => ctrl.setConfirmClear(false)}
      />
    </div>
  );
};
