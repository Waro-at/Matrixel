import type { MxModelCapability, MxModelSource } from '../models/ModelRegistry';

export type KiFachRollenTyp =
  | 'dirigent-reasoning'
  | 'long-context'
  | 'memory-curator'
  | 'privacy-guard'
  | 'image-gen'
  | 'vision'
  | 'code-architect'
  | 'fast-utility'
  | 'speech-bridge'
  | 'embedding-index';

export type KiBaugruppenId =
  | 'dirigent'
  | 'bibliothekar'
  | 'gedaechtnis'
  | 'zoellner'
  | 'maler'
  | 'baumeister'
  | 'hausgeist'
  | 'stimme'
  | 'steckdosen';

/**
 * Konstantenfreier Fähigkeits-Vektor eines KI-Arbeitsplatzes:
 * Beschreibt rein fachlich, welche Eigenschaften ein Pult benötigt – niemals feste Modellnamen.
 */
export interface KiAnforderungsProfil {
  readonly fachTyp: KiFachRollenTyp;
  readonly zwingendLokal: boolean;
  readonly bevorzugtNullEuroLokal: boolean;
  readonly selectorCapability: 'all' | Extract<MxModelCapability, 'text' | 'image'>;
  readonly includeEmbeddings: boolean;
  readonly brauchtVision?: boolean;
  readonly brauchtGrossenKontext?: boolean;
  readonly idealMaxVramAnteil?: number;
}

export interface OllamaLaufzeitMetrik {
  readonly name: string;
  readonly sizeBytes: number;
  readonly vramLoadedBytes: number;
  readonly family: string;
  readonly families: string[];
  readonly parameterSize: string;
  readonly quantization: string;
}

export interface KiHardwareKontext {
  readonly gpuErkannt: boolean;
  readonly gpuModell: string;
  readonly vramGesamtGb: number;
  readonly vramBelegtGb: number;
  readonly ramGesamtGb: number;
  readonly ollamaErreichbar: boolean;
  readonly ollamaModelle: OllamaLaufzeitMetrik[];
}

export type KiDiagnoseStufe = 'optimal' | 'gut' | 'hinweis' | 'warnung';

export interface KiPultDiagnose {
  readonly stufe: KiDiagnoseStufe;
  readonly istLokal: boolean;
  readonly warmImVram: boolean;
  readonly geschaetztVramGb: number | null;
  readonly statusText: string;
  readonly empfehlungModellKey: string | null;
  readonly empfehlungLabel: string | null;
  readonly empfehlungGrund: string | null;
}

export interface KiKlangprobeErgebnis {
  readonly ok: boolean;
  readonly antwort: string;
  readonly dauerMs: number;
  readonly tokensProSekunde: number | null;
  readonly fehler?: string;
}

export interface KiPullStatusSnapshot {
  readonly aktiv: boolean;
  readonly modell: string;
  readonly statusText: string;
  readonly geladenBytes: number;
  readonly gesamtBytes: number;
  readonly prozent: number;
  readonly fertig: boolean;
  readonly fehler: string | null;
}

export type KiSelectorQuellFilter = 'all' | MxModelSource;
