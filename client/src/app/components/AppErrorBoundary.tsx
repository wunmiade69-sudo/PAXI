/**
 * PAXI resilience guard: preserve the user-authored interface during normal
 * operation and show a minimal recovery state only when React cannot render.
 */
import { Component, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  public override state: AppErrorBoundaryState = { hasError: false };

  /** Preserve Telegram launch data while forcing a fresh document request. */
  private handleReload = (): void => {
    try {
      const retryUrl = new URL(window.location.href);
      retryUrl.searchParams.set('paxi_retry', String(Date.now()));
      window.location.replace(retryUrl.toString());
    } catch {
      window.location.reload();
    }
  };

  public static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error): void {
    // No external collector is assumed to redact messages, URLs or stack data.
    const name = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError']
      .includes(error.name) ? error.name : 'Error';
    console.error('[PAXI] Unhandled render failure', {
      name,
    });
  }

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="flex min-h-full flex-col items-center justify-center bg-ink px-6 text-center text-paper">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-danger/50 bg-surface text-2xl" aria-hidden="true">
          !
        </div>
        <h1 className="mt-6 font-display text-xl font-semibold">PAXI could not finish loading</h1>
        <p className="mt-2 max-w-xs text-sm text-mist">
          Please close the Mini App and open it again from the PAXI bot.
        </p>
        <button
          type="button"
          onClick={this.handleReload}
          className="mt-8 rounded-full bg-gold px-8 py-3 text-sm font-semibold text-ink transition-transform duration-150 hover:brightness-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          Reload PAXI
        </button>
      </main>
    );
  }
}
