import type { Attachment, ChatMessage } from '../types/chat';
import { getOrCreateMatrixelDeviceId } from '../constants/avatars';
import {
  E2EE_LOCKED_PLACEHOLDER,
  hasEncryptedOrLockedPrefix,
  messageHasEncryptedOrLockedContent,
} from './chatSync';
import {
  decryptTextWithStatusAsync,
  E2EE_PREFIX,
  isE2EELockedPlaceholder,
} from './cryptoService';


export {
  P2P_ROOM_CODE_STORAGE_KEY,
  P2P_AUTOCONNECT_STORAGE_KEY,
  P2P_BOUND_CONV_ID_STORAGE_KEY,
  P2P_LAST_ACTIVE_TS_KEY,
  P2P_MAX_RECONNECT_IDLE_MS,
  getStoredP2PRoomCode,
  setStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  setP2PAutoConnectEnabled,
  getStoredP2PBoundConvId,
  setStoredP2PBoundConvId,
  touchP2PSessionActivity,
  clearP2PSessionActivity,
  isP2PSessionFreshForAutoReconnect,
  type P2PConnectionState,
  type P2PPeerInfo,
  type P2PPeerLifecycleEvent,
  type P2PTransferProgress,
  type ConferenceAiMode,
  type P2PRoomSyncEvent,
  type P2PStatusSnapshot,
  type P2PIncomingMessageEvent,
  type P2PIncomingAttachmentEvent,
  type P2PLocalProfile,
} from './p2p/p2pTypes';
export {
  registerAttachmentBlob,
  registerCompactAttachmentBlob,
  getAttachmentBlob,
  getAttachmentObjectUrl,
} from './p2p/P2PAttachmentStore';
export { generateRoomCode } from './p2p/P2PRoomCrypto';

import {
  P2P_DATA_CHANNEL_LABEL,
  P2P_CHUNK_SIZE_BYTES,
  P2P_JSON_CHUNK_CHARS,
  getStoredP2PRoomCode,
  setStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  setP2PAutoConnectEnabled,
  getStoredP2PBoundConvId,
  setStoredP2PBoundConvId,
  type P2PConnectionState,
  type P2PPeerInfo,
  type P2PPeerLifecycleEvent,
  type P2PTransferProgress,
  type ConferenceAiMode,
  type P2PRoomSyncEvent,
  type P2PStatusSnapshot,
  type P2PIncomingMessageEvent,
  type P2PIncomingAttachmentEvent,
  type P2PLocalProfile,
  type ManualHandshakeBundle,
  type SignalEnvelope,
  type WireControlPacket,
  type PeerSession,
} from './p2p/p2pTypes';
import {
  registerAttachmentBlob,
  base64ToBlob,
} from './p2p/P2PAttachmentStore';
import { P2PRoomCrypto } from './p2p/P2PRoomCrypto';
import { P2PSignalingHub } from './p2p/P2PSignalingHub';
import { P2PWireTransport } from './p2p/P2PWireTransport';
import { P2PWirePacketRouter } from './p2p/P2PWirePacketRouter';
import { P2PManualHandshake } from './p2p/P2PManualHandshake';
import { P2PWebRtcPeerManager } from './p2p/P2PWebRtcPeerManager';
import { P2POutboundMessenger } from './p2p/P2POutboundMessenger';
import { P2PLifecycleGuard } from './p2p/P2PLifecycleGuard';

// ============================================================================
// Worldwide P2P Sync Engine (WebRTC DataChannel + Global WSS/STUN + Encrypted Fallback)
// ============================================================================

export class P2PSyncEngine {
  private readonly localPeerId: string = P2PRoomCrypto.makeFixedId('mtx', 20);
  private localProfile: P2PLocalProfile = {
    displayName: 'Peer',
    senderDeviceId: getOrCreateMatrixelDeviceId(),
  };
  private roomCode: string | null = null;
  private lastKnownRoomCode: string | null = getStoredP2PRoomCode() || null;
  private boundConversationId: string | null = getStoredP2PBoundConvId() || null;
  private isRoomHost: boolean = (() => {
    try { return typeof window !== 'undefined' ? window.localStorage.getItem('matrixel_p2p_is_host_v1') !== 'false' : true; } catch { return true; }
  })();
  private aiMode: ConferenceAiMode = (() => {
    try {
      const v = typeof window !== 'undefined' ? window.localStorage.getItem('matrixel_p2p_ai_mode_v1') : null;
      return v === 'everyone' || v === 'paused' || v === 'host_only' ? v : 'host_only';
    } catch { return 'host_only'; }
  })();
  private hostDeviceId: string | null = null;
  private hostPriority: number = Date.now();
  private joinedRoomAt = Date.now();
  private roomSyncListeners = new Set<(ev: P2PRoomSyncEvent) => void>();
  private lastKnownBoundConvId: string | null = getStoredP2PBoundConvId() || null;
  private roomHash: string | null = null;
  private roomAesKey: CryptoKey | null = null;
  private connectionState: P2PConnectionState = 'disconnected';
  private lastError: string | null = null;
  private lanSignalBaseUrl = '';

