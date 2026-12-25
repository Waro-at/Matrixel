export type SkizzenModusId = 'kritzeln' | 'philosoph' | 'technik' | 'kind';

export type SkizzenWerkzeug =
  | 'pen'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'text'
  | 'card'
  | 'stamp'
  | 'crop'
  | 'select'
  | 'eraser';

export type StrichStaerke = 3 | 6 | 12;
export type PapierStimmungId = 'ivory' | 'white' | 'slate' | 'blueprint';
export type PapierLineaturId = 'dots' | 'grid' | 'blank';

export interface Punkt {
  x: number;
  y: number;
}

export interface ZeichenElement {
  id: string;
  tool: Exclude<SkizzenWerkzeug, 'select' | 'crop'> | 'image' | 'fillRect';
  color: string;
  width: number;
  points: Punkt[];
  text?: string;
  fontSize?: number;
  imageDataUrl?: string;
}

export interface HintergrundBildLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SkizzenBlatt {
  id: string;
  title: string;
  folderId: string;
  updatedAt: number;
  elements: ZeichenElement[];
  bgDataUrl?: string | null;
  bgLayout?: HintergrundBildLayout | null;
  paperMood?: PapierStimmungId;
  paperPattern?: PapierLineaturId;
  modus?: SkizzenModusId;
  linkedConversationId?: string | null;
  myThoughts?: string;
  aiReflection?: string;
  previewDataUrl?: string | null;
}

export interface SkizzenMappe {
  id: string;
  name: string;
}

export interface SkizzenMappenSpeicher {
  folders: SkizzenMappe[];
  pages: SkizzenBlatt[];
  activeFolderId: string;
  activePageId: string;
}

export interface PapierStimmungProfil {
  id: PapierStimmungId;
  label: string;
  bgHex: string;
  dotHex: string;
  gridHex: string;
  defaultInk: string;
  isDark: boolean;
}

export const PAPIER_STIMMUNGEN: Record<PapierStimmungId, PapierStimmungProfil> = {
  ivory: {
    id: 'ivory',
    label: 'Elfenbein',
    bgHex: '#FAF6EE',
    dotHex: '#D6CFC2',
    gridHex: '#EAE3D5',
    defaultInk: '#1E293B',
    isDark: false,
  },
  white: {
    id: 'white',
    label: 'Reinweiß',
    bgHex: '#FFFFFF',
    dotHex: '#CBD5E1',
    gridHex: '#E2E8F0',
    defaultInk: '#0F172A',
    isDark: false,
  },
  slate: {
    id: 'slate',
    label: 'Schiefer',
    bgHex: '#131924',
    dotHex: '#334155',
    gridHex: '#1E293B',
    defaultInk: '#F8FAFC',
    isDark: true,
  },
  blueprint: {
    id: 'blueprint',
    label: 'Blaupause',
    bgHex: '#0F2537',
    dotHex: '#284B63',
    gridHex: '#1B3B52',
    defaultInk: '#E0F2FE',
    isDark: true,
  },
};

export const FARBRAD_FARBEN = [
  '#EF4444', '#F97316', '#F59E0B', '#EAB308',
  '#84CC16', '#22C55E', '#10B981', '#14B8A6',
  '#06B6D4', '#0EA5E9', '#3B82F6', '#6366F1',
  '#8B5CF6', '#A855F7', '#EC4899', '#F43F5E',
];

export const SCHNELL_FARBEN = [
  '#EF4444',
  '#F59E0B',
  '#22C55E',
  '#2563EB',
  '#9333EA',
  '#0F172A',
  '#FFFFFF',
];

export const KINDER_FARBEN = [
  '#EF4444',
  '#F97316',
  '#FACC15',
  '#22C55E',
  '#0EA5E9',
  '#8B5CF6',
  '#EC4899',
  '#0F172A',
];

export const MAPPEN_SPEICHER_SCHLUESSEL = 'matrixel.whiteboard.notebooks.v1';
export const SKIZZEN_GESPRÄCHE_ORDNER = '🌿 Skizzen-Gespräche';
