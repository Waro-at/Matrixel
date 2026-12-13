import { extractLocalPdfText } from '../utils/pdfTextExtractor';
import { isManualHelpActive, setManualHelpActive, subscribeManualHelpMode } from '../utils/systemManualMemory';
import { compressImageFileForAi, getImageCompressionMode, setImageCompressionMode, subscribeImageCompressionMode, type ImageCompressionMode } from '../utils/imageCompressor';
import { getMemoryBlocksLimit, setMemoryBlocksLimit, subscribeMemoryBlocksLimit, type MemoryBlocksLimit } from '../services/memoryService';
import { nativeTranscribeAudio } from '../services/nativeCloudClient';
import { loadComposerWarnerPrefs, subscribeComposerWarnerPrefs, type ComposerWarnerPrefs } from '../utils/composerWarners';
import { getPearlThermalStatus, loadCacheCompressionPrefs, subscribeCacheStateChange, type CacheCompressionPrefs, type PearlThermalStatus } from '../utils/cacheManager';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileArchive,
  FileAudio,
  FileText,
  FileVideo,
  Globe,
  ImagePlus,
  Loader2,
  Mic,
  Volume2,
  VolumeX,
  Paperclip,
  Scissors,
  Sparkles,
  Square,
  TextSelect,
  Wrench,
  X,
} from 'lucide-react';
import type { Attachment, CustomCloudModelEntry, EngineProfile, ThinkingMode } from '../types/chat';
import {
  getActiveLocalRouteInfo,
  getCloudModelCatalogItem,
  subscribeLocalRouteChange,
  type ResolvedLocalRouteInfo,
} from '../services/llmClient';
import { p2pSync, registerAttachmentBlob, registerCompactAttachmentBlob } from '../services/p2pSync';
import { getFirebaseAuthHeaders } from '../firebase';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import { getContextMenuLabels } from '../constants/contextMenuLabels';
import { useTranslation } from '../i18n/LanguageContext';

export type WebSearchDepth = 'fast' | 'thorough' | 'deep';
export type ComposerThinkingSelection = 'off' | 'auto' | 'low' | 'medium' | 'high';

const DEEP_WEB_LABELS: Record<string, string> = {
  de: 'Tief',
  en: 'Deep',
  fr: 'Approfondi',
  es: 'Profundo',
  it: 'Profondo',
  nl: 'Diep',
  pl: 'Głęboko',
  pt: 'Profundo',
  uk: 'Глибоко',
  ru: 'Глубоко',
  tr: 'Derin',
  ja: '深掘り',
  zh: '深度',
};

const LOW_THINKING_LABELS: Record<string, string> = {
  de: 'Niedrig',
  en: 'Low',
  fr: 'Faible',
  es: 'Bajo',
  it: 'Basso',
  nl: 'Laag',
  pl: 'Niski',
  pt: 'Baixo',
  uk: 'Низько',
  ru: 'Низко',
  tr: 'Düşük',
  ja: '低',
  zh: '低',
};

interface ChatComposerProps {
  conversationId: string | null;
  onSend: (text: string, attachments: Attachment[], options?: { forceImage?: boolean }) => void;
  onStop: () => void;
  isGenerating: boolean;
  activeProfile: EngineProfile;
  activeModel: string;
  customCloudModels?: CustomCloudModelEntry[];
  thinkingMode: ThinkingMode;
  onChangeThinkingMode: (mode: ThinkingMode) => void;
  thinkingSelection?: ComposerThinkingSelection;
  onChangeThinkingSelection?: (selection: ComposerThinkingSelection) => void;
  webEnabled?: boolean;
  webSearchDepth?: WebSearchDepth;
  onToggleWeb?: () => void;
  onChangeWebSearch?: (enabled: boolean, depth: WebSearchDepth) => void;
  allowArchiveAccess?: boolean;
  onToggleArchive?: () => void;
  autoSpeak?: boolean;
  onToggleAutoSpeak?: () => void;
  isSpeakingAny?: boolean;
  isCompressingMemory?: boolean;
  simpleMode?: boolean;
  onOpenSettings: () => void;
  quoteInsert?: { id: number; text: string } | null;
  onSendWithVisionModel?: (text: string, attachments: Attachment[]) => void;
  visionWarning?: string | null;
  visionTarget?: {
    provider: string;
    model: string;
    showButton: boolean;
  };
  showWorkbenchToggle?: boolean;
  onSendToWorkbench?: (text: string) => void;
  isWorkbenchRunning?: boolean;
  onOpenMemoryInspector?: () => void;
}

// Thinking mode options are built dynamically inside ChatComposer via t()

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

async function compressImageViaCanvas(
  file: File
): Promise<{ mimeType: string; dataBase64: string; previewUrl: string } | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Bild konnte nicht dekodiert werden.'));
      el.src = objectUrl;
    });

    const maxEdge = 1280;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return null;

    let targetW = srcW;
    let targetH = srcH;
    if (srcW > maxEdge || srcH > maxEdge) {
      if (srcW >= srcH) {
        targetW = maxEdge;
        targetH = Math.max(1, Math.round((srcH * maxEdge) / srcW));
      } else {
        targetH = maxEdge;
        targetW = Math.max(1, Math.round((srcW * maxEdge) / srcH));
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // White background so transparent PNG/WebP areas stay clean in JPEG output
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) return null;

    return {
      mimeType: 'image/jpeg',
      dataBase64: base64,
      previewUrl: dataUrl,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const MAX_ATTACHMENT_BYTES = 1024 * 1024 * 1024; // 1 GB (lossless documents & original photos)

function base64ToCompactBlob(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr.buffer as ArrayBuffer], { type: mime });
}

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.7z': 'application/x-7z-compressed',
  '.rar': 'application/vnd.rar',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.tgz': 'application/gzip',
  '.apk': 'application/vnd.android.package-archive',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
};

const SUPPORTED_TEXT_EXTENSIONS = [
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.csv',
  '.py',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.sh',
  '.bash',
  '.zsh',
  '.yaml',
  '.yml',
  '.log',
  '.xml',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.sql',
  '.ini',
  '.toml',
  '.conf',
  '.cfg',
  '.java',
  '.kt',
  '.swift',
  '.go',
  '.rs',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.cs',
  '.php',
  '.rb',
  '.r',
  '.tex',
  '.env',
];

function inferAttachmentMimeType(file: File): string {
  if (file.type && file.type.trim()) {
    return file.type.trim();
  }
  const lower = (file.name || '').toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = lower.slice(dotIdx);
    if (EXTENSION_MIME_MAP[ext]) return EXTENSION_MIME_MAP[ext];
    if (SUPPORTED_TEXT_EXTENSIONS.includes(ext)) return 'text/plain';
  }
  return 'application/octet-stream';
}

function isTextLikeAttachmentFile(file: File, mimeType: string): boolean {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'application/javascript' ||
    lowerMime === 'application/x-javascript' ||
    lowerMime === 'application/typescript' ||
    lowerMime === 'application/yaml' ||
    lowerMime === 'application/x-yaml' ||
    lowerMime === 'application/csv' ||
    lowerMime === 'application/x-sh'
  ) {
    return true;
  }
  return SUPPORTED_TEXT_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

function formatCompactFileSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isArchiveFile(name: string, mimeType: string): boolean {
  const lower = name.toLowerCase();
  const m = mimeType.toLowerCase();
  return (
    m.includes('zip') ||
    m.includes('compressed') ||
    m.includes('tar') ||
    m.includes('rar') ||
    m.includes('android.package-archive') ||
    /\.(zip|7z|rar|tar|gz|tgz|apk|dmg|deb|rpm)$/i.test(lower)
  );
}

function fileToAttachment(
  file: File,
  formatError: { tooLarge: (name: string) => string; readFailed: (name: string) => string }
): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      reject(new Error(formatError.tooLarge(file.name)));
      return;
    }

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const resolvedMime = inferAttachmentMimeType(file);
    const lowerName = file.name.toLowerCase();
    const isImage = resolvedMime.startsWith('image/');
    const isCompressibleImage =
      resolvedMime === 'image/jpeg' ||
      resolvedMime === 'image/png' ||
      resolvedMime === 'image/webp' ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.webp');
    const isPdf = resolvedMime === 'application/pdf' || lowerName.endsWith('.pdf');
    const blobUrl = registerAttachmentBlob(id, file);

    if (isCompressibleImage && file.size <= 35 * 1024 * 1024) {
      void compressImageViaCanvas(file).then((compressed) => {
        if (compressed) {
          let compactBytes = 0;
          if (file.size > 240 * 1024) {
            try {
              const cBlob = base64ToCompactBlob(compressed.dataBase64, compressed.mimeType);
              if (cBlob.size > 0 && cBlob.size < file.size * 0.88) {
                registerCompactAttachmentBlob(id, cBlob);
                compactBytes = cBlob.size;
              }
            } catch { /* fallback to original */ }
          }
          resolve({
            id,
            name: file.name,
            mimeType: compressed.mimeType,
            dataBase64: compressed.dataBase64,
            previewUrl: compressed.previewUrl,
            blobUrl,
            sizeBytes: file.size,
            ...(compactBytes > 0 ? { compactSizeBytes: compactBytes, sendOriginalQuality: false } : {}),
            viewOnly: false,
          });
          return;
        }
        if (file.size > 18 * 1024 * 1024) {
          resolve({
            id,
            name: file.name,
            mimeType: resolvedMime,
            dataBase64: '',
            previewUrl: blobUrl,
            blobUrl,
            sizeBytes: file.size,
            viewOnly: false,
          });
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64 = result.split(',')[1] || '';
          resolve({
            id,
            name: file.name,
            mimeType: resolvedMime,
            dataBase64: base64,
            previewUrl: result,
            blobUrl,
            sizeBytes: file.size,
            viewOnly: false,
          });
        };
        reader.onerror = () => reject(new Error(formatError.readFailed(file.name)));
        reader.readAsDataURL(file);
      });
      return;
    }

    if (isImage || isPdf) {
      if (file.size <= 18 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64 = result.split(',')[1] || '';
          resolve({
            id,
            name: file.name,
            mimeType: isPdf ? 'application/pdf' : resolvedMime,
            dataBase64: base64,
            previewUrl: isImage ? result : undefined,
            blobUrl,
            sizeBytes: file.size,
            viewOnly: false,
          });
        };
        reader.onerror = () => reject(new Error(formatError.readFailed(file.name)));
        reader.readAsDataURL(file);
      } else {
        resolve({
          id,
          name: file.name,
          mimeType: isPdf ? 'application/pdf' : resolvedMime,
          dataBase64: '',
          previewUrl: isImage ? blobUrl : undefined,
          blobUrl,
          sizeBytes: file.size,
          viewOnly: false,
        });
      }
      return;
    }

    if (isTextLikeAttachmentFile(file, resolvedMime)) {
      void file
        .slice(0, 120_000)
        .text()
        .then((rawText) => {
          resolve({
            id,
            name: file.name,
            mimeType: resolvedMime,
            dataBase64: '',
            blobUrl,
            sizeBytes: file.size,
            textContent: rawText.slice(0, 450_000),
            viewOnly: false,
          });
        })
        .catch(() => reject(new Error(formatError.readFailed(file.name))));
      return;
    }

    // Generic binary files (ZIP, DOCX, MP3, MP4, APK, etc. up to 250 MB)
    if (file.size <= 8 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.split(',')[1] || '';
        resolve({
          id,
          name: file.name,
          mimeType: resolvedMime,
          dataBase64: base64,
          blobUrl,
          sizeBytes: file.size,
          viewOnly: false,
        });
      };
      reader.onerror = () => reject(new Error(formatError.readFailed(file.name)));
      reader.readAsDataURL(file);
      return;
    }

    resolve({
      id,
      name: file.name,
      mimeType: resolvedMime,
      dataBase64: '',
      blobUrl,
      sizeBytes: file.size,
      viewOnly: false,
    });
  });
}

