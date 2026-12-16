import { HebammeWindowHelpButton } from '../../modules/hebamme/HebammeWindowHelpButton';
import React from 'react';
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
import { ct } from '../../i18n/translations';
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
  getStoredP2PBoundConvId,
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  p2pSync,
  type P2PPeerLifecycleEvent,
  type P2PStatusSnapshot,
} from '../../services/p2pSync';
import {
  cycleConferenceAiVisibility,
  loadConferencePersona,
  subscribeConferencePersona,
  type ConferenceAiPersona,
} from '../../modules/conference/conferenceDirector';
import {
  loadEnabledModules,
  saveEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from '../../modules/moduleRegistry';

export interface ConferenceStatusBarProps {
  activeConversation: Conversation | null | undefined;
  enabledModules: EnabledModulesState;
  handleReconnectConference: any;
  handleStopConference: any;
  isReconnectingP2P: any;
  language: any;
  matrixelDeviceId: any;
  openSettings: any;
  p2pDisconnectedAlert: any;
  p2pStatus: P2PStatusSnapshot;
  setActiveConversationId: any;
}

export function ConferenceStatusBar({ activeConversation, enabledModules, handleReconnectConference, handleStopConference, isReconnectingP2P, language, matrixelDeviceId, openSettings, p2pDisconnectedAlert, p2pStatus, setActiveConversationId }: ConferenceStatusBarProps) {
  const [myPersona, setMyPersona] = React.useState<ConferenceAiPersona>(() => loadConferencePersona());
  const [hebammeActiveSpot, setHebammeActiveSpot] = React.useState<string | null>(null);
  React.useEffect(() => {
    const onSpot = (e: Event) => setHebammeActiveSpot((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  React.useEffect(() => subscribeConferencePersona(setMyPersona), []);
  const [peerMenuState, setPeerMenuState] = React.useState<{
    peerId: string;
    deviceId?: string;
    label: string;
  } | null>(null);
  React.useEffect(() => {
    if (!peerMenuState) return;
    const closeMenu = () => setPeerMenuState(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [peerMenuState]);
  return (
    <>
        {/* Dedicated Slim Conference Status Bar (directly below header so top bar stays roomy) */}
        {enabledModules.conference && (() => {
          const rememberedRoom =
            p2pStatus.roomCode ||
            p2pSync.getLastRoomCode() ||
            activeConversation?.conferenceRoomCode ||
            '';
          const showConferenceBar = Boolean(
            p2pStatus.roomCode ||
              p2pStatus.connectedPeers.length > 0 ||
              p2pStatus.connectionState === 'signaling' ||
              p2pStatus.connectionState === 'connecting' ||
              p2pStatus.connectionState === 'error' ||
              (p2pDisconnectedAlert && rememberedRoom)
          );
          if (!showConferenceBar) return null;

          const boundConvId = p2pStatus.boundConversationId;
          const isOtherChatBound = Boolean(
            boundConvId && activeConversation?.id !== boundConvId
          );
          const teilnehmerAnzahl = p2pStatus.connectedPeers.length + 1;
          const peerNamesWithIds = p2pStatus.connectedPeers
            .map((peer) => {
              const name = (
                peer.senderName ||
                peer.displayName ||
                ct(language, 'confPeerFallback')
              ).trim();
              return peer.senderDeviceId ? `${name} (${peer.senderDeviceId})` : name;
            })
            .join(', ');
          const hasConnectedPeers = p2pStatus.connectedPeers.length > 0;
          const isDisconnectedState =
            !hasConnectedPeers &&
            (p2pDisconnectedAlert || p2pStatus.connectionState === 'error');

          if (isOtherChatBound && boundConvId) {
            const rawTip = hasConnectedPeers
              ? ct(language, 'barPrivateActive', { count: teilnehmerAnzahl, peers: peerNamesWithIds })
              : isDisconnectedState
              ? ct(language, 'barInterrupted', { roomSuffix: rememberedRoom ? ` · ${rememberedRoom}` : '' })
              : ct(language, 'barWaiting', { room: rememberedRoom, id: matrixelDeviceId });
            const compactLabel = ct(language, 'pillActiveShort');

            return (
              <div className="relative h-0 z-40 pointer-events-none flex justify-center">
                <button
                  type="button"
                  onClick={() => setActiveConversationId(boundConvId)}
                  title={rawTip}
                  aria-label={rawTip}
                  className="pointer-events-auto -translate-y-1/2 h-6 max-w-[88vw] inline-flex items-center gap-1.5 rounded-full px-3 bg-[var(--lumina-surface)] border border-[var(--lumina-accent)]/55 text-[var(--lumina-accent-text)] text-[11px] font-medium shadow-xs transition-all hover:scale-[1.03] active:scale-95 cursor-pointer matrixel-conf-breathe"
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{compactLabel}</span>
                </button>
              </div>
            );
          }

          return (
            <div
              className={`shrink-0 border-b px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                hasConnectedPeers
                  ? 'border-emerald-500/25 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200'
                  : isDisconnectedState
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  : 'border-amber-500/25 bg-amber-500/8 text-amber-900 dark:text-amber-200'
              }`}
              data-hebamme-spot="cbar-overview"
              role="status"
            >
              <div data-hebamme-spot="cbar-status" className="flex flex-wrap items-center gap-1.5 min-w-0 rounded-lg px-1 -ml-1">
                <button
                  type="button"
                  onClick={() => {
                    if (isOtherChatBound && boundConvId) {
                      setActiveConversationId(boundConvId);
                    } else {
                      openSettings('conference');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 font-semibold text-left hover:underline min-w-0 max-w-full"
                  title={
                    isOtherChatBound
                      ? ct(language, 'barPrivateSwitchTooltip')
                      : ct(language, 'barSettingsTooltip')
                  }
                >
                  <span className="break-words leading-snug">
                    {hasConnectedPeers
                      ? `🟢 Konferenz (${teilnehmerAnzahl}):`
                      : isDisconnectedState
                      ? ct(language, 'barInterrupted', {
                          roomSuffix: rememberedRoom ? ` · ${rememberedRoom}` : '',
                        })
                      : ct(language, 'barWaiting', {
                          room: rememberedRoom,
                          id: matrixelDeviceId,
                        })}
                  </span>
                </button>

                {hasConnectedPeers &&
                  p2pStatus.connectedPeers.map((peer) => {
                    const pName = (
                      peer.senderName ||
                      peer.displayName ||
                      ct(language, 'confPeerFallback')
                    ).trim();
                    const pLabel = peer.senderDeviceId ? `${pName} (${peer.senderDeviceId})` : pName;
                    const muteKey = (peer.senderDeviceId || peer.peerId || '').trim();
                    const isPeerMuted = (p2pStatus.mutedPeerDeviceIds ?? []).includes(muteKey);
                    const isMenuOpen =
                      peerMenuState?.peerId === peer.peerId &&
                      peerMenuState?.deviceId === peer.senderDeviceId;

                    if (!p2pStatus.isRoomHost) {
                      return (
                        <span
                          key={peer.peerId}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold"
                        >
                          {isPeerMuted && <span title="KI vom Gastgeber stillgestellt">🔇</span>}
                          <span>{pLabel}</span>
                        </span>
                      );
                    }

                    return (
                      <div key={peer.peerId} className="relative inline-block">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPeerMenuState(
                              isMenuOpen
                                ? null
                                : { peerId: peer.peerId, deviceId: peer.senderDeviceId, label: pName }
                            );
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setPeerMenuState({
                              peerId: peer.peerId,
                              deviceId: peer.senderDeviceId,
                              label: pName,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-0.5 text-[11px] font-semibold cursor-pointer transition-colors"
                          title="Klicken oder Rechtsklick: Teilnehmer verwalten (KI stillstellen / aus Konferenz werfen)"
                        >
                          {isPeerMuted && <span title="KI stillgestellt">🔇</span>}
                          <span>{pLabel}</span>
                          <span className="opacity-70 text-[10px]">▾</span>
                        </button>

                        {isMenuOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute left-0 top-full mt-1.5 z-50 min-w-[235px] rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#1E2023] text-zinc-900 dark:text-zinc-100 shadow-xl py-1.5 px-1 text-xs"
                          >
                            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400 border-b border-black/8 dark:border-white/10 mb-1">
                              👑 Teilnehmer: {pName}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                p2pSync.setPeerAiMuted(peer.peerId, peer.senderDeviceId, !isPeerMuted);
                                setPeerMenuState(null);
                              }}
                              className="w-full text-left flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-black/6 dark:hover:bg-white/10 font-medium transition-colors cursor-pointer"
                            >
                              <span>{isPeerMuted ? '🔊' : '🔇'}</span>
                              <span>
                                {isPeerMuted
                                  ? `KI von ${pName} wieder freigeben`
                                  : `KI von ${pName} stillstellen`}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                p2pSync.kickPeer(peer.peerId, peer.senderDeviceId);
                                setPeerMenuState(null);
                              }}
                              className="w-full text-left flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-rose-500/12 text-rose-600 dark:text-rose-400 font-semibold transition-colors cursor-pointer mt-0.5"
                            >
                              <span>🚪</span>
                              <span>{pName} aus Konferenz werfen</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                {p2pStatus.localAiMutedByHost && !p2pStatus.isRoomHost && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-100 px-2 py-0.5 text-[11px] font-semibold"
                    title="Der Gastgeber hat deine öffentliche Raum-KI pausiert (dein privater 🔒-Modus funktioniert weiterhin)."
                  >
                    🔇 Deine Raum-KI ist stillgestellt
                  </span>
                )}
              </div>

              {(() => {
                const pickingPeers = (p2pStatus.connectedPeers ?? []).filter((peer: { isPickingMedia?: boolean }) => peer.isPickingMedia);
                const liveTransfers = (p2pStatus.activeTransfers ?? []).filter((tr: { status?: string }) => tr.status === 'streaming');
                if (pickingPeers.length === 0 && liveTransfers.length === 0) return null;
                const pickingNames = pickingPeers.map((peer: { displayName?: string }) => peer.displayName || 'Peer').join(', ');
                return (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                    {pickingPeers.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--lumina-accent-soft)] border border-[var(--lumina-accent)]/45 text-[var(--lumina-accent-soft-fg)] px-2 py-0.5 matrixel-conf-breathe">
                        📎 {ct(language, 'peerPickingMedia', { name: pickingNames })}
                      </span>
                    )}
                    {liveTransfers.map((tr: { transferId: string; direction: string; fileName: string; progress: number }) => (
                      <span key={tr.transferId} className="inline-flex items-center gap-1 rounded-full bg-[var(--lumina-accent-soft)] border border-[var(--lumina-accent)]/30 text-[var(--lumina-accent-soft-fg)] px-2 py-0.5 tabular-nums">
                        {tr.direction === 'send' ? '📤' : '📥'} {tr.fileName.slice(0, 18)} · {tr.progress}%
                      </span>
                    ))}
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-1.5 shrink-0 ml-auto">
                {(hasConnectedPeers || (hebammeActiveSpot !== null && hebammeActiveSpot.startsWith('cbar-'))) && (
                  <>
                    <button data-hebamme-spot="cbar-vis"
                      type="button"
                      onClick={() => setMyPersona(cycleConferenceAiVisibility())}
                      className={
                        'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer hover:opacity-90 ' +
                        (myPersona.visibility === 'whisper'
                          ? 'border-purple-500/50 bg-purple-500/20 text-purple-950 dark:text-purple-100 ring-1 ring-purple-500/35'
                          : myPersona.visibility === 'on_call'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-100'
                          : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-900 dark:text-emerald-100')
                      }
                      title="Klicken zum Umschalten deiner eigenen KI: Öffentlich im Raum / Privat-Assistent (nur für dich) / Nur auf Zuruf (@)"
                    >
                      <span>
                        {myPersona.visibility === 'whisper'
                          ? `🔒 ${myPersona.callsign.trim() || 'Meine KI'}: Nur für mich`
                          : myPersona.visibility === 'on_call'
                          ? `✋ ${myPersona.callsign.trim() || 'Meine KI'}: Auf @Zuruf`
                          : `🌍 ${myPersona.callsign.trim() || 'Meine KI'}: Im Raum`}
                      </span>
                    </button>
                    <button data-hebamme-spot="cbar-director"
                      type="button"
                      disabled={!p2pStatus.isRoomHost}
                      onClick={() => {
                        if (p2pStatus.isRoomHost) p2pSync.cycleAiMode();
                      }}
                      className={
                        'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ' +
                        (p2pStatus.aiMode === 'everyone'
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-100'
                          : p2pStatus.aiMode === 'paused'
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-100'
                          : 'border-black/15 dark:border-white/15 bg-black/5 dark:bg-white/10') +
                        (p2pStatus.isRoomHost ? ' hover:opacity-85 cursor-pointer' : ' opacity-85 cursor-default')
                      }
                      title={ct(language, 'confAiModeTooltip')}
                    >
                      <span>
                        {p2pStatus.aiMode === 'everyone'
                          ? '🤝 ' + ct(language, 'confAiEveryone')
                          : p2pStatus.aiMode === 'paused'
                          ? '⏸️ ' + ct(language, 'confAiPaused')
                          : '👑 ' + ct(language, 'confAiHostOnly')}
                      </span>
                    </button>
                    <button data-hebamme-spot="cbar-sync"
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent('matrixel:broadcast-room-sync', {
                            detail: { forceActiveChat: true },
                          })
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/15 bg-black/5 dark:bg-white/8 hover:bg-black/10 dark:hover:bg-white/14 px-2 py-0.5 text-[11px] font-medium transition-colors"
                      title={ct(language, 'confSyncChatTooltip')}
                    >
                      <RefreshCw className="w-3 h-3 shrink-0" />
                      <span className="hidden md:inline">{ct(language, 'confSyncChatBtn')}</span>
                    </button>
                  </>
                )}
                {!hasConnectedPeers && rememberedRoom && (
                  <button
                    type="button"
                    disabled={isReconnectingP2P}
                    onClick={() => void handleReconnectConference()}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-0.5 text-[11px] font-semibold shadow-xs disabled:opacity-65 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3 h-3 shrink-0 ${isReconnectingP2P ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isReconnectingP2P
                        ? ct(language, 'confConnectingBtn')
                        : ct(language, 'confReconnectBtn')}
                    </span>
                  </button>
                )}
                <button data-hebamme-spot="cbar-settings"
                  type="button"
                  onClick={() => openSettings('conference')}
                  className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/15 bg-black/5 dark:bg-white/8 hover:bg-black/10 dark:hover:bg-white/14 px-2 py-0.5 text-[11px] font-medium transition-colors"
                  title={ct(language, 'barSettingsTooltip')}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{ct(language, 'tabConference')}</span>
                </button>
                <button data-hebamme-spot="cbar-disconnect"
                  type="button"
                  onClick={handleStopConference}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-rose-500/30 bg-rose-500/12 hover:bg-rose-500/22 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[11px] font-semibold transition-colors"
                  title={ct(language, 'barDisconnectTooltip')}
                >
                  <span>✕ {ct(language, 'barDisconnectBtn')}</span>
                </button>
                <HebammeWindowHelpButton windowId="conference-bar" />
              </div>
            </div>
          );
        })()}
    </>
  );
}
