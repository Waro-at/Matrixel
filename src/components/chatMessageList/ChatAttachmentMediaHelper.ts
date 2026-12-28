import { Capacitor } from '@capacitor/core';
import type { Attachment, ChatAttachment } from '../../types/chat';
import { getAttachmentBlob, getAttachmentObjectUrl } from '../../services/p2pSync';
import { nativeFetch } from '../../services/nativeHttp';
import { getVaultMediaSyncUrl } from '../../services/localDiskVault';
import { ensureEaselMediaBlobUrl, getCachedEaselMediaBlobUrl } from '../../modules/easel/easelRuntimeClient';

export const DOWNLOAD_SERVER_STORAGE_KEY = 'matrixel_download_server_url';

export function extractAttachmentRawUrl(att: ChatAttachment): string {
  const rawUrl =
    (att as ChatAttachment & { dataUrl?: string; url?: string; content?: string }).dataUrl ||
    (att as ChatAttachment & { url?: string }).url ||
    (att as ChatAttachment & { content?: string }).content ||
    '';
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^(javascript|vbscript):/i.test(trimmed)) return '';
  return trimmed;
}

export function getLegacyDataUrl(att: ChatAttachment): string | undefined {
  const rawUrl = extractAttachmentRawUrl(att);
  if (!rawUrl) return undefined;
  if (
    rawUrl.startsWith('data:') ||
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('/')
  ) {
    return rawUrl;
  }
  const mime = (att.mimeType || '').trim() || 'application/octet-stream';
  return `data:${mime};base64,${rawUrl}`;
}

export function getAttachmentImageUrl(att: Attachment): string | undefined {
  if ((att.mimeType ?? '').startsWith('image/') && att.mediaId) {
    const easelUrl = getCachedEaselMediaBlobUrl(att.mediaId);
    if (easelUrl) return easelUrl;
    if ((att.mediaId ?? '').startsWith('idb_')) {
      void ensureEaselMediaBlobUrl(att.mediaId);
    }
    const vaultUrl = getVaultMediaSyncUrl(att.mediaId);
    if (vaultUrl) return vaultUrl;
  }
  if (att.previewUrl && !/^(javascript|vbscript):/i.test(att.previewUrl.trim()) && !att.previewUrl.startsWith('blob:')) {
    return att.previewUrl;
  }
  const objUrl = att.blobUrl || getAttachmentObjectUrl(att.id);
  if ((att.mimeType ?? '').startsWith('image/') && objUrl) return objUrl;
  if (att.previewUrl && att.previewUrl.startsWith('blob:')) {
    return att.previewUrl;
  }
  if ((att.mimeType ?? '').startsWith('image/') && att.dataBase64) {
    return `data:${att.mimeType};base64,${att.dataBase64}`;
  }
  const legacyUrl = getLegacyDataUrl(att);
  if ((att.mimeType ?? '').startsWith('image/') && legacyUrl) return legacyUrl;
  return undefined;
}

export function getAttachmentMediaOrBlobUrl(att: Attachment): string | undefined {
  const objUrl = att.blobUrl || getAttachmentObjectUrl(att.id);
  if (objUrl) return objUrl;
  if (att.previewUrl && !/^(javascript|vbscript):/i.test(att.previewUrl.trim())) {
    return att.previewUrl;
  }
  const legacyUrl = getLegacyDataUrl(att);
  if (legacyUrl) return legacyUrl;
  if (att.mediaId) {
    const easelUrl = getCachedEaselMediaBlobUrl(att.mediaId);
    if (easelUrl) return easelUrl;
    if ((att.mediaId ?? '').startsWith('idb_')) {
      void ensureEaselMediaBlobUrl(att.mediaId);
    }
    const vaultUrl = getVaultMediaSyncUrl(att.mediaId);
    if (vaultUrl) return vaultUrl;
  }
  if (att.dataBase64) {
    return `data:${att.mimeType || 'application/octet-stream'};base64,${att.dataBase64}`;
  }
  return undefined;
}

export function canDownloadAttachment(att: ChatAttachment): boolean {
  if (att.viewOnly === true) return false;
  return Boolean(
    getAttachmentBlob(att.id) ||
      extractAttachmentRawUrl(att) ||
      getAttachmentMediaOrBlobUrl(att) ||
      att.textContent !== undefined
  );
}

