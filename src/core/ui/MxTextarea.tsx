import React, { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

export interface MxTextareaProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  autoResize?: boolean;
  clearable?: boolean;
  monospace?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  hebammeSpot?: string;
  ariaLabel?: string;
  className?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
}

export const MxTextarea: React.FC<MxTextareaProps> = ({
  value,
  onChange,
  placeholder,
  rows = 3,
  autoResize = false,
  clearable = true,
  monospace = false,
  disabled = false,
  autoFocus = false,
  hebammeSpot,
  ariaLabel,
  className = '',
  onKeyDown,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!autoResize) {
      el.style.height = '';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, autoResize]);

  const showClear = clearable && value.length > 0 && !disabled;

  return (
    <div
      data-hebamme-spot={hebammeSpot}
      className={`relative flex items-start gap-1.5 w-full border px-2.5 py-2 transition-colors focus-within:border-[var(--lumina-accent)] ${
        disabled ? 'opacity-55 cursor-not-allowed' : ''
      } ${className}`}
      style={{
        backgroundColor:
          'var(--mx-input-bg, var(--mx-surface-bg, var(--mx-card-bg)))',
        color: 'var(--mx-input-fg, var(--mx-card-fg))',
        borderColor: 'var(--mx-input-border, var(--mx-card-border))',
        borderRadius: 'min(14px, var(--mx-radius-card, 14px))',
      }}
    >
      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        onKeyDown={onKeyDown}
        onChange={(e) => onChange(e.target.value)}
        style={{
          backgroundColor: 'transparent',
          color: 'inherit',
          border: 'none',
          boxShadow: 'none',
          ...(autoResize
            ? { maxHeight: 'var(--mx-textarea-max-h, 22rem)' }
            : {}),
        }}
        className={`w-full min-w-0 text-xs leading-relaxed outline-none p-0 m-0 ${
          monospace ? 'font-mono' : ''
        } ${autoResize ? 'resize-none overflow-y-auto' : 'resize-y'}`}
      />
      {showClear && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            textareaRef.current?.focus();
          }}
          aria-label="Eingabe leeren"
          title="Eingabe leeren"
          className="p-0.5 rounded-md opacity-65 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};