export type TigerentenBuehnenModus = 'standard' | 'kinder-nest' | 'sprach-ruhe';
export type TigerentenTremorStaerke = 'sanft' | 'mittel' | 'stark';

export interface TigerentenSettings {
  /** Ob die Tigerenten-Hilfe beim Programmstart / Profilwechsel direkt aktiv ist */
  autoStartAktiv: boolean;
  /** Welche Oberflächen-Stufe gezeigt wird (Riesen-Kacheln, Normal-OS oder Null-Knöpfe-Sprachruhe) */
  buehnenModus: TigerentenBuehnenModus;
  /** Magnetischer Verweil-Klick ohne Maustaste */
  dwellEnabled: boolean;
  /** Verweildauer in Millisekunden */
  dwellMs: number;
  /** Zitter-Toleranz / Breite des Ruhe-Ankers */
  tremorStaerke: TigerentenTremorStaerke;
  /** Sanfter lokaler Bestätigungston beim Auslösen */
  klickTonAktiv: boolean;
  /** 1-Taster-Wanderlicht (Leertaste oder Enter) */
  scanEnabled: boolean;
  /** Schrittgeschwindigkeit des Wanderlichts in ms */
  scanStepMs: number;
  /** Zeigt ruhigen Mikrofon-Knopf / Sprach-Unterstützung in Leiste & Ruhetafel */
  sprachHilfeAktiv: boolean;
}

export const STANDARD_ERWACHSENEN_SETTINGS: TigerentenSettings = {
  autoStartAktiv: false,
  buehnenModus: 'standard',
  dwellEnabled: true,
  dwellMs: 1200,
  tremorStaerke: 'mittel',
  klickTonAktiv: true,
  scanEnabled: false,
  scanStepMs: 2200,
  sprachHilfeAktiv: true,
};

export const STANDARD_KINDER_NEST_SETTINGS: TigerentenSettings = {
  autoStartAktiv: true,
  buehnenModus: 'kinder-nest',
  dwellEnabled: true,
  dwellMs: 1200,
  tremorStaerke: 'stark',
  klickTonAktiv: true,
  scanEnabled: false,
  scanStepMs: 2400,
  sprachHilfeAktiv: true,
};

export interface TigerentenStartRezept {
  id: string;
  icon: string;
  titelDe: string;
  titelEn: string;
  kurzDe: string;
  kurzEn: string;
  patch: Partial<TigerentenSettings>;
}

export const TIGERENTEN_START_REZEPTE: TigerentenStartRezept[] = [
  {
    id: 'kinder-nest',
    icon: '🐣',
    titelDe: 'Kinder-Nest (Riesen-Kacheln)',
    titelEn: 'Kids Nest (Giant Tiles)',
    kurzDe: 'Warme Schutz-Insel mit 4 großen Herzens-Kacheln & starkem Zitter-Schutz',
    kurzEn: 'Warm safe island with 4 giant tiles & strong tremor cushion',
    patch: {
      autoStartAktiv: true,
      buehnenModus: 'kinder-nest',
      dwellEnabled: true,
      dwellMs: 1200,
      tremorStaerke: 'stark',
      scanEnabled: false,
      sprachHilfeAktiv: true,
    },
  },
  {
    id: 'zitter-ruhe',
    icon: '🧲',
    titelDe: 'Zitter-Ruhe (Mitwachs-OS)',
    titelEn: 'Tremor Calm (Full OS)',
    kurzDe: 'Volles Matrixel-OS mit weichem Halte-Magnet & Verweil-Klick',
    kurzEn: 'Full Matrixel OS with sticky snap magnet & dwell click',
    patch: {
      autoStartAktiv: true,
      buehnenModus: 'standard',
      dwellEnabled: true,
      dwellMs: 1200,
      tremorStaerke: 'stark',
      scanEnabled: false,
    },
  },
  {
    id: 'ein-taster',
    icon: '🔆',
    titelDe: '1-Taster-Wanderlicht',
    titelEn: '1-Switch Scanning',
    kurzDe: 'Ruhiges grünes Wanderlicht nur auf sichtbaren Zielen (Leertaste / Enter)',
    kurzEn: 'Calm green highlight scanning visible targets only (Space / Enter)',
    patch: {
      autoStartAktiv: true,
      buehnenModus: 'kinder-nest',
      dwellEnabled: false,
      scanEnabled: true,
      scanStepMs: 2200,
    },
  },
  {
    id: 'sprach-ruhe',
    icon: '🎙️',
    titelDe: 'Reine Sprach-Ruhe (Keine Knöpfe)',
    titelEn: 'Pure Voice Calm (Zero Buttons)',
    kurzDe: 'Gar keine Knöpfe auf der Bühne – nur große, ruhige Erinnerungen für Sprachbefehle',
    kurzEn: 'Zero buttons on stage – only large calm voice command reminder cards',
    patch: {
      autoStartAktiv: true,
      buehnenModus: 'sprach-ruhe',
      dwellEnabled: false,
      scanEnabled: false,
      sprachHilfeAktiv: true,
    },
  },
];
