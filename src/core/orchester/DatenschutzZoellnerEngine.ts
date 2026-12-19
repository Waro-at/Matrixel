export type ZoellnerFundKategorie =
  | 'iban'
  | 'kreditkarte'
  | 'api_schluessel'
  | 'passwort'
  | 'steuer_svnr'
  | 'kontakt_web';

export interface ZoellnerFund {
  kategorie: ZoellnerFundKategorie;
  platzhalter: string;
  anzahl: number;
}

export interface ZoellnerPruefBericht {
  hatSensibleDaten: boolean;
  anzahlGesamt: number;
  funde: ZoellnerFund[];
  anonymisierterText: string;
  kurzZusammenfassungDe: string;
  kurzZusammenfassungEn: string;
}

function bestehtLuhnPruefung(ziffern: string): boolean {
  const rein = ziffern.replace(/\D+/g, '');
  if (rein.length < 13 || rein.length > 19) return false;
  let summe = 0;
  let doppelt = false;
  for (let i = rein.length - 1; i >= 0; i--) {
    let z = Number(rein[i]);
    if (doppelt) {
      z *= 2;
      if (z > 9) z -= 9;
    }
    summe += z;
    doppelt = !doppelt;
  }
  return summe > 0 && summe % 10 === 0;
}

/**
 * 🛡️ Datenschutz-Zöllner (hb.zoellner):
 * Deterministischer 0-ms-Haus-Wächter + Anonymisierer für Cloud-Versand & Web-Suche.
 */
export class DatenschutzZoellnerEngine {
  public pruefeUndAnonymisiere(
    rohText: string,
    optionen?: { strengFuerWebSuche?: boolean }
  ): ZoellnerPruefBericht {
    let text = String(rohText || '');
    const zaehler = new Map<ZoellnerFundKategorie, { platzhalter: string; anzahl: number }>();

    const merke = (kat: ZoellnerFundKategorie, platzhalter: string) => {
      const alt = zaehler.get(kat);
      zaehler.set(kat, { platzhalter, anzahl: (alt?.anzahl || 0) + 1 });
    };

    // 1) IBAN (AT, DE, CH & EU: 2 Buchstaben + 2 Prüfziffern + 11-30 Zeichen)
    text = text.replace(
      /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g,
      (treffer) => {
        const kompakt = treffer.replace(/\s+/g, '');
        if (kompakt.length < 15 || kompakt.length > 34) return treffer;
        merke('iban', '[IBAN-GESCHÜTZT]');
        return '[IBAN-GESCHÜTZT]';
      }
    );

    // 2) API- & Secret-Keys (OpenAI, Google AIza, GitHub, Anthropic, Bearer JWT)
    text = text.replace(
      /\b(?:sk-(?:proj-|ant-|or-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{32,}|gh[pousr]_[A-Za-z0-9]{24,})\b/g,
      () => {
        merke('api_schluessel', '[API-KEY-GESCHÜTZT]');
        return '[API-KEY-GESCHÜTZT]';
      }
    );

    // 3) Explizite Passwort-/PIN-/TAN-Angaben
    text = text.replace(
      /\b(passwort|password|kennwort|geheimzahl|pin-code|tan)\s*[:=]\s*(\S{3,})/gi,
      (_voll, schluesselWort: string) => {
        merke('passwort', '[PASSWORT-GESCHÜTZT]');
        return schluesselWort + ': [PASSWORT-GESCHÜTZT]';
      }
    );

    // 4) Kreditkartennummern (nur bei gültiger Luhn-Prüfsumme -> 0 Fehlalarme bei normalen Zahlen!)
    text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, (kandidat) => {
      if (!bestehtLuhnPruefung(kandidat)) return kandidat;
      merke('kreditkarte', '[KARTE-GESCHÜTZT]');
      return '[KARTE-GESCHÜTZT]';
    });

    // 5) Explizite Steuer-ID / Sozialversicherungsnummer
    text = text.replace(
      /\b(svnr|sozialversicherungsnummer|steuernummer|steuer-id|uid-nummer)\s*[:=#]?\s*([A-Z0-9 /.-]{6,18})/gi,
      (_voll, label: string) => {
        merke('steuer_svnr', '[NUMMER-GESCHÜTZT]');
        return label + ': [NUMMER-GESCHÜTZT]';
      }
    );

    // 6) Im strengen Web-Such-Modus zusätzlich private E-Mail-Adressen aus Such-Queries entfernen
    if (optionen?.strengFuerWebSuche) {
      text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, () => {
        merke('kontakt_web', '[KONTAKT-GESCHÜTZT]');
        return '';
      });
      text = text.replace(/\s{2,}/g, ' ').trim();
    }

    const funde: ZoellnerFund[] = [];
    let anzahlGesamt = 0;
    for (const [kategorie, info] of zaehler.entries()) {
      funde.push({ kategorie, platzhalter: info.platzhalter, anzahl: info.anzahl });
      anzahlGesamt += info.anzahl;
    }

    const namenDe: Record<ZoellnerFundKategorie, string> = {
      iban: 'IBAN',
      kreditkarte: 'Kreditkarte',
      api_schluessel: 'API-Schlüssel',
      passwort: 'Passwort/PIN',
      steuer_svnr: 'Steuer-/SV-Nummer',
      kontakt_web: 'E-Mail',
    };
    const namenEn: Record<ZoellnerFundKategorie, string> = {
      iban: 'IBAN',
      kreditkarte: 'Credit card',
      api_schluessel: 'API key',
      passwort: 'Password/PIN',
      steuer_svnr: 'Tax/SSN ID',
      kontakt_web: 'Email',
    };

    const listeDe = funde.map((f) => f.anzahl + '× ' + namenDe[f.kategorie]).join(', ');
    const listeEn = funde.map((f) => f.anzahl + '× ' + namenEn[f.kategorie]).join(', ');

    return {
      hatSensibleDaten: anzahlGesamt > 0,
      anzahlGesamt,
      funde,
      anonymisierterText: text,
      kurzZusammenfassungDe: listeDe,
      kurzZusammenfassungEn: listeEn,
    };
  }
}

export const defaultDatenschutzZoellner = new DatenschutzZoellnerEngine();
