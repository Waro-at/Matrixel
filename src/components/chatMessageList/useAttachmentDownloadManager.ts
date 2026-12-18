import { useEffect, useRef, useState } from 'react';
import type { ChatAttachment } from '../../types/chat';
import {
  DOWNLOAD_SERVER_STORAGE_KEY,
  extractAttachmentRawUrl,
  getAttachmentImageUrl,
  isImageAttachmentFile,
  isMobileOrTouchDevice,
  isNativeCapacitorApp,
  normalizeHttpBaseUrl,
  resolveAttachmentToBlob,
  triggerAnchorDownload,
  uploadToDownloadBridge,
} from './ChatAttachmentMediaHelper';
import {
  exportFileCrossPlatform,
  saveAttachmentBlobOnAndroidNative,
  saveBlobToMatrixelHome,
  saveImageCrossPlatform,
} from '../../utils/exportFile';
import { ct } from '../../i18n/translations';
import type { TranslationKey } from '../../i18n/translations';

export interface SaveModalState {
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
}

interface UseAttachmentDownloadManagerParams {
  language: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  onCloseLightbox: () => void;
}

export function useAttachmentDownloadManager({
  language,
  t,
  onCloseLightbox,
}: UseAttachmentDownloadManagerParams) {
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
    onCloseLightbox();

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


  return {
    saveModal,
    setSaveModal,
    customDownloadServer,
    setCustomDownloadServer,
    showServerConfigInput,
    setShowServerConfigInput,
    isPrintingAttachment,
    galleryToast,
    closeSaveModal,
    showGallerySavedToast,
    openSaveAttachmentModal,
    handleDirectDownloadFromModal,
    handleNativeShareFromModal,
    handlePrintFromModal,
    handleDownloadAttachment,
  };
}
