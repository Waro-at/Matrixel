import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
interface MxKontextMenuEintrag {
  id: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  trennlinieOben?: boolean;
  onClick: () => void;
}
import { defaultOsSpeicherortSpeicher } from '../../core/os/storage/OsSpeicherortSpeicher';
import { saveBlobToMatrixelHome, saveImageCrossPlatform } from '../../utils/exportFile';
import { defaultMxDateiDialog } from './MxDateiDialog';

interface GlobalMenuState {
  x: number;
  y: number;
  titel?: string;
  eintraege: MxKontextMenuEintrag[];
}

export const MxGlobalerRechtsklickSchutz: React.FC = () => {
  const [menu, setMenu] = useState<GlobalMenuState | null>(null);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const imgEl = target.closest('img') as HTMLImageElement | null;
      if (imgEl && imgEl.src) {
        e.preventDefault();
        const src = imgEl.currentSrc || imgEl.src;
        const locked = Boolean(imgEl.closest('[data-mx-ki-locked="true"]'));
        const baseName = `Matrixel-Bild-${Date.now()}.png`;
        const atelierDir = defaultOsSpeicherortSpeicher.gibOrdner('atelier');

        const eintraege: MxKontextMenuEintrag[] = [
          {
            id: 'save-default',
            label: `In ${atelierDir} speichern`,
            icon: <span>💾</span>,
            onClick: () => { void saveImageCrossPlatform(src, baseName); },
          },
          {
            id: 'save-as',
            label: 'Speichern unter… (Ordner wählen)',
            icon: <span>📂</span>,
            onClick: async () => {
              const res = await defaultMxDateiDialog.saveFile({
                title: 'Bild in Matrixel-Heimat speichern unter…',
                initialDir: atelierDir,
                defaultFileName: baseName,
              });
              if (!res) return;
              try {
                const r = await fetch(src);
                const blob = await r.blob();
                await saveBlobToMatrixelHome(blob, res.fileName, res.dir);
              } catch {}
            },
          },
        ];

        if (!locked) {
          eintraege.push({
            id: 'send-chat',
            label: 'In den aktuellen Chat legen',
            icon: <span>💬</span>,
            trennlinieOben: true,
            onClick: async () => {
              try {
                const r = await fetch(src);
                const blob = await r.blob();
                const file = new File([blob], baseName, { type: blob.type || 'image/png' });
                window.dispatchEvent(new CustomEvent('matrixel:composer-attach-file', { detail: { file } }));
              } catch {}
            },
          });
        }
        setMenu({ x: e.clientX, y: e.clientY, titel: '🖼️ Matrixel-Bild', eintraege });
        return;
      }

      const editable = target.closest('input, textarea, [contenteditable="true"]') as
        | HTMLInputElement
        | HTMLTextAreaElement
        | null;
      if (editable) {
        e.preventDefault();
        const sel = window.getSelection()?.toString() || '';
        const valSel =
          typeof (editable as HTMLInputElement).selectionStart === 'number'
            ? (editable.value || '').slice(
                (editable as HTMLInputElement).selectionStart || 0,
                (editable as HTMLInputElement).selectionEnd || 0
              )
            : sel;

        setMenu({
          x: e.clientX,
          y: e.clientY,
          eintraege: [
            {
              id: 'cut',
              label: 'Ausschneiden',
              icon: <span>✂️</span>,
              disabled: !valSel,
              onClick: async () => {
                if (valSel) await navigator.clipboard?.writeText(valSel);
                editable.focus();
                document.execCommand('cut');
              },
            },
            {
              id: 'copy',
              label: 'Kopieren',
              icon: <span>📋</span>,
              disabled: !valSel,
              onClick: async () => { if (valSel) await navigator.clipboard?.writeText(valSel); },
            },
            {
              id: 'paste',
              label: 'Einfügen',
              icon: <span>📥</span>,
              onClick: async () => {
                try {
                  const txt = await navigator.clipboard.readText();
                  if (!txt) return;
                  editable.focus();
                  if (typeof (editable as HTMLInputElement).selectionStart === 'number') {
                    const s = (editable as HTMLInputElement).selectionStart ?? editable.value.length;
                    const end = (editable as HTMLInputElement).selectionEnd ?? editable.value.length;
                    const next = editable.value.slice(0, s) + txt + editable.value.slice(end);
                    const proto =
                      editable.tagName === 'TEXTAREA'
                        ? window.HTMLTextAreaElement.prototype
                        : window.HTMLInputElement.prototype;
                    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                    setter?.call(editable, next);
                    editable.dispatchEvent(new Event('input', { bubbles: true }));
                  }
                } catch {}
              },
            },
            {
              id: 'select-all',
              label: 'Alles auswählen',
              icon: <span>🔤</span>,
              trennlinieOben: true,
              onClick: () => {
                editable.focus();
                if (typeof editable.select === 'function') editable.select();
              },
            },
          ],
        });
        return;
      }

      const selectedText = window.getSelection()?.toString()?.trim() || '';
      if (selectedText.length > 0) {
        e.preventDefault();
        setMenu({
          x: e.clientX,
          y: e.clientY,
          eintraege: [
            {
              id: 'copy-sel',
              label: 'Markierung kopieren',
              icon: <span>📋</span>,
              onClick: () => { void navigator.clipboard?.writeText(selectedText); },
            },
          ],
        });
        return;
      }

      e.preventDefault();
    };

    window.addEventListener('contextmenu', onContextMenu);
    return () => window.removeEventListener('contextmenu', onContextMenu);
  }, []);

  if (!menu) return null;
  return (
    createPortal(
      <div
        className="fixed inset-0 z-[99995]"
        onClick={() => setMenu(null)}
        onContextMenu={(e) => { e.preventDefault(); setMenu(null); }}
      >
        <div
          data-mx-modal="window"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: Math.min(menu.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 240),
            top: Math.min(menu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 220),
          }}
          className="mx-modal min-w-[215px] py-1.5 px-1.5 rounded-xl border border-[var(--lumina-border)] shadow-2xl text-xs"
        >
          {menu.titel && (
            <div className="px-2.5 py-1 text-[11px] font-bold text-[var(--lumina-text-muted)] border-b border-[var(--lumina-border)] mb-1">
              {menu.titel}
            </div>
          )}
          {menu.eintraege.map((it) => (
            <React.Fragment key={it.id}>
              {it.trennlinieOben && <div className="my-1 border-t border-[var(--lumina-border)]" />}
              <button
                type="button"
                disabled={it.disabled}
                onClick={() => { setMenu(null); it.onClick(); }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[var(--lumina-text)] hover:bg-[var(--lumina-accent-soft)] disabled:opacity-40 transition-colors cursor-pointer"
              >
                {it.icon}
                <span>{it.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>,
      document.body
    )
  );
};