  private peers = new Map<string, PeerSession>();
  private readonly wireTransport: P2PWireTransport;
  private readonly packetRouter: P2PWirePacketRouter;
  private readonly manualHandshake: P2PManualHandshake;
  private readonly peerManager: P2PWebRtcPeerManager;
  private readonly outboundMessenger: P2POutboundMessenger;
  private readonly lifecycleGuard: P2PLifecycleGuard;
  private mutedPeerDeviceIds = new Set<string>();
  private localAiMutedByHost = false;

  private helloBeaconTimer: ReturnType<typeof setInterval> | null = null;
  private readonly signalingHub: P2PSignalingHub;

  private statusListeners = new Set<(status: P2PStatusSnapshot) => void>();
  private messageListeners = new Set<(event: P2PIncomingMessageEvent) => void>();
  private attachmentListeners = new Set<(event: P2PIncomingAttachmentEvent) => void>();
  private transferListeners = new Set<(progress: P2PTransferProgress) => void>();
  private peerLifecycleListeners = new Set<(event: P2PPeerLifecycleEvent) => void>();

  constructor() {
    this.signalingHub = new P2PSignalingHub({
      getLocalPeerId: () => this.localPeerId,
      getLocalDeviceId: () => this.getLocalDeviceId(),
      getRoomHash: () => this.roomHash,
      getRoomAesKey: () => this.roomAesKey,
      getLanSignalBaseUrl: () => this.lanSignalBaseUrl,
      hasReadySessions: () => this.getReadySessions().length > 0,
      isPeerReady: (peerId) => {
        const s = this.peers.get(peerId);
        return Boolean(s && this.isSessionReady(s));
      },
      onIncomingSignal: (msg) => this.handleIncomingSignal(msg),
      onRegisterTrackerSession: async (peerId, session, pc, dc, remoteDesc, sendAnswer) => {
        this.peers.set(peerId, session);
        this.bindPeerConnectionEvents(session, false);
        if (dc) {
          this.bindDataChannelEvents(session, dc);
        }
        await pc.setRemoteDescription(new RTCSessionDescription(remoteDesc));
        if (sendAnswer) {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await this.waitForIceGatheringComplete(pc, 1500);
          if (pc.localDescription) {
            sendAnswer(pc.localDescription);
          }
        }
      },
      waitForIceGatheringComplete: (pc, timeoutMs) => this.waitForIceGatheringComplete(pc, timeoutMs),
    });
    this.wireTransport = new P2PWireTransport({
      getLocalPeerId: () => this.localPeerId,
      getLocalSenderName: () => this.getLocalSenderName(),
      getLocalSenderAvatar: () => this.getLocalSenderAvatar(),
      getRoomHash: () => this.roomHash,
      getBoundConversationId: () => this.boundConversationId,
      getPeers: () => this.peers.values(),
      sendSignal: (input) => this.sendSignal(input),
      setLastError: (err) => {
        this.lastError = err;
      },
      emitTransferProgress: (p) => this.emitTransferProgress(p),
      emitStatus: () => this.emitStatus(),
      emitAttachmentReceived: (ev) => {
        for (const listener of this.attachmentListeners) {
          try {
            listener(ev);
          } catch {
            // Ignore listener error
          }
        }
      },
    });
    this.packetRouter = new P2PWirePacketRouter(
      {
        getLocalPeerId: () => this.localPeerId,
        getLocalDeviceId: () => this.getLocalDeviceId(),
        getBoundConversationId: () => this.boundConversationId,
        setBoundConversationId: (convId) => this.setBoundConversationId(convId),
        isRoomHost: () => this.isRoomHost,
        setRoomHost: (val) => {
          this.isRoomHost = val;
        },
        getHostPriority: () => this.hostPriority,
        getHostDeviceId: () => this.hostDeviceId,
        setHostDeviceId: (id) => {
          this.hostDeviceId = id;
        },
        getAiMode: () => this.aiMode,
        setAiMode: (mode) => {
          this.aiMode = mode;
        },
        setPeerMutedKey: (key, muted) => {
          if (muted) this.mutedPeerDeviceIds.add(key);
          else this.mutedPeerDeviceIds.delete(key);
        },
        setLocalAiMutedByHost: (muted) => {
          this.localAiMutedByHost = muted;
        },
        leaveRoom: () => this.leaveRoom(),
        toPeerInfo: (session) => this.toPeerInfo(session),
        emitStatus: () => this.emitStatus(),
        schedulePeerConnectedNotice: (session) => this.schedulePeerConnectedNotice(session),
        emitRoomSync: (ev) => {
          for (const listener of this.roomSyncListeners) {
            try {
              listener(ev);
            } catch {
              // ignore
            }
          }
        },
        emitIncomingMessage: (ev) => {
          for (const listener of this.messageListeners) {
            try {
              listener(ev);
            } catch {
              // ignore
            }
          }
        },
      },
      this.wireTransport
    );
    this.manualHandshake = new P2PManualHandshake({
      getLocalPeerId: () => this.localPeerId,
      getLocalSenderName: () => this.getLocalSenderName(),
      getLocalDeviceId: () => this.getLocalDeviceId(),
      getLocalSenderAvatar: () => this.getLocalSenderAvatar(),
      setLocalProfile: (p) => this.setLocalProfile(p),
      setLastError: (err) => {
        this.lastError = err;
      },
      setConnectionState: (st) => {
        this.connectionState = st;
      },
      emitStatus: () => this.emitStatus(),
      ensureHeartbeatRunning: () => this.ensureHeartbeatRunning(),
      cleanupSession: (s) => this.cleanupSession(s),
      bindPeerConnectionEvents: (s, t) => this.bindPeerConnectionEvents(s, t),
      bindDataChannelEvents: (s, dc) => this.bindDataChannelEvents(s, dc),
      waitForIceGatheringComplete: (pc, ms) => this.waitForIceGatheringComplete(pc, ms),
      registerPeer: (id, s) => {
        this.peers.set(id, s);
      },
      getExistingPeer: (id) => this.peers.get(id),
    });
    this.peerManager = new P2PWebRtcPeerManager({
      getLocalPeerId: () => this.localPeerId,
      getLocalSenderName: () => this.getLocalSenderName(),
      getLocalDeviceId: () => this.getLocalDeviceId(),
      getLocalSenderAvatar: () => this.getLocalSenderAvatar(),
      getRoomHash: () => this.roomHash,
      getLocalSuspendGraceUntil: () => this.lifecycleGuard.getLocalSuspendGraceUntil(),
      getPeersMap: () => this.peers,
      setConnectionState: (st) => {
        this.connectionState = st;
      },
      setLastError: (err) => {
        this.lastError = err;
      },
      emitStatus: () => this.emitStatus(),
      recomputeConnectionState: () => this.recomputeConnectionState(),
      ensureHeartbeatRunning: () => this.ensureHeartbeatRunning(),
      schedulePeerConnectedNotice: (s) => this.schedulePeerConnectedNotice(s),
      handlePeerDisconnected: (s, reason, autoReconnect) =>
        this.handlePeerDisconnected(s, reason, autoReconnect),
      isSessionReady: (s) => this.isSessionReady(s),
      sendSignal: (input) => this.sendSignal(input),
      sendControlPacketToSession: (s, pkt) => this.sendControlPacketToSession(s, pkt),
      handleWireStringPacket: (s, raw) => this.handleWireStringPacket(s, raw),
      handleWireBinaryFrame: (s, buf) => this.handleWireBinaryFrame(s, buf),
      flushPendingOutboundMessages: () => this.flushPendingOutboundMessages(),
    });
    this.outboundMessenger = new P2POutboundMessenger(
      {
        getLocalDeviceId: () => this.getLocalDeviceId(),
        getLocalProfile: () => this.localProfile,
        getAiMode: () => this.aiMode,
        getHostPriority: () => this.hostPriority,
        getBoundConversationId: () => this.boundConversationId,
        getRoomCode: () => this.roomCode,
        getRoomHash: () => this.roomHash,
        handleVisibilityResumed: () => this.handleVisibilityResumed(),
      },
      this.wireTransport
    );
    this.lifecycleGuard = new P2PLifecycleGuard({
      getLocalPeerId: () => this.localPeerId,
      getLocalSenderName: () => this.getLocalSenderName(),
      getLocalDeviceId: () => this.getLocalDeviceId(),
      getLocalSenderAvatar: () => this.getLocalSenderAvatar(),
      getRoomCode: () => this.roomCode,
      getRoomHash: () => this.roomHash,
      getLastKnownRoomCode: () => this.lastKnownRoomCode,
      getPeersMap: () => this.peers,
      hasManualPendingPeer: () => this.manualHandshake.hasPending(),
      isSessionReady: (s) => this.isSessionReady(s),
      getReadySessions: () => this.getReadySessions(),
      toPeerInfo: (s) => this.toPeerInfo(s),
      setLastError: (err) => {
        this.lastError = err;
      },
      recomputeConnectionState: () => this.recomputeConnectionState(),
      cleanupSession: (s) => this.cleanupSession(s),
      ensureMqttConnected: () => this.signalingHub.ensureMqttConnected(),
      reviveClosedHttpSignaling: (h) => this.signalingHub.reviveClosedHttpSignaling(h),
      enqueueSessionSend: (s, t) => this.enqueueSessionSend(s, t),
      broadcastControlPacket: (pkt) => this.broadcastControlPacket(pkt),
      sendControlPacketToSession: (s, pkt) => this.sendControlPacketToSession(s, pkt),
      sendSignal: (input) => this.sendSignal(input),
      flushPendingOutboundMessages: () => this.flushPendingOutboundMessages(),
      reconnectRoomSilent: async () => {
        await this.reconnectRoom(undefined, { silent: true });
      },
      emitPeerLifecycle: (ev) => this.emitPeerLifecycle(ev),
    });
    this.lifecycleGuard.installGuards(() => {
      p2pSync.enterFilePickerOrBackgroundGrace(180_000, true);
    });
  }

