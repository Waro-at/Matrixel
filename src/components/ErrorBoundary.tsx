import React from 'react';
import { translateGlobal } from '../i18n/LanguageContext';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : translateGlobal('errorBoundary.unknown'),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#131314] text-[#E3E3E3] p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#1E1F20] border border-white/10 p-6 space-y-4">
            <h1 className="text-lg font-semibold">{translateGlobal('errorBoundary.title')}</h1>
            <p className="text-sm text-[#C4C7C5]">{this.state.errorMessage}</p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-[#A8C7FA] text-[#062E6F] px-4 py-2 text-sm font-medium"
              >
                {translateGlobal('errorBoundary.reload')}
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
                className="rounded-xl border border-white/15 px-4 py-2 text-sm font-medium"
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
