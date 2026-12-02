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

          return (
            <div
              className={`shrink-0 border-b px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                hasConnectedPeers
                  ? 'border-emerald-500/25 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200'
                  : isDisconnectedState
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  : 'border-amber-500/25 bg-amber-500/8 text-amber-900 dark:text-amber-200'
              }`}
              role="status"
            >
              <button
                type="button"
                onClick={() => {
                  if (isOtherChatBound && boundConvId) {
                    setActiveConversationId(boundConvId);
                  } else {
                    openSettings('conference');
                  }
                }}
                className="inline-flex items-center gap-1.5 font-semibold text-left hover:underline min-w-0"
                title={
                  isOtherChatBound
                    ? ct(language, 'barPrivateSwitchTooltip')
                    : ct(language, 'barSettingsTooltip')
                }
              >
                <span className="truncate">
                  {hasConnectedPeers
                    ? isOtherChatBound
                      ? ct(language, 'barPrivateActive', {
                          count: teilnehmerAnzahl,
                          peers: peerNamesWithIds,
                        })
                      : ct(language, 'barActive', {
                          count: teilnehmerAnzahl,
                          peers: peerNamesWithIds,
                        })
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

              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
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
                <button
                  type="button"
                  onClick={() => openSettings('conference')}
                  className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/15 bg-black/5 dark:bg-white/8 hover:bg-black/10 dark:hover:bg-white/14 px-2 py-0.5 text-[11px] font-medium transition-colors"
                  title={ct(language, 'barSettingsTooltip')}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{ct(language, 'tabConference')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStopConference}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-rose-500/30 bg-rose-500/12 hover:bg-rose-500/22 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[11px] font-semibold transition-colors"
                  title={ct(language, 'barDisconnectTooltip')}
                >
                  <span>✕ {ct(language, 'barDisconnectBtn')}</span>
                </button>
              </div>
            </div>
          );
        })()}
    </>
  );
}
