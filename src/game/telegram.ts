import { PlayerProfile } from './types';

interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
}

interface TelegramCloudStorage {
  getItem: (key: string, cb: (err: Error | null, value?: string) => void) => void;
  setItem: (key: string, value: string, cb?: (err: Error | null, ok?: boolean) => void) => void;
}

interface TelegramInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramWebApp {
  initData?: string;
  initDataUnsafe?: { user?: TelegramUser };
  platform?: string;
  version?: string;
  safeAreaInset?: TelegramInset;
  contentSafeAreaInset?: TelegramInset;
  isVersionAtLeast?: (version: string) => boolean;
  onEvent?: (eventType: string, cb: () => void) => void;
  ready?: () => void;
  expand?: () => void;
  requestFullscreen?: () => void;
  disableVerticalSwipes?: () => void;
  lockOrientation?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  CloudStorage?: TelegramCloudStorage;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  try {
    const wa = window.Telegram?.WebApp;
    if (!wa) return null;
    return wa;
  } catch {
    return null;
  }
}

export function isRunningInTelegram(): boolean {
  const wa = getTelegramWebApp();
  return Boolean(wa && (wa.initDataUnsafe?.user?.id || (wa.initData && wa.initData.length > 0)));
}

function applyTelegramInsets(wa: TelegramWebApp): void {
  try {
    const root = document.documentElement;
    const safeTop = Math.max(0, wa.safeAreaInset?.top ?? 0);
    const contentTop = Math.max(0, wa.contentSafeAreaInset?.top ?? 0);
    const safeBottom = Math.max(0, wa.safeAreaInset?.bottom ?? 0);
    const contentBottom = Math.max(0, wa.contentSafeAreaInset?.bottom ?? 0);
    const isLandscape = window.innerWidth > window.innerHeight;
    const inTg = isRunningInTelegram();
    const minTgTop = inTg ? (isLandscape ? 58 : 96) : 0;
    const minTgBottom = inTg ? (isLandscape ? 10 : 14) : 0;
    const totalTop = Math.max(minTgTop, safeTop + contentTop);
    const totalBottom = Math.max(minTgBottom, safeBottom + contentBottom);
    root.style.setProperty('--tg-top-inset', `${Math.round(totalTop)}px`);
    root.style.setProperty('--tg-bottom-inset', `${Math.round(totalBottom)}px`);
  } catch {
    // ignore
  }
}

export function initTelegramViewport(): void {
  const wa = getTelegramWebApp();
  if (wa) {
    try {
      wa.ready?.();
      wa.expand?.();
      const supports = (ver: string) =>
        typeof wa.isVersionAtLeast === 'function' ? wa.isVersionAtLeast(ver) : false;

      if (supports('6.1')) {
        wa.setHeaderColor?.('#062133');
        wa.setBackgroundColor?.('#062133');
      }
      if (supports('7.7')) {
        wa.disableVerticalSwipes?.();
      }
      if (supports('8.0')) {
        wa.requestFullscreen?.();
      }
      applyTelegramInsets(wa);
      wa.onEvent?.('safeAreaChanged', () => applyTelegramInsets(wa));
      wa.onEvent?.('contentSafeAreaChanged', () => applyTelegramInsets(wa));
      wa.onEvent?.('viewportChanged', () => applyTelegramInsets(wa));
      wa.onEvent?.('fullscreenChanged', () => applyTelegramInsets(wa));
      window.addEventListener('resize', () => applyTelegramInsets(wa));
    } catch {
      // safe fallback for older Telegram clients
    }
  }

  // Request landscape orientation on supported mobile WebViews
  try {
    const ori = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (ori && typeof ori.lock === 'function') {
      ori.lock('landscape').catch(() => {
        // ignore if unsupported or requires user gesture
      });
    }
  } catch {
    // ignore
  }
}

export function requestLandscapeLock(): void {
  try {
    const ori = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (ori && typeof ori.lock === 'function') {
      ori.lock('landscape').catch(() => {});
    }
  } catch {
    // ignore
  }
}

function parseTelegramUserFromUrl(): TelegramUser | null {
  try {
    const sources = [window.location.hash.replace(/^#/, ''), window.location.search.replace(/^\?/, '')];
    for (const raw of sources) {
      if (!raw || !raw.includes('tgWebAppData')) continue;
      const outer = new URLSearchParams(raw);
      const dataStr = outer.get('tgWebAppData');
      if (!dataStr) continue;
      const inner = new URLSearchParams(dataStr);
      const userJson = inner.get('user');
      if (!userJson) continue;
      const parsed = JSON.parse(userJson) as TelegramUser;
      if (parsed && parsed.id) return parsed;
    }
  } catch {
    // ignore malformed URL data
  }
  return null;
}

export function getTelegramProfile(): PlayerProfile | null {
  const wa = getTelegramWebApp();
  const u = wa?.initDataUnsafe?.user ?? parseTelegramUserFromUrl();
  if (!u || !u.id) return null;
  const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
  const cleanId = String(u.id).replace(/[^\d]/g, '').slice(0, 24);
  const cleanUser = (u.username ?? '').replace(/^@+/, '').trim().slice(0, 32);
  return {
    id: `tg_${cleanId}`,
    name: (fullName || cleanUser || `Oyuncu ${cleanId}`).slice(0, 40),
    username: cleanUser || undefined,
    telegramId: cleanId,
    telegramUsername: cleanUser || undefined,
    source: 'telegram',
    createdAt: Date.now(),
  };
}

export function getTelegramLanguageCode(): string | null {
  const wa = getTelegramWebApp();
  return wa?.initDataUnsafe?.user?.language_code ?? parseTelegramUserFromUrl()?.language_code ?? null;
}

export function readTelegramCloud(key: string): Promise<string | null> {
  return new Promise((resolve) => {
    const cs = getTelegramWebApp()?.CloudStorage;
    if (!cs || !isRunningInTelegram()) {
      resolve(null);
      return;
    }
    try {
      cs.getItem(key, (err, value) => {
        if (err || !value) resolve(null);
        else resolve(value);
      });
    } catch {
      resolve(null);
    }
  });
}

export function writeTelegramCloud(key: string, value: string): Promise<boolean> {
  return new Promise((resolve) => {
    const cs = getTelegramWebApp()?.CloudStorage;
    if (!cs || !isRunningInTelegram()) {
      resolve(false);
      return;
    }
    // Telegram CloudStorage value limit is 4096 bytes
    if (value.length > 3950) {
      resolve(false);
      return;
    }
    try {
      cs.setItem(key, value, (err, ok) => {
        resolve(!err && Boolean(ok));
      });
    } catch {
      resolve(false);
    }
  });
}

export function openTelegramChannel(url: string): void {
  const wa = getTelegramWebApp();
  if (wa && typeof wa.openTelegramLink === 'function') {
    try {
      wa.openTelegramLink(url);
      return;
    } catch {
      // fall through
    }
  }
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