  public enterFilePickerOrBackgroundGrace(durationMs = 180_000, pickingMedia = false): void {
    this.lifecycleGuard.enterFilePickerOrBackgroundGrace(durationMs, pickingMedia);
  }

  private handleVisibilityResumed(): Promise<void> {
    return this.lifecycleGuard.handleVisibilityResumed();
  }

  public getLocalPeerId(): string {
    return this.localPeerId;
  }

  public getLocalDeviceId(): string {
    return this.localProfile.senderDeviceId?.trim() || getOrCreateMatrixelDeviceId();
  }

  public getLastRoomCode(): string | null {
    return this.roomCode || this.lastKnownRoomCode || getStoredP2PRoomCode() || null;
  }

  public setPeerAiMuted(peerId: string, deviceId: string | undefined, muted: boolean): void {
    if (!this.isRoomHost) return;
    const key = (deviceId || peerId || '').trim();
    if (!key) return;
    if (muted) {
      this.mutedPeerDeviceIds.add(key);
    } else {
      this.mutedPeerDeviceIds.delete(key);
    }
    const packet: WireControlPacket = {
      type: 'peer-moderation',
      action: muted ? 'mute_ai' : 'unmute_ai',
      targetPeerId: peerId,
      targetDeviceId: deviceId,
      hostName: this.getLocalSenderName(),
    };
    for (const session of this.getReadySessions()) {
      void this.sendControlPacketToSession(session, packet);
    }
    this.emitStatus();
  }

