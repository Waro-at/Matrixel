import { extractLocalPdfText } from '../../utils/pdfTextExtractor';
import { compressImageFileForAi } from '../../utils/imageCompressor';
import type { Attachment } from '../../types/chat';
import { registerAttachmentBlob, registerCompactAttachmentBlob } from '../../services/p2pSync';

export async function compressImageViaCanvas(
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

export const MAX_ATTACHMENT_BYTES = 1024 * 1024 * 1024; // 1 GB (lossless documents & original photos)

export function base64ToCompactBlob(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr.buffer as ArrayBuffer], { type: mime });
}

export const EXTENSION_MIME_MAP: Record<string, string> = {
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

export const SUPPORTED_TEXT_EXTENSIONS = [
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

export function inferAttachmentMimeType(file: File): string {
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

export function isTextLikeAttachmentFile(file: File, mimeType: string): boolean {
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

export function formatCompactFileSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isArchiveFile(name: string, mimeType: string): boolean {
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

export function fileToAttachment(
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

export function isSupportedAttachmentFile(_file: File): boolean {
  return true;
}

export function buildClipboardFileName(mimeType: string, fallbackExt = 'png'): string {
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

export function normalizeClipboardFile(file: File): File {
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

export function hasFilesInDataTransfer(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  if (dt.types && Array.from(dt.types).includes('Files')) return true;
  if (dt.files && dt.files.length > 0) return true;
  if (dt.items) {
    return Array.from(dt.items).some((item) => item.kind === 'file');
  }
  return false;
}

export const LOCAL_CLIPBOARD_EXT_REGEX =
  /\.(jpe?g|png|webp|gif|bmp|svg|pdf|txt|md|markdown|json|csv)$/i;

export function extractLocalFilePathsFromClipboardText(rawText: string): string[] {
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

export function dataUrlToFile(dataUrl: string, fileName: string, mimeType: string): File {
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

