import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button.tsx';

/**
 * Catches a crash while drawing part of the app, so one broken piece shows what went wrong instead
 * of the whole screen going white (2026-12-16, the user: "when you click on your profile the screen
 * goes white and you have to refresh"). The error's message is shown so it can be reported. Try
 * again draws the piece again; it also resets on its own when `resetKey` changes (the page you're on).
 */
type Props = { children: ReactNode; resetKey?: string; compact?: boolean };
type State = { error: Error | null; key: string | undefined };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // Moving to another page clears the error.
    return props.resetKey !== state.key ? { key: props.resetKey, error: null } : null;
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Tailwind crashed drawing this:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const compact = this.props.compact;
    return (
      <div role="alert" className={compact ? 'rounded-[4px] border border-cloud-300 bg-paper px-4 py-4' : 'mx-auto max-w-xl px-4 py-16'}>
        <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-muted">Something broke</p>
        <p className={`${compact ? 'mt-1 text-lg' : 'mt-2 text-3xl'} font-display font-semibold leading-tight text-ink`}>This part couldn&rsquo;t load.</p>
        <p className="mt-2 break-words font-mono text-[12px] text-ink-muted">{error.message || error.name}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => this.setState({ error: null })}>
            Try again
          </Button>
          <Button size="sm" variant="secondary" onClick={() => location.reload()}>
            Reload
          </Button>
        </div>
      </div>
    );
  }
}
