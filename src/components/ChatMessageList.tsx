import { EaselIcon } from './EaselIcon';
import { ChatImageCardFooter } from './chat/ChatImageCardFooter';

function formatMarkdownForPdfPrint(rawMd: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inlineFmt = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 5px;border-radius:4px;font-size:0.92em;">$1</code>');

  const lines = rawMd.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList: 'ul' | 'ol' | null = null;
  let tableRows: string[][] = [];

  const flushList = () => {
    if (inList) {
      out.push(`</${inList}>`);
      inList = null;
    }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    let html = '<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">';
    tableRows.forEach((row, rIdx) => {
      const isSep = row.every((c) => /^[:\-\s]+$/.test(c));
      if (isSep) return;
      const tag = rIdx === 0 ? 'th' : 'td';
      const bg = rIdx === 0 ? 'background:#f1f5f9;font-weight:700;' : '';
      html += '<tr>';
      row.forEach((cell) => {
        html += `<${tag} style="${bg}border:1px solid #cbd5e1;padding:7px 10px;text-align:left;vertical-align:top;">${inlineFmt(cell.trim())}</${tag}>`;
      });
      html += '</tr>';
    });
    html += '</table>';
    out.push(html);
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      flushList();
      const cells = trimmed.slice(1, -1).split('|');
      tableRows.push(cells);
      continue;
    } else {
      flushTable();
    }

    if (!trimmed) {
      flushList();
      out.push('<div style="height:8px;"></div>');
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushList();
      out.push('<hr style="border:none;border-top:1px solid #cbd5e1;margin:14px 0;" />');
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      flushList();
      out.push(`<h1 style="font-size:20px;font-weight:700;margin:16px 0 8px;color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:5px;">${inlineFmt(h1[1])}</h1>`);
      continue;
    }
    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      flushList();
      out.push(`<h2 style="font-size:16.5px;font-weight:700;margin:15px 0 6px;color:#1e293b;">${inlineFmt(h2[1])}</h2>`);
      continue;
    }
    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      flushList();
      out.push(`<h3 style="font-size:14.5px;font-weight:700;margin:12px 0 4px;color:#334155;">${inlineFmt(h3[1])}</h3>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[*\-•]\s+(.+)$/);
    if (ulMatch) {
      if (inList !== 'ul') {
        flushList();
        out.push('<ul style="margin:6px 0 6px 20px;padding:0;line-height:1.55;">');
        inList = 'ul';
      }
      out.push(`<li style="margin:3px 0;">${inlineFmt(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inList !== 'ol') {
        flushList();
        out.push('<ol style="margin:6px 0 6px 20px;padding:0;line-height:1.55;">');
        inList = 'ol';
      }
      out.push(`<li style="margin:4px 0;">${inlineFmt(olMatch[1])}</li>`);
      continue;
    }

    flushList();
    out.push(`<p style="margin:5px 0;line-height:1.6;">${inlineFmt(line)}</p>`);
  }

  flushList();
  flushTable();
  return out.join('\n');
}

import { renderMermaidToSvg } from '../utils/mermaidSvgRenderer';
import { getVaultMediaSyncUrl } from '../services/localDiskVault';
import { ensureEaselMediaBlobUrl, getCachedEaselMediaBlobUrl } from '../modules/easel/easelRuntimeClient';
import { HebammeMessageActions } from '../modules/hebamme/HebammeMessageActions';
import { stripHebammeTags } from '../modules/hebamme/hebammeService';
import { copyTextReliable } from '../utils/clipboardBridge';
import { estimateMessageCost, formatCostBadgeText } from '../utils/costEstimator';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronUp,
  Copy,
  Download,
  FileArchive,
  FileAudio,
  FileText,
  FileVideo,
  GitBranch,
  Globe,
  ImageDown,
  Loader2,
  MoreVertical,
  PenTool,
  Printer,
  Quote,
  RefreshCw,
  RotateCcw,
  Settings,
  Share2,
  Table,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
  ZoomIn,
  Pencil,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import type { ActivityStep, Attachment, ChatAttachment, ChatMessage } from '../types/chat';
import { getAttachmentBlob, getAttachmentObjectUrl } from '../services/p2pSync';
import { nativeFetch } from '../services/nativeHttp';
import { saveAttachmentBlobOnAndroidNative, saveImageCrossPlatform } from '../utils/exportFile';
import {
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  formatAssistantHeaderLabel,
  MATRIXEL_LOGO_PATH,
  stripLeadingAssistantPrefixes,
  type LocalUserProfile,
} from '../constants/avatars';
import { formatResolvedThinkingShort } from '../services/memoryService';
import { LuminaMark, type MarkAnimationState } from './LuminaMark';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ContextMenu, type ContextMenuItem, type ContextMenuState } from './ContextMenu';
import { getContextMenuLabels } from '../constants/contextMenuLabels';
import { useTouchLongPress } from '../hooks/useLongPress';
import { useTranslation } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';
import { ct } from '../i18n/translations';

