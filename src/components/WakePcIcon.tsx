import React from 'react';

interface WakePcIconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
}

/**
 * Minimalist Lucide-style Monitor + Power symbol icon for Wake-on-LAN ("PC wecken").
 * Inherits `currentColor` so it automatically adapts to the active color palette.
 */
export const WakePcIcon: React.FC<WakePcIconProps> = ({ className = 'w-5 h-5', ...props }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
    {...props}
  >
    {/* Monitor frame */}
    <rect x="2" y="3" width="20" height="14" rx="2" />
    {/* Monitor stand */}
    <path d="M10 17l-1 4" />
    <path d="M14 17l1 4" />
    <path d="M7.5 21h9" />
    {/* Centered Power symbol inside screen */}
    <path d="M12 6.4v3.5" />
    <path d="M14.55 8.08a3.35 3.35 0 1 1-5.1 0" />
  </svg>
);
