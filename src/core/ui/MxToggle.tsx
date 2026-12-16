import React from 'react';
import { Check } from 'lucide-react';

export interface MxToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  variant?: 'switch' | 'checkbox';
  compact?: boolean;
  disabled?: boolean;
  leadingIcon?: React.ReactNode;
  hebammeSpot?: string;
  ariaLabel?: string;
  className?: string;
}

export const MxToggle: React.FC<MxToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  variant = 'switch',
  compact = false,
  disabled = false,
  leadingIcon,
  hebammeSpot,
  ariaLabel,
  className = '',
}) => {
  const hasContent = Boolean(label || description);

  const indicator =
    variant === 'checkbox' ? (
      <span
        aria-hidden="true"
        className="w-4.5 h-4.5 inline-flex items-center justify-center border shrink-0 transition-colors"
        style={{
          borderRadius: 'var(--mx-radius-sm, 6px)',
          backgroundColor: checked
            ? 'var(--lumina-accent)'
            : 'var(--mx-input-bg, var(--mx-card-bg))',
          borderColor: checked
            ? 'var(--lumina-accent)'
            : 'var(--mx-card-border)',
          color: checked
            ? 'var(--lumina-accent-fg, #ffffff)'
            : 'transparent',
        }}
      >
        {checked && <Check className="w-3 h-3" />}
      </span>
    ) : (
      <span
        aria-hidden="true"
        className={`${
          compact ? 'w-8 h-4.5' : 'w-9 h-5'
        } relative inline-flex items-center rounded-full border shrink-0 transition-colors p-0.5`}
        style={{
          backgroundColor: checked
            ? 'var(--lumina-accent)'
            : 'var(--mx-input-bg, var(--mx-card-bg))',
          borderColor: checked
            ? 'var(--lumina-accent)'
            : 'var(--mx-card-border)',
        }}
      >
        <span
          className={`${
            compact ? 'w-3 h-3' : 'w-3.5 h-3.5'
          } rounded-full transition-transform duration-150 ${
            checked ? (compact ? 'translate-x-3.5' : 'translate-x-4') : 'translate-x-0'
          }`}
          style={{
            backgroundColor: checked
              ? 'var(--lumina-accent-fg, #ffffff)'
              : 'var(--mx-card-fg)',
            opacity: checked ? 1 : 0.75,
          }}
        />
      </span>
    );

  return (
    <button
      type="button"
      role={variant === 'checkbox' ? 'checkbox' : 'switch'}
      aria-checked={checked}
      aria-label={ariaLabel || label || 'Umschalter'}
      disabled={disabled}
      data-hebamme-spot={hebammeSpot}
      data-active={checked ? 'true' : undefined}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      style={hasContent ? { color: 'var(--mx-card-fg)' } : undefined}
      className={`${
        hasContent
          ? `w-full flex items-center justify-between gap-3 text-left select-none ${
              compact ? 'py-1' : 'py-1.5'
            }`
          : 'inline-flex items-center justify-center select-none'
      } ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lumina-accent)] rounded-lg ${className}`}
    >
      {hasContent ? (
        <>
          <span className="flex items-start gap-2.5 min-w-0">
            {leadingIcon && (
              <span className="shrink-0 mt-0.5 opacity-80">{leadingIcon}</span>
            )}
            <span className="flex flex-col min-w-0">
              {label && (
                <span className="text-xs font-semibold leading-snug truncate">
                  {label}
                </span>
              )}
              {description && (
                <span className="text-[11px] opacity-70 leading-snug mt-0.5">
                  {description}
                </span>
              )}
            </span>
          </span>
          {indicator}
        </>
      ) : (
        indicator
      )}
    </button>
  );
};