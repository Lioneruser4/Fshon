import { getTelegramWebApp } from '../game/telegram';

export interface AdminPlayer {
  uid: string;
  displayName: string;
  telegramId: string;
  telegramUsername: string;
  balance: number;
  fishCount: number;
  netWorth: number;
  leaderboardHidden: boolean;
}

function getInitData(): string {
  return getTelegramWebApp()?.initData ?? '';
}

async function adminRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const initData = getInitData();
  if (!initData) throw new Error('Admin panel yalnız Telegram tətbiqində açılır.');

  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': initData,
      ...options.headers,
    },
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) throw new Error(body.error || 'Admin əməliyyatı alınmadı.');
  return body;
}

export async function verifyAdminSession(): Promise<boolean> {
  const result = await adminRequest<{ admin: boolean }>('/api/admin/session', { method: 'POST' });
  return result.admin;
}

export async function loadAdminPlayers(search = ''): Promise<AdminPlayer[]> {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  const result = await adminRequest<{ players: AdminPlayer[] }>(`/api/admin/players?${params.toString()}`);
  return result.players;
}

export async function updateAdminPlayerBalance(uid: string, balance: number): Promise<void> {
  await adminRequest(`/api/admin/players/${encodeURIComponent(uid)}/balance`, {
    method: 'PATCH',
    body: JSON.stringify({ balance }),
  });
}

export async function sendAdminMoney(uid: string, amount: number): Promise<void> {
  await adminRequest(`/api/admin/players/${encodeURIComponent(uid)}/money`, {
    method: 'POST',
    body: JSON.stringify({ amount }),
  });
}

export async function grantAdminFish(uid: string, speciesId: string, quantity: number): Promise<void> {
  await adminRequest(`/api/admin/players/${encodeURIComponent(uid)}/fish`, {
    method: 'POST',
    body: JSON.stringify({ speciesId, quantity }),
  });
}

export async function setAdminLeaderboardHidden(uid: string, hidden: boolean): Promise<void> {
  await adminRequest(`/api/admin/players/${encodeURIComponent(uid)}/leaderboard`, {
    method: 'PATCH',
    body: JSON.stringify({ hidden }),
  });
}
