import React from 'react';

export const EaselIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Oberer Halteknauf der Staffelei */}
    <path d="M12 2v2" />
    {/* Leinwand-Rahmen */}
    <rect x="4" y="4" width="16" height="11" rx="2" />
    {/* Kleines Berg-/Sonnen-Motiv auf der Leinwand */}
    <path d="M7.5 12.2l3-3.2 2.4 2.4 2.1-2 1.8 2.8" />
    <circle cx="15.5" cy="7.2" r="1" fill="currentColor" stroke="none" />
    {/* Auflageleiste & Dreibein */}
    <path d="M3 15h18" />
    <path d="M8.5 15L5.5 22" />
    <path d="M15.5 15l3 7" />
    <path d="M12 15v6" />
  </svg>
);
