import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  err: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { err: null };

  static getDerivedStateFromError(err: Error): State {
    return { err };
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    console.error('error boundary caught', err, info);
  }

  render() {
    if (this.state.err) {
      return (
        <div className="error-page">
          <h1>Something went wrong</h1>
          <pre>{this.state.err.message}</pre>
          <button onClick={() => this.setState({ err: null })}>Try again</button>
        </div>
      );
    }
    return this.props.children;
  }
}
