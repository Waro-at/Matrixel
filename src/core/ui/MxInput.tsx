import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';

export interface MxInputProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  withSearchIcon?: boolean;
  clearable?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}

export const MxInput: React.FC<MxInputProps> = ({
  value,
  onChange,
  placeholder,
  withSearchIcon = false,
  clearable = true,
  autoFocus = false,
  disabled = false,
  className = '',
  onKeyDown,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
      className={`flex items-center gap-2 w-full rounded-xl border px-2.5 py-1.5 transition-colors focus-within:border-[var(--lumina-accent)] ${className}`}
      style={{
        backgroundColor: 'var(--mx-input-bg, var(--mx-surface-bg, var(--mx-card-bg)))',
        color: 'var(--mx-input-fg, var(--mx-card-fg))',
        borderColor: 'var(--mx-input-border, var(--mx-card-border))',
      }}
    >
      {withSearchIcon && (
        <Search className="w-3.5 h-3.5 opacity-60 shrink-0 pointer-events-none" />
      )}
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete="off"
        placeholder={placeholder}
        onKeyDown={onKeyDown}
        onChange={(e) => onChange(e.target.value)}
        style={{
          backgroundColor: 'transparent',
          color: 'inherit',
          border: 'none',
          boxShadow: 'none',
        }}
        className="w-full min-w-0 text-xs outline-none p-0 m-0"
      />
      {clearable && value.length > 0 && !disabled && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label="Eingabe leeren"
          title="Eingabe leeren"
          className="p-0.5 rounded-md opacity-65 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
