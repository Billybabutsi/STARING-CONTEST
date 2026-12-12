import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interruption occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Uncaught Stare Duel error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#090B10] text-[#DCE1E8] flex items-center justify-center p-6">
          <div className="max-w-md w-full panel-carbon rounded-lg p-7 space-y-5">
            <div className="space-y-1.5">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#FF3D59]">
                Connection Interrupted
              </p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#DCE1E8]">
                Arena Session Interrupted
              </h1>
            </div>
            <p className="text-xs text-[#8E97A6] leading-relaxed">
              We encountered an unexpected interruption while synchronizing your arena session. Reload to restore your connection.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="btn-arena-primary w-full py-3 px-5 rounded-md text-xs font-semibold uppercase tracking-wider text-[#DCE1E8]"
            >
              Return to Arena
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
