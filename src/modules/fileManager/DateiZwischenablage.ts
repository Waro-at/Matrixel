import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';

export interface DateiClipboardEintrag {
  relPath: string;
  name: string;
  isDir: boolean;
  mode: 'copy' | 'move';
  timestamp: number;
}

export interface AngepinnterSchnellOrt {
  relPath: string;
  label: string;
}

const FAVORITEN_KEY = 'mx.fm.pinnedFolders.v1';

/**
 * Reaktive, instanzübergreifende OOP-Zwischenablage & Favoriten-Verwaltung
 * für alle gleichzeitig geöffneten Matrixel-Dateimanager-Fenster.
 */
export class MatrixelDateiZwischenablage {
  private eintrag: DateiClipboardEintrag | null = null;
  private readonly listeners = new Set<() => void>();

  public gibEintrag(): DateiClipboardEintrag | null {
    return this.eintrag;
  }

  public merke(relPath: string, name: string, isDir: boolean, mode: 'copy' | 'move'): void {
    this.eintrag = { relPath, name, isDir, mode, timestamp: Date.now() };
    this.benachrichtige();
  }

  public leere(): void {
    if (!this.eintrag) return;
    this.eintrag = null;
    this.benachrichtige();
  }

  public gibFavoriten(): AngepinnterSchnellOrt[] {
    const paket = defaultOsZustandsClient.leseSynchron<AngepinnterSchnellOrt[]>('user', FAVORITEN_KEY);
    return Array.isArray(paket?.data) ? paket.data : [];
  }

  public istFavorit(relPath: string): boolean {
    const clean = relPath.trim().replace(/^\/+|\/+$/g, '');
    return this.gibFavoriten().some((f) => f.relPath === clean);
  }

  public toggleFavorit(relPath: string, label?: string): boolean {
    const clean = relPath.trim().replace(/^\/+|\/+$/g, '');
    if (!clean) return false;
    const aktuelle = this.gibFavoriten();
    const existiert = aktuelle.some((f) => f.relPath === clean);
    const neu = existiert
      ? aktuelle.filter((f) => f.relPath !== clean)
      : [
          ...aktuelle,
          {
            relPath: clean,
            label: label || clean.split('/').pop() || clean,
          },
        ];
    void defaultOsZustandsClient.schreibe('user', FAVORITEN_KEY, neu);
    this.benachrichtige();
    return !existiert;
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private benachrichtige(): void {
    for (const fn of this.listeners) fn();
  }
}

export const defaultDateiZwischenablage = new MatrixelDateiZwischenablage();
