import React from 'react';

export interface AppFrameProps {
  /** Eindeutige Modul-/App-ID (z. B. "easel", "whiteboard", "notes-todo") */
  appId: string;
  /** Anzeigename für die Schutz-Karte im Fehlerfall */
  titel: string;
  /** Optionales Symbol/Emoji */
  icon?: string;
  /** Optionaler Schließen-Callback (z. B. zurück zum Schreibtisch) */
  onClose?: () => void;
  children: React.ReactNode;
}

interface AppFrameState {
  hatFehler: boolean;
  fehlerText: string;
  reloadZaehler: number;
}

/**
 * Universelle Absturz-Schutzkapsel (React Error Boundary) für alle Matrixel-OS Module
 * und künftige Steckdosen-Apps (Säule 1: Kern vs. User-Space).
 * Verhindert, dass ein Fehler in einer App jemals den Matrixel-Kern oder Chat mitreißt.
 */
export class AppFrame extends React.Component<AppFrameProps, AppFrameState> {
  public state: AppFrameState = {
    hatFehler: false,
    fehlerText: '',
    reloadZaehler: 0,
  };

  public static getDerivedStateFromError(error: unknown): Partial<AppFrameState> {
    const msg =
      error instanceof Error
        ? error.message || error.name
        : typeof error === 'string'
        ? error
        : 'Unbekannter Modul-Fehler';
    return { hatFehler: true, fehlerText: msg };
  }

  public componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[Matrixel AppFrame:${this.props.appId}] Modul abgefangen:`, error, info.componentStack);
  }

  private handleNeuLaden = (): void => {
    this.setState((prev) => ({
      hatFehler: false,
      fehlerText: '',
      reloadZaehler: prev.reloadZaehler + 1,
    }));
  };

  public render(): React.ReactNode {
    if (this.state.hatFehler) {
      return (
        <div
          className="w-full h-full flex items-center justify-center p-6"
          style={{ background: 'var(--mx-surface, #0f172a)', color: 'var(--mx-text, #f8fafc)' }}
        >
          <div
            className="max-w-md w-full p-6 border shadow-lg flex flex-col gap-3"
            style={{
              borderRadius: 'var(--mx-radius-card, 1rem)',
              borderColor: 'var(--mx-border, rgba(148,163,184,0.28))',
              background: 'var(--mx-card-bg, rgba(30,41,59,0.92))',
            }}
          >
            <div className="flex items-center gap-2 text-base font-semibold">
              <span>{this.props.icon || '🛡️'}</span>
              <span>Schutzkapsel: {this.props.titel}</span>
            </div>
            <p className="text-xs opacity-80 leading-relaxed">
              Dieses Modul hat einen Fehler gemeldet und wurde sicher isoliert. Dein Matrixel-Kern, Chat und deine Daten laufen ungestört weiter.
            </p>
            {this.state.fehlerText && (
              <pre className="text-[11px] p-2.5 rounded-lg bg-black/25 overflow-x-auto whitespace-pre-wrap break-words opacity-90">
                {this.state.fehlerText}
              </pre>
            )}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleNeuLaden}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
              >
                🔄 Modul neu laden
              </button>
              {this.props.onClose && (
                <button
                  type="button"
                  onClick={this.props.onClose}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-600/70 hover:bg-slate-600 text-white transition-colors"
                >
                  ✕ Schließen
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.reloadZaehler}>{this.props.children}</React.Fragment>;
  }
}
