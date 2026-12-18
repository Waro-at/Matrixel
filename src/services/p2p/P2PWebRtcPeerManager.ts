// Matrixel P2P Sync — OOP WebRTC-Peer-Manager (Signal-Handling, Offer/Answer, ICE, DataChannel & Relay-Fallback)
import { logFlightEvent } from '../../utils/flightRecorder';
import {
  BUFFERED_LOW_THRESHOLD,
  DEFAULT_ICE_SERVERS,
  P2P_DATA_CHANNEL_LABEL,
  type P2PConnectionState,
  type PeerSession,
  type SignalEnvelope,
  type WireControlPacket,
} from './p2pTypes';
import { base64ToUint8 } from './P2PAttachmentStore';

export interface P2PWebRtcPeerManagerHost {
  getLocalPeerId(): string;
  getLocalSenderName(): string;
  getLocalDeviceId(): string;
  getLocalSenderAvatar(): string | undefined;
  getRoomHash(): string | null;
  getLocalSuspendGraceUntil(): number;
  getPeersMap(): Map<string, PeerSession>;
  setConnectionState(state: P2PConnectionState): void;
  setLastError(err: string | null): void;
  emitStatus(): void;
  recomputeConnectionState(): void;
  ensureHeartbeatRunning(): void;
  schedulePeerConnectedNotice(session: PeerSession): void;
  handlePeerDisconnected(
    session: PeerSession,
    reason: 'bye' | 'close' | 'error' | 'timeout' | 'disconnect',
    autoReconnect: boolean
  ): void;
  isSessionReady(session: PeerSession): boolean;
  sendSignal(input: Omit<SignalEnvelope, 'msgId'> & { msgId?: string }): Promise<void>;
  sendControlPacketToSession(session: PeerSession, packet: WireControlPacket): Promise<void>;
  handleWireStringPacket(session: PeerSession, rawJson: string): void;
  handleWireBinaryFrame(session: PeerSession, buffer: ArrayBuffer): Promise<void>;
  flushPendingOutboundMessages(): Promise<void>;
}

export class P2PWebRtcPeerManager {
  private readonly host: P2PWebRtcPeerManagerHost;

  constructor(host: P2PWebRtcPeerManagerHost) {
    this.host = host;
  }

  private createPeerSession(
    peerId: string,
    displayName: string,
    transport: 'webrtc' | 'encrypted-relay',
    pc: RTCPeerConnection | null,
    dc: RTCDataChannel | null,
    avatar?: string,
    deviceId?: string
  ): PeerSession {
    const now = Date.now();
    return {
      peerId,
      displayName: displayName || 'Peer',
      deviceId,
      avatar,
      pc,
      dc,
      transport,
      connectedAt: now,
      lastSeenAt: now,
      pendingIce: [],
      fallbackTimer: null,
      sendQueue: Promise.resolve(),
    };
  }

  private localSignalMeta() {
    return {
      fromPeerId: this.host.getLocalPeerId(),
      displayName: this.host.getLocalSenderName(),
      senderName: this.host.getLocalSenderName(),
      senderDeviceId: this.host.getLocalDeviceId(),
      avatar: this.host.getLocalSenderAvatar(),
      senderAvatar: this.host.getLocalSenderAvatar(),
    };
  }

  private sendPeerHello(session: PeerSession): void {
    const m = this.localSignalMeta();
    void this.host.sendControlPacketToSession(session, {
      type: 'peer-hello',
      peerId: m.fromPeerId,
      displayName: m.displayName,
      senderName: m.senderName,
      senderDeviceId: m.senderDeviceId,
      avatar: m.avatar,
      senderAvatar: m.senderAvatar,
    });
  }

