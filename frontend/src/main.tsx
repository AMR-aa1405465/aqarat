import React, { Suspense, Component, ErrorInfo } from 'react';
import ReactDOM from 'react-dom/client';
import axios from 'axios';
import App from './App';
import './index.css';
import 'leaflet/dist/leaflet.css';

axios.defaults.withCredentials = true;

const RootFallback = () => (
  <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAF9F6', fontFamily: 'system-ui' }}>
    <p style={{ fontWeight: 700, color: '#0A0A0A' }}>Loading...</p>
  </div>
);

class ErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean; error?: Error }> {
  state = { hasError: false, error: undefined as Error | undefined };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', padding: 24, background: '#FAF9F6', fontFamily: 'system-ui', color: '#0A0A0A' }}>
          <h1 style={{ fontWeight: 800, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ overflow: 'auto', fontSize: 12 }}>Please refresh the page and try again.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<RootFallback />}>
        <App />
      </Suspense>
    </ErrorBoundary>
  </React.StrictMode>,
);
