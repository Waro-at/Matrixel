import React from 'react';

export type MxIconButtonVariant = 'ghost' | 'surface' | 'accent' | 'danger';
export type MxIconButtonSize = 'sm' | 'md' | 'lg';

export interface MxIconButtonProps {
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  icon: React.ReactNode;
  title: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  variant?: MxIconButtonVariant;
  size?: MxIconButtonSize;
  active?: boolean;
  disabled?: boolean;
  isHeaderButton?: boolean;
  badgeDot?: boolean;
  hebammeSpot?: string;
  className?: string;
}

const SIZE_CLASSES: Record<MxIconButtonSize, string> = {
  sm: 'min-h-7 min-w-7 p-1.5',
  md: 'min-h-9 min-w-9 p-2',
  lg: 'min-h-11 min-w-11 p-2.5',
};

export const MxIconButton: React.FC<MxIconButtonProps> = ({
  buttonRef,
  icon,
  title,
  onClick,
  variant = 'ghost',
  size = 'md',
  active = false,
  disabled = false,
  isHeaderButton = false,
  badgeDot = false,
  hebammeSpot,
  className = '',
}) => {
  const isDanger = variant === 'danger';
  const isAccent = !isDanger && (variant === 'accent' || active);
  const isSurface = !isDanger && !isAccent && variant === 'surface';

  const backgroundColor = isDanger
    ? 'rgba(244, 63, 94, 0.12)'
    : isAccent
    ? 'var(--lumina-accent-soft)'
    : isSurface
    ? 'var(--mx-input-bg, var(--mx-card-bg))'
    : isHeaderButton
    ? 'var(--mx-hdr-btn-bg, transparent)'
    : 'transparent';

  const color = isDanger
    ? '#f43f5e'
    : isAccent
    ? 'var(--lumina-accent-soft-fg, var(--lumina-accent-text))'
    : 'var(--mx-card-fg)';

  const borderColor = isDanger
    ? 'rgba(244, 63, 94, 0.35)'
    : isAccent
    ? 'var(--lumina-accent)'
    : isSurface
    ? 'var(--mx-card-border)'
    : 'transparent';

  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={title}
      data-hebamme-spot={hebammeSpot}
      data-mx-hdr-btn={isHeaderButton ? 'true' : undefined}
      data-active={active ? 'true' : undefined}
      style={{
        backgroundColor,
        color,
        borderColor,
        borderRadius: isHeaderButton
          ? 'var(--mx-radius-btn, 9999px)'
          : 'var(--mx-radius-btn, 12px)',
      }}
      className={`relative inline-flex items-center justify-center border shrink-0 select-none transition-all ${
        SIZE_CLASSES[size]
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:brightness-95'} ${className}`}
    >
      <span className="inline-flex items-center justify-center shrink-0">{icon}</span>
      {badgeDot && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 w-2 h-2 rounded-full pointer-events-none"
          style={{ backgroundColor: 'var(--lumina-accent)' }}
        />
      )}
    </button>
  );
};