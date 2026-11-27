import React, { useId } from 'react';

export type MarkAnimationState = 'idle' | 'connecting' | 'thinking' | 'writing' | 'image';

interface LuminaMarkProps {
  className?: string;
  size?: number;
  state?: MarkAnimationState;
}

export const LuminaMark: React.FC<LuminaMarkProps> = ({
  className = '',
  size = 24,
  state = 'idle',
}) => {
  const gradId = useId();

  const starClass =
    state === 'connecting'
      ? 'matrixel-star-connecting'
      : state === 'thinking'
      ? 'matrixel-star-thinking'
      : state === 'writing'
      ? 'matrixel-star-writing'
      : state === 'image'
      ? 'matrixel-star-image'
      : '';

  const orbitClass =
    state === 'thinking' || state === 'image'
      ? 'matrixel-orbit-fast'
      : state === 'connecting'
      ? 'matrixel-orbit-slow'
      : '';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {(state === 'connecting' || state === 'thinking' || state === 'image') && (
        <circle
          cx="16"
          cy="16"
          r="13.2"
          stroke="var(--lumina-accent-2, #06b6d4)"
          strokeOpacity={state === 'thinking' ? 0.55 : 0.35}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray={state === 'thinking' ? '18 14' : '10 18'}
          className={orbitClass}
        />
      )}

      <path
        d="M16 3C17.2 10.5 21.5 14.8 29 16C21.5 17.2 17.2 21.5 16 29C14.8 21.5 10.5 17.2 3 16C10.5 14.8 14.8 10.5 16 3Z"
        fill={`url(#${gradId})`}
        className={starClass}
      />

      <g className={orbitClass}>
        <circle
          cx="24.5"
          cy="7.5"
          r={state === 'writing' ? 2.25 : 2}
          fill={state === 'image' ? 'var(--lumina-accent, #0b57d0)' : 'var(--lumina-accent-2, #06b6d4)'}
          className={state === 'writing' ? 'matrixel-star-connecting' : ''}
        />
      </g>

      <defs>
        <linearGradient
          id={gradId}
          x1="4"
          y1="4"
          x2="28"
          y2="28"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--lumina-accent-2, #38bdf8)" />
          <stop offset="0.55" stopColor="var(--lumina-accent-text, #1a73e8)" />
          <stop offset="1" stopColor="var(--lumina-accent, #0b57d0)" />
        </linearGradient>
      </defs>
    </svg>
  );
};

