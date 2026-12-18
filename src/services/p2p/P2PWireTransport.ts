// Matrixel P2P Sync — OOP Wire-Transport, JSON/Binary-Chunking & Datei-Streaming
import type { Attachment } from '../../types/chat';
import { getCurrentAppLanguage, translateKey } from '../../i18n/translations';
import { hasEncryptedOrLockedPrefix } from '../chatSync';
import { decryptTextWithStatusAsync, E2EE_PREFIX } from '../cryptoService';
import {
  MAX_BUFFERED_AMOUNT,
  P2P_CHUNK_SIZE_BYTES,
  P2P_JSON_CHUNK_CHARS,
  RELAY_CHUNK_SIZE_BYTES,
  type IncomingFileAssembly,
  type P2PIncomingAttachmentEvent,
  type P2PTransferProgress,
  type PeerSession,
  type SignalEnvelope,
  type WireControlPacket,
  type WireJsonChunkEnvelope,
} from './p2pTypes';
import {
  blobToBase64,
  packBinaryChunkFrame,
  registerAttachmentBlob,
  uint8ToBase64,
  unpackBinaryChunkFrame,
} from './P2PAttachmentStore';
import { P2PRoomCrypto } from './P2PRoomCrypto';

export interface P2PWireTransportHost {
  getLocalPeerId(): string;
  getLocalSenderName(): string;
  getLocalSenderAvatar(): string | undefined;
  getRoomHash(): string | null;
  getBoundConversationId(): string | null;
  getPeers(): IterableIterator<PeerSession>;
  sendSignal(input: Omit<SignalEnvelope, 'msgId'> & { msgId?: string }): Promise<void>;
  setLastError(err: string | null): void;
  emitTransferProgress(progress: P2PTransferProgress): void;
  emitStatus(): void;
  emitAttachmentReceived(event: P2PIncomingAttachmentEvent): void;
}

const JSON_CHUNK_TTL_MS = 60_000;
const p2pT = (key: string) => translateKey(getCurrentAppLanguage(), key);

export class P2PWireTransport {
  private readonly host: P2PWireTransportHost;
  private incomingAssemblies = new Map<string, IncomingFileAssembly>();
  private incomingJsonChunks = new Map<string, string[]>();
  private incomingJsonChunkMeta = new Map<
    string,
    { received: number; total: number; updatedAt: number }
  >();
  private activeTransfers = new Map<string, P2PTransferProgress>();

  constructor(host: P2PWireTransportHost) {
    this.host = host;
  }

  public clearAll(): void {
    this.incomingAssemblies.clear();
    this.incomingJsonChunks.clear();
    this.incomingJsonChunkMeta.clear();
    this.activeTransfers.clear();
  }

  public getActiveTransfers(): P2PTransferProgress[] {
    return Array.from(this.activeTransfers.values());
  }

  public isSessionReady(session: PeerSession): boolean {
    if (session.dc && session.dc.readyState === 'open') return true;
    if (session.transport === 'encrypted-relay' && Boolean(this.host.getRoomHash())) return true;
    return false;
  }

  public getReadySessions(): PeerSession[] {
    const out: PeerSession[] = [];
    for (const session of this.host.getPeers()) {
      if (this.isSessionReady(session)) {
        out.push(session);
      }
    }
    return out;
  }

  public enqueueSessionSend(session: PeerSession, task: () => Promise<void>): Promise<void> {
    const next = session.sendQueue.then(task, task);
    session.sendQueue = next.catch(() => undefined);
    return next;
  }

  public broadcastControlPacket(packet: WireControlPacket): void {
    for (const session of this.getReadySessions()) {
      void this.enqueueSessionSend(session, () =>
        this.sendControlPacketToSession(session, packet)
      );
    }
  }

