import React from 'react';
import { createRoot } from 'react-dom/client';
import LandingPage from './landingpage';

type LandingErrorBoundaryState = {
  hasError: boolean;
  message: string;
};

class LandingErrorBoundary extends React.Component<{ children: React.ReactNode }, LandingErrorBoundaryState> {
  state: LandingErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): LandingErrorBoundaryState {
    const message = error instanceof Error ? error.message : 'Unknown landing render error';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    console.error('Landing page render failed:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '32px', fontFamily: 'Inter, system-ui, sans-serif' }}>
          <h1 style={{ marginBottom: '12px' }}>Landing page failed to render</h1>
          <p style={{ marginBottom: '8px' }}>Check browser console for the exact stack trace.</p>
          <code>{this.state.message}</code>
        </div>
      );
    }

    return this.props.children;
  }
}

const root = document.getElementById('root');

if (!root) {
  throw new Error('Landing root element not found');
}

createRoot(root).render(
  <React.StrictMode>
    <LandingErrorBoundary>
      <LandingPage />
    </LandingErrorBoundary>
  </React.StrictMode>
);
