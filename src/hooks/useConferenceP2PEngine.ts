import React, { useEffect } from 'react';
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
  getStoredP2PBoundConvId,
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  p2pSync,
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
    return p2pSync.subscribeStatus((snapshot) => {
      setP2pStatus(snapshot);
      if (snapshot.connectedPeers.length > 0) {
        setP2pDisconnectedAlert(false);
      }
    });
  }, []);

  // Auto-reconnect saved single-chat conference if still bound to an existing local conversation
  useEffect(() => {
    const savedRoom = getStoredP2PRoomCode();
    const savedBoundConvId = getStoredP2PBoundConvId();
    if (
      savedRoom &&
      savedBoundConvId &&
      isP2PAutoConnectEnabled() &&
      p2pSync.getStatus().connectionState === 'disconnected' &&
      conversationsRef.current.some((c) => c.id === savedBoundConvId)
    ) {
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
          // User can manually reconnect via Conference tab
        });
    }
  }, [matrixelDeviceId]);

  const handleStartConferenceForActiveChat = async (rawRoomCode: string): Promise<void> => {
    const cleanRoom = rawRoomCode.trim();
    const now = Date.now();
    let targetConvId = activeConversationIdRef.current;
    const existingActive = targetConvId
      ? conversationsRef.current.find((c) => c.id === targetConvId)
      : undefined;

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
      { boundConversationId: targetConvId }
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
          const lastMsg = prevMsgs[prevMsgs.length - 1];
          if (
            lastMsg &&
            lastMsg.type === 'system_notice' &&
            lastMsg.content === noticeText &&
            nowTs - lastMsg.createdAt < 1500
          ) {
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
    });

    const unsubMsg = p2pSync.onMessage(
      ({ message, conversationTitle, rawEncryptedTitle, peer }) => {
        if (!message || typeof message !== 'object') return;

        const peerName =
          (peer?.senderName || peer?.displayName || '').trim() || 'Teilnehmer';
        const peerAvatar = peer?.senderAvatar || peer?.avatar;
        const peerDeviceId = peer?.senderDeviceId;

        const isAssistant = message.role === 'assistant';
        const sanitizedContent =
          isAssistant && !isE2EELockedPlaceholder(message.content ?? '')
            ? stripLeadingAssistantPrefixes(message.content ?? '')
            : (message.content ?? '');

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
          senderDeviceId: isAssistant
            ? undefined
            : message.senderDeviceId || peerDeviceId,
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
          if (!activeConversationIdRef.current) {
            setActiveConversationId(targetConvId);
          }
        }
      }
    );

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
      unsubAtt();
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
