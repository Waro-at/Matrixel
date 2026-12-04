import React, { useEffect, useRef } from 'react';
import { onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { ct } from '../i18n/translations';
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
} from '../types/chat';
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
} from '../firebase';
import {
  hasEncryptedOrLockedPrefix,
  hydrateE2EEPersistentStorage,
  isE2EEActive,
  isE2EELockedPlaceholder,
  reDecryptConversationsInMemory,
  subscribeE2EEConfigChange,
} from '../services/cryptoService';
import {
  buildSupabaseRoomCloudUser,
  getCurrentSupabaseUser,
  getSupabaseClient,
  getSupabaseRoomId,
  hydrateSupabasePersistentStorage,
  isSupabaseConfigured,
  loadSupabaseServerConfig,
  mapSupabaseUserToCloudUser,
  setSupabaseRoomId,
  signOutFromSupabase,
  subscribeSupabaseConfigChange,
} from '../supabase';
import {
  clearP2PSessionActivity,
  getStoredP2PBoundConvId,
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  isP2PSessionFreshForAutoReconnect,
  p2pSync,
  touchP2PSessionActivity,
  type P2PPeerLifecycleEvent,
  type P2PStatusSnapshot,
} from '../services/p2pSync';
import {
  adjustMemoryForDeletedMessage,
  analyzeArchiveRecallDemand,
  buildMemoryPayload,
  classifyThinkingRoute,
  compressMemoryChunk,
  createDefaultMemory,
  ensureMessageIndices,
  formatResolvedThinkingShort,
  formatThinkingModeLabel,
  getNextChunkToCompress,
  getUncompressedMessages,
  hasGlobalMemoryContent,
  loadGlobalMemory,
  mapTierToThinkingDepth,
  recalcLastCompressedIndex,
  saveGlobalMemory,
  subscribeGlobalMemoryChange,
  truncateMemoryAfterIndex,
  type GlobalCrossChatMemory,
} from '../services/memoryService';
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
} from '../constants/avatars';
import type { DeviceChatConfig, DraftChatConfig } from '../app/appConfigHelpers';

export interface UseConferenceP2PEngineParams {
  activeConversation: Conversation | null;
  activeConversationIdRef: React.RefObject<string | null>;
  activeProfile: EngineProfile;
  activeThinkingMode: ThinkingMode;
  cloudUser: CloudUser | null;
  conversationsRef: React.MutableRefObject<Conversation[]>;
  draftCategory: string | undefined;
  draftMemory: ConversationMemory;
  languageRef: React.MutableRefObject<import('../i18n/translations').LanguageCode>;
  matrixelDeviceId: string;
  migratedUidsRef: React.RefObject<Set<string>>;
  openSettings: (tab?: 'engines' | 'behavior' | 'data' | 'conference') => void;
  p2pStatus: P2PStatusSnapshot;
  rawSupabaseUser: CloudUser | null;
  setActiveConversationId: React.Dispatch<React.SetStateAction<string | null>>;
  setCloudSyncError: React.Dispatch<React.SetStateAction<string | null>>;
  setCloudSyncStatus: React.Dispatch<React.SetStateAction<'idle' | 'syncing' | 'synced' | 'paused' | 'error'>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setFirebaseAuthEmailVerified: React.Dispatch<React.SetStateAction<boolean>>;
  setIsReconnectingP2P: React.Dispatch<React.SetStateAction<boolean>>;
  setLatestP2PNotice: React.Dispatch<React.SetStateAction<{
    id: string;
    text: string;
    kind: 'connected' | 'disconnected';
  } | null>>;
  setP2pDisconnectedAlert: React.Dispatch<React.SetStateAction<boolean>>;
  setP2pStatus: React.Dispatch<React.SetStateAction<P2PStatusSnapshot>>;
  setRawFirebaseUser: React.Dispatch<React.SetStateAction<FirebaseUser | null>>;
  setRawSupabaseUser: React.Dispatch<React.SetStateAction<CloudUser | null>>;
  setSupabaseRoomIdState: React.Dispatch<React.SetStateAction<string>>;
  syncProvider: SyncProvider;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
  userProfile: LocalUserProfile;
  userProfileRef: React.RefObject<LocalUserProfile>;
}

