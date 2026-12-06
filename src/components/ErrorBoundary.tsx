import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

interface Props {
  children: React.ReactNode;
}

export class ErrorBoundary extends React.Component<Props, State> {
  declare props: Readonly<Props>;
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed.error) {
        if (parsed.error.toLowerCase().includes('quota exceeded')) {
          message = 'Daily cloud sync quota exceeded. Quota resets at midnight Pacific time.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message = 'Unable to sync because account permissions could not be verified. Please sign out and sign back in.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error): void {
    console.error('Application boundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="ambient-canvas min-h-screen flex items-center justify-center p-6">
        <div className="glass-surface max-w-md w-full rounded-2xl p-6 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-semibold text-zinc-100">
              Something went wrong
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">{this.state.message}</p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-100 text-zinc-950 text-sm font-medium hover:bg-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100"
          >
            <RotateCcw className="w-4 h-4" />
            Reload dashboard
          </button>
        </div>
      </div>
    );
  }
}

interface SectionBoundaryProps {
  sectionName: string;
  children: React.ReactNode;
}

interface SectionBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Isolates a single dashboard section so an unexpected runtime error cannot blank the whole page.
 */
export class SectionErrorBoundary extends React.Component<
  SectionBoundaryProps,
  SectionBoundaryState
> {
  declare props: Readonly<SectionBoundaryProps>;
  declare setState: React.Component<SectionBoundaryProps, SectionBoundaryState>['setState'];
  state: SectionBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): SectionBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected display error.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error(`Section error in ${this.props.sectionName}:`, error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <section
        role="alert"
        aria-label={`${this.props.sectionName} error`}
        className="glass-surface rounded-2xl px-5 py-4 flex items-center justify-between gap-4 border border-rose-500/25"
      >
        <div className="flex items-center gap-3 min-w-0">
          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-100">
              {this.props.sectionName} couldn&apos;t load
            </p>
            <p className="text-xs text-zinc-400 truncate">{this.state.message}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => this.setState({ hasError: false, message: '' })}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-100 shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Retry
        </button>
      </section>
    );
  }
}
