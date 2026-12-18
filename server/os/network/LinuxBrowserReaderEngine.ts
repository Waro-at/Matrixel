export interface BrowserReadBlock {
  typ: 'h1' | 'h2' | 'p' | 'li';
  text: string;
}

export interface BrowserReadLink {
  titel: string;
  url: string;
}

export interface BrowserReadErgebnis {
  ok: boolean;
  url: string;
  titel: string;
  domain: string;
  autoKiSchloss: boolean;
  schlossGrund?: string;
  bloecke: BrowserReadBlock[];
  links: BrowserReadLink[];
  reinText: string;
  fehler?: string;
}

const SENSITIVE_HOST_RE = /(bank|sparkasse|raiffeisen|volksbank|paypal|stripe|klarna|elba|finanzonline|id-austria|login|signin|auth|account\.google|appleid)/i;

function decodeEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

export class LinuxBrowserReaderEngine {
  public normalisiereEingabeZuUrl(eingabe: string): string {
    const roh = eingabe.trim();
    if (!roh) return 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite';
    if (/^https?:\/\//i.test(roh)) return roh;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(roh) && !roh.includes(' ')) {
      return `https://${roh}`;
    }
    return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(roh)}`;
  }

  public async leseWebseite(eingabe: string): Promise<BrowserReadErgebnis> {
    const zielUrl = this.normalisiereEingabeZuUrl(eingabe);
    let parsed: URL;
    try {
      parsed = new URL(zielUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Nur http/https erlaubt.');
      }
    } catch {
      return {
        ok: false,
        url: zielUrl,
        titel: 'Ungültige Adresse',
        domain: '',
        autoKiSchloss: false,
        bloecke: [],
        links: [],
        reinText: '',
        fehler: 'Adresse konnte nicht aufgelöst werden.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);

    try {
      const resp = await fetch(parsed.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) MatrixelOS/2.21 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'de-AT,de;q=0.9,en;q=0.8',
        },
      });
      clearTimeout(timer);

      const endUrl = resp.url || parsed.toString();
      const endHost = new URL(endUrl).hostname;
      const html = (await resp.text()).slice(0, 650_000);

      const hatPasswortFeld = /type\s*=\s*["']?password["']?/i.test(html);
      const istSensibleDomain = SENSITIVE_HOST_RE.test(endHost) || SENSITIVE_HOST_RE.test(endUrl);
      const autoKiSchloss = hatPasswortFeld || istSensibleDomain;
      const schlossGrund = hatPasswortFeld
        ? 'Login-/Passwortfeld erkannt – KI-Schloss automatisch verriegelt.'
        : istSensibleDomain
          ? 'Banking-/Konto-Seite erkannt – KI-Schloss automatisch verriegelt.'
          : undefined;

      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const titel = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : endHost;

      const ohneSkript = html
        .replace(/<(script|style|noscript|svg|nav|footer|iframe|form)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ');

      const bloecke: BrowserReadBlock[] = [];
      const blockRe = /<(h1|h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let m: RegExpExecArray | null;
      const gesehen = new Set<string>();
      while ((m = blockRe.exec(ohneSkript)) && bloecke.length < 95) {
        const tag = m[1].toLowerCase();
        const txt = decodeEntities(m[2].replace(/<[^>]+>/g, ' '));
        if (txt.length < (tag.startsWith('h') ? 3 : 22)) continue;
        if (gesehen.has(txt)) continue;
        gesehen.add(txt);
        bloecke.push({
          typ: tag === 'h1' ? 'h1' : tag === 'h2' || tag === 'h3' ? 'h2' : tag === 'li' ? 'li' : 'p',
          text: txt,
        });
      }

      if (bloecke.length === 0) {
        const fallback = decodeEntities(ohneSkript.replace(/<[^>]+>/g, ' ')).slice(0, 3500);
        if (fallback) bloecke.push({ typ: 'p', text: fallback });
      }

      const links: BrowserReadLink[] = [];
      const linkRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      const linkSeen = new Set<string>();
      while ((m = linkRe.exec(ohneSkript)) && links.length < 32) {
        const rawHref = m[1].trim();
        const label = decodeEntities(m[2].replace(/<[^>]+>/g, ' '));
        if (label.length < 4 || label.length > 95) continue;
        try {
          let resolved = new URL(rawHref, endUrl).toString();
          const u = new URL(resolved);
          const uddg = u.searchParams.get('uddg');
          if (uddg) resolved = decodeURIComponent(uddg);
          if (!/^https?:\/\//i.test(resolved) || linkSeen.has(resolved)) continue;
          linkSeen.add(resolved);
          links.push({ titel: label, url: resolved });
        } catch {}
      }

      const reinText = bloecke.map((b) => (b.typ === 'h1' || b.typ === 'h2' ? `\n## ${b.text}\n` : b.typ === 'li' ? `• ${b.text}` : b.text)).join('\n\n').trim();

      return {
        ok: true,
        url: endUrl,
        titel: titel || endHost,
        domain: endHost,
        autoKiSchloss,
        schlossGrund,
        bloecke,
        links,
        reinText: reinText.slice(0, 14_000),
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      return {
        ok: false,
        url: parsed.toString(),
        titel: parsed.hostname,
        domain: parsed.hostname,
        autoKiSchloss: SENSITIVE_HOST_RE.test(parsed.hostname),
        bloecke: [],
        links: [],
        reinText: '',
        fehler: err instanceof Error ? err.message : 'Webseite antwortet nicht oder Gerät ist offline.',
      };
    }
  }
}

export const linuxBrowserReaderEngine = new LinuxBrowserReaderEngine();
