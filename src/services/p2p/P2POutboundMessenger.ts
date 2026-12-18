// Matrixel P2P Sync — OOP Outbound-Messenger (RoomSync, NotesTodoBoard, ChatMessage-Queue & File-Send)
import type { Attachment, ChatMessage } from '../../types/chat';
import { getCurrentAppLanguage, translateKey } from '../../i18n/translations';
import { logFlightEvent } from '../../utils/flightRecorder';
import {
  hasEncryptedOrLockedPrefix,
  messageHasEncryptedOrLockedContent,
} from '../chatSync';
import {
  encryptText,
  isE2EEActive,
  isE2EEEncryptedValue,
  isE2EELockedPlaceholder,
} from '../cryptoService';
import type {
  ConferenceAiMode,
  P2PLocalProfile,
  PeerSession,
  WireAttachmentManifest,
  WireControlPacket,
} from './p2pTypes';
import {
  registerAttachmentBlob,
  resolveAttachmentBinaryBlob,
} from './P2PAttachmentStore';
import type { P2PWireTransport } from './P2PWireTransport';

const p2pT = (key: string) => translateKey(getCurrentAppLanguage(), key);

export interface P2POutboundMessengerHost {
  getLocalDeviceId(): string;
  getLocalProfile(): P2PLocalProfile;
  getAiMode(): ConferenceAiMode;
  getHostPriority(): number;
  getBoundConversationId(): string | null;
  getRoomCode(): string | null;
  getRoomHash(): string | null;
  handleVisibilityResumed(): Promise<void>;
}

interface PendingOutboundItem {
  message: ChatMessage;
  meta?: { conversationId?: string; conversationTitle?: string };
  queuedAt: number;
}

export class P2POutboundMessenger {
  private readonly host: P2POutboundMessengerHost;
  private readonly wireTransport: P2PWireTransport;
  private pendingOutboundMessages: PendingOutboundItem[] = [];
  private flushingOutbound = false;

  constructor(host: P2POutboundMessengerHost, wireTransport: P2PWireTransport) {
    this.host = host;
    this.wireTransport = wireTransport;
  }

  public clearQueue(): void {
    this.pendingOutboundMessages = [];
  }

  public async broadcastRoomSync(payload: {
    conversationId: string;
    conversationTitle: string;
    messages: ChatMessage[];
    forceTakeover?: boolean;
  }): Promise<void> {
    const readySessions = this.wireTransport.getReadySessions();
    if (readySessions.length === 0) return;

    const e2eeOn = isE2EEActive();
    const rawTitle = (payload.conversationTitle || p2pT('p2p.fallback.conferenceChat')).trim();
    const wireTitle =
      !isE2EELockedPlaceholder(rawTitle) && !(!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle))
        ? await encryptText(rawTitle)
        : rawTitle;

    // Private Flüster-Nachrichten und System-Hinweise strikt vor dem Sync ausfiltern
    const recentSlice = (payload.messages || [])
      .filter((m) => m && m.type !== 'system_notice' && !m.isPrivateWhisper)
      .slice(-35);

