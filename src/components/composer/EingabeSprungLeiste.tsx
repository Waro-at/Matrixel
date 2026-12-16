import React from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';

export interface EingabeSprungLeisteProps {
  input: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onClear: () => void;
}

export const EingabeSprungLeiste: React.FC<EingabeSprungLeisteProps> = ({
  input,
  textareaRef,
  onClear,
}) => {
  if (input.length === 0) return null;

  const umbrueche = (input.match(/\n/g)?.length ?? 0) + 1;
  const geschaetzteZeilen = Math.max(umbrueche, Math.ceil(input.length / 72));
  const zeigeSprungPfeile = geschaetzteZeilen > 5;

  const springeNachOben = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(0, 0);
    el.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const springeNachUnten = () => {
    const el = textareaRef.current;
    if (!el) return;
    const len = el.value.length;
    el.focus();
    el.setSelectionRange(len, len);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  return (
    <div className="shrink-0 flex flex-col items-center gap-1 mt-0.5">
      <button
        type="button"
        data-mx-clear-prompt="true"
        onClick={onClear}
        className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:text-rose-500 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        title="Eingabefeld leeren"
        aria-label="Eingabefeld leeren"
      >
        <X className="w-4 h-4" />
      </button>

      {zeigeSprungPfeile && (
        <>
          <button
            type="button"
            onClick={springeNachOben}
            className="mx-scroll-sphere w-7 h-7 flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:text-[var(--lumina-accent-text)] shadow-xs transition-all"
            title="Zum Anfang der Eingabe springen"
            aria-label="Zum Anfang der Eingabe springen"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={springeNachUnten}
            className="mx-scroll-sphere w-7 h-7 flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:text-[var(--lumina-accent-text)] shadow-xs transition-all"
            title="Zum Ende der Eingabe springen"
            aria-label="Zum Ende der Eingabe springen"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
};
