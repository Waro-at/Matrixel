import type { IOsBefehl } from './OsBefehlsTypen';

const ZAHLEN_WOERTER: Record<string, number> = {
  null: 0, zero: 0,
  fuenf: 5, five: 5,
  zehn: 10, ten: 10,
  fuenfzehn: 15, fifteen: 15,
  zwanzig: 20, twenty: 20,
  fuenfundzwanzig: 25,
  dreissig: 30, thirty: 30,
  vierzig: 40, forty: 40,
  fuenfzig: 50, fifty: 50,
  sechzig: 60, sixty: 60,
  siebzig: 70, seventy: 70,
  achtzig: 80, eighty: 80,
  neunzig: 90, ninety: 90,
  hundert: 100, hundred: 100,
};

const BESTAETIGUNGS_WOERTER = new Set([
  'ja', 'jawoll', 'bestaetigen', 'ausfuehren', 'ok', 'okay', 'yes', 'confirm', 'proceed',
]);

const ABBRUCH_WOERTER = new Set([
  'nein', 'abbrechen', 'stopp', 'stop', 'halt', 'zurueck', 'no', 'cancel', 'abort',
]);

export interface SprachMatchTreffer {
  befehl: IOsBefehl;
  zahlenWert?: number;
  punktzahl: number;
}

/**
 * Stufe 1 der barrierefreien OS-Sprachsteuerung (0 €, 100 % lokal, < 1 ms).
 * Ordnet gesprochene oder getippte Alltagssätze deterministisch echten Bus-Befehlen zu.
 */
export class OsSprachBefehlsMatcher {
  public normalisiere(text: string): string {
    return text
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9%\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  public pruefeSicherheitsAntwort(text: string): 'ja' | 'abbruch' | null {
    const norm = this.normalisiere(text);
    if (!norm) return null;
    const woerter = norm.split(' ');
    if (woerter.some((w) => ABBRUCH_WOERTER.has(w))) return 'abbruch';
    if (woerter.some((w) => BESTAETIGUNGS_WOERTER.has(w))) return 'ja';
    return null;
  }

  public extrahiereZahl(text: string): number | undefined {
    const norm = this.normalisiere(text);
    const zifferMatch = norm.match(/\b(100|[1-9]?\d)\b/);
    if (zifferMatch) {
      return Math.max(0, Math.min(100, Number(zifferMatch[1])));
    }
    for (const wort of norm.split(' ')) {
      if (wort in ZAHLEN_WOERTER) {
        return ZAHLEN_WOERTER[wort];
      }
    }
    return undefined;
  }

  public findeBestenBefehl(
    eingabe: string,
    befehle: readonly IOsBefehl[]
  ): SprachMatchTreffer | null {
    const norm = this.normalisiere(eingabe);
    if (!norm) return null;

    const zahlenWert = this.extrahiereZahl(norm);

    // Direkter Lautstärke-Prozentbefehl (z. B. „Lautstärke auf 35 Prozent“ / „Volume 40“)
    if (
      zahlenWert !== undefined &&
      (norm.includes('lautstaerke') ||
        norm.includes('volume') ||
        norm.includes('ton auf') ||
        norm.includes('prozent') ||
        norm.includes('%'))
    ) {
      const volCmd = befehle.find((b) => b.id === 'audio.volume');
      if (volCmd) {
        return { befehl: volCmd, zahlenWert, punktzahl: 100 };
      }
    }

    let bester: SprachMatchTreffer | null = null;

    for (const befehl of befehle) {
      const alleMuster = [
        ...befehl.sprachMusterDe,
        ...befehl.sprachMusterEn,
        ...(befehl.statischerTitel ? [befehl.statischerTitel] : []),
      ];

      let maxPunkte = 0;
      for (const rohMuster of alleMuster) {
        const muster = this.normalisiere(rohMuster);
        if (!muster) continue;
        if (norm === muster) {
          maxPunkte = Math.max(maxPunkte, 95);
        } else if (norm.includes(muster)) {
          maxPunkte = Math.max(maxPunkte, 60 + Math.min(30, muster.length));
        } else {
          const teile = muster.split(' ').filter((t) => t.length >= 3);
          if (teile.length >= 2 && teile.every((t) => norm.includes(t))) {
            maxPunkte = Math.max(maxPunkte, 55 + teile.length * 5);
          }
        }
      }

      if (maxPunkte > 0 && (!bester || maxPunkte > bester.punktzahl)) {
        bester = { befehl, zahlenWert, punktzahl: maxPunkte };
      }
    }

    return bester;
  }
}

export const defaultOsSprachBefehlsMatcher = new OsSprachBefehlsMatcher();
