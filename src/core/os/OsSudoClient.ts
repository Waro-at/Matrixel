import { defaultOsBenutzerDomain } from './OsBenutzerDomain';

export interface SudoAnfrageDetail {
  grund: string;
  resolve: (erfolg: boolean) => void;
}

export class OsSudoClient {
  private headers(json = true): Record<string, string> {
    return { ...defaultOsBenutzerDomain.gibAuthHeaders(json), 'X-Requested-With': 'Matrixel' };
  }

  public async gibStatus(): Promise<{ istAdmin: boolean; rolle: string; entsperrt: boolean; restSekunden: number }> {
    const r = await fetch('/api/os/sudo/status', { headers: this.headers(false), cache: 'no-store' });
    const j = await r.json();
    return {
      istAdmin: Boolean(j.istAdmin),
      rolle: String(j.rolle || 'gast'),
      entsperrt: Boolean(j.entsperrt),
      restSekunden: Number(j.restSekunden) || 0,
    };
  }

  public async entsperre(password: string, rememberMinutes = 5): Promise<{ ok: boolean; nachricht: string; restSekunden: number }> {
    const r = await fetch('/api/os/sudo/unlock', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ password, rememberMinutes }),
    });
    const j = await r.json();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('matrixel:sudo-changed'));
    return { ok: Boolean(j.ok), nachricht: String(j.nachricht || ''), restSekunden: Number(j.restSekunden) || 0 };
  }

  public async sperre(): Promise<void> {
    await fetch('/api/os/sudo/lock', { method: 'POST', headers: this.headers(true) });
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('matrixel:sudo-changed'));
  }

  public oeffnePasswortDialog(grund: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined') { resolve(false); return; }
      window.dispatchEvent(new CustomEvent<SudoAnfrageDetail>('matrixel:sudo-prompt', { detail: { grund, resolve } }));
    });
  }

  public async mitSudoWiederholung<T extends { ok: boolean; needSudo?: boolean }>(
    grund: string,
    aktion: () => Promise<T>
  ): Promise<T> {
    const ersterVersuch = await aktion();
    if (!ersterVersuch.needSudo) return ersterVersuch;
    const freigegeben = await this.oeffnePasswortDialog(grund);
    if (!freigegeben) return ersterVersuch;
    return aktion();
  }
}

export const defaultOsSudoClient = new OsSudoClient();
