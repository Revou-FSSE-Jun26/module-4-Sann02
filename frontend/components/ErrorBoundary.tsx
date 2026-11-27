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
      <div role="alert" className="m-6 rounded-lg bg-red-50 p-6 text-red-800">
        <p className="font-medium">Something went wrong.</p>
        <button type="button" className="mt-3 underline" onClick={() => this.setState({ hasError: false })}>
          Try again
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