function isSupportedAttachmentFile(_file: File): boolean {
  return true;
}

function buildClipboardFileName(mimeType: string, fallbackExt = 'png'): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  const rawExt = mimeType.split('/')[1]?.split(';')[0]?.toLowerCase() || fallbackExt;
  const ext =
    rawExt === 'jpeg'
      ? 'jpg'
      : rawExt === 'plain'
      ? 'txt'
      : rawExt.replace(/[^a-z0-9]/g, '') || fallbackExt;
  return `clipboard-${datePart}-${timePart}.${ext}`;
}

function normalizeClipboardFile(file: File): File {
  const trimmedName = (file.name || '').trim();
  const lower = trimmedName.toLowerCase();
  const isImage = (file.type || '').toLowerCase().startsWith('image/');
  const isGenericBrowserName =
    !trimmedName ||
    lower === 'blob' ||
    (isImage && (lower === 'image.png' || lower === 'image.jpg' || lower === 'image.jpeg'));

  if (!isGenericBrowserName) {
    return file;
  }

  const fallbackExt = isImage ? 'png' : 'txt';
  const generatedName = buildClipboardFileName(file.type || 'image/png', fallbackExt);
  return new File([file], generatedName, {
    type: file.type || (isImage ? 'image/png' : 'text/plain'),
    lastModified: file.lastModified || Date.now(),
  });
}

function hasFilesInDataTransfer(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  if (dt.types && Array.from(dt.types).includes('Files')) return true;
  if (dt.files && dt.files.length > 0) return true;
  if (dt.items) {
    return Array.from(dt.items).some((item) => item.kind === 'file');
  }
  return false;
}

const LOCAL_CLIPBOARD_EXT_REGEX =
  /\.(jpe?g|png|webp|gif|bmp|svg|pdf|txt|md|markdown|json|csv)$/i;

function extractLocalFilePathsFromClipboardText(rawText: string): string[] {
  if (!rawText || !rawText.trim()) return [];
  const rawLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (rawLines.length === 0) return [];

  // Handle x-special/gnome-copied-files format ("copy\nfile:///..." or "cut\nfile:///...")
  const lines =
    (rawLines[0] === 'copy' || rawLines[0] === 'cut') && rawLines.length > 1
      ? rawLines.slice(1)
      : rawLines;

  if (lines.length === 0 || lines.length > 12) return [];

  const extracted: string[] = [];
  for (const line of lines) {
    let candidate = line;
    if (
      (candidate.startsWith('"') && candidate.endsWith('"')) ||
      (candidate.startsWith("'") && candidate.endsWith("'"))
    ) {
      candidate = candidate.slice(1, -1).trim();
    }
    if (!candidate || candidate.length > 2048) return [];
    if (/^https?:\/\//i.test(candidate)) return [];

    const hasValidPrefix =
      /^file:\/\//i.test(candidate) ||
      /^\/(?!\/)/.test(candidate) ||
      /^~\//.test(candidate) ||
      /^[A-Za-z]:[\\/]/.test(candidate);
    if (!hasValidPrefix) return [];

    if (!LOCAL_CLIPBOARD_EXT_REGEX.test(candidate)) return [];
    extracted.push(candidate);
  }

  return extracted;
}

function dataUrlToFile(dataUrl: string, fileName: string, mimeType: string): File {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binaryStr = window.atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new File([bytes], fileName, {
    type: mimeType || 'application/octet-stream',
    lastModified: Date.now(),
  });
}

function formatRecordingDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

type MicIssueKind =
  | 'iframe-blocked'
  | 'permission-denied'
  | 'insecure-context'
  | 'gesture-retry'
  | 'not-found'
  | 'other';

function isEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isMicAllowedByFramePolicy(): boolean {
  if (typeof document === 'undefined') return true;
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  const policy = doc.permissionsPolicy || doc.featurePolicy;
  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      return policy.allowsFeature('microphone');
    } catch {
      return true;
    }
  }
  return true;
}

async function queryMicPermissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    return status.state;
  } catch {
    return 'unknown';
  }
}

function inferAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.aac')) return 'audio/aac';
  return 'audio/webm';
}

const DRAFT_STORAGE_PREFIX = 'matrixel.draft.v1.';

function getDraftKey(conversationId: string | null): string {
  return `${DRAFT_STORAGE_PREFIX}${conversationId || '__new__'}`;
}

function loadDraftText(conversationId: string | null): string {
  try {
    return window.localStorage.getItem(getDraftKey(conversationId)) ?? '';
  } catch {
    return '';
  }
}