  public reassembleJsonChunk(chunkEnv: Partial<WireJsonChunkEnvelope>): string | null {
    // 60s-TTL-Sweep gegen abgebrochene Chunk-Transfers (kein RAM-Leak)
    const now = Date.now();
    if (this.incomingJsonChunkMeta.size > 0) {
      for (const [id, m] of this.incomingJsonChunkMeta.entries()) {
        if (now - m.updatedAt > JSON_CHUNK_TTL_MS) {
          this.incomingJsonChunkMeta.delete(id);
          this.incomingJsonChunks.delete(id);
        }
      }
    }

    const transferId = typeof chunkEnv.transferId === 'string' ? chunkEnv.transferId : '';
    const index = typeof chunkEnv.index === 'number' ? Math.floor(chunkEnv.index) : -1;
    const total = typeof chunkEnv.total === 'number' ? Math.floor(chunkEnv.total) : 0;
    const sliceData = typeof chunkEnv.data === 'string' ? chunkEnv.data : null;

    if (!transferId || sliceData === null || total < 1 || total > 50_000 || index < 0 || index >= total) {
      return null;
    }

    let slices = this.incomingJsonChunks.get(transferId);
    let meta = this.incomingJsonChunkMeta.get(transferId);
    if (!slices || !meta || meta.total !== total) {
      slices = new Array<string>(total);
      meta = { received: 0, total, updatedAt: now };
      this.incomingJsonChunks.set(transferId, slices);
      this.incomingJsonChunkMeta.set(transferId, meta);
    }

    if (slices[index] === undefined) {
      slices[index] = sliceData;
      meta.received += 1;
      meta.updatedAt = now;
    }

    if (meta.received < meta.total) {
      return null;
    }

    const fullJson = slices.join('');
    this.incomingJsonChunks.delete(transferId);
    this.incomingJsonChunkMeta.delete(transferId);
    return fullJson;
  }

  public handleFileStartPacket(
    session: PeerSession,
    packet: Extract<WireControlPacket, { type: 'file-start' }>
  ): void {
    const totalChunks = Math.max(1, Math.floor(packet.totalChunks || 1));
    const initialName =
      typeof packet.name === 'string' && packet.name.startsWith(E2EE_PREFIX)
        ? (packet.mimeType || '').startsWith('image/')
          ? p2pT('p2p.fallback.image')
          : p2pT('p2p.fallback.file')
        : packet.name || p2pT('p2p.fallback.attachment');
    const assembly: IncomingFileAssembly = {
      transferId: packet.transferId,
      peerId: session.peerId,
      attachmentId: packet.attachmentId,
      messageId: packet.messageId,
      conversationId: packet.conversationId,
      name: initialName,
      mimeType: packet.mimeType || 'application/octet-stream',
      sizeBytes: typeof packet.sizeBytes === 'number' ? packet.sizeBytes : 0,
      totalChunks,
      viewOnly: Boolean(packet.viewOnly),
      chunks: new Array<ArrayBuffer | undefined>(totalChunks),
      receivedChunks: 0,
      receivedBytes: 0,
    };
    this.incomingAssemblies.set(packet.transferId, assembly);
    if (typeof packet.name === 'string' && packet.name.startsWith(E2EE_PREFIX)) {
      void decryptTextWithStatusAsync(packet.name).then((res) => {
        if (!res.locked && res.text) {
          assembly.name = res.text;
        }
      });
    }
    this.updateReceiveProgress(assembly, 'streaming');
  }

  public handleFileEndPacket(packet: Extract<WireControlPacket, { type: 'file-end' }>): void {
    const assembly = packet.transferId
      ? this.incomingAssemblies.get(packet.transferId)
      : undefined;
    if (assembly && assembly.receivedChunks >= assembly.totalChunks) {
      void this.finalizeIncomingAssembly(assembly);
    }
  }

