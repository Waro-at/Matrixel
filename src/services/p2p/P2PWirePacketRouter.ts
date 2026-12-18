// Matrixel P2P Sync — OOP Wire-Packet-Router (peer-hello, ping, moderation, notes-todo, room-sync, chat-message)
import type { Attachment, ChatMessage } from '../../types/chat';
import { getCurrentAppLanguage, translateKey } from '../../i18n/translations';
import { E2EE_LOCKED_PLACEHOLDER } from '../chatSync';
import { decryptTextWithStatusAsync } from '../cryptoService';
import type {
  ConferenceAiMode,
  P2PIncomingMessageEvent,
  P2PPeerInfo,
  P2PRoomSyncEvent,
  PeerSession,
  WireControlPacket,
  WireJsonChunkEnvelope,
} from './p2pTypes';
import type { P2PWireTransport } from './P2PWireTransport';

const p2pT = (key: string) => translateKey(getCurrentAppLanguage(), key);

export interface P2PWirePacketRouterHost {
  getLocalPeerId(): string;
  getLocalDeviceId(): string;
  getBoundConversationId(): string | null;
  setBoundConversationId(convId: string | null): void;
  isRoomHost(): boolean;
  setRoomHost(val: boolean): void;
  getHostPriority(): number;
  getHostDeviceId(): string | null;
  setHostDeviceId(id: string | null): void;
  getAiMode(): ConferenceAiMode;
  setAiMode(mode: ConferenceAiMode): void;
  setPeerMutedKey(key: string, muted: boolean): void;
  setLocalAiMutedByHost(muted: boolean): void;
  leaveRoom(): void;
  toPeerInfo(session: PeerSession): P2PPeerInfo;
  emitStatus(): void;
  schedulePeerConnectedNotice(session: PeerSession): void;
  emitRoomSync(ev: P2PRoomSyncEvent): void;
  emitIncomingMessage(ev: P2PIncomingMessageEvent): void;
}

export class P2PWirePacketRouter {
  private readonly host: P2PWirePacketRouterHost;
  private readonly wireTransport: P2PWireTransport;

  constructor(host: P2PWirePacketRouterHost, wireTransport: P2PWireTransport) {
    this.host = host;
    this.wireTransport = wireTransport;
  }

