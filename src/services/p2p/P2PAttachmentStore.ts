// Matrixel P2P Sync — Attachment-Blob-Store, Base64-Helfer & MTXB-Binary-Frame-Codec
import type { Attachment } from '../../types/chat';
import { BINARY_FRAME_MAGIC, BINARY_HEADER_BYTES } from './p2pTypes';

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

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk))));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] || '' : base64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToUint8(base64);
  return new Blob([bytes.buffer as ArrayBuffer], { type: mimeType || 'application/octet-stream' });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  return uint8ToBase64(new Uint8Array(buf));
}

export async function resolveAttachmentBinaryBlob(att: Attachment): Promise<Blob | null> {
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


export function packBinaryChunkFrame(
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

export function unpackBinaryChunkFrame(buffer: ArrayBuffer): {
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