    const wireMessages: ChatMessage[] = [];
    for (const m of recentSlice) {
      if (!e2eeOn && messageHasEncryptedOrLockedContent(m)) continue;
      const rawC = m.content || '';
      const wireC =
        isE2EELockedPlaceholder(rawC) && isE2EEEncryptedValue(m._rawEncryptedContent)
          ? m._rawEncryptedContent!
          : await encryptText(rawC);
      const slimAtts = (m.attachments || []).map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        viewOnly: a.viewOnly,
        dataBase64: (a.dataBase64 || '').length <= 160_000 ? a.dataBase64 || '' : '',
      }));
      wireMessages.push({
        ...m,
        content: wireC,
        attachments: slimAtts.length > 0 ? slimAtts : undefined,
      });
    }

    let wireBoardPayload: string | undefined;
    try {
      if (typeof window !== 'undefined') {
        const rawBoard = window.localStorage.getItem('matrixel_notes_todo_board_v1');
        if (rawBoard) {
          wireBoardPayload = await encryptText(rawBoard);
        }
      }
    } catch {
      // ignore
    }

    const pkt: WireControlPacket = {
      type: 'room-sync',
      conversationId: payload.conversationId,
      conversationTitle: wireTitle,
      aiMode: this.host.getAiMode(),
      hostDeviceId: this.host.getLocalDeviceId(),
      hostPriority: this.host.getHostPriority(),
      forceTakeover: payload.forceTakeover,
      messages: wireMessages,
      notesTodoBoardPayload: wireBoardPayload,
    };
    await Promise.allSettled(
      readySessions.map((session) => this.wireTransport.sendControlPacketToSession(session, pkt))
    );
  }

  public async broadcastNotesTodoBoard(rawBoardJson?: string): Promise<void> {
    const readySessions = this.wireTransport.getReadySessions();
    if (readySessions.length === 0) return;
    try {
      const jsonStr =
        rawBoardJson ||
        (typeof window !== 'undefined'
          ? window.localStorage.getItem('matrixel_notes_todo_board_v1')
          : null);
      if (!jsonStr) return;
      const wirePayload = await encryptText(jsonStr);
      const pkt: WireControlPacket = {
        type: 'notes-todo-sync',
        boardPayload: wirePayload,
      };
      await Promise.allSettled(
        readySessions.map((session) => this.wireTransport.sendControlPacketToSession(session, pkt))
      );
    } catch {
      // ignore transient p2p board sync error
    }
  }

  public async sendChatMessage(
    message: ChatMessage,
    meta?: { conversationId?: string; conversationTitle?: string }
  ): Promise<void> {
    if (message?.isPrivateWhisper) return;

    const boundConvId = this.host.getBoundConversationId();
    if (boundConvId && meta?.conversationId && meta.conversationId !== boundConvId) {
      return;
    }

    const readySessions = this.wireTransport.getReadySessions();
    if (readySessions.length === 0) {
      if (this.host.getRoomCode() || this.host.getRoomHash()) {
        logFlightEvent('P2P', `outboundQueued msg=${message.id.slice(-6)} (waking channel)`);
        const nowQ = Date.now();
        this.pendingOutboundMessages = this.pendingOutboundMessages
          .filter((item) => nowQ - item.queuedAt < 45_000 && item.message.id !== message.id)
          .concat([{ message, meta, queuedAt: nowQ }]);
        void this.host.handleVisibilityResumed();
      }
      return;
    }

    const e2eeOn = isE2EEActive();
    if (!e2eeOn && messageHasEncryptedOrLockedContent(message)) return;
    if (
      isE2EELockedPlaceholder(message.content) &&
      !isE2EEEncryptedValue(message._rawEncryptedContent)
    ) {
      return;
    }

    const attachmentBlobs = new Map<string, Blob>();
    const manifests: WireAttachmentManifest[] = [];
    const fallbackAtt = p2pT('p2p.fallback.attachment');

    for (const att of message.attachments ?? []) {
      const blob = await resolveAttachmentBinaryBlob(att);
      if (blob && blob.size > 0) {
        attachmentBlobs.set(att.id, blob);
      }
      const wireName =
        att.name && !isE2EELockedPlaceholder(att.name)
          ? await encryptText(att.name)
          : att.name || fallbackAtt;
      const wireTextContent =
        att.textContent && !isE2EELockedPlaceholder(att.textContent)
          ? await encryptText(att.textContent)
          : undefined;
      manifests.push({
        id: att.id,
        name: wireName,
        mimeType: att.mimeType || 'application/octet-stream',
        sizeBytes: blob?.size ?? att.sizeBytes,
        viewOnly: Boolean(att.viewOnly),
        textContent: wireTextContent,
        hasBinaryStream: Boolean(blob && blob.size > 0),
      });
    }

    let rawContent = message.content || '';
    if (message.role === 'assistant' && rawContent.includes('<think>')) {
      const opens = (rawContent.match(/<think>/gi) ?? []).length;
      const closes = (rawContent.match(/<\/think>/gi) ?? []).length;
      if (opens > closes) {
        rawContent = `${rawContent}
</think>`;
      }
    }
    const wireContent =
      isE2EELockedPlaceholder(rawContent) && isE2EEEncryptedValue(message._rawEncryptedContent)
        ? message._rawEncryptedContent
        : await encryptText(rawContent);

    let wireConvTitle: string | undefined;
    if (meta?.conversationTitle) {
      const rawTitle = meta.conversationTitle.trim();
      if (
        rawTitle &&
        !isE2EELockedPlaceholder(rawTitle) &&
        !(!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle))
      ) {
        wireConvTitle = await encryptText(rawTitle);
      }
    }

    const profile = this.host.getLocalProfile();
    const packet: WireControlPacket = {
      type: 'chat-message',
      conversationTitle: wireConvTitle,
      message: {
        id: message.id,
        role: message.role,
        type: message.type,
        msgIndex: message.msgIndex,
        content: wireContent,
        aiRoleBadge: message.aiRoleBadge,
        senderName: message.senderName || profile.displayName,
        senderAvatar: message.senderAvatar || profile.avatar,
        senderDeviceId: message.senderDeviceId || this.host.getLocalDeviceId(),
        modelLabel: message.modelLabel,
        modelProvider: message.modelProvider,
        modelName: message.modelName,
        createdAt: message.createdAt,
        metrics: message.metrics,
        attachments: manifests.length > 0 ? manifests : undefined,
      },
    };

    await Promise.all(
      readySessions.map((session: PeerSession) =>
        this.wireTransport.sendControlPacketToSession(session, packet).catch(() => undefined)
      )
    );

    for (const att of message.attachments ?? []) {
      const blob = attachmentBlobs.get(att.id);
      if (!blob) continue;
      const cleanDisplayName =
        att.name && !hasEncryptedOrLockedPrefix(att.name)
          ? att.name
          : (att.mimeType || '').startsWith('image/')
            ? p2pT('p2p.fallback.image')
            : p2pT('p2p.fallback.file');
      const wireFileName =
        att.name && !isE2EELockedPlaceholder(att.name)
          ? await encryptText(att.name)
          : cleanDisplayName;
      await this.wireTransport.streamBlobToPeers(readySessions, blob, {
        attachmentId: att.id,
        messageId: message.id,
        conversationId: meta?.conversationId,
        fileName: wireFileName,
        displayFileName: cleanDisplayName,
        mimeType: att.mimeType || blob.type || 'application/octet-stream',
        viewOnly: Boolean(att.viewOnly),
      });
    }
  }

  public async flushPendingOutboundMessages(): Promise<void> {
    if (this.flushingOutbound || this.pendingOutboundMessages.length === 0) return;
    if (this.wireTransport.getReadySessions().length === 0) return;
    this.flushingOutbound = true;
    try {
      const now = Date.now();
      const batch = this.pendingOutboundMessages
        .splice(0)
        .filter((it) => now - it.queuedAt < 45_000);
      for (const item of batch) {
        await this.sendChatMessage(item.message, item.meta);
      }
    } finally {
      this.flushingOutbound = false;
    }
  }

  public async sendFile(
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
    const attachmentId =
      options?.attachmentId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fileName =
      options?.fileName || (file instanceof File && file.name ? file.name : `datei-${Date.now()}`);
    const mimeType = options?.mimeType || file.type || 'application/octet-stream';
    const viewOnly = Boolean(options?.viewOnly);

    const objectUrl = registerAttachmentBlob(attachmentId, file);
    const attachment: Attachment = {
      id: attachmentId,
      name: fileName,
      mimeType,
      dataBase64: '',
      previewUrl: mimeType.startsWith('image/') ? objectUrl : undefined,
      blobUrl: objectUrl,
      sizeBytes: file.size,
      viewOnly,
    };

    const boundConvId = this.host.getBoundConversationId();
    if (boundConvId && options?.conversationId && options.conversationId !== boundConvId) {
      return attachment;
    }

    const readySessions = this.wireTransport.getReadySessions();
    if (readySessions.length > 0) {
      await this.wireTransport.streamBlobToPeers(readySessions, file, {
        attachmentId,
        messageId: options?.messageId,
        fileName,
        mimeType,
        viewOnly,
      });
    }

    return attachment;
  }
}
