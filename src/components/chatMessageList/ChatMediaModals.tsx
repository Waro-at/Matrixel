import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type { ChatAttachment } from '../../types/chat';
import type { SaveModalState } from './useAttachmentDownloadManager';
import {
  DOWNLOAD_SERVER_STORAGE_KEY,
  formatAttachmentBytes,
  isImageAttachmentFile,
  isNativeCapacitorApp,
  isPrintablePreviewFile,
  normalizeHttpBaseUrl,
} from './ChatAttachmentMediaHelper';
import { ct, type TranslationKey } from '../../i18n/translations';

export interface LightboxImageState {
  src: string;
  alt?: string;
  viewOnly?: boolean;
  att?: ChatAttachment;
}

interface ChatMediaModalsProps {
  language: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  lightboxImage: LightboxImageState | null;
  setLightboxImage: (img: LightboxImageState | null) => void;
  lightboxError: boolean;
  setLightboxError: (val: boolean) => void;
  saveModal: SaveModalState | null;
  customDownloadServer: string;
  setCustomDownloadServer: (val: string) => void;
  showServerConfigInput: boolean;
  setShowServerConfigInput: React.Dispatch<React.SetStateAction<boolean>>;
  isPrintingAttachment: boolean;
  galleryToast: string | null;
  closeSaveModal: () => void;
  handleDownloadAttachment: (att: ChatAttachment) => Promise<void>;
  handleDirectDownloadFromModal: () => Promise<void>;
  handleNativeShareFromModal: () => Promise<void>;
  handlePrintFromModal: () => void;
  buildImageFallbackAttachment: (src: string, filename?: string) => ChatAttachment;
}

export const ChatMediaModals: React.FC<ChatMediaModalsProps> = ({
  language,
  t,
  lightboxImage,
  setLightboxImage,
  lightboxError,
  setLightboxError,
  saveModal,
  customDownloadServer,
  setCustomDownloadServer,
  showServerConfigInput,
  setShowServerConfigInput,
  isPrintingAttachment,
  galleryToast,
  closeSaveModal,
  handleDownloadAttachment,
  handleDirectDownloadFromModal,
  handleNativeShareFromModal,
  handlePrintFromModal,
  buildImageFallbackAttachment,
}) => {
  return (
    <>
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