function formatMessageTimestamp(timestampMs: number, locale = 'de-DE'): string {
  const d = new Date(timestampMs);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) {
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  const datePart = d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  const timePart = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`;
}

function isImageModelId(modelId?: string): boolean {
  return modelId === 'gemini-3.1-flash-lite-image' || modelId === 'gemini-nano-banana-2.1';
}

interface ChatMessageListProps {
  messages: ChatMessage[];
  isGenerating: boolean;
  speakingMessageId: string | null;
  loadingSpeechMessageId?: string | null;
  canSpeak?: boolean;
  userProfile?: LocalUserProfile;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onScrollToBottom?: () => void;
  onToggleSpeak: (message: ChatMessage) => void;
  onRegenerate: () => void;
  onEscalateThinking?: (messageId: string) => void;
  onOpenEngines: () => void;
  onSwitchToFastGemini: () => void;
  onQuoteMessage: (message: ChatMessage, selectedSnippet?: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onDeleteMessages?: (messageIds: string[]) => void;
  onBranchFromMessage: (messageId: string) => void;
  onRegenerateFromMessage: (messageId: string) => void;
  simpleMode?: boolean;
  hasMoreOlderMessages?: boolean;
  isLoadingOlderMessages?: boolean;
  unloadedMessagesHintCount?: number;
  onLoadOlderMessages?: () => void;
  onLoadAllOlderMessages?: () => void;
  isCloudQuotaPaused?: boolean;
  onReconnectP2P?: () => void;
  isReconnectingP2P?: boolean;
  workbenchModuleEnabled?: boolean;
  isWorkbenchRunning?: boolean;
  onExecuteInWorkbench?: (message: ChatMessage) => void;
  onFetchMissingAttachment?: (messageId: string, attachmentId: string) => Promise<boolean>;
}

const DOWNLOAD_SERVER_STORAGE_KEY = 'matrixel_download_server_url';

function extractAttachmentRawUrl(att: ChatAttachment): string {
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

function getLegacyDataUrl(att: ChatAttachment): string | undefined {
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

function getAttachmentImageUrl(att: Attachment): string | undefined {
  if (att.mimeType.startsWith('image/') && att.mediaId) {
    const easelUrl = getCachedEaselMediaBlobUrl(att.mediaId);
    if (easelUrl) return easelUrl;
    if (att.mediaId.startsWith('idb_')) {
      void ensureEaselMediaBlobUrl(att.mediaId);
    }
    const vaultUrl = getVaultMediaSyncUrl(att.mediaId);
    if (vaultUrl) return vaultUrl;
  }
  if (att.previewUrl && !/^(javascript|vbscript):/i.test(att.previewUrl.trim()) && !att.previewUrl.startsWith('blob:')) {
    return att.previewUrl;
  }
  const objUrl = att.blobUrl || getAttachmentObjectUrl(att.id);
  if (att.mimeType.startsWith('image/') && objUrl) return objUrl;
  if (att.previewUrl && att.previewUrl.startsWith('blob:')) {
    return att.previewUrl;
  }
  if (att.mimeType.startsWith('image/') && att.dataBase64) {
    return `data:${att.mimeType};base64,${att.dataBase64}`;
  }
  const legacyUrl = getLegacyDataUrl(att);
  if (att.mimeType.startsWith('image/') && legacyUrl) return legacyUrl;
  return undefined;
}

function getAttachmentMediaOrBlobUrl(att: Attachment): string | undefined {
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
    if (att.mediaId.startsWith('idb_')) {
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

function canDownloadAttachment(att: ChatAttachment): boolean {
  if (att.viewOnly === true) return false;
  return Boolean(
    getAttachmentBlob(att.id) ||
      extractAttachmentRawUrl(att) ||
      getAttachmentMediaOrBlobUrl(att) ||
      att.textContent !== undefined
  );
}

function decodeDataUrlOrBase64ToBlob(input: string, fallbackMime: string): Blob {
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

async function resolveAttachmentToBlob(att: ChatAttachment): Promise<Blob | null> {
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

function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function isMobileOrTouchDevice(): boolean {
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

function isImageAttachmentFile(att: ChatAttachment): boolean {
  const mime = (att.mimeType || '').toLowerCase().trim();
  if (mime === 'image/svg+xml') return false;
  if (mime.startsWith('image/')) return true;
  const lowerName = (att.name || '').toLowerCase().trim();
  if (/\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(lowerName)) return true;
  const imgUrl = getAttachmentImageUrl(att);
  return Boolean(imgUrl && !imgUrl.toLowerCase().startsWith('data:image/svg+xml'));
}

function isPrintablePreviewFile(mimeType: string, fileName: string): boolean {
  const mime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();
  return (
    mime.startsWith('image/') ||
    mime === 'application/pdf' ||
    /\.(png|jpe?g|webp|gif|bmp|pdf)$/i.test(lowerName)
  );
}

function blobToBase64Payload(blob: Blob): Promise<string> {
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

function normalizeHttpBaseUrl(raw: string | null | undefined): string | null {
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

function getDownloadBridgeBaseCandidates(customServerOverride?: string): string[] {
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

async function uploadToDownloadBridge(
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

function triggerAnchorDownload(href: string, fileName: string, externalSystemTarget = false): void {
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

function formatAttachmentBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isArchiveAttachment(att: Attachment): boolean {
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

type ActiveGenerationPhase = Exclude<MarkAnimationState, 'idle'>;

function deriveGenerationState(
  msg: ChatMessage,
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
): {
  phase: ActiveGenerationPhase;
  phaseLabel: string;
  thoughtPreview?: string;
} {
  const steps = msg.activitySteps ?? [];
  const activeStep = [...steps].reverse().find((s) => s.status === 'active');
  const statusLower = (msg.statusText || '').toLowerCase();

  const openThinkIdx = msg.content.lastIndexOf('<think>');
  const closeThinkIdx = msg.content.lastIndexOf('</think>');
  const isInThinkBlock =
    openThinkIdx !== -1 && (closeThinkIdx === -1 || closeThinkIdx < openThinkIdx);

  let thoughtPreview: string | undefined;
  if (isInThinkBlock) {
    const rawThought = msg.content.slice(openThinkIdx + 7).trim();
    const lines = rawThought
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const lastLine = lines[lines.length - 1];
    if (lastLine) {
      thoughtPreview = lastLine.length > 110 ? `…${lastLine.slice(-110)}` : lastLine;
    }
  }

  if (activeStep?.id === 'image-gen' || statusLower.includes('bild wird generiert')) {
    return { phase: 'image', phaseLabel: t('messageList.phaseImage'), thoughtPreview };
  }

  if (
    isInThinkBlock ||
    activeStep?.id === 'thinking' ||
    activeStep?.id === 'local-think' ||
    statusLower.includes('denkt nach')
  ) {
    return { phase: 'thinking', phaseLabel: t('messageList.phaseThinking'), thoughtPreview };
  }

  const hasVisibleOutput =
    msg.content.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '').trim()
      .length > 0;

  if (
    activeStep?.id === 'writing' ||
    activeStep?.id === 'local-write' ||
    statusLower.includes('schreibt') ||
    statusLower.includes('geschrieben') ||
    hasVisibleOutput
  ) {
    return { phase: 'writing', phaseLabel: t('messageList.phaseWriting') };
  }

  return { phase: 'connecting', phaseLabel: t('messageList.phaseConnecting') };
}

const LiveActivityTimeline: React.FC<{
  phase: ActiveGenerationPhase;
  phaseLabel: string;
  thoughtPreview?: string;
  statusText?: string;
  steps?: ActivityStep[];
  modelLabel?: string;
  startedAt?: number;
  compact?: boolean;
  onSwitchToFastGemini: () => void;
}> = ({
  phase,
  phaseLabel,
  thoughtPreview,
  statusText,
  steps,
  modelLabel,
  startedAt,
  compact,
  onSwitchToFastGemini,
}) => {
  const { t } = useTranslation();
  const [elapsedMs, setElapsedMs] = useState(() =>
    startedAt ? Math.max(0, Date.now() - startedAt) : 0
  );

  useEffect(() => {
    const base = startedAt ?? Date.now();
    setElapsedMs(Math.max(0, Date.now() - base));
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - base));
    }, 100);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const elapsedSec = elapsedMs / 1000;
  const showFastSwitchHint = !compact && modelLabel === 'gemini-4-hydrogen' && elapsedSec >= 7.5;
  const visibleSteps = steps && steps.length > 0 ? steps : [];

  return (
    <div className="mx-card rounded-2xl border border-black/8 dark:border-white/10 bg-[var(--lumina-surface)] px-4 py-3 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <LuminaMark size={16} state={phase} className="shrink-0" />
          <span className="text-xs sm:text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
            {statusText || t('messageList.connectingDefault')}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
          <span className="text-[var(--lumina-accent-text)] font-sans font-medium">
            {phaseLabel}
          </span>
          {modelLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline">{modelLabel}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{elapsedSec.toFixed(1)} s</span>
        </div>
      </div>

      {thoughtPreview && (
        <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6] italic truncate border-t border-black/6 dark:border-white/6 pt-2">
          {thoughtPreview}
        </div>
      )}

      {visibleSteps.length > 0 && (
        <ul className="space-y-1.5 border-t border-black/6 dark:border-white/6 pt-2">
          {visibleSteps.map((step) => (
            <li
              key={step.id}
              className="flex items-center justify-between gap-2 text-xs text-[#444746] dark:text-[#C4C7C5]"
            >
              <div className="flex items-center gap-2 min-w-0">
                {step.status === 'done' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : step.status === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] animate-spin shrink-0" />
                )}
                <span
                  className={`truncate ${
                    step.status === 'active'
                      ? 'font-medium text-[#1F1F1F] dark:text-[#E3E3E3]'
                      : 'text-[#5F6368] dark:text-[#9AA0A6]'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              {step.detail && (
                <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                  {step.detail}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {showFastSwitchHint && (
        <div className="pt-2 border-t border-black/8 dark:border-white/8 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
            {t('messageList.slowModelHint', { model: modelLabel || '' })}
          </span>
          <button
            type="button"
            onClick={onSwitchToFastGemini}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{t('messageList.testFlashLiteBtn')}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  messages,
  isGenerating,
  speakingMessageId,
  loadingSpeechMessageId,
  canSpeak = true,
  userProfile = {
    userName: DEFAULT_USER_NAME,
    userAvatar: DEFAULT_USER_AVATAR,
    showChatAvatars: true,
  },
  scrollContainerRef,
  onScrollToBottom,
  onToggleSpeak,
  onRegenerate,
  onEscalateThinking,
  onOpenEngines,
  onSwitchToFastGemini,
  onQuoteMessage,
  onDeleteMessage,
  onDeleteMessages,
  onBranchFromMessage,
  onRegenerateFromMessage,
  simpleMode = false,
  hasMoreOlderMessages = false,
  isLoadingOlderMessages = false,
  unloadedMessagesHintCount = 0,
  onLoadOlderMessages,
  onLoadAllOlderMessages,
  isCloudQuotaPaused = false,
  onReconnectP2P,
  isReconnectingP2P = false,
  workbenchModuleEnabled = false,
  isWorkbenchRunning = false,
  onExecuteInWorkbench,
  onFetchMissingAttachment,
}) => {
  const { language, locale, t } = useTranslation();
  const showAvatars = userProfile.showChatAvatars !== false;
  const systemNoticeIds = useMemo(
    () => messages.filter((m) => m.type === 'system_notice').map((m) => m.id),
    [messages]
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [, setVaultMediaTick] = useState(0);
  useEffect(() => {
    const onReady = () => setVaultMediaTick((n) => n + 1);
    window.addEventListener('matrixel:vault-media-ready', onReady);
    return () => window.removeEventListener('matrixel:vault-media-ready', onReady);
  }, []);
  const [fetchingAttIds, setFetchingAttIds] = useState<Record<string, boolean>>({});
  const [missingAttUnavailable, setMissingAttUnavailable] = useState<Record<string, boolean>>({});
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    alt?: string;
    viewOnly?: boolean;
    att?: ChatAttachment;
  } | null>(null);
  const [lightboxError, setLightboxError] = useState(false);
  const [saveModal, setSaveModal] = useState<{
    att: ChatAttachment;
    fileName: string;
    mimeType: string;
    sizeBytes?: number;
    blob: Blob | null;
    objectUrl: string | null;
    bridgeUrl: string | null;
    bridgeExpiresAt: number;
    statusKind: 'loading' | 'ready' | 'success' | 'info' | 'error';
    statusText: string;
    isWorking: boolean;
  } | null>(null);
  const [customDownloadServer, setCustomDownloadServer] = useState<string>(() => {
    try {
      return localStorage.getItem(DOWNLOAD_SERVER_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showServerConfigInput, setShowServerConfigInput] = useState(false);
  const [isPrintingAttachment, setIsPrintingAttachment] = useState(false);
  const saveModalObjectUrlRef = useRef<string | null>(null);
  const [galleryToast, setGalleryToast] = useState<string | null>(null);
  const galleryToastTimerRef = useRef<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    messageId: string;
    state: ContextMenuState;
  } | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [showScrollToMessageTop, setShowScrollToMessageTop] = useState(false);
  const longPressMessageRef = useRef<ChatMessage | null>(null);
  const recentSelectionRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  useEffect(() => {
    const onSelChange = () => {
      const s = window.getSelection()?.toString().trim() ?? '';
      if (s) {
        recentSelectionRef.current = { text: s, at: Date.now() };
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, []);
  const resolveQuoteSnippetForMsg = (m: ChatMessage, explicitSel?: string): string | undefined => {
    const live = (explicitSel ?? window.getSelection()?.toString() ?? '').trim();
    const candidate =
      live ||
      (Date.now() - recentSelectionRef.current.at < 1800 ? recentSelectionRef.current.text : '');
    if (!candidate) return undefined;
    // Prüfe grob, ob die Markierung zu dieser Nachricht gehört (oder aus ihr stammt):
    const plainMsg = m.content.replace(/[*_`#>~\[\]()]/g, '');
    const probe = candidate.slice(0, Math.min(28, candidate.length)).replace(/[*_`#>~\[\]()]/g, '').trim();
    if (!probe || m.content.includes(probe) || plainMsg.includes(probe) || live) {
      return candidate;
    }
    return undefined;
  };
  const listRootRef = useRef<HTMLDivElement>(null);
  const prevFirstMsgIdRef = useRef<string | undefined>(messages[0]?.id);
  const DOM_WINDOW_STEP = 60;
  const [domVisibleCount, setDomVisibleCount] = useState<number>(DOM_WINDOW_STEP);
  const lastConvAnchorRef = useRef<string | undefined>(messages[0]?.id);
  const lastTotalLenRef = useRef<number>(messages.length);

  useEffect(() => {
    const firstId = messages[0]?.id;
    const prevTotal = lastTotalLenRef.current;
    lastTotalLenRef.current = messages.length;
    if (messages.length <= DOM_WINDOW_STEP) {
      lastConvAnchorRef.current = firstId;
      if (domVisibleCount !== DOM_WINDOW_STEP) setDomVisibleCount(DOM_WINDOW_STEP);
      return;
    }
    if (firstId !== lastConvAnchorRef.current && Math.abs(messages.length - prevTotal) > 4) {
      lastConvAnchorRef.current = firstId;
      setDomVisibleCount(DOM_WINDOW_STEP);
      return;
    }
    lastConvAnchorRef.current = firstId;
    if (messages.length > prevTotal && messages.length - prevTotal <= 4) {
      const diff = messages.length - prevTotal;
      setDomVisibleCount((prev) => Math.min(messages.length, prev + diff));
    }
  }, [messages]);

  const hiddenOlderDomCount = Math.max(0, messages.length - domVisibleCount);
  const visibleMessages = React.useMemo(
    () => (hiddenOlderDomCount > 0 ? messages.slice(hiddenOlderDomCount) : messages),
    [messages, hiddenOlderDomCount]
  );

  const prevMsgCountRef = useRef<number>(visibleMessages.length);
  const prevScrollHeightRef = useRef<number>(0);
  const lastDomExpandAtRef = useRef<number>(0);
  const userScrollingFlagRef = useRef<boolean>(false);
  const prevScrollTopRef = useRef<number>(0);
  const wasNearBottomBeforeCollapseRef = useRef<boolean>(true);
  const lastObservedHeightRef = useRef<number>(0);

  useLayoutEffect(() => {
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    const currentFirstId = visibleMessages[0]?.id;
    const prevFirstId = prevFirstMsgIdRef.current;
    const prevCount = prevMsgCountRef.current;

    if (
      container &&
      prevFirstId &&
      currentFirstId &&
      currentFirstId !== prevFirstId &&
      visibleMessages.length > prevCount &&
      prevScrollHeightRef.current > 0
    ) {
      const delta = container.scrollHeight - prevScrollHeightRef.current;
      if (delta > 0) {
        container.scrollTop += delta;
      }
    }

    prevFirstMsgIdRef.current = currentFirstId;
    prevMsgCountRef.current = visibleMessages.length;
    if (container) {
      prevScrollHeightRef.current = container.scrollHeight;
      prevScrollTopRef.current = container.scrollTop;
    }
  }, [visibleMessages, scrollContainerRef]);

  useEffect(() => {
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (!container) {
      setShowScrollToBottom(false);
      setShowScrollToMessageTop(false);
      return;
    }

    if (lastObservedHeightRef.current === 0 && container.clientHeight > 0) {
      lastObservedHeightRef.current = container.clientHeight;
    }

    const updateVisibility = () => {
      const currentHeight = container.clientHeight;
      const prevHeight = lastObservedHeightRef.current;

      // Wenn das Chat-Rollo versenkt war (< 80px) und wieder aufgezogen wird (>= 80px)
      if (prevHeight < 80 && currentHeight >= 80) {
        lastObservedHeightRef.current = currentHeight;
        if (wasNearBottomBeforeCollapseRef.current) {
          container.scrollTop = container.scrollHeight;
          window.requestAnimationFrame(() => {
            container.scrollTop = container.scrollHeight;
            prevScrollTopRef.current = container.scrollTop;
            prevScrollHeightRef.current = container.scrollHeight;
          });
        }
        return;
      }

      // Während das Rollo weiter hochgezogen wird und der Nutzer zuvor unten war, unten halten
      if (
        prevHeight >= 80 &&
        currentHeight > prevHeight &&
        wasNearBottomBeforeCollapseRef.current
      ) {
        container.scrollTop = container.scrollHeight;
      }

      lastObservedHeightRef.current = currentHeight;

      // Im minimierten Rollo-Zustand (< 120px) den Scroll-Status nicht fälschlich überschreiben
      if (currentHeight < 120) {
        return;
      }

      const distanceToBottom =
        container.scrollHeight - container.scrollTop - currentHeight;
      wasNearBottomBeforeCollapseRef.current = distanceToBottom < 140;
      setShowScrollToBottom((prev) => (prev ? distanceToBottom > 120 : distanceToBottom > 200));
      setShowScrollToMessageTop(container.scrollTop > 80);

      const scrolledUp = container.scrollTop < prevScrollTopRef.current;
      prevScrollTopRef.current = container.scrollTop;
      prevScrollHeightRef.current = container.scrollHeight;

      const nowMs = Date.now();
      if (
        userScrollingFlagRef.current &&
        scrolledUp &&
        nowMs - lastDomExpandAtRef.current > 450 &&
        container.scrollTop <= 120 &&
        container.scrollHeight > container.clientHeight + 160 &&
        hiddenOlderDomCount > 0
      ) {
        lastDomExpandAtRef.current = nowMs;
        setDomVisibleCount((prev) => Math.min(messages.length, prev + DOM_WINDOW_STEP));
        return;
      }

      if (
        scrolledUp &&
        container.scrollTop <= 24 &&
        container.scrollHeight > container.clientHeight + 120 &&
        hiddenOlderDomCount === 0 &&
        hasMoreOlderMessages &&
        !isLoadingOlderMessages &&
        !isCloudQuotaPaused &&
        onLoadOlderMessages
      ) {
        onLoadOlderMessages();
      }
    };

    updateVisibility();
    const handleUserScroll = () => {
      userScrollingFlagRef.current = true;
      updateVisibility();
      userScrollingFlagRef.current = false;
    };
    container.addEventListener('scroll', handleUserScroll, { passive: true });
    window.addEventListener('resize', updateVisibility, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateVisibility);
      ro.observe(container);
      if (listRootRef.current) ro.observe(listRootRef.current);
    }

    return () => {
      container.removeEventListener('scroll', handleUserScroll);
      window.removeEventListener('resize', updateVisibility);
      ro?.disconnect();
    };
  }, [
    scrollContainerRef,
    messages.length,
    hiddenOlderDomCount,
    hasMoreOlderMessages,
    isLoadingOlderMessages,
    isCloudQuotaPaused,
    onLoadOlderMessages,
  ]);

  const handleScrollToMessageTopClick = () => {
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (!container || !listRootRef.current) return;
    const viewTop = container.getBoundingClientRect().top;
    const items = (Array.from(listRootRef.current.children) as HTMLElement[]).filter(
      (el) => el.offsetHeight > 0
    );
    if (items.length === 0) {
      container.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // Finde die Nachricht, deren Anfang oberhalb des sichtbaren Fensterrands liegt:
    // Steckt man mitten in einer langen Nachricht -> springt an ihren Anfang!
    // Steht man bereits am Anfang einer Nachricht -> springt zum Anfang der Nachricht darüber!
    let targetEl: HTMLElement | null = null;
    for (let i = items.length - 1; i >= 0; i--) {
      const relTop = items[i].getBoundingClientRect().top - viewTop;
      if (relTop < -28) {
        targetEl = items[i];
        break;
      }
    }
    if (targetEl) {
      const delta = targetEl.getBoundingClientRect().top - viewTop - 16;
      container.scrollBy({ top: delta, behavior: 'smooth' });
    } else {
      container.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleScrollToBottomClick = () => {
    wasNearBottomBeforeCollapseRef.current = true;
    if (onScrollToBottom) {
      onScrollToBottom();
      return;
    }
    const container =
      scrollContainerRef?.current ??
      (listRootRef.current?.closest('.overflow-y-auto') as HTMLElement | null);
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    setLightboxError(false);
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const copyPlainText = async (text: string, markId?: string) => {
    if (!text) return;
    try {
      await copyTextReliable(text);
      if (markId) {
        setCopiedId(markId);
        window.setTimeout(() => setCopiedId(null), 1800);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  const extractMermaidBlocksFromText = (text: string): string[] => {
    if (!text || !text.includes('```mermaid')) return [];
    const blocks: string[] = [];
    const re = /(?:^|\n)```mermaid[ \t]*\r?\n([\s\S]*?)\r?\n```(?=\r?\n|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const candidate = (m[1] || '').trim();
      if (
        candidate &&
        /^(graph|flowchart)\s+(TD|TB|BT|RL|LR)\b/i.test(candidate) &&
        !candidate.includes('const ')
      ) {
        blocks.push(candidate);
      }
    }
    return blocks;
  };

  const handleSaveMermaidSvgAsPng = async (svgMarkup: string, toWhiteboard = false) => {
    try {
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG load error'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(800, img.naturalWidth || 900);
      canvas.height = Math.max(400, img.naturalHeight || 500);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/png'));
      if (!pngBlob) return;
      if (toWhiteboard) {
        const file = new File([pngBlob], `diagramm-${Date.now()}.png`, { type: 'image/png' });
        window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard' } }));
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } }));
        }, 140);
      } else {
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `Matrixel-Diagramm-${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(pngUrl), 2000);
      }
    } catch (err) {
      console.warn('Mermaid PNG Export fehlgeschlagen:', err);
    }
  };

  const extractMarkdownTablesFromText = (text: string): string[][][] => {
    if (!text || !text.includes('|')) return [];
    const lines = text.split(/\r?\n/);
    const tables: string[][][] = [];
    let current: string[][] = [];
    let hasSeparator = false;

    const flush = () => {
      if (current.length >= 2 && hasSeparator) {
        tables.push(current);
      }
      current = [];
      hasSeparator = false;
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('|') && line.endsWith('|') && line.length > 2) {
        const cells = line
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());
        if (cells.every((c) => /^:?-{2,}:?$/.test(c))) {
          hasSeparator = true;
          continue;
        }
        current.push(cells);
      } else {
        flush();
      }
    }
    flush();
    return tables;
  };

  const handleExportTableCsv = (table: string[][], msgId: string, tableIdx: number) => {
    const csvRows = table.map((row) =>
      row
        .map((cell) => {
          const clean = cell.replace(/\*\*/g, '').replace(/`/g, '').replace(/"/g, '""');
          return `"\${clean}"`;
        })
        .join(';')
    );
    // UTF-8 BOM + Semikolon für sofortiges Öffnen in LibreOffice Calc / Excel mit deutschen Umlauten
    const csvContent = '\uFEFF' + csvRows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Matrixel-Tabelle-\${msgId.slice(0, 6)}-\${tableIdx + 1}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleCopyTableTsv = async (table: string[][], msgId: string) => {
    const tsv = table
      .map((row) => row.map((c) => c.replace(/\*\*/g, '').replace(/`/g, '')).join('\t'))
      .join('\n');
    await copyPlainText(tsv, msgId);
  };

  const handleSendImageToWhiteboard = async (srcUrl: string, name?: string) => {
    try {
      const resp = await fetch(srcUrl);
      const blob = await resp.blob();
      const file = new File([blob], name || `chat-bild-${Date.now()}.png`, { type: blob.type || 'image/png' });
      window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'whiteboard' } }));
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } }));
      }, 140);
    } catch (err) {
      console.warn('Konnte Bild nicht ans Skizzenbrett übergeben:', err);
    }
  };

  const handleExportSingleMessageMd = (msg: ChatMessage) => {
    const content = (msg.content || '').trim();
    if (!content) return;
    const stamp = new Date(msg.createdAt || Date.now()).toISOString().slice(0, 16).replace('T', '_').replace(/:/g, '-');
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Matrixel-Antwort-${stamp}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleExportSingleMessagePdf = (msg: ChatMessage) => {
    const content = (msg.content || '').trim();
    if (!content) return;
    const win = window.open('', '_blank', 'width=900,height=750');
    if (!win) return;
    const escaped = formatMarkdownForPdfPrint(content);
    const sender = msg.senderName || msg.modelLabel || 'Matrixel KI';
    const dateStr = new Date(msg.createdAt || Date.now()).toLocaleString('de-DE');
    win.document.write(`<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>Matrixel Antwort – ${sender}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1e293b; max-width: 780px; margin: 32px auto; padding: 0 20px; line-height: 1.6; }
    .hdr { border-bottom: 2px solid #cbd5e1; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: baseline; }
    .title { font-size: 18px; font-weight: 700; color: #0f172a; }
    .meta { font-size: 12px; color: #64748b; }
    pre {  word-wrap: break-word; font-family: inherit; font-size: 14px; margin: 0; }
    @media print { .no-print { display: none; } body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="title">🦉 ${sender}</div>
    <div class="meta">${dateStr}</div>
  </div>
  <pre>${escaped}</pre>
  <script>window.onload = () => { setTimeout(() => { window.print(); }, 250); };</script>
</body>
</html>`);
    win.document.close();
  };

  const handleCopy = async (msg: ChatMessage) => {
    await copyPlainText(msg.content, msg.id);
  };

  const closeSaveModal = () => {
    if (saveModalObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(saveModalObjectUrlRef.current);
      } catch {
        // Ignore revoke error
      }
      saveModalObjectUrlRef.current = null;
    }
    setIsPrintingAttachment(false);
    document.getElementById('root')?.classList.remove('print:hidden');
    setSaveModal(null);
  };

  const showGallerySavedToast = (target: 'gallery' | 'downloads' = 'gallery') => {
    if (galleryToastTimerRef.current) {
      window.clearTimeout(galleryToastTimerRef.current);
    }
    setGalleryToast(
      target === 'downloads' ? t('chat.savedToDownloads') : t('chat.savedToGallery')
    );
    galleryToastTimerRef.current = window.setTimeout(() => {
      setGalleryToast(null);
      galleryToastTimerRef.current = null;
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (galleryToastTimerRef.current) {
        window.clearTimeout(galleryToastTimerRef.current);
      }
      if (saveModalObjectUrlRef.current) {
        try {
          URL.revokeObjectURL(saveModalObjectUrlRef.current);
        } catch {
          // Ignore revoke error
        }
      }
      document.getElementById('root')?.classList.remove('print:hidden');
    };
  }, []);

  useEffect(() => {
    if (!saveModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSaveModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveModal]);

  const openSaveAttachmentModal = async (
    attachment: ChatAttachment,
    autoStartBackgroundDownload = true
  ): Promise<void> => {
    if (attachment.viewOnly) return;
    setLightboxImage(null);

    if (saveModalObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(saveModalObjectUrlRef.current);
      } catch {
        // Ignore revoke error
      }
      saveModalObjectUrlRef.current = null;
    }

    const fileName = (attachment.name || '').trim() || 'download';
    const mimeType = (attachment.mimeType || '').trim() || 'application/octet-stream';

    // Immediate visible modal on touch/tap (100% immediate touch feedback)
    setSaveModal({
      att: attachment,
      fileName,
      mimeType,
      sizeBytes: attachment.sizeBytes,
      blob: null,
      objectUrl: getAttachmentImageUrl(attachment) || null,
      bridgeUrl: null,
      bridgeExpiresAt: 0,
      statusKind: 'loading',
      statusText: ct(language, 'savePreparing'),
      isWorking: true,
    });

    try {
      const resolvedBlob = await resolveAttachmentToBlob(attachment);
      if (!resolvedBlob) {
        setSaveModal((prev) =>
          prev
            ? {
                ...prev,
                statusKind: 'error',
                statusText: ct(language, 'saveLoadError'),
                isWorking: false,
              }
            : null
        );
        return;
      }

      const blob =
        resolvedBlob.type === mimeType
          ? resolvedBlob
          : new Blob([resolvedBlob], { type: mimeType });
      const objectUrl = URL.createObjectURL(blob);
      saveModalObjectUrlRef.current = objectUrl;

      const rawUrl = extractAttachmentRawUrl(attachment);
      const directHttpUrl =
        /^https?:\/\//i.test(rawUrl) ? rawUrl : null;

      const bridgeResult = await uploadToDownloadBridge(
        fileName,
        mimeType,
        blob,
        customDownloadServer
      );

      const finalBridgeUrl = bridgeResult?.downloadUrl || directHttpUrl;
      const finalExpiresAt = bridgeResult?.expiresAt || (directHttpUrl ? Date.now() + 300_000 : 0);

      if (autoStartBackgroundDownload && finalBridgeUrl) {
        triggerAnchorDownload(finalBridgeUrl, fileName, isNativeCapacitorApp());
        setSaveModal((prev) =>
          prev
            ? {
                ...prev,
                blob,
                sizeBytes: blob.size,
                objectUrl,
                bridgeUrl: finalBridgeUrl,
                bridgeExpiresAt: finalExpiresAt,
                statusKind: 'success',
                statusText: ct(language, 'saveHandedToDownloads'),
                isWorking: false,
              }
            : null
        );
        return;
      }

      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              blob,
              sizeBytes: blob.size,
              objectUrl,
              bridgeUrl: finalBridgeUrl,
              bridgeExpiresAt: finalExpiresAt,
              statusKind: 'ready',
              statusText: ct(language, 'saveReadyHint'),
              isWorking: false,
            }
          : null
      );
    } catch {
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              statusKind: 'error',
              statusText: ct(language, 'saveLoadError'),
              isWorking: false,
            }
          : null
      );
    }
  };

  const handleDirectDownloadFromModal = async (): Promise<void> => {
    if (!saveModal || !saveModal.blob) return;
    setSaveModal((prev) =>
      prev
        ? {
            ...prev,
            isWorking: true,
            statusKind: 'loading',
            statusText: ct(language, 'savePreparing'),
          }
        : null
    );

    let activeBridgeUrl =
      saveModal.bridgeUrl && saveModal.bridgeExpiresAt > Date.now() + 3000
        ? saveModal.bridgeUrl
        : null;

    if (!activeBridgeUrl) {
      const freshBridge = await uploadToDownloadBridge(
        saveModal.fileName,
        saveModal.mimeType,
        saveModal.blob,
        customDownloadServer
      );
      if (freshBridge) {
        activeBridgeUrl = freshBridge.downloadUrl;
        setSaveModal((prev) =>
          prev
            ? {
                ...prev,
                bridgeUrl: freshBridge.downloadUrl,
                bridgeExpiresAt: freshBridge.expiresAt,
              }
            : null
        );
      }
    }

    if (activeBridgeUrl) {
      triggerAnchorDownload(activeBridgeUrl, saveModal.fileName, isNativeCapacitorApp());
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              isWorking: false,
              statusKind: 'success',
              statusText: ct(language, 'saveHandedToDownloads'),
            }
          : null
      );
      return;
    }

    if (saveModal.objectUrl) {
      triggerAnchorDownload(saveModal.objectUrl, saveModal.fileName, false);
    }

    if (isNativeCapacitorApp()) {
      setShowServerConfigInput(true);
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              isWorking: false,
              statusKind: 'info',
              statusText: ct(language, 'saveNoServerHint'),
            }
          : null
      );
    } else {
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              isWorking: false,
              statusKind: 'success',
              statusText: ct(language, 'saveHandedToDownloads'),
            }
          : null
      );
    }
  };

  const handleNativeShareFromModal = async (): Promise<void> => {
    if (!saveModal || !saveModal.blob) return;
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              statusKind: 'info',
              statusText: ct(language, 'saveShareBlockedHint'),
            }
          : null
      );
      return;
    }

    try {
      const file = new File([saveModal.blob], saveModal.fileName, {
        type: saveModal.mimeType || 'application/octet-stream',
      });
      await navigator.share({
        files: [file],
        title: saveModal.fileName,
      });
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              statusKind: 'success',
              statusText: ct(language, 'saveShareOpened'),
            }
          : null
      );
    } catch (shareErr) {
      const errName =
        shareErr instanceof DOMException
          ? shareErr.name
          : typeof shareErr === 'object' && shareErr !== null && 'name' in shareErr
          ? String((shareErr as { name?: unknown }).name)
          : '';
      if (errName === 'AbortError') return;
      setSaveModal((prev) =>
        prev
          ? {
              ...prev,
              statusKind: 'info',
              statusText: ct(language, 'saveShareBlockedHint'),
            }
          : null
      );
    }
  };

  const handlePrintFromModal = () => {
    if (!saveModal) return;
    const rootEl = document.getElementById('root');
    rootEl?.classList.add('print:hidden');
    setIsPrintingAttachment(true);

    const cleanupPrint = () => {
      rootEl?.classList.remove('print:hidden');
      setIsPrintingAttachment(false);
      window.removeEventListener('afterprint', cleanupPrint);
    };
    window.addEventListener('afterprint', cleanupPrint);

    window.setTimeout(() => {
      try {
        window.print();
      } catch {
        cleanupPrint();
      }
      window.setTimeout(cleanupPrint, 3000);
    }, 120);
  };

  const handleDownloadAttachment = async (attachment: ChatAttachment): Promise<void> => {
    if (attachment.viewOnly) return;

    // Native Android app: 1-tap direct save for ALL file types (Gallery for images, Downloads/Matrixel for all other files)
    if (isNativeCapacitorApp()) {
      const isRasterImage = isImageAttachmentFile(attachment);
      const fallbackName = isRasterImage
        ? `matrixel-bild-${Date.now()}.png`
        : `matrixel-datei-${Date.now()}`;
      const fileName = (attachment.name || '').trim() || fallbackName;
      try {
        const directImgUrl = isRasterImage ? getAttachmentImageUrl(attachment) : '';
        if (
          isRasterImage &&
          directImgUrl &&
          directImgUrl.startsWith('data:image/') &&
          !directImgUrl.toLowerCase().startsWith('data:image/svg+xml')
        ) {
          const savedDirectly = await saveImageCrossPlatform(directImgUrl, fileName);
          if (savedDirectly) {
            showGallerySavedToast('gallery');
            return;
          }
        }

        const resolvedBlob = await resolveAttachmentToBlob(attachment);
        if (resolvedBlob) {
          const effectiveMime = (attachment.mimeType || resolvedBlob.type || '').trim() || undefined;
          const savedTarget = await saveAttachmentBlobOnAndroidNative(
            resolvedBlob,
            fileName,
            effectiveMime
          );
          if (savedTarget) {
            showGallerySavedToast(savedTarget);
            return;
          }
        }

        if (isRasterImage && directImgUrl) {
          const savedFallbackImg = await saveImageCrossPlatform(directImgUrl, fileName);
          if (savedFallbackImg) {
            showGallerySavedToast('gallery');
            return;
          }
        }
      } catch {
        // Fall through to Save/Open modal below
      }
    }

    // Legacy Save/Share modal removed on mobile/tablet in favor of direct native download

    try {
      const mimeType = (attachment.mimeType || '').trim() || 'application/octet-stream';
      const resolvedBlob = await resolveAttachmentToBlob(attachment);
      if (!resolvedBlob) {
        await openSaveAttachmentModal(attachment, false);
        return;
      }

      const blob =
        resolvedBlob.type === mimeType
          ? resolvedBlob
          : new Blob([resolvedBlob], { type: mimeType });
      const fileName = (attachment.name || '').trim() || 'download';

      const blobUrl = URL.createObjectURL(blob);
      triggerAnchorDownload(blobUrl, fileName, false);
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore revoke errors
        }
      }, 5000);
    } catch {
      await openSaveAttachmentModal(attachment, false);
    }
  };

  const buildImageFallbackAttachment = (src: string, filename?: string): ChatAttachment => {
    let detectedMime = 'image/png';
    if (src.startsWith('data:image/')) {
      const semiIdx = src.indexOf(';');
      if (semiIdx > 5) {
        detectedMime = src.slice(5, semiIdx) || 'image/png';
      }
    }
    return {
      id: `img-${Date.now()}`,
      name: filename || `matrixel-bild-${Date.now()}.png`,
      mimeType: detectedMime,
      dataBase64: '',
      previewUrl: src,
    };
  };

  const downloadMessageMarkdown = (msg: ChatMessage) => {
    const content = msg.content.trim();
    if (!content) return;
    void handleDownloadAttachment({
      id: `md-${msg.id}`,
      name: `matrixel-antwort-${new Date(msg.createdAt).toISOString().slice(0, 10)}.md`,
      mimeType: 'text/markdown;charset=utf-8',
      dataBase64: '',
      textContent: content,
    });
  };

  const openSystemNoticeMenu = (
    msg: ChatMessage,
    index: number,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto'
  ) => {
    // Collect contiguous system_notice items around this index
    let start = index;
    while (start > 0 && messages[start - 1]?.type === 'system_notice') {
      start -= 1;
    }
    let end = index;
    while (end < messages.length - 1 && messages[end + 1]?.type === 'system_notice') {
      end += 1;
    }
    const adjacentIds = messages.slice(start, end + 1).map((m) => m.id);

    const items: ContextMenuItem[] = [
      {
        id: 'delete-notice',
        label: t('messageList.deleteThisNotice'),
        icon: <Trash2 className="w-4 h-4" />,
        destructive: true,
        onSelect: () => onDeleteMessage(msg.id),
      },
    ];

    if (onDeleteMessages && adjacentIds.length > 1 && adjacentIds.length < systemNoticeIds.length) {
      items.push({
        id: 'delete-adjacent-notices',
        label: t('messageList.deleteAdjacentNotices', { count: adjacentIds.length }),
        icon: <Trash2 className="w-4 h-4" />,
        destructive: true,
        dividerBefore: true,
        onSelect: () => onDeleteMessages(adjacentIds),
      });
    }

    if (onDeleteMessages && systemNoticeIds.length > 1) {
      items.push({
        id: 'delete-all-notices',
        label: t('messageList.deleteAllNotices', { count: systemNoticeIds.length }),
        icon: <Trash2 className="w-4 h-4" />,
        destructive: true,
        dividerBefore: adjacentIds.length <= 1 || adjacentIds.length === systemNoticeIds.length,
        onSelect: () => onDeleteMessages(systemNoticeIds),
      });
    }

    setContextMenu({
      messageId: msg.id,
      state: {
        x,
        y,
        mode,
        title: t('messageList.noticeMenuTitle'),
        subtitle: `${formatMessageTimestamp(msg.createdAt, locale)} · ${msg.content}`,
        items,
      },
    });
  };

  const openMessageMenu = (
    msg: ChatMessage,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto',
    target?: EventTarget | null
  ) => {
    const liveSel =
      typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : '';
    const selectedText =
      liveSel ||
      (Date.now() - recentSelectionRef.current.at < 1800 ? recentSelectionRef.current.text : '');

    let targetedImage: {
      src: string;
      alt?: string;
      viewOnly?: boolean;
      att?: ChatAttachment;
    } | null = null;
    if (target instanceof HTMLImageElement && target.src) {
      const matchedAtt = msg.attachments?.find((att) => getAttachmentImageUrl(att) === target.src);
      targetedImage = {
        src: target.src,
        alt: target.alt || undefined,
        viewOnly: Boolean(matchedAtt?.viewOnly),
        att: matchedAtt,
      };
    } else if (msg.attachments) {
      for (const att of msg.attachments) {
        const url = getAttachmentImageUrl(att);
        if (url) {
          targetedImage = { src: url, alt: att.name, viewOnly: Boolean(att.viewOnly), att };
          break;
        }
      }
    }

    const speechAvailable = !msg.isError && canSpeak && msg.content.trim().length > 0;
    const isSpeakingThis =
      speakingMessageId === msg.id || loadingSpeechMessageId === msg.id;

    const cm = getContextMenuLabels(language);
    const items: ContextMenuItem[] = [];

    items.push({
      id: 'copy-selection',
      label: cm.copySelection,
      icon: <Copy className="w-4 h-4" />,
      disabled: !selectedText,
      onSelect: () => {
        if (selectedText) void copyPlainText(selectedText);
      },
    });

    if (msg.content.trim()) {
      items.push({
        id: 'copy-message',
        label: msg.isError ? t('messageList.copyError') : cm.copyMessage,
        icon: <Copy className="w-4 h-4" />,
        onSelect: () => void handleCopy(msg),
      });
      if (!msg.isError && !simpleMode) {
        items.push({
          id: 'quote-message',
          label: selectedText ? `${cm.quote} (Auswahl)` : cm.quote,
          icon: <Quote className="w-4 h-4" />,
          onSelect: () => {
            const snippet = resolveQuoteSnippetForMsg(msg, selectedText);
            recentSelectionRef.current = { text: '', at: 0 };
            onQuoteMessage(msg, snippet);
          },
        });
      }
    }

    if (targetedImage) {
      items.push({
        id: 'zoom-image',
        label: t('messageList.zoomImageAria'),
        icon: <ZoomIn className="w-4 h-4" />,
        dividerBefore: items.length > 0,
        onSelect: () => setLightboxImage(targetedImage!),
      });
      if (!targetedImage.viewOnly) {
        const imageTarget = targetedImage;
        items.push({
          id: 'save-image',
          label: ct(language, 'confSaveFileBtn'),
          icon: <ImageDown className="w-4 h-4" />,
          onSelect: () => {
            void handleDownloadAttachment(
              imageTarget.att ?? buildImageFallbackAttachment(imageTarget.src, imageTarget.alt)
            );
          },
        });
      }
    }

    const downloadableNonTargeted = (msg.attachments ?? []).filter(
      (att) => canDownloadAttachment(att) && (!targetedImage?.att || targetedImage.att.id !== att.id)
    );
    for (const att of downloadableNonTargeted) {
      items.push({
        id: `save-att-${att.id}`,
        label:
          downloadableNonTargeted.length === 1 && !targetedImage
            ? ct(language, 'confSaveFileBtn')
            : `${ct(language, 'confSaveFileBtn')}: ${att.name}`,
        icon: <Download className="w-4 h-4" />,
        dividerBefore: items.length > 0 && !targetedImage && att.id === downloadableNonTargeted[0]?.id,
        onSelect: () => {
          void openSaveAttachmentModal(att, true);
        },
      });
    }

    if (speechAvailable) {
      items.push({
        id: 'speak',
        label: isSpeakingThis ? t('messageList.stopSpeakMessage') : t('messageList.speakMessage'),
        icon: isSpeakingThis ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />,
        dividerBefore: items.length > 0 && !targetedImage,
        onSelect: () => onToggleSpeak(msg),
      });
    }

    if (!isGenerating) {
      items.push({
        id: 'regenerate-here',
        label: msg.isError
          ? t('messageList.retryBtn')
          : msg.role === 'user'
          ? t('messageList.askAgainMenu')
          : t('messageList.regenerateMessage'),
        icon: <RotateCcw className="w-4 h-4" />,
        dividerBefore: items.length > 0,
        onSelect: () => onRegenerateFromMessage(msg.id),
      });
      if (!msg.isError && !simpleMode) {
        items.push({
          id: 'branch-chat',
          label: t('messageList.branchMessage'),
          icon: <GitBranch className="w-4 h-4" />,
          onSelect: () => onBranchFromMessage(msg.id),
        });
      }
    }

    if (!simpleMode && msg.role === 'assistant' && !msg.isError && msg.content.trim()) {
      items.push({
        id: 'save-md',
        label: t('messageList.saveMarkdownMenu'),
        icon: <Download className="w-4 h-4" />,
        onSelect: () => downloadMessageMarkdown(msg),
      });
    }

    items.push({
      id: 'delete-message',
      label: msg.isError ? t('messageList.deleteErrorMenu') : t('messageList.deleteMessage'),
      icon: <Trash2 className="w-4 h-4" />,
      destructive: true,
      dividerBefore: items.length > 0,
      onSelect: () => onDeleteMessage(msg.id),
    });

    const timeLabel = new Date(msg.createdAt).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });

    const rawUserSender = msg.senderName?.trim() || userProfile.userName;
    const resolvedUserTitle =
      !rawUserSender || rawUserSender === DEFAULT_USER_NAME
        ? t('messageList.yourMessageTitle')
        : rawUserSender;

    setContextMenu({
      messageId: msg.id,
      state: {
        x,
        y,
        mode,
        title:
          msg.role === 'user'
            ? resolvedUserTitle
            : msg.isError
            ? t('messageList.errorTitle')
            : simpleMode
            ? formatAssistantHeaderLabel(msg)
            : msg.modelLabel || formatAssistantHeaderLabel(msg),
        subtitle: timeLabel,
        items,
      },
    });
  };

  const { handlers: longPressHandlers, consumeLongPress } = useTouchLongPress(
    (point, target) => {
      const targetMsg = longPressMessageRef.current;
      if (!targetMsg) return;
      if (targetMsg.type === 'system_notice') {
        const idx = messages.findIndex((m) => m.id === targetMsg.id);
        openSystemNoticeMenu(targetMsg, Math.max(0, idx), point.x, point.y, 'sheet');
        return;
      }
      openMessageMenu(targetMsg, point.x, point.y, 'sheet', target);
    }
  );

  const renderAttachmentRightsControl = (att: ChatAttachment) => {
    if (att.viewOnly === true) {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg border border-black/8 dark:border-white/10 bg-[var(--lumina-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] select-none shrink-0">
          {ct(language, 'attViewOnly')}
        </span>
      );
    }

    if (!canDownloadAttachment(att)) {
      return null;
    }

    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void handleDownloadAttachment(att);
        }}
        className="mx-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[var(--lumina-surface-hover)] transition-colors cursor-pointer shrink-0"
        title={ct(language, 'confSaveFileBtn')}
      >
        <Download className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
        <span>{ct(language, 'attDownloadBtn').replace(/^⬇️\s*/, '')}</span>
      </button>
    );
  };

  const triggerAttachmentSave = async (att: Attachment, msgId?: string) => {
    if (att.viewOnly === true) return;
    let rawUrl = getAttachmentMediaOrBlobUrl(att) || '';
    if (!rawUrl && onFetchMissingAttachment && msgId) {
      setFetchingAttIds((p) => ({ ...p, [att.id]: true }));
      try {
        await onFetchMissingAttachment(msgId, att.id);
      } finally {
        setFetchingAttIds((p) => ({ ...p, [att.id]: false }));
      }
      return;
    }
    try {
      let downloadHref = '';
      let revokeLater = false;
      if (rawUrl.startsWith('data:')) {
        const commaIdx = rawUrl.indexOf(',');
        const meta = commaIdx >= 0 ? rawUrl.slice(0, commaIdx) : '';
        const payload = commaIdx >= 0 ? rawUrl.slice(commaIdx + 1) : '';
        const isBase64 = meta.includes(';base64');
        const bytes = isBase64
          ? Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))
          : new TextEncoder().encode(decodeURIComponent(payload));
        const blob = new Blob([bytes], { type: att.mimeType || 'application/octet-stream' });
        downloadHref = URL.createObjectURL(blob);
        revokeLater = true;
      } else if (rawUrl) {
        downloadHref = rawUrl;
      } else if (typeof att.textContent === 'string' && att.textContent.length > 0) {
        const blob = new Blob([att.textContent], { type: att.mimeType || 'text/plain;charset=utf-8' });
        downloadHref = URL.createObjectURL(blob);
        revokeLater = true;
      }
      if (!downloadHref) return;
      const a = document.createElement('a');
      a.href = downloadHref;
      a.download = att.name || 'dokument';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revokeLater) {
        window.setTimeout(() => URL.revokeObjectURL(downloadHref), 30000);
      }
    } catch (err) {
      console.error('[Matrixel] Attachment save failed:', err);
    }
  };

  const renderMessageAttachment = (att: Attachment, role: 'user' | 'assistant', msgId?: string) => {
    const isViewOnly = att.viewOnly === true;
    const imgUrl = getAttachmentImageUrl(att);
    const mediaUrl = getAttachmentMediaOrBlobUrl(att);
    const sizeLabel = formatAttachmentBytes(att.sizeBytes);
    const isAudio = att.mimeType.startsWith('audio/');
    const isVideo = att.mimeType.startsWith('video/');
    const isArchive = isArchiveAttachment(att);

    const viewOnlyEvents = isViewOnly
      ? {
          onContextMenu: (e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
          },
          onDragStart: (e: React.DragEvent) => {
            e.preventDefault();
          },
        }
      : {};

    if (imgUrl) {
      return (
        <div
          key={att.id}
          {...viewOnlyEvents}
          className={`mx-card inline-flex flex-col overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] ${
            isViewOnly ? 'select-none' : ''
          }`}
        >
          <img
            src={imgUrl}
            alt={att.name}
            draggable={!isViewOnly}
            onContextMenu={
              isViewOnly
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            onDragStart={isViewOnly ? (e) => e.preventDefault() : undefined}
            onClick={() => {
              if (consumeLongPress()) return;
              setLightboxImage({ src: imgUrl, alt: att.name, viewOnly: isViewOnly, att });
            }}
            className={`${
              role === 'user'
                ? 'max-h-56 object-cover'
                : 'max-h-96 object-contain bg-[#F8F9FA] dark:bg-[#1E1F20]'
            } cursor-zoom-in ${isViewOnly ? 'select-none' : ''}`}
          />
          <ChatImageCardFooter
            fileName={att.name}
            isViewOnly={isViewOnly}
            viewOnlyLabel={ct(language, 'attViewOnly')}
            canDownload={canDownloadAttachment(att)}
            whiteboardLabel={t('messageList.sendToWhiteboard')}
            whiteboardTitle={t('messageList.sendToWhiteboardTitle')}
            easelLabel={t('messageList.sendToEasel')}
            easelTitle={t('messageList.sendToEaselTitle')}
            saveLabel={ct(language, 'attDownloadBtn')}
            saveTitle={ct(language, 'confSaveFileBtn')}
            onSendToWhiteboard={async (ev) => {
              ev.stopPropagation();
              try {
                let blob: Blob | null = null;
                if (imgUrl.startsWith('data:')) {
                  const comma = imgUrl.indexOf(',');
                  const bstr = atob(imgUrl.slice(comma + 1));
                  const u8 = new Uint8Array(bstr.length);
                  for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
                  blob = new Blob([u8], { type: att.mimeType || 'image/png' });
                } else {
                  const r = await fetch(imgUrl);
                  if (r.ok) blob = await r.blob();
                }
                if (!blob) return;
                const file = new File([blob], att.name || 'chat-bild.png', { type: blob.type || 'image/png' });
                window.dispatchEvent(
                  new CustomEvent('matrixel:open-backdrop-stage', {
                    detail: { stage: 'whiteboard', forceOpen: true },
                  })
                );
                window.setTimeout(() => {
                  window.dispatchEvent(
                    new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } })
                  );
                }, 90);
              } catch {}
            }}
            onSendToEasel={(ev) => {
              ev.stopPropagation();
              window.dispatchEvent(
                new CustomEvent('matrixel:send-to-easel', {
                  detail: {
                    title: att.name || 'Chat-Bild',
                    mediaId: att.mediaId,
                    dataUrl: imgUrl,
                    mimeType: att.mimeType || 'image/png',
                  },
                })
              );
            }}
            onSave={(ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              void handleDownloadAttachment(att);
            }}
          />
        </div>
      );
    }

    if ((att.mimeType || '').startsWith('image/') && !imgUrl && !(att as ChatAttachment & { e2eeLocked?: boolean }).e2eeLocked && onFetchMissingAttachment && msgId) {
      const busy = Boolean(fetchingAttIds[att.id]);
      const unavail = Boolean(missingAttUnavailable[att.id]);
      return (
        <div key={att.id} className="mx-card inline-flex flex-col gap-2 rounded-2xl border border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] p-3 max-w-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ImageDown className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate">{att.name}</div>
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">{t('messageList.imageNotOnDeviceHint')}</div>
            </div>
          </div>
          {unavail ? (
            <div className="text-[11px] text-amber-700 dark:text-amber-300 leading-snug">{t('messageList.fetchImageUnavailable')}</div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setFetchingAttIds((p) => ({ ...p, [att.id]: true }));
                try {
                  const ok = await onFetchMissingAttachment(msgId, att.id);
                  if (!ok) setMissingAttUnavailable((p) => ({ ...p, [att.id]: true }));
                } finally {
                  setFetchingAttIds((p) => ({ ...p, [att.id]: false }));
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--lumina-accent-soft)] hover:bg-[var(--lumina-accent-soft-hover)] text-[var(--lumina-accent-soft-fg)] px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
              <span>{busy ? t('messageList.fetchingImageBtn') : t('messageList.fetchImageBtn')}</span>
            </button>
          )}
        </div>
      );
    }

    if (isVideo && mediaUrl) {
      return (
        <div
          key={att.id}
          {...viewOnlyEvents}
          className={`mx-card inline-flex flex-col overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] max-w-[320px] ${
            isViewOnly ? 'select-none' : ''
          }`}
        >
          <video
            controls
            controlsList={isViewOnly ? 'nodownload' : undefined}
            disablePictureInPicture={isViewOnly}
            onContextMenu={
              isViewOnly
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            onDragStart={isViewOnly ? (e) => e.preventDefault() : undefined}
            src={mediaUrl}
            preload="metadata"
            className="max-h-56 w-full bg-black/90 object-contain"
          />
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-black/6 dark:border-white/8 bg-[var(--lumina-surface)]">
            <span className="text-xs text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-[170px]">
              {att.name}
            </span>
            {renderAttachmentRightsControl(att)}
          </div>
        </div>
      );
    }

    if (isAudio && mediaUrl) {
      return (
        <div
          key={att.id}
          {...viewOnlyEvents}
          className={`mx-card rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-3 py-2 space-y-2 min-w-[240px] max-w-[320px] ${
            isViewOnly ? 'select-none' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileAudio className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
              <span className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-[150px]">
                {att.name}
              </span>
              {sizeLabel && (
                <span className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums shrink-0">
                  {sizeLabel}
                </span>
              )}
            </div>
            {renderAttachmentRightsControl(att)}
          </div>
          <audio
            controls
            controlsList={isViewOnly ? 'nodownload' : undefined}
            onContextMenu={
              isViewOnly
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            src={mediaUrl}
            preload="metadata"
            className="w-full h-8"
          />
        </div>
      );
    }

    const fileBusy = Boolean(fetchingAttIds[att.id]);
    const hasDirectPayload = Boolean(mediaUrl || (typeof att.textContent === 'string' && att.textContent.length > 0));
    const canSaveOrFetchFile = !isViewOnly && (hasDirectPayload || Boolean(onFetchMissingAttachment && msgId));
    return (
      <div
        key={att.id}
        {...viewOnlyEvents}
        className={`mx-card inline-flex items-center gap-2.5 rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-3 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] ${
          isViewOnly ? 'select-none' : ''
        }`}
      >
        <button
          type="button"
          disabled={!canSaveOrFetchFile || fileBusy}
          onClick={(e) => {
            e.stopPropagation();
            void triggerAttachmentSave(att, msgId);
          }}
          title={isViewOnly ? att.name : `${att.name} speichern`}
          className={`inline-flex items-center gap-2 min-w-0 text-left ${
            canSaveOrFetchFile ? 'hover:text-[var(--lumina-accent-text)] cursor-pointer' : 'cursor-default'
          }`}
        >
          {isArchive ? (
            <FileArchive className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          ) : isAudio ? (
            <FileAudio className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          ) : isVideo ? (
            <FileVideo className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          ) : (
            <FileText className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          )}
          <span className="truncate max-w-[170px] font-medium underline-offset-2 hover:underline">{att.name}</span>
          {sizeLabel && (
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums shrink-0">
              {sizeLabel}
            </span>
          )}
          {canSaveOrFetchFile && (
            <span className="inline-flex items-center justify-center rounded-lg bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] p-1 shrink-0">
              {fileBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            </span>
          )}
        </button>
        {renderAttachmentRightsControl(att)}
      </div>
    );
  };

  return (
    <>
      <div ref={listRootRef} className="w-full max-w-3xl mx-auto px-3 sm:pl-1 sm:pr-7 lg:-translate-x-3 py-6 space-y-7">
        {hasMoreOlderMessages && (onLoadOlderMessages || onLoadAllOlderMessages) && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 pb-2">
            {onLoadOlderMessages && (
              <button
                type="button"
                data-shape="pill"
                onClick={onLoadOlderMessages}
                disabled={isLoadingOlderMessages || isCloudQuotaPaused}
                className="mx-btn min-h-[40px] inline-flex items-center gap-2 rounded-full border border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] px-4 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs disabled:opacity-60 transition-colors"
              >
                {isLoadingOlderMessages ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)]" />
                    <span>{t('messageList.loadingOlderBtn')}</span>
                  </>
                ) : isCloudQuotaPaused ? (
                  <span>{t('messageList.archiveLoadPaused')}</span>
                ) : (
                  <>
                    <ChevronUp className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
                    <span>
                      {t('messageList.loadOlderBtn')}
                      {unloadedMessagesHintCount > 0
                        ? t('messageList.unloadedCloudHint', { count: unloadedMessagesHintCount })
                        : ''}
                    </span>
                  </>
                )}
              </button>
            )}
            {onLoadAllOlderMessages && !isCloudQuotaPaused && (
              <button
                type="button"
                data-shape="pill"
                data-variant="accent-soft"
                onClick={onLoadAllOlderMessages}
                disabled={isLoadingOlderMessages}
                className="mx-btn min-h-[40px] inline-flex items-center gap-1.5 rounded-full border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/50 hover:bg-[var(--lumina-accent-soft)] px-4 py-1.5 text-xs font-semibold text-[var(--lumina-accent-soft-fg)] shadow-xs disabled:opacity-60 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('messageList.loadAllBtn')}</span>
              </button>
            )}
          </div>
        )}
        {hiddenOlderDomCount > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 pb-2">
            <button
              type="button"
              data-shape="pill"
              onClick={() =>
                setDomVisibleCount((prev) => Math.min(messages.length, prev + DOM_WINDOW_STEP))
              }
              className="mx-btn min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] px-3.5 py-1 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
              <span>+{Math.min(DOM_WINDOW_STEP, hiddenOlderDomCount)} ({hiddenOlderDomCount})</span>
            </button>
            {hiddenOlderDomCount > DOM_WINDOW_STEP && (
              <button
                type="button"
                data-shape="pill"
                onClick={() => setDomVisibleCount(messages.length)}
                className="mx-btn min-h-[36px] inline-flex items-center gap-1 rounded-full border border-black/10 dark:border-white/12 px-3 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              >
                <span>⇊ {messages.length}</span>
              </button>
            )}
          </div>
        )}
        {visibleMessages.map((msg, visIdx) => {
          const index = hiddenOlderDomCount + visIdx;
          if (msg.type === 'system_notice') {
            const isP2PNotice =
              msg.id.startsWith('n-p2p-') ||
              msg.content.startsWith('🟢') ||
              msg.content.startsWith('🔴');
            if (simpleMode && !isP2PNotice) return null;
            const isP2PDisconnectNotice =
              isP2PNotice &&
              (msg.content.startsWith('🔴') ||
                /beendet|getrennt|unterbrochen|abgebrochen|verloren|fehler|disconnected|lost|error/i.test(
                  msg.content
                ));
            const isNoticeMenuOpen = contextMenu?.messageId === msg.id;
            return (
              <div
                key={msg.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openSystemNoticeMenu(msg, index, e.clientX, e.clientY, 'auto');
                }}
                onPointerDown={(e) => {
                  longPressMessageRef.current = msg;
                  longPressHandlers.onPointerDown(e);
                }}
                onPointerMove={longPressHandlers.onPointerMove}
                onPointerUp={longPressHandlers.onPointerUp}
                onPointerCancel={longPressHandlers.onPointerCancel}
                className="group flex items-center gap-3 py-1.5 select-none cursor-context-menu"
                role="status"
                title={t('messageList.noticeRowTitle')}
              >
                <div className="h-px flex-1 bg-[var(--lumina-accent)]/35" />
                <div
                  className={`inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums shadow-xs transition-all ${
                    isNoticeMenuOpen
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/80 ring-2 ring-[var(--lumina-accent)]/30'
                      : isP2PDisconnectNotice
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                      : 'border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/55 group-hover:border-[var(--lumina-accent)]/60'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                  <span className="text-center">
                    {formatMessageTimestamp(msg.createdAt, locale)} · {msg.content}
                  </span>
                  {isP2PDisconnectNotice && onReconnectP2P && (
                    <button
                      type="button"
                      disabled={isReconnectingP2P}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onReconnectP2P();
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-semibold shadow-xs disabled:opacity-65 transition-colors shrink-0"
                    >
                      <RefreshCw
                        className={`w-3 h-3 shrink-0 ${isReconnectingP2P ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isReconnectingP2P
                          ? ct(language, 'confConnectingBtn')
                          : ct(language, 'confReconnectBtn')}
                      </span>
                    </button>
                  )}
                  {!isGenerating && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteMessage(msg.id);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="ml-0.5 -mr-1 inline-flex items-center justify-center w-5 h-5 rounded-md text-[#5F6368] dark:text-[#9AA0A6] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 hover:text-rose-600 dark:hover:text-rose-400 transition-all"
                      title={t('messageList.deleteNoticeAria')}
                      aria-label={t('messageList.deleteNoticeAria')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="h-px flex-1 bg-[var(--lumina-accent)]/35" />
              </div>
            );
          }

          const isLast = index === messages.length - 1;
          const isStreamingThis = isLast && isGenerating && msg.role === 'assistant';
          const isMenuOpenForThis = contextMenu?.messageId === msg.id;

          if (msg.role === 'user') {
            const rawUserName =
              msg.senderName?.trim() || userProfile.userName || DEFAULT_USER_NAME;
            const displayUserName =
              rawUserName === DEFAULT_USER_NAME ? t('profile.userFallback') : rawUserName;
            const displayUserAvatar =
              msg.senderAvatar?.trim() || userProfile.userAvatar || DEFAULT_USER_AVATAR;

            return (
              <div
                key={msg.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMessageMenu(msg, e.clientX, e.clientY, 'auto', e.target);
                }}
                onPointerDown={(e) => {
                  longPressMessageRef.current = msg;
                  longPressHandlers.onPointerDown(e);
                }}
                onPointerMove={longPressHandlers.onPointerMove}
                onPointerUp={longPressHandlers.onPointerUp}
                onPointerCancel={longPressHandlers.onPointerCancel}
                className="group flex justify-end items-start gap-2.5 sm:gap-3"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    openMessageMenu(msg, rect.left - 220, rect.bottom + 4, 'auto');
                  }}
                  className={`mt-5 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 transition-opacity shrink-0 ${
                    isMenuOpenForThis
                      ? 'opacity-100'
                      : 'opacity-70 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                  title={t('messageList.messageOptionsTitle')}
                  aria-label={t('messageList.messageOptionsTitle')}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                <div
                  className={`${
                    showAvatars
                      ? 'max-w-[78%] sm:max-w-[72%]'
                      : 'max-w-[86%] sm:max-w-[80%]'
                  } min-w-0 flex flex-col items-end space-y-1.5 rounded-3xl transition-shadow ${
                    isMenuOpenForThis ? 'ring-2 ring-[var(--lumina-accent)]/45' : ''
                  }`}
                >
                  <div className="px-1.5 flex items-center justify-end gap-1.5 flex-wrap text-xs sm:text-[13px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {msg.isPrivateWhisper && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-200">
                        🔒 Nur für dich sichtbar
                      </span>
                    )}
                    <span>{displayUserName}</span>
                    {msg.senderDeviceId && (
                      <span className="inline-flex items-center rounded-md border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 text-[10px] font-mono font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {msg.senderDeviceId}
                      </span>
                    )}
                  </div>

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap justify-end gap-2">
                      {msg.attachments.map((att) => renderMessageAttachment(att, 'user', msg.id))}
                    </div>
                  )}

                  {msg.content && (
                    <div className="rounded-3xl rounded-tr-lg bg-[var(--lumina-surface)] px-5 py-3 text-[15px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] whitespace-pre-wrap max-w-full break-words [overflow-wrap:anywhere]">
                      {msg.content}
                    </div>
                  )}
                </div>

                {showAvatars && (
                  <img
                    src={displayUserAvatar}
                    alt={displayUserName}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                    }}
                    className="mt-0.5 w-10 h-10 rounded-full object-cover border-2 border-amber-400/60 shadow-md shrink-0 bg-[#0f172a]"
                  />
                )}
              </div>
            );
          }

          // Assistant message
          const genState = isStreamingThis ? deriveGenerationState(msg, t) : null;
          const assistantHeaderLabel = formatAssistantHeaderLabel(msg);

          return (
            <div
              key={msg.id}
              onContextMenu={(e) => {
                e.preventDefault();
                openMessageMenu(msg, e.clientX, e.clientY, 'auto', e.target);
              }}
              onPointerDown={(e) => {
                longPressMessageRef.current = msg;
                longPressHandlers.onPointerDown(e);
              }}
              onPointerMove={longPressHandlers.onPointerMove}
              onPointerUp={longPressHandlers.onPointerUp}
              onPointerCancel={longPressHandlers.onPointerCancel}
              className={`flex items-start gap-3.5 sm:gap-4 rounded-2xl transition-colors ${
                isMenuOpenForThis
                  ? 'bg-[var(--lumina-accent-soft)]/25 ring-1 ring-[var(--lumina-accent)]/35 p-2 -m-2'
                  : ''
              }`}
            >
              {showAvatars && (
                <div
                  className={`mt-0.5 shrink-0 w-10 h-10 rounded-full overflow-hidden border-2 transition-all bg-[#0f172a] shadow-md ${
                    isStreamingThis
                      ? 'border-amber-400 ring-2 ring-amber-400/35 animate-pulse'
                      : 'border-amber-400/60'
                  }`}
                  title={genState ? genState.phaseLabel : assistantHeaderLabel}
                >
                  <img
                    src={msg.senderAvatar || MATRIXEL_LOGO_PATH}
                    alt={assistantHeaderLabel}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = MATRIXEL_LOGO_PATH;
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs sm:text-[13px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {assistantHeaderLabel}
                  </span>
                  {msg.aiRoleBadge && (
                    <span className="inline-flex items-center rounded-md border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 text-[10px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {msg.aiRoleBadge}
                    </span>
                  )}
                  {msg.isPrivateWhisper && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-200">
                      🔒 Privat · Nur auf diesem Gerät sichtbar
                    </span>
                  )}
                  {!showAvatars && isStreamingThis && (
                    <span
                      className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse"
                      title={genState ? genState.phaseLabel : t('messageList.phaseWriting')}
                    />
                  )}
                </div>
                {!msg.isError && msg.recalledRange && msg.recalledRange.count > 0 && (
                  <div
                    className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/55 px-3 py-1.5 text-xs font-medium text-[var(--lumina-accent-soft-fg)]"
                    title={
                      msg.recalledRange.reason
                        ? t('messageList.archiveTriggerReason', { reason: msg.recalledRange.reason })
                        : t('messageList.archiveLoadedTooltip')
                    }
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                    <span>
                      {(() => {
                        const rangeStr =
                          msg.recalledRange.fromMsgIndex === msg.recalledRange.toMsgIndex
                            ? String(msg.recalledRange.fromMsgIndex)
                            : `${msg.recalledRange.fromMsgIndex}–${msg.recalledRange.toMsgIndex}`;
                        return msg.recalledRange.count === 1
                          ? t('messageList.archiveBannerOne', { range: rangeStr })
                          : t('messageList.archiveBannerMany', {
                              count: msg.recalledRange.count,
                              range: rangeStr,
                            });
                      })()}
                    </span>
                  </div>
                )}
                {msg.isError ? (
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/8 p-4 space-y-3">
                    <div className="flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span className="leading-relaxed">{msg.content}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={onOpenEngines}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          <span>{t('messageList.checkEngineBtn')}</span>
                        </button>
                        {isLast && (
                          <button
                            type="button"
                            onClick={onRegenerate}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('messageList.retryBtn')}</span>
                          </button>
                        )}
                        {isLast && msg.modelLabel === 'gemini-4-hydrogen' && (
                          <button
                            type="button"
                            onClick={onSwitchToFastGemini}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-medium text-[#0B57D0] dark:text-[#A8C7FA]"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>{t('messageList.testFlashLiteShort')}</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMessageMenu(msg, rect.left, rect.bottom + 4, 'auto');
                        }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-xs text-rose-700/80 dark:text-rose-300/80 hover:bg-rose-500/12 hover:text-rose-800 dark:hover:text-rose-200 transition-colors ml-auto shrink-0"
                        title={t('messageList.moreOptionsTitle')}
                        aria-label={t('messageList.moreOptionsTitle')}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : msg.content || (msg.attachments && msg.attachments.length > 0) ? (
                  <div className="space-y-2.5">
                    {!simpleMode && isStreamingThis && genState && (
                      <LiveActivityTimeline
                        phase={genState.phase}
                        phaseLabel={genState.phaseLabel}
                        thoughtPreview={genState.thoughtPreview}
                        statusText={msg.statusText}
                        steps={msg.activitySteps}
                        modelLabel={msg.modelLabel}
                        startedAt={msg.startedAt}
                        compact
                        onSwitchToFastGemini={onSwitchToFastGemini}
                      />
                    )}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2.5">
                        {msg.attachments.map((att) => renderMessageAttachment(att, 'assistant', msg.id))}
                      </div>
                    )}
                    {msg.content && (
                      <>
                        <MarkdownRenderer
                          content={stripHebammeTags(stripLeadingAssistantPrefixes(msg.content))}
                          isStreaming={isStreamingThis}
                          hideThinking={simpleMode}
                          modelLabel={msg.modelLabel}
                          onImageClick={(src, alt) => setLightboxImage({ src, alt })}
                        />
                        {msg.role === 'assistant' && (
                          <HebammeMessageActions
                            rawContent={msg.content}
                            isStreaming={isStreamingThis}
                          />
                        )}
                      </>
                    )}
                    {simpleMode &&
                      isStreamingThis &&
                      !msg.content
                        .replace(/<think>[\s\S]*?<\/think>/g, '')
                        .replace(/<think>[\s\S]*$/, '')
                        .trim() && (
                        <div className="inline-flex items-center gap-2 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)]" />
                          <span>{t('messageList.oneMomentPlease')}</span>
                        </div>
                      )}
                  </div>
                ) : !isStreamingThis ? (
                  <div className="rounded-2xl border border-amber-500/25 bg-amber-500/8 p-4 space-y-3">
                    <div className="flex items-start gap-2.5 text-sm text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span className="leading-relaxed">
                        {t('messageList.stoppedBeforeOutput')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {isLast && (
                        <button
                          type="button"
                          onClick={onRegenerate}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('messageList.retryBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMessageMenu(msg, rect.left, rect.bottom + 4, 'auto');
                        }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-xs text-amber-800/80 dark:text-amber-300/80 hover:bg-amber-500/12 hover:text-amber-900 dark:hover:text-amber-200 transition-colors ml-auto shrink-0"
                        title={t('messageList.moreOptionsTitle')}
                        aria-label={t('messageList.moreOptionsTitle')}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : simpleMode ? (
                  <div className="mx-card inline-flex items-center gap-2.5 rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-4 py-3 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
                    <span>{t('messageList.oneMomentPlease')}</span>
                  </div>
                ) : (
                  <LiveActivityTimeline
                    phase={genState?.phase ?? 'connecting'}
                    phaseLabel={genState?.phaseLabel ?? t('messageList.phaseConnecting')}
                    thoughtPreview={genState?.thoughtPreview}
                    statusText={msg.statusText}
                    steps={msg.activitySteps}
                    modelLabel={msg.modelLabel}
                    startedAt={msg.startedAt}
                    onSwitchToFastGemini={onSwitchToFastGemini}
                  />
                )}

                {!isStreamingThis &&
                  !msg.isError &&
                  (msg.content || (msg.attachments && msg.attachments.length > 0)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {(() => {
                      const mBlocks = extractMermaidBlocksFromText(msg.content || '');
                      if (mBlocks.length === 0) return null;
                      return (
                        <div className="mt-3 mb-2 space-y-3">
                          {mBlocks.map((mCode, mIdx) => {
                            const svgHtml = renderMermaidToSvg(mCode);
                            if (!svgHtml) return null;
                            return (
                              <div key={`merm-${mIdx}`} className="rounded-2xl border border-emerald-500/30 bg-slate-900/95 p-3 shadow-lg">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                  <span className="text-xs font-bold text-emerald-400">📊 Live-Flussdiagramm (Etappe 2C)</span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveMermaidSvgAsPng(svgHtml, false)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 text-xs font-semibold transition"
                                    >
                                      <Download className="w-3.5 h-3.5 text-emerald-300" />
                                      <span>Als PNG</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveMermaidSvgAsPng(svgHtml, true)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 px-2.5 py-1 text-xs font-semibold transition"
                                    >
                                      <PenTool className="w-3.5 h-3.5" />
                                      <span>Skizzenbrett</span>
                                    </button>
                                  </div>
                                </div>
                                <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: svgHtml }} />
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                        title={t('messageList.copyAnswerTitle')}
                        aria-label={t('messageList.copyAnswerTitle')}
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {copiedId === msg.id
                            ? t('messageList.copiedMessage')
                            : t('messageList.copyMessage')}
                        </span>
                      </button>

                      {msg.role === 'assistant' && !msg.isError && msg.content.trim().length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleExportSingleMessagePdf(msg)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                            title="Diese Antwort als PDF drucken / speichern (Etappe 2A)"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportSingleMessageMd(msg)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                            title="Diese Antwort als Markdown (.md) speichern (Etappe 2A)"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">MD</span>
                          </button>
                        </>
                      )}

                      {(() => {
                        const tables = extractMarkdownTablesFromText(msg.content || '');
                        if (tables.length === 0) return null;
                        return tables.map((tbl, tIdx) => (
                          <React.Fragment key={`tbl-exp-${tIdx}`}>
                            <button
                              type="button"
                              onClick={() => handleExportTableCsv(tbl, msg.id, tIdx)}
                              style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                              title="Tabelle als CSV für Excel / LibreOffice Calc speichern (Etappe 2B)"
                            >
                              <Table className="w-3.5 h-3.5" />
                              <span>{tables.length > 1 ? `CSV #${tIdx + 1}` : 'CSV / Excel'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyTableTsv(tbl, msg.id)}
                              style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                              className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                              title="Tabelle für Excel/Calc in die Zwischenablage kopieren (Etappe 2B)"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Tabelle kopieren</span>
                            </button>
                          </React.Fragment>
                        ));
                      })()}

                      {canSpeak && msg.content.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => onToggleSpeak(msg)}
                          style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                          title={
                            loadingSpeechMessageId === msg.id
                              ? t('messageList.preparingSpeechTitle')
                              : speakingMessageId === msg.id
                              ? t('messageList.stopSpeakMessage')
                              : t('messageList.speakMessage')
                          }
                          aria-label={
                            loadingSpeechMessageId === msg.id
                              ? t('messageList.preparingSpeechTitle')
                              : speakingMessageId === msg.id
                              ? t('messageList.stopSpeakMessage')
                              : t('messageList.speakMessage')
                          }
                        >
                          {loadingSpeechMessageId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)]" />
                          ) : speakingMessageId === msg.id ? (
                            <VolumeX className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      {isLast && (
                        <button
                          type="button"
                          onClick={onRegenerate}
                          style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                          title={t('messageList.regenerateMessage')}
                          aria-label={t('messageList.regenerateMessage')}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {!simpleMode &&
                        !isGenerating &&
                        onEscalateThinking &&
                        !isImageModelId(msg.modelLabel) &&
                        (msg.metrics?.resolvedThinking !== undefined ||
                          msg.modelLabel?.startsWith('gemini-')) &&
                        msg.metrics?.resolvedThinking !== 'high' && (
                          <button
                            type="button"
                            onClick={() => onEscalateThinking(msg.id)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/50 transition-colors"
                            title={t('messageList.thinkDeeperTitle')}
                            aria-label={t('messageList.thinkDeeperBtn')}
                          >
                            <Brain className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('messageList.thinkDeeperBtn')}</span>
                          </button>
                        )}

                      {!simpleMode &&
                        !isGenerating &&
                        workbenchModuleEnabled &&
                        onExecuteInWorkbench &&
                        !msg.isError &&
                        msg.content.trim().length > 0 && (
                          <button
                            type="button"
                            disabled={isWorkbenchRunning}
                            onClick={() => onExecuteInWorkbench(msg)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/50 transition-colors disabled:opacity-50"
                            title={
                              t('chat.runInWorkbenchTitle')
                            }
                          >
                            <Wrench className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {t('chat.runInWorkbenchBtn')}
                            </span>
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMessageMenu(msg, rect.left, rect.bottom + 4, 'auto');
                        }}
                        style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                        title={t('messageList.moreOptionsTitle')}
                        aria-label={t('messageList.moreOptionsTitle')}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Unboxed quiet metadata: Timestamp (Simple) or Full Metrics (Full) */}
                    {simpleMode ? (
                      <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                        {formatMessageTimestamp(msg.createdAt, locale)}
                      </div>
                    ) : (
                    <div
                      className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums"
                      title={
                        msg.metrics?.ttftMs !== undefined
                          ? t('messageList.ttftTooltip', { ms: msg.metrics.ttftMs })
                          : undefined
                      }
                    >
                      {(() => {
                        if (isImageModelId(msg.modelLabel)) return null;
                        const webActive =
                          msg.metrics?.groundingUsed === true ||
                          msg.metrics?.webSearchEnabled === true ||
                          (msg.metrics?.webSearchEnabled === undefined &&
                            msg.content.includes('**Quellen:**'));
                        const webDisabled =
                          !webActive && msg.metrics?.webSearchEnabled === false;
                        if (!webActive && !webDisabled) return null;

                        if (webActive) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 mr-0.5"
                              title={
                                msg.metrics?.groundingUsed
                                  ? t('messageList.onlineGroundedTooltip')
                                  : t('messageList.onlineSwitchTooltip')
                              }
                            >
                              <Globe className="w-3 h-3 shrink-0" />
                              <span>{t('messageList.knowledgeOnline')}</span>
                            </span>
                          );
                        }

                        return (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 mr-0.5"
                            title={t('messageList.offlineKnowledgeTooltip')}
                          >
                            <Brain className="w-3 h-3 shrink-0" />
                            <span>{t('messageList.knowledgeOffline')}</span>
                          </span>
                        );
                      })()}

                      <span>{formatMessageTimestamp(msg.createdAt, locale)}</span>

                      {msg.modelLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{msg.modelLabel}</span>
                        </>
                      )}

                      {(msg.metrics?.inputTokens !== undefined ||
                        msg.metrics?.outputTokens !== undefined) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            In {(msg.metrics.inputTokens ?? 0).toLocaleString(locale)} / Out{' '}
                            {(msg.metrics.outputTokens ?? 0).toLocaleString(locale)} Token
                            {(() => {
                              const resolved = msg.metrics?.resolvedThinking;
                              const routeTag =
                                msg.metrics?.thinkingRoutedBy === 'auto'
                                  ? `/${t('composer.thinkingShortAuto')}`
                                  : msg.metrics?.thinkingRoutedBy === 'escalated'
                                  ? `/${t('messageList.escalatedShort')}`
                                  : '';
                              const thinkTok = msg.metrics?.thinkingTokens;
                              if (resolved) {
                                const tierShort = formatResolvedThinkingShort(
                                  resolved,
                                  msg.modelLabel,
                                  language
                                );
                                if (thinkTok && thinkTok > 0) {
                                  return ` (+${thinkTok.toLocaleString(locale)} Think [${tierShort}${routeTag}])`;
                                }
                                return ` (Think: ${tierShort}${routeTag})`;
                              }
                              if (thinkTok) {
                                return ` (+${thinkTok.toLocaleString(locale)} Think)`;
                              }
                              return '';
                            })()}
                          </span>
                        </>
                      )}
                      {(() => {
                        const rawRec = msg as unknown as Record<string, unknown>;
                        const est = estimateMessageCost({
                          modelId: String(rawRec.model || msg.modelLabel || ''),
                          provider: String(rawRec.provider || rawRec.modelProvider || ''),
                          inputTokens: msg.metrics?.inputTokens,
                          outputTokens: msg.metrics?.outputTokens,
                          thinkingTokens: msg.metrics?.thinkingTokens,
                        });
                        const formatted = formatCostBadgeText(est, locale, {
                          localZero: t('messageList.costLocalZero'),
                          freeZero: t('messageList.costFreeZero'),
                        });
                        if (!formatted) return null;
                        return (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-medium text-[#444746] dark:text-[#C4C7C5]" title={t('messageList.costTooltip', { exact: formatted.exactStr })}>
                              {formatted.badge}
                            </span>
                          </>
                        );
                      })()}

                      {msg.metrics?.cachedInputTokens !== undefined && msg.metrics.cachedInputTokens > 0 && msg.metrics.inputTokens !== undefined && msg.metrics.inputTokens > 0 && (() => {
                        const pct = Math.min(100, Math.round((msg.metrics.cachedInputTokens / msg.metrics.inputTokens) * 100));
                        return pct > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-medium text-[var(--lumina-accent-text)]" title={t('messageList.cacheHitTooltip', { cached: msg.metrics.cachedInputTokens.toLocaleString(), total: msg.metrics.inputTokens.toLocaleString(), pct })}>
                              {t('messageList.cacheHitBadge', { pct })}
                            </span>
                          </>
                        ) : null;
                      })()}
                      {msg.metrics?.memoryBlocksUsed !== undefined &&
                        msg.metrics.memoryBlocksUsed > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {msg.metrics.memoryBlocksUsed === 1
                                ? t('messageList.memoryUsedOne')
                                : t('messageList.memoryUsedMany', {
                                    count: msg.metrics.memoryBlocksUsed,
                                  })}
                            </span>
                          </>
                        )}

                      {msg.metrics?.tokensPerSec !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.metrics.tokensPerSec.toFixed(1)} tok/s</span>
                        </>
                      )}

                      {msg.metrics?.durationMs !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t('messageList.latencyLabel')}{' '}
                            {msg.metrics.durationMs < 1000
                              ? `${msg.metrics.durationMs} ms`
                              : `${(msg.metrics.durationMs / 1000).toFixed(2)} s`}
                          </span>
                        </>
                      )}
                    </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(showScrollToMessageTop || showScrollToBottom) && (
        <div className="sticky bottom-3 z-20 h-0 overflow-visible max-w-3xl mx-auto px-2 sm:px-4 flex justify-end items-end pointer-events-none">
          <div className="pointer-events-auto flex flex-col items-center gap-1.5 pb-1">
            {showScrollToMessageTop && (
              <button data-hebamme-spot="main-msg-scrolltop"
                type="button"
                onClick={handleScrollToMessageTopClick}
                className="mx-scroll-sphere h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:text-[var(--lumina-accent-text)] shadow-sm transition-all"
                title={t('chat.scrollToMessageTopTitle')}
                aria-label={t('chat.scrollToMessageTopAria')}
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
            {showScrollToBottom && (
              <button data-hebamme-spot="main-msg-scrollbottom"
                type="button"
                onClick={handleScrollToBottomClick}
                className="mx-scroll-sphere h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:text-[var(--lumina-accent-text)] shadow-sm transition-all"
                title={t('messageList.scrollToBottomTitle')}
                aria-label={t('messageList.scrollToBottomTitle')}
              >
                <ArrowDown className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Click-to-zoom Image Lightbox */}
      {lightboxImage && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 ${
            lightboxImage.viewOnly ? 'select-none' : ''
          }`}
          onClick={() => setLightboxImage(null)}
          onContextMenu={lightboxImage.viewOnly ? (e) => e.preventDefault() : undefined}
          role="dialog"
          aria-modal="true"
          aria-label={t('messageList.imagePreviewAria')}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
            onContextMenu={lightboxImage.viewOnly ? (e) => e.preventDefault() : undefined}
            onDragStart={lightboxImage.viewOnly ? (e) => e.preventDefault() : undefined}
          >
            <div className="flex items-center gap-2 self-end">
              {lightboxImage.viewOnly ? (
                <span className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/15 text-white/90 px-3 py-1.5 text-xs font-medium select-none">
                  {ct(language, 'attViewOnly')}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleDownloadAttachment(
                      lightboxImage.att ??
                        buildImageFallbackAttachment(lightboxImage.src, lightboxImage.alt)
                    );
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-xs font-medium transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{t('common.save')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
                aria-label={t('messageList.closeLightboxAria')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {lightboxError ? (
              <div className="rounded-2xl bg-[#1E1F20] border border-white/15 px-6 py-5 text-center space-y-2 max-w-md">
                <p className="text-sm font-medium text-white">
                  {t('messageList.imageLoadErrorTitle')}
                </p>
                <p className="text-xs text-[#C4C7C5]">
                  {t('messageList.imageLoadErrorDesc')}
                </p>
              </div>
            ) : (
              <img
                src={lightboxImage.src}
                alt={lightboxImage.alt || t('messageList.imagePreviewAria')}
                draggable={!lightboxImage.viewOnly}
                referrerPolicy="no-referrer"
                onContextMenu={lightboxImage.viewOnly ? (e) => e.preventDefault() : undefined}
                onDragStart={lightboxImage.viewOnly ? (e) => e.preventDefault() : undefined}
                onError={() => setLightboxError(true)}
                className={`max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl bg-white/5 ${
                  lightboxImage.viewOnly ? 'select-none' : ''
                }`}
              />
            )}
            {lightboxImage.alt && !lightboxError && (
              <p className="text-xs text-white/80 text-center max-w-lg truncate">
                {lightboxImage.alt}
              </p>
            )}
          </div>
        </div>
      )}
      {/* Visible "💾 Datei speichern / Öffnen"-Modal (Android APK & Touch Ready) */}
      {saveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 print:hidden"
          onClick={closeSaveModal}
          role="dialog"
          aria-modal="true"
          aria-label={ct(language, 'confSaveFileBtn')}
        >
          <div
            data-mx-modal="window"
            className="mx-window w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-black/12 dark:border-white/12 bg-[var(--lumina-surface-elevated)] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-2xl p-4 sm:p-5 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-semibold flex items-center gap-1.5">
                  <span>{ct(language, 'confSaveFileBtn')}</span>
                </h3>
                <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate mt-0.5">
                  {saveModal.fileName}
                  {saveModal.sizeBytes ? ` · ${formatAttachmentBytes(saveModal.sizeBytes)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeSaveModal}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl hover:bg-black/6 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] shrink-0 transition-colors"
                aria-label={ct(language, 'closeLabel')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Direct Inline Preview for Images & PDFs */}
            {isPrintablePreviewFile(saveModal.mimeType, saveModal.fileName) &&
              (saveModal.objectUrl || saveModal.bridgeUrl) && (
                <div className="rounded-xl border border-black/10 dark:border-white/10 bg-black/4 dark:bg-white/5 overflow-hidden flex items-center justify-center max-h-56">
                  {saveModal.mimeType.startsWith('image/') ||
                  /\.(png|jpe?g|webp|gif|bmp)$/i.test(saveModal.fileName) ? (
                    <img
                      src={saveModal.objectUrl || saveModal.bridgeUrl || ''}
                      alt={saveModal.fileName}
                      className="max-h-52 w-auto object-contain"
                    />
                  ) : (
                    <iframe
                      src={saveModal.bridgeUrl || saveModal.objectUrl || ''}
                      title={saveModal.fileName}
                      className="w-full h-52 border-0 bg-white"
                    />
                  )}
                </div>
              )}

            {/* Live Status Feedback */}
            <div
              className={`rounded-xl border px-3 py-2 text-xs leading-relaxed flex items-start gap-2 ${
                saveModal.statusKind === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : saveModal.statusKind === 'error'
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  : saveModal.statusKind === 'info'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                  : 'border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] text-[#444746] dark:text-[#C4C7C5]'
              }`}
            >
              {saveModal.isWorking && (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)] shrink-0 mt-0.5" />
              )}
              <span>{saveModal.statusText}</span>
            </div>

            {/* 3 Reliable Save / Open Action Buttons */}
            <div className="space-y-2 pt-0.5">
              {/* Option 1: Direct HTTP / Downloads-Folder Download */}
              <button
                type="button"
                disabled={!saveModal.blob || saveModal.isWorking}
                onClick={() => void handleDirectDownloadFromModal()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-2.5 text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-55 transition-opacity"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{ct(language, 'saveDirectDownloadBtn')}</span>
              </button>

              {/* Option 2: Native Android Share / Save */}
              <button
                type="button"
                disabled={!saveModal.blob || saveModal.isWorking}
                onClick={() => void handleNativeShareFromModal()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/14 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] text-[#1F1F1F] dark:text-[#E3E3E3] px-3.5 py-2.5 text-xs sm:text-sm font-semibold disabled:opacity-55 transition-colors"
              >
                <Share2 className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
                <span>{ct(language, 'saveAndroidShareBtn')}</span>
              </button>

              {/* Option 3 (Images & PDFs): Native System Print / Save as PDF (100% offline APK safe!) */}
              {isPrintablePreviewFile(saveModal.mimeType, saveModal.fileName) && (
                <button
                  type="button"
                  disabled={!saveModal.blob}
                  onClick={handlePrintFromModal}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 px-3.5 py-2.5 text-xs sm:text-sm font-semibold disabled:opacity-55 transition-colors"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>{ct(language, 'savePrintPdfBtn')}</span>
                </button>
              )}
            </div>

            {/* Optional Download-Bridge Server URL for standalone Android APKs */}
            {isNativeCapacitorApp() && (
              <div className="pt-1 border-t border-black/8 dark:border-white/8 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowServerConfigInput((prev) => !prev)}
                  className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                >
                  {showServerConfigInput
                    ? ct(language, 'saveHideServerUrl')
                    : ct(language, 'saveShowServerUrl')}
                </button>
                {showServerConfigInput && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="url"
                      value={customDownloadServer}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomDownloadServer(val);
                        try {
                          const normalized = normalizeHttpBaseUrl(val);
                          if (normalized) {
                            localStorage.setItem(DOWNLOAD_SERVER_STORAGE_KEY, normalized);
                          } else if (!val.trim()) {
                            localStorage.removeItem(DOWNLOAD_SERVER_STORAGE_KEY);
                          }
                        } catch {
                          // Ignore storage error
                        }
                      }}
                      placeholder="http://192.168.178.25:3000"
                      className="flex-1 min-w-0 rounded-lg border border-black/12 dark:border-white/14 bg-[var(--lumina-surface)] px-2.5 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleDirectDownloadFromModal()}
                      className="rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-2.5 py-1.5 text-xs font-semibold shrink-0"
                    >
                      {ct(language, 'saveTryServerBtn')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clean Print / Save-as-PDF Portal (only visible to system print dialog) */}
      {isPrintingAttachment &&
        saveModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="hidden print:flex fixed inset-0 z-50 bg-white text-black flex-col items-center justify-center p-4">
            {saveModal.mimeType.startsWith('image/') ||
            /\.(png|jpe?g|webp|gif|bmp)$/i.test(saveModal.fileName) ? (
              <img
                src={saveModal.objectUrl || saveModal.bridgeUrl || ''}
                alt={saveModal.fileName}
                className="max-w-full max-h-[92vh] object-contain"
              />
            ) : (
              <div className="w-full text-center space-y-2">
                <p className="text-base font-semibold">{saveModal.fileName}</p>
                {(saveModal.bridgeUrl || saveModal.objectUrl) && (
                  <iframe
                    src={saveModal.bridgeUrl || saveModal.objectUrl || ''}
                    title={saveModal.fileName}
                    className="w-full h-[90vh] border-0"
                  />
                )}
              </div>
            )}
          </div>,
          document.body
        )}

      <ContextMenu
        menu={contextMenu?.state ?? null}
        onClose={() => setContextMenu(null)}
      />

      {galleryToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] pointer-events-none flex items-center gap-2 rounded-full bg-emerald-600 text-white px-4 py-2 text-xs font-semibold shadow-lg border border-emerald-400/40"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{galleryToast}</span>
        </div>
      )}
    </>
  );
};
