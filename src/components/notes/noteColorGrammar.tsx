import React from 'react';
import type { NoteCardColor } from '../../services/notesTodoStorage';
import { useTranslation } from '../../i18n/LanguageContext';

export interface NoteColorOption {
  id: NoteCardColor;
  labelKey: string;
  order: number;
  tint?: 'rose' | 'amber' | 'emerald' | 'sky' | 'violet';
  cardClass: string;
  swatchBg: string;
  swatchBorder: string;
}

export const NOTE_COLOR_OPTIONS: NoteColorOption[] = [
  {
    id: 'default',
    labelKey: 'boardMenu.colorDefault',
    order: 5,
    tint: undefined,
    cardClass: 'bg-[var(--lumina-surface)] border-[var(--lumina-border)]/60',
    swatchBg: 'var(--mx-card-bg, #ffffff)',
    swatchBorder: '#94a3b8',
  },
  {
    id: 'rose',
    labelKey: 'boardMenu.colorRose',
    order: 0,
    tint: 'rose',
    cardClass: 'bg-rose-500/10 border-rose-400/35',
    swatchBg: '#fb7185',
    swatchBorder: '#e11d48',
  },
  {
    id: 'amber',
    labelKey: 'boardMenu.colorAmber',
    order: 1,
    tint: 'amber',
    cardClass: 'bg-amber-500/10 border-amber-400/35',
    swatchBg: '#fbbf24',
    swatchBorder: '#d97706',
  },
  {
    id: 'sage',
    labelKey: 'boardMenu.colorSage',
    order: 2,
    tint: 'emerald',
    cardClass: 'bg-emerald-500/10 border-emerald-400/35',
    swatchBg: '#34d399',
    swatchBorder: '#059669',
  },
  {
    id: 'sky',
    labelKey: 'boardMenu.colorSky',
    order: 3,
    tint: 'sky',
    cardClass: 'bg-sky-500/10 border-sky-400/35',
    swatchBg: '#38bdf8',
    swatchBorder: '#0284c7',
  },
  {
    id: 'lavender',
    labelKey: 'boardMenu.colorLavender',
    order: 4,
    tint: 'violet',
    cardClass: 'bg-violet-500/10 border-violet-400/35',
    swatchBg: '#a78bfa',
    swatchBorder: '#7c3aed',
  },
];

export function getNoteCardTint(color?: NoteCardColor): string | undefined {
  return NOTE_COLOR_OPTIONS.find((opt) => opt.id === (color ?? 'default'))?.tint;
}

export function getNoteCardColorClass(color?: NoteCardColor): string {
  return (
    NOTE_COLOR_OPTIONS.find((opt) => opt.id === (color ?? 'default'))?.cardClass ??
    NOTE_COLOR_OPTIONS[0].cardClass
  );
}

export function getNoteColorRank(color?: NoteCardColor): number {
  return NOTE_COLOR_OPTIONS.find((opt) => opt.id === (color ?? 'default'))?.order ?? 9;
}

export interface NoteColorSwatchPickerProps {
  value?: NoteCardColor | 'all';
  onSelect: (color: NoteCardColor) => void;
  size?: 'sm' | 'md';
  includeDefault?: boolean;
}

export const NoteColorSwatchPicker: React.FC<NoteColorSwatchPickerProps> = ({
  value = 'default',
  onSelect,
  size = 'md',
  includeDefault = true,
}) => {
  const { t } = useTranslation();
  const options = includeDefault
    ? NOTE_COLOR_OPTIONS
    : NOTE_COLOR_OPTIONS.filter((o) => o.id !== 'default');
  const sizeClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5';

  return (
    <div className="inline-flex items-center gap-1.5">
      {options.map((opt) => {
        const isActive = value === opt.id;
        const label = t(opt.labelKey);
        return (
          <button
            key={opt.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(opt.id);
            }}
            title={label}
            aria-label={label}
            aria-pressed={isActive}
            style={
              {
                '--mx-swatch-bg': opt.swatchBg,
                '--mx-swatch-border': opt.swatchBorder,
              } as React.CSSProperties
            }
            className={`mx-swatch ${sizeClass} shrink-0 transition-transform cursor-pointer ${
              isActive
                ? 'ring-2 ring-[var(--lumina-accent)] scale-110 opacity-100'
                : 'opacity-80 hover:opacity-100 hover:scale-105'
            }`}
          />
        );
      })}
    </div>
  );
};