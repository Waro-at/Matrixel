import type {
  IOsSpeicherTreiber,
  OsSpeicherBereich,
  OsSpeicherPaket,
  OsTreiberKontext,
} from './IOsSpeicherTreiber';

/**
 * Verbindet das Frontend direkt mit der echten Linux-SSD-Persistenz (/api/os/store/...).
 * Nutzt auf PC/Pi latenzfreie relative Routen und auf Android-APK bei Bedarf den Heim-Server.
 */
export class OsServerSsdTreiber implements IOsSpeicherTreiber {
  public readonly treiberName = 'linux-ssd';
  private serverErreichbar: boolean | null = null;
  private letzterFehlerZeitpunkt = 0;

  private ermittleBasisUrl(): string | null {
    if (typeof window === 'undefined') return null;
    const proto = window.location.protocol;
    const host = window.location.hostname;

    // Auf Android Capacitor-WebView existiert kein lokaler Node-Server unter window.location.origin
    const istCapacitorWebView =
      proto === 'capacitor:' ||
      (host === 'localhost' && !window.location.port && /Android/i.test(navigator.userAgent));

    if (!istCapacitorWebView) {
      return '';
    }

    try {
      const syncUrl = (window.localStorage.getItem('mx.memdb.syncUrl') || '').trim();
      if (syncUrl.startsWith('http://') || syncUrl.startsWith('https://')) {
        return syncUrl.replace(/\/+$/, '');
      }
    } catch {
      // Ignoriere Lesefehler
    }
    return null;
  }

  private baueHeader(kontext: OsTreiberKontext, mitJson = false): Record<string, string> {
    const headers: Record<string, string> = {
      'X-Matrixel-Client': 'os-v1',
      'X-Matrixel-User': kontext.userId || 'walter',
    };
    if (kontext.sessionToken) {
      headers['X-Matrixel-Session'] = kontext.sessionToken;
    }
    if (mitJson) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }

  private darfVersuchen(): boolean {
    if (this.serverErreichbar === false && Date.now() - this.letzterFehlerZeitpunkt < 15_000) {
      return false;
    }
    return true;
  }

  public async lese<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): Promise<OsSpeicherPaket<T> | null> {
    const basis = this.ermittleBasisUrl();
    if (basis === null || !this.darfVersuchen()) return null;

    try {
      const res = await fetch(
        `${basis}/api/os/store/${encodeURIComponent(bereich)}/${encodeURIComponent(schluessel)}`,
        {
          method: 'GET',
          headers: this.baueHeader(kontext),
          cache: 'no-store',
        }
      );
      if (!res.ok) {
        if (res.status >= 500 || res.status === 404) {
          this.serverErreichbar = false;
          this.letzterFehlerZeitpunkt = Date.now();
        }
        return null;
      }
      this.serverErreichbar = true;
      const json = (await res.json()) as {
        ok?: boolean;
        exists?: boolean;
        doc?: OsSpeicherPaket<T>;
      };
      if (json.ok && json.exists && json.doc) {
        return json.doc;
      }
      return null;
    } catch {
      this.serverErreichbar = false;
      this.letzterFehlerZeitpunkt = Date.now();
      return null;
    }
  }

  public async schreibe<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    daten: T,
    updatedAt: number,
    kontext: OsTreiberKontext
  ): Promise<boolean> {
    const basis = this.ermittleBasisUrl();
    if (basis === null || !this.darfVersuchen()) return false;

    try {
      const res = await fetch(
        `${basis}/api/os/store/${encodeURIComponent(bereich)}/${encodeURIComponent(schluessel)}`,
        {
          method: 'PUT',
          headers: this.baueHeader(kontext, true),
          body: JSON.stringify({ data: daten, updatedAt }),
        }
      );
      if (res.ok) {
        this.serverErreichbar = true;
        return true;
      }
      return false;
    } catch {
      this.serverErreichbar = false;
      this.letzterFehlerZeitpunkt = Date.now();
      return false;
    }
  }

  public async loesche(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): Promise<boolean> {
    const basis = this.ermittleBasisUrl();
    if (basis === null || !this.darfVersuchen()) return false;

    try {
      const res = await fetch(
        `${basis}/api/os/store/${encodeURIComponent(bereich)}/${encodeURIComponent(schluessel)}`,
        {
          method: 'DELETE',
          headers: this.baueHeader(kontext),
        }
      );
      return res.ok;
    } catch {
      return false;
    }
  }
}
