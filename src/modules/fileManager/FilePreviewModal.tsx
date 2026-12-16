import React, { useState } from 'react';
import { Check, Lock, MessageSquarePlus, Trash2, Unlock, X } from 'lucide-react';
import {
  formatHumanBytes,
  type HumanFilePreviewPayload,
} from './fileManagerClient';

export interface FilePreviewModalProps {
  preview: HumanFilePreviewPayload;
  onClose: () => void;
  onSaveText: (relPath: string, content: string) => Promise<void>;
  onSendToChat: (relPath: string) => Promise<void>;
  onMoveToTrash: (relPath: string) => Promise<void>;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  preview,
  onClose,
  onSaveText,
  onSendToChat,
  onMoveToTrash,
}) => {
  const [draft, setDraft] = useState(preview.textContent ?? '');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const isLocked = preview.aiAccess === 'locked';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-3xl bg-[color-mix(in_srgb,var(--lumina-surface,#ffffff)_94%,transparent)] backdrop-blur-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#1F1F1F] dark:text-white truncate">
                {preview.name}
              </span>
              {isLocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/55 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300 shrink-0">
                  <Lock className="w-3 h-3" />
                  🔒 KI-Gesperrt (Nur deine Augen)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 shrink-0">
                  <Unlock className="w-3 h-3" />
                  KI erlaubt
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
              ~/Matrixel-Heimat/{preview.relPath} · {formatHumanBytes(preview.sizeBytes)}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/8 dark:hover:bg-white/10 text-[#475569] dark:text-[#CBD5E1]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {preview.kind === 'image' && preview.dataUrl ? (
            <div className="flex items-center justify-center rounded-2xl bg-black/15 p-3">
              <img
                src={preview.dataUrl}
                alt={preview.name}
                className="max-h-[55vh] rounded-xl object-contain"
              />
            </div>
          ) : preview.kind === 'text' ? (
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={14}
              className="w-full rounded-2xl border border-black/10 dark:border-white/12 bg-white/80 dark:bg-black/35 p-4 text-xs sm:text-sm font-mono text-[#1F1F1F] dark:text-[#F1F5F9] outline-none focus:border-[var(--lumina-accent)]"
            />
          ) : (
            <div className="py-10 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              Binärdatei ({formatHumanBytes(preview.sizeBytes)}) – bereit in deinem Heimatordner.
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-black/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void onMoveToTrash(preview.relPath)}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>In Papierkorb</span>
          </button>

          <div className="flex items-center gap-2">
            {!isLocked && (
              <button
                type="button"
                onClick={() => void onSendToChat(preview.relPath)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/50 px-3.5 py-1.5 text-xs font-semibold text-[var(--lumina-accent-text,var(--lumina-accent))] hover:opacity-90"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savedToast ? 'Gespeichert!' : 'Speichern'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
