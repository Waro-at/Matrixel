import { translateGlobal } from '../../../i18n/LanguageContext';
import type {
  AusstehendeBestaetigung,
  IOsBefehl,
  OsBefehlsErgebnis,
  OsBefehlsParameter,
} from './OsBefehlsTypen';
import { defaultOsSprachBefehlsMatcher } from './OsSprachBefehlsMatcher';

/**
 * Zentraler OOP-Befehlsbus (Säule 7) für Matrixel-OS.
 * Alle OS-Bühnen, Hardware-Controller und Steckdosen-Apps melden hier typisierte Aktionen an.
 * Enthält eine verbindliche 3-Stufen-Sicherheitsampel (Grün / Gelb / Rot).
 */
export class OsCommandBus {
  private readonly befehle = new Map<string, IOsBefehl>();
  private readonly listeners = new Set<() => void>();
  private ausstehend: AusstehendeBestaetigung | null = null;
  private letzteMeldung: OsBefehlsErgebnis | null = null;

  private benachrichtige(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isoliere UI-Listener
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public registriere(befehl: IOsBefehl): () => void {
    this.befehle.set(befehl.id, befehl);
    this.benachrichtige();
    return () => this.entferne(befehl.id);
  }

  public entferne(id: string): void {
    if (this.befehle.delete(id)) {
      this.benachrichtige();
    }
  }

  public gibAlle(): IOsBefehl[] {
    return Array.from(this.befehle.values());
  }

  public gibAusstehendeBestaetigung(): AusstehendeBestaetigung | null {
    return this.ausstehend;
  }

  public gibLetzteMeldung(): OsBefehlsErgebnis | null {
    return this.letzteMeldung;
  }

  public loescheMeldung(): void {
    this.letzteMeldung = null;
    this.benachrichtige();
  }

  public gibBefehlsTitel(befehl: IOsBefehl): string {
    return befehl.statischerTitel || translateGlobal(befehl.titelKey);
  }

  public suche(suchtext: string): IOsBefehl[] {
    const alle = this.gibAlle();
    const norm = defaultOsSprachBefehlsMatcher.normalisiere(suchtext);
    if (!norm) return alle;

    return alle.filter((b) => {
      const titel = defaultOsSprachBefehlsMatcher.normalisiere(this.gibBefehlsTitel(b));
      if (titel.includes(norm) || b.id.toLowerCase().includes(norm)) return true;
      return [...b.sprachMusterDe, ...b.sprachMusterEn].some((m) =>
        defaultOsSprachBefehlsMatcher.normalisiere(m).includes(norm)
      );
    });
  }

  public async fuehreAus(
    id: string,
    params: OsBefehlsParameter = {},
    istBereitsBestaetigt = false
  ): Promise<OsBefehlsErgebnis> {
    const befehl = this.befehle.get(id);
    if (!befehl) {
      const err: OsBefehlsErgebnis = {
        ok: false,
        nachricht: translateGlobal('os.cmd.unknownCommand'),
      };
      this.letzteMeldung = err;
      this.benachrichtige();
      return err;
    }

    if (befehl.sicherheit === 'rot' && !istBereitsBestaetigt) {
      this.ausstehend = {
        befehl,
        params,
        angefordertUm: Date.now(),
      };
      const wartend: OsBefehlsErgebnis = {
        ok: true,
        sicherheitsStufe: 'rot',
        nachricht: translateGlobal('os.cmd.confirmPrompt', {
          title: this.gibBefehlsTitel(befehl),
        }),
      };
      this.letzteMeldung = wartend;
      this.benachrichtige();
      return wartend;
    }

    this.ausstehend = null;
    const erg = await befehl.fuehreAus(params);
    this.letzteMeldung = { ...erg, sicherheitsStufe: befehl.sicherheit };
    this.benachrichtige();
    return this.letzteMeldung;
  }

  public async bestaetigeAusstehend(): Promise<OsBefehlsErgebnis | null> {
    if (!this.ausstehend) return null;
    const { befehl, params } = this.ausstehend;
    this.ausstehend = null;
    return this.fuehreAus(befehl.id, params, true);
  }

  public brecheAusstehendAb(): OsBefehlsErgebnis {
    this.ausstehend = null;
    const ab: OsBefehlsErgebnis = {
      ok: true,
      nachricht: translateGlobal('os.cmd.cancelled'),
    };
    this.letzteMeldung = ab;
    this.benachrichtige();
    return ab;
  }

  public async verarbeiteSprachOderTextBefehl(
    eingabe: string,
    sprache: 'de' | 'en' = 'de'
  ): Promise<{ erkannt: boolean; ergebnis: OsBefehlsErgebnis }> {
    if (this.ausstehend) {
      const antwort = defaultOsSprachBefehlsMatcher.pruefeSicherheitsAntwort(eingabe);
      if (antwort === 'ja') {
        const erg = await this.bestaetigeAusstehend();
        if (erg) return { erkannt: true, ergebnis: erg };
      } else if (antwort === 'abbruch') {
        return { erkannt: true, ergebnis: this.brecheAusstehendAb() };
      }
    }

    const treffer = defaultOsSprachBefehlsMatcher.findeBestenBefehl(eingabe, this.gibAlle());
    if (!treffer) {
      const nichtErkannt: OsBefehlsErgebnis = {
        ok: false,
        nachricht: translateGlobal('os.cmd.notRecognized', { input: eingabe.trim() }),
      };
      this.letzteMeldung = nichtErkannt;
      this.benachrichtige();
      return { erkannt: false, ergebnis: nichtErkannt };
    }

    const ergebnis = await this.fuehreAus(treffer.befehl.id, {
      zahlenWert: treffer.zahlenWert,
      roherText: eingabe,
      sprache,
    });
    return { erkannt: true, ergebnis };
  }
}

export const defaultOsCommandBus = new OsCommandBus();
