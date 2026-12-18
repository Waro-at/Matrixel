// Matrixel Native Cloud — OpenAI/OpenRouter/Mistral Content-, Reasoning- & Attachment-Extraktor
import type { Attachment } from '../../types/chat';
import { nativeFetch } from '../nativeHttp';

export function extractOpenAiContentText(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === 'string') return part;
        if (
          part &&
          typeof part === 'object' &&
          'text' in part &&
          typeof (part as { text?: unknown }).text === 'string'
        ) {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

export function extractOpenAiReasoningText(obj: Record<string, unknown> | undefined): string {
  if (!obj) return '';
  if (typeof obj.reasoning_content === 'string' && obj.reasoning_content) {
    return obj.reasoning_content;
  }
  if (typeof obj.reasoning === 'string' && obj.reasoning) {
    return obj.reasoning;
  }
  if (Array.isArray(obj.reasoning_details)) {
    return obj.reasoning_details
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const rec = item as { text?: unknown; summary?: unknown; content?: unknown };
          if (typeof rec.text === 'string') return rec.text;
          if (typeof rec.summary === 'string') return rec.summary;
          if (typeof rec.content === 'string') return rec.content;
        }
        return '';
      })
      .join('');
  }
  return '';
}

export class OpenAiStreamAttachmentExtractor {
  private readonly seenAttachmentKeys = new Set<string>();
  private readonly pendingRemoteUrls: Array<{ url: string; name?: string }> = [];
  private emittedAttachmentCount = 0;

  constructor(
    private readonly onImage?: (attachment: Attachment) => void,
    private readonly onFirstContent?: () => void
  ) {}

  getEmittedCount(): number {
    return this.emittedAttachmentCount;
  }

  private extensionForMimeType = (mimeType: string): string => {
    const clean = mimeType.toLowerCase().split(';')[0].trim();
    switch (clean) {
      case 'image/png':
        return '.png';
      case 'image/jpeg':
      case 'image/jpg':
        return '.jpg';
      case 'image/webp':
        return '.webp';
      case 'image/gif':
        return '.gif';
      case 'image/svg+xml':
        return '.svg';
      case 'application/pdf':
        return '.pdf';
      case 'audio/mpeg':
        return '.mp3';
      case 'audio/wav':
        return '.wav';
      case 'text/csv':
        return '.csv';
      case 'text/markdown':
        return '.md';
      default:
        return '.bin';
    }
  };

  emitDecodedAttachment = (
    rawMimeType: string,
    rawBase64: string,
    preferredName?: string
  ) => {
    const mimeType = rawMimeType.trim().toLowerCase() || 'application/octet-stream';
    const dataBase64 = rawBase64.replace(/\s+/g, '');
    if (!dataBase64) return;
    const dedupeKey = `${mimeType}:${dataBase64.length}:${dataBase64.slice(0, 32)}:${dataBase64.slice(-32)}`;
    if (this.seenAttachmentKeys.has(dedupeKey)) return;
    this.seenAttachmentKeys.add(dedupeKey);
    this.emittedAttachmentCount += 1;
    this.onFirstContent?.();
    const ext = this.extensionForMimeType(mimeType);
    const fallbackPrefix = mimeType.startsWith('image/') ? 'matrixel-bild' : 'matrixel-datei';
    const name =
      preferredName && preferredName.trim()
        ? preferredName.trim()
        : `${fallbackPrefix}-${this.emittedAttachmentCount}${ext}`;
    const id = `att-${Date.now()}-${this.emittedAttachmentCount}-${Math.random().toString(36).slice(2, 6)}`;
    this.onImage?.({
      id,
      name,
      mimeType,
      dataBase64,
      ...(mimeType.startsWith('image/')
        ? { previewUrl: `data:${mimeType};base64,${dataBase64}` }
        : {}),
    });
  };

  private tryEmitDataUrl = (rawUrl: unknown, preferredName?: string) => {
    if (typeof rawUrl !== 'string') return;
    const trimmed = rawUrl.trim();
    const match = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i.exec(trimmed);
    if (match) {
      this.emitDecodedAttachment(match[1], match[2], preferredName);
      return;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      if (!this.pendingRemoteUrls.some((item) => item.url === trimmed)) {
        this.pendingRemoteUrls.push({ url: trimmed, name: preferredName });
      }
    }
  };

