export type OsSpeicherBereich = 'user' | 'shared' | 'system';

export interface OsSpeicherPaket<T = unknown> {
  key: string;
  scope: OsSpeicherBereich;
  ownerId: string;
  updatedAt: number;
  revision?: number;
  data: T;
}

export interface OsTreiberKontext {
  userId: string;
  sessionToken: string | null;
}

export interface IOsSpeicherTreiber {
  readonly treiberName: string;
  lese<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): Promise<OsSpeicherPaket<T> | null>;
  schreibe<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    daten: T,
    updatedAt: number,
    kontext: OsTreiberKontext
  ): Promise<boolean>;
  loesche(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): Promise<boolean>;
}
