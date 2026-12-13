import type { Attachment, ChatMessage } from '../types/chat';
import { installGlobalFlightRecorder, logFlightEvent } from '../utils/flightRecorder';
import { getOrCreateMatrixelDeviceId } from '../constants/avatars';
import {
  E2EE_LOCKED_PLACEHOLDER,
  encryptText,
  hasEncryptedOrLockedPrefix,
  messageHasEncryptedOrLockedContent,
} from './chatSync';
import {
  decryptTextWithStatusAsync,
  E2EE_PREFIX,
  isE2EEActive,
  isE2EEEncryptedValue,
  isE2EELockedPlaceholder,
} from './cryptoService';

export const P2P_DATA_CHANNEL_LABEL = 'matrixel-p2p';
export const P2P_CHUNK_SIZE_BYTES = 32 * 1024; // 32 KB safe direct WebRTC DataChannel chunks
export const P2P_JSON_CHUNK_CHARS = 32_000; // 32 KB max JSON frame size before automatic chunking
const RELAY_CHUNK_SIZE_BYTES = 24 * 1024; // 24 KB chunks when using encrypted WSS relay fallback

export const P2P_ROOM_CODE_STORAGE_KEY = 'matrixel_p2p_room_code';
export const P2P_AUTOCONNECT_STORAGE_KEY = 'matrixel_p2p_autoconnect';
export const P2P_BOUND_CONV_ID_STORAGE_KEY = 'matrixel_p2p_bound_conv_id';

const MAX_BUFFERED_AMOUNT = 512 * 1024; // 512 KB send buffer high-water mark (Android + Desktop safe)
const BUFFERED_LOW_THRESHOLD = 128 * 1024; // 128 KB low-water mark
const BINARY_FRAME_MAGIC = 0x4d545842; // "MTXB"
const BINARY_HEADER_BYTES = 28; // 4 magic + 4 chunkIndex + 4 totalChunks + 16 transferId
const BROADCAST_CHANNEL_NAME = 'matrixel-p2p-signal-v2';

// Global serverless MQTT-over-WSS rendezvous brokers (zero registration, works across 4G/5G & foreign Wi-Fi)
const PUBLIC_MQTT_WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

// Additional WebTorrent WebSocket trackers for direct SDP pairing
const PUBLIC_WS_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
];

// Worldwide public STUN servers (Google + Twilio + Cloudflare)
const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const ROOM_WORDS_DE = [
  'Waldsee',
  'Bergpfad',
  'Nordlicht',
  'FuchsEule',
  'Sternwarte',
  'Alpenwind',
  'Bernstein',
  'Kometenflug',
];

export type P2PConnectionState =
  | 'disconnected'
  | 'signaling'
  | 'connecting'
  | 'connected'
  | 'error';

export interface P2PPeerInfo {
  peerId: string;
  displayName: string;
  senderName?: string;
  senderDeviceId?: string;
  joinedRoomAt?: number;
  avatar?: string;
  senderAvatar?: string;
  transport: 'webrtc' | 'encrypted-relay';
  connectedAt: number;
  isPickingMedia?: boolean;
}

export interface P2PPeerLifecycleEvent {
  kind: 'connected' | 'disconnected';
  peer: P2PPeerInfo;
  reason?: 'open' | 'close' | 'disconnect' | 'error' | 'bye' | 'timeout';
}

export interface P2PTransferProgress {
  transferId: string;
  attachmentId: string;
  messageId?: string;
  conversationId?: string;
  fileName: string;
  mimeType: string;
  direction: 'send' | 'receive';
  bytesTransferred: number;
  totalBytes: number;
  progress: number; // 0..100
  status: 'streaming' | 'completed' | 'error';
}

export type ConferenceAiMode = 'host_only' | 'everyone' | 'paused';

export interface P2PRoomSyncEvent {
  conversationId: string;
  conversationTitle: string;
  aiMode: ConferenceAiMode;
  hostDeviceId: string;
  hostPriority: number;
  messages: ChatMessage[];
}

export interface P2PStatusSnapshot {
  connectionState: P2PConnectionState;
  roomCode: string | null;
  boundConversationId: string | null;
  localPeerId: string;
  localDeviceId: string;
  connectedPeers: P2PPeerInfo[];
  activeTransfers: P2PTransferProgress[];
  lastError: string | null;
  isRoomHost: boolean;
  aiMode: ConferenceAiMode;
  hostDeviceId: string | null;
  mutedPeerDeviceIds: string[];
  localAiMutedByHost: boolean;
}

export interface P2PIncomingMessageEvent {
  message: ChatMessage;
  conversationId?: string;
  conversationTitle?: string;
  rawEncryptedTitle?: string;
  peer: P2PPeerInfo;
}

export interface P2PIncomingAttachmentEvent {
  attachment: Attachment;
  messageId?: string;
  conversationId?: string;
  peerId: string;
}

export interface P2PLocalProfile {
  displayName?: string;
  senderName?: string;
  senderDeviceId?: string;
  joinedRoomAt?: number;
  avatar?: string;
  senderAvatar?: string;
}

// ============================================================================
// Persistent Room Code Helpers
// ============================================================================