  extractAndEmitAttachments = (obj: Record<string, unknown> | undefined) => {
    if (!obj) return;

    if (Array.isArray(obj.images)) {
      for (const imgEntry of obj.images) {
        if (typeof imgEntry === 'string') {
          this.tryEmitDataUrl(imgEntry);
        } else if (imgEntry && typeof imgEntry === 'object') {
          const rec = imgEntry as Record<string, unknown>;
          const imgUrlObj = rec.image_url as Record<string, unknown> | string | undefined;
          const urlCandidate =
            typeof imgUrlObj === 'string'
              ? imgUrlObj
              : imgUrlObj && typeof imgUrlObj === 'object'
              ? imgUrlObj.url
              : rec.url;
          this.tryEmitDataUrl(urlCandidate, typeof rec.name === 'string' ? rec.name : undefined);
        }
      }
    }

    if (obj.audio && typeof obj.audio === 'object') {
      const audioRec = obj.audio as Record<string, unknown>;
      if (typeof audioRec.data === 'string' && audioRec.data.trim()) {
        const trimmedAudio = audioRec.data.trim();
        if (/^data:/i.test(trimmedAudio)) {
          this.tryEmitDataUrl(trimmedAudio);
        } else {
          this.emitDecodedAttachment('audio/wav', trimmedAudio);
        }
      }
    }

    if (Array.isArray(obj.content)) {
      for (const part of obj.content) {
        if (!part || typeof part !== 'object') continue;
        const rec = part as Record<string, unknown>;
        const partType = typeof rec.type === 'string' ? rec.type.toLowerCase() : '';
        if (partType === 'image_url' || rec.image_url !== undefined) {
          const imgUrlObj = rec.image_url as Record<string, unknown> | string | undefined;
          const urlCandidate =
            typeof imgUrlObj === 'string'
              ? imgUrlObj
              : imgUrlObj && typeof imgUrlObj === 'object'
              ? imgUrlObj.url
              : rec.url;
          this.tryEmitDataUrl(urlCandidate);
        } else if (partType === 'file' || rec.file !== undefined) {
          const fileRec = (rec.file && typeof rec.file === 'object'
            ? rec.file
            : rec) as Record<string, unknown>;
          const fileName =
            typeof fileRec.filename === 'string'
              ? fileRec.filename
              : typeof fileRec.name === 'string'
              ? fileRec.name
              : undefined;
          const fileData =
            typeof fileRec.file_data === 'string'
              ? fileRec.file_data
              : typeof fileRec.data === 'string'
              ? fileRec.data
              : typeof fileRec.url === 'string'
              ? fileRec.url
              : undefined;
          if (fileData) {
            if (/^data:/i.test(fileData.trim())) {
              this.tryEmitDataUrl(fileData, fileName);
            } else {
              const mime =
                typeof fileRec.mime_type === 'string'
                  ? fileRec.mime_type
                  : typeof fileRec.mimeType === 'string'
                  ? fileRec.mimeType
                  : 'application/octet-stream';
              this.emitDecodedAttachment(mime, fileData, fileName);
            }
          }
        } else if (
          partType === 'inline_data' ||
          rec.inline_data !== undefined ||
          rec.inlineData !== undefined
        ) {
          const inlineRec = (
            rec.inline_data && typeof rec.inline_data === 'object'
              ? rec.inline_data
              : rec.inlineData && typeof rec.inlineData === 'object'
              ? rec.inlineData
              : rec
          ) as Record<string, unknown>;
          if (typeof inlineRec.data === 'string' && inlineRec.data.trim()) {
            const trimmedInline = inlineRec.data.trim();
            if (/^data:/i.test(trimmedInline)) {
              this.tryEmitDataUrl(trimmedInline);
            } else {
              const mime =
                typeof inlineRec.mime_type === 'string'
                  ? inlineRec.mime_type
                  : typeof inlineRec.mimeType === 'string'
                  ? inlineRec.mimeType
                  : 'application/octet-stream';
              this.emitDecodedAttachment(mime, trimmedInline);
            }
          }
        }
      }
    }
  };

  async downloadPendingRemoteUrls(signal: AbortSignal): Promise<void> {
    if (this.pendingRemoteUrls.length === 0 || signal.aborted) return;
    for (const remote of this.pendingRemoteUrls) {
      try {
        const imgRes = await nativeFetch(remote.url, { method: 'GET', signal });
        if (!imgRes.ok) continue;
        const mime =
          (imgRes.headers.get('content-type') || 'image/png').split(';')[0].trim() || 'image/png';
        const arrayBuf = await imgRes.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        this.emitDecodedAttachment(mime, btoa(binary), remote.name);
      } catch {
        // Ignore single remote image download failure
      }
    }
  }
}
