import React from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { Buffer } from 'buffer';
import { manifestUrl } from './manifest';

globalThis.Buffer = Buffer;

class StartupErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('Failed to render TON-Coin', error);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="startup">
          <section className="startup-card">
            <h1>TON-Coin</h1>
            <p role="alert">Unable to load TON-Coin. Please reload the page and check your connection.</p>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

async function start() {
  const rootElement = document.getElementById('root');
  if (!rootElement) throw new Error('App root element not found');

  const [{ TonConnectUIProvider }, { App }] = await Promise.all([
    import('@tonconnect/ui-react'),
    import('./App'),
  ]);

  createRoot(rootElement).render(
    <React.StrictMode>
      <StartupErrorBoundary>
        <TonConnectUIProvider manifestUrl={manifestUrl(window.location.origin, import.meta.env.BASE_URL)} analytics={{ mode: 'off' }}>
          <App />
        </TonConnectUIProvider>
      </StartupErrorBoundary>
    </React.StrictMode>,
  );
}

void start().catch((error: unknown) => {
  console.error('Failed to start TON-Coin', error);
  const status = document.getElementById('startup-status');
  if (status) status.textContent = 'Unable to load TON-Coin. Please reload the page and check your connection.';
});
