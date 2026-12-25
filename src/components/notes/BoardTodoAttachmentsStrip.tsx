import { Capacitor } from '@capacitor/core';
import { defaultMxDateiDialog } from '../../modules/fileManager/MxDateiDialog';
import React, { useRef } from 'react';
import { ImagePlus, Palette, X } from 'lucide-react';
import type { TodoImageAttachment } from '../../services/notesTodoStorage';

export interface BoardTodoAttachmentsStripProps {
  attachments?: TodoImageAttachment[];
  showUploadButton?: boolean;
  onAttachFile?: (file: File) => void;
  onOpenSketchPicker?: () => void;
  onRemoveAttachment?: (attachmentId: string) => void;
  onPreviewAttachment?: (attachment: TodoImageAttachment) => void;
}

export const BoardTodoAttachmentsStrip: React.FC<BoardTodoAttachmentsStripProps> = ({
  attachments,
  showUploadButton = false,
  onAttachFile,
  onOpenSketchPicker,
  onRemoveAttachment,
  onPreviewAttachment,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const list = attachments ?? [];
  if (list.length === 0 && !showUploadButton) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {list.map((att) => (
        <div
          key={att.id}
          className="group/att relative inline-flex items-center rounded-xl overflow-hidden border border-[var(--lumina-border)]/70 bg-[var(--lumina-surface)] shadow-xs"
        >
          <button
            type="button"
            onClick={() => onPreviewAttachment?.(att)}
            title={`${att.name} – Klicken zum Vergrößern`}
            className="block cursor-pointer"
          >
            <img
              src={att.dataUrl}
              alt={att.name}
              className="h-12 w-16 object-cover hover:opacity-90 transition-opacity"
            />
          </button>
          {onRemoveAttachment && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveAttachment(att.id);
              }}
              title="Bildanhang entfernen"
              className="absolute top-0.5 right-0.5 rounded-full bg-black/65 text-white p-0.5 opacity-0 group-hover/att:opacity-100 transition-opacity cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      ))}

      {showUploadButton && onAttachFile && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onAttachFile(f);
              e.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => {
              if (Capacitor.isNativePlatform()) {
                fileRef.current?.click();
                return;
              }
              void defaultMxDateiDialog
                .openFile({
                  title: 'Bild an Aufgabe anhängen',
                  initialDir: 'Screenshots',
                  acceptExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
                })
                .then((r) => {
                  if (r?.file) onAttachFile(r.file);
                });
            }}
            title="Screenshot oder Fehler-Bild anhängen (wird kompakt als WebP gespeichert · Tipp: Strg+V geht im Textfeld auch!)"
            className="mx-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] transition-colors cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Bild anhängen</span>
          </button>
          {onOpenSketchPicker && (
            <button
              type="button"
              onClick={onOpenSketchPicker}
              title="Fertige Zeichnung direkt aus deinen Skizzenbrett-Mappen als WebP anhängen"
              className="mx-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] transition-colors cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Skizzenbrett</span>
            </button>
          )}
        </>
      )}
    </div>
  );
};