  public async handleIncomingSignal(msg: SignalEnvelope): Promise<void> {
    const roomHash = this.host.getRoomHash();
    if (!roomHash || msg.roomHash !== roomHash) return;

    const peers = this.host.getPeersMap();
    const remoteName = msg.senderName || msg.displayName;
    const remoteDeviceId = msg.senderDeviceId;
    const remoteAvatar = msg.senderAvatar ?? msg.avatar;

    if (msg.kind === 'bye') {
      const existing = peers.get(msg.fromPeerId);
      if (existing) {
        if (remoteName) existing.displayName = remoteName;
        if (remoteDeviceId) existing.deviceId = remoteDeviceId;
        if (remoteAvatar) existing.avatar = remoteAvatar;
        this.host.handlePeerDisconnected(existing, 'bye', false);
      }
      return;
    }

    const tracked = peers.get(msg.fromPeerId);
    if (tracked) {
      tracked.lastSeenAt = Date.now();
      if (remoteDeviceId && !tracked.deviceId) {
        tracked.deviceId = remoteDeviceId;
      }
    }

    if (msg.kind === 'relay-frame') {
      const session = this.ensureEncryptedRelaySession(
        msg.fromPeerId,
        remoteName,
        remoteAvatar,
        remoteDeviceId
      );
      session.lastSeenAt = Date.now();
      if (msg.frameData) {
        this.host.handleWireStringPacket(session, msg.frameData);
      } else if (msg.frameBinaryBase64) {
        const bytes = base64ToUint8(msg.frameBinaryBase64);
        await this.host.handleWireBinaryFrame(session, bytes.buffer as ArrayBuffer);
      }
      return;
    }

    if (msg.kind === 'hello') {
      const existing = peers.get(msg.fromPeerId);
      if (
        existing &&
        (this.host.isSessionReady(existing) || existing.pc?.signalingState === 'have-local-offer')
      ) {
        if (remoteDeviceId && !existing.deviceId) {
          existing.deviceId = remoteDeviceId;
          this.host.emitStatus();
        }
        return;
      }

      if (this.host.getLocalPeerId() > msg.fromPeerId) {
        await this.initiateWebRtcOfferToPeer(
          msg.fromPeerId,
          remoteName,
          remoteAvatar,
          remoteDeviceId
        );
      } else if (!existing) {
        await this.host.sendSignal({
          roomHash,
          ...this.localSignalMeta(),
          toPeerId: msg.fromPeerId,
          kind: 'hello',
          ts: Date.now(),
        });
      }
      return;
    }

    if (msg.kind === 'offer' && msg.sdp) {
      await this.acceptSignaledOffer(msg);
      return;
    }

    if (msg.kind === 'answer' && msg.sdp) {
      const session = peers.get(msg.fromPeerId);
      if (!session?.pc) return;
      session.displayName = remoteName || session.displayName;
      session.deviceId = remoteDeviceId || session.deviceId;
      session.avatar = remoteAvatar ?? session.avatar;
      session.lastSeenAt = Date.now();
      if (session.pc.signalingState === 'have-local-offer') {
        await session.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        await this.flushPendingIce(session);
      }
      return;
    }

    if (msg.kind === 'ice' && msg.candidate) {
      const session = peers.get(msg.fromPeerId);
      if (!session?.pc) return;
      if (session.pc.remoteDescription && session.pc.remoteDescription.type) {
        try {
          await session.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch {
          // Ignore benign late ICE candidate error
        }
      } else {
        session.pendingIce.push(msg.candidate);
      }
    }
  }

  public async initiateWebRtcOfferToPeer(
    remotePeerId: string,
    remoteName: string,
    remoteAvatar?: string,
    remoteDeviceId?: string
  ): Promise<void> {
    const roomHash = this.host.getRoomHash();
    if (!roomHash) return;
    if (typeof RTCPeerConnection === 'undefined') {
      this.ensureEncryptedRelaySession(remotePeerId, remoteName, remoteAvatar, remoteDeviceId);
      return;
    }

    const peers = this.host.getPeersMap();
    const existing = peers.get(remotePeerId);
    if (existing) {
      if (this.host.isSessionReady(existing)) return;
      this.cleanupSession(existing);
      peers.delete(remotePeerId);
    }

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const dc = pc.createDataChannel(P2P_DATA_CHANNEL_LABEL, { ordered: true });
    const session = this.createPeerSession(remotePeerId, remoteName, 'webrtc', pc, dc, remoteAvatar, remoteDeviceId);

    peers.set(remotePeerId, session);
    this.host.setConnectionState('connecting');
    this.host.emitStatus();

    this.bindPeerConnectionEvents(session, true);
    this.bindDataChannelEvents(session, dc);
    this.armEncryptedRelayFallback(session);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const currentRoomHash = this.host.getRoomHash();
    if (pc.localDescription && currentRoomHash) {
      await this.host.sendSignal({
        roomHash: currentRoomHash,
        ...this.localSignalMeta(),
        toPeerId: remotePeerId,
        kind: 'offer',
        sdp: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp,
        },
        ts: Date.now(),
      });
    }
  }

