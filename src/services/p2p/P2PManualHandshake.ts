// Matrixel P2P Sync — OOP Manueller Offer/Answer-Handshake (Copy-Paste Fallback)
import { getCurrentAppLanguage, translateKey } from '../../i18n/translations';
import {
  DEFAULT_ICE_SERVERS,
  P2P_DATA_CHANNEL_LABEL,
  type P2PConnectionState,
  type P2PLocalProfile,
  type PeerSession,
} from './p2pTypes';
import { P2PRoomCrypto } from './P2PRoomCrypto';

const p2pT = (key: string) => translateKey(getCurrentAppLanguage(), key);

export interface P2PManualHandshakeHost {
  getLocalPeerId(): string;
  getLocalSenderName(): string;
  getLocalDeviceId(): string;
  getLocalSenderAvatar(): string | undefined;
  setLocalProfile(profile: P2PLocalProfile): void;
  setLastError(err: string | null): void;
  setConnectionState(state: P2PConnectionState): void;
  emitStatus(): void;
  ensureHeartbeatRunning(): void;
  cleanupSession(session: PeerSession): void;
  bindPeerConnectionEvents(session: PeerSession, trickleSignal: boolean): void;
  bindDataChannelEvents(session: PeerSession, dc: RTCDataChannel): void;
  waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs: number): Promise<void>;
  registerPeer(peerId: string, session: PeerSession): void;
  getExistingPeer(peerId: string): PeerSession | undefined;
}

export class P2PManualHandshake {
  private readonly host: P2PManualHandshakeHost;
  private manualPendingPeer: PeerSession | null = null;

  constructor(host: P2PManualHandshakeHost) {
    this.host = host;
  }

  public hasPending(): boolean {
    return this.manualPendingPeer !== null;
  }

  public clearPending(): void {
    if (this.manualPendingPeer) {
      this.host.cleanupSession(this.manualPendingPeer);
      this.manualPendingPeer = null;
    }
  }

  public async createManualOffer(profile?: P2PLocalProfile): Promise<string> {
    if (profile) {
      this.host.setLocalProfile(profile);
    }
    this.clearPending();

    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error(p2pT('p2p.error.webrtcUnsupported'));
    }

    this.host.setLastError(null);
    this.host.setConnectionState('signaling');
    this.host.emitStatus();
    this.host.ensureHeartbeatRunning();

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const dc = pc.createDataChannel(P2P_DATA_CHANNEL_LABEL, { ordered: true });
    const placeholderId = `manual-${Date.now().toString(36)}`;

    const session: PeerSession = {
      peerId: placeholderId,
      displayName: 'Peer',
      pc,
      dc,
      transport: 'webrtc',
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      pendingIce: [],
      fallbackTimer: null,
      sendQueue: Promise.resolve(),
    };

    this.host.bindPeerConnectionEvents(session, false);
    this.host.bindDataChannelEvents(session, dc);
    this.manualPendingPeer = session;

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.host.waitForIceGatheringComplete(pc, 2500);

    const localDesc = pc.localDescription;
    if (!localDesc) {
      throw new Error(p2pT('p2p.error.localOfferFailed'));
    }

    return P2PRoomCrypto.encodeHandshakeToken({
      v: 1,
      kind: 'offer',
      peerId: this.host.getLocalPeerId(),
      displayName: this.host.getLocalSenderName(),
      senderName: this.host.getLocalSenderName(),
      senderDeviceId: this.host.getLocalDeviceId(),
      avatar: this.host.getLocalSenderAvatar(),
      senderAvatar: this.host.getLocalSenderAvatar(),
      sdp: {
        type: localDesc.type,
        sdp: localDesc.sdp,
      },
    });
  }

  public async acceptManualOffer(
    offerCode: string,
    profile?: P2PLocalProfile
  ): Promise<string> {
    if (profile) {
      this.host.setLocalProfile(profile);
    }
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error(p2pT('p2p.error.webrtcUnsupported'));
    }

    const bundle = P2PRoomCrypto.decodeHandshakeToken(offerCode);
    if (bundle.kind !== 'offer') {
      throw new Error(p2pT('p2p.error.invalidOfferCode'));
    }

    this.host.setLastError(null);
    this.host.setConnectionState('connecting');
    this.host.emitStatus();
    this.host.ensureHeartbeatRunning();

    const existing = this.host.getExistingPeer(bundle.peerId);
    if (existing) {
      this.host.cleanupSession(existing);
    }

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const session: PeerSession = {
      peerId: bundle.peerId,
      displayName: bundle.senderName || bundle.displayName || 'Peer',
      deviceId: bundle.senderDeviceId,
      avatar: bundle.senderAvatar ?? bundle.avatar,
      pc,
      dc: null,
      transport: 'webrtc',
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      pendingIce: [],
      fallbackTimer: null,
      sendQueue: Promise.resolve(),
    };
    this.host.registerPeer(bundle.peerId, session);
    this.host.bindPeerConnectionEvents(session, false);

    await pc.setRemoteDescription(new RTCSessionDescription(bundle.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.host.waitForIceGatheringComplete(pc, 2500);

    const localDesc = pc.localDescription;
    if (!localDesc) {
      throw new Error(p2pT('p2p.error.localAnswerFailed'));
    }

    return P2PRoomCrypto.encodeHandshakeToken({
      v: 1,
      kind: 'answer',
      peerId: this.host.getLocalPeerId(),
      displayName: this.host.getLocalSenderName(),
      senderName: this.host.getLocalSenderName(),
      senderDeviceId: this.host.getLocalDeviceId(),
      avatar: this.host.getLocalSenderAvatar(),
      senderAvatar: this.host.getLocalSenderAvatar(),
      sdp: {
        type: localDesc.type,
        sdp: localDesc.sdp,
      },
    });
  }

  public async completeManualHandshake(answerCode: string): Promise<void> {
    const bundle = P2PRoomCrypto.decodeHandshakeToken(answerCode);
    if (bundle.kind !== 'answer') {
      throw new Error(p2pT('p2p.error.invalidAnswerCode'));
    }
    const pending = this.manualPendingPeer;
    if (!pending || !pending.pc) {
      throw new Error(p2pT('p2p.error.noPendingOffer'));
    }

    this.manualPendingPeer = null;
    pending.peerId = bundle.peerId;
    pending.displayName = bundle.senderName || bundle.displayName || 'Peer';
    pending.deviceId = bundle.senderDeviceId;
    pending.avatar = bundle.senderAvatar ?? bundle.avatar;
    pending.lastSeenAt = Date.now();
    this.host.registerPeer(bundle.peerId, pending);

    this.host.setConnectionState('connecting');
    this.host.emitStatus();
    this.host.ensureHeartbeatRunning();

    await pending.pc.setRemoteDescription(new RTCSessionDescription(bundle.sdp));
  }
}
