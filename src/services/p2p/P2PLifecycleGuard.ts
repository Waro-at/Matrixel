// Matrixel P2P Sync — OOP Lifecycle-Guard (File-Picker-Grace, Visibility/Online-Resume, Heartbeat & Peer-Lifecycle)
import { getCurrentAppLanguage, translateKey } from '../../i18n/translations';
import { installGlobalFlightRecorder, logFlightEvent } from '../../utils/flightRecorder';
import {
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  type P2PPeerInfo,
  type P2PPeerLifecycleEvent,
  type PeerSession,
  type SignalEnvelope,
  type WireControlPacket,
} from './p2pTypes';

const p2pT = (key: string) => translateKey(getCurrentAppLanguage(), key);

export interface P2PLifecycleGuardHost {
  getLocalPeerId(): string;
  getLocalSenderName(): string;
  getLocalDeviceId(): string;
  getLocalSenderAvatar(): string | undefined;
  getRoomCode(): string | null;
  getRoomHash(): string | null;
  getLastKnownRoomCode(): string | null;
  getPeersMap(): Map<string, PeerSession>;
  hasManualPendingPeer(): boolean;
  isSessionReady(session: PeerSession): boolean;
  getReadySessions(): PeerSession[];
  toPeerInfo(session: PeerSession): P2PPeerInfo;
  setLastError(err: string | null): void;
  recomputeConnectionState(): void;
  cleanupSession(session: PeerSession): void;
  ensureMqttConnected(): void;
  reviveClosedHttpSignaling(roomHash: string): void;
  enqueueSessionSend(session: PeerSession, task: () => Promise<void>): Promise<void>;
  broadcastControlPacket(packet: WireControlPacket): void;
  sendControlPacketToSession(session: PeerSession, packet: WireControlPacket): Promise<void>;
  sendSignal(input: Omit<SignalEnvelope, 'msgId'> & { msgId?: string }): Promise<void>;
  flushPendingOutboundMessages(): Promise<void>;
  reconnectRoomSilent(): Promise<void>;
  emitPeerLifecycle(event: P2PPeerLifecycleEvent): void;
}

export class P2PLifecycleGuard {
  private readonly host: P2PLifecycleGuardHost;
  private localSuspendGraceUntil = 0;
  private visibilityReconnectInFlight = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(host: P2PLifecycleGuardHost) {
    this.host = host;
  }

  public getLocalSuspendGraceUntil(): number {
    return this.localSuspendGraceUntil;
  }

  public stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public installGuards(onFileInputClick: () => void): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    installGlobalFlightRecorder();

    const isFileInputTarget = (target: EventTarget | null): boolean => {
      if (!target || !(target instanceof Element)) return false;
      if (target instanceof HTMLInputElement && target.type === 'file') return true;
      const label = target.closest('label');
      if (label) {
        const embedded = label.querySelector('input[type="file"]');
        if (embedded) return true;
        if (label.htmlFor) {
          const linked = document.getElementById(label.htmlFor);
          if (linked instanceof HTMLInputElement && linked.type === 'file') return true;
        }
      }
      return false;
    };

    const proto = typeof HTMLInputElement !== 'undefined' ? HTMLInputElement.prototype : null;
    if (proto && !(proto as unknown as { __mxFileHooked?: boolean }).__mxFileHooked) {
      const origClick = proto.click;
      Object.defineProperty(proto, '__mxFileHooked', { value: true, configurable: true });
      proto.click = function (this: HTMLInputElement) {
        if (this && this.type === 'file') {
          try {
            onFileInputClick();
          } catch {
            // noop
          }
        }
        return origClick.apply(this);
      };
    }

    document.addEventListener(
      'click',
      (ev) => {
        if (isFileInputTarget(ev.target)) {
          this.enterFilePickerOrBackgroundGrace(180_000, true);
        }
      },
      true
    );

