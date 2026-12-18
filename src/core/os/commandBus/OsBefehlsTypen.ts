export type OsSicherheitsStufe = 'gruen' | 'gelb' | 'rot';

export type OsBefehlsKategorie =
  | 'navigation'
  | 'dateien'
  | 'audio'
  | 'system'
  | 'apps';

export interface OsBefehlsParameter {
  zahlenWert?: number;
  roherText?: string;
  sprache?: 'de' | 'en';
}

export interface OsBefehlsErgebnis {
  ok: boolean;
  nachricht: string;
  sicherheitsStufe?: OsSicherheitsStufe;
}

export interface IOsBefehl {
  readonly id: string;
  readonly kategorie: OsBefehlsKategorie;
  readonly icon: string;
  readonly sicherheit: OsSicherheitsStufe;
  readonly titelKey: string;
  readonly statischerTitel?: string;
  readonly sprachMusterDe: readonly string[];
  readonly sprachMusterEn: readonly string[];
  fuehreAus(params: OsBefehlsParameter): Promise<OsBefehlsErgebnis> | OsBefehlsErgebnis;
}

export interface AusstehendeBestaetigung {
  readonly befehl: IOsBefehl;
  readonly params: OsBefehlsParameter;
  readonly angefordertUm: number;
}
