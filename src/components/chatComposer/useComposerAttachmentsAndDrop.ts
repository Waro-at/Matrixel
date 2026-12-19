import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultFileManagerClient } from '../../modules/fileManager/fileManagerClient';
import type { ComposerTranslateFn } from './ChatComposerTypes';
import React, { useEffect, useRef } from 'react';
import type { Attachment } from '../../types/chat';
import { MAX_ATTACHMENTS } from '../../services/chatSyncUtils';
import { compressImageFileForAi } from '../../utils/imageCompressor';
import { getFirebaseAuthHeaders } from '../../firebase';
import {
  MAX_ATTACHMENT_BYTES,
  fileToAttachment,
  isSupportedAttachmentFile,
  normalizeClipboardFile,
  hasFilesInDataTransfer,
  extractLocalFilePathsFromClipboardText,
  dataUrlToFile,
} from './ChatComposerAttachmentHelper';
import { saveDraftText } from './ChatComposerSpeechAndDraftHelper';

export interface UseComposerAttachmentsAndDropParams {
  conversationId: string | null;
  isGenerating?: boolean;
  attachments: Attachment[];
  setAttachments: React.Dispatch<React.SetStateAction<Attachment[]>>;
  setFileError: React.Dispatch<React.SetStateAction<string | null>>;
  setIsDraggingOver: React.Dispatch<React.SetStateAction<boolean>>;
  setLastImgStats: React.Dispatch<React.SetStateAction<string | null>>;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  isDraggingOver: boolean;
  dragCounterRef: React.MutableRefObject<number>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  t: ComposerTranslateFn;
}

export function useComposerAttachmentsAndDrop({
  conversationId,
  isGenerating,
  attachments,
  setAttachments,
  setFileError,
  setIsDraggingOver,
  setLastImgStats,
  setInput,
  isDraggingOver,
  dragCounterRef,
  textareaRef,
  t,
}: UseComposerAttachmentsAndDropParams) {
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

    const remainingSlots = Math.max(0, MAX_ATTACHMENTS - attachments.length);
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
      setAttachments((prev) => [...prev, ...loaded].slice(0, MAX_ATTACHMENTS));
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
    // Skizzen-Roller-AutoSend Unterstuetzung
    window.addEventListener('matrixel:composer-attach-file', onExternalAttach);
    return () => {
      window.removeEventListener('matrixel:composer-insert-text', onInsertText);
      window.removeEventListener('matrixel:composer-attach-file', onExternalAttach);
    };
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

  const hasMxOrNativeFile = (dt: DataTransfer | null): boolean =>
    Boolean(dt && (hasFilesInDataTransfer(dt) || dt.types.includes(MATRIXEL_FILE_DND_MIME)));

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasMxOrNativeFile(e.dataTransfer)) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setIsDraggingOver(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasMxOrNativeFile(e.dataTransfer)) return;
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
    if (e.dataTransfer.types.includes(MATRIXEL_FILE_DND_MIME)) {
      const rawMx = e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME);
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current = 0;
      setIsDraggingOver(false);
      if (rawMx) {
        void (async () => {
          try {
            const parsed = JSON.parse(rawMx) as { relPath?: string; isDir?: boolean };
            if (!parsed?.relPath || parsed.isDir) return;
            const res = await defaultFileManagerClient.readAsBrowserFile(parsed.relPath, true);
            if (res.ok && res.file) {
              await handleFiles([res.file], { validateSupported: true });
            } else {
              setFileError(res.error || '🔒 Datei ist durch das KI-Schloss geschützt.');
            }
          } catch {}
        })();
      }
      return;
    }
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


  return {
    handleFiles,
    attachLocalFilePaths,
    handlePaste,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  };
}
