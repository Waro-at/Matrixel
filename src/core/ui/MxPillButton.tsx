import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface MxPillButtonProps {
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  title: string;
  subtitle?: string;
  leadingIcon?: React.ReactNode;
  trailingBadge?: React.ReactNode;
  avatarSrc?: string;
  avatarAlt?: string;
  hideAvatarOnDesktopExpanded?: boolean;
  active?: boolean;
  danger?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  isHeaderButton?: boolean;
  showChevron?: boolean;
  disabled?: boolean;
  hebammeSpot?: string;
  ariaLabel?: string;
  titleTooltip?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

export const MxPillButton: React.FC<MxPillButtonProps> = ({
  buttonRef,
  title,
  subtitle,
  leadingIcon,
  trailingBadge,
  avatarSrc,
  avatarAlt = '',
  hideAvatarOnDesktopExpanded = false,
  active = false,
  danger = false,
  compact = false,
  fullWidth = false,
  isHeaderButton = false,
  showChevron = true,
  disabled = false,
  hebammeSpot,
  ariaLabel,
  titleTooltip,
  onClick,
  className = '',
}) => {
  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel || title}
      data-mx-tip={titleTooltip && titleTooltip.trim() !== title.trim() ? titleTooltip : undefined}
      data-hebamme-spot={hebammeSpot}
      data-mx-hdr-btn={isHeaderButton ? 'true' : undefined}
      data-active={active ? 'true' : undefined}
      style={{
        backgroundColor: danger
          ? 'rgba(244, 63, 94, 0.14)'
          : active
          ? 'var(--lumina-accent-soft)'
          : isHeaderButton
          ? 'var(--mx-hdr-btn-bg, transparent)'
          : 'var(--mx-input-bg, var(--mx-card-bg))',
        color: danger
          ? '#f43f5e'
          : active
          ? 'var(--lumina-accent-soft-fg, var(--lumina-accent-text))'
          : 'var(--mx-card-fg)',
        borderColor: danger
          ? 'rgba(244, 63, 94, 0.4)'
          : active
          ? 'var(--lumina-accent)'
          : 'var(--mx-card-border)',
        borderRadius: isHeaderButton
          ? 'var(--mx-radius-btn, 9999px)'
          : compact
          ? 'var(--mx-radius-btn, 12px)'
          : 'min(14px, var(--mx-radius-card, 14px))',
      }}
      className={`${fullWidth ? 'w-full' : 'inline-flex'} flex items-center justify-between gap-2 border transition-all text-left select-none ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:brightness-98'} ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {avatarSrc && (
          <img
            src={avatarSrc}
            alt={avatarAlt}
            className={`w-5 h-5 rounded-full object-cover shrink-0 ${
              hideAvatarOnDesktopExpanded ? 'lg:hidden' : ''
            }`}
          />
        )}
        {leadingIcon && <span className="shrink-0 flex items-center">{leadingIcon}</span>}
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate leading-tight">{title}</div>
          {subtitle && (
            <div className="text-[10.5px] opacity-65 truncate leading-tight mt-0.5">{subtitle}</div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {trailingBadge}
        {showChevron && (
          <ChevronDown
            className={`w-3.5 h-3.5 opacity-65 transition-transform ${active ? 'rotate-180' : ''}`}
          />
        )}
      </div>
    </button>
  );
};
