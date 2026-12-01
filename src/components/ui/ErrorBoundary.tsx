import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StatusCard } from './StatusCard';

interface State {
  hasError: boolean;
}

/** Catches unexpected rendering errors so one broken component doesn't blank the whole site. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unexpected error', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center px-md">
        <StatusCard
          className="w-full"
          icon="error"
          title="This page hit a problem."
          text="Reload to try again. If it keeps happening, go back to the feed."
          action={
            <div className="flex flex-wrap justify-center gap-sm">
              <button type="button" className="btn-primary py-2.5" onClick={() => window.location.reload()}>
                Reload page
              </button>
              <a href="/" className="btn-secondary py-2.5">
                Go to the feed
              </a>
            </div>
          }
        />
      </div>
    );
  }
}
