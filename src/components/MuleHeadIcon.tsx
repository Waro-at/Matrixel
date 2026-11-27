import React from 'react';

interface MuleHeadIconProps {
  className?: string;
}

/**
 * Compact eMule-inspired mule head inline icon sized to match adjacent 12px/11px UI symbols
 * without altering line-height or button/badge dimensions.
 */
export const MuleHeadIcon: React.FC<MuleHeadIconProps> = ({
  className = 'w-[1.12em] h-[1.12em] inline-block align-[-0.15em] shrink-0',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    {/* Long upright mule ears */}
    <path
      d="M8.7 9.1L5.2 2.3C4.85 1.55 6.0 1.05 6.7 1.85L10.9 7.8Z"
      fill="#B87844"
      stroke="#784922"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />
    <path d="M8.8 8.2L6.4 3.4L9.9 7.7Z" fill="#E6B39A" />
    <path
      d="M15.3 9.1L18.8 2.3C19.15 1.55 18.0 1.05 17.3 1.85L13.1 7.8Z"
      fill="#B87844"
      stroke="#784922"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />
    <path d="M15.2 8.2L17.6 3.4L14.1 7.7Z" fill="#E6B39A" />

    {/* Mule head */}
    <path
      d="M6.8 11.7C6.8 8.4 9.1 6.9 12 6.9C14.9 6.9 17.2 8.4 17.2 11.7C17.2 13.7 16.3 15.3 15.6 17.0C14.9 18.8 13.8 21.6 12 21.6C10.2 21.6 9.1 18.8 8.4 17.0C7.7 15.3 6.8 13.7 6.8 11.7Z"
      fill="#C4834E"
      stroke="#784922"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />

    {/* Forelock tuft */}
    <path
      d="M10.7 7.2L12 5.3L13.3 7.2"
      stroke="#5A3518"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* Light tan muzzle */}
    <ellipse
      cx="12"
      cy="17.5"
      rx="3.55"
      ry="3.25"
      fill="#F4DFC8"
      stroke="#8C582E"
      strokeWidth="0.9"
    />

    {/* Friendly eyes */}
    <circle cx="9.6" cy="12.2" r="1.25" fill="#2A190E" />
    <circle cx="14.4" cy="12.2" r="1.25" fill="#2A190E" />

    {/* Nostrils & subtle smile */}
    <circle cx="10.75" cy="17.1" r="0.72" fill="#5A3518" />
    <circle cx="13.25" cy="17.1" r="0.72" fill="#5A3518" />
    <path
      d="M10.65 19.15Q12 19.95 13.35 19.15"
      stroke="#5A3518"
      strokeWidth="1.05"
      strokeLinecap="round"
    />
  </svg>
);