function saveDraftText(conversationId: string | null, text: string) {
  try {
    const key = getDraftKey(conversationId);
    if (text) {
      window.localStorage.setItem(key, text);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  conversationId,
  onSend,
  onStop,
  isGenerating,
  activeProfile,
  activeModel,
  thinkingMode,
  onChangeThinkingMode,
  thinkingSelection,
  onChangeThinkingSelection,
  webEnabled = false,
  webSearchDepth = 'fast',
  onToggleWeb,
  onChangeWebSearch,
  allowArchiveAccess = false,
  onToggleArchive,
  autoSpeak = false,
  onToggleAutoSpeak,
  isSpeakingAny = false,
  isCompressingMemory,
  simpleMode = false,
  onOpenSettings,
  quoteInsert,
  onSendWithVisionModel,
  visionTarget,
  visionWarning,
  showWorkbenchToggle = false,
  onSendToWorkbench,
  isWorkbenchRunning = false,
  customCloudModels,
  onOpenMemoryInspector,
}) => {
  const [manualHelpOn, setManualHelpOn] = useState<boolean>(() => isManualHelpActive());
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  useEffect(() => subscribeManualHelpMode(setManualHelpOn), []);
  const { language, locale, t } = useTranslation();
  const offWord = t('composer.archiveOffBtn').split(/[:：]/).pop()?.trim() || 'AUS';
  const onWord = t('composer.archiveOnBtn').split(/[:：]/).pop()?.trim() || 'EIN';
  const deepWebWord = DEEP_WEB_LABELS[language] || 'Deep';
  const lowThinkingWord = LOW_THINKING_LABELS[language] || 'Low';

  const effectiveThinkingSelection: ComposerThinkingSelection =
    thinkingSelection ?? (thinkingMode === 'off_min' ? 'off' : thinkingMode);

  const webSearchOptions: Array<{
    id: 'off' | WebSearchDepth;
    enabled: boolean;
    depth: WebSearchDepth;
    shortLabel: string;
    label: string;
    description: string;
  }> = [
    {
      id: 'off',
      enabled: false,
      depth: webSearchDepth,
      shortLabel: offWord,
      label: `${t('composer.webSearchLabel')}: ${offWord}`,
      description: t('composer.ui.noInternetAccessAnswer'),
    },
    {
      id: 'fast',
      enabled: true,
      depth: 'fast',
      shortLabel: t('modelSpeed.fast'),
      label: t('modelSpeed.fast'),
      description: t('composer.ui.quickFactCheckOf'),
    },
    {
      id: 'thorough',
      enabled: true,
      depth: 'thorough',
      shortLabel: t('modelSpeed.thorough'),
      label: t('modelSpeed.thorough'),
      description: t('composer.ui.carefulCrossCheckingAcross'),
    },
    {
      id: 'deep',
      enabled: true,
      depth: 'deep',
      shortLabel: deepWebWord,
      label: deepWebWord,
      description: t('composer.ui.comprehensiveDeepResearchWith'),
    },
  ];

  const thinkingModeOptions: Array<{
    id: ComposerThinkingSelection;
    shortLabel: string;
    label: string;
    description: string;
  }> = [
    {
      id: 'off',
      shortLabel: offWord,
      label: `${t('composer.thinkingLabel')}: ${offWord}`,
      description: t('composer.thinkingOffDesc'),
    },
    {
      id: 'auto',
      shortLabel: t('composer.thinkingShortAuto'),
      label: t('composer.thinkingAuto'),
      description: t('composer.thinkingAutoDesc'),
    },
    {
      id: 'low',
      shortLabel: lowThinkingWord,
      label: lowThinkingWord,
      description: t('composer.ui.briefFastReasoningWith'),
    },
    {
      id: 'medium',
      shortLabel: t('composer.thinkingShortMedium'),
      label: t('composer.thinkingMedium'),
      description: t('composer.thinkingMediumDesc'),
    },
    {
      id: 'high',
      shortLabel: t('composer.thinkingShortHigh'),
      label: t('composer.thinkingHigh'),
      description: t('composer.thinkingHighDesc'),
    },
  ];

  const getUnifiedSwitchClass = (isActive: boolean) =>
    `flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors text-xs font-medium ${
      isActive
        ? 'text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/8'
        : 'opacity-55 text-zinc-500 dark:text-zinc-400 hover:opacity-90 hover:bg-black/5 dark:hover:bg-white/6'
    }`;

  const [memoryBlocksLimit, setMemoryBlocksLimitState] = useState<MemoryBlocksLimit>(() => getMemoryBlocksLimit());
  const [isMemoryLimitPopoverOpen, setIsMemoryLimitPopoverOpen] = useState<boolean>(false);
  useEffect(() => {
    return subscribeMemoryBlocksLimit(() => {
      setMemoryBlocksLimitState(getMemoryBlocksLimit());
    });
  }, []);
  const [input, setInput] = useState(() => loadDraftText(conversationId));
  const lastConvIdRef = useRef<string | null>(conversationId);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [micIssue, setMicIssue] = useState<MicIssueKind | null>(null);
  const [imageMode, setImageMode] = useState(false);
  const [warnerPrefs, setWarnerPrefs] = useState<ComposerWarnerPrefs>(() => loadComposerWarnerPrefs());
  useEffect(() => subscribeComposerWarnerPrefs(setWarnerPrefs), []);
  const [webMenuOpen, setWebMenuOpen] = useState(false);
  const [thinkingMenuOpen, setThinkingMenuOpen] = useState(false);
  const [hebammeActiveSpot, setHebammeActiveSpot] = useState<string | null>(null);
  useEffect(() => {
    const onSpot = (e: Event) => setHebammeActiveSpot((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  const [isListening, setIsListening] = useState(false);
  const [listeningMode, setListeningMode] = useState<'webspeech' | 'recorder' | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [activeLocalRoute, setActiveLocalRoute] = useState<ResolvedLocalRouteInfo | null>(() =>
    getActiveLocalRouteInfo(activeProfile.id)
  );
  const [workbenchContextEnabled, setWorkbenchContextEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('matrixel_workbench_context_enabled') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncWorkbenchContext = () => {
      try {
        setWorkbenchContextEnabled(
          localStorage.getItem('matrixel_workbench_context_enabled') === 'true'
        );
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('matrixel-workbench-context-change', syncWorkbenchContext);
    window.addEventListener('storage', syncWorkbenchContext);
    return () => {
      window.removeEventListener('matrixel-workbench-context-change', syncWorkbenchContext);
      window.removeEventListener('storage', syncWorkbenchContext);
    };
  }, []);

  const [cachePrefs, setCachePrefs] = useState<CacheCompressionPrefs>(() => loadCacheCompressionPrefs());
  const [pearlStatus, setPearlStatus] = useState<PearlThermalStatus>(() => getPearlThermalStatus(conversationId, loadCacheCompressionPrefs(), Date.now(), { provider: activeProfile.provider, model: activeProfile.selectedModel }));
  useEffect(() => {
    const modelCtx = { provider: activeProfile.provider, model: activeProfile.selectedModel };
    const refresh = () => { const p = loadCacheCompressionPrefs(); setCachePrefs(p); setPearlStatus(getPearlThermalStatus(conversationId, p, Date.now(), modelCtx)); };
    refresh();
    const unsub = subscribeCacheStateChange(refresh);
    const tick = window.setInterval(() => {
      setPearlStatus((prev) => {
        const next = getPearlThermalStatus(conversationId, loadCacheCompressionPrefs(), Date.now(), modelCtx);
        return prev.litPearls === next.litPearls && prev.cachedPct === next.cachedPct && prev.hasEverWarmed === next.hasEverWarmed && Math.floor(prev.remainingSec / 10) === Math.floor(next.remainingSec / 10) ? prev : next;
      });
    }, 5000);
    return () => { unsub(); window.clearInterval(tick); };
  }, [conversationId, activeProfile.provider, activeProfile.selectedModel]);

  useEffect(() => {
    setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    return subscribeLocalRouteChange(() => {
      setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    });
  }, [activeProfile.id]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [imgCompMode, setImgCompMode] = useState<ImageCompressionMode>(() => getImageCompressionMode());
  const [lastImgStats, setLastImgStats] = useState<string | null>(null);
  useEffect(() => {
    return subscribeImageCompressionMode((m) => setImgCompMode(m));
  }, []);
  const selectionRangeRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const spellRequestIdRef = useRef(0);
  const electronSpellRef = useRef<{ word: string; suggestions: string[]; updatedAt: number } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioCaptureInputRef = useRef<HTMLInputElement>(null);
  const webMenuRef = useRef<HTMLDivElement>(null);
  const thinkingMenuRef = useRef<HTMLDivElement>(null);
  const dragCounterRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const forceRecorderRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const audioMonitorCleanupRef = useRef<(() => void) | null>(null);

  const clearVoiceSilenceGuards = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (audioMonitorCleanupRef.current) {
      try { audioMonitorCleanupRef.current(); } catch { /* noop */ }
      audioMonitorCleanupRef.current = null;
    }
  };

  useEffect(() => {
    if (!webMenuOpen && !thinkingMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        webMenuOpen &&
        webMenuRef.current &&
        !webMenuRef.current.contains(e.target as Node)
      ) {
        setWebMenuOpen(false);
      }
      if (
        thinkingMenuOpen &&
        thinkingMenuRef.current &&
        !thinkingMenuRef.current.contains(e.target as Node)
      ) {
        setThinkingMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [webMenuOpen, thinkingMenuOpen]);

  // Listen for native Electron spellchecker suggestions if running inside desktop AppImage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSpellPayload = (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return;
      const p = payload as { word?: unknown; suggestions?: unknown };
      const word = typeof p.word === 'string' ? p.word.trim() : '';
      const suggestions = Array.isArray(p.suggestions)
        ? p.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [];
      if (word || suggestions.length > 0) {
        electronSpellRef.current = { word, suggestions: suggestions.slice(0, 4), updatedAt: Date.now() };
      }
    };

    const onCustomEvent = (evt: Event) => {
      handleSpellPayload((evt as CustomEvent).detail);
    };
    window.addEventListener('matrixel-spellcheck', onCustomEvent);

    let cleanupIpc: (() => void) | null = null;
    try {
      const electronWin = window as unknown as {
        electronAPI?: {
          onSpellcheckSuggestions?: (cb: (data: unknown) => void) => (() => void) | void;
        };
        require?: (mod: string) => {
          ipcRenderer?: {
            on?: (channel: string, listener: (_event: unknown, data: unknown) => void) => void;
            removeListener?: (
              channel: string,
              listener: (_event: unknown, data: unknown) => void
            ) => void;
          };
        };
      };
      const unsub = electronWin.electronAPI?.onSpellcheckSuggestions?.(handleSpellPayload);
      if (typeof unsub === 'function') {
        cleanupIpc = unsub;
      } else {
        const ipc = electronWin.require?.('electron')?.ipcRenderer;
        if (ipc?.on) {
          const listener = (_event: unknown, data: unknown) => handleSpellPayload(data);
          ipc.on('matrixel-spellcheck', listener);
          cleanupIpc = () => ipc.removeListener?.('matrixel-spellcheck', listener);
        }
      }
    } catch {
      // Not inside Electron
    }

    return () => {
      window.removeEventListener('matrixel-spellcheck', onCustomEvent);
      cleanupIpc?.();
    };
  }, []);

  const stopActiveMediaStream = () => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopActiveMediaStream();
    };
  }, []);

  useEffect(() => {
    if (!isListening) {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isListening]);

  useEffect(() => {
    if (lastConvIdRef.current !== conversationId) {
      lastConvIdRef.current = conversationId;
      setInput(loadDraftText(conversationId));
    }
  }, [conversationId]);

  useEffect(() => {
    saveDraftText(conversationId, input);
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input, conversationId]);

  useEffect(() => {
    if (!quoteInsert || !quoteInsert.text.trim()) return;
    const rawSnippet = quoteInsert.text.trim().slice(0, 600);
    const quoted = rawSnippet
      .split('\n')
      .slice(0, 6)
      .map((line) => `> ${line}`)
      .join('\n');
    setInput((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${quoted}\n\n` : `${quoted}\n\n`));
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [quoteInsert]);

  const handleFiles = async (
    fileList: FileList | File[] | null,
    options?: { validateSupported?: boolean }
  ) => {
    if (!fileList) return;
    const rawArr: File[] = Array.from(fileList as Iterable<File>);
    const compArr: File[] = [];
    for (const fItem of rawArr) {
      if (fItem instanceof File && fItem.type.startsWith('image/')) {
        const cRes = await compressImageFileForAi(fItem);
        compArr.push(cRes.file);
        if (cRes.savedPercent > 0) {
          const kb = Math.max(1, Math.round(cRes.compressedBytes / 1024));
          setLastImgStats(`-${cRes.savedPercent}% (${kb} KB)`);
        } else {
          const kb = Math.max(1, Math.round(cRes.originalBytes / 1024));
          setLastImgStats(`${cRes.mode === 'original' ? 'Original' : 'Optimal'} (${kb} KB)`);
        }
      } else if (fItem instanceof File) {
        compArr.push(fItem);
      }
    }
    fileList = compArr as unknown as FileList;
    if (!fileList) return;
    const incoming = Array.isArray(fileList) ? fileList : Array.from(fileList);
    if (incoming.length === 0) return;

    setFileError(null);
    let candidateFiles = incoming;
    let rejectedUnsupported = false;

    if (options?.validateSupported) {
      candidateFiles = incoming.filter((file) => {
        const supported = isSupportedAttachmentFile(file);
        if (!supported) rejectedUnsupported = true;
        return supported;
      });
      if (candidateFiles.length === 0) {
        if (rejectedUnsupported) {
          setFileError(t('composer.errUnsupportedFiles'));
        }
        return;
      }
    }

    const remainingSlots = Math.max(0, 4 - attachments.length);
    if (remainingSlots === 0) {
      setFileError(t('composer.errMaxAttachments'));
      return;
    }

    const loaded: Attachment[] = [];
    let firstError: string | null = null;
    for (const file of candidateFiles.slice(0, remainingSlots)) {
      try {
        const att = await fileToAttachment(file, {
          tooLarge: (name) =>
            t('composer.ui.exceedsThe250Mb', { v1: name }),
          readFailed: (name) => t('composer.fileReadError', { name }),
        });
        loaded.push(att);
      } catch (err: unknown) {
        if (!firstError) {
          firstError =
            err instanceof Error ? err.message : t('composer.fileReadError', { name: file.name });
        }
      }
    }
    if (firstError) {
      setFileError(firstError);
    } else if (rejectedUnsupported) {
      setFileError(t('composer.errUnsupportedFiles'));
    } else if (candidateFiles.length > remainingSlots) {
      setFileError(t('composer.errMaxAttachments'));
    }
    if (loaded.length > 0) {
      setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
    }
  };

  const handleFilesRef = useRef(handleFiles);
  handleFilesRef.current = handleFiles;
  useEffect(() => {
    const onExternalAttach = (ev: Event) => {
      const file = (ev as CustomEvent<{ file?: File }>).detail?.file;
      if (!file) return;
      void handleFilesRef.current([file], { validateSupported: false });
      window.setTimeout(() => textareaRef.current?.focus(), 80);
    };
    const onInsertText = (e: Event) => {
      const addText = (e as CustomEvent<{ text?: string }>).detail?.text;
      if (addText) {
        setInput((prev: string) => (prev ? `${prev.trimEnd()} ${addText}` : addText));
      }
    };
    window.addEventListener('matrixel:composer-insert-text', onInsertText);
    window.addEventListener('matrixel:composer-attach-file', onExternalAttach);
    return () => window.removeEventListener('matrixel:composer-attach-file', onExternalAttach);
  }, []);

  const attachLocalFilePaths = async (paths: string[]): Promise<void> => {
    if (paths.length === 0) return;
    setFileError(null);

    const remainingSlots = Math.max(0, 4 - attachments.length);
    if (remainingSlots === 0) {
      setFileError(t('composer.errMaxAttachments'));
      return;
    }

    const authHeaders = await getFirebaseAuthHeaders();
    const resolvedFiles: File[] = [];
    let firstError: string | null = null;

    for (const filePath of paths.slice(0, remainingSlots)) {
      try {
        const res = await fetch('/api/read-local-file', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({ path: filePath }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          fileName?: string;
          mimeType?: string;
          dataUrl?: string;
          dataBase64?: string;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(
            payload.error || `Lokale Datei konnte nicht geladen werden (HTTP ${res.status}).`
          );
        }

        const rawDataUrl =
          payload.dataUrl ||
          (payload.dataBase64 && payload.mimeType
            ? `data:${payload.mimeType};base64,${payload.dataBase64}`
            : '');
        if (!rawDataUrl || !payload.fileName || !payload.mimeType) {
          throw new Error('Ungültige Antwort von /api/read-local-file.');
        }

        resolvedFiles.push(dataUrlToFile(rawDataUrl, payload.fileName, payload.mimeType));
      } catch (err: unknown) {
        if (!firstError) {
          firstError =
            err instanceof Error
              ? err.message
              : 'Lokaler Dateipfad aus Zwischenablage konnte nicht geladen werden.';
        }
      }
    }

    if (resolvedFiles.length > 0) {
      await handleFiles(resolvedFiles, { validateSupported: true });
    }
    if (firstError) {
      setFileError(firstError);
    } else if (paths.length > remainingSlots) {
      setFileError(t('composer.errMaxAttachments'));
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    const collectedFiles: File[] = [];
    const seenCounts = new Map<string, number>();

    if (clipboardData.files && clipboardData.files.length > 0) {
      for (const file of Array.from(clipboardData.files)) {
        collectedFiles.push(normalizeClipboardFile(file));
        const sig = `${file.size}:${file.type || ''}`;
        seenCounts.set(sig, (seenCounts.get(sig) ?? 0) + 1);
      }
    }

    if (clipboardData.items && clipboardData.items.length > 0) {
      for (const item of Array.from(clipboardData.items)) {
        if (item.kind !== 'file') continue;
        const file = item.getAsFile();
        if (!file) continue;
        const sig = `${file.size}:${file.type || ''}`;
        const existingCount = seenCounts.get(sig) ?? 0;
        if (existingCount > 0) {
          seenCounts.set(sig, existingCount - 1);
          continue;
        }
        collectedFiles.push(normalizeClipboardFile(file));
      }
    }

    if (collectedFiles.length > 0) {
      e.preventDefault();
      void handleFiles(collectedFiles, { validateSupported: true });
      return;
    }

    // Linux file managers (e.g. Nemo/Nautilus) often copy file paths / URIs instead of file blobs
    const gnomeCopied = clipboardData.getData('x-special/gnome-copied-files') || '';
    const uriList = clipboardData.getData('text/uri-list') || '';
    const plainText = clipboardData.getData('text/plain') || '';
    const localPaths =
      extractLocalFilePathsFromClipboardText(gnomeCopied) ||
      [];
    const detectedPaths =
      localPaths.length > 0
        ? localPaths
        : extractLocalFilePathsFromClipboardText(uriList).length > 0
        ? extractLocalFilePathsFromClipboardText(uriList)
        : extractLocalFilePathsFromClipboardText(plainText);

    if (detectedPaths.length > 0) {
      e.preventDefault();
      void attachLocalFilePaths(detectedPaths);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFilesInDataTransfer(e.dataTransfer)) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setIsDraggingOver(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFilesInDataTransfer(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDraggingOver) {
      setIsDraggingOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isDraggingOver) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const droppedFiles = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    const uriOrText =
      droppedFiles.length === 0
        ? e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || ''
        : '';
    const droppedPaths =
      droppedFiles.length === 0 ? extractLocalFilePathsFromClipboardText(uriOrText) : [];

    if (!hasFilesInDataTransfer(e.dataTransfer) && droppedPaths.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingOver(false);

    if (droppedFiles.length > 0) {
      void handleFiles(droppedFiles, { validateSupported: true });
    } else if (droppedPaths.length > 0) {
      void attachLocalFilePaths(droppedPaths);
    }
  };

  const insertTextAtCursor = (pastedText: string) => {
    const el = textareaRef.current;
    const currentVal = input;
    const rawStart = selectionRangeRef.current.start;
    const rawEnd = selectionRangeRef.current.end;
    const start = Math.max(0, Math.min(currentVal.length, rawStart));
    const end = Math.max(start, Math.min(currentVal.length, rawEnd));
    const nextValue = currentVal.slice(0, start) + pastedText + currentVal.slice(end);
    const nextCursor = start + pastedText.length;

    setInput(nextValue);
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const copyToClipboardSafely = async (text: string): Promise<boolean> => {
    if (!text) return false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(temp);
      return ok;
    } catch {
      return false;
    }
  };

  const handlePasteFromContextMenu = async () => {
    setFileError(null);
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      setFileError(
        t('composer.ui.clipboardIsUnavailableIn')
      );
      return;
    }

    const processClipboardTextOrPaths = async (rawText: string): Promise<boolean> => {
      if (!rawText) return false;
      const detectedPaths = extractLocalFilePathsFromClipboardText(rawText);
      if (detectedPaths.length > 0) {
        await attachLocalFilePaths(detectedPaths);
        return true;
      }
      insertTextAtCursor(rawText);
      return true;
    };

    try {
      if (typeof clipboard.read === 'function') {
        const items = await clipboard.read();
        const collectedFiles: File[] = [];
        let collectedText = '';
        let collectedUriText = '';

        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const fileName = buildClipboardFileName(imageType, 'png');
            collectedFiles.push(new File([blob], fileName, { type: imageType }));
            continue;
          }
          const uriType = item.types.find(
            (t) => t === 'text/uri-list' || t.includes('gnome-copied-files')
          );
          if (!collectedUriText && uriType) {
            const uriBlob = await item.getType(uriType);
            collectedUriText = await uriBlob.text();
          }
          if (!collectedText && item.types.includes('text/plain')) {
            const textBlob = await item.getType('text/plain');
            collectedText = await textBlob.text();
          }
        }

        if (collectedFiles.length > 0) {
          await handleFiles(collectedFiles, { validateSupported: true });
          if (collectedText && extractLocalFilePathsFromClipboardText(collectedText).length === 0) {
            insertTextAtCursor(collectedText);
          }
          return;
        }

        const uriPaths = extractLocalFilePathsFromClipboardText(collectedUriText);
        if (uriPaths.length > 0) {
          await attachLocalFilePaths(uriPaths);
          return;
        }

        if (await processClipboardTextOrPaths(collectedText)) {
          return;
        }
      }

      if (typeof clipboard.readText === 'function') {
        const text = await clipboard.readText();
        if (await processClipboardTextOrPaths(text)) {
          return;
        }
      }
    } catch {
      try {
        if (typeof clipboard.readText === 'function') {
          const text = await clipboard.readText();
          if (await processClipboardTextOrPaths(text)) {
            return;
          }
        }
      } catch {
        // Ignore secondary failure
      }
      try {
        const cap = (window as unknown as { Capacitor?: { Plugins?: { MatrixelMedia?: { readText?: () => Promise<{ text?: string }> } } } }).Capacitor;
        const nativeRes = await cap?.Plugins?.MatrixelMedia?.readText?.();
        if (nativeRes?.text && (await processClipboardTextOrPaths(nativeRes.text))) {
          return;
        }
      } catch {
        // ignore native fallback error
      }
      const manualPaste = window.prompt('Text hier durch Gedrückthalten einfügen:');
      if (manualPaste && (await processClipboardTextOrPaths(manualPaste))) {
        return;
      }
    }
  };

  const getWordRangeAtSelection = (
    text: string,
    selStart: number,
    selEnd: number
  ): { start: number; end: number; word: string } | null => {
    if (!text) return null;
    if (selEnd > selStart) {
      const slice = text.slice(selStart, selEnd).trim();
      if (slice && !/\s/.test(slice)) {
        const leadSpaces = text.slice(selStart, selEnd).search(/\S/);
        const start = selStart + Math.max(0, leadSpaces);
        const end = start + slice.length;
        return { start, end, word: slice };
      }
      return null;
    }

    const isWordChar = (ch: string | undefined) => Boolean(ch && /[\p{L}\p{M}\p{N}_'-]/u.test(ch));
    let pivot = Math.max(0, Math.min(text.length, selStart));
    if (pivot > 0 && !isWordChar(text[pivot]) && isWordChar(text[pivot - 1])) {
      pivot -= 1;
    }
    if (!isWordChar(text[pivot])) return null;

    let start = pivot;
    while (start > 0 && isWordChar(text[start - 1])) {
      start -= 1;
    }
    let end = pivot + 1;
    while (end < text.length && isWordChar(text[end])) {
      end += 1;
    }
    const word = text.slice(start, end);
    return word ? { start, end, word } : null;
  };

  const readInstantElectronSuggestions = (targetWord: string): string[] => {
    if (typeof window === 'undefined' || !targetWord) return [];
    const lowerTarget = targetWord.toLowerCase();
    const out: string[] = [];
    const seen = new Set<string>([lowerTarget]);

    const collect = (raw: unknown) => {
      if (!raw) return;
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (typeof item === 'string' && item.trim()) {
            const val = item.trim();
            if (!seen.has(val.toLowerCase())) {
              seen.add(val.toLowerCase());
              out.push(val);
            }
          }
        }
        return;
      }
      if (typeof raw === 'object') {
        const obj = raw as { word?: unknown; suggestions?: unknown; timestamp?: unknown };
        const objWord = typeof obj.word === 'string' ? obj.word.trim().toLowerCase() : '';
        if (objWord && objWord !== lowerTarget) return;
        if (Array.isArray(obj.suggestions)) {
          collect(obj.suggestions);
        }
      }
    };

    const win = window as unknown as { __matrixelSpellSuggestions?: unknown };
    collect(win.__matrixelSpellSuggestions);
    if (electronSpellRef.current && Date.now() - electronSpellRef.current.updatedAt < 8000) {
      collect(electronSpellRef.current);
    }

    return out.slice(0, 4);
  };

  const fetchServerSpellSuggestions = async (word: string, lang: string): Promise<string[]> => {
    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/spellcheck', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ word, lang }),
      });
      if (!res.ok) return [];
      const data = (await res.json().catch(() => null)) as { suggestions?: unknown } | null;
      if (!data || !Array.isArray(data.suggestions)) return [];
      const lowerWord = word.toLowerCase();
      return data.suggestions
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim())
        .filter((s) => s.toLowerCase() !== lowerWord)
        .slice(0, 4);
    } catch {
      return [];
    }
  };

  const handleComposerContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = textareaRef.current;
    const start = el ? el.selectionStart ?? input.length : input.length;
    const end = el ? el.selectionEnd ?? input.length : input.length;
    selectionRangeRef.current = { start, end };

    const currentInputSnapshot = input;
    const hasSelection = end > start;
    const selectedSlice = hasSelection ? currentInputSnapshot.slice(start, end) : '';
    const hasInput = currentInputSnapshot.length > 0;
    const wordTarget = getWordRangeAtSelection(currentInputSnapshot, start, end);
    const cm = getContextMenuLabels(language);

    const buildBaseItems = (): ContextMenuState['items'] => [
      {
        id: 'paste',
        label: cm.paste,
        hint: 'Ctrl+V',
        icon: <ClipboardPaste className="w-4 h-4" />,
        onSelect: () => {
          void handlePasteFromContextMenu();
        },
      },
      {
        id: 'copy',
        label: cm.copy,
        hint: 'Ctrl+C',
        icon: <Copy className="w-4 h-4" />,
        disabled: !hasSelection,
        onSelect: () => {
          if (selectedSlice) {
            void copyToClipboardSafely(selectedSlice);
          }
        },
      },
      {
        id: 'cut',
        label: cm.cut,
        hint: 'Ctrl+X',
        icon: <Scissors className="w-4 h-4" />,
        disabled: !hasSelection,
        onSelect: () => {
          if (!selectedSlice) return;
          void copyToClipboardSafely(selectedSlice).then((ok) => {
            if (!ok) return;
            const next = currentInputSnapshot.slice(0, start) + currentInputSnapshot.slice(end);
            setInput(next);
            saveDraftText(conversationId, next);
            window.requestAnimationFrame(() => {
              textareaRef.current?.focus();
              textareaRef.current?.setSelectionRange(start, start);
            });
          });
        },
      },
      {
        id: 'select-all',
        label: cm.selectAll,
        hint: 'Ctrl+A',
        icon: <TextSelect className="w-4 h-4" />,
        disabled: !hasInput,
        onSelect: () => {
          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus();
            target.select();
          });
        },
      },
    ];

    const buildSuggestionItems = (suggestions: string[]): ContextMenuState['items'] => {
      if (!wordTarget || suggestions.length === 0) return [];
      return suggestions.slice(0, 4).map((suggestion, idx) => ({
        id: `spell-suggestion-${idx}-${suggestion}`,
        label: suggestion,
        hint: idx === 0 ? cm.fixWord : undefined,
        icon: <Sparkles className="w-4 h-4 text-[var(--lumina-accent-text)]" />,
        dividerBefore: idx === 0,
        onSelect: () => {
          const nextValue =
            currentInputSnapshot.slice(0, wordTarget.start) +
            suggestion +
            currentInputSnapshot.slice(wordTarget.end);
          const nextCursor = wordTarget.start + suggestion.length;
          setInput(nextValue);
          saveDraftText(conversationId, nextValue);
          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus();
            target.setSelectionRange(nextCursor, nextCursor);
          });
        },
      }));
    };

    const requestId = ++spellRequestIdRef.current;
    const instantSuggestions = wordTarget ? readInstantElectronSuggestions(wordTarget.word) : [];

    const initialItems = buildBaseItems();
    if (wordTarget) {
      if (instantSuggestions.length > 0) {
        initialItems.push(...buildSuggestionItems(instantSuggestions));
      } else if (wordTarget.word.length >= 2) {
        initialItems.push({
          id: 'spell-loading',
          label: `${cm.fixWord}…`,
          hint: wordTarget.word,
          icon: <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)]" />,
          dividerBefore: true,
          disabled: true,
          onSelect: () => {},
        });
      }
    }

    const menuPos = { x: e.clientX, y: e.clientY };
    setContextMenu({
      x: menuPos.x,
      y: menuPos.y,
      mode: 'cursor',
      items: initialItems,
    });

    if (wordTarget && wordTarget.word.length >= 2) {
      void fetchServerSpellSuggestions(wordTarget.word, language).then((serverSuggestions) => {
        if (spellRequestIdRef.current !== requestId) return;
        const merged: string[] = [];
        const seen = new Set<string>([wordTarget.word.toLowerCase()]);
        for (const candidate of [...instantSuggestions, ...serverSuggestions]) {
          const clean = candidate.trim();
          if (!clean) continue;
          const key = clean.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(clean);
          if (merged.length >= 4) break;
        }

        setContextMenu((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            items: [...buildBaseItems(), ...buildSuggestionItems(merged)],
          };
        });
      });
    }
  };

  const transcribeAudioBlob = async (blob: Blob, mimeType: string) => {
    if (blob.size < 400) {
      setFileError(t('composer.errNoSpeech'));
      return;
    }
    setIsTranscribing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.split(',')[1] || '');
        };
        reader.onerror = () => reject(new Error(t('composer.errNoSpeech')));
        reader.readAsDataURL(blob);
      });

      const { hasApiKey, isNativeApp } = await import('../services/secureKeyStore');

      let transcript = '';
      if (isNativeApp() && (await hasApiKey('gemini'))) {
        transcript = await nativeTranscribeAudio(base64, mimeType);
      } else {
        const { getFirebaseAuthHeaders } = await import('../firebase');
        const authHeaders = await getFirebaseAuthHeaders();
        const res = await fetch('/api/gemini/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ audioBase64: base64, mimeType }),
        });

        const data = (await res.json().catch(() => null)) as {
          text?: string;
          error?: string;
        } | null;

        if (!res.ok) {
          throw new Error(data?.error || t('composer.errNoSpeech'));
        }

        transcript = data?.text?.trim() ?? '';
      }

      if (!transcript) {
        setFileError(t('composer.errNoSpeech'));
        return;
      }

      setInput((prev) => {
        const base = prev.trimEnd();
        return base ? `${base} ${transcript}` : transcript;
      });
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    } catch (err: unknown) {
      setFileError(
        err instanceof Error
          ? err.message
          : 'Spracheingabe konnte nicht transkribiert werden.'
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const startMediaRecorderCapture = async (fromFallback = false) => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setMicIssue('insecure-context');
      setFileError(
        'Direkter Mikrofonzugriff erfordert HTTPS oder localhost. Du kannst stattdessen eine Sprachnotiz aufnehmen.'
      );
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicIssue(isEmbeddedFrame() ? 'iframe-blocked' : 'other');
      setFileError(t('composer.voiceUnsupported'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ];
      const chosenMime =
        candidates.find((c) => {
          try {
            return MediaRecorder.isTypeSupported(c);
          } catch {
            return false;
          }
        }) ?? '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      // Automatischer Mikrofon-Stopp: 5s Startfrist, danach 3,8s nach dem letzten Wort
      clearVoiceSilenceGuards();
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) {
          const audioCtx = new AudioCtxCtor();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          let lastVoiceTs = Date.now();
          let hasDetectedSpeech = false;
          const monitorInterval = window.setInterval(() => {
            if (recorder.state !== 'recording') return;
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const norm = (dataArray[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            if (rms > 0.022) {
              hasDetectedSpeech = true;
              lastVoiceTs = Date.now();
            } else {
              const maxSilenceMs = hasDetectedSpeech ? 3800 : 5000;
              if (Date.now() - lastVoiceTs >= maxSilenceMs && recorder.state === 'recording') {
                recorder.stop();
              }
            }
          }, 200);
          audioMonitorCleanupRef.current = () => {
            window.clearInterval(monitorInterval);
            try { source.disconnect(); } catch { /* noop */ }
            void audioCtx.close().catch(() => undefined);
          };
        }
      } catch {
        // Fallback falls AudioContext nicht verfügbar
      }

      recorder.onstop = () => {
        clearVoiceSilenceGuards();
        const finalMime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        audioChunksRef.current = [];
        stopActiveMediaStream();
        setIsListening(false);
        setListeningMode(null);
        void transcribeAudioBlob(blob, finalMime);
      };

      recorder.onerror = () => {
        stopActiveMediaStream();
        setIsListening(false);
        setListeningMode(null);
        setMicIssue('other');
        setFileError('Mikrofonaufnahme wurde unterbrochen.');
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setMicIssue(null);
      setFileError(null);
      setListeningMode('recorder');
      setIsListening(true);
    } catch (err: unknown) {
      stopActiveMediaStream();
      setIsListening(false);
      setListeningMode(null);
      const errName = err instanceof Error ? err.name : '';
      const permState = await queryMicPermissionState();
      const inIframe = isEmbeddedFrame();
      const policyAllowed = isMicAllowedByFramePolicy();

      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setMicIssue('not-found');
        setFileError(t('composer.errNoMic'));
      } else if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'
      ) {
        if (inIframe && (!policyAllowed || permState !== 'denied')) {
          setMicIssue('iframe-blocked');
          setFileError(t('composer.errMicBlocked'));
        } else if (fromFallback && permState === 'prompt') {
          setMicIssue('gesture-retry');
          setFileError(t('composer.errMicBlocked'));
        } else {
          setMicIssue('permission-denied');
          setFileError(t('composer.errMicBlocked'));
        }
      } else {
        setMicIssue('other');
        setFileError(t('composer.voiceUnsupported'));
      }
    }
  };

  const toggleVoice = () => {
    if (isTranscribing) return;
    setFileError(null);
    setMicIssue(null);

    if (isListening) {
      if (listeningMode === 'recorder' && mediaRecorderRef.current) {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } else {
        recognitionRef.current?.stop();
        setIsListening(false);
        setListeningMode(null);
      }
      return;
    }

    if (!isMicAllowedByFramePolicy()) {
      setMicIssue('iframe-blocked');
      setFileError(t('composer.errMicBlocked'));
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec || forceRecorderRef.current) {
      void startMediaRecorderCapture(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = locale || 'de-DE';
      recognition.interimResults = true;
      recognition.continuous = true;
      const armSpeechSilenceTimer = (timeoutMs: number) => {
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
        }
        silenceTimerRef.current = window.setTimeout(() => {
          silenceTimerRef.current = null;
          try { recognition.stop(); } catch { /* noop */ }
        }, timeoutMs);
      };
      armSpeechSilenceTimer(5000);

      const baseText = input.trim();
      let receivedAnySpeech = false;

      recognition.onresult = (event) => {
        armSpeechSilenceTimer(3800);
        receivedAnySpeech = true;
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(baseText ? `${baseText} ${transcript}` : transcript);
      };

      recognition.onerror = (event) => {
        const code = event?.error || '';
        setIsListening(false);
        setListeningMode(null);

        if (code === 'audio-capture') {
          setMicIssue('not-found');
          setFileError(t('composer.errNoMic'));
          return;
        }

        if (code === 'not-allowed') {
          void (async () => {
            const permState = await queryMicPermissionState();
            const inIframe = isEmbeddedFrame();
            if (permState === 'denied') {
              setMicIssue(inIframe ? 'iframe-blocked' : 'permission-denied');
              setFileError(t('composer.errMicBlocked'));
              return;
            }
            // Browser blocked Web Speech API specifically (e.g. privacy fork) while mic may still work via MediaRecorder
            forceRecorderRef.current = true;
            void startMediaRecorderCapture(true);
          })();
          return;
        }

        // Linux Chromium / Brave often reject built-in Speech API with 'network' or 'service-not-allowed'
        if (
          !receivedAnySpeech &&
          (code === 'network' || code === 'service-not-allowed' || code === 'language-not-supported')
        ) {
          forceRecorderRef.current = true;
          void startMediaRecorderCapture(true);
        }
      };

      recognition.onend = () => {
        clearVoiceSilenceGuards();
        setIsListening(false);
        setListeningMode(null);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListeningMode('webspeech');
      setIsListening(true);
    } catch {
      forceRecorderRef.current = true;
      void startMediaRecorderCapture(false);
    }
  };

  const isNoAiMode =
    activeProfile.provider === 'none' || activeProfile.id === 'none' || activeModel === 'none';
  const activeCloudMeta =
    !isNoAiMode && activeProfile.provider === 'gemini'
      ? getCloudModelCatalogItem(activeModel, customCloudModels)
      : null;
  const isGeminiDirectModel =
    !isNoAiMode &&
    activeProfile.provider === 'gemini' &&
    (activeCloudMeta?.provider ?? 'gemini') === 'gemini';

  const handleSubmit = () => {
    if (isGenerating) {
      onStop();
      return;
    }
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;
    const useImageMode = imageMode && isGeminiDirectModel;
    saveDraftText(conversationId, '');
    setInput('');
    setAttachments([]);
    setImageMode(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSend(trimmed, attachments, { forceImage: useImageMode });
  };

  const handleVisionSubmit = () => {
    if (isNoAiMode || isGenerating || !onSendWithVisionModel) return;
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;
    saveDraftText(conversationId, '');
    setInput('');
    setAttachments([]);
    setImageMode(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendWithVisionModel(trimmed, attachments);
  };

  const handleWorkbenchSubmit = () => {
    if (isNoAiMode || isGenerating || isWorkbenchRunning || !onSendToWorkbench) return;
    const trimmed = input.trim();
    saveDraftText(conversationId, '');
    setInput('');
    setAttachments([]);
    setImageMode(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendToWorkbench(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Desktop Enter sends; Shift+Enter adds newline. On touch devices, Enter stays natural unless meta/ctrl used.
    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !isCoarsePointer) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const hasImageAttachment = attachments.some((att) => att.mimeType.startsWith('image/'));
  const showVisionButton =
    !isNoAiMode &&
    !isGenerating &&
    hasImageAttachment &&
    Boolean(visionTarget?.showButton && visionTarget.model && onSendWithVisionModel);
  const showWorkbenchSendButton =
    (hebammeActiveSpot === 'main-cmp-wb' || hebammeActiveSpot === 'main-cmp-wbsend') || (!simpleMode && !isNoAiMode && Boolean(showWorkbenchToggle && onSendToWorkbench));
  const canSendWorkbench =
    !isGenerating && !isWorkbenchRunning && input.trim().length > 0;
  const canSend = isGenerating || input.trim().length > 0 || attachments.length > 0;

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 pt-2 pb-safe">
      <input
        ref={audioCaptureInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.aac,.flac,.opus"
        capture
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (file.size > 18 * 1024 * 1024) {
            setMicIssue(null);
            setFileError(t('composer.errAudioTooLarge'));
            return;
          }
          setFileError(null);
          setMicIssue(null);
          void transcribeAudioBlob(file, inferAudioMimeType(file));
        }}
      />

      {fileError && (
        <div className="mb-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-start justify-between gap-2">
            <span className="leading-relaxed">{fileError}</span>
            <button
              type="button"
              onClick={() => {
                setFileError(null);
                setMicIssue(null);
              }}
              className="rounded-full p-1 hover:bg-rose-500/15 shrink-0"
              aria-label={t('common.close')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {micIssue && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {micIssue === 'gesture-retry' && (
                <button
                  type="button"
                  onClick={() => {
                    setFileError(null);
                    setMicIssue(null);
                    forceRecorderRef.current = true;
                    void startMediaRecorderCapture(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-3 py-1.5 text-[11px] font-medium hover:opacity-90 transition-opacity"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{t('composer.recordDirectBtn')}</span>
                </button>
              )}
              {isEmbeddedFrame() && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F1F1F] dark:bg-[#E3E3E3] text-white dark:text-[#131314] px-3 py-1.5 text-[11px] font-medium hover:opacity-90 transition-opacity"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('composer.openOwnTabBtn')}</span>
                </a>
              )}
              <button
                type="button"
                onPointerDown={() => p2pSync.enterFilePickerOrBackgroundGrace(180_000, true)}
                onClick={() => audioCaptureInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-white/60 dark:bg-black/25 px-3 py-1.5 text-[11px] font-medium text-rose-800 dark:text-rose-200 hover:bg-white/85 dark:hover:bg-black/40 transition-colors"
              >
                <FileAudio className="w-3.5 h-3.5" />
                <span>{t('composer.voiceNoteBtn')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {(isListening || isTranscribing) && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/35 px-3.5 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]">
          <div className="flex items-center gap-2 min-w-0">
            {isTranscribing ? (
              <Loader2 className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] animate-spin shrink-0" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span className="truncate font-medium">
              {isTranscribing
                ? t('composer.voiceTranscribingBanner')
                : listeningMode === 'recorder'
                ? t('composer.voiceRecorderBanner')
                : t('composer.voiceActiveBanner')}
            </span>
          </div>
          {isListening && (
            <div className="flex items-center gap-2 shrink-0 tabular-nums font-mono">
              <span>{formatRecordingDuration(recordingSeconds)}</span>
              <button
                type="button"
                onClick={toggleVoice}
                className="rounded-lg bg-rose-600 text-white px-2.5 py-1 text-[11px] font-sans font-medium hover:opacity-90"
              >
                {t('composer.stopShort')}
              </button>
            </div>
          )}
        </div>
      )}

      {!simpleMode && isCompressingMemory && (
        <div data-mx-composer="box" className="mb-2 flex items-center gap-2 rounded-2xl border border-black/8 dark:border-white/8 bg-[var(--lumina-surface)] px-3.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
          <span>{t('composer.compressingMemoryBanner')}</span>
        </div>
      )}

      <div
        data-hebamme-spot="main-cmp-box"
        onPaste={handlePaste}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative rounded-[28px] bg-[var(--lumina-surface)] border transition-colors shadow-sm ${
          isDraggingOver
            ? 'border-dashed border-[var(--lumina-accent)] ring-2 ring-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/15'
            : 'border-black/8 dark:border-white/8 focus-within:border-[var(--lumina-accent)]'
        }`}
      >
        {((!simpleMode && !isNoAiMode) || hebammeActiveSpot === 'main-cmp-warners') && (() => {
          const isDemoWarn = hebammeActiveSpot === 'main-cmp-warners';
          const showArc = isDemoWarn || Boolean(warnerPrefs.archive && allowArchiveAccess && onToggleArchive);
          const showWeb = isDemoWarn || Boolean(warnerPrefs.web && webEnabled && !imageMode && activeCloudMeta?.category !== 'image' && (onChangeWebSearch || onToggleWeb));
          const showWb = isDemoWarn || Boolean(warnerPrefs.workbench && showWorkbenchSendButton && workbenchContextEnabled);
          const showThink = isDemoWarn || Boolean(warnerPrefs.thinking && activeProfile.provider === 'gemini' && !imageMode && activeCloudMeta?.category !== 'image' && activeCloudMeta?.supportsThinking && (effectiveThinkingSelection === 'medium' || effectiveThinkingSelection === 'high'));
          if (!showArc && !showWeb && !showWb && !showThink && !manualHelpOn) return null;
          const base = 'pointer-events-auto h-6 inline-flex items-center gap-1 rounded-full px-2 backdrop-blur-md bg-[var(--lumina-surface)] border border-[var(--lumina-accent)]/55 text-[var(--lumina-accent-text)] shadow-xs transition-all hover:scale-[1.04] active:scale-95 matrixel-conf-breathe';
          const thinkLvl = thinkingModeOptions.find((o) => o.id === effectiveThinkingSelection)?.shortLabel ?? effectiveThinkingSelection;
          return (
            <div data-hebamme-spot="main-cmp-warners" className="absolute -top-3 left-6 z-20 flex flex-wrap items-center gap-1.5 pointer-events-none rounded-full px-1">
              {showArc && (
                <button type="button" onClick={onToggleArchive} title={t('composer.pillTurnOffTitle', { name: t('composer.pillArchiveActive') })} aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillArchiveActive') })} className={base}>
                  <BookOpen className="w-3.5 h-3.5 shrink-0" /><X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
              {showWeb && (
                <button type="button" onClick={() => { if (onChangeWebSearch) onChangeWebSearch(false, webSearchDepth); else onToggleWeb?.(); }} title={t('composer.pillTurnOffTitle', { name: t('composer.pillWebActive') })} aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillWebActive') })} className={base}>
                  <Globe className="w-3.5 h-3.5 shrink-0" /><X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
                        {manualHelpOn && (
                          <button
                            type="button"
                            onClick={() => setManualHelpActive(false)}
                            title="Matrixel-Handbuch im Prompt aktiv – klicken zum Ausschalten"
                            className={base}
                          >
                            <span className="text-xs font-extrabold leading-none">?</span>
                            <X className="w-3 h-3 opacity-75" />
                          </button>
                        )}
              {showWb && (
                <button type="button" onClick={() => { setWorkbenchContextEnabled(false); try { localStorage.setItem('matrixel_workbench_context_enabled', 'false'); } catch {} window.dispatchEvent(new CustomEvent('matrixel-workbench-context-change')); }} title={t('composer.pillTurnOffTitle', { name: t('composer.pillWorkbenchActive') })} aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillWorkbenchActive') })} className={base}>
                  <Wrench className="w-3.5 h-3.5 shrink-0" /><X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
              {showThink && (
                <button type="button" onClick={() => { if (onChangeThinkingSelection) onChangeThinkingSelection('auto'); else onChangeThinkingMode('auto'); }} title={t('composer.pillTurnOffTitle', { name: t('composer.pillThinkingActive', { level: thinkLvl }) })} aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillThinkingActive', { level: thinkLvl }) })} className={base}>
                  <Brain className="w-3.5 h-3.5 shrink-0" /><X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
            </div>
          );
        })()}
        {!simpleMode && !isNoAiMode && cachePrefs.showComposerPearls && (() => {
          const timeStr = `${Math.floor(pearlStatus.remainingSec / 60)}:${String(pearlStatus.remainingSec % 60).padStart(2, '0')} min`;
          const hitStr = pearlStatus.cachedPct && pearlStatus.cachedPct > 0 ? ` · ⚡ ${pearlStatus.cachedPct}% Cache` : '';
          const tip = isCompressingMemory ? t('composer.cachePearlsCompressing') : pearlStatus.isWarm ? t('composer.cachePearlsWarm', { time: timeStr, lit: pearlStatus.litPearls, hit: hitStr }) : t('composer.cachePearlsCold', { hit: hitStr });
          return (
            <div className="contents">
      <button type="button" data-hebamme-spot="main-cmp-pearls" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsMemoryLimitPopoverOpen((v: boolean) => !v); }} title={tip} aria-label={tip} className="whitespace-nowrap absolute top-0 -translate-y-1/2 right-5 sm:right-6 z-20 inline-flex items-center gap-1 rounded-full bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-2 py-0.5 shadow-2xs transition-all hover:border-[var(--lumina-accent)]/50 active:scale-95">
              <span className="whitespace-nowrap inline-flex items-center gap-[3px]" aria-hidden="true">
                {Array.from({ length: pearlStatus.totalPearls }).map((_, idx) => {
                  const isLit = pearlStatus.isWarm && idx < pearlStatus.litPearls;
                  return (
                    <span key={idx} style={isLit || isCompressingMemory ? { backgroundColor: 'var(--lumina-accent)' } : undefined} className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isCompressingMemory ? 'animate-pulse opacity-85' : isLit ? (pearlStatus.isCoolingSoon ? 'opacity-65 animate-pulse' : 'opacity-95 shadow-[0_0_4px_var(--lumina-accent)]') : 'bg-black/15 dark:bg-white/18 opacity-55'}`} />
                  );
                })}
              </span>
              {pearlStatus.isWarm && pearlStatus.cachedPct !== undefined && pearlStatus.cachedPct > 0 && (
                <span className="whitespace-nowrap ml-0.5 text-[9.5px] font-mono font-semibold tabular-nums leading-none text-[var(--lumina-accent-text)]">⚡{pearlStatus.cachedPct}%</span>
              )}
            <span className="ml-1 text-[10px] font-bold tracking-tight whitespace-nowrap shrink-0">· {memoryBlocksLimit === 'all' ? 'Alle' : memoryBlocksLimit} ▾</span></button>
      {isMemoryLimitPopoverOpen && (
        <div
          className="absolute right-4 -top-3 -translate-y-full z-[120] w-64 rounded-2xl p-3 shadow-2xl border bg-white/95 dark:bg-zinc-900/95 text-zinc-800 dark:text-zinc-100 border-purple-300/70 dark:border-purple-500/40 backdrop-blur-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-purple-900 dark:text-purple-200">🧠 Gedächtnis-Blöcke im Prompt</span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setIsMemoryLimitPopoverOpen(false); }}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white px-1 font-bold"
            >✕</button>
          </div>
          <div className="grid grid-cols-4 gap-1.5 mb-2">
            {(['all', 30, 15, 10, 5, 2, 0] as MemoryBlocksLimit[]).map((opt) => {
              const active = memoryBlocksLimit === opt;
              return (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMemoryBlocksLimit(opt);
                    setMemoryBlocksLimitState(opt);
                  }}
                  className={
                    active
                      ? "px-2 py-1 rounded-xl text-[11px] font-bold transition-all border bg-purple-600 text-white border-purple-700 shadow-sm"
                      : "px-2 py-1 rounded-xl text-[11px] font-semibold transition-all border bg-purple-50/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-purple-200 dark:border-zinc-700 hover:bg-purple-100 dark:hover:bg-zinc-700"
                  }
                >
                  {opt === 'all' ? 'Alle' : opt}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-zinc-600 dark:text-zinc-300 mb-2.5 leading-snug">
            {memoryBlocksLimit === 'all'
              ? 'Alle komprimierten Langzeit-Blöcke werden mitgesendet.'
              : memoryBlocksLimit === 0
                ? '0 alte Blöcke (nur Stil-Profil & Kurzzeit-Fenster – maximale Token-Ersparnis).'
                : `Nur die neuesten ${memoryBlocksLimit} Gedächtnis-Blöcke werden mitgesendet.`}
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsMemoryLimitPopoverOpen(false);
              onOpenMemoryInspector?.();
            }}
            className="w-full py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 border border-purple-300 dark:border-zinc-700 bg-purple-50/60 dark:bg-zinc-800/80 text-purple-900 dark:text-purple-200 hover:bg-purple-100 dark:hover:bg-zinc-700 transition-colors"
          >
            <span>🧠 Gedächtnis-Inspektor öffnen…</span>
          </button>
        </div>
      )}
    </div>
          );
        })()}
              {attachments.some((a) => (a.mimeType || '').startsWith('image/')) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 pl-2.5 pr-32 py-1 mt-1.5 mb-1.5 rounded-xl bg-purple-500/10 border border-purple-500/25 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-purple-800 dark:text-purple-200">🖼️ Bild-Komprimierer:</span>
            {lastImgStats && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 font-bold">
                ✓ {lastImgStats}
              </span>
            )}
          </div>
          <div className="inline-flex items-center gap-1">
            {([
              { id: 'ai-optimal', label: '⚡ KI-Optimal (1600px)', tip: '90% kleinere Datei bei 100% Text-Lesbarkeit für KI' },
              { id: 'ultra-save', label: '🪶 Spar (1024px)', tip: 'Maximale Ersparnis für schnelle Übersichten' },
              { id: 'original', label: '💎 Original', tip: 'Unkomprimierte Originaldatei für nächsten Anhang' },
            ] as Array<{ id: ImageCompressionMode; label: string; tip: string }>).map((m) => {
              const active = imgCompMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.tip}
                  onClick={() => {
                    setImageCompressionMode(m.id);
                    setImgCompMode(m.id);
                  }}
                  className="px-2 py-0.5 rounded-lg font-bold transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? '#7c3aed' : 'rgba(255,255,255,0.75)',
                    color: active ? '#ffffff' : '#374151',
                    border: active ? '1px solid #6d28d9' : '1px solid rgba(124,58,237,0.25)',
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-3.5">
            {attachments.map((att) => {
              const effectiveBytes = !att.sendOriginalQuality && att.compactSizeBytes ? att.compactSizeBytes : att.sizeBytes;
              const sizeStr = formatCompactFileSize(effectiveBytes);
              const isAudio = att.mimeType.startsWith('audio/');
              const isVideo = att.mimeType.startsWith('video/');
              const isArchive = isArchiveFile(att.name, att.mimeType);

              return (
                <div
                  key={att.id}
                  className="relative group flex items-center gap-2 rounded-xl bg-[var(--lumina-surface-elevated)] border border-black/8 dark:border-white/10 p-1.5 pr-2 max-w-[260px] sm:max-w-[280px]"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-[var(--lumina-accent-soft)] flex items-center justify-center shrink-0">
                      {isAudio ? (
                        <FileAudio className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      ) : isVideo ? (
                        <FileVideo className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      ) : isArchive ? (
                        <FileArchive className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      ) : (
                        <FileText className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-medium truncate text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {att.name}
                      </span>
                      {sizeStr && (
                        <span className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums shrink-0">
                          {sizeStr}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) =>
                            prev.map((item) =>
                              item.id === att.id
                                ? { ...item, viewOnly: !item.viewOnly }
                                : item
                            )
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-tight font-medium transition-colors ${
                          att.viewOnly
                            ? 'border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/75 text-[var(--lumina-accent-soft-fg)] hover:bg-[var(--lumina-accent-soft)]'
                            : 'border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] text-[#444746] dark:text-[#C4C7C5]'
                        }`}
                        title={
                          att.viewOnly
                            ? t('composer.ui.downloadRightClickLocked')
                            : t('composer.ui.downloadSavingAllowedFor')
                        }
                      >
                        <span>
                          {att.viewOnly
                            ? t('conf.attViewOnly')
                            : t('composer.ui.free')}
                        </span>
                      </button>
                      {typeof att.compactSizeBytes === 'number' && att.compactSizeBytes > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) =>
                              prev.map((item) =>
                                item.id === att.id
                                  ? { ...item, sendOriginalQuality: !item.sendOriginalQuality }
                                  : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] leading-tight font-medium transition-colors ${
                            att.sendOriginalQuality
                              ? 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                              : 'border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] text-[#444746] dark:text-[#C4C7C5]'
                          }`}
                          title={t('composer.photoQualityHint')}
                        >
                          <span>
                            {att.sendOriginalQuality ? `💎 ${t('composer.photoOriginal')}` : `⚡ ${t('composer.photoCompact')}`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                    className="ml-0.5 rounded-full p-1 hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#C4C7C5] shrink-0"
                    aria-label={t('composer.removeAttachmentNamed', { name: att.name })}
                    title={t('composer.removeAttachmentNamed', { name: att.name })}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="relative px-4 pt-3 pb-1.5 flex items-start gap-1.5" onContextMenu={handleComposerContextMenu}>
          <textarea
            ref={textareaRef}
            rows={1}
            lang={language}
            spellCheck={true}
            autoCorrect="on"
            autoCapitalize="sentences"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onContextMenu={handleComposerContextMenu}
            placeholder={
              simpleMode
                ? t('composer.placeholderSimple')
                : isNoAiMode
                ? t('composer.placeholderNoAi')
                : (imageMode ||
                    activeModel === 'gemini-3.1-flash-lite-image' ||
                    activeModel === 'gemini-nano-banana-2.1') &&
                  isGeminiDirectModel
                ? t('composer.placeholderImage')
                : isGeminiDirectModel
                ? t('composer.placeholderGemini')
                : activeCloudMeta
                ? t('composer.placeholderCloudModel', { model: activeCloudMeta.name })
                : t('composer.placeholderLocalModel', { model: activeModel })
            }
            aria-label={t('composer.inputAria')}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none max-h-[180px] no-scrollbar"
          />
          {input.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setInput('');
                textareaRef.current?.focus();
              }}
              className="shrink-0 mt-0.5 w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:text-rose-500 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              title="Eingabefeld leeren (✕)"
              aria-label="Eingabefeld leeren"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="relative flex items-center justify-between gap-1.5 px-2.5 pb-2.5 pt-0.5 flex-nowrap">
          <div
            className={`flex-1 min-w-0 py-0.5 ${attachMenuOpen || emojiPickerOpen || webMenuOpen || thinkingMenuOpen ? 'overflow-visible' : 'overflow-x-auto no-scrollbar swipe-fade-edges'}`}
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
          >
            <div className="flex items-center gap-0.5 sm:gap-1 min-w-full w-max flex-nowrap px-1.5">
              <div className="flex items-center gap-0.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="*/*"
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="relative">
              <button data-hebamme-spot="main-cmp-attach"
                type="button"
                onClick={() => {
                  const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
                  if (isTouch) {
                    setAttachMenuOpen((prev) => !prev);
                  } else {
                    p2pSync.enterFilePickerOrBackgroundGrace(180_000, true);
                    fileInputRef.current?.click();
                  }
                }}
                className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                title={t('composer.attachFileTooltip')}
                aria-label={t('composer.attachFileTooltip')}
              >
                <Paperclip className="w-5 h-5" />
              </button>
              {attachMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAttachMenuOpen(false)} />
                  <div className="absolute bottom-12 left-0 z-50 w-64 rounded-2xl bg-white dark:bg-[#1E1F22] border border-black/15 dark:border-white/15 shadow-2xl p-2 space-y-1 text-xs">
                    <div className="flex items-center justify-between px-2 py-1 border-b border-black/10 dark:border-white/10">
                      <span className="font-bold text-gray-700 dark:text-gray-200">📎 Anhang hinzufügen</span>
                      <button
                        type="button"
                        onClick={() => setAttachMenuOpen(false)}
                        className="px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold"
                      >
                        ✕ Zurück
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        p2pSync.enterFilePickerOrBackgroundGrace(180_000, true);
                        fileInputRef.current?.click();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 font-medium text-gray-800 dark:text-gray-100 flex items-center gap-2"
                    >
                      <span>🖼️</span>
                      <span>Bild oder Datei auswählen…</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        void handlePasteFromContextMenu();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 font-medium text-gray-800 dark:text-gray-100 flex items-center gap-2"
                    >
                      <span>📋</span>
                      <span>Aus Zwischenablage einfügen</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setEmojiPickerOpen((prev) => !prev)}
                className={
                  'min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full transition-colors ' +
                  (emojiPickerOpen
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                    : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8')
                }
                title="Smileys & Emojis einfügen (😊)"
                aria-label="Smileys & Emojis einfügen"
              >
                <span className="text-[18px] leading-none select-none">😊</span>
              </button>
              {emojiPickerOpen && (
                <div className="absolute bottom-12 left-0 z-50 w-72 sm:w-80 rounded-2xl bg-white dark:bg-[#1E1F22] border border-black/15 dark:border-white/15 shadow-2xl p-2.5">
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-black/10 dark:border-white/10 px-1">
                    <span className="text-xs font-bold text-gray-700 dark:text-gray-200">😊 Smileys & Emojis</span>
                    <button
                      type="button"
                      onClick={() => setEmojiPickerOpen(false)}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Schließen"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-8 gap-1 max-h-48 overflow-y-auto p-0.5">
                    {[
                      '😊','😄','😂','🤣','🥰','😍','😘','🤗',
                      '😎','🤩','🤔','😉','🥳','😇','🙃','😴',
                      '❤️','💘','💖','💕','🌸','🌺','🌷','🌹',
                      '🦉','🐕','🐾','🦋','✨','🔥','⭐','🌈',
                      '👍','👏','🙌','🙏','💪','🎉','🎨','🚀',
                      '💡','📌','✅','☕','🍀','💎','👑','🎶'
                    ].map((emo) => (
                      <button
                        key={emo}
                        type="button"
                        onClick={() => {
                          const el = textareaRef.current;
                          if (el) {
                            const start = el.selectionStart ?? input.length;
                            const end = el.selectionEnd ?? input.length;
                            const nextVal = input.slice(0, start) + emo + input.slice(end);
                            setInput(nextVal);
                            setTimeout(() => {
                              el.focus();
                              const pos = start + emo.length;
                              el.setSelectionRange(pos, pos);
                            }, 10);
                          } else {
                            setInput((prev) => prev + emo);
                          }
                        }}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-lg hover:bg-black/8 dark:hover:bg-white/10 active:scale-90 transition"
                      >
                        {emo}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {((!simpleMode && !isNoAiMode && isGeminiDirectModel) || hebammeActiveSpot === 'main-cmp-imgmode') && (
              <button data-hebamme-spot="main-cmp-imgmode"
                type="button"
                onClick={() => setImageMode((prev) => !prev)}
                className={'min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full transition-colors ' + (imageMode ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]' : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8')}
                title={t('composer.imageModeTitle')}
                aria-label={t('composer.imageModeAria')}
                aria-pressed={imageMode}
              >
                <ImagePlus className="w-5 h-5 shrink-0" />
              </button>
            )}

            <button data-hebamme-spot="main-cmp-mic"
              type="button"
              onClick={toggleVoice}
              disabled={isTranscribing}
              className={`min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full transition-colors ${
                isListening
                  ? 'bg-rose-500/18 text-rose-600 dark:text-rose-400 ring-2 ring-rose-500/35'
                  : isTranscribing
                  ? 'text-[var(--lumina-accent-text)] opacity-80'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8'
              }`}
              title={
                isTranscribing
                  ? t('composer.voiceTranscribing')
                  : isListening
                  ? t('composer.voiceStop')
                  : t('composer.voiceStart')
              }
              aria-label={isListening ? t('composer.voiceStop') : t('composer.voiceStart')}
              aria-pressed={isListening}
            >
              {isTranscribing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isListening ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>
          </div>

              <div className="flex items-center gap-1 shrink-0 sm:ml-auto">
            {/* Schalter 0: 🔊 Antworten automatisch vorlesen (Ein-Klick-Toggle, auch in Einfach-Ansicht) */}
            {((!isNoAiMode && onToggleAutoSpeak) || hebammeActiveSpot === 'main-cmp-speak') && (
              <button
                type="button"
                data-hebamme="composer-speaker" data-hebamme-spot="main-cmp-speak"
                onClick={onToggleAutoSpeak}
                className={
                  getUnifiedSwitchClass(autoSpeak || isSpeakingAny) +
                  ' justify-center min-w-[40px]' +
                  (isSpeakingAny ? ' matrixel-conf-breathe' : '')
                }
                title={
                  autoSpeak
                    ? '🔊 Vorlesen ist EIN (Klicken zum Stummschalten)'
                    : '🔇 Antworten automatisch vorlesen einschalten'
                }
                aria-label="Antworten automatisch vorlesen umschalten"
                aria-pressed={autoSpeak}
              >
                {autoSpeak || isSpeakingAny ? (
                  <Volume2 className="w-4 h-4 shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 shrink-0 opacity-75" />
                )}
              </button>
            )}

            {!simpleMode && !isNoAiMode && (
              <button
                type="button"
                onClick={() => setManualHelpActive(!manualHelpOn)}
                className={getUnifiedSwitchClass(manualHelpOn) + ' justify-center min-w-[40px]'}
                title={
                  manualHelpOn
                    ? 'Matrixel-Handbuch im Prompt ist AKTIV (klicken zum Ausschalten)'
                    : 'Matrixel-Handbuch für gezielte App-Fragen zuschalten (?)'
                }
                aria-pressed={manualHelpOn}
              >
                <span className="text-[15px] font-bold leading-none select-none">?</span>
              </button>
            )}

            {/* Schalter 1: 📖 Archiv (Ein-Klick-Toggle) */}
            {((!simpleMode && !isNoAiMode && onToggleArchive) || hebammeActiveSpot === 'main-cmp-archive') && (
              <button data-hebamme-spot="main-cmp-archive"
                type="button"
                onClick={onToggleArchive}
                className={getUnifiedSwitchClass(allowArchiveAccess) + ' justify-center min-w-[40px]'}
                title={
                  allowArchiveAccess
                    ? t('composer.archiveOnTitle')
                    : t('composer.archiveOffTitle')
                }
                aria-label={t('composer.archiveToggleAria')}
                aria-pressed={allowArchiveAccess}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
              </button>
            )}

            {/* Schalter 2: 🌐 Web-Suche (Kombinierter Dropdown-Button mit Stufen) */}
            {((!simpleMode &&
              !isNoAiMode &&
              !imageMode &&
              activeCloudMeta?.category !== 'image' &&
              (onChangeWebSearch || onToggleWeb)) ||
              hebammeActiveSpot === 'main-cmp-web') && (
                <div ref={webMenuRef} data-hebamme-spot="main-cmp-web" className="rounded-full">
                  <button
                    type="button"
                    onClick={() => {
                      setThinkingMenuOpen(false);
                      setWebMenuOpen((prev) => !prev);
                    }}
                    className={getUnifiedSwitchClass(webEnabled)}
                    title={
                      activeCloudMeta
                        ? webEnabled
                          ? t('composer.webCloudOnTitle')
                          : t('composer.webCloudOffTitle')
                        : webEnabled
                        ? t('composer.webLocalOnTitle')
                        : t('composer.webLocalOffTitle')
                    }
                    aria-label={t('composer.webToggleAria')}
                    aria-expanded={webMenuOpen}
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <span className="text-[11px] font-medium whitespace-nowrap">
                      {(webSearchOptions.find((o) => (!webEnabled ? o.id === 'off' : o.enabled && o.depth === webSearchDepth)) ?? webSearchOptions[0]).shortLabel}
                    </span>
                    <ChevronDown className="w-3 h-3 opacity-75 shrink-0" />
                  </button>

                  {webMenuOpen && (
                    <div className="absolute right-0 bottom-full mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-xl p-1.5 z-40">
                      <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('composer.webSearchLabel')}
                      </div>
                      <div className="space-y-0.5">
                        {webSearchOptions.map((opt) => {
                          const isSelected = !webEnabled
                            ? opt.id === 'off'
                            : opt.enabled && opt.depth === webSearchDepth;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                if (onChangeWebSearch) {
                                  onChangeWebSearch(opt.enabled, opt.depth);
                                } else if (onToggleWeb && opt.enabled !== webEnabled) {
                                  onToggleWeb();
                                }
                                setWebMenuOpen(false);
                              }}
                              className={`w-full min-h-[44px] flex items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                isSelected
                                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                  : 'hover:bg-black/5 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold">{opt.label}</div>
                                <div className="text-[11px] opacity-80 leading-snug mt-0.5">
                                  {opt.description}
                                </div>
                              </div>
                              {isSelected && <Check className="w-4 h-4 shrink-0 mt-0.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

            {/* Schalter 3: 🧠 Thinking-Level */}
            {((!simpleMode &&
              !isNoAiMode &&
              activeProfile.provider === 'gemini' &&
              !imageMode &&
              activeCloudMeta?.category !== 'image' &&
              activeCloudMeta?.supportsThinking) ||
              hebammeActiveSpot === 'main-cmp-thinking') && (
                <div ref={thinkingMenuRef} data-hebamme-spot="main-cmp-thinking" className="rounded-full">
                  <button
                    type="button"
                    onClick={() => {
                      setWebMenuOpen(false);
                      setThinkingMenuOpen((prev) => !prev);
                    }}
                    className={getUnifiedSwitchClass(effectiveThinkingSelection !== 'off')}
                    title={thinkingModeOptions.find((o) => o.id === effectiveThinkingSelection)?.label ?? t('composer.thinkingSelectTitle')}
                    aria-label={t('composer.thinkingSelectTitle')}
                    aria-expanded={thinkingMenuOpen}
                  >
                    <Brain className="w-4 h-4 shrink-0" />
                    <span className="text-[11px] font-medium whitespace-nowrap">
                      {thinkingModeOptions.find((o) => o.id === effectiveThinkingSelection)?.shortLabel ?? t('composer.thinkingShortAuto')}
                    </span>
                    <ChevronDown className="w-3 h-3 opacity-75 shrink-0" />
                  </button>

                  {thinkingMenuOpen && (
                    <div className="absolute right-0 bottom-full mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-xl p-1.5 z-40">
                      <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('composer.thinkingMenuHeader')}
                      </div>
                      <div className="space-y-0.5">
                        {thinkingModeOptions.map((opt) => {
                          const isSelected = effectiveThinkingSelection === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                if (onChangeThinkingSelection) {
                                  onChangeThinkingSelection(opt.id);
                                } else {
                                  onChangeThinkingMode(
                                    opt.id === 'off' || opt.id === 'low' ? 'off_min' : opt.id
                                  );
                                }
                                setThinkingMenuOpen(false);
                              }}
                              className={`w-full min-h-[44px] flex items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                isSelected
                                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                  : 'hover:bg-black/5 dark:hover:bg-white/6 text-[#1F1F1F] dark:text-[#E3E3E3]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold">{opt.label}</div>
                                <div className="text-[11px] opacity-80 leading-snug mt-0.5">
                                  {opt.description}
                                </div>
                              </div>
                              {isSelected && <Check className="w-4 h-4 shrink-0 mt-0.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

            {((!simpleMode && !isNoAiMode && showWorkbenchSendButton) || hebammeActiveSpot === 'main-cmp-wb') && (
              <button data-hebamme-spot="main-cmp-wb"
                type="button"
                onClick={() => {
                  const next = !workbenchContextEnabled;
                  setWorkbenchContextEnabled(next);
                  try {
                    localStorage.setItem(
                      'matrixel_workbench_context_enabled',
                      next ? 'true' : 'false'
                    );
                  } catch {
                    // Ignore storage errors
                  }
                  window.dispatchEvent(new CustomEvent('matrixel-workbench-context-change'));
                }}
                className={getUnifiedSwitchClass(workbenchContextEnabled) + ' justify-center min-w-[40px]'}
                title={
                  workbenchContextEnabled
                    ? t('composer.ui.workbenchMemoryActiveIn')
                    : t('composer.ui.workbenchMemoryDisabledIn')
                }
                aria-pressed={workbenchContextEnabled}
              >
                <Wrench className="w-4 h-4 shrink-0" />
              </button>
            )}

              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 pl-0.5">
            {((showVisionButton && visionTarget) || hebammeActiveSpot === 'main-cmp-vision') && (
              <button
                data-hebamme-spot="main-cmp-vision"
                type="button"
                onClick={showVisionButton && visionTarget ? handleVisionSubmit : undefined}
                className={`relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full shadow-sm active:scale-95 transition-all ${
                  visionWarning
                    ? 'bg-rose-500/18 text-rose-600 dark:text-rose-400 border-2 border-rose-500 ring-2 ring-rose-500/40 animate-pulse'
                    : 'bg-[var(--lumina-accent-soft)] hover:bg-[var(--lumina-accent-soft-hover)] text-[var(--lumina-accent-soft-fg)] border border-[var(--lumina-accent)]/45'
                }`}
                title={visionWarning || t('composer.visionButtonOnceTitle', { model: visionTarget?.model || 'Vision-KI' })}
                aria-label={t('composer.visionButtonOnceTitle', { model: visionTarget?.model || 'Vision-KI' })}
              >
                <svg
                  viewBox="0 0 36 36"
                  className="w-6 h-6"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {/* Strichmännchen links */}
                  <circle cx="8" cy="10" r="3.5" />
                  <path d="M8 13.5 L8 23" />
                  <path d="M8 23 L4 31" />
                  <path d="M8 23 L12 31" />
                  <path d="M8 16.5 L16 15.5" />
                  {/* Staffelei rechts */}
                  <rect x="17" y="8" width="14" height="13" rx="2" />
                  <path d="M20 21 L17 31" />
                  <path d="M28 21 L31 31" />
                  {/* Sendepfeil nach oben aus/über Staffelei */}
                  <path d="M24 18 L24 3" />
                  <path d="M20 7 L24 3 L28 7" />
                </svg>
              </button>
            )}

            {showWorkbenchSendButton && (
              <button data-hebamme-spot="main-cmp-wbsend"
                type="button"
                onClick={handleWorkbenchSubmit}
                disabled={!canSendWorkbench}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-all ${
                  canSendWorkbench
                    ? 'bg-[var(--lumina-accent-soft)] hover:bg-[var(--lumina-accent-soft-hover)] text-[var(--lumina-accent-soft-fg)] border border-[var(--lumina-accent)]/45 shadow-sm active:scale-95'
                    : 'bg-black/6 dark:bg-white/6 text-[#9AA0A6] dark:text-[#5F6368] cursor-not-allowed'
                }`}
                title={t('composer.ui.sendDirectlyAsA')}
                aria-label={t('composer.ui.sendDirectlyAsA')}
              >
                <svg
                  viewBox="0 0 36 36"
                  className="w-6 h-6"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {/* Schraubenschlüssel links */}
                  <path d="M14.5 13.9 a0.85 0.85 0 0 0 0 1.19 l1.36 1.36 a0.85 0.85 0 0 0 1.19 0 l3.2 -3.2 a5.1 5.1 0 0 1 -6.75 6.75 l-5.87 5.87 a1.8 1.8 0 0 1 -2.55 -2.55 l5.87 -5.87 a5.1 5.1 0 0 1 6.75 -6.75 l-3.2 3.2 z" />
                  {/* Sende-Pfeil nach oben rechts */}
                  <path d="M27.5 27.5 L27.5 8.5" />
                  <path d="M22.5 13.5 L27.5 8.5 L32.5 13.5" />
                </svg>
              </button>
            )}

            <button data-hebamme-spot="main-cmp-send"
              type="button"
              onClick={handleSubmit}
              disabled={!canSend}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-all ${
                isGenerating
                  ? 'bg-[#1F1F1F] dark:bg-[#E3E3E3] text-white dark:text-[#131314]'
                  : canSend
                  ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] hover:opacity-90 active:scale-95'
                  : 'bg-black/6 dark:bg-white/6 text-[#9AA0A6] dark:text-[#5F6368] cursor-not-allowed'
              }`}
              title={isGenerating ? t('composer.stopAria') : t('composer.sendAria')}
              aria-label={isGenerating ? t('composer.stopAria') : t('composer.sendAria')}
            >
              {isGenerating ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <ArrowUp className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {!simpleMode && !isNoAiMode && (
        <div className="mt-1.5 flex items-center justify-center gap-2 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] px-2 text-center">
          <button
            type="button"
            onClick={onOpenSettings}
            className="hover:underline truncate max-w-full"
          >
            {activeCloudMeta
              ? `${activeCloudMeta.providerLabel ?? 'Cloud'} · ${activeCloudMeta.name}${
                  webEnabled ? ` · ${t('composer.footerWebResearch')}` : ''
                } · ${
                  allowArchiveAccess ? t('composer.archiveOnBtn') : t('composer.archiveOffBtn')
                } · ${t('composer.footerCheckAnswers')}`
              : (() => {
                  const displayLocalProfile =
                    activeProfile.name === 'Ollama (Lokal)'
                      ? t('common.ollamaLocal')
                      : activeProfile.name === 'Cloud KI'
                      ? t('common.cloudAi')
                      : activeProfile.name === 'Lokale KI'
                      ? t('common.localAi')
                      : activeProfile.name;
                  const routeLabel =
                    activeLocalRoute?.route === 'fallback'
                      ? ` · ${t('settings.engines.localFallbackBadge')}`
                      : activeLocalRoute?.route === 'primary' || activeProfile.fallbackBaseUrl?.trim()
                      ? ` · ${t('settings.engines.localHomeBadge')}`
                      : '';
                  const archivePart = ` · ${
                    allowArchiveAccess ? t('composer.archiveOnBtn') : t('composer.archiveOffBtn')
                  } · ${t('composer.footerCheckAnswers')}`;
                  return webEnabled
                    ? `${t('composer.footerLocalWeb', {
                        profile: displayLocalProfile,
                        model: activeModel,
                      })}${routeLabel}${archivePart}`
                    : `${t('composer.footerLocalOffline', {
                        profile: displayLocalProfile,
                        model: activeModel,
                      })}${routeLabel}${archivePart}`;
                })()}
          </button>
        </div>
      )}

      <ContextMenu
        menu={contextMenu}
        onClose={() => {
          spellRequestIdRef.current += 1;
          setContextMenu(null);
        }}
      />
    </div>
  );
};
