import type {
  KiAnforderungsProfil,
  KiBaugruppenId,
  KiSelectorQuellFilter,
} from './KiAnforderungsProfil';

export const KI_PULT_INHERIT = 'inherit';

export interface KiPultSpeicherAdapter {
  leseRoheWahl: (pultId: string) => string;
  schreibeRoheWahl: (pultId: string, wert: string) => void;
  gibSystemFallbackModell: (anforderung: KiAnforderungsProfil) => string;
  formatiereModellAnzeige: (modellKey: string) => string;
}

export interface KiPultKonfiguration {
  readonly id: string;
  readonly baugruppe: KiBaugruppenId;
  readonly icon: string;
  readonly titelKey: string;
  readonly beschreibungKey: string;
  readonly direkterTitel?: string;
  readonly direkteBeschreibung?: string;
  readonly anforderung: KiAnforderungsProfil;
  readonly klangprobeDe: string;
  readonly klangprobeEn: string;
  readonly hebammeSpot?: string;
}

/**
 * Gemeinsame abstrakte OOP-Basisklasse für JEDEN KI-Einsatzort im gesamten Matrixel-OS.
 * Sowohl die 8 Hauptberufe im Wohnzimmer als auch jede Einzel-Station & Steckdosen-App im Cockpit
 * erben von dieser Klasse und werden über exakt dasselbe UI-Feld (<MxKiPultFeld />) bedient.
 */
export abstract class AbstraktesKiPult {
  public readonly id: string;
  public readonly baugruppe: KiBaugruppenId;
  public readonly icon: string;
  public readonly titelKey: string;
  public readonly beschreibungKey: string;
  public readonly direkterTitel?: string;
  public readonly direkteBeschreibung?: string;
  public readonly anforderung: KiAnforderungsProfil;
  public readonly hebammeSpot?: string;
  private readonly klangprobeDe: string;
  private readonly klangprobeEn: string;
  protected readonly adapter: KiPultSpeicherAdapter;

  protected constructor(konfig: KiPultKonfiguration, adapter: KiPultSpeicherAdapter) {
    this.id = konfig.id;
    this.baugruppe = konfig.baugruppe;
    this.icon = konfig.icon;
    this.titelKey = konfig.titelKey;
    this.beschreibungKey = konfig.beschreibungKey;
    this.direkterTitel = konfig.direkterTitel;
    this.direkteBeschreibung = konfig.direkteBeschreibung;
    this.anforderung = konfig.anforderung;
    this.klangprobeDe = konfig.klangprobeDe;
    this.klangprobeEn = konfig.klangprobeEn;
    this.hebammeSpot = konfig.hebammeSpot;
    this.adapter = adapter;
  }

  public abstract istHauptberuf(): boolean;
  public abstract gibElternHauptberuf(): KiHauptberufPult | null;
  public abstract gibVererbtesModell(): string;

  public gibSlotId(): string {
    return 'orchester:' + this.id;
  }

  public gibTitel(t: (key: string) => string): string {
    return this.direkterTitel || t(this.titelKey);
  }

  public gibBeschreibung(t: (key: string) => string): string {
    return this.direkteBeschreibung || t(this.beschreibungKey);
  }

  public gibGespeicherteWahl(): string {
    const roh = this.adapter.leseRoheWahl(this.id);
    return roh || KI_PULT_INHERIT;
  }

  public istEigeneUeberschreibung(): boolean {
    const wahl = this.gibGespeicherteWahl();
    return Boolean(wahl && wahl !== KI_PULT_INHERIT && wahl !== 'auto');
  }

  public setzeWahl(neuerWert: string): void {
    const bereinigt = !neuerWert || neuerWert === 'auto' ? KI_PULT_INHERIT : neuerWert.trim();
    this.adapter.schreibeRoheWahl(this.id, bereinigt);
  }

  public setzeAufVererbungZurueck(): void {
    this.adapter.schreibeRoheWahl(this.id, KI_PULT_INHERIT);
  }