  public handleWireStringPacket(session: PeerSession, rawJson: string): void {
    session.lastSeenAt = Date.now();
    if (!rawJson || typeof rawJson !== 'string') return;

    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawJson);
    } catch {
      return;
    }
    if (!parsedRaw || typeof parsedRaw !== 'object') return;

    if ((parsedRaw as Partial<WireJsonChunkEnvelope>).__p2pChunk === true) {
      const fullJson = this.wireTransport.reassembleJsonChunk(
        parsedRaw as Partial<WireJsonChunkEnvelope>
      );
      if (fullJson) {
        this.handleWireStringPacket(session, fullJson);
      }
      return;
    }

    const packet = parsedRaw as WireControlPacket;

    switch (packet.type) {
      case 'peer-hello':
        this.handlePeerHello(session, packet);
        return;
      case 'ping':
        this.handlePing(session, packet);
        return;
      case 'pong':
        return;
      case 'peer-moderation':
        this.handlePeerModeration(packet);
        return;
      case 'notes-todo-sync':
        this.handleNotesTodoSync(packet.boardPayload);
        return;
      case 'room-sync':
        this.handleRoomSync(session, packet);
        return;
      case 'chat-message':
        this.handleChatMessage(session, packet);
        return;
      case 'file-start':
        this.wireTransport.handleFileStartPacket(session, packet);
        return;
      case 'file-end':
        this.wireTransport.handleFileEndPacket(packet);
        return;
    }
  }

  private handlePeerHello(
    session: PeerSession,
    packet: Extract<WireControlPacket, { type: 'peer-hello' }>
  ): void {
    const incomingName = (packet.senderName || packet.displayName || '').trim();
    const incomingDeviceId = (packet.senderDeviceId || '').trim();
    const incomingAvatar = packet.senderAvatar ?? packet.avatar;
    if (incomingName) session.displayName = incomingName;
    if (incomingDeviceId) session.deviceId = incomingDeviceId;
    if (incomingAvatar) session.avatar = incomingAvatar;
    this.host.emitStatus();
    this.host.schedulePeerConnectedNotice(session);
  }

  private handlePing(
    session: PeerSession,
    packet: Extract<WireControlPacket, { type: 'ping' }>
  ): void {
    let statusChanged = false;
    if (typeof packet.holdGraceMs === 'number' && packet.holdGraceMs > 0) {
      const clampedGrace = Math.min(240_000, Math.floor(packet.holdGraceMs));
      session.graceUntil = Math.max(session.graceUntil ?? 0, Date.now() + clampedGrace);
      if (packet.pickingMedia) {
        session.pickingMediaUntil = Date.now() + clampedGrace;
        statusChanged = true;
      }
    }
    if (packet.pickingMedia === false && session.pickingMediaUntil) {
      session.pickingMediaUntil = 0;
      statusChanged = true;
    }
    if (statusChanged) this.host.emitStatus();
    void this.wireTransport.sendControlPacketToSession(session, { type: 'pong', ts: packet.ts });
  }

  private handlePeerModeration(
    packet: Extract<WireControlPacket, { type: 'peer-moderation' }>
  ): void {
    const myPeerId = this.host.getLocalPeerId();
    const myDevId = this.host.getLocalDeviceId();
    const targetsMe =
      (packet.targetPeerId && packet.targetPeerId === myPeerId) ||
      (packet.targetDeviceId && packet.targetDeviceId === myDevId);

    if (packet.action === 'kick') {
      if (targetsMe) {
        try {
          window.sessionStorage.removeItem('matrixel_p2p_active_session_ts_v1');
          window.localStorage.removeItem('matrixel_p2p_room_code_v1');
        } catch {
          // ignore
        }
        this.host.leaveRoom();
        window.dispatchEvent(
          new CustomEvent('matrixel:kicked-from-conference', {
            detail: { hostName: packet.hostName || p2pT('p2p.fallback.host') },
          })
        );
      }
      return;
    }

    if (packet.action === 'mute_ai' || packet.action === 'unmute_ai') {
      const key = (packet.targetDeviceId || packet.targetPeerId || '').trim();
      if (key) {
        this.host.setPeerMutedKey(key, packet.action === 'mute_ai');
      }
      if (targetsMe) {
        this.host.setLocalAiMutedByHost(packet.action === 'mute_ai');
      }
      this.host.emitStatus();
    }
  }

  private handleNotesTodoSync(boardPayload: string | undefined): void {
    if (!boardPayload || typeof window === 'undefined') return;
    void (async () => {
      try {
        const dec = await decryptTextWithStatusAsync(boardPayload);
        if (!dec.locked && dec.text) {
          window.dispatchEvent(
            new CustomEvent('matrixel:notes-todo-incoming-remote', { detail: dec.text })
          );
        }
      } catch {
        // ignore
      }
    })();
  }

  private handleRoomSync(
    session: PeerSession,
    packet: Extract<WireControlPacket, { type: 'room-sync' }>
  ): void {
    if (packet.notesTodoBoardPayload) {
      this.handleNotesTodoSync(packet.notesTodoBoardPayload);
    }
    if (!packet.conversationId) return;

    if (this.host.isRoomHost() && !packet.forceTakeover) {
      const remoteHasMoreContext =
        (packet.messages?.length || 0) > 0 && !this.host.getBoundConversationId();
      const remoteOlderHost =
        typeof packet.hostPriority === 'number' && packet.hostPriority < this.host.getHostPriority();
      if (!remoteHasMoreContext && !remoteOlderHost) {
        return;
      }
    }

    this.host.setRoomHost(false);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('matrixel_p2p_is_host_v1', 'false');
      }
    } catch {
      // ignore
    }
    this.host.setHostDeviceId(packet.hostDeviceId || session.deviceId || null);
    if (
      packet.aiMode === 'host_only' ||
      packet.aiMode === 'everyone' ||
      packet.aiMode === 'paused'
    ) {
      this.host.setAiMode(packet.aiMode);
    }
    this.host.setBoundConversationId(packet.conversationId);
    this.host.emitStatus();

    void (async () => {
      try {
        const titleRes = await decryptTextWithStatusAsync(
          packet.conversationTitle || p2pT('p2p.fallback.conferenceChat')
        );
        const decMsgs: ChatMessage[] = [];
        for (const rawM of packet.messages || []) {
          if (!rawM || typeof rawM !== 'object') continue;
          const cRes = await decryptTextWithStatusAsync(rawM.content || '');
          decMsgs.push({
            ...rawM,
            content: cRes.locked ? E2EE_LOCKED_PLACEHOLDER : cRes.text,
            _rawEncryptedContent: cRes.locked ? cRes.rawEncrypted : undefined,
          });
        }
        this.host.emitRoomSync({
          conversationId: packet.conversationId,
          conversationTitle: titleRes.locked ? E2EE_LOCKED_PLACEHOLDER : titleRes.text,
          aiMode: this.host.getAiMode(),
          hostDeviceId: this.host.getHostDeviceId() || '',
          hostPriority: packet.hostPriority || 0,
          messages: decMsgs,
        });
      } catch {
        // ignore malformed room-sync
      }
    })();
  }

  private handleChatMessage(
    session: PeerSession,
    packet: Extract<WireControlPacket, { type: 'chat-message' }>
  ): void {
    if (!packet.message || typeof packet.message !== 'object') return;
    if (session.pickingMediaUntil) {
      session.pickingMediaUntil = 0;
      this.host.emitStatus();
    }
    if (packet.message.senderDeviceId && !session.deviceId) {
      session.deviceId = packet.message.senderDeviceId;
      this.host.emitStatus();
    }
    const peerInfo = this.host.toPeerInfo(session);

    void (async () => {
      try {
        const msgObj = packet.message;
        if (!msgObj || typeof msgObj !== 'object') return;
        const contentRes = await decryptTextWithStatusAsync(msgObj?.content ?? '');
        const titleRes = packet.conversationTitle
          ? await decryptTextWithStatusAsync(packet.conversationTitle)
          : null;

        let mappedAttachments: Attachment[] | undefined;
        let rawEncryptedAttachments: unknown;
        const incomingAttList = Array.isArray(msgObj?.attachments) ? msgObj.attachments : [];
        if (incomingAttList.length > 0) {
          let anyAttLocked = false;
          const nextAtts: Attachment[] = [];
          const fallbackAtt = p2pT('p2p.fallback.attachment');
          for (const manifest of incomingAttList) {
            if (!manifest || typeof manifest !== 'object') continue;
            const nameRes = manifest?.name
              ? await decryptTextWithStatusAsync(manifest.name)
              : { text: fallbackAtt, locked: false };
            const textRes = manifest?.textContent
              ? await decryptTextWithStatusAsync(manifest.textContent)
              : { text: '', locked: false };
            if (nameRes.locked || textRes.locked) {
              anyAttLocked = true;
            }
            nextAtts.push({
              id: manifest.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: nameRes.locked ? fallbackAtt : nameRes.text || fallbackAtt,
              mimeType: manifest.mimeType || 'application/octet-stream',
              dataBase64: '',
              sizeBytes: manifest.sizeBytes,
              textContent: manifest.textContent
                ? textRes.locked
                  ? E2EE_LOCKED_PLACEHOLDER
                  : textRes.text
                : undefined,
              viewOnly: Boolean(manifest.viewOnly),
            });
          }
          if (nextAtts.length > 0) {
            mappedAttachments = nextAtts;
            if (anyAttLocked) {
              rawEncryptedAttachments = incomingAttList;
            }
          }
        }

        const incomingMessage: ChatMessage = {
          ...msgObj,
          id: msgObj.id || `p2p-${Date.now()}`,
          role: msgObj.role === 'assistant' ? 'assistant' : 'user',
          senderDeviceId:
            msgObj.senderDeviceId ||
            (msgObj.role === 'assistant' ? undefined : peerInfo.senderDeviceId),
          createdAt: typeof msgObj.createdAt === 'number' ? msgObj.createdAt : Date.now(),
          content: contentRes.locked ? E2EE_LOCKED_PLACEHOLDER : contentRes.text,
          _rawEncryptedContent: contentRes.locked ? contentRes.rawEncrypted : undefined,
          attachments: mappedAttachments,
          _rawEncryptedAttachments: rawEncryptedAttachments,
        };

        this.host.emitIncomingMessage({
          message: incomingMessage,
          conversationId: this.host.getBoundConversationId() || undefined,
          conversationTitle: titleRes
            ? titleRes.locked
              ? E2EE_LOCKED_PLACEHOLDER
              : titleRes.text
            : undefined,
          rawEncryptedTitle: titleRes?.locked ? titleRes.rawEncrypted : undefined,
          peer: peerInfo,
        });
      } catch {
        // Guard against malformed incoming payloads
      }
    })();
  }
}
