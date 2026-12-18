import type React from 'react';
import type { MatrixelAppDockModus, MatrixelAppRecht, MatrixelMiniSdk } from './MatrixelMiniSdk';

export interface MatrixelAppManifest {
  /** Eindeutige App-ID (z. B. "universal-vorschau", "mediaplayer") */
  id: string;
  /** Anzeigename im Schreibtisch & Dock */
  titel: string;
  /** Symbol / Emoji */
  icon: string;
  /** Kurze Beschreibung für Nutzer & KI */
  beschreibung: string;
  /** Version der App */
  version: string;
  /** Erlaubte Andock-Modi */
  erlaubteSpalten: MatrixelAppDockModus[];
  /** Benötigte Mini-SDK-Rechte */
  rechte: MatrixelAppRecht[];
  /** Herkunft: Kern-Modul oder User-Space (~/Matrixel/apps/) */
  herkunft: 'kern' | 'userspace';
}

export interface MatrixelAppKomponentenProps {
  sdk: MatrixelMiniSdk;
  startDateiPfad?: string;
}

export interface RegistrierteMatrixelApp {
  manifest: MatrixelAppManifest;
  komponente: React.ComponentType<MatrixelAppKomponentenProps>;
}

/**
 * Zentrale Steckdose (Auto-Discovery & Verwaltung) für alle Matrixel-OS Apps.
 * Jede neue App meldet sich hier mit ihrem Manifest an – ohne zentrale if/else-Weichen.
 */
export class MatrixelAppRegistry {
  private readonly apps = new Map<string, RegistrierteMatrixelApp>();
  private readonly zuhoerer = new Set<() => void>();

  public registriere(eintrag: RegistrierteMatrixelApp): void {
    this.apps.set(eintrag.manifest.id, eintrag);
    this.benachrichtige();
  }

  public entferne(appId: string): boolean {
    const entfernt = this.apps.delete(appId);
    if (entfernt) this.benachrichtige();
    return entfernt;
  }

  public gibNachId(appId: string): RegistrierteMatrixelApp | undefined {
    return this.apps.get(appId);
  }

  public gibAlle(): RegistrierteMatrixelApp[] {
    return Array.from(this.apps.values());
  }

  public subscribe(listener: () => void): () => void {
    this.zuhoerer.add(listener);
    return () => {
      this.zuhoerer.delete(listener);
    };
  }

  private benachrichtige(): void {
    for (const fn of this.zuhoerer) {
      try {
        fn();
      } catch {
        // Listener-Fehler isolieren
      }
    }
  }
}

export const defaultAppRegistry = new MatrixelAppRegistry();