export function getStoredP2PRoomCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(P2P_ROOM_CODE_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredP2PRoomCode(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = code.trim();
    if (clean) {
      window.localStorage.setItem(P2P_ROOM_CODE_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(P2P_ROOM_CODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isP2PAutoConnectEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(P2P_AUTOCONNECT_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setP2PAutoConnectEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.localStorage.setItem(P2P_AUTOCONNECT_STORAGE_KEY, 'true');
    } else {
      window.localStorage.removeItem(P2P_AUTOCONNECT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredP2PBoundConvId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(P2P_BOUND_CONV_ID_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredP2PBoundConvId(convId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = convId.trim();
    if (clean) {
      window.localStorage.setItem(P2P_BOUND_CONV_ID_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(P2P_BOUND_CONV_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

// ============================================================================
// In-Memory Blob Store for Zero-Copy Large Attachments (up to 250 MB+)
// ============================================================================

interface StoredBlobEntry {
  blob: Blob;
  compactBlob?: Blob;
  objectUrl: string;
  createdAt: number;
}

const MAX_STORED_BLOBS = 64;
const attachmentBlobMap = new Map<string, StoredBlobEntry>();

export function registerAttachmentBlob(attachmentId: string, blob: Blob): string {
  const existing = attachmentBlobMap.get(attachmentId);
  if (existing && existing.blob === blob) {
    return existing.objectUrl;
  }
  if (existing && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(existing.objectUrl);
    } catch {
      // Ignore revoke errors
    }
  }

  const objectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(blob)
      : '';

  attachmentBlobMap.set(attachmentId, {
    blob,
    objectUrl,
    createdAt: Date.now(),
  });

  if (attachmentBlobMap.size > MAX_STORED_BLOBS) {
    const oldestKey = attachmentBlobMap.keys().next().value;
    if (oldestKey && oldestKey !== attachmentId) {
      const evicted = attachmentBlobMap.get(oldestKey);
      if (evicted?.objectUrl && typeof URL !== 'undefined') {
        try {
          URL.revokeObjectURL(evicted.objectUrl);
        } catch {
          // Ignore revoke errors
        }
      }
      attachmentBlobMap.delete(oldestKey);
    }
  }

  return objectUrl;
}

export function registerCompactAttachmentBlob(attachmentId: string, compactBlob: Blob): void {
  const existing = attachmentBlobMap.get(attachmentId);
  if (existing && compactBlob.size > 0) existing.compactBlob = compactBlob;
}

export function getAttachmentBlob(attachmentId: string, preferCompact = false): Blob | undefined {
  const entry = attachmentBlobMap.get(attachmentId);
  if (!entry) return undefined;
  if (preferCompact && entry.compactBlob && entry.compactBlob.size > 0) return entry.compactBlob;
  return entry.blob;
}

export function getAttachmentObjectUrl(attachmentId: string): string | undefined {
  const url = attachmentBlobMap.get(attachmentId)?.objectUrl;
  return url || undefined;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk))));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] || '' : base64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToUint8(base64);
  return new Blob([bytes.buffer as ArrayBuffer], { type: mimeType || 'application/octet-stream' });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  return uint8ToBase64(new Uint8Array(buf));
}

async function resolveAttachmentBinaryBlob(att: Attachment): Promise<Blob | null> {
  const cached = getAttachmentBlob(att.id, !att.sendOriginalQuality);
  if (cached) return cached;

  if (att.blobUrl && typeof fetch === 'function') {
    try {
      const res = await fetch(att.blobUrl);
      if (res.ok) {
        const b = await res.blob();
        registerAttachmentBlob(att.id, b);
        return b;
      }
    } catch {
      // Fallback below
    }
  }

  if (att.dataBase64) {
    try {
      const b = base64ToBlob(att.dataBase64, att.mimeType);
      registerAttachmentBlob(att.id, b);
      return b;
    } catch {
      return null;
    }
  }

  if (att.previewUrl && att.previewUrl.startsWith('data:')) {
    try {
      const b = base64ToBlob(att.previewUrl, att.mimeType);
      registerAttachmentBlob(att.id, b);
      return b;
    } catch {
      return null;
    }
  }

  return null;
}

// ============================================================================
// Crypto / Room Hash / End-to-End AES-256-GCM Signaling & Relay Encryption
// ============================================================================

export function generateRoomCode(): string {
  const word = ROOM_WORDS_DE[Math.floor(Math.random() * ROOM_WORDS_DE.length)] || 'Waldsee';
  const suffix = Math.floor(10 + Math.random() * 90);
  return `${word}-${suffix}`;
}

function normalizeRoomCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

async function sha256Hex(input: string, byteLen = 32): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`matrixel-p2p-room-v2:${input}`)
      );
      const arr = Array.from(new Uint8Array(digest).slice(0, byteLen));
      return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback hash below
    }
  }
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex =
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0') +
    ((~h1) >>> 0).toString(16).padStart(8, '0') +
    ((~h2) >>> 0).toString(16).padStart(8, '0') +
    ((h1 + h2) >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ ~h2) >>> 0).toString(16).padStart(8, '0') +
    ((~h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  return hex.slice(0, byteLen * 2);
}

async function deriveRoomAesKey(normalizedRoom: string, roomHash: string): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') {
    return null;
  }
  try {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(`matrixel-p2p-e2e-key-v2:${normalizedRoom}`),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: enc.encode(`matrixel-p2p-salt-v2:${roomHash}`),
        iterations: 10_000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

async function encryptRoomJson(key: CryptoKey | null, plainJson: string): Promise<string | null> {
  if (!key || typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plainJson);
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    return `${uint8ToBase64(iv)}.${uint8ToBase64(new Uint8Array(cipherBuf))}`;
  } catch {
    return null;
  }
}

async function decryptRoomJson(key: CryptoKey | null, packed: string): Promise<string | null> {
  if (!key || typeof crypto === 'undefined' || !crypto.subtle) return null;
  const dotIdx = packed.indexOf('.');
  if (dotIdx <= 0) return null;
  try {
    const iv = base64ToUint8(packed.slice(0, dotIdx));
    const cipher = base64ToUint8(packed.slice(dotIdx + 1));
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      cipher.buffer as ArrayBuffer
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

function hexToTrackerBinaryString(hexStr: string): string {
  const clean = hexStr.slice(0, 40).padEnd(40, '0');
  let out = '';
  for (let i = 0; i < 40; i += 2) {
    out += String.fromCharCode(Number.parseInt(clean.slice(i, i + 2), 16) || 0);
  }
  return out;
}

function makeFixedId(prefix = 'p', len = 20): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random()
          .toString(36)
          .slice(2, 12)}`;
  return `${prefix}${rand}`.slice(0, len).padEnd(len, '0');
}

function encodeHandshakeToken(payload: ManualHandshakeBundle): string {
  const json = JSON.stringify(payload);
  const utf8 = new TextEncoder().encode(json);
  const b64Url = uint8ToBase64(utf8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `MTX1:${b64Url}`;
}

function decodeHandshakeToken(rawCode: string): ManualHandshakeBundle {
  const trimmed = rawCode.trim();
  const body = trimmed.startsWith('MTX1:') ? trimmed.slice(5).trim() : trimmed;
  const padded = body.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const b64 = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  const bytes = base64ToUint8(b64);
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as ManualHandshakeBundle;
  if (
    !parsed ||
    (parsed.kind !== 'offer' && parsed.kind !== 'answer') ||
    !parsed.sdp ||
    !parsed.peerId
  ) {
    throw new Error('Ungültiger P2P-Kopplungscode.');
  }
  return parsed;
}

// ============================================================================
// Lightweight Zero-Dependency MQTT 3.1.1 over WSS Client for Global Signaling
// ============================================================================

function encodeMqttRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = len >>> 0;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) {
      encodedByte |= 0x80;
    }
    out.push(encodedByte);
  } while (x > 0);
  return out;
}

function encodeMqttUtf8(str: string): Uint8Array {
  const bytes = new TextEncoder().encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >>> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildMqttConnectPacket(clientId: string): ArrayBuffer {
  const protoName = encodeMqttUtf8('MQTT');
  const varHeader = new Uint8Array(protoName.length + 4);
  varHeader.set(protoName, 0);
  varHeader[protoName.length] = 0x04; // MQTT v3.1.1
  varHeader[protoName.length + 1] = 0x02; // Clean session
  varHeader[protoName.length + 2] = 0x00;
  varHeader[protoName.length + 3] = 0x1e; // Keepalive 30s

  const payload = encodeMqttUtf8(clientId);
  const remLenBytes = encodeMqttRemainingLength(varHeader.length + payload.length);
  const pkt = new Uint8Array(1 + remLenBytes.length + varHeader.length + payload.length);
  pkt[0] = 0x10; // CONNECT
  pkt.set(remLenBytes, 1);
  pkt.set(varHeader, 1 + remLenBytes.length);
  pkt.set(payload, 1 + remLenBytes.length + varHeader.length);
  return pkt.buffer as ArrayBuffer;
}

function buildMqttSubscribePacket(topic: string, packetId = 1): ArrayBuffer {
  const topicBytes = encodeMqttUtf8(topic);
  const bodyLen = 2 + topicBytes.length + 1;
  const remLenBytes = encodeMqttRemainingLength(bodyLen);
  const pkt = new Uint8Array(1 + remLenBytes.length + bodyLen);
  pkt[0] = 0x82; // SUBSCRIBE (QoS 1 header bit required by spec)
  pkt.set(remLenBytes, 1);
  const offset = 1 + remLenBytes.length;
  pkt[offset] = (packetId >>> 8) & 0xff;
  pkt[offset + 1] = packetId & 0xff;
  pkt.set(topicBytes, offset + 2);
  pkt[offset + 2 + topicBytes.length] = 0x00; // Requested QoS 0
  return pkt.buffer as ArrayBuffer;
}

function buildMqttPublishPacket(topic: string, messageUtf8: string): ArrayBuffer {
  const topicBytes = encodeMqttUtf8(topic);
  const msgBytes = new TextEncoder().encode(messageUtf8);
  const bodyLen = topicBytes.length + msgBytes.length;
  const remLenBytes = encodeMqttRemainingLength(bodyLen);
  const pkt = new Uint8Array(1 + remLenBytes.length + bodyLen);
  pkt[0] = 0x30; // PUBLISH QoS 0, retain=0
  pkt.set(remLenBytes, 1);
  const offset = 1 + remLenBytes.length;
  pkt.set(topicBytes, offset);
  pkt.set(msgBytes, offset + topicBytes.length);
  return pkt.buffer as ArrayBuffer;
}

class LightweightMqttWssChannel {
  private ws: WebSocket | null = null;
  private ready = false;
  private closed = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private rxBuffer: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  private pendingQueue: string[] = [];

  constructor(
    private readonly brokerUrl: string,
    private readonly topic: string,
    private readonly clientId: string,
    private readonly onPayload: (payloadText: string) => void
  ) {
    this.connect();
  }

  public ensureConnected(): void {
    if (this.closed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connect();
  }

  private connect(): void {
    if (this.closed || typeof WebSocket === 'undefined') return;
    try {
      const ws = new WebSocket(this.brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (this.closed || ws.readyState !== WebSocket.OPEN) return;
        ws.send(buildMqttConnectPacket(this.clientId));
      };

      ws.onmessage = (ev) => {
        if (this.closed) return;
        if (ev.data instanceof ArrayBuffer) {
          this.appendRxBytes(new Uint8Array(ev.data));
        } else if (ev.data instanceof Blob) {
          void ev.data.arrayBuffer().then((buf) => {
            if (!this.closed) this.appendRxBytes(new Uint8Array(buf));
          });
        }
      };

      ws.onerror = () => {
        // Silent: multiple brokers + HTTP/SSE + WS trackers run in parallel
      };

      ws.onclose = () => {
        this.ready = false;
        this.rxBuffer = new Uint8Array(0);
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.closed && !this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.closed) {
              this.connect();
            }
          }, 2200);
        }
      };
    } catch {
      // Ignore WebSocket creation error
    }
  }

  private appendRxBytes(chunk: Uint8Array<ArrayBufferLike>): void {
    if (this.rxBuffer.length === 0) {
      this.rxBuffer = chunk;
    } else {
      const merged = new Uint8Array(this.rxBuffer.length + chunk.length);
      merged.set(this.rxBuffer, 0);
      merged.set(chunk, this.rxBuffer.length);
      this.rxBuffer = merged;
    }
    this.drainFrames();
  }

  private drainFrames(): void {
    while (this.rxBuffer.length >= 2) {
      const packetType = this.rxBuffer[0]! & 0xf0;
      const flags = this.rxBuffer[0]! & 0x0f;
      let multiplier = 1;
      let remLen = 0;
      let idx = 1;
      let completeLengthHeader = false;

      while (idx < this.rxBuffer.length && idx <= 4) {
        const encodedByte = this.rxBuffer[idx]!;
        remLen += (encodedByte & 0x7f) * multiplier;
        multiplier *= 128;
        idx += 1;
        if ((encodedByte & 0x80) === 0) {
          completeLengthHeader = true;
          break;
        }
      }

      if (!completeLengthHeader) return;
      const totalFrameLen = idx + remLen;
      if (this.rxBuffer.length < totalFrameLen) return;

      const body = this.rxBuffer.subarray(idx, totalFrameLen);
      this.rxBuffer = this.rxBuffer.slice(totalFrameLen);

      if (packetType === 0x20) {
        // CONNACK
        if (body.length >= 2 && body[1] === 0 && this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(buildMqttSubscribePacket(this.topic, 1));
          this.ready = true;
          this.startKeepAlive();
          const queued = this.pendingQueue.splice(0, this.pendingQueue.length);
          for (const msg of queued) {
            this.publish(msg);
          }
        }
      } else if (packetType === 0x30) {
        // PUBLISH
        if (body.length < 2) continue;
        const topicLen = (body[0]! << 8) | body[1]!;
        let payloadOffset = 2 + topicLen;
        const qos = (flags >>> 1) & 0x03;
        if (qos > 0) {
          payloadOffset += 2; // Packet Identifier
        }
        if (payloadOffset <= body.length) {
          const text = new TextDecoder().decode(body.subarray(payloadOffset));
          this.onPayload(text);
        }
      }
    }
  }

  private startKeepAlive(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (!this.closed && this.ready && this.ws?.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
        } catch {
          // Ignore send error
        }
      }
    }, 20_000);
  }

  public publish(messageUtf8: string): void {
    if (this.closed) return;
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.pendingQueue.length < 24) {
        this.pendingQueue.push(messageUtf8);
      }
      return;
    }
    try {
      this.ws.send(buildMqttPublishPacket(this.topic, messageUtf8));
    } catch {
      // Ignore transient publish failure
    }
  }

  public close(): void {
    this.closed = true;
    this.ready = false;
    this.pendingQueue = [];
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
        }
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
  }
}

// ============================================================================
// Wire Protocol Types
// ============================================================================

interface ManualHandshakeBundle {
  v: 1;
  kind: 'offer' | 'answer';
  peerId: string;
  displayName: string;
  senderName?: string;
  senderDeviceId?: string;
  joinedRoomAt?: number;
  avatar?: string;
  senderAvatar?: string;
  sdp: RTCSessionDescriptionInit;
}

interface SignalInnerPayload {
  displayName: string;
  senderName?: string;
  senderDeviceId?: string;
  joinedRoomAt?: number;
  avatar?: string;
  senderAvatar?: string;
  kind: 'hello' | 'offer' | 'answer' | 'ice' | 'bye' | 'relay-frame';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  frameData?: string;
  frameBinaryBase64?: string;
}

interface SignalOuterEnvelope {
  msgId: string;
  roomHash: string;
  fromPeerId: string;
  joinedRoomAt?: number;
  toPeerId?: string;
  enc?: string; // AES-256-GCM encrypted SignalInnerPayload
  plain?: SignalInnerPayload; // Only used if WebCrypto is unavailable in insecure HTTP LAN
  ts: number;
}

interface SignalEnvelope extends SignalInnerPayload {
  msgId: string;
  roomHash: string;
  fromPeerId: string;
  toPeerId?: string;
  ts: number;
}

interface WireAttachmentManifest {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  viewOnly?: boolean;
  textContent?: string;
  hasBinaryStream: boolean;
}

interface WireJsonChunkEnvelope {
  __p2pChunk: true;
  transferId: string;
  index: number;
  total: number;
  data: string;
}

type WireControlPacket =
  | {
      type: 'peer-hello';
      peerId: string;
      displayName: string;
      senderName?: string;
      senderDeviceId?: string;
  joinedRoomAt?: number;
      avatar?: string;
      senderAvatar?: string;
    }
  | {
      type: 'ping';
      ts: number;
      holdGraceMs?: number;
      pickingMedia?: boolean;
    }
  | {
      type: 'pong';
      ts: number;
    }
  | {
      type: 'chat-message';
      conversationId?: string;
      conversationTitle?: string;
      message: Omit<ChatMessage, 'attachments'> & {
        attachments?: WireAttachmentManifest[];
      };
    }
  | {
      type: 'file-start';
      transferId: string;
      attachmentId: string;
      messageId?: string;
      conversationId?: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
      totalChunks: number;
      viewOnly: boolean;
    }
  | {
      type: 'file-end';
      transferId: string;
      attachmentId: string;
      messageId?: string;
      conversationId?: string;
    }
  | {
      type: 'notes-todo-sync';
      boardPayload: string;
    }
  | {
      type: 'room-sync';
      notesTodoBoardPayload?: string;
      conversationId: string;
      conversationTitle: string;
      aiMode: ConferenceAiMode;
      hostDeviceId: string;
      hostPriority: number;
      forceTakeover?: boolean;
      messages: ChatMessage[];
    }
  | {
      type: 'peer-moderation';
      action: 'kick' | 'mute_ai' | 'unmute_ai';
      targetPeerId?: string;
      targetDeviceId?: string;
      hostName?: string;
    };

interface IncomingFileAssembly {
  transferId: string;
  peerId: string;
  attachmentId: string;
  messageId?: string;
  conversationId?: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  totalChunks: number;
  viewOnly: boolean;
  chunks: Array<ArrayBuffer | undefined>;
  receivedChunks: number;
  receivedBytes: number;
}

interface PeerSession {
  peerId: string;
  displayName: string;
  deviceId?: string;
  avatar?: string;
  pc: RTCPeerConnection | null;
  dc: RTCDataChannel | null;
  transport: 'webrtc' | 'encrypted-relay';
  connectedAt: number;
  lastSeenAt: number;
  graceUntil?: number;
  pickingMediaUntil?: number;
  everOpenedWebRtc?: boolean;
  notifiedConnected?: boolean;
  helloAnnounceTimer?: ReturnType<typeof setTimeout> | null;
  disconnectRecoveryTimer?: ReturnType<typeof setTimeout> | null;
  pendingIce: RTCIceCandidateInit[];
  fallbackTimer: ReturnType<typeof setTimeout> | null;
  sendQueue: Promise<void>;
}

function packBinaryChunkFrame(
  transferId: string,
  chunkIndex: number,
  totalChunks: number,
  payload: ArrayBuffer
): ArrayBuffer {
  const out = new ArrayBuffer(BINARY_HEADER_BYTES + payload.byteLength);
  const view = new DataView(out);
  view.setUint32(0, BINARY_FRAME_MAGIC, false);
  view.setUint32(4, chunkIndex >>> 0, false);
  view.setUint32(8, totalChunks >>> 0, false);

  const bytes = new Uint8Array(out);
  const cleanId = transferId.slice(0, 16).padEnd(16, ' ');
  for (let i = 0; i < 16; i++) {
    bytes[12 + i] = cleanId.charCodeAt(i) & 0xff;
  }
  bytes.set(new Uint8Array(payload), BINARY_HEADER_BYTES);
  return out;
}

function unpackBinaryChunkFrame(buffer: ArrayBuffer): {
  transferId: string;
  chunkIndex: number;
  totalChunks: number;
  payload: ArrayBuffer;
} | null {
  if (buffer.byteLength < BINARY_HEADER_BYTES) return null;
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== BINARY_FRAME_MAGIC) return null;
  const chunkIndex = view.getUint32(4, false);
  const totalChunks = view.getUint32(8, false);
  const idBytes = new Uint8Array(buffer, 12, 16);
  let transferId = '';
  for (let i = 0; i < 16; i++) {
    transferId += String.fromCharCode(idBytes[i]);
  }
  return {
    transferId: transferId.trim(),
    chunkIndex,
    totalChunks,
    payload: buffer.slice(BINARY_HEADER_BYTES),
  };
}

// ============================================================================
// Worldwide P2P Sync Engine (WebRTC DataChannel + Global WSS/STUN + Encrypted Fallback)
// ============================================================================

export class P2PSyncEngine {
  private readonly localPeerId: string = makeFixedId('mtx', 20);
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
  private localSuspendGraceUntil = 0;
  private visibilityReconnectInFlight = false;

  private peers = new Map<string, PeerSession>();
  private manualPendingPeer: PeerSession | null = null;
  private incomingAssemblies = new Map<string, IncomingFileAssembly>();
  private incomingJsonChunks = new Map<string, string[]>();
  private incomingJsonChunkMeta = new Map<
    string,
    { received: number; total: number; updatedAt: number }
  >();
  private activeTransfers = new Map<string, P2PTransferProgress>();
  private mutedPeerDeviceIds = new Set<string>();
  private localAiMutedByHost = false;
  private seenSignalIds = new Set<string>();

  private broadcastChannel: BroadcastChannel | null = null;
  private sseSource: EventSource | null = null;
  private ramPollTimer: ReturnType<typeof setInterval> | null = null;
  private ramPollCursor = 0;
  private helloBeaconTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private mqttChannels: LightweightMqttWssChannel[] = [];
  private trackerSockets: WebSocket[] = [];
  private trackerAnnounceTimer: ReturnType<typeof setInterval> | null = null;
  private trackerPendingOffers = new Map<
    string,
    { pc: RTCPeerConnection; dc: RTCDataChannel; offerId: string }
  >();

  private statusListeners = new Set<(status: P2PStatusSnapshot) => void>();
  private messageListeners = new Set<(event: P2PIncomingMessageEvent) => void>();
  private attachmentListeners = new Set<(event: P2PIncomingAttachmentEvent) => void>();
  private transferListeners = new Set<(progress: P2PTransferProgress) => void>();
  private peerLifecycleListeners = new Set<(event: P2PPeerLifecycleEvent) => void>();
  private pendingOutboundMessages: Array<{ message: ChatMessage; meta?: { conversationId?: string; conversationTitle?: string }; queuedAt: number }> = [];
  private flushingOutbound = false;

  constructor() {
    this.installLifecycleAndFilePickerGuards();
  }

  private installLifecycleAndFilePickerGuards(): void {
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

    // Prevent P2P drops when Android opens the native <input type="file"> chooser
    const proto = typeof HTMLInputElement !== 'undefined' ? HTMLInputElement.prototype : null;
    if (proto && !(proto as unknown as { __mxFileHooked?: boolean }).__mxFileHooked) {
      const origClick = proto.click;
      Object.defineProperty(proto, '__mxFileHooked', { value: true, configurable: true });
      proto.click = function (this: HTMLInputElement) {
        if (this && this.type === 'file') {
          try { p2pSync.enterFilePickerOrBackgroundGrace(180_000, true); } catch { /* noop */ }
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
    logFlightEvent('P2P', `graceStart dur=${Math.round(durationMs / 1000)}s pickingMedia=${pickingMedia}`);
    const until = Date.now() + Math.max(15_000, durationMs);
    this.localSuspendGraceUntil = Math.max(this.localSuspendGraceUntil, until);
    for (const session of this.peers.values()) {
      session.graceUntil = Math.max(session.graceUntil ?? 0, until);
      session.lastSeenAt = Date.now();
    }
    if (this.roomCode || this.getReadySessions().length > 0) {
      this.broadcastControlPacket({
        type: 'ping',
        ts: Date.now(),
        holdGraceMs: durationMs,
        ...(pickingMedia ? { pickingMedia: true } : {}),
      });
    }
  }

  private async handleVisibilityResumed(): Promise<void> {
    if (this.visibilityReconnectInFlight) return;
    const now = Date.now();
    this.localSuspendGraceUntil = Math.max(this.localSuspendGraceUntil, now + 12_000);

    for (const session of this.peers.values()) {
      session.lastSeenAt = now;
    }

    const activeOrSavedRoom = (
      this.roomCode ||
      (isP2PAutoConnectEnabled() ? this.lastKnownRoomCode || getStoredP2PRoomCode() : '')
    ).trim();
    if (!activeOrSavedRoom) return;

    this.visibilityReconnectInFlight = true;
    try {
      // If signaling was active, revive any closed MQTT/SSE sockets and send a silent hello + ping
      if (this.roomCode && this.roomHash) {
        for (const mqtt of this.mqttChannels) {
          mqtt.ensureConnected();
        }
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
          this.startHttpRamSignaling(this.roomHash);
        }

        const ready = this.getReadySessions();
        if (ready.length > 0) {
          for (const session of ready) {
            void this.enqueueSessionSend(session, () =>
              this.sendControlPacketToSession(session, { type: 'ping', ts: Date.now(), pickingMedia: false })
            );
          }
          void this.flushPendingOutboundMessages();
        }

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
      } else {
        // Silently re-join the active room if the connection dropped while Android was paused
        await this.reconnectRoom(undefined, { silent: true });
      }
    } catch {
      // Silent background recovery attempt
    } finally {
      this.visibilityReconnectInFlight = false;
    }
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
      activeTransfers: Array.from(this.activeTransfers.values()),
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

  public async broadcastRoomSync(payload: {
    conversationId: string;
    conversationTitle: string;
    messages: ChatMessage[];
    forceTakeover?: boolean;
  }): Promise<void> {
    const readySessions = this.getReadySessions();
    if (readySessions.length === 0) return;
    const e2eeOn = isE2EEActive();
    const rawTitle = (payload.conversationTitle || 'Konferenz-Chat').trim();
    const wireTitle = !isE2EELockedPlaceholder(rawTitle) && !(!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle))
      ? await encryptText(rawTitle)
      : rawTitle;

    const recentSlice = (payload.messages || []).filter((m) => m && m.type !== 'system_notice').slice(-35);
    const wireMessages: ChatMessage[] = [];
    for (const m of recentSlice) {
    payload = { ...payload, messages: (payload.messages ?? []).filter((m) => !m?.isPrivateWhisper) };
      if (!e2eeOn && messageHasEncryptedOrLockedContent(m)) continue;
      const rawC = m.content || '';
      const wireC = isE2EELockedPlaceholder(rawC) && isE2EEEncryptedValue(m._rawEncryptedContent)
        ? m._rawEncryptedContent!
        : await encryptText(rawC);
      const slimAtts = (m.attachments || []).map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        viewOnly: a.viewOnly,
        dataBase64: (a.dataBase64 || '').length <= 160000 ? (a.dataBase64 || '') : '',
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
    } catch { /* ignore */ }

    const pkt: WireControlPacket = {
      type: 'room-sync',
      conversationId: payload.conversationId,
      conversationTitle: wireTitle,
      aiMode: this.aiMode,
      hostDeviceId: this.getLocalDeviceId(),
      hostPriority: this.hostPriority,
      forceTakeover: payload.forceTakeover,
      messages: wireMessages,
      notesTodoBoardPayload: wireBoardPayload,
    };
    await Promise.allSettled(
      readySessions.map((session) => this.sendControlPacketToSession(session, pkt))
    );
  }

  public async broadcastNotesTodoBoard(rawBoardJson?: string): Promise<void> {
    const readySessions = this.getReadySessions();
    if (readySessions.length === 0) return;
    try {
      const jsonStr =
        rawBoardJson ||
        (typeof window !== 'undefined' ? window.localStorage.getItem('matrixel_notes_todo_board_v1') : null);
      if (!jsonStr) return;
      const wirePayload = await encryptText(jsonStr);
      const pkt: WireControlPacket = {
        type: 'notes-todo-sync',
        boardPayload: wirePayload,
      };
      await Promise.allSettled(
        readySessions.map((session) => this.sendControlPacketToSession(session, pkt))
      );
    } catch {
      // ignore transient p2p board sync error
    }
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
    const normalized = normalizeRoomCode(cleanDisplayCode);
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

    const fullRoomHash = await sha256Hex(normalized, 32);
    const aesKey = await deriveRoomAesKey(normalized, fullRoomHash);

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
    this.ramPollCursor = 0;
    this.lastError = null;
    this.connectionState = 'signaling';
    this.emitStatus();

    this.startBroadcastChannelSignaling(fullRoomHash);
    this.startHttpRamSignaling(fullRoomHash);
    this.startGlobalMqttWssSignaling(fullRoomHash);
    this.startWebSocketTrackerSignaling(fullRoomHash);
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
      for (const mqtt of this.mqttChannels) {
        mqtt.ensureConnected();
      }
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

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.ramPollTimer) {
      clearInterval(this.ramPollTimer);
      this.ramPollTimer = null;
    }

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

    for (const ch of this.mqttChannels) {
      ch.close();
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

    if (this.manualPendingPeer) {
      this.cleanupSession(this.manualPendingPeer);
      this.manualPendingPeer = null;
    }

    for (const session of this.peers.values()) {
      this.cleanupSession(session);
    }
    this.peers.clear();
    this.incomingAssemblies.clear();
    this.incomingJsonChunks.clear();
    this.incomingJsonChunkMeta.clear();
    this.activeTransfers.clear();
    this.mutedPeerDeviceIds.clear();
    this.localAiMutedByHost = false;
    this.seenSignalIds.clear();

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

  public async createManualOffer(profile?: P2PLocalProfile): Promise<string> {
    if (profile) {
      this.setLocalProfile(profile);
    }
    if (this.manualPendingPeer) {
      this.cleanupSession(this.manualPendingPeer);
      this.manualPendingPeer = null;
    }

    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC wird in diesem Browser nicht unterstützt.');
    }

    this.lastError = null;
    this.connectionState = 'signaling';
    this.emitStatus();
    this.ensureHeartbeatRunning();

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

    this.bindPeerConnectionEvents(session, false);
    this.bindDataChannelEvents(session, dc);
    this.manualPendingPeer = session;

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.waitForIceGatheringComplete(pc, 2500);

    const localDesc = pc.localDescription;
    if (!localDesc) {
      throw new Error('Lokales WebRTC-Offer konnte nicht erzeugt werden.');
    }

    return encodeHandshakeToken({
      v: 1,
      kind: 'offer',
      peerId: this.localPeerId,
      displayName: this.getLocalSenderName(),
      senderName: this.getLocalSenderName(),
      senderDeviceId: this.getLocalDeviceId(),
      avatar: this.getLocalSenderAvatar(),
      senderAvatar: this.getLocalSenderAvatar(),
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
      this.setLocalProfile(profile);
    }
    const bundle = decodeHandshakeToken(offerCode);
    if (bundle.kind !== 'offer') {
      throw new Error('Dies ist ein Antwort-Code. Bitte füge einen Einladungs-Code (Offer) ein.');
    }

    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC wird in diesem Browser nicht unterstützt.');
    }

    this.lastError = null;
    this.connectionState = 'connecting';
    this.emitStatus();
    this.ensureHeartbeatRunning();

    const existing = this.peers.get(bundle.peerId);
    if (existing) {
      this.cleanupSession(existing);
      this.peers.delete(bundle.peerId);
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

    this.peers.set(bundle.peerId, session);
    this.bindPeerConnectionEvents(session, false);
    pc.ondatachannel = (ev) => {
      session.dc = ev.channel;
      this.bindDataChannelEvents(session, ev.channel);
    };

    await pc.setRemoteDescription(new RTCSessionDescription(bundle.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitForIceGatheringComplete(pc, 2500);

    const localDesc = pc.localDescription;
    if (!localDesc) {
      throw new Error('Lokale WebRTC-Antwort konnte nicht erzeugt werden.');
    }

    return encodeHandshakeToken({
      v: 1,
      kind: 'answer',
      peerId: this.localPeerId,
      displayName: this.getLocalSenderName(),
      senderName: this.getLocalSenderName(),
      senderDeviceId: this.getLocalDeviceId(),
      avatar: this.getLocalSenderAvatar(),
      senderAvatar: this.getLocalSenderAvatar(),
      sdp: {
        type: localDesc.type,
        sdp: localDesc.sdp,
      },
    });
  }

  public async completeManualHandshake(answerCode: string): Promise<void> {
    const bundle = decodeHandshakeToken(answerCode);
    if (bundle.kind !== 'answer') {
      throw new Error(
        'Ungültiger Antwort-Code. Bitte den erzeugten Antwort-Code des Partners einfügen.'
      );
    }
    const pending = this.manualPendingPeer;
    if (!pending || !pending.pc) {
      throw new Error(
        'Kein offenes Einladungs-Angebot vorhanden. Bitte zuerst einen Einladungs-Code erstellen.'
      );
    }

    this.manualPendingPeer = null;
    pending.peerId = bundle.peerId;
    pending.displayName = bundle.senderName || bundle.displayName || 'Peer';
    pending.deviceId = bundle.senderDeviceId;
    pending.avatar = bundle.senderAvatar ?? bundle.avatar;
    pending.lastSeenAt = Date.now();
    this.peers.set(bundle.peerId, pending);

    this.connectionState = 'connecting';
    this.emitStatus();
    this.ensureHeartbeatRunning();

    await pending.pc.setRemoteDescription(new RTCSessionDescription(bundle.sdp));
  }

  // --------------------------------------------------------------------------
  // Real-Time Chat Messages & 32 KB Chunked Binary Streaming (Single-Chat Isolated!)
  // --------------------------------------------------------------------------

  public async sendChatMessage(
    message: ChatMessage,
    meta?: { conversationId?: string; conversationTitle?: string }
  ): Promise<void> {
    if ((message as { isPrivateWhisper?: boolean })?.isPrivateWhisper) return;
    if (message?.isPrivateWhisper) {
      return;
    }
    // BESUCHSZIMMER-PRINZIP: Strikte Einzel-Chat-Isolation!
    // Sende NIEMALS Nachrichten aus anderen privaten Konversationen über P2P.
    if (
      this.boundConversationId &&
      meta?.conversationId &&
      meta.conversationId !== this.boundConversationId
    ) {
      return;
    }

    const readySessions = this.getReadySessions();
    if (readySessions.length === 0) {
      if (this.roomCode || this.roomHash) {
        logFlightEvent('P2P', `outboundQueued msg=${message.id.slice(-6)} (waking channel)`);
        const nowQ = Date.now();
        this.pendingOutboundMessages = this.pendingOutboundMessages
          .filter((item) => nowQ - item.queuedAt < 45_000 && item.message.id !== message.id)
          .concat([{ message, meta, queuedAt: nowQ }]);
        void this.handleVisibilityResumed();
      }
      return;
    }

    const e2eeOn = isE2EEActive();
    // Überschreib-Schutz: Wenn E2EE aus ist, niemals gesperrte/verschlüsselte Inhalte ('e2ee:v1:' / '🔒') über P2P senden
    if (!e2eeOn && messageHasEncryptedOrLockedContent(message)) {
      return;
    }
    if (
      isE2EELockedPlaceholder(message.content) &&
      !isE2EEEncryptedValue(message._rawEncryptedContent)
    ) {
      return;
    }

    const attachmentBlobs = new Map<string, Blob>();
    const manifests: WireAttachmentManifest[] = [];

    for (const att of message.attachments ?? []) {
      const blob = await resolveAttachmentBinaryBlob(att);
      if (blob && blob.size > 0) {
        attachmentBlobs.set(att.id, blob);
      }
      const wireName =
        att.name && !isE2EELockedPlaceholder(att.name)
          ? await encryptText(att.name)
          : att.name || 'Anhang';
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
        rawContent = `${rawContent}\n</think>`;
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
        senderName: message.senderName || this.localProfile.displayName,
        senderAvatar: message.senderAvatar || this.localProfile.avatar,
        senderDeviceId:
          message.senderDeviceId || this.getLocalDeviceId(),
        modelLabel: message.modelLabel,
        modelProvider: message.modelProvider,
        modelName: message.modelName,
        createdAt: message.createdAt,
        metrics: message.metrics,
        attachments: manifests.length > 0 ? manifests : undefined,
      },
    };

    // ÜBERHOLSPUR: Text-Nachrichten direkt senden, niemals hinter großen 4K-Bild-Uploads einreihen!
    await Promise.all(
      readySessions.map((session) =>
        this.sendControlPacketToSession(session, packet).catch(() => undefined)
      )
    );

    // Stream binary attachments directly in 64 KB chunks over WebRTC DataChannel
    // (or 24 KB AES-GCM encrypted chunks when using carrier firewall relay fallback)
    for (const att of message.attachments ?? []) {
      const blob = attachmentBlobs.get(att.id);
      if (!blob) continue;
      const cleanDisplayName =
        att.name && !hasEncryptedOrLockedPrefix(att.name)
          ? att.name
          : (att.mimeType || '').startsWith('image/')
          ? 'Bild'
          : 'Datei';
      const wireFileName =
        att.name && !isE2EELockedPlaceholder(att.name)
          ? await encryptText(att.name)
          : cleanDisplayName;
      await this.streamBlobToPeers(readySessions, blob, {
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

  private async flushPendingOutboundMessages(): Promise<void> {
    if (this.flushingOutbound || this.pendingOutboundMessages.length === 0) return;
    if (this.getReadySessions().length === 0) return;
    this.flushingOutbound = true;
    try {
      const now = Date.now();
      const batch = this.pendingOutboundMessages.splice(0).filter((it) => now - it.queuedAt < 45_000);
      for (const item of batch) await this.sendChatMessage(item.message, item.meta);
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

    if (
      this.boundConversationId &&
      options?.conversationId &&
      options.conversationId !== this.boundConversationId
    ) {
      return attachment;
    }

    const readySessions = this.getReadySessions();
    if (readySessions.length > 0) {
      await this.streamBlobToPeers(readySessions, file, {
        attachmentId,
        messageId: options?.messageId,
        fileName,
        mimeType,
        viewOnly,
      });
    }

    return attachment;
  }

  private async streamBlobToPeers(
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
    const transferId = makeFixedId('tr', 16);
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
        fileName: meta.displayFileName || (hasEncryptedOrLockedPrefix(meta.fileName) ? (meta.mimeType.startsWith('image/') ? 'Bild' : 'Datei') : meta.fileName),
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
      this.emitTransferProgress(progressItem);
      this.emitStatus();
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
          throw new Error('Empfänger nicht mehr verbunden.');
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
      this.lastError =
        err instanceof Error ? err.message : 'Dateiübertragung wurde unterbrochen.';
      updateProgress(0, 'error');
      throw err;
    }
  }

  // --------------------------------------------------------------------------
  // Worldwide & Local Signaling Transports
  // --------------------------------------------------------------------------

  private getSignalEndpointUrl(pathSuffix: string): string {
    if (this.lanSignalBaseUrl) {
      return `${this.lanSignalBaseUrl}${pathSuffix}`;
    }
    return pathSuffix;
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
    // 1. Live SSE stream via /api/p2p-signal (0 latency when same server is reachable)
    if (typeof EventSource !== 'undefined') {
      try {
        const qs = new URLSearchParams({
          roomHash,
          peerId: this.localPeerId,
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

    // 2. 30-second RAM buffer HTTP polling fallback (works even behind proxies that buffer SSE)
    if (typeof fetch !== 'undefined') {
      const pollOnce = async () => {
        if (!this.roomHash || this.roomHash !== roomHash) return;
        try {
          const qs = new URLSearchParams({
            roomHash,
            peerId: this.localPeerId,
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
          // Ignore offline/serverless environment error; global MQTT-WSS handles cross-network signaling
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
    PUBLIC_MQTT_WSS_BROKERS.forEach((brokerUrl, index) => {
      const clientId = `mtx_${this.localPeerId.slice(0, 14)}_${index}_${Math.floor(
        Math.random() * 999
      )}`;
      const channel = new LightweightMqttWssChannel(brokerUrl, topic, clientId, (payloadText) => {
        if (this.roomHash !== roomHash) return;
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

  private startWebSocketTrackerSignaling(roomHash: string): void {
    if (typeof WebSocket === 'undefined' || typeof RTCPeerConnection === 'undefined') return;

    const infoHashBin = hexToTrackerBinaryString(roomHash);

    const createTrackerOfferPoolItem = async () => {
      const offerId = makeFixedId('of', 20);
      const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
      const dc = pc.createDataChannel(P2P_DATA_CHANNEL_LABEL, { ordered: true });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.waitForIceGatheringComplete(pc, 1500);
      if (!pc.localDescription) {
        pc.close();
        return null;
      }
      this.trackerPendingOffers.set(offerId, { pc, dc, offerId });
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

        const announceWithOffers = async () => {
          if (ws.readyState !== WebSocket.OPEN || this.roomHash !== roomHash) return;
          try {
            const item = await createTrackerOfferPoolItem();
            if (!item || ws.readyState !== WebSocket.OPEN) return;
            ws.send(
              JSON.stringify({
                action: 'announce',
                info_hash: infoHashBin,
                peer_id: this.localPeerId,
                numwant: 4,
                offers: [item],
              })
            );
          } catch {
            // Ignore tracker offer error
          }
        };

        ws.onopen = () => {
          void announceWithOffers();
        };

        ws.onmessage = (ev) => {
          if (this.roomHash !== roomHash) return;
          void (async () => {
            try {
              const data = JSON.parse(String(ev.data)) as {
                info_hash?: string;
                peer_id?: string;
                offer_id?: string;
                offer?: RTCSessionDescriptionInit;
                answer?: RTCSessionDescriptionInit;
              };
              if (!data || data.info_hash !== infoHashBin || !data.peer_id) return;
              if (data.peer_id === this.localPeerId) return;
              if (
                this.peers.has(data.peer_id) &&
                this.isSessionReady(this.peers.get(data.peer_id)!)
              ) {
                return;
              }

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
                this.peers.set(data.peer_id, session);
                this.bindPeerConnectionEvents(session, false);
                pc.ondatachannel = (chanEv) => {
                  session.dc = chanEv.channel;
                  this.bindDataChannelEvents(session, chanEv.channel);
                };

                await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await this.waitForIceGatheringComplete(pc, 1500);
                if (pc.localDescription && ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      action: 'announce',
                      info_hash: infoHashBin,
                      peer_id: this.localPeerId,
                      to_peer_id: data.peer_id,
                      offer_id: data.offer_id,
                      answer: {
                        type: pc.localDescription.type,
                        sdp: pc.localDescription.sdp,
                      },
                    })
                  );
                }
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
                this.peers.set(data.peer_id, session);
                this.bindPeerConnectionEvents(session, false);
                this.bindDataChannelEvents(session, pending.dc);
                await pending.pc.setRemoteDescription(new RTCSessionDescription(data.answer));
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
      if (!this.roomHash || this.roomHash !== roomHash) return;
      if (this.getReadySessions().length > 0) return;
      for (const ws of this.trackerSockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              action: 'announce',
              info_hash: infoHashBin,
              peer_id: this.localPeerId,
              numwant: 4,
            })
          );
        }
      }
    }, 12_000);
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

  private async sendSignal(
    input: Omit<SignalEnvelope, 'msgId'> & { msgId?: string }
  ): Promise<void> {
    const msgId = input.msgId || makeFixedId('sig', 20);
    this.markSignalSeen(msgId);

    const inner: SignalInnerPayload = {
      displayName: input.senderName || input.displayName,
      senderName: input.senderName || input.displayName,
      senderDeviceId: input.senderDeviceId || this.getLocalDeviceId(),
      avatar: input.senderAvatar ?? input.avatar,
      senderAvatar: input.senderAvatar ?? input.avatar,
      kind: input.kind,
      sdp: input.sdp,
      candidate: input.candidate,
      frameData: input.frameData,
      frameBinaryBase64: input.frameBinaryBase64,
    };

    const encrypted = await encryptRoomJson(this.roomAesKey, JSON.stringify(inner));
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

    for (const mqtt of this.mqttChannels) {
      mqtt.publish(serialized);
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
    if (!this.roomHash || outer.roomHash !== this.roomHash) return;
    if (!outer.fromPeerId || outer.fromPeerId === this.localPeerId) return;
    if (outer.toPeerId && outer.toPeerId !== this.localPeerId) return;
    if (this.markSignalSeen(outer.msgId)) return;

    let inner: SignalInnerPayload | null = null;
    if (outer.enc) {
      const decrypted = await decryptRoomJson(this.roomAesKey, outer.enc);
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

    await this.handleIncomingSignal({
      msgId: outer.msgId,
      roomHash: outer.roomHash,
      fromPeerId: outer.fromPeerId,
      toPeerId: outer.toPeerId,
      ts: outer.ts,
      ...inner,
    });
  }

  private async handleIncomingSignal(msg: SignalEnvelope): Promise<void> {
    if (!this.roomHash || msg.roomHash !== this.roomHash) return;

    const remoteName = msg.senderName || msg.displayName;
    const remoteDeviceId = msg.senderDeviceId;
    const remoteAvatar = msg.senderAvatar ?? msg.avatar;

    if (msg.kind === 'bye') {
      const existing = this.peers.get(msg.fromPeerId);
      if (existing) {
        if (remoteName) existing.displayName = remoteName;
        if (remoteDeviceId) existing.deviceId = remoteDeviceId;
        if (remoteAvatar) existing.avatar = remoteAvatar;
        this.handlePeerDisconnected(existing, 'bye', false);
      }
      return;
    }

    const tracked = this.peers.get(msg.fromPeerId);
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
        this.handleWireStringPacket(session, msg.frameData);
      } else if (msg.frameBinaryBase64) {
        const bytes = base64ToUint8(msg.frameBinaryBase64);
        await this.handleWireBinaryFrame(session, bytes.buffer as ArrayBuffer);
      }
      return;
    }

    if (msg.kind === 'hello') {
      const existing = this.peers.get(msg.fromPeerId);
      if (
        existing &&
        (this.isSessionReady(existing) || existing.pc?.signalingState === 'have-local-offer')
      ) {
        if (remoteDeviceId && !existing.deviceId) {
          existing.deviceId = remoteDeviceId;
          this.emitStatus();
        }
        return;
      }

      // Deterministic tie-breaker: lexicographically higher peerId initiates Offer
      if (this.localPeerId > msg.fromPeerId) {
        await this.initiateWebRtcOfferToPeer(
          msg.fromPeerId,
          remoteName,
          remoteAvatar,
          remoteDeviceId
        );
      } else if (!existing) {
        await this.sendSignal({
          roomHash: this.roomHash,
          fromPeerId: this.localPeerId,
          toPeerId: msg.fromPeerId,
          displayName: this.getLocalSenderName(),
          senderName: this.getLocalSenderName(),
          senderDeviceId: this.getLocalDeviceId(),
          avatar: this.getLocalSenderAvatar(),
          senderAvatar: this.getLocalSenderAvatar(),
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
      const session = this.peers.get(msg.fromPeerId);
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
      const session = this.peers.get(msg.fromPeerId);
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

  private async initiateWebRtcOfferToPeer(
    remotePeerId: string,
    remoteName: string,
    remoteAvatar?: string,
    remoteDeviceId?: string
  ): Promise<void> {
    if (!this.roomHash) return;
    if (typeof RTCPeerConnection === 'undefined') {
      this.ensureEncryptedRelaySession(remotePeerId, remoteName, remoteAvatar, remoteDeviceId);
      return;
    }

    const existing = this.peers.get(remotePeerId);
    if (existing) {
      if (this.isSessionReady(existing)) return;
      this.cleanupSession(existing);
      this.peers.delete(remotePeerId);
    }

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const dc = pc.createDataChannel(P2P_DATA_CHANNEL_LABEL, { ordered: true });
    const session: PeerSession = {
      peerId: remotePeerId,
      displayName: remoteName || 'Peer',
      deviceId: remoteDeviceId,
      avatar: remoteAvatar,
      pc,
      dc,
      transport: 'webrtc',
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      pendingIce: [],
      fallbackTimer: null,
      sendQueue: Promise.resolve(),
    };

    this.peers.set(remotePeerId, session);
    this.connectionState = 'connecting';
    this.emitStatus();

    this.bindPeerConnectionEvents(session, true);
    this.bindDataChannelEvents(session, dc);
    this.armEncryptedRelayFallback(session);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (pc.localDescription && this.roomHash) {
      await this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        toPeerId: remotePeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'offer',
        sdp: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp,
        },
        ts: Date.now(),
      });
    }
  }

  private async acceptSignaledOffer(msg: SignalEnvelope): Promise<void> {
    if (!this.roomHash || !msg.sdp) return;
    const remoteName = msg.senderName || msg.displayName;
    const remoteDeviceId = msg.senderDeviceId;
    const remoteAvatar = msg.senderAvatar ?? msg.avatar;
    if (typeof RTCPeerConnection === 'undefined') {
      this.ensureEncryptedRelaySession(
        msg.fromPeerId,
        remoteName,
        remoteAvatar,
        remoteDeviceId
      );
      return;
    }

    const existing = this.peers.get(msg.fromPeerId);
    if (existing) {
      // Ein frisches 'offer' bedeutet: Das andere Gerät (z. B. Tablet nach Galerie/Reload) baut aktiv neu auf!
      // Alte (evtl. halbseitig tote) Verbindung sofort wegräumen statt das Offer abzuweisen.
      this.cleanupSession(existing);
      this.peers.delete(msg.fromPeerId);
    }
    if (msg.senderDeviceId) {
      for (const [oldId, oldSess] of this.peers.entries()) {
        if (oldId !== msg.fromPeerId && oldSess.deviceId === msg.senderDeviceId) {
          this.cleanupSession(oldSess);
          this.peers.delete(oldId);
        }
      }
    }

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const session: PeerSession = {
      peerId: msg.fromPeerId,
      displayName: remoteName || 'Peer',
      deviceId: remoteDeviceId,
      avatar: remoteAvatar,
      pc,
      dc: null,
      transport: 'webrtc',
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      pendingIce: [],
      fallbackTimer: null,
      sendQueue: Promise.resolve(),
    };

    this.peers.set(msg.fromPeerId, session);
    this.connectionState = 'connecting';
    this.emitStatus();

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

    if (pc.localDescription && this.roomHash) {
      await this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        toPeerId: msg.fromPeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'answer',
        sdp: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp,
        },
        ts: Date.now(),
      });
    }
  }

  private armEncryptedRelayFallback(session: PeerSession): void {
    if (session.fallbackTimer) {
      clearTimeout(session.fallbackTimer);
    }
    session.fallbackTimer = setTimeout(() => {
      session.fallbackTimer = null;
      if (
        this.isSessionReady(session) ||
        session.everOpenedWebRtc ||
        session.notifiedConnected ||
        !this.roomHash
      ) {
        return;
      }
      // Automatic AES-256-GCM encrypted relay fallback if strict 4G/5G carrier NAT blocks UDP
      session.transport = 'encrypted-relay';
      session.connectedAt = Date.now();
      session.lastSeenAt = Date.now();
      this.ensureHeartbeatRunning();
      this.recomputeConnectionState();
      this.schedulePeerConnectedNotice(session);
      void this.sendControlPacketToSession(session, {
        type: 'peer-hello',
        peerId: this.localPeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
      });
    }, 5500);
  }

  private ensureEncryptedRelaySession(
    peerId: string,
    displayName: string,
    avatar?: string,
    deviceId?: string
  ): PeerSession {
    const existing = this.peers.get(peerId);
    if (existing) {
      if (existing.dc?.readyState !== 'open') {
        existing.transport = 'encrypted-relay';
      }
      if (displayName) existing.displayName = displayName;
      if (deviceId) existing.deviceId = deviceId;
      if (avatar) existing.avatar = avatar;
      existing.lastSeenAt = Date.now();
      this.ensureHeartbeatRunning();
      this.recomputeConnectionState();
      this.schedulePeerConnectedNotice(existing);
      void this.flushPendingOutboundMessages();
      return existing;
    }

    const session: PeerSession = {
      peerId,
      displayName: displayName || 'Peer',
      deviceId,
      avatar,
      pc: null,
      dc: null,
      transport: 'encrypted-relay',
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      pendingIce: [],
      fallbackTimer: null,
      sendQueue: Promise.resolve(),
    };
    this.peers.set(peerId, session);
    this.ensureHeartbeatRunning();
    this.recomputeConnectionState();
    this.schedulePeerConnectedNotice(session);
    void this.flushPendingOutboundMessages();
    return session;
  }

  // --------------------------------------------------------------------------
  // Peer Lifecycle Notifications & Heartbeat Monitoring
  // --------------------------------------------------------------------------

  private schedulePeerConnectedNotice(session: PeerSession): void {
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
      this.emitPeerLifecycle({
        kind: 'connected',
        peer: this.toPeerInfo(session),
        reason: 'open',
      });
      return;
    }

    if (session.helloAnnounceTimer) return;
    session.helloAnnounceTimer = setTimeout(() => {
      session.helloAnnounceTimer = null;
      if (session.notifiedConnected || !this.peers.has(session.peerId)) return;
      if (!this.isSessionReady(session)) return;
      session.notifiedConnected = true;
      this.emitPeerLifecycle({
        kind: 'connected',
        peer: this.toPeerInfo(session),
        reason: 'open',
      });
    }, 320);
  }

  private handlePeerDisconnected(
    session: PeerSession,
    reason: P2PPeerLifecycleEvent['reason'],
    isError = false
  ): void {
    if (!this.peers.has(session.peerId)) return;
    const wasConnected = Boolean(session.notifiedConnected || session.everOpenedWebRtc);
    const peerInfo = this.toPeerInfo(session);
    session.notifiedConnected = false;

    this.cleanupSession(session);
    this.peers.delete(session.peerId);
    if (isError) {
      this.lastError = 'P2P-Verbindung zum Teilnehmer unterbrochen.';
    }
    this.recomputeConnectionState();

    if (wasConnected) {
      this.emitPeerLifecycle({
        kind: 'disconnected',
        peer: peerInfo,
        reason,
      });
    }
  }

  private ensureHeartbeatRunning(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      const ready = this.getReadySessions();
      if (ready.length === 0 && !this.roomCode && !this.manualPendingPeer) {
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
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
        // Herzschlag immer auf der Überholspur senden (nie hinter Datei-Chunks stauen!)
        void this.sendControlPacketToSession(session, { type: 'ping', ts: now }).catch(() => undefined);
      }
    }, 6000);
  }

  // --------------------------------------------------------------------------
  // WebRTC PeerConnection & DataChannel Wiring
  // --------------------------------------------------------------------------

  private bindPeerConnectionEvents(session: PeerSession, trickleSignal: boolean): void {
    const pc = session.pc;
    if (!pc) return;

    pc.onicecandidate = (ev) => {
      if (!trickleSignal || !ev.candidate || !this.roomHash) return;
      void this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        toPeerId: session.peerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'ice',
        candidate: ev.candidate.toJSON(),
        ts: Date.now(),
      });
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        if (session.disconnectRecoveryTimer) {
          clearTimeout(session.disconnectRecoveryTimer);
          session.disconnectRecoveryTimer = null;
        }
        session.lastSeenAt = Date.now();
        this.recomputeConnectionState();
        return;
      }

      if (state === 'failed') {
        if (session.disconnectRecoveryTimer) {
          clearTimeout(session.disconnectRecoveryTimer);
          session.disconnectRecoveryTimer = null;
        }
        if (this.roomHash) {
          // Switch seamlessly to AES-256-GCM encrypted relay or re-negotiate before dropping
          if (!session.everOpenedWebRtc && !session.notifiedConnected) {
            session.transport = 'encrypted-relay';
            session.lastSeenAt = Date.now();
            this.ensureHeartbeatRunning();
            this.recomputeConnectionState();
            this.schedulePeerConnectedNotice(session);
            return;
          }
          if (Date.now() < this.localSuspendGraceUntil || Date.now() < (session.graceUntil ?? 0)) {
            session.transport = 'encrypted-relay';
            session.lastSeenAt = Date.now();
            this.recomputeConnectionState();
            return;
          }
        }
        this.handlePeerDisconnected(session, 'error', true);
      } else if (state === 'disconnected') {
        // Transient WebRTC ICE state (e.g. Android file picker or network handoff):
        // Wait up to 14s (or until grace expires) and poke signaling before declaring disconnect.
        if (this.roomHash) {
          void this.sendSignal({
            roomHash: this.roomHash,
            fromPeerId: this.localPeerId,
            toPeerId: session.peerId,
            displayName: this.getLocalSenderName(),
            senderName: this.getLocalSenderName(),
            senderDeviceId: this.getLocalDeviceId(),
            avatar: this.getLocalSenderAvatar(),
            senderAvatar: this.getLocalSenderAvatar(),
            kind: 'hello',
            ts: Date.now(),
          });
        }
        if (!session.disconnectRecoveryTimer) {
          session.disconnectRecoveryTimer = setTimeout(() => {
            session.disconnectRecoveryTimer = null;
            if (!this.peers.has(session.peerId)) return;
            if (this.isSessionReady(session)) return;
            const now = Date.now();
            if (now < this.localSuspendGraceUntil || now < (session.graceUntil ?? 0)) {
              if (this.roomHash) {
                session.transport = 'encrypted-relay';
                session.lastSeenAt = now;
                this.recomputeConnectionState();
              }
              return;
            }
            if (session.everOpenedWebRtc || session.notifiedConnected || !this.roomHash) {
              this.handlePeerDisconnected(session, 'disconnect', true);
            }
          }, 14_000);
        }
      } else if (state === 'closed') {
        if (session.disconnectRecoveryTimer) {
          clearTimeout(session.disconnectRecoveryTimer);
          session.disconnectRecoveryTimer = null;
        }
        if (session.everOpenedWebRtc || session.notifiedConnected || !this.roomHash) {
          this.handlePeerDisconnected(session, 'close', false);
        }
      }
    };
  }

  private bindDataChannelEvents(session: PeerSession, dc: RTCDataChannel): void {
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
      this.lastError = null;
      this.ensureHeartbeatRunning();
      this.recomputeConnectionState();
      this.schedulePeerConnectedNotice(session);
      void this.flushPendingOutboundMessages();

      void this.sendControlPacketToSession(session, {
        type: 'peer-hello',
        peerId: this.localPeerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        senderDeviceId: this.getLocalDeviceId(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
      });
    };

    dc.onclose = () => {
      const inGrace =
        Date.now() < this.localSuspendGraceUntil || Date.now() < (session.graceUntil ?? 0);
      if ((!session.everOpenedWebRtc && !session.notifiedConnected && this.roomHash) || (inGrace && this.roomHash)) {
        session.transport = 'encrypted-relay';
        session.lastSeenAt = Date.now();
        this.recomputeConnectionState();
      } else {
        this.handlePeerDisconnected(session, 'close', false);
      }
    };

    dc.onerror = () => {
      const inGrace = Date.now() < this.localSuspendGraceUntil || Date.now() < (session.graceUntil ?? 0);
      if (inGrace && this.roomHash) {
        logFlightEvent('P2P', `dc.onerror during grace peer=${session.displayName} -> kept alive via relay`);
        session.transport = 'encrypted-relay';
        session.lastSeenAt = Date.now();
        this.recomputeConnectionState();
        return;
      }
      if (session.everOpenedWebRtc || session.notifiedConnected) {
        this.handlePeerDisconnected(session, 'error', true);
      } else {
        this.recomputeConnectionState();
      }
    };

    dc.onmessage = (ev) => {
      session.lastSeenAt = Date.now();
      if (typeof ev.data === 'string') {
        this.handleWireStringPacket(session, ev.data);
      } else if (ev.data instanceof ArrayBuffer) {
        void this.handleWireBinaryFrame(session, ev.data);
      } else if (ev.data instanceof Blob) {
        void ev.data.arrayBuffer().then((buf) => this.handleWireBinaryFrame(session, buf));
      }
    };
  }

  private async flushPendingIce(session: PeerSession): Promise<void> {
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

  private waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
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

  // --------------------------------------------------------------------------
  // Incoming Packet & 32 KB Chunk Reassembly Handlers
  // --------------------------------------------------------------------------

  private handleWireStringPacket(session: PeerSession, rawJson: string): void {
    session.lastSeenAt = Date.now();
    if (!rawJson || typeof rawJson !== 'string') return;

    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawJson);
    } catch {
      return;
    }
    if (!parsedRaw || typeof parsedRaw !== 'object') return;

    // Solution A: Reassemble 32 KB JSON chunks in Map<string, string[]> BEFORE parsing full payload
    if ((parsedRaw as Partial<WireJsonChunkEnvelope>).__p2pChunk === true) {
      const chunkEnv = parsedRaw as Partial<WireJsonChunkEnvelope>;
      const transferId = typeof chunkEnv.transferId === 'string' ? chunkEnv.transferId : '';
      const index = typeof chunkEnv.index === 'number' ? Math.floor(chunkEnv.index) : -1;
      const total = typeof chunkEnv.total === 'number' ? Math.floor(chunkEnv.total) : 0;
      const sliceData = typeof chunkEnv.data === 'string' ? chunkEnv.data : null;

      if (!transferId || sliceData === null || total < 1 || total > 50_000 || index < 0 || index >= total) {
        return;
      }

      let slices = this.incomingJsonChunks.get(transferId);
      let meta = this.incomingJsonChunkMeta.get(transferId);
      if (!slices || !meta || meta.total !== total) {
        slices = new Array<string>(total);
        meta = { received: 0, total, updatedAt: Date.now() };
        this.incomingJsonChunks.set(transferId, slices);
        this.incomingJsonChunkMeta.set(transferId, meta);
      }

      if (slices[index] === undefined) {
        slices[index] = sliceData;
        meta.received += 1;
        meta.updatedAt = Date.now();
      }

      if (meta.received < meta.total) {
        return;
      }

      const fullJson = slices.join('');
      this.incomingJsonChunks.delete(transferId);
      this.incomingJsonChunkMeta.delete(transferId);
      this.handleWireStringPacket(session, fullJson);
      return;
    }

    const packet = parsedRaw as WireControlPacket;

    if (packet.type === 'peer-hello') {
      const incomingName = (packet.senderName || packet.displayName || '').trim();
      const incomingDeviceId = (packet.senderDeviceId || '').trim();
      const incomingAvatar = packet.senderAvatar ?? packet.avatar;
      if (incomingName) {
        session.displayName = incomingName;
      }
      if (incomingDeviceId) {
        session.deviceId = incomingDeviceId;
      }
      if (incomingAvatar) {
        session.avatar = incomingAvatar;
      }
      this.emitStatus();
      this.schedulePeerConnectedNotice(session);
      return;
    }

    if (packet.type === 'ping') {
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
      if (statusChanged) this.emitStatus();
      void this.sendControlPacketToSession(session, { type: 'pong', ts: packet.ts });
      return;
    }

    if (packet.type === 'pong') {
      return;
    }

    if (packet.type === 'peer-moderation') {
      const myPeerId = this.localPeerId;
      const myDevId = this.getLocalDeviceId();
      const targetsMe =
        (packet.targetPeerId && packet.targetPeerId === myPeerId) ||
        (packet.targetDeviceId && packet.targetDeviceId === myDevId);
      if (packet.action === 'kick') {
        if (targetsMe) {
          try {
            window.sessionStorage.removeItem('matrixel_p2p_active_session_ts_v1');
            window.localStorage.removeItem('matrixel_p2p_room_code_v1');
          } catch { /* ignore */ }
          this.leaveRoom();
          window.dispatchEvent(
            new CustomEvent('matrixel:kicked-from-conference', {
              detail: { hostName: packet.hostName || 'Gastgeber' },
            })
          );
        }
        return;
      }
      if (packet.action === 'mute_ai' || packet.action === 'unmute_ai') {
        const key = (packet.targetDeviceId || packet.targetPeerId || '').trim();
        if (key) {
          if (packet.action === 'mute_ai') this.mutedPeerDeviceIds.add(key);
          else this.mutedPeerDeviceIds.delete(key);
        }
        if (targetsMe) {
          this.localAiMutedByHost = packet.action === 'mute_ai';
        }
        this.emitStatus();
        return;
      }
    }

    if (packet.type === 'notes-todo-sync') {
      if (packet.boardPayload && typeof window !== 'undefined') {
        void (async () => {
          try {
            const dec = await decryptTextWithStatusAsync(packet.boardPayload);
            if (!dec.locked && dec.text) {
              window.dispatchEvent(new CustomEvent('matrixel:notes-todo-incoming-remote', { detail: dec.text }));
            }
          } catch { /* ignore */ }
        })();
      }
      return;
    }

    if (packet.type === 'room-sync') {
      if (packet.notesTodoBoardPayload && typeof window !== 'undefined') {
        const rawB = packet.notesTodoBoardPayload;
        void (async () => {
          try {
            const dec = await decryptTextWithStatusAsync(rawB);
            if (!dec.locked && dec.text) {
              window.dispatchEvent(new CustomEvent('matrixel:notes-todo-incoming-remote', { detail: dec.text }));
            }
          } catch { /* ignore */ }
        })();
      }
      if (!packet.conversationId) return;
      if (this.isRoomHost && !packet.forceTakeover) {
        const remoteHasMoreContext = (packet.messages?.length || 0) > 0 && !this.boundConversationId;
        const remoteOlderHost = typeof packet.hostPriority === 'number' && packet.hostPriority < this.hostPriority;
        if (!remoteHasMoreContext && !remoteOlderHost) {
          return;
        }
      }
      this.isRoomHost = false;
      try {
        if (typeof window !== 'undefined') window.localStorage.setItem('matrixel_p2p_is_host_v1', 'false');
      } catch { /* ignore */ }
      this.hostDeviceId = packet.hostDeviceId || session.deviceId || null;
      if (packet.aiMode === 'host_only' || packet.aiMode === 'everyone' || packet.aiMode === 'paused') {
        this.aiMode = packet.aiMode;
      }
      this.setBoundConversationId(packet.conversationId);
      this.emitStatus();

      void (async () => {
        try {
          const titleRes = await decryptTextWithStatusAsync(packet.conversationTitle || 'Konferenz-Chat');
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
          const ev: P2PRoomSyncEvent = {
            conversationId: packet.conversationId,
            conversationTitle: titleRes.locked ? E2EE_LOCKED_PLACEHOLDER : titleRes.text,
            aiMode: this.aiMode,
            hostDeviceId: this.hostDeviceId || '',
            hostPriority: packet.hostPriority || 0,
            messages: decMsgs,
          };
          for (const listener of this.roomSyncListeners) {
            try { listener(ev); } catch { /* ignore */ }
          }
        } catch { /* ignore malformed room-sync */ }
      })();
      return;
    }

    if (packet.type === 'chat-message') {
      if (!packet.message || typeof packet.message !== 'object') return;
      if (session.pickingMediaUntil) { session.pickingMediaUntil = 0; this.emitStatus(); }
      if (packet.message.senderDeviceId && !session.deviceId) {
        session.deviceId = packet.message.senderDeviceId;
        this.emitStatus();
      }
      const peerInfo = this.toPeerInfo(session);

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
            for (const manifest of incomingAttList) {
              if (!manifest || typeof manifest !== 'object') continue;
              const nameRes = manifest?.name
                ? await decryptTextWithStatusAsync(manifest.name)
                : { text: 'Anhang', locked: false };
              const textRes = manifest?.textContent
                ? await decryptTextWithStatusAsync(manifest.textContent)
                : { text: '', locked: false };
              if (nameRes.locked || textRes.locked) {
                anyAttLocked = true;
              }
              nextAtts.push({
                id: manifest.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: nameRes.locked ? 'Anhang' : nameRes.text || 'Anhang',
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

          for (const listener of this.messageListeners) {
            try {
              listener({
                message: incomingMessage,
                conversationId: this.boundConversationId || undefined,
                conversationTitle: titleRes
                  ? titleRes.locked
                    ? E2EE_LOCKED_PLACEHOLDER
                    : titleRes.text
                  : undefined,
                rawEncryptedTitle: titleRes?.locked ? titleRes.rawEncrypted : undefined,
                peer: peerInfo,
              });
            } catch {
              // Ignore listener error
            }
          }
        } catch {
          // Guard against malformed incoming payloads
        }
      })();
      return;
    }

    if (packet.type === 'file-start') {
      if (!packet.transferId || !packet.attachmentId) return;
      const totalChunks = Math.max(1, Math.min(400_000, packet.totalChunks || 1));
      const initialName =
        typeof packet.name === 'string' && packet.name.startsWith(E2EE_PREFIX)
          ? 'Anhang'
          : packet.name || 'Anhang';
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
      return;
    }

    if (packet.type === 'file-end') {
      const assembly = packet.transferId
        ? this.incomingAssemblies.get(packet.transferId)
        : undefined;
      if (assembly && assembly.receivedChunks >= assembly.totalChunks) {
        void this.finalizeIncomingAssembly(assembly);
      }
    }
  }

  private async handleWireBinaryFrame(session: PeerSession, buffer: ArrayBuffer): Promise<void> {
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
          ? 'Bild'
          : 'Datei'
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
    this.emitTransferProgress(progressItem);
    this.emitStatus();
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
      name: assembly.name || 'Anhang',
      mimeType: safeMime,
      dataBase64: smallImageBase64,
      previewUrl: safeMime.startsWith('image/') ? objectUrl : undefined,
      blobUrl: objectUrl,
      sizeBytes: blob.size,
      viewOnly: assembly.viewOnly,
    };

    this.updateReceiveProgress(assembly, 'completed');

    for (const listener of this.attachmentListeners) {
      try {
        listener({
          attachment,
          messageId: assembly.messageId,
          conversationId: this.boundConversationId || undefined,
          peerId: assembly.peerId,
        });
      } catch {
        // Ignore listener error
      }
    }
  }

  // --------------------------------------------------------------------------
  // Low-Level Send, Automatic 32 KB JSON Chunking & Backpressure Helpers
  // --------------------------------------------------------------------------

  private isSessionReady(session: PeerSession): boolean {
    if (session.dc && session.dc.readyState === 'open') return true;
    if (session.transport === 'encrypted-relay' && Boolean(this.roomHash)) return true;
    return false;
  }

  private getReadySessions(): PeerSession[] {
    const out: PeerSession[] = [];
    for (const session of this.peers.values()) {
      if (this.isSessionReady(session)) {
        out.push(session);
      }
    }
    return out;
  }

  private enqueueSessionSend(session: PeerSession, task: () => Promise<void>): Promise<void> {
    const next = session.sendQueue.then(task, task);
    session.sendQueue = next.catch(() => undefined);
    return next;
  }

  private broadcastControlPacket(packet: WireControlPacket): void {
    for (const session of this.getReadySessions()) {
      void this.enqueueSessionSend(session, () =>
        this.sendControlPacketToSession(session, packet)
      );
    }
  }

  private async waitForDataChannelDrain(dc: RTCDataChannel): Promise<void> {
    if (dc.bufferedAmount <= MAX_BUFFERED_AMOUNT || dc.readyState !== 'open') {
      return;
    }
    await new Promise<void>((resolve) => {
      const poll = setInterval(() => {
        if (dc.bufferedAmount <= MAX_BUFFERED_AMOUNT || dc.readyState !== 'open') {
          clearInterval(poll);
          clearTimeout(timeout);
          dc.removeEventListener('bufferedamountlow', onLow);
          resolve();
        }
      }, 60);
      const timeout = setTimeout(() => {
        clearInterval(poll);
        dc.removeEventListener('bufferedamountlow', onLow);
        resolve();
      }, 900);
      const onLow = () => {
        clearTimeout(timeout);
        dc.removeEventListener('bufferedamountlow', onLow);
        resolve();
      };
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
    if (session.transport === 'encrypted-relay' && this.roomHash) {
      await this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        toPeerId: session.peerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'relay-frame',
        frameData: rawFrame,
        ts: Date.now(),
      });
    }
  }

  private async sendControlPacketToSession(
    session: PeerSession,
    packet: WireControlPacket
  ): Promise<void> {
    const json = JSON.stringify(packet);
    if (json.length <= P2P_JSON_CHUNK_CHARS) {
      await this.sendRawStringFrameToSession(session, json);
      return;
    }

    // Automatic 32 KB JSON chunking so large attachments/E2EE payloads never exceed WebRTC frame limits
    const transferId = makeFixedId('jck', 16);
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

  private async sendBinaryFrameToSession(
    session: PeerSession,
    frame: ArrayBuffer
  ): Promise<void> {
    if (session.dc && session.dc.readyState === 'open') {
      await this.waitForDataChannelDrain(session.dc);
      session.dc.send(frame);
      return;
    }
    if (session.transport === 'encrypted-relay' && this.roomHash) {
      const b64 = uint8ToBase64(new Uint8Array(frame));
      await this.sendSignal({
        roomHash: this.roomHash,
        fromPeerId: this.localPeerId,
        toPeerId: session.peerId,
        displayName: this.getLocalSenderName(),
        senderName: this.getLocalSenderName(),
        avatar: this.getLocalSenderAvatar(),
        senderAvatar: this.getLocalSenderAvatar(),
        kind: 'relay-frame',
        frameBinaryBase64: b64,
        ts: Date.now(),
      });
    }
  }

  private cleanupSession(session: PeerSession): void {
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

export const P2P_LAST_ACTIVE_TS_KEY = 'matrixel_p2p_last_active_ts_v1';
export const P2P_MAX_RECONNECT_IDLE_MS = 30 * 60 * 1000;

export function touchP2PSessionActivity(): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(P2P_LAST_ACTIVE_TS_KEY, String(Date.now())); } catch {}
}

export function clearP2PSessionActivity(): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem(P2P_LAST_ACTIVE_TS_KEY); } catch {}
}

export function isP2PSessionFreshForAutoReconnect(maxIdleMs = P2P_MAX_RECONNECT_IDLE_MS): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const ts = Number.parseInt(window.localStorage.getItem(P2P_LAST_ACTIVE_TS_KEY) || '', 10);
    return Number.isFinite(ts) && ts > 0 && Date.now() - ts <= maxIdleMs;
  } catch { return false; }
}
