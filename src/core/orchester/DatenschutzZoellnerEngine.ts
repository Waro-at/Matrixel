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

function hatEchtesKartenPraefix(rein: string): boolean {
  // Echte ISO/IEC-7812 Zahlungskarten: Visa (4), Mastercard (51-55, 2221-2720), Amex (34, 37), Diners/JCB (30,35,36,38,39), Discover/Maestro (6)
  // Schließt 13-stellige Unix-Timestamps & Chat-IDs (17...) zu 100 % aus!
  if (/^4/.test(rein)) return rein.length === 13 || rein.length === 16 || rein.length === 19;
  if (/^5[1-5]/.test(rein)) return rein.length === 16;
  if (/^2(?:22[1-9]|2[3-9]\d|[3-6]\d{2}|7[01]\d|720)/.test(rein)) return rein.length === 16;
  if (/^3[47]/.test(rein)) return rein.length === 15;
  if (/^3(?:0[0-5]|[5689])/.test(rein)) return rein.length >= 14 && rein.length <= 19;
  if (/^6/.test(rein)) return rein.length >= 16 && rein.length <= 19;
  return false;
}

function bestehtLuhnPruefung(ziffern: string): boolean {
  const rein = ziffern.replace(/\D+/g, '');
  if (!hatEchtesKartenPraefix(rein)) return false;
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

    // 1b) Private SSH-/PEM-Schlüsselblöcke
    text = text.replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
      () => {
        merke('api_schluessel', '[PRIVATE-KEY-GESCHÜTZT]');
        return '[PRIVATE-KEY-GESCHÜTZT]';
      }
    );

    // 1c) JWTs & explizite ENV-Secrets
    text = text.replace(
      /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\b/g,
      () => {
        merke('api_schluessel', '[TOKEN-GESCHÜTZT]');
        return '[TOKEN-GESCHÜTZT]';
      }
    );
    text = text.replace(
      /\b(API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|SECRET|CLIENT_SECRET|PRIVATE_KEY|ACCESS_TOKEN)\s*([:=])\s*([^\s"']{8,})/gi,
      (_m, k: string, sep: string) => {
        merke('api_schluessel', '[GEHEIMNIS-GESCHÜTZT]');
        return `${k}${sep}[GEHEIMNIS-GESCHÜTZT]`;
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
    text = text.replace(/(?<![A-Za-z0-9_-])\d(?:[ -]?\d){12,18}(?![A-Za-z0-9_-])/g, (kandidat) => {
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