  public async handleWireBinaryFrame(session: PeerSession, buffer: ArrayBuffer): Promise<void> {
    session.lastSeenAt = Date.now();
    const unpacked = unpackBinaryChunkFrame(buffer);
    if (!unpacked) return;

    const assembly = this.incomingAssemblies.get(unpacked.transferId);
    if (!assembly) return;
    if (unpacked.chunkIndex >= assembly.totalChunks) return;

    if (assembly.chunks[unpacked.chunkIndex] === undefined) {
      assembly.chunks[unpacked.chunkIndex] = unpacked.payload;
      assembly.receivedChunks += 1;
      assembly.receivedBytes += unpacked.payload.byteLength;
    }

    if (
      assembly.receivedChunks % 4 === 0 ||
      assembly.receivedChunks === assembly.totalChunks
    ) {
      this.updateReceiveProgress(assembly, 'streaming');
    }

    if (assembly.receivedChunks === assembly.totalChunks) {
      await this.finalizeIncomingAssembly(assembly);
    }
  }

  public async streamBlobToPeers(
    sessions: PeerSession[],
    blob: Blob,
    meta: {
      attachmentId: string;
      messageId?: string;
      conversationId?: string;
      fileName: string;
      displayFileName?: string;
      mimeType: string;
      viewOnly: boolean;
    }
  ): Promise<void> {
    const transferId = P2PRoomCrypto.makeFixedId('tr', 16);
    const totalBytes = blob.size;
    const allDirectWebRtc = sessions.every(
      (s) => Boolean(s.dc && s.dc.readyState === 'open')
    );
    const effectiveChunkSize = allDirectWebRtc ? P2P_CHUNK_SIZE_BYTES : RELAY_CHUNK_SIZE_BYTES;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / effectiveChunkSize));

    const updateProgress = (bytesSent: number, status: P2PTransferProgress['status']) => {
      const progressItem: P2PTransferProgress = {
        transferId,
        attachmentId: meta.attachmentId,
        messageId: meta.messageId,
        conversationId: meta.conversationId,
        fileName:
          meta.displayFileName ||
          (hasEncryptedOrLockedPrefix(meta.fileName)
            ? meta.mimeType.startsWith('image/')
              ? p2pT('p2p.fallback.image')
              : p2pT('p2p.fallback.file')
            : meta.fileName),
        mimeType: meta.mimeType,
        direction: 'send',
        bytesTransferred: bytesSent,
        totalBytes,
        progress: totalBytes > 0 ? Math.min(100, Math.round((bytesSent / totalBytes) * 100)) : 100,
        status,
      };
      if (status === 'streaming') {
        this.activeTransfers.set(transferId, progressItem);
      } else {
        this.activeTransfers.delete(transferId);
      }
      this.host.emitTransferProgress(progressItem);
      this.host.emitStatus();
    };

    updateProgress(0, 'streaming');

    try {
      const startPacket: WireControlPacket = {
        type: 'file-start',
        transferId,
        attachmentId: meta.attachmentId,
        messageId: meta.messageId,
        conversationId: meta.conversationId,
        name: meta.fileName,
        mimeType: meta.mimeType,
        sizeBytes: totalBytes,
        totalChunks,
        viewOnly: meta.viewOnly,
      };

      for (const session of sessions) {
        await this.enqueueSessionSend(session, () =>
          this.sendControlPacketToSession(session, startPacket)
        );
      }

      let bytesSent = 0;
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const aliveSessions = sessions.filter((s) => this.isSessionReady(s));
        if (aliveSessions.length === 0) {
          throw new Error(p2pT('p2p.error.peerDisconnected'));
        }
        const start = chunkIndex * effectiveChunkSize;
        const end = Math.min(totalBytes, start + effectiveChunkSize);
        const sliceBuffer = await blob.slice(start, end).arrayBuffer();
        const frame = packBinaryChunkFrame(transferId, chunkIndex, totalChunks, sliceBuffer);

        await Promise.all(
          aliveSessions.map((session) =>
            Promise.race([
              this.enqueueSessionSend(session, () =>
                this.sendBinaryFrameToSession(session, frame)
              ),
              new Promise<void>((resolve) => setTimeout(resolve, 6000)),
            ])
          )
        );

        bytesSent = end;
        if ((chunkIndex + 1) % 4 === 0 && chunkIndex + 1 < totalChunks) {
          await new Promise((r) => setTimeout(r, 15));
        }
        if (chunkIndex % 4 === 0 || chunkIndex === totalChunks - 1) {
          updateProgress(bytesSent, 'streaming');
        }
      }

      const endPacket: WireControlPacket = {
        type: 'file-end',
        transferId,
        attachmentId: meta.attachmentId,
        messageId: meta.messageId,
        conversationId: meta.conversationId,
      };

      for (const session of sessions) {
        await this.enqueueSessionSend(session, () =>
          this.sendControlPacketToSession(session, endPacket)
        );
      }

      updateProgress(totalBytes, 'completed');
    } catch (err) {
      this.host.setLastError(
        err instanceof Error ? err.message : p2pT('p2p.error.transferInterrupted')
      );
      updateProgress(0, 'error');
      throw err;
    }
  }

  public async sendControlPacketToSession(
    session: PeerSession,
    packet: WireControlPacket
  ): Promise<void> {
    const json = JSON.stringify(packet);
    if (json.length <= P2P_JSON_CHUNK_CHARS) {
      await this.sendRawStringFrameToSession(session, json);
      return;
    }

    const transferId = P2PRoomCrypto.makeFixedId('jck', 16);
    const total = Math.ceil(json.length / P2P_JSON_CHUNK_CHARS);
    for (let index = 0; index < total; index++) {
      const slice = json.slice(
        index * P2P_JSON_CHUNK_CHARS,
        (index + 1) * P2P_JSON_CHUNK_CHARS
      );
      const chunkEnvelope: WireJsonChunkEnvelope = {
        __p2pChunk: true,
        transferId,
        index,
        total,
        data: slice,
      };
      await this.sendRawStringFrameToSession(session, JSON.stringify(chunkEnvelope));
      if ((index + 1) % 4 === 0 && index + 1 < total) {
        await new Promise((r) => setTimeout(r, 15));
      }
    }
  }

  private updateReceiveProgress(
    assembly: IncomingFileAssembly,
    status: P2PTransferProgress['status']
  ): void {
    const progressItem: P2PTransferProgress = {
      transferId: assembly.transferId,
      attachmentId: assembly.attachmentId,
      messageId: assembly.messageId,
      conversationId: assembly.conversationId,
      fileName: hasEncryptedOrLockedPrefix(assembly.name)
        ? (assembly.mimeType || '').startsWith('image/')
          ? p2pT('p2p.fallback.image')
          : p2pT('p2p.fallback.file')
        : assembly.name,
      mimeType: assembly.mimeType,
      direction: 'receive',
      bytesTransferred: assembly.receivedBytes,
      totalBytes: assembly.sizeBytes,
      progress:
        assembly.sizeBytes > 0
          ? Math.min(100, Math.round((assembly.receivedBytes / assembly.sizeBytes) * 100))
          : 100,
      status,
    };

    if (status === 'streaming') {
      this.activeTransfers.set(assembly.transferId, progressItem);
    } else {
      this.activeTransfers.delete(assembly.transferId);
    }
    this.host.emitTransferProgress(progressItem);
    this.host.emitStatus();
  }

  private async finalizeIncomingAssembly(assembly: IncomingFileAssembly): Promise<void> {
    if (!this.incomingAssemblies.has(assembly.transferId)) return;
    this.incomingAssemblies.delete(assembly.transferId);

    const safeMime = assembly.mimeType || 'application/octet-stream';
    const orderedParts: BlobPart[] = [];
    for (let i = 0; i < assembly.totalChunks; i++) {
      const part = assembly.chunks[i];
      if (part) orderedParts.push(part);
    }

    const blob = new Blob(orderedParts, { type: safeMime });
    const objectUrl = registerAttachmentBlob(assembly.attachmentId, blob);

    let smallImageBase64 = '';
    if (
      (safeMime.startsWith('image/') || safeMime === 'application/pdf') &&
      blob.size <= 4 * 1024 * 1024
    ) {
      try {
        smallImageBase64 = await blobToBase64(blob);
      } catch {
        smallImageBase64 = '';
      }
    }

    const attachment: Attachment = {
      id: assembly.attachmentId,
      name: assembly.name || p2pT('p2p.fallback.attachment'),
      mimeType: safeMime,
      dataBase64: smallImageBase64,
      previewUrl: safeMime.startsWith('image/') ? objectUrl : undefined,
      blobUrl: objectUrl,
      sizeBytes: blob.size,
      viewOnly: assembly.viewOnly,
    };

    this.updateReceiveProgress(assembly, 'completed');
    this.host.emitAttachmentReceived({
      attachment,
      messageId: assembly.messageId,
      conversationId: this.host.getBoundConversationId() || undefined,
      peerId: assembly.peerId,
    });
  }

  private async waitForDataChannelDrain(dc: RTCDataChannel): Promise<void> {
    if (dc.bufferedAmount <= MAX_BUFFERED_AMOUNT || dc.readyState !== 'open') {
      return;
    }
    await new Promise<void>((resolve) => {
      const cleanup = () => {
        clearInterval(poll);
        clearTimeout(timeout);
        dc.removeEventListener('bufferedamountlow', onLow);
        resolve();
      };
      const poll = setInterval(() => {
        if (dc.bufferedAmount <= MAX_BUFFERED_AMOUNT || dc.readyState !== 'open') {
          cleanup();
        }
      }, 60);
      const timeout = setTimeout(cleanup, 900);
      const onLow = () => cleanup();
      dc.addEventListener('bufferedamountlow', onLow);
    });
  }

  private async sendRawStringFrameToSession(
    session: PeerSession,
    rawFrame: string
  ): Promise<void> {
    if (session.dc && session.dc.readyState === 'open') {
      await this.waitForDataChannelDrain(session.dc);
      session.dc.send(rawFrame);
      return;
    }
    const roomHash = this.host.getRoomHash();
    if (session.transport === 'encrypted-relay' && roomHash) {
      await this.host.sendSignal({
        roomHash,
        fromPeerId: this.host.getLocalPeerId(),
        toPeerId: session.peerId,
        displayName: this.host.getLocalSenderName(),
        senderName: this.host.getLocalSenderName(),
        avatar: this.host.getLocalSenderAvatar(),
        senderAvatar: this.host.getLocalSenderAvatar(),
        kind: 'relay-frame',
        frameData: rawFrame,
        ts: Date.now(),
      });
    }
  }

  private async sendBinaryFrameToSession(
    session: PeerSession,
    frame: ArrayBuffer
  ): Promise<void> {
    if (session.dc && session.dc.readyState === 'open') {
      await this.waitForDataChannelDrain(session.dc);
      session.dc.send(frame);
      return;
    }
    const roomHash = this.host.getRoomHash();
    if (session.transport === 'encrypted-relay' && roomHash) {
      const b64 = uint8ToBase64(new Uint8Array(frame));
      await this.host.sendSignal({
        roomHash,
        fromPeerId: this.host.getLocalPeerId(),
        toPeerId: session.peerId,
        displayName: this.host.getLocalSenderName(),
        senderName: this.host.getLocalSenderName(),
        avatar: this.host.getLocalSenderAvatar(),
        senderAvatar: this.host.getLocalSenderAvatar(),
        kind: 'relay-frame',
        frameBinaryBase64: b64,
        ts: Date.now(),
      });
    }
  }
}
