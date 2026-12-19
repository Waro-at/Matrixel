import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  MessageSquarePlus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  defaultFileManagerClient,
  formatHumanBytes,
  type HumanFilePreviewPayload,
} from './fileManagerClient';

export interface FilePreviewModalProps {
  preview: HumanFilePreviewPayload;
  hasPrev?: boolean;
  hasNext?: boolean;
  onStepSibling?: (delta: -1 | 1) => void;
  onClose: () => void;
  onSaveText: (relPath: string, content: string) => Promise<void>;
  onSendToChat: (relPath: string) => Promise<void>;
  onMoveToTrash: (relPath: string) => Promise<void>;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  preview,
  hasPrev = false,
  hasNext = false,
  onStepSibling,
  onClose,
  onSaveText,
  onSendToChat,
  onMoveToTrash,
}) => {
  const [draft, setDraft] = useState(preview.textContent ?? '');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDraft(preview.textContent ?? '');
  }, [preview.relPath, preview.textContent]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev && onStepSibling) {
        e.preventDefault();
        onStepSibling(-1);
      } else if (e.key === 'ArrowRight' && hasNext && onStepSibling) {
        e.preventDefault();
        onStepSibling(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, hasPrev, hasNext, onStepSibling]);

  const isLocked = preview.aiAccess === 'locked';
  const lower = preview.name.toLowerCase();
  const streamUrl = defaultFileManagerClient.getStreamUrl(preview.relPath);
  const isPdf = lower.endsWith('.pdf');
  const isVideo = /\.(mp4|webm|mov|mkv|m4v|ogv)$/i.test(lower);
  const isAudio = /\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i.test(lower);

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[10060] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div className="mx-ui-modal w-full max-w-3xl max-h-[88vh] flex flex-col rounded-3xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--mx-divider-color,rgba(128,128,128,0.2))] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold truncate">{preview.name}</span>
              {isLocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/55 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                  <Lock className="w-3 h-3" />
                  🔒 KI-Gesperrt
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                  <Unlock className="w-3 h-3" />
                  KI erlaubt
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono mx-ui-muted truncate mt-0.5">
              ~/Matrixel-Heimat/{preview.relPath} · {formatHumanBytes(preview.sizeBytes)} · QuickLook (Leertaste / ◀ ▶)
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onStepSibling && (
              <>
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={() => onStepSibling(-1)}
                  title="Vorherige Datei (◀)"
                  className="mx-ui-btn w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() => onStepSibling(1)}
                  title="Nächste Datei (▶)"
                  className="mx-ui-btn w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="mx-ui-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {preview.kind === 'image' && preview.dataUrl ? (
            <div className="flex items-center justify-center rounded-2xl bg-black/15 p-3">
              <img
                src={preview.dataUrl}
                alt={preview.name}
                className="max-h-[60vh] rounded-xl object-contain"
              />
            </div>
          ) : preview.kind === 'text' ? (
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={15}
              className="mx-ui-input w-full rounded-2xl p-4 text-xs sm:text-sm font-mono outline-none"
            />
          ) : isPdf ? (
            <iframe
              src={streamUrl}
              title={preview.name}
              className="w-full h-[60vh] rounded-2xl border border-[var(--mx-divider-color)] bg-white"
            />
          ) : isVideo ? (
            <video
              src={streamUrl}
              controls
              autoPlay
              className="w-full max-h-[60vh] rounded-2xl bg-black"
            />
          ) : isAudio ? (
            <div className="py-10 flex flex-col items-center gap-3">
              <div className="text-3xl">🎵</div>
              <audio src={streamUrl} controls autoPlay className="w-full max-w-md" />
            </div>
          ) : (
            <div className="py-10 text-center text-xs mx-ui-muted">
              Binärdatei ({formatHumanBytes(preview.sizeBytes)}) – bereit in deinem Heimatordner.
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[var(--mx-divider-color,rgba(128,128,128,0.2))] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void onMoveToTrash(preview.relPath)}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/12 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>In Papierkorb</span>
          </button>

          <div className="flex items-center gap-2">
            {!isLocked && (
              <button
                type="button"
                onClick={() => void onSendToChat(preview.relPath)}
                className="mx-ui-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                <span>In den Chat legen</span>
              </button>
            )}

            {preview.kind === 'text' && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  await onSaveText(preview.relPath, draft);
                  setSaving(false);
                  setSavedToast(true);
                  window.setTimeout(() => setSavedToast(false), 1600);
                }}
                className="mx-ui-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savedToast ? 'Gespeichert!' : 'Speichern'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