  public kickPeer(peerId: string, deviceId?: string): void {
    if (!this.isRoomHost) return;
    const packet: WireControlPacket = {
      type: 'peer-moderation',
      action: 'kick',
      targetPeerId: peerId,
      targetDeviceId: deviceId,
      hostName: this.getLocalSenderName(),
    };
    const targetSessions = Array.from(this.peers.values()).filter(
      (s) => s.peerId === peerId || (deviceId && s.deviceId === deviceId)
    );
    for (const s of targetSessions) {
      void this.sendControlPacketToSession(s, packet);
    }
    setTimeout(() => {
      for (const s of targetSessions) {
        this.handlePeerDisconnected(s, 'disconnect', true);
      }
      this.recomputeConnectionState();
      this.emitStatus();
    }, 180);
  }

  public getBoundConversationId(): string | null {
    return this.boundConversationId;
  }

  public setBoundConversationId(convId: string | null): void {
    const clean = convId ? convId.trim() : '';
    this.boundConversationId = clean || null;
    if (clean) {
      this.lastKnownBoundConvId = clean;
    }
    setStoredP2PBoundConvId(clean);
    this.emitStatus();
  }

  private getLocalSenderName(): string {
    return (
      this.localProfile.senderName?.trim() ||
      this.localProfile.displayName?.trim() ||
      'Teilnehmer'
    );
  }