  public gibEffektivesModell(): string {
    if (this.istEigeneUeberschreibung()) {
      return this.gibGespeicherteWahl();
    }
    return this.gibVererbtesModell();
  }

  public gibSelectorValue(): string {
    return this.istEigeneUeberschreibung() ? this.gibGespeicherteWahl() : KI_PULT_INHERIT;
  }

  public gibSelectorSourceFilter(): KiSelectorQuellFilter {
    return this.anforderung.zwingendLokal ? 'local' : 'all';
  }

  public gibStandardOptionLabel(
    t: (key: string, vars?: Record<string, string | number>) => string
  ): string {
    const geerbt = this.gibVererbtesModell();
    const modellName = this.adapter.formatiereModellAnzeige(geerbt);
    const eltern = this.gibElternHauptberuf();
    if (eltern) {
      return t('settings.orchester.inheritFromRole', {
        role: eltern.gibTitel(t),
        model: modellName,
      });
    }
    return t('settings.orchester.autoRoleDefault', { model: modellName });
  }

  public gibKlangprobePrompt(istEnglisch: boolean): string {
    return istEnglisch ? this.klangprobeEn : this.klangprobeDe;
  }
}

/**
 * Hauptberuf-Pult (sichtbar im Wohnzimmer-Modus und als Baugruppen-Leitpult im Cockpit).
 */
export class KiHauptberufPult extends AbstraktesKiPult {
  public constructor(konfig: KiPultKonfiguration, adapter: KiPultSpeicherAdapter) {
    super(konfig, adapter);
  }

  public override istHauptberuf(): boolean {
    return true;
  }

  public override gibElternHauptberuf(): KiHauptberufPult | null {
    return null;
  }

  public override gibVererbtesModell(): string {
    return this.adapter.gibSystemFallbackModell(this.anforderung);
  }
}

/**
 * Einzel-Arbeitsplatz im Cockpit – erbt standardmäßig live vom übergeordneten KiHauptberufPult,
 * lässt sich aber jederzeit mit 1 Klick individuell besetzen.
 */
export class KiStationsPult extends AbstraktesKiPult {
  public readonly hauptberuf: KiHauptberufPult;

  public constructor(
    konfig: KiPultKonfiguration,
    hauptberuf: KiHauptberufPult,
    adapter: KiPultSpeicherAdapter
  ) {
    super(konfig, adapter);
    this.hauptberuf = hauptberuf;
  }

  public override istHauptberuf(): boolean {
    return false;
  }

  public override gibElternHauptberuf(): KiHauptberufPult {
    return this.hauptberuf;
  }

  public override gibVererbtesModell(): string {
    if (
      this.anforderung.selectorCapability !== this.hauptberuf.anforderung.selectorCapability ||
      this.anforderung.includeEmbeddings !== this.hauptberuf.anforderung.includeEmbeddings
    ) {
      return this.adapter.gibSystemFallbackModell(this.anforderung);
    }
    return this.hauptberuf.gibEffektivesModell();
  }
}

/**
 * Dynamisch zur Laufzeit entdecktes Steckdosen-App-Pult (aus AppRegistry & ~/Matrixel/apps/).
 */
export class KiSteckdosenAppPult extends KiStationsPult {
  public readonly appId: string;

  public constructor(
    params: {
      appId: string;
      icon: string;
      titel: string;
      beschreibung: string;
    },
    hauptberuf: KiHauptberufPult,
    adapter: KiPultSpeicherAdapter
  ) {
    super(
      {
        id: 'app:' + params.appId,
        baugruppe: 'steckdosen',
        icon: params.icon || '🔌',
        titelKey: '',
        beschreibungKey: '',
        direkterTitel: params.titel,
        direkteBeschreibung: params.beschreibung,
        anforderung: hauptberuf.anforderung,
        klangprobeDe: 'Antworte mit einem kurzen Bereitschaftssatz für die App ' + params.titel + '.',
        klangprobeEn: 'Reply with one short readiness sentence for the app ' + params.titel + '.',
      },
      hauptberuf,
      adapter
    );
    this.appId = params.appId;
  }
}
