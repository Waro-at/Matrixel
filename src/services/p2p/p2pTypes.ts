// Matrixel P2P Sync — Zentrale Typen, Konstanten & Storage-Helfer
import type { Attachment, ChatMessage } from '../../types/chat';

export const P2P_DATA_CHANNEL_LABEL = 'matrixel-p2p';
export const P2P_CHUNK_SIZE_BYTES = 32 * 1024; // 32 KB safe direct WebRTC DataChannel chunks
export const P2P_JSON_CHUNK_CHARS = 32_000; // 32 KB max JSON frame size before automatic chunking
export const RELAY_CHUNK_SIZE_BYTES = 24 * 1024; // 24 KB chunks when using encrypted WSS relay fallback

export const P2P_ROOM_CODE_STORAGE_KEY = 'matrixel_p2p_room_code';
export const P2P_AUTOCONNECT_STORAGE_KEY = 'matrixel_p2p_autoconnect';
export const P2P_BOUND_CONV_ID_STORAGE_KEY = 'matrixel_p2p_bound_conv_id';

export const MAX_BUFFERED_AMOUNT = 512 * 1024; // 512 KB send buffer high-water mark (Android + Desktop safe)
export const BUFFERED_LOW_THRESHOLD = 128 * 1024; // 128 KB low-water mark
export const BINARY_FRAME_MAGIC = 0x4d545842; // "MTXB"
export const BINARY_HEADER_BYTES = 28; // 4 magic + 4 chunkIndex + 4 totalChunks + 16 transferId
export const BROADCAST_CHANNEL_NAME = 'matrixel-p2p-signal-v2';

// Global serverless MQTT-over-WSS rendezvous brokers (zero registration, works across 4G/5G & foreign Wi-Fi)
export const PUBLIC_MQTT_WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

// Additional WebTorrent WebSocket trackers for direct SDP pairing
export const PUBLIC_WS_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
];

// Worldwide public STUN servers (Google + Twilio + Cloudflare)
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export const ROOM_WORDS_DE = [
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
// Wire Protocol Types
// ============================================================================

export interface ManualHandshakeBundle {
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

export interface SignalInnerPayload {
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

export interface SignalOuterEnvelope {
  msgId: string;
  roomHash: string;
  fromPeerId: string;
  joinedRoomAt?: number;
  toPeerId?: string;
  enc?: string; // AES-256-GCM encrypted SignalInnerPayload
  plain?: SignalInnerPayload; // Only used if WebCrypto is unavailable in insecure HTTP LAN
  ts: number;
}

export interface SignalEnvelope extends SignalInnerPayload {
  msgId: string;
  roomHash: string;
  fromPeerId: string;
  toPeerId?: string;
  ts: number;
}

export interface WireAttachmentManifest {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  viewOnly?: boolean;
  textContent?: string;
  hasBinaryStream: boolean;
}

export interface WireJsonChunkEnvelope {
  __p2pChunk: true;
  transferId: string;
  index: number;
  total: number;
  data: string;
}

export type WireControlPacket =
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

export interface IncomingFileAssembly {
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

export interface PeerSession {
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
