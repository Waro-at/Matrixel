import React from 'react';
import { Cpu, DownloadCloud, Shield, Sparkles, Terminal, Wifi } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import { BarrierefreiheitStage } from './BarrierefreiheitStage';
import { BenutzerUndRaeumeStage } from './BenutzerUndRaeumeStage';
import { MeinKontoUndSchluesselStage } from './MeinKontoUndSchluesselStage';
import { MeinKiTeamStage } from './orchester/MeinKiTeamStage';
import { SettingsAppearanceAndVoiceStage } from './SettingsAppearanceAndVoiceStage';
import { SettingsConferenceTab } from './SettingsConferenceTab';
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
      {ctrl.activeBranch === 'intelligence' && (
        <MeinKiTeamStage
          props={props}
          ctrl={ctrl}
          renderModelDefaultsEditor={renderModelDefaultsEditor}
        />
      )}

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

      {/* A11Y: Barrierefreiheit & Tigerenten-Assistenz */}
      {ctrl.activeBranch === 'accessibility' && <BarrierefreiheitStage />}
    </div>
  );
};
