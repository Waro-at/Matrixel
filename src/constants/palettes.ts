import type { ColorPaletteId } from '../types/chat';

export interface PaletteOption {
  id: ColorPaletteId;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
  lightBg: string;
  darkBg: string;
}

export const COLOR_PALETTES: PaletteOption[] = [
  {
    id: 'ocean',
    name: 'Ozean',
    subtitle: 'Blau & Cyan',
    swatches: ['#0B57D0', '#06B6D4', '#D3E3FD'],
    lightBg: '#ffffff',
    darkBg: '#131314',
  },
  {
    id: 'aurora',
    name: 'Nordlicht',
    subtitle: 'Smaragd & Türkis',
    swatches: ['#047857', '#0891B2', '#34D399'],
    lightBg: '#f5fcf9',
    darkBg: '#0d1715',
  },
  {
    id: 'sunset',
    name: 'Sonnenuntergang',
    subtitle: 'Koralle & Bernstein',
    swatches: ['#C2410C', '#D97706', '#FB923C'],
    lightBg: '#fff9f6',
    darkBg: '#18110f',
  },
  {
    id: 'berry',
    name: 'Beere',
    subtitle: 'Magenta & Indigo',
    swatches: ['#A21CAF', '#6366F1', '#E879F9'],
    lightBg: '#fdf8fc',
    darkBg: '#161018',
  },
  {
    id: 'citrus',
    name: 'Limette',
    subtitle: 'Waldgrün & Gold',
    swatches: ['#3F6212', '#CA8A04', '#BEF264'],
    lightBg: '#fcfdf5',
    darkBg: '#13150e',
  },
  {
    id: 'atelier',
    name: 'Atelier',
    subtitle: 'Indigo, Violett & Gold',
    swatches: ['#4F46E5', '#9333EA', '#F59E0B'],
    lightBg: '#f6f7ff',
    darkBg: '#090d1a',
  },
];
