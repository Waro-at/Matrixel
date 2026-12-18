// Matrixel P2P Sync — OOP Signaling-Hub (BroadcastChannel, HTTP-LAN/SSE, MQTT-WSS, WebTorrent-Tracker)
import {
  BROADCAST_CHANNEL_NAME,
  DEFAULT_ICE_SERVERS,
  P2P_DATA_CHANNEL_LABEL,
  PUBLIC_MQTT_WSS_BROKERS,
  PUBLIC_WS_TRACKERS,
  type PeerSession,
  type SignalEnvelope,
  type SignalInnerPayload,
  type SignalOuterEnvelope,
} from './p2pTypes';
import { P2PRoomCrypto } from './P2PRoomCrypto';
import { LightweightMqttWssChannel } from './LightweightMqttWssChannel';

export interface P2PSignalingHost {
  getLocalPeerId(): string;
  getLocalDeviceId(): string;
  getRoomHash(): string | null;
  getRoomAesKey(): CryptoKey | null;
  getLanSignalBaseUrl(): string;
  hasReadySessions(): boolean;
  isPeerReady(peerId: string): boolean;
  onIncomingSignal(msg: SignalEnvelope): Promise<void>;
  onRegisterTrackerSession(
    peerId: string,
    session: PeerSession,
    pc: RTCPeerConnection,
    dc: RTCDataChannel | null,
    remoteDesc: RTCSessionDescriptionInit,
    sendAnswer?: (answerSdp: RTCSessionDescriptionInit) => void
  ): Promise<void>;
  waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs: number): Promise<void>;
}

interface PendingTrackerOffer {
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  offerId: string;
  createdAt: number;
}

export class P2PSignalingHub {
  private readonly host: P2PSignalingHost;
  private seenSignalIds = new Set<string>();
  private broadcastChannel: BroadcastChannel | null = null;
  private sseSource: EventSource | null = null;
  private ramPollTimer: ReturnType<typeof setInterval> | null = null;
  private ramPollCursor = 0;
  private mqttChannels: LightweightMqttWssChannel[] = [];
  private trackerSockets: WebSocket[] = [];
  private trackerAnnounceTimer: ReturnType<typeof setInterval> | null = null;
  private trackerPendingOffers = new Map<string, PendingTrackerOffer>();

  constructor(host: P2PSignalingHost) {
    this.host = host;
  }

  public startAll(roomHash: string): void {
    this.startBroadcastChannelSignaling(roomHash);
    this.startHttpRamSignaling(roomHash);
    this.startGlobalMqttWssSignaling(roomHash);
    this.startWebSocketTrackerSignaling(roomHash);
  }

  public ensureMqttConnected(): void {
    for (const mqtt of this.mqttChannels) {
      mqtt.ensureConnected();
    }
  }

  public reviveClosedHttpSignaling(roomHash: string): void {
    if (this.sseSource && this.sseSource.readyState === EventSource.CLOSED) {
      try {
        this.sseSource.close();
      } catch {
        // Ignore close error
      }
      this.sseSource = null;
      if (this.ramPollTimer) {
        clearInterval(this.ramPollTimer);
        this.ramPollTimer = null;
      }
      this.startHttpRamSignaling(roomHash);
    }
  }

  public stopAll(): void {
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {
        // Ignore close error
      }
      this.broadcastChannel = null;
    }

    if (this.sseSource) {
      try {
        this.sseSource.close();
      } catch {
        // Ignore close error
      }
      this.sseSource = null;
    }

    if (this.ramPollTimer) {
      clearInterval(this.ramPollTimer);
      this.ramPollTimer = null;
    }
    this.ramPollCursor = 0;

    for (const mqtt of this.mqttChannels) {
      mqtt.close();
    }
    this.mqttChannels = [];

    if (this.trackerAnnounceTimer) {
      clearInterval(this.trackerAnnounceTimer);
      this.trackerAnnounceTimer = null;
    }

    for (const ws of this.trackerSockets) {
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    }
    this.trackerSockets = [];

    for (const pending of this.trackerPendingOffers.values()) {
      try {
        pending.dc.close();
        pending.pc.close();
      } catch {
        // Ignore close error
      }
    }
    this.trackerPendingOffers.clear();
    this.seenSignalIds.clear();
  }

  private getSignalEndpointUrl(pathSuffix: string): string {
    const base = this.host.getLanSignalBaseUrl();
    if (base) {
      return `${base}${pathSuffix}`;
    }
    return pathSuffix;
  }

  private markSignalSeen(msgId: string): boolean {
    if (!msgId) return false;
    if (this.seenSignalIds.has(msgId)) return true;
    this.seenSignalIds.add(msgId);
    if (this.seenSignalIds.size > 600) {
      const oldest = this.seenSignalIds.values().next().value;
      if (oldest) this.seenSignalIds.delete(oldest);
    }
    return false;
  }

  public async sendSignal(
    input: Omit<SignalEnvelope, 'msgId'> & { msgId?: string }
  ): Promise<void> {
    const msgId = input.msgId || P2PRoomCrypto.makeFixedId('sig', 20);
    this.markSignalSeen(msgId);

    const inner: SignalInnerPayload = {
      displayName: input.senderName || input.displayName,
      senderName: input.senderName || input.displayName,
      senderDeviceId: input.senderDeviceId || this.host.getLocalDeviceId(),
      avatar: input.senderAvatar ?? input.avatar,
      senderAvatar: input.senderAvatar ?? input.avatar,
      kind: input.kind,
      sdp: input.sdp,
      candidate: input.candidate,
      frameData: input.frameData,
      frameBinaryBase64: input.frameBinaryBase64,
    };

    const encrypted = await P2PRoomCrypto.encryptRoomJson(
      this.host.getRoomAesKey(),
      JSON.stringify(inner)
    );
    const outer: SignalOuterEnvelope = {
      msgId,
      roomHash: input.roomHash,
      fromPeerId: input.fromPeerId,
      toPeerId: input.toPeerId,
      ...(encrypted ? { enc: encrypted } : { plain: inner }),
      ts: input.ts,
    };

    const serialized = JSON.stringify(outer);

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(outer);
      } catch {
        // Ignore BroadcastChannel post error
      }
    }

    // Sicherheits-Schutz: Öffentliche MQTT-Broker erhalten NIEMALS Klartext-Pakete ({ plain })
    if (encrypted) {
      for (const mqtt of this.mqttChannels) {
        mqtt.publish(serialized);
      }
    }

    if (typeof fetch !== 'undefined') {
      try {
        await fetch(this.getSignalEndpointUrl('/api/p2p-signal'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: serialized,
        });
      } catch {
        // Ignore offline/cross-origin server error when operating purely serverless via MQTT-WSS
      }
    }
  }

  private async processOuterSignalEnvelope(outer: SignalOuterEnvelope): Promise<void> {
    const roomHash = this.host.getRoomHash();
    const localPeerId = this.host.getLocalPeerId();
    if (!roomHash || outer.roomHash !== roomHash) return;
    if (!outer.fromPeerId || outer.fromPeerId === localPeerId) return;
    if (outer.toPeerId && outer.toPeerId !== localPeerId) return;
    if (this.markSignalSeen(outer.msgId)) return;

    let inner: SignalInnerPayload | null = null;
    if (outer.enc) {
      const decrypted = await P2PRoomCrypto.decryptRoomJson(this.host.getRoomAesKey(), outer.enc);
      if (!decrypted) return;
      try {
        inner = JSON.parse(decrypted) as SignalInnerPayload;
      } catch {
        return;
      }
    } else if (outer.plain) {
      inner = outer.plain;
    }

    if (!inner || !inner.kind) return;

    await this.host.onIncomingSignal({
      msgId: outer.msgId,
      roomHash: outer.roomHash,
      fromPeerId: outer.fromPeerId,
      toPeerId: outer.toPeerId,
      ts: outer.ts,
      ...inner,
    });
  }

  private startBroadcastChannelSignaling(roomHash: string): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.onmessage = (ev: MessageEvent<SignalOuterEnvelope>) => {
        if (!ev.data || ev.data.roomHash !== roomHash) return;
        void this.processOuterSignalEnvelope(ev.data);
      };
      this.broadcastChannel = bc;
    } catch {
      // BroadcastChannel unavailable in restricted context
    }
  }

  private startHttpRamSignaling(roomHash: string): void {
    const localPeerId = this.host.getLocalPeerId();

    // 1. Live SSE stream via /api/p2p-signal
    if (typeof EventSource !== 'undefined') {
      try {
        const qs = new URLSearchParams({
          roomHash,
          peerId: localPeerId,
          mode: 'sse',
        });
        const url = this.getSignalEndpointUrl(`/api/p2p-signal?${qs.toString()}`);
        const es = new EventSource(url);
        es.onmessage = (ev) => {
          try {
            const outer = JSON.parse(ev.data) as SignalOuterEnvelope;
            if (!outer || outer.roomHash !== roomHash) return;
            void this.processOuterSignalEnvelope(outer);
          } catch {
            // Ignore malformed event
          }
        };
        es.onerror = () => {
          // Silent: HTTP RAM poll + global MQTT-WSS remain active
        };
        this.sseSource = es;
      } catch {
        // Ignore EventSource init error
      }
    }

    // 2. 30-second RAM buffer HTTP polling fallback
    if (typeof fetch !== 'undefined') {
      const pollOnce = async () => {
        if (this.host.getRoomHash() !== roomHash) return;
        try {
          const qs = new URLSearchParams({
            roomHash,
            peerId: localPeerId,
            mode: 'poll',
            since: String(this.ramPollCursor),
          });
          const res = await fetch(this.getSignalEndpointUrl(`/api/p2p-signal?${qs.toString()}`), {
            method: 'GET',
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            ok?: boolean;
            cursor?: number;
            signals?: SignalOuterEnvelope[];
          };
          if (typeof json.cursor === 'number' && json.cursor > this.ramPollCursor) {
            this.ramPollCursor = json.cursor;
          }
          for (const outer of json.signals ?? []) {
            if (outer && outer.roomHash === roomHash) {
              await this.processOuterSignalEnvelope(outer);
            }
          }
        } catch {
          // Ignore offline/serverless error
        }
      };

      void pollOnce();
      this.ramPollTimer = setInterval(() => {
        void pollOnce();
      }, 2200);
    }
  }

  private startGlobalMqttWssSignaling(roomHash: string): void {
    const topic = `matrixel/p2p/v2/${roomHash}`;
    const localPeerId = this.host.getLocalPeerId();
    PUBLIC_MQTT_WSS_BROKERS.forEach((brokerUrl, index) => {
      const clientId = `mtx_${localPeerId.slice(0, 14)}_${index}_${Math.floor(Math.random() * 999)}`;
      const channel = new LightweightMqttWssChannel(brokerUrl, topic, clientId, (payloadText) => {
        if (this.host.getRoomHash() !== roomHash) return;
        try {
          const outer = JSON.parse(payloadText) as SignalOuterEnvelope;
          if (!outer || outer.roomHash !== roomHash) return;
          void this.processOuterSignalEnvelope(outer);
        } catch {
          // Ignore malformed MQTT message
        }
      });
      this.mqttChannels.push(channel);
    });
  }

  private pruneStaleTrackerOffers(): void {
    const now = Date.now();
    for (const [id, pending] of this.trackerPendingOffers.entries()) {
      if (now - pending.createdAt > 45_000) {
        try {
          pending.dc.close();
          pending.pc.close();
        } catch {
          // Ignore close error
        }
        this.trackerPendingOffers.delete(id);
      }
    }
  }

  private startWebSocketTrackerSignaling(roomHash: string): void {
    if (typeof WebSocket === 'undefined' || typeof RTCPeerConnection === 'undefined') return;

    const infoHashBin = P2PRoomCrypto.hexToTrackerBinaryString(roomHash);
    const localPeerId = this.host.getLocalPeerId();

    const createTrackerOfferPoolItem = async () => {
      const offerId = P2PRoomCrypto.makeFixedId('of', 20);
      const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
      const dc = pc.createDataChannel(P2P_DATA_CHANNEL_LABEL, { ordered: true });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.host.waitForIceGatheringComplete(pc, 1500);
      if (!pc.localDescription) {
        pc.close();
        return null;
      }
      this.trackerPendingOffers.set(offerId, { pc, dc, offerId, createdAt: Date.now() });
      return {
        offer_id: offerId,
        offer: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp,
        },
      };
    };

    for (const trackerUrl of PUBLIC_WS_TRACKERS) {
      try {
        const ws = new WebSocket(trackerUrl);
        this.trackerSockets.push(ws);

        ws.onopen = () => {
          void (async () => {
            if (this.host.getRoomHash() !== roomHash) return;
            try {
              const offers: Array<{ offer_id: string; offer: { type: RTCSdpType; sdp: string } }> = [];
              const o1 = await createTrackerOfferPoolItem();
              if (o1) offers.push(o1);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    action: 'announce',
                    info_hash: infoHashBin,
                    peer_id: localPeerId,
                    numwant: 4,
                    uploaded: 0,
                    downloaded: 0,
                    left: 1,
                    offers,
                  })
                );
              }
            } catch {
              // Ignore single tracker offer error
            }
          })();
        };

        ws.onmessage = (event) => {
          void (async () => {
            if (this.host.getRoomHash() !== roomHash) return;
            try {
              const data = JSON.parse(String(event.data || '')) as {
                peer_id?: string;
                offer_id?: string;
                offer?: RTCSessionDescriptionInit;
                answer?: RTCSessionDescriptionInit;
              };
              if (!data || !data.peer_id || data.peer_id === localPeerId) return;
              if (this.host.isPeerReady(data.peer_id)) return;

              if (data.offer && data.offer_id) {
                const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
                const session: PeerSession = {
                  peerId: data.peer_id,
                  displayName: 'Peer',
                  pc,
                  dc: null,
                  transport: 'webrtc',
                  connectedAt: Date.now(),
                  lastSeenAt: Date.now(),
                  pendingIce: [],
                  fallbackTimer: null,
                  sendQueue: Promise.resolve(),
                };
                const offerId = data.offer_id;
                const remotePeerId = data.peer_id;
                await this.host.onRegisterTrackerSession(
                  remotePeerId,
                  session,
                  pc,
                  null,
                  data.offer,
                  (answerDesc) => {
                    if (ws.readyState === WebSocket.OPEN) {
                      ws.send(
                        JSON.stringify({
                          action: 'announce',
                          info_hash: infoHashBin,
                          peer_id: localPeerId,
                          to_peer_id: remotePeerId,
                          offer_id: offerId,
                          answer: {
                            type: answerDesc.type,
                            sdp: answerDesc.sdp,
                          },
                        })
                      );
                    }
                  }
                );
              } else if (data.answer && data.offer_id) {
                const pending = this.trackerPendingOffers.get(data.offer_id);
                if (!pending) return;
                this.trackerPendingOffers.delete(data.offer_id);

                const session: PeerSession = {
                  peerId: data.peer_id,
                  displayName: 'Peer',
                  pc: pending.pc,
                  dc: pending.dc,
                  transport: 'webrtc',
                  connectedAt: Date.now(),
                  lastSeenAt: Date.now(),
                  pendingIce: [],
                  fallbackTimer: null,
                  sendQueue: Promise.resolve(),
                };
                await this.host.onRegisterTrackerSession(
                  data.peer_id,
                  session,
                  pending.pc,
                  pending.dc,
                  data.answer
                );
              }
            } catch {
              // Ignore malformed tracker packet
            }
          })();
        };

        ws.onerror = () => {
          // Silent fallback: MQTT-WSS + /api/p2p-signal + Manual remain active
        };
      } catch {
        // Ignore WebSocket tracker creation error
      }
    }

    this.trackerAnnounceTimer = setInterval(() => {
      this.pruneStaleTrackerOffers();
      if (this.host.getRoomHash() !== roomHash) return;
      if (this.host.hasReadySessions()) return;
      for (const ws of this.trackerSockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              action: 'announce',
              info_hash: infoHashBin,
              peer_id: localPeerId,
              numwant: 4,
            })
          );
        }
      }
    }, 12_000);
  }
}