  private getLocalSenderAvatar(): string | undefined {
    return this.localProfile.senderAvatar ?? this.localProfile.avatar;
  }

  private toPeerInfo(session: PeerSession): P2PPeerInfo {
    const cleanName =
      session.displayName && session.displayName !== 'Peer'
        ? session.displayName
        : 'Teilnehmer';
    return {
      peerId: session.peerId,
      displayName: cleanName,
      senderName: cleanName,
      senderDeviceId: session.deviceId,
      avatar: session.avatar,
      senderAvatar: session.avatar,
      transport: session.transport,
      connectedAt: session.connectedAt,
      isPickingMedia: Boolean(session.pickingMediaUntil && session.pickingMediaUntil > Date.now()),
    };
  }

  public setLocalProfile(profile: P2PLocalProfile): void {
    const nextName =
      profile.senderName?.trim() ||
      profile.displayName?.trim() ||
      this.localProfile.displayName ||
      'Teilnehmer';
    const nextAvatar =
      profile.senderAvatar ?? profile.avatar ?? this.localProfile.avatar;
    const nextDeviceId =
      profile.senderDeviceId?.trim() ||
      this.localProfile.senderDeviceId?.trim() ||
      getOrCreateMatrixelDeviceId();
    this.localProfile = {
      displayName: nextName,
      senderName: nextName,
      senderDeviceId: nextDeviceId,
      avatar: nextAvatar,
      senderAvatar: nextAvatar,
    };
    this.broadcastControlPacket({
      type: 'peer-hello',
      peerId: this.localPeerId,
      displayName: nextName,
      senderName: nextName,
      senderDeviceId: nextDeviceId,
      avatar: nextAvatar,
      senderAvatar: nextAvatar,
    });
  }

  public setLanSignalEndpoint(baseUrl: string): void {
    this.lanSignalBaseUrl = baseUrl.trim().replace(/\/+$/, '');
  }

  public getStatus(): P2PStatusSnapshot {
    const connectedPeers: P2PPeerInfo[] = [];
    for (const session of this.peers.values()) {
      if (this.isSessionReady(session)) {
        connectedPeers.push(this.toPeerInfo(session));
      }
    }

    return {
      connectionState: this.connectionState,
      roomCode: this.roomCode,
      boundConversationId: this.boundConversationId,
      localPeerId: this.localPeerId,
      localDeviceId: this.getLocalDeviceId(),
      connectedPeers,
      activeTransfers: this.wireTransport.getActiveTransfers(),
      lastError: this.lastError,
      isRoomHost: this.isRoomHost,
      aiMode: this.aiMode,
      hostDeviceId: this.isRoomHost ? this.getLocalDeviceId() : this.hostDeviceId,
      mutedPeerDeviceIds: Array.from(this.mutedPeerDeviceIds),
      localAiMutedByHost: this.localAiMutedByHost,
    };
  }

  public subscribeStatus(listener: (status: P2PStatusSnapshot) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public onMessage(listener: (event: P2PIncomingMessageEvent) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  public onAttachmentReceived(listener: (event: P2PIncomingAttachmentEvent) => void): () => void {
    this.attachmentListeners.add(listener);
    return () => {
      this.attachmentListeners.delete(listener);
    };
  }

  public onTransferProgress(listener: (progress: P2PTransferProgress) => void): () => void {
    this.transferListeners.add(listener);
    return () => {
      this.transferListeners.delete(listener);
    };
  }

  public onPeerLifecycle(listener: (event: P2PPeerLifecycleEvent) => void): () => void {
    this.peerLifecycleListeners.add(listener);
    return () => {
      this.peerLifecycleListeners.delete(listener);
    };
  }

  public onRoomSync(listener: (event: P2PRoomSyncEvent) => void): () => void {
    this.roomSyncListeners.add(listener);
    return () => {
      this.roomSyncListeners.delete(listener);
    };
  }

  public setRoomRole(asHost: boolean): void {
    this.isRoomHost = asHost;
    if (asHost) {
      this.hostDeviceId = this.getLocalDeviceId();
      this.hostPriority = Date.now();
    }
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('matrixel_p2p_is_host_v1', String(asHost));
      }
    } catch { /* ignore */ }
    this.emitStatus();
  }