    document.addEventListener(
      'focusin',
      (ev) => {
        if (isFileInputTarget(ev.target)) {
          this.enterFilePickerOrBackgroundGrace(180_000);
        }
      },
      true
    );

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.enterFilePickerOrBackgroundGrace(120_000);
      } else if (document.visibilityState === 'visible') {
        void this.handleVisibilityResumed();
      }
    });

    window.addEventListener('online', () => {
      void this.handleVisibilityResumed();
    });
  }

  public enterFilePickerOrBackgroundGrace(durationMs = 180_000, pickingMedia = false): void {
    logFlightEvent(
      'P2P',
      `graceStart dur=${Math.round(durationMs / 1000)}s pickingMedia=${pickingMedia}`
    );
    const until = Date.now() + Math.max(15_000, durationMs);
    this.localSuspendGraceUntil = Math.max(this.localSuspendGraceUntil, until);
    for (const session of this.host.getPeersMap().values()) {
      session.graceUntil = Math.max(session.graceUntil ?? 0, until);
      session.lastSeenAt = Date.now();
    }
    if (this.host.getRoomCode() || this.host.getReadySessions().length > 0) {
      this.host.broadcastControlPacket({
        type: 'ping',
        ts: Date.now(),
        holdGraceMs: durationMs,
        ...(pickingMedia ? { pickingMedia: true } : {}),
      });
    }
  }

  public async handleVisibilityResumed(): Promise<void> {
    if (this.visibilityReconnectInFlight) return;
    const now = Date.now();
    this.localSuspendGraceUntil = Math.max(this.localSuspendGraceUntil, now + 12_000);

    for (const session of this.host.getPeersMap().values()) {
      session.lastSeenAt = now;
    }

    const activeOrSavedRoom = (
      this.host.getRoomCode() ||
      (isP2PAutoConnectEnabled()
        ? this.host.getLastKnownRoomCode() || getStoredP2PRoomCode()
        : '')
    ).trim();
    if (!activeOrSavedRoom) return;

    this.visibilityReconnectInFlight = true;
    try {
      const roomCode = this.host.getRoomCode();
      const roomHash = this.host.getRoomHash();
      if (roomCode && roomHash) {
        this.host.ensureMqttConnected();
        this.host.reviveClosedHttpSignaling(roomHash);

        const ready = this.host.getReadySessions();
        if (ready.length > 0) {
          for (const session of ready) {
            void this.host.enqueueSessionSend(session, () =>
              this.host.sendControlPacketToSession(session, {
                type: 'ping',
                ts: Date.now(),
                pickingMedia: false,
              })
            );
          }
          void this.host.flushPendingOutboundMessages();
        }

        await this.host.sendSignal({
          roomHash,
          fromPeerId: this.host.getLocalPeerId(),
          displayName: this.host.getLocalSenderName(),
          senderName: this.host.getLocalSenderName(),
          senderDeviceId: this.host.getLocalDeviceId(),
          avatar: this.host.getLocalSenderAvatar(),
          senderAvatar: this.host.getLocalSenderAvatar(),
          kind: 'hello',
          ts: Date.now(),
        });
      } else {
        await this.host.reconnectRoomSilent();
      }
    } catch {
      // Silent background recovery attempt
    } finally {
      this.visibilityReconnectInFlight = false;
    }
  }

  public schedulePeerConnectedNotice(session: PeerSession): void {
    if (session.notifiedConnected) return;
    const hasRealName =
      Boolean(session.displayName) &&
      session.displayName !== 'Peer' &&
      session.displayName !== 'Teilnehmer';

    if (hasRealName) {
      if (session.helloAnnounceTimer) {
        clearTimeout(session.helloAnnounceTimer);
        session.helloAnnounceTimer = null;
      }
      session.notifiedConnected = true;
      this.host.emitPeerLifecycle({
        kind: 'connected',
        peer: this.host.toPeerInfo(session),
        reason: 'open',
      });
      return;
    }

    if (session.helloAnnounceTimer) return;
    session.helloAnnounceTimer = setTimeout(() => {
      session.helloAnnounceTimer = null;
      if (session.notifiedConnected || !this.host.getPeersMap().has(session.peerId)) return;
      if (!this.host.isSessionReady(session)) return;
      session.notifiedConnected = true;
      this.host.emitPeerLifecycle({
        kind: 'connected',
        peer: this.host.toPeerInfo(session),
        reason: 'open',
      });
    }, 320);
  }

  public handlePeerDisconnected(
    session: PeerSession,
    reason: P2PPeerLifecycleEvent['reason'],
    isError = false
  ): void {
    const peers = this.host.getPeersMap();
    if (!peers.has(session.peerId)) return;
    const wasConnected = Boolean(session.notifiedConnected || session.everOpenedWebRtc);
    const peerInfo = this.host.toPeerInfo(session);
    session.notifiedConnected = false;

    this.host.cleanupSession(session);
    peers.delete(session.peerId);
    if (isError) {
      this.host.setLastError(p2pT('p2p.error.peerLinkLost'));
    }
    this.host.recomputeConnectionState();

    if (wasConnected) {
      this.host.emitPeerLifecycle({
        kind: 'disconnected',
        peer: peerInfo,
        reason,
      });
    }
  }

  public ensureHeartbeatRunning(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      const ready = this.host.getReadySessions();
      if (
        ready.length === 0 &&
        !this.host.getRoomCode() &&
        !this.host.hasManualPendingPeer()
      ) {
        this.stopHeartbeat();
        return;
      }

      const now = Date.now();
      const inLocalGrace = now < this.localSuspendGraceUntil;
      for (const session of ready) {
        const inSessionGrace = now < (session.graceUntil ?? 0);
        if (!inLocalGrace && !inSessionGrace && now - session.lastSeenAt > 20_000) {
          this.handlePeerDisconnected(session, 'timeout', true);
          continue;
        }
        void this.host
          .sendControlPacketToSession(session, { type: 'ping', ts: now })
          .catch(() => undefined);
      }
    }, 6000);
  }
}