export function useConferenceP2PEngine({
  activeConversation,
  activeConversationIdRef,
  activeProfile,
  activeThinkingMode,
  cloudUser,
  conversationsRef,
  draftCategory,
  draftMemory,
  languageRef,
  matrixelDeviceId,
  migratedUidsRef,
  openSettings,
  p2pStatus,
  rawSupabaseUser,
  setActiveConversationId,
  setCloudSyncError,
  setCloudSyncStatus,
  setConversations,
  setFirebaseAuthEmailVerified,
  setIsReconnectingP2P,
  setLatestP2PNotice,
  setP2pDisconnectedAlert,
  setP2pStatus,
  setRawFirebaseUser,
  setRawSupabaseUser,
  setSupabaseRoomIdState,
  syncProvider,
  t,
  userProfile,
  userProfileRef,
}: UseConferenceP2PEngineParams) {
  // Keep local profile + Matrixel device ID (MX-XXXX) synced with P2P engine
  useEffect(() => {
    p2pSync.setLocalProfile({
      displayName: userProfile.userName,
      senderName: userProfile.userName,
      senderDeviceId: matrixelDeviceId,
      avatar: userProfile.userAvatar,
      senderAvatar: userProfile.userAvatar,
    });
  }, [userProfile.userName, userProfile.userAvatar, matrixelDeviceId]);

  useEffect(() => {
    const keepAliveTimer = window.setInterval(() => {
      const st = p2pSync.getStatus();
      if (st.roomCode || st.connectedPeers.length > 0 || st.connectionState === 'connecting' || st.connectionState === 'signaling') {
        touchP2PSessionActivity();
      }
    }, 30_000);
    return () => window.clearInterval(keepAliveTimer);
  }, []);

  useEffect(() => {
    return p2pSync.subscribeStatus((snapshot) => {
      setP2pStatus(snapshot);
      if (snapshot.roomCode || snapshot.connectedPeers.length > 0) touchP2PSessionActivity();
      if (snapshot.connectedPeers.length > 0) setP2pDisconnectedAlert(false);
    });
  }, []);

  const autoReconnectAttemptedRef = useRef<string | null>(null);

  useEffect(() => {
    const storedRoom = (getStoredP2PRoomCode() || '').trim();
    const storedBoundId = getStoredP2PBoundConvId();
    if (!storedRoom || !storedBoundId) return;
    if (!isP2PAutoConnectEnabled()) return;
    if (p2pSync.getStatus().connectionState !== 'disconnected') return;
    if (!isP2PSessionFreshForAutoReconnect()) {
      clearP2PSessionActivity();
      p2pSync.disconnect();
      return;
    }
    const savedRoom = storedRoom;
    const savedBoundConvId = storedBoundId;
    if (!conversationsRef.current.some((c) => c.id === savedBoundConvId)) return;

    const attemptKey = `${savedRoom}::${savedBoundConvId}`;
    if (autoReconnectAttemptedRef.current === attemptKey) return;
    autoReconnectAttemptedRef.current = attemptKey;

    void p2pSync
      .joinRoom(
        savedRoom,
        {
          displayName: userProfileRef.current.userName,
          senderName: userProfileRef.current.userName,
          senderDeviceId: matrixelDeviceId,
          avatar: userProfileRef.current.userAvatar,
          senderAvatar: userProfileRef.current.userAvatar,
        },
        { boundConversationId: savedBoundConvId }
      )
      .catch(() => {
        autoReconnectAttemptedRef.current = null;
      });
  }, [matrixelDeviceId, activeConversation?.id, activeConversation?.conferenceRoomCode]);

  const handleStartConferenceForActiveChat = async (rawRoomCode: string, asHost = true): Promise<void> => {
    touchP2PSessionActivity();
    const cleanRoom = rawRoomCode.trim();
    const now = Date.now();
    let targetConvId = activeConversationIdRef.current;
    const existingActive = targetConvId
      ? conversationsRef.current.find((c) => c.id === targetConvId)
      : undefined;

    if (!asHost) {
      setP2pDisconnectedAlert(false);
      await p2pSync.joinRoom(
        cleanRoom,
        {
          displayName: userProfileRef.current.userName,
          senderName: userProfileRef.current.userName,
          senderDeviceId: matrixelDeviceId,
          avatar: userProfileRef.current.userAvatar,
          senderAvatar: userProfileRef.current.userAvatar,
        },
        { boundConversationId: null, asHost: false }
      );
      return;
    }

    if (!existingActive) {
      const newConvId = `chat-${now}`;
      targetConvId = newConvId;
      const confTitle = cleanRoom ? `Konferenz • ${cleanRoom}` : 'Konferenz-Chat';
      const newConv: Conversation = {
        id: newConvId,
        title: confTitle,
        updatedAt: now,
        messages: [],
        profileId: activeProfile.id,
        modelOverride: activeProfile.selectedModel,
        temperatureOverride: activeProfile.temperature,
        numCtxOverride: activeProfile.numCtx,
        thinkingMode: activeThinkingMode,
        memory: createDefaultMemory(draftMemory),
        category: draftCategory,
        messageCount: 0,
        conferenceRoomCode: cleanRoom,
      };
      conversationsRef.current = [newConv, ...conversationsRef.current];
      setConversations((prev) => [newConv, ...prev]);
      activeConversationIdRef.current = newConvId;
      setActiveConversationId(newConvId);
    } else {
      const markBound = (list: Conversation[]): Conversation[] =>
        list.map((c) =>
          c.id === existingActive.id
            ? { ...c, conferenceRoomCode: cleanRoom }
            : c.conferenceRoomCode
            ? { ...c, conferenceRoomCode: undefined }
            : c
        );
      conversationsRef.current = markBound(conversationsRef.current);
      setConversations((prev) => markBound(prev));
    }

    setP2pDisconnectedAlert(false);
    await p2pSync.joinRoom(
      cleanRoom,
      {
        displayName: userProfileRef.current.userName,
        senderName: userProfileRef.current.userName,
        senderDeviceId: matrixelDeviceId,
        avatar: userProfileRef.current.userAvatar,
        senderAvatar: userProfileRef.current.userAvatar,
      },
      { boundConversationId: targetConvId, asHost: true }
    );
  };

  const handleStopConference = () => {
    p2pSync.leaveRoom();
    setP2pDisconnectedAlert(false);
    setIsReconnectingP2P(false);
    setLatestP2PNotice(null);
    const clearRoomTag = (list: Conversation[]): Conversation[] =>
      list.map((c) => (c.conferenceRoomCode ? { ...c, conferenceRoomCode: undefined } : c));
    conversationsRef.current = clearRoomTag(conversationsRef.current);
    setConversations((prev) => clearRoomTag(prev));
  };

  const handleReconnectConference = async (): Promise<void> => {
    const candidateRoom = (
      p2pStatus.roomCode ||
      p2pSync.getLastRoomCode() ||
      activeConversation?.conferenceRoomCode ||
      getStoredP2PRoomCode() ||
      ''
    ).trim();

    if (!candidateRoom) {
      openSettings('conference');
      return;
    }

    setIsReconnectingP2P(true);
    setP2pDisconnectedAlert(false);
    try {
      const boundId =
        p2pSync.getBoundConversationId() ||
        getStoredP2PBoundConvId() ||
        activeConversationIdRef.current;
      await p2pSync.reconnectRoom(
        {
          displayName: userProfileRef.current.userName,
          senderName: userProfileRef.current.userName,
          senderDeviceId: matrixelDeviceId,
          avatar: userProfileRef.current.userAvatar,
          senderAvatar: userProfileRef.current.userAvatar,
        },
        { boundConversationId: boundId }
      );
    } catch {
      // Status listener handles error reporting if signaling fails
    } finally {
      window.setTimeout(() => {
        setIsReconnectingP2P(false);
      }, 650);
    }
  };

  // Visible P2P Connect / Disconnect System Notices + Single-Chat Isolated Messages & Attachments
  useEffect(() => {
    const unsubLifecycle = p2pSync.onPeerLifecycle((ev: P2PPeerLifecycleEvent) => {
      const freshStatus = p2pSync.getStatus();
      setP2pStatus(freshStatus);

      if (ev.kind === 'connected') {
        setP2pDisconnectedAlert(false);
      } else if (freshStatus.connectedPeers.length === 0) {
        setP2pDisconnectedAlert(true);
      }

      const currentLang = languageRef.current;
      const rawPeerName = (ev.peer?.senderName || ev.peer?.displayName || '').trim();
      const peerName =
        rawPeerName && rawPeerName !== 'Peer'
          ? rawPeerName
          : ct(currentLang, 'confPeerFallback');
      const peerLabel = ev.peer?.senderDeviceId
        ? `${peerName} (${ev.peer.senderDeviceId})`
        : peerName;
      const noticeText =
        ev.kind === 'connected'
          ? ct(currentLang, 'noticePeerConnected', { peer: peerLabel })
          : ct(currentLang, 'noticePeerDisconnected', { peer: peerLabel });

      const nowTs = Date.now();
      const noticeId = `n-p2p-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
      setLatestP2PNotice({ id: noticeId, text: noticeText, kind: ev.kind });

      // BESUCHSZIMMER-PRINZIP: System-Meldung NUR in den gebundenen Konferenz-Chat einfügen!
      let targetConvId = p2pSync.getBoundConversationId();
      if (!targetConvId && activeConversationIdRef.current) {
        targetConvId = activeConversationIdRef.current;
        if (ev.kind === 'connected') {
          p2pSync.setBoundConversationId(targetConvId);
        }
      }
      if (!targetConvId) return;
      const targetExists = conversationsRef.current.some((c) => c.id === targetConvId);
      if (!targetExists) return;

      const noticeMsg: ChatMessage = {
        id: noticeId,
        role: 'assistant',
        type: 'system_notice',
        content: noticeText,
        senderName: peerName,
        senderDeviceId: ev.peer?.senderDeviceId,
        senderAvatar: ev.peer?.senderAvatar || ev.peer?.avatar,
        createdAt: nowTs,
      };

      const appendNotice = (list: Conversation[]): Conversation[] =>
        list.map((c) => {
          if (c.id !== targetConvId) return c;
          const prevMsgs = c.messages ?? [];
          const recentNotices = prevMsgs.slice(-8);
          let alreadyNotified = false;
          for (let i = recentNotices.length - 1; i >= 0; i--) {
            const m = recentNotices[i];
            if (m.type !== 'system_notice') continue;
            if (m.senderDeviceId && ev.peer?.senderDeviceId && m.senderDeviceId === ev.peer.senderDeviceId) {
              if (m.content === noticeText && nowTs - m.createdAt < 90_000) {
                alreadyNotified = true;
              }
              break;
            } else if (m.content === noticeText && nowTs - m.createdAt < 90_000) {
              alreadyNotified = true;
              break;
            }
          }
          if (alreadyNotified) {
            return c;
          }
          return {
            ...c,
            updatedAt: Math.max(c.updatedAt, nowTs),
            messages: [...prevMsgs, noticeMsg],
          };
        });

      conversationsRef.current = appendNotice(conversationsRef.current);
      setConversations((prev) => appendNotice(prev));

      // Automatische Konferenz-Spiegelung vom Gastgeber an neu verbundene Geräte!
      if (ev.kind === 'connected' && p2pSync.getStatus().isRoomHost) {
        window.setTimeout(() => {
          const hostConvId = p2pSync.getBoundConversationId() || activeConversationIdRef.current;
          const hostConv = hostConvId
            ? conversationsRef.current.find((c) => c.id === hostConvId)
            : undefined;
          if (hostConv) {
            void p2pSync.broadcastRoomSync({
              conversationId: hostConv.id,
              conversationTitle: hostConv.title,
              messages: (hostConv.messages ?? []).filter((m) => !m.isPrivateWhisper),
            });
          }
        }, 220);
      }
    });

    const unsubMsg = p2pSync.onMessage(
      ({ message, conversationTitle, rawEncryptedTitle, peer }) => {
        if (!message || typeof message !== 'object') return;

        const peerName =
          (peer?.senderName || peer?.displayName || '').trim() || 'Teilnehmer';
        const peerAvatar = peer?.senderAvatar || peer?.avatar;
        const peerDeviceId = peer?.senderDeviceId;

        const isAssistant = message.role === 'assistant';
        let rawIncomingBody = message.content ?? '';
        if (isAssistant && !isE2EELockedPlaceholder(rawIncomingBody)) {
          rawIncomingBody = stripLeadingAssistantPrefixes(rawIncomingBody);
          if (rawIncomingBody.includes('<think>')) {
            const opens = (rawIncomingBody.match(/<think>/gi) ?? []).length;
            const closes = (rawIncomingBody.match(/<\/think>/gi) ?? []).length;
            if (opens > closes) {
              rawIncomingBody = `${rawIncomingBody}\n</think>`;
            }
          }
        }
        const sanitizedContent = rawIncomingBody;

        const assistantProviderMeta = isAssistant
          ? getProviderDisplayMeta(
              message.modelProvider,
              message.modelLabel || message.modelName || message.senderName
            )
          : null;

        const normalizedMsg: ChatMessage = {
          ...message,
          content: sanitizedContent,
          senderName: isAssistant
            ? message.senderName ||
              (assistantProviderMeta ? `Matrixel • ${assistantProviderMeta.label}` : 'Matrixel')
            : message.senderName || peerName,
          senderDeviceId: message.senderDeviceId || peerDeviceId,
          senderAvatar: isAssistant
            ? message.senderAvatar || MATRIXEL_LOGO_PATH
            : message.senderAvatar || peerAvatar,
          modelProvider: isAssistant
            ? message.modelProvider ||
              (assistantProviderMeta && assistantProviderMeta.label !== 'KI'
                ? assistantProviderMeta.label.toLowerCase()
                : undefined)
            : message.modelProvider,
          modelName: message.modelName || message.modelLabel,
          attachments: (message.attachments ?? [])
            .filter((att): att is Attachment => Boolean(att && typeof att === 'object'))
            .map((att) => ({
              ...att,
              mimeType: att.mimeType || 'application/octet-stream',
              dataBase64: att.dataBase64 ?? '',
              viewOnly: Boolean(att.viewOnly),
            })),
        };
        if (normalizedMsg.attachments && normalizedMsg.attachments.length === 0) {
          normalizedMsg.attachments = undefined;
        }

        const hasImg = Boolean(
          (normalizedMsg.attachments ?? []).some((a) => Boolean(a?.mimeType?.startsWith('image/')))
        );
        const hasDoc = Boolean(
          (normalizedMsg.attachments ?? []).some((a) => Boolean(a && !a?.mimeType?.startsWith('image/')))
        );

        // BESUCHSZIMMER-PRINZIP: Strikte Einzel-Chat-Isolation!
        // Ignoriere fremde conversationIds und schreibe ausschließlich in den einen Konferenz-Chat.
        let targetConvId = p2pSync.getBoundConversationId();
        if (!targetConvId) {
          targetConvId = activeConversationIdRef.current || `p2p-conf-${Date.now()}`;
          p2pSync.setBoundConversationId(targetConvId);
        }

        const nowTs = Date.now();
        const existsInRef = conversationsRef.current.some((c) => c.id === targetConvId);

        if (existsInRef) {
          if (
            activeConversationIdRef.current !== targetConvId &&
            p2pSync.getBoundConversationId() === targetConvId
          ) {
            activeConversationIdRef.current = targetConvId;
            setActiveConversationId(targetConvId);
          }
          const applyUpdate = (list: Conversation[]): Conversation[] =>
            list.map((c) => {
              if (c.id !== targetConvId) return c;
              const prevMsgs = c.messages ?? [];
              const existingIdx = prevMsgs.findIndex((m) => m.id === normalizedMsg.id);
              const nextMsgs =
                existingIdx >= 0
                  ? prevMsgs.map((m, idx) => {
                      if (idx !== existingIdx) return m;
                      // Überschreib-Schutz: bereits entschlüsselten Text niemals durch gesperrten Platzhalter überschreiben
                      if (
                        !hasEncryptedOrLockedPrefix(m.content) &&
                        isE2EELockedPlaceholder(normalizedMsg.content)
                      ) {
                        return m;
                      }
                      return { ...m, ...normalizedMsg };
                    })
                  : [...prevMsgs, normalizedMsg];
              const shouldApplyIncomingTitle =
                (!c.title || prevMsgs.length === 0) && Boolean(conversationTitle);
              return {
                ...c,
                title: shouldApplyIncomingTitle ? conversationTitle! : c.title,
                _rawEncryptedTitle: shouldApplyIncomingTitle
                  ? rawEncryptedTitle
                  : c._rawEncryptedTitle,
                updatedAt: Math.max(c.updatedAt, nowTs),
                messageCount: Math.max(c.messageCount ?? 0, nextMsgs.length),
                hasImages: c.hasImages || hasImg || undefined,
                hasDocuments: c.hasDocuments || hasDoc || undefined,
                conferenceRoomCode: c.conferenceRoomCode || p2pSync.getStatus().roomCode || undefined,
                messages: nextMsgs,
              };
            });

          conversationsRef.current = applyUpdate(conversationsRef.current);
          setConversations((prev) => applyUpdate(prev));
        } else {
          const fallbackTitle =
            conversationTitle ||
            `Konferenz • ${peerName}${
              p2pSync.getStatus().roomCode ? ` (${p2pSync.getStatus().roomCode})` : ''
            }`;
          const newConv: Conversation = {
            id: targetConvId,
            title: fallbackTitle,
            _rawEncryptedTitle: rawEncryptedTitle,
            updatedAt: nowTs,
            messages: [normalizedMsg],
            profileId: 'none',
            modelOverride: 'none',
            temperatureOverride: 0.7,
            numCtxOverride: 0,
            messageCount: 1,
            hasImages: hasImg || undefined,
            hasDocuments: hasDoc || undefined,
            conferenceRoomCode: p2pSync.getStatus().roomCode || undefined,
          };
          p2pSync.setBoundConversationId(targetConvId);
          conversationsRef.current = [
            newConv,
            ...conversationsRef.current.filter((c) => c.id !== targetConvId),
          ];
          setConversations((prev) => [
            newConv,
            ...prev.filter((c) => c.id !== targetConvId),
          ]);
          activeConversationIdRef.current = targetConvId;
          setActiveConversationId(targetConvId);
        }

        // KI-Regisseur: Gastgeber-KI antwortet NIEMALS auf fremde KI-Nachrichten (role !== 'user'), sondern nur auf echte Teilnehmer!
        const snap = p2pSync.getStatus();
        if (
          snap.isRoomHost &&
          !isAssistant &&
          normalizedMsg.role === 'user' &&
          normalizedMsg.type !== 'system_notice'
        ) {
          const mentionsAi = /(?:^|\s)@[a-zA-Z0-9äöüÄÖÜß_-]{2,32}\b/i.test(normalizedMsg.content || '');
          if (snap.aiMode === 'everyone' || mentionsAi) {
            window.setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('matrixel:host-ai-reply', {
                  detail: { conversationId: targetConvId, triggerMessageId: normalizedMsg.id },
                })
              );
            }, 160);
          }
        }
      }
    );

    const unsubRoomSync = p2pSync.onRoomSync((syncEv) => {
      const nowTs = Date.now();
      const targetId = syncEv.conversationId;
      const exists = conversationsRef.current.some((c) => c.id === targetId);
      if (exists) {
        const mergeSynced = (list: Conversation[]): Conversation[] =>
          list.map((c) => {
            if (c.id !== targetId) return c;
            const byId = new Map<string, ChatMessage>();
            for (const m of c.messages ?? []) byId.set(m.id, m);
            for (const inc of syncEv.messages ?? []) {
              const prevM = byId.get(inc.id);
              if (!prevM) {
                byId.set(inc.id, inc);
              } else if (!isE2EELockedPlaceholder(inc.content)) {
                byId.set(inc.id, {
                  ...prevM,
                  ...inc,
                  attachments: (prevM.attachments && prevM.attachments.some((a) => (a.dataBase64 || '').length > 0))
                    ? prevM.attachments
                    : (inc.attachments ?? prevM.attachments),
                });
              }
            }
            const sorted = Array.from(byId.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
            return {
              ...c,
              title: syncEv.conversationTitle || c.title,
              updatedAt: Math.max(c.updatedAt, nowTs),
              messageCount: Math.max(c.messageCount ?? 0, sorted.length),
              conferenceRoomCode: p2pSync.getStatus().roomCode || c.conferenceRoomCode,
              messages: sorted,
            };
          });
        conversationsRef.current = mergeSynced(conversationsRef.current);
        setConversations((prev) => mergeSynced(prev));
      } else {
        const syncedConv: Conversation = {
          id: targetId,
          title: syncEv.conversationTitle || 'Konferenz-Chat',
          updatedAt: nowTs,
          messages: syncEv.messages ?? [],
          profileId: 'none',
          modelOverride: 'none',
          temperatureOverride: 0.7,
          numCtxOverride: 0,
          messageCount: (syncEv.messages ?? []).length,
          conferenceRoomCode: p2pSync.getStatus().roomCode || undefined,
        };
        conversationsRef.current = [syncedConv, ...conversationsRef.current];
        setConversations((prev) => [syncedConv, ...prev.filter((c) => c.id !== targetId)]);
      }
      activeConversationIdRef.current = targetId;
      setActiveConversationId(targetId);
    });

    const handleManualBroadcastSync = (ev: Event) => {
      const custom = ev as CustomEvent<{ forceActiveChat?: boolean }>;
      const forceActive = Boolean(custom.detail?.forceActiveChat);
      const convId = forceActive
        ? activeConversationIdRef.current || p2pSync.getBoundConversationId()
        : p2pSync.getBoundConversationId() || activeConversationIdRef.current;
      if (!convId) return;
      const conv = conversationsRef.current.find((c) => c.id === convId);
      if (!conv) return;
      if (forceActive) {
        p2pSync.setRoomRole(true);
        p2pSync.setBoundConversationId(conv.id);
      }
      if (!p2pSync.getStatus().isRoomHost && !forceActive) return;
      void p2pSync.broadcastRoomSync({
        conversationId: conv.id,
        conversationTitle: conv.title,
        messages: conv.messages ?? [],
        forceTakeover: forceActive,
      });
    };
    window.addEventListener('matrixel:broadcast-room-sync', handleManualBroadcastSync);
    const handleKickedFromConf = (ev: Event) => {
      const hostName = (ev as CustomEvent<{ hostName?: string }>).detail?.hostName || 'Gastgeber';
      setP2pDisconnectedAlert(false);
      setIsReconnectingP2P(false);
      setLatestP2PNotice({
        id: `kicked-${Date.now()}`,
        text: `🚪 Du wurdest von ${hostName} aus der Konferenz entfernt.`,
        kind: 'disconnected',
      });
    };
    window.addEventListener('matrixel:kicked-from-conference', handleKickedFromConf);

    const unsubAtt = p2pSync.onAttachmentReceived(({ attachment, messageId }) => {
      if (!attachment || !attachment.id) return;
      const boundConvId = p2pSync.getBoundConversationId();
      if (!boundConvId) return;
      const safeMime = attachment.mimeType || 'application/octet-stream';
      const patchConversations = (list: Conversation[]): Conversation[] =>
        list.map((conv) => {
          if (conv.id !== boundConvId) return conv;
          let changed = false;
          const nextMessages = (conv.messages ?? []).map((msg) => {
            if (messageId && msg.id !== messageId) return msg;
            const existingAtts = msg?.attachments ?? [];
            if (existingAtts.length === 0) return msg;
            const hasTarget = existingAtts.some((a) => a?.id === attachment.id);
            if (!hasTarget) return msg;
            changed = true;
            return {
              ...msg,
              attachments: existingAtts.map((a) =>
                a?.id === attachment.id
                  ? {
                      ...a,
                      ...attachment,
                      mimeType: safeMime,
                      dataBase64: attachment.dataBase64 ?? a.dataBase64 ?? '',
                      viewOnly: Boolean(attachment.viewOnly ?? a.viewOnly),
                    }
                  : a
              ),
            };
          });
          if (!changed) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            hasImages: conv.hasImages || safeMime.startsWith('image/') || undefined,
            hasDocuments: conv.hasDocuments || !safeMime.startsWith('image/') || undefined,
            messages: nextMessages,
          };
        });

      conversationsRef.current = patchConversations(conversationsRef.current);
      setConversations((prev) => patchConversations(prev));
    });

    return () => {
      unsubLifecycle();
      unsubMsg();
      unsubRoomSync();
      unsubAtt();
      window.removeEventListener('matrixel:broadcast-room-sync', handleManualBroadcastSync);
      window.removeEventListener('matrixel:kicked-from-conference', handleKickedFromConf);
    };
  }, []);

  const handleSignInGoogle = async (): Promise<boolean> => {
    if (syncProvider === 'supabase') {
      openSettings('data');
      return false;
    }
    try {
      setCloudSyncError(null);
      await signInWithGoogle();
      return true;
    } catch (err: unknown) {
      if (err instanceof GoogleSignInError) {
        if (!err.userCancelled) {
          setCloudSyncStatus('error');
          setCloudSyncError(err.message);
        }
        return false;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setCloudSyncStatus('error');
        setCloudSyncError(msg || t('modal.app.googleSignInFailed'));
      }
      return false;
    }
  };

  const handleRefreshEmailVerification = async (): Promise<boolean> => {
    if (syncProvider === 'supabase') {
      const user = await getCurrentSupabaseUser();
      setRawSupabaseUser(user);
      return Boolean(user?.emailVerified);
    }
    const res = await refreshCurrentUserAuth();
    setRawFirebaseUser(res.user);
    setFirebaseAuthEmailVerified(res.emailVerified);
    return res.emailVerified;
  };

  const handleResendEmailVerification = async (): Promise<void> => {
    if (syncProvider === 'supabase') {
      const client = getSupabaseClient();
      const email = rawSupabaseUser?.email;
      if (client && email) {
        await client.auth.resend({ type: 'signup', email });
      }
      return;
    }
    await resendVerificationEmail();
  };

  const handleSignOutGoogle = async () => {
    try {
      migratedUidsRef.current.clear();
      if (syncProvider === 'supabase') {
        await signOutFromSupabase();
        setRawSupabaseUser(null);
        if (cloudUser?.provider === 'supabase-room') {
          setSupabaseRoomId('');
          setSupabaseRoomIdState('');
        }
      } else {
        await signOutFromCloud();
        setRawFirebaseUser(null);
        setFirebaseAuthEmailVerified(false);
      }
    } catch {
      // Ignore signout error
    }
  };


  return {
    handleStartConferenceForActiveChat,
    handleStopConference,
    handleReconnectConference,
    handleSignInGoogle,
    handleRefreshEmailVerification,
    handleResendEmailVerification,
    handleSignOutGoogle,
  };
}
