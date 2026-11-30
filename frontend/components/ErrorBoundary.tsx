'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Catches render-time crashes; API errors are handled by useErrorHandler. */
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI crash', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div role="alert" className="stock page my-10 max-w-xl p-6 text-print">
        <p className="text-lg font-semibold">Something went wrong.</p>
        <button type="button" className="link mt-3 rounded-input" onClick={() => this.setState({ hasError: false })}>
          Try again
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
