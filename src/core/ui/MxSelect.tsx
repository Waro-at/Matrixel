import React, { useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { MxPillButton } from './MxPillButton';
import { MxPortalPopover } from './MxPortalPopover';
import { MxInput } from './MxInput';

export interface MxSelectOption {
  value: string;
  label: string;
  shortLabel?: string;
  subtitle?: string;
  icon?: React.ReactNode;
}

export interface MxSelectProps {
  value: string;
  onChange: (nextValue: string) => void;
  options: MxSelectOption[];
  placeholder?: string;
  leadingIcon?: React.ReactNode;
  compact?: boolean;
  width?: number | 'auto' | 'anchor';
  align?: 'left' | 'right';
  disabled?: boolean;
  className?: string;
  searchableThreshold?: number;
  headerLabel?: string;
  activeState?: boolean;
  triggerTooltip?: string;
}

export const MxSelect: React.FC<MxSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Auswählen…',
  leadingIcon,
  compact = true,
  width = 'auto',
  align = 'left',
  disabled = false,
  className = '',
  searchableThreshold = 8,
  headerLabel,
  activeState,
  triggerTooltip,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const selectedOpt = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q))
    );
  }, [options, query]);

  const showSearch = options.length >= searchableThreshold;

  return (
    <div className={`min-w-0 ${className}`}>
      <MxPillButton
        buttonRef={btnRef}
        fullWidth
        compact={compact}
        active={open || Boolean(activeState)}
        disabled={disabled}
        leadingIcon={selectedOpt?.icon ?? leadingIcon}
        title={selectedOpt ? (selectedOpt.shortLabel ?? selectedOpt.label) : placeholder}
        titleTooltip={triggerTooltip}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev);
            setQuery('');
          }
        }}
      />

      <MxPortalPopover
        isOpen={open}
        onClose={() => setOpen(false)}
        anchorRef={btnRef}
        width={width}
        align={align}
      >
        <div className="space-y-1.5 flex flex-col min-h-0 text-xs select-none">
          {headerLabel && (
            <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium opacity-70">
              {headerLabel}
            </div>
          )}
          {showSearch && (
            <MxInput
              value={query}
              onChange={setQuery}
              placeholder="Suchen…"
              withSearchIcon
              autoFocus={typeof window !== 'undefined' ? !window.matchMedia?.('(pointer: coarse)').matches : true}
            />
          )}
          <div
            className="overflow-y-auto space-y-0.5 pr-0.5"
            style={{ maxHeight: 'var(--mx-select-list-max-h, 18rem)' }}
          >
            {filtered.map((opt) => {
              const isSel = opt.value === value && opt.value !== '';
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isSel
                      ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))] font-semibold'
                      : 'hover:bg-black/6 dark:hover:bg-white/8'
                  }`}
                  style={!isSel ? { color: 'var(--mx-card-fg)' } : undefined}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                    <div className="min-w-0">
                      <div className={`truncate ${opt.subtitle ? 'font-medium' : ''}`}>
                        {opt.label}
                      </div>
                      {opt.subtitle && (
                        <div className="text-[11px] opacity-75 leading-snug mt-0.5 whitespace-normal max-w-[18rem]">
                          {opt.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </MxPortalPopover>
    </div>
  );
};
