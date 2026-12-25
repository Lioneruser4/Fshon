import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Keep the hosting server awake while the game is open.
const pingServer = () => {
  fetch('/api/health', { cache: 'no-store' }).catch(() => {});
};
pingServer();
setInterval(pingServer, 4 * 60 * 1000);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
