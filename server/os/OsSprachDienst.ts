import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import deEmbedded from '../../src/i18n/locales/de.json';
import enEmbedded from '../../src/i18n/locales/en.json';

export type OsSprachCode = 'de' | 'en';
type Woerterbuch = Record<string, string>;

const EMBEDDED_DICTS: Record<OsSprachCode, Woerterbuch> = {
  de: deEmbedded as Woerterbuch,
  en: enEmbedded as Woerterbuch,
};

function ermittleLocalesOrdner(): string | null {
  const kandidaten = [
    path.resolve(process.cwd(), 'src/i18n/locales'),
    typeof __dirname === 'string' ? path.resolve(__dirname, '../src/i18n/locales') : '',
    typeof __dirname === 'string' ? path.resolve(__dirname, '../../src/i18n/locales') : '',
  ].filter(Boolean);
  for (const k of kandidaten) {
    if (fs.existsSync(path.join(k, 'de.json'))) return k;
  }
  return null;
}

/**
 * Zentraler OOP-Sprachdienst fuer den Matrixel-OS-Serveruntergrund.
 * Nutzt exakt dieselben de.json / en.json Sprachdateien wie das Frontend
 * und funktioniert identisch unter tsx (ESM) sowie im gebuendelten AppImage (CJS).
 */
export class OsSprachDienst {
  private cache = new Map<OsSprachCode, Woerterbuch>();

  private ladeWoerterbuch(sprache: OsSprachCode): Woerterbuch {
    const vorhanden = this.cache.get(sprache);
    if (vorhanden) return vorhanden;
    const ordner = ermittleLocalesOrdner();
    if (ordner) {
      try {
        const geladen = JSON.parse(
          fs.readFileSync(path.join(ordner, `${sprache}.json`), 'utf-8')
        ) as Woerterbuch;
        this.cache.set(sprache, geladen);
        return geladen;
      } catch {
        // Fallback auf eingebettetes Woerterbuch (z. B. im isolierten AppImage)
      }
    }
    const fallback = EMBEDDED_DICTS[sprache] || EMBEDDED_DICTS.de;
    this.cache.set(sprache, fallback);
    return fallback;
  }

  public ermittleSprache(req?: Request | OsSprachCode): OsSprachCode {
    if (!req) return 'de';
    if (req === 'de' || req === 'en') return req;
    const explizit = String(req.headers['x-matrixel-lang'] || '').trim().toLowerCase();
    if (explizit.startsWith('en')) return 'en';
    if (explizit.startsWith('de')) return 'de';
    const accept = String(req.headers['accept-language'] || '').toLowerCase();
    if (accept.startsWith('en')) return 'en';
    return 'de';
  }

  public t(
    reqOderSprache: Request | OsSprachCode | undefined,
    key: string,
    params?: Record<string, string | number>
  ): string {
    const sprache = this.ermittleSprache(reqOderSprache);
    const prim = this.ladeWoerterbuch(sprache);
    const fallback = sprache === 'de' ? prim : this.ladeWoerterbuch('de');
    let text = prim[key] ?? fallback[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return text;
  }

  public leereCache(): void {
    this.cache.clear();
  }
}

export const osSprachDienst = new OsSprachDienst();
