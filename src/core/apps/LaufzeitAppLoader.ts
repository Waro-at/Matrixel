import React from 'react';
import type { MatrixelAppKomponentenProps } from './AppRegistry';
import type { MatrixelAppRecht } from './MatrixelMiniSdk';

export interface ServerLaufzeitAppInfo {
  id: string;
  titel: string;
  icon: string;
  beschreibung?: string;
  version: string;
  erlaubteSpalten: string[];
  rechte: MatrixelAppRecht[];
  hatCode: boolean;
  mehrfachInstanz?: boolean;
}

export interface AppSnapshotEintrag {
  name: string;
  erstelltAm: number;
}

/**
 * OOP-Client für alle Laufzeit-Steckdosen-Apps (Liste, Live-Kompilierung, Snapshots & Zeitreise).
 * Kann für eigene Server-Endpunkte oder Offline-Caches per Vererbung erweitert werden.
 */
export class LaufzeitAppLoader {
  protected readonly basisUrl: string;

  constructor(basisUrl = '/api/apps') {
    this.basisUrl = basisUrl.replace(/\/+$/, '');
  }

  public async ladeListe(): Promise<{
    ok: boolean;
    appsRoot: string;
    apps: ServerLaufzeitAppInfo[];
    error?: string;
  }> {
    try {
      const res = await fetch(this.basisUrl, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        return { ok: false, appsRoot: '', apps: [], error: data?.error || `HTTP ${res.status}` };
      }
      return {
        ok: true,
        appsRoot: String(data.appsRoot || ''),
        apps: Array.isArray(data.apps) ? data.apps : [],
      };
    } catch (err) {
      return {
        ok: false,
        appsRoot: '',
        apps: [],
        error: err instanceof Error ? err.message : 'Server nicht erreichbar',
      };
    }
  }

  public async ladeKomponente(
    appId: string
  ): Promise<
    { ok: true; Komponente: React.ComponentType<MatrixelAppKomponentenProps> } | { ok: false; error: string }
  > {
    try {
      const res = await fetch(`${this.basisUrl}/${encodeURIComponent(appId)}/bundle.js`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          if (j?.error) msg = String(j.error);
        } catch {
          // kein JSON
        }
        return { ok: false, error: msg };
      }
      const code = await res.text();
      const modul = { exports: {} as Record<string, unknown> };
      const requireShim = (name: string) => {
        if (name === 'react') return React;
        throw new Error(`Unbekannter Import in Steckdosen-App: "${name}" (nur "react" & Mini-SDK erlaubt).`);
      };
      const fn = new Function('React', 'require', 'module', 'exports', code);
      fn(React, requireShim, modul, modul.exports);

      const Komponente = (modul.exports.default || modul.exports.App) as
        | React.ComponentType<MatrixelAppKomponentenProps>
        | undefined;
      if (typeof Komponente !== 'function') {
        return {
          ok: false,
          error: 'Die App exportiert keine gültige React-Komponente (export default function ...).',
        };
      }
      return { ok: true, Komponente };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public async listeSnapshots(appId: string): Promise<AppSnapshotEintrag[]> {
    try {
      const res = await fetch(`${this.basisUrl}/${encodeURIComponent(appId)}/snapshots`, { cache: 'no-store' });
      const data = await res.json();
      return Array.isArray(data?.snapshots) ? data.snapshots : [];
    } catch {
      return [];
    }
  }

  public async erstelleSnapshot(appId: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`${this.basisUrl}/${encodeURIComponent(appId)}/snapshot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      return res.ok && data?.ok ? { ok: true } : { ok: false, error: data?.error || `HTTP ${res.status}` };
    } catch {
      return { ok: false, error: 'Server für Snapshot nicht erreichbar.' };
    }
  }

  public async stelleSnapshotWiederHer(
    appId: string,
    snapshotName?: string
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`${this.basisUrl}/${encodeURIComponent(appId)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshotName ? { snapshotName } : {}),
      });
      const data = await res.json();
      return res.ok && data?.ok ? { ok: true } : { ok: false, error: data?.error || `HTTP ${res.status}` };
    } catch {
      return { ok: false, error: 'Server für Zeitreise nicht erreichbar.' };
    }
  }
}

export const defaultLaufzeitAppLoader = new LaufzeitAppLoader();

// Abwärtskompatible Wrapper
export const ladeLaufzeitAppListe = () => defaultLaufzeitAppLoader.ladeListe();
export const ladeLaufzeitAppKomponente = (appId: string) => defaultLaufzeitAppLoader.ladeKomponente(appId);