  public setAiMode(mode: ConferenceAiMode): void {
    this.aiMode = mode;
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('matrixel_p2p_ai_mode_v1', mode);
      }
    } catch { /* ignore */ }
    this.emitStatus();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('matrixel:broadcast-room-sync', { detail: { silentMetaOnly: false } }));
    }
  }

  public cycleAiMode(): ConferenceAiMode {
    const order: ConferenceAiMode[] = ['host_only', 'everyone', 'paused'];
    const next = order[(order.indexOf(this.aiMode) + 1) % order.length];
    this.setAiMode(next);
    return next;
  }

  public broadcastRoomSync(payload: {
    conversationId: string;
    conversationTitle: string;
    messages: ChatMessage[];
    forceTakeover?: boolean;
  }): Promise<void> {
    return this.outboundMessenger.broadcastRoomSync(payload);
  }

  public broadcastNotesTodoBoard(rawBoardJson?: string): Promise<void> {
    return this.outboundMessenger.broadcastNotesTodoBoard(rawBoardJson);
  }

  // --------------------------------------------------------------------------
  // Worldwide 1-Click Room Coupling (MQTT-over-WSS + /api/p2p-signal + STUN)
  // --------------------------------------------------------------------------

  public async joinRoom(
    rawRoomCode: string,
    profile?: P2PLocalProfile,
    options?: { lanSignalUrl?: string; boundConversationId?: string | null; asHost?: boolean }
  ): Promise<void> {
    const cleanDisplayCode = rawRoomCode.trim();
    const normalized = P2PRoomCrypto.normalizeRoomCode(cleanDisplayCode);
    if (!normalized || normalized.length < 2) {
      throw new Error('Bitte gib einen gültigen Raum-Code ein (z. B. Waldsee-42).');
    }

    this.disconnect({ keepStoredAutoConnect: true, silentTeardown: true });

    if (typeof options?.asHost === 'boolean') {
      this.setRoomRole(options.asHost);
    }
    if (options?.boundConversationId !== undefined) {
      const cleanConvId = options.boundConversationId ? options.boundConversationId.trim() : '';
      this.boundConversationId = cleanConvId || null;
      if (cleanConvId) {
        this.lastKnownBoundConvId = cleanConvId;
      }
      setStoredP2PBoundConvId(cleanConvId);
    }

    if (profile) {
      const nextName =
        profile.senderName?.trim() || profile.displayName?.trim() || 'Teilnehmer';
      const nextAvatar = profile.senderAvatar ?? profile.avatar;
      const nextDeviceId =
        profile.senderDeviceId?.trim() ||
        this.localProfile.senderDeviceId?.trim() ||
        getOrCreateMatrixelDeviceId();
      this.localProfile = {
        displayName: nextName,
        senderName: nextName,
        senderDeviceId: nextDeviceId,
        avatar: nextAvatar,
        senderAvatar: nextAvatar,
      };
    }
    if (options?.lanSignalUrl !== undefined) {
      this.setLanSignalEndpoint(options.lanSignalUrl);
    }

    setStoredP2PRoomCode(cleanDisplayCode);
    setP2PAutoConnectEnabled(true);

    const fullRoomHash = await P2PRoomCrypto.sha256Hex(normalized, 32);
    const aesKey = await P2PRoomCrypto.deriveRoomAesKey(normalized, fullRoomHash);

    this.roomCode = cleanDisplayCode;
    this.lastKnownRoomCode = cleanDisplayCode;
    try {
      const tabKey = `matrixel.p2p.joinedAt.${normalized}`;
      const prevTs = Number(window.sessionStorage.getItem(tabKey) || '0');
      if (prevTs > 0) {
        this.joinedRoomAt = prevTs;
      } else {
        this.joinedRoomAt = Date.now();
        window.sessionStorage.setItem(tabKey, String(this.joinedRoomAt));
      }
    } catch {
      this.joinedRoomAt = Date.now();
    }
    this.roomHash = fullRoomHash;
    this.roomAesKey = aesKey;
    this.lastError = null;
    this.connectionState = 'signaling';
    this.emitStatus();

    this.signalingHub.startAll(fullRoomHash);
    this.ensureHeartbeatRunning();

    const sendHelloBeacon = async () => {
      if (!this.roomHash || this.roomHash !== fullRoomHash) return;
      await this.sendSignal({
        roomHash: fullRoomHash,
        fromPeerId: this.localPeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        joinedRoomAt: this.joinedRoomAt,
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'hello',
        ts: Date.now(),
      });
    };

    await sendHelloBeacon();

    // Re-announce periodically so mobile/4G peers joining moments later or waking up pair immediately
    let fastTicks = 0;
    this.helloBeaconTimer = setInterval(() => {
      if (!this.roomHash || this.roomHash !== fullRoomHash) return;
      fastTicks += 1;
      const hasPeers = this.getReadySessions().length > 0;
      if (!hasPeers || fastTicks % 4 === 0) {
        void sendHelloBeacon();
      }
    }, 3500);
  }

  public async reconnectRoom(
    profile?: P2PLocalProfile,
    options?: { boundConversationId?: string | null; silent?: boolean }
  ): Promise<boolean> {
    const targetRoom = (
      this.roomCode ||
      this.lastKnownRoomCode ||
      getStoredP2PRoomCode() ||
      ''
    ).trim();
    if (!targetRoom) return false;

    if (profile) {
      this.setLocalProfile(profile);
    }

    if (options?.silent && this.roomCode && this.roomHash && this.getReadySessions().length > 0) {
      this.signalingHub.ensureMqttConnected();
      await this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'hello',
        ts: Date.now(),
      });
      return true;
    }

    const effectiveBoundConvId =
      options?.boundConversationId !== undefined
        ? options.boundConversationId
        : this.boundConversationId ||
          this.lastKnownBoundConvId ||
          getStoredP2PBoundConvId() ||
          null;

    await this.joinRoom(targetRoom, profile, {
      boundConversationId: effectiveBoundConvId,
    });
    return true;
  }

  public leaveRoom(): void {
    setP2PAutoConnectEnabled(false);
    this.disconnect({ keepStoredAutoConnect: false });
  }

  public disconnect(opts?: { keepStoredAutoConnect?: boolean; silentTeardown?: boolean }): void {
    if (!opts?.keepStoredAutoConnect) {
      setP2PAutoConnectEnabled(false);
      this.boundConversationId = null;
      setStoredP2PBoundConvId('');
    }

    const previouslyConnectedPeers: P2PPeerInfo[] = [];
    for (const session of this.peers.values()) {
      if (session.notifiedConnected && !opts?.silentTeardown) {
        previouslyConnectedPeers.push(this.toPeerInfo(session));
      }
      session.notifiedConnected = false;
    }

    if (this.roomHash && !opts?.silentTeardown) {
      void this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'bye',
        ts: Date.now(),
      });
    }

    if (this.helloBeaconTimer) {
      clearInterval(this.helloBeaconTimer);
      this.helloBeaconTimer = null;
    }

    this.lifecycleGuard.stopHeartbeat();


    this.signalingHub.stopAll();

    this.manualHandshake.clearPending();

    for (const session of this.peers.values()) {
      this.cleanupSession(session);
    }
    this.peers.clear();
    this.wireTransport.clearAll();
    this.mutedPeerDeviceIds.clear();
    this.localAiMutedByHost = false;

    this.roomCode = null;
    this.roomHash = null;
    this.roomAesKey = null;
    this.connectionState = 'disconnected';
    this.emitStatus();

    for (const peer of previouslyConnectedPeers) {
      this.emitPeerLifecycle({
        kind: 'disconnected',
        peer,
        reason: 'disconnect',
      });
    }
  }

  // --------------------------------------------------------------------------
  // Serverless Copy-Paste Manual Handshake (Zero Signaling Server Required)
  // --------------------------------------------------------------------------

  public createManualOffer(profile?: P2PLocalProfile): Promise<string> {
    return this.manualHandshake.createManualOffer(profile);
  }

  public acceptManualOffer(offerCode: string, profile?: P2PLocalProfile): Promise<string> {
    return this.manualHandshake.acceptManualOffer(offerCode, profile);
  }

  public completeManualHandshake(answerCode: string): Promise<void> {
    return this.manualHandshake.completeManualHandshake(answerCode);
  }

  // --------------------------------------------------------------------------
  // Real-Time Chat Messages & 32 KB Chunked Binary Streaming (Single-Chat Isolated!)
  // --------------------------------------------------------------------------

  public sendChatMessage(
    message: ChatMessage,
    meta?: { conversationId?: string; conversationTitle?: string }
  ): Promise<void> {
    return this.outboundMessenger.sendChatMessage(message, meta);
  }

  private flushPendingOutboundMessages(): Promise<void> {
    return this.outboundMessenger.flushPendingOutboundMessages();
  }

  public sendFile(
    file: File | Blob,
    options?: {
      viewOnly?: boolean;
      conversationId?: string;
      messageId?: string;
      attachmentId?: string;
      fileName?: string;
      mimeType?: string;
    }
  ): Promise<Attachment> {
    return this.outboundMessenger.sendFile(file, options);
  }

  // --------------------------------------------------------------------------
  // Worldwide & Local Signaling Transports
  // --------------------------------------------------------------------------

  private sendSignal(input: Omit<SignalEnvelope, 'msgId'> & { msgId?: string }): Promise<void> {
    return this.signalingHub.sendSignal(input);
  }

  private handleIncomingSignal(msg: SignalEnvelope): Promise<void> {
    return this.peerManager.handleIncomingSignal(msg);
  }

  private schedulePeerConnectedNotice(session: PeerSession): void {
    this.lifecycleGuard.schedulePeerConnectedNotice(session);
  }

  private handlePeerDisconnected(
    session: PeerSession,
    reason: P2PPeerLifecycleEvent['reason'],
    isError = false
  ): void {
    this.lifecycleGuard.handlePeerDisconnected(session, reason, isError);
  }

  private ensureHeartbeatRunning(): void {
    this.lifecycleGuard.ensureHeartbeatRunning();
  }

  // --------------------------------------------------------------------------
  // WebRTC PeerConnection & DataChannel Wiring
  // --------------------------------------------------------------------------

  private bindPeerConnectionEvents(session: PeerSession, trickleSignal: boolean): void {
    this.peerManager.bindPeerConnectionEvents(session, trickleSignal);
  }

  private bindDataChannelEvents(session: PeerSession, dc: RTCDataChannel): void {
    this.peerManager.bindDataChannelEvents(session, dc);
  }

  private waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
    return this.peerManager.waitForIceGatheringComplete(pc, timeoutMs);
  }

  private handleWireStringPacket(session: PeerSession, rawJson: string): void {
    this.packetRouter.handleWireStringPacket(session, rawJson);
  }

  private handleWireBinaryFrame(session: PeerSession, buffer: ArrayBuffer): Promise<void> {
    return this.wireTransport.handleWireBinaryFrame(session, buffer);
  }

  private isSessionReady(session: PeerSession): boolean {
    return this.wireTransport.isSessionReady(session);
  }

  private getReadySessions(): PeerSession[] {
    return this.wireTransport.getReadySessions();
  }

  private enqueueSessionSend(session: PeerSession, task: () => Promise<void>): Promise<void> {
    return this.wireTransport.enqueueSessionSend(session, task);
  }

  private broadcastControlPacket(packet: WireControlPacket): void {
    this.wireTransport.broadcastControlPacket(packet);
  }

  private sendControlPacketToSession(session: PeerSession, packet: WireControlPacket): Promise<void> {
    return this.wireTransport.sendControlPacketToSession(session, packet);
  }

  private cleanupSession(session: PeerSession): void {
    this.peerManager.cleanupSession(session);
  }

  private recomputeConnectionState(): void {
    const readyCount = this.getReadySessions().length;
    if (readyCount > 0) {
      this.connectionState = 'connected';
    } else if (this.peers.size > 0) {
      this.connectionState = 'connecting';
    } else if (this.lastError && !this.roomCode) {
      this.connectionState = 'error';
    } else if (this.roomCode) {
      this.connectionState = 'signaling';
    } else {
      this.connectionState = 'disconnected';
    }
    this.emitStatus();
  }

  private emitStatus(): void {
    const snapshot = this.getStatus();
    for (const listener of this.statusListeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore listener error
      }
    }
  }

  private emitTransferProgress(progress: P2PTransferProgress): void {
    for (const listener of this.transferListeners) {
      try {
        listener(progress);
      } catch {
        // Ignore listener error
      }
    }
  }

  private emitPeerLifecycle(event: P2PPeerLifecycleEvent): void {
    for (const listener of this.peerLifecycleListeners) {
      try {
        listener(event);
      } catch {
        // Ignore listener error
      }
    }
  }
}

export const p2pSync = new P2PSyncEngine();

