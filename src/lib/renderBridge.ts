/**
 * Silent background Render health bridge.
 * Keeps the game 100% playable offline when the Render backend is sleeping/down
 * and silently triggers a cloud sync callback the moment connectivity returns.
 * Never exposes status badges, logs, or banners to players.
 */
export const RENDER_BACKEND_URL = 'https://fshon.onrender.com';

const CHECK_INTERVAL_MS = 45_000;
const REQUEST_TIMEOUT_MS = 5_000;

async function pingRenderHealth(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${RENDER_BACKEND_URL}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function startSilentRenderBridge(onOnlineSync: () => void): () => void {
  let active = true;
  let lastOnline = false;

  const probe = async (forceTrigger = false) => {
    const reachable = await pingRenderHealth();
    if (!active) return;
    if (reachable && (!lastOnline || forceTrigger)) {
      onOnlineSync();
    }
    lastOnline = reachable;
  };

  void probe(true);

  const intervalId = window.setInterval(() => {
    void probe(false);
  }, CHECK_INTERVAL_MS);

  const handleBrowserOnline = () => {
    void probe(true);
  };
  const handleVisibility = () => {
    if (!document.hidden) {
      void probe(true);
    }
  };

  window.addEventListener('online', handleBrowserOnline);
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    active = false;
    window.clearInterval(intervalId);
    window.removeEventListener('online', handleBrowserOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