  public async acceptSignaledOffer(msg: SignalEnvelope): Promise<void> {
    const roomHash = this.host.getRoomHash();
    if (!roomHash || !msg.sdp) return;
    const remoteName = msg.senderName || msg.displayName;
    const remoteDeviceId = msg.senderDeviceId;
    const remoteAvatar = msg.senderAvatar ?? msg.avatar;
    if (typeof RTCPeerConnection === 'undefined') {
      this.ensureEncryptedRelaySession(msg.fromPeerId, remoteName, remoteAvatar, remoteDeviceId);
      return;
    }

    const peers = this.host.getPeersMap();
    const existing = peers.get(msg.fromPeerId);
    if (existing) {
      this.cleanupSession(existing);
      peers.delete(msg.fromPeerId);
    }
    if (msg.senderDeviceId) {
      for (const [oldId, oldSess] of peers.entries()) {
        if (oldId !== msg.fromPeerId && oldSess.deviceId === msg.senderDeviceId) {
          this.cleanupSession(oldSess);
          peers.delete(oldId);
        }
      }
    }

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const session = this.createPeerSession(msg.fromPeerId, remoteName, 'webrtc', pc, null, remoteAvatar, remoteDeviceId);

    peers.set(msg.fromPeerId, session);
    this.host.setConnectionState('connecting');
    this.host.emitStatus();

    this.bindPeerConnectionEvents(session, true);
    pc.ondatachannel = (ev) => {
      session.dc = ev.channel;
      this.bindDataChannelEvents(session, ev.channel);
    };
    this.armEncryptedRelayFallback(session);

    await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    await this.flushPendingIce(session);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    const currentRoomHash = this.host.getRoomHash();
    if (pc.localDescription && currentRoomHash) {
      await this.host.sendSignal({
        roomHash: currentRoomHash,
        ...this.localSignalMeta(),
        toPeerId: msg.fromPeerId,
        kind: 'answer',
        sdp: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp,
        },
        ts: Date.now(),
      });
    }
  }

  public armEncryptedRelayFallback(session: PeerSession): void {
    if (session.fallbackTimer) {
      clearTimeout(session.fallbackTimer);
    }
    session.fallbackTimer = setTimeout(() => {
      session.fallbackTimer = null;
      if (
        this.host.isSessionReady(session) ||
        session.everOpenedWebRtc ||
        session.notifiedConnected ||
        !this.host.getRoomHash()
      ) {
        return;
      }
      session.transport = 'encrypted-relay';
      session.connectedAt = Date.now();
      session.lastSeenAt = Date.now();
      this.host.ensureHeartbeatRunning();
      this.host.recomputeConnectionState();
      this.host.schedulePeerConnectedNotice(session);
      this.sendPeerHello(session);
    }, 5500);
  }

  public ensureEncryptedRelaySession(
    peerId: string,
    displayName: string,
    avatar?: string,
    deviceId?: string
  ): PeerSession {
    const peers = this.host.getPeersMap();
    let session = peers.get(peerId);
    if (!session) {
      session = this.createPeerSession(peerId, displayName, 'encrypted-relay', null, null, avatar, deviceId);
      peers.set(peerId, session);
    } else {
      if (displayName) session.displayName = displayName;
      if (deviceId) session.deviceId = deviceId;
      if (avatar) session.avatar = avatar;
      if (!session.dc || session.dc.readyState !== 'open') {
        session.transport = 'encrypted-relay';
      }
    }
    this.host.ensureHeartbeatRunning();
    this.host.recomputeConnectionState();
    this.host.schedulePeerConnectedNotice(session);
    return session;
  }

  public bindPeerConnectionEvents(session: PeerSession, trickleSignal: boolean): void {
    const pc = session.pc;
    if (!pc) return;

    pc.onicecandidate = (ev) => {
      const roomHash = this.host.getRoomHash();
      if (!trickleSignal || !ev.candidate || !roomHash) return;
      void this.host.sendSignal({
        roomHash,
        ...this.localSignalMeta(),
        toPeerId: session.peerId,
        kind: 'ice',
        candidate: ev.candidate.toJSON(),
        ts: Date.now(),
      });
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      const roomHash = this.host.getRoomHash();
      if (state === 'connected') {
        if (session.disconnectRecoveryTimer) {
          clearTimeout(session.disconnectRecoveryTimer);
          session.disconnectRecoveryTimer = null;
        }
        session.lastSeenAt = Date.now();
        this.host.recomputeConnectionState();
        return;
      }

      if (state === 'failed') {
        if (session.disconnectRecoveryTimer) {
          clearTimeout(session.disconnectRecoveryTimer);
          session.disconnectRecoveryTimer = null;
        }
        if (roomHash) {
          if (!session.everOpenedWebRtc && !session.notifiedConnected) {
            session.transport = 'encrypted-relay';
            session.lastSeenAt = Date.now();
            this.host.ensureHeartbeatRunning();
            this.host.recomputeConnectionState();
            this.host.schedulePeerConnectedNotice(session);
            return;
          }
          if (
            Date.now() < this.host.getLocalSuspendGraceUntil() ||
            Date.now() < (session.graceUntil ?? 0)
          ) {
            session.transport = 'encrypted-relay';
            session.lastSeenAt = Date.now();
            this.host.recomputeConnectionState();
            return;
          }
        }
        this.host.handlePeerDisconnected(session, 'error', true);
      } else if (state === 'disconnected') {
        if (roomHash) {
          void this.host.sendSignal({
            roomHash,
            ...this.localSignalMeta(),
            toPeerId: session.peerId,
            kind: 'hello',
            ts: Date.now(),
          });
        }
        if (!session.disconnectRecoveryTimer) {
          session.disconnectRecoveryTimer = setTimeout(() => {
            session.disconnectRecoveryTimer = null;
            if (!this.host.getPeersMap().has(session.peerId)) return;
            if (this.host.isSessionReady(session)) return;
            const now = Date.now();
            const curHash = this.host.getRoomHash();
            if (
              now < this.host.getLocalSuspendGraceUntil() ||
              now < (session.graceUntil ?? 0)
            ) {
              if (curHash) {
                session.transport = 'encrypted-relay';
                session.lastSeenAt = now;
                this.host.recomputeConnectionState();
              }
              return;
            }
            if (session.everOpenedWebRtc || session.notifiedConnected || !curHash) {
              this.host.handlePeerDisconnected(session, 'disconnect', true);
            }
          }, 14_000);
        }
      } else if (state === 'closed') {
        if (session.disconnectRecoveryTimer) {
          clearTimeout(session.disconnectRecoveryTimer);
          session.disconnectRecoveryTimer = null;
        }
        if (session.everOpenedWebRtc || session.notifiedConnected || !roomHash) {
          this.host.handlePeerDisconnected(session, 'close', false);
        }
      }
    };
  }

  public bindDataChannelEvents(session: PeerSession, dc: RTCDataChannel): void {
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = BUFFERED_LOW_THRESHOLD;

    dc.onopen = () => {
      if (session.fallbackTimer) {
        clearTimeout(session.fallbackTimer);
        session.fallbackTimer = null;
      }
      if (session.disconnectRecoveryTimer) {
        clearTimeout(session.disconnectRecoveryTimer);
        session.disconnectRecoveryTimer = null;
      }
      session.transport = 'webrtc';
      session.everOpenedWebRtc = true;
      session.connectedAt = Date.now();
      session.lastSeenAt = Date.now();
      this.host.setLastError(null);
      this.host.ensureHeartbeatRunning();
      this.host.recomputeConnectionState();
      this.host.schedulePeerConnectedNotice(session);
      void this.host.flushPendingOutboundMessages();

      this.sendPeerHello(session);
    };

    dc.onclose = () => {
      const roomHash = this.host.getRoomHash();
      const inGrace =
        Date.now() < this.host.getLocalSuspendGraceUntil() ||
        Date.now() < (session.graceUntil ?? 0);
      if (
        (!session.everOpenedWebRtc && !session.notifiedConnected && roomHash) ||
        (inGrace && roomHash)
      ) {
        session.transport = 'encrypted-relay';
        session.lastSeenAt = Date.now();
        this.host.recomputeConnectionState();
      } else {
        this.host.handlePeerDisconnected(session, 'close', false);
      }
    };

    dc.onerror = () => {
      const roomHash = this.host.getRoomHash();
      const inGrace =
        Date.now() < this.host.getLocalSuspendGraceUntil() ||
        Date.now() < (session.graceUntil ?? 0);
      if (inGrace && roomHash) {
        logFlightEvent(
          'P2P',
          `dc.onerror during grace peer=${session.displayName} -> kept alive via relay`
        );
        session.transport = 'encrypted-relay';
        session.lastSeenAt = Date.now();
        this.host.recomputeConnectionState();
        return;
      }
      if (session.everOpenedWebRtc || session.notifiedConnected) {
        this.host.handlePeerDisconnected(session, 'error', true);
      } else {
        this.host.recomputeConnectionState();
      }
    };

    dc.onmessage = (ev) => {
      session.lastSeenAt = Date.now();
      if (typeof ev.data === 'string') {
        this.host.handleWireStringPacket(session, ev.data);
      } else if (ev.data instanceof ArrayBuffer) {
        void this.host.handleWireBinaryFrame(session, ev.data);
      } else if (ev.data instanceof Blob) {
        void ev.data.arrayBuffer().then((buf) => this.host.handleWireBinaryFrame(session, buf));
      }
    };
  }

  public async flushPendingIce(session: PeerSession): Promise<void> {
    if (!session.pc || session.pendingIce.length === 0) return;
    const queued = session.pendingIce.splice(0, session.pendingIce.length);
    for (const cand of queued) {
      try {
        await session.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidate
      }
    }
  }

  public waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
    if (pc.iceGatheringState === 'complete') {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      }, timeoutMs);

      const onState = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          pc.removeEventListener('icegatheringstatechange', onState);
          resolve();
        }
      };

      pc.addEventListener('icegatheringstatechange', onState);
    });
  }

  public cleanupSession(session: PeerSession): void {
    if (session.fallbackTimer) {
      clearTimeout(session.fallbackTimer);
      session.fallbackTimer = null;
    }
    if (session.disconnectRecoveryTimer) {
      clearTimeout(session.disconnectRecoveryTimer);
      session.disconnectRecoveryTimer = null;
    }
    if (session.helloAnnounceTimer) {
      clearTimeout(session.helloAnnounceTimer);
      session.helloAnnounceTimer = null;
    }
    if (session.dc) {
      try {
        session.dc.onopen = null;
        session.dc.onclose = null;
        session.dc.onerror = null;
        session.dc.onmessage = null;
        session.dc.close();
      } catch {
        // Ignore close error
      }
      session.dc = null;
    }
    if (session.pc) {
      try {
        session.pc.onicecandidate = null;
        session.pc.onconnectionstatechange = null;
        session.pc.ondatachannel = null;
        session.pc.close();
      } catch {
        // Ignore close error
      }
      session.pc = null;
    }
  }
}
