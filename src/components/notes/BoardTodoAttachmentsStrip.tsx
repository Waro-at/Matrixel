import { Capacitor } from '@capacitor/core';
import { defaultMxDateiDialog } from '../../modules/fileManager/MxDateiDialog';
import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, Palette, Trash2, X } from 'lucide-react';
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
  const [armedRemoveId, setArmedRemoveId] = useState<string | null>(null);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);

  useEffect(() => {
    if (!armedRemoveId) return;
    const timer = window.setTimeout(() => setArmedRemoveId(null), 3500);
    return () => window.clearTimeout(timer);
  }, [armedRemoveId]);

  useEffect(() => {
    if (!clipboardHint) return;
    const timer = window.setTimeout(() => setClipboardHint(null), 2600);
    return () => window.clearTimeout(timer);
  }, [clipboardHint]);

  const list = attachments ?? [];
  if (list.length === 0 && !showUploadButton) return null;

  const isTouchDevice =
    typeof window !== 'undefined' &&
    (Capacitor.isNativePlatform() || Boolean(window.matchMedia?.('(pointer: coarse)').matches));

  const handlePasteFromClipboard = async () => {
    if (!onAttachFile) return;
    try {
      if (!navigator.clipboard?.read) {
        setClipboardHint('Kein Bildzugriff');
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          const file = new File([blob], `zwischenablage-${Date.now()}.${ext}`, { type: imgType });
          onAttachFile(file);
          setClipboardHint(null);
          return;
        }
      }
      setClipboardHint('Kein Bild kopiert');
    } catch {
      setClipboardHint('Browser blockiert');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {list.map((att) => {
        const isArmed = armedRemoveId === att.id;
        return (
          <div
            key={att.id}
            className="group/att relative inline-flex items-center rounded-xl overflow-hidden border border-[var(--lumina-border)]/70 bg-[var(--lumina-surface)] shadow-xs"
          >
            <button
              type="button"
              onClick={() => {
                if (isArmed) {
                  setArmedRemoveId(null);
                  return;
                }
                onPreviewAttachment?.(att);
              }}
              title={`${att.name} – Antippen zum Vergrößern`}
              className="block cursor-pointer"
            >
              <img
                src={att.dataUrl}
                alt={att.name}
                className="h-12 w-16 object-cover hover:opacity-90 transition-opacity"
              />
            </button>
            {onRemoveAttachment && (
              isArmed ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setArmedRemoveId(null);
                    onRemoveAttachment(att.id);
                  }}
                  title="Erneut tippen zum endgültigen Entfernen"
                  className="absolute inset-x-0.5 top-0.5 rounded-lg bg-rose-600/95 text-white px-1.5 py-0.5 text-[10px] font-bold inline-flex items-center justify-center gap-0.5 shadow-md cursor-pointer"
                >
                  <Trash2 className="w-2.5 h-2.5 shrink-0" />
                  <span>Löschen?</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setArmedRemoveId(att.id);
                  }}
                  title="Bildanhang entfernen (2-Stufen-Schutz)"
                  aria-label="Bildanhang entfernen"
                  className="absolute top-0.5 right-0.5 rounded-full bg-black/70 text-white p-1 opacity-90 sm:opacity-0 sm:group-hover/att:opacity-100 [@media(hover:none)]:opacity-95 transition-opacity cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )
            )}
          </div>
        );
      })}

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
              if (isTouchDevice) {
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
            title="Screenshot oder Bild anhängen (wird kompakt als WebP gespeichert)"
            className="mx-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] transition-colors cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Bild anhängen</span>
          </button>
          {typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.read) && (
            <button
              type="button"
              onClick={() => void handlePasteFromClipboard()}
              title="Kopiertes Bild oder Screenshot direkt aus der Zwischenablage einfügen"
              className="mx-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] transition-colors cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>{clipboardHint || 'Einfügen'}</span>
            </button>
          )}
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