export function decodeDataUrlOrBase64ToBlob(input: string, fallbackMime: string): Blob {
  let base64Payload = input;
  let detectedMime = '';

  if (input.startsWith('data:')) {
    const commaIdx = input.indexOf(',');
    if (commaIdx !== -1) {
      const meta = input.slice(5, commaIdx);
      const rawData = input.slice(commaIdx + 1);
      const mimeCandidate = meta.split(';')[0]?.trim() || '';
      if (mimeCandidate) detectedMime = mimeCandidate;

      if (!meta.toLowerCase().includes(';base64')) {
        const resolvedTextMime = fallbackMime || detectedMime || 'application/octet-stream';
        try {
          return new Blob([decodeURIComponent(rawData)], { type: resolvedTextMime });
        } catch {
          return new Blob([rawData], { type: resolvedTextMime });
        }
      }
      base64Payload = rawData;
    }
  }

  const resolvedMime = fallbackMime || detectedMime || 'application/octet-stream';
  let normalized = base64Payload.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const mod = normalized.length % 4;
  if (mod > 0) {
    normalized = normalized.padEnd(normalized.length + (4 - mod), '=');
  }

  // Decode in 1 MB base64 slices (divisible by 4) to avoid large contiguous heap spikes on mobile
  const SLICE_CHARS = 1024 * 1024;
  const parts: BlobPart[] = [];
  for (let offset = 0; offset < normalized.length; offset += SLICE_CHARS) {
    const slice = normalized.slice(offset, offset + SLICE_CHARS);
    const binaryStr = window.atob(slice);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    parts.push(bytes.buffer as ArrayBuffer);
  }

  return new Blob(parts, { type: resolvedMime });
}

async function sourceUrlToBlob(url: string, fallbackMime: string): Promise<Blob | null> {
  const trimmed = url.trim();
  if (!trimmed || /^(javascript|vbscript):/i.test(trimmed)) return null;
  if (trimmed.startsWith('data:')) {
    return decodeDataUrlOrBase64ToBlob(trimmed, fallbackMime);
  }
  if (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    const response = await fetch(trimmed);
    if (!response.ok) return null;
    const fetched = await response.blob();
    const targetMime = fallbackMime || fetched.type || 'application/octet-stream';
    return fetched.type === targetMime ? fetched : new Blob([fetched], { type: targetMime });
  }
  return decodeDataUrlOrBase64ToBlob(trimmed, fallbackMime);
}

export async function resolveAttachmentToBlob(att: ChatAttachment): Promise<Blob | null> {
  const desiredMime = (att.mimeType || '').trim() || 'application/octet-stream';
  const rawUrl = extractAttachmentRawUrl(att);

  const memoryBlob = getAttachmentBlob(att.id);
  if (memoryBlob) {
    return memoryBlob.type === desiredMime
      ? memoryBlob
      : new Blob([memoryBlob], { type: desiredMime });
  }

  if (rawUrl) {
    try {
      const fromRawUrl = await sourceUrlToBlob(rawUrl, desiredMime);
      if (fromRawUrl) return fromRawUrl;
    } catch {
      // Try remaining sources
    }
  }

  const objUrl = att.blobUrl || getAttachmentObjectUrl(att.id);
  if (objUrl) {
    try {
      const fromObjUrl = await sourceUrlToBlob(objUrl, desiredMime);
      if (fromObjUrl) return fromObjUrl;
    } catch {
      // Fall back to base64 / previewUrl if object URL expired
    }
  }

  if (att.mediaId) {
    const vUrl = getVaultMediaSyncUrl(att.mediaId);
    if (vUrl) {
      try {
        const fromVault = await sourceUrlToBlob(vUrl, desiredMime);
        if (fromVault) return fromVault;
      } catch {}
    }
  }
  if (att.dataBase64) {
    try {
      return decodeDataUrlOrBase64ToBlob(att.dataBase64, desiredMime);
    } catch {
      // Fall through to previewUrl / textContent
    }
  }

  if (att.previewUrl) {
    try {
      const fromPreview = await sourceUrlToBlob(att.previewUrl, desiredMime);
      if (fromPreview) return fromPreview;
    } catch {
      // Fall through to textContent
    }
  }

  if (att.textContent !== undefined) {
    const textMime = (att.mimeType || '').trim() || 'text/plain;charset=utf-8';
    return new Blob([att.textContent], { type: textMime });
  }

  return null;
}

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isMobileOrTouchDevice(): boolean {
  if (isNativeCapacitorApp()) return true;
  if (typeof navigator === 'undefined') return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) {
    return true;
  }
  if (navigator.maxTouchPoints > 0 && typeof window !== 'undefined') {
    try {
      if (window.matchMedia?.('(pointer: coarse)').matches) return true;
    } catch {
      // Ignore matchMedia error
    }
  }
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function isImageAttachmentFile(att: ChatAttachment): boolean {
  const mime = (att.mimeType || '').toLowerCase().trim();
  if (mime === 'image/svg+xml') return false;
  if (mime.startsWith('image/')) return true;
  const lowerName = (att.name || '').toLowerCase().trim();
  if (/\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(lowerName)) return true;
  const imgUrl = getAttachmentImageUrl(att);
  return Boolean(imgUrl && !imgUrl.toLowerCase().startsWith('data:image/svg+xml'));
}

export function isPrintablePreviewFile(mimeType: string, fileName: string): boolean {
  const mime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();
  return (
    mime.startsWith('image/') ||
    mime === 'application/pdf' ||
    /\.(png|jpe?g|webp|gif|bmp|pdf)$/i.test(lowerName)
  );
}

export function blobToBase64Payload(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx !== -1 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export function normalizeHttpBaseUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function getDownloadBridgeBaseCandidates(customServerOverride?: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (raw?: string | null) => {
    const normalized = normalizeHttpBaseUrl(raw);
    if (normalized && !candidates.includes(normalized)) {
      candidates.push(normalized);
    }
  };

  pushUnique(customServerOverride);

  try {
    pushUnique(localStorage.getItem(DOWNLOAD_SERVER_STORAGE_KEY));
  } catch {
    // Ignore storage access errors
  }

  const envApiBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL;
  pushUnique(envApiBase);

  if (typeof window !== 'undefined') {
    const { protocol, hostname, origin } = window.location;
    const isCapacitorLocalhost =
      isNativeCapacitorApp() && (hostname === 'localhost' || hostname === '127.0.0.1');
    if ((protocol === 'http:' || protocol === 'https:') && !isCapacitorLocalhost) {
      pushUnique(origin);
    }
  }

  try {
    for (const key of ['ollamaBaseUrl', 'ollamaFallbackUrl']) {
      const rawOllama = localStorage.getItem(key);
      const parsedBase = normalizeHttpBaseUrl(rawOllama);
      if (parsedBase) {
        const u = new URL(parsedBase);
        if (u.hostname && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') {
          pushUnique(`${u.protocol}//${u.hostname}:3000`);
        }
      }
    }
  } catch {
    // Ignore storage errors
  }

  return candidates;
}

export async function uploadToDownloadBridge(
  fileName: string,
  mimeType: string,
  blob: Blob,
  customServerOverride?: string
): Promise<{ downloadUrl: string; expiresAt: number; baseUsed: string } | null> {
  if (blob.size <= 0 || blob.size > 70 * 1024 * 1024) return null;
  const bases = getDownloadBridgeBaseCandidates(customServerOverride);
  if (bases.length === 0) return null;

  let base64Data = '';
  try {
    base64Data = await blobToBase64Payload(blob);
  } catch {
    return null;
  }
  if (!base64Data) return null;

  for (const base of bases) {
    try {
      const res = await nativeFetch(`${base}/api/download-bridge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fileName,
          mimeType,
          base64Data,
        }),
        connectTimeout: 12_000,
        readTimeout: 45_000,
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        ok?: boolean;
        downloadPath?: string;
        expiresInMs?: number;
      };
      if (json?.ok && typeof json.downloadPath === 'string' && json.downloadPath.startsWith('/')) {
        const ttl = typeof json.expiresInMs === 'number' ? json.expiresInMs : 60_000;
        return {
          downloadUrl: `${base}${json.downloadPath}`,
          expiresAt: Date.now() + Math.max(15_000, ttl - 3000),
          baseUsed: base,
        };
      }
    } catch {
      // Try next candidate server
    }
  }
  return null;
}

export function triggerAnchorDownload(href: string, fileName: string, externalSystemTarget = false): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  a.rel = 'noopener noreferrer';
  if (externalSystemTarget) {
    a.target = '_system';
  }
  a.className = 'hidden';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function formatAttachmentBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isArchiveAttachment(att: Attachment): boolean {
  const lower = (att.name || '').toLowerCase();
  const mime = (att.mimeType || '').toLowerCase();
  return (
    mime.includes('zip') ||
    mime.includes('compressed') ||
    mime.includes('tar') ||
    mime.includes('rar') ||
    mime.includes('android.package-archive') ||
    /\.(zip|7z|rar|tar|gz|tgz|apk|dmg|deb|rpm)$/i.test(lower)
  );
}
