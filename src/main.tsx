import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { RENDER_BACKEND_URL } from './lib/renderBridge';
import './index.css';

// Keep the Render server awake while the game is open (ping every 40 seconds).
const pingServer = () => {
  fetch(`${RENDER_BACKEND_URL}/api/health`, { cache: 'no-store' }).catch(() => {});
};
pingServer();
setInterval(pingServer, 40 * 1000);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
