import React from 'react';
import { translateGlobal } from '../i18n/LanguageContext';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isRestoring: boolean;
  restoreFeedback: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isRestoring: false,
      restoreFeedback: '',
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : translateGlobal('errorBoundary.unknown'),
    };
  }

  private handleRestoreStable = async () => {
    if (this.state.isRestoring) return;
    this.setState({ isRestoring: true, restoreFeedback: '' });
    try {
      const response = await fetch('/api/workbench/restore-stable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'matrixel' },
        body: JSON.stringify({}),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        this.setState({
          isRestoring: false,
          restoreFeedback: data.error || translateGlobal('errorBoundary.restoreFailed'),
        });
        return;
      }
      window.location.reload();
    } catch {
      this.setState({
        isRestoring: false,
        restoreFeedback: translateGlobal('errorBoundary.restoreServerError'),
      });
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#131314] text-[#E3E3E3] p-6">
          <div className="max-w-lg w-full rounded-2xl bg-[#1E1F20] border border-white/10 p-6 space-y-4">
            <h1 className="text-lg font-semibold">{translateGlobal('errorBoundary.title')}</h1>
            <p className="text-sm text-[#C4C7C5]">{this.state.errorMessage}</p>
            {this.state.restoreFeedback && (
              <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                {this.state.restoreFeedback}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-[#A8C7FA] text-[#062E6F] px-4 py-2 text-sm font-medium hover:brightness-105 transition"
              >
                {translateGlobal('errorBoundary.reload')}
              </button>
              <button
                type="button"
                disabled={this.state.isRestoring}
                onClick={this.handleRestoreStable}
                className="rounded-xl bg-emerald-400 text-emerald-950 px-4 py-2 text-sm font-semibold hover:bg-emerald-300 disabled:opacity-60 transition"
              >
                {this.state.isRestoring
                  ? translateGlobal('errorBoundary.restoringBtn')
                  : translateGlobal('errorBoundary.restoreBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.clear();
                    // Only remove volatile UI/draft flags — never touch chats, memory, settings, or API keys
                    const volatilePrefixes = ['matrixel.ui.', 'matrixel.draft.', 'matrixel.transient.'];
                    const keysToRemove: string[] = [];
                    for (let i = 0; i < localStorage.length; i += 1) {
                      const k = localStorage.key(i);
                      if (k && volatilePrefixes.some((p) => k.startsWith(p))) {
                        keysToRemove.push(k);
                      }
                    }
                    for (const k of keysToRemove) {
                      localStorage.removeItem(k);
                    }
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="rounded-xl border border-white/15 px-4 py-2 text-sm font-medium hover:bg-white/5 transition"
              >
                {translateGlobal('errorBoundary.resetCache')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
