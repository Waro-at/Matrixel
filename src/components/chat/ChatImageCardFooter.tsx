import React from 'react';
import { Download, Pencil } from 'lucide-react';
import { EaselIcon } from '../EaselIcon';

export interface ChatImageCardFooterProps {
  fileName: string;
  isViewOnly: boolean;
  viewOnlyLabel: string;
  canDownload: boolean;
  whiteboardLabel: string;
  whiteboardTitle: string;
  easelLabel: string;
  easelTitle: string;
  saveLabel: string;
  saveTitle: string;
  onSendToWhiteboard: (ev: React.MouseEvent<HTMLButtonElement>) => void;
  onSendToEasel: (ev: React.MouseEvent<HTMLButtonElement>) => void;
  onSave: (ev: React.MouseEvent<HTMLButtonElement>) => void;
}

export const ChatImageCardFooter: React.FC<ChatImageCardFooterProps> = ({
  fileName,
  isViewOnly,
  viewOnlyLabel,
  canDownload,
  whiteboardLabel,
  whiteboardTitle,
  easelLabel,
  easelTitle,
  saveLabel,
  saveTitle,
  onSendToWhiteboard,
  onSendToEasel,
  onSave,
}) => {
  const cleanSaveLabel = saveLabel.replace(/^⬇️\s*/, '');

  return (
    <div className="px-2.5 py-2 border-t border-black/8 dark:border-white/10 bg-[var(--mx-card-bg,var(--lumina-surface))] flex flex-wrap items-center justify-between gap-2">
      <span
        className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] opacity-80 truncate max-w-[150px]"
        title={fileName}
      >
        {fileName}
      </span>

      {isViewOnly ? (
        <span className="inline-flex items-center gap-1 rounded-lg border border-black/8 dark:border-white/10 bg-[var(--lumina-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] select-none shrink-0">
          {viewOnlyLabel}
        </span>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-1.5 ml-auto">
          <button
            type="button"
            onClick={onSendToWhiteboard}
            title={whiteboardTitle}
            className="mx-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[var(--lumina-surface-hover)] transition-colors cursor-pointer shrink-0"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
            <span>{whiteboardLabel}</span>
          </button>

          <button
            type="button"
            onClick={onSendToEasel}
            title={easelTitle}
            className="mx-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[var(--lumina-surface-hover)] transition-colors cursor-pointer shrink-0"
          >
            <EaselIcon className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
            <span>{easelLabel}</span>
          </button>

          {canDownload && (
            <button
              type="button"
              onClick={onSave}
              title={saveTitle}
              className="mx-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[var(--lumina-surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
              <span>{cleanSaveLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};