import { readTelegramCloud, writeTelegramCloud } from './telegram';
import { GameSaveData, PlayerProfile } from './types';

export const SAVE_STORAGE_KEY = 'derin_resif_save_v4';
export const PROFILE_STORAGE_KEY = 'derin_resif_profile_v4';
export const FRESH_START_EPOCH_KEY = 'fshon_fresh_start_2026_v1';
const IDB_NAME = 'derin_resif_permanent_db';
const IDB_STORE = 'saves';
const IDB_VERSION = 1;

let cloudTimer: number | null = null;

/**
 * Ask the browser / WebView for persistent storage quota so mobile OS
 * never auto-evicts the aquarium save unless the phone itself is factory reset.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getProfileKey(profileId?: string): string {
  return profileId ? `${SAVE_STORAGE_KEY}_${profileId}` : SAVE_STORAGE_KEY;
}

export function loadLocalProfileSync(): PlayerProfile | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PlayerProfile;
    if (p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim()) {
      return p;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveProfilePermanent(profile: PlayerProfile): void {
  const json = JSON.stringify(profile);
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, json);
  } catch {
    // ignore
  }
  void idbSet(PROFILE_STORAGE_KEY, json);
}

let localPersistTimer: number | null = null;
let pendingSaveState: GameSaveData | null = null;

function commitSaveNow(state: GameSaveData): void {
  const key = getProfileKey(state.profile?.id);
  const json = JSON.stringify(state);
  try {
    window.localStorage.setItem(key, json);
    if (!state.profile?.id) {
      window.localStorage.setItem(SAVE_STORAGE_KEY, json);
    }
  } catch {
    // ignore quota errors
  }
  void idbSet(key, json);
  if (!state.profile?.id) {
    void idbSet(SAVE_STORAGE_KEY, json);
  }
}

export function flushSaveSync(): void {
  if (localPersistTimer !== null) {
    window.clearTimeout(localPersistTimer);
    localPersistTimer = null;
  }
  if (pendingSaveState) {
    const latest = pendingSaveState;
    pendingSaveState = null;
    commitSaveNow(latest);
  }
}

export function saveGameSync(state: GameSaveData): void {
  pendingSaveState = state;
  if (localPersistTimer !== null) window.clearTimeout(localPersistTimer);
  localPersistTimer = window.setTimeout(() => {
    localPersistTimer = null;
    if (!pendingSaveState) return;
    const latest = pendingSaveState;
    pendingSaveState = null;
    commitSaveNow(latest);
  }, 550);

  // Debounced sync to Telegram CloudStorage when inside Telegram WebApp
  if (cloudTimer !== null) window.clearTimeout(cloudTimer);
  cloudTimer = window.setTimeout(() => {
    const key = getProfileKey(state.profile?.id);
    const compact = JSON.stringify({
      v: state.version,
      p: state.profile,
      b: state.balance,
      d: state.dayCount,
      e: state.totalElapsedMs,
      t: state.lastTickAt,
      sf: state.selectedFoodId,
      fi: state.foodInventory,
      od: state.ownedDecorIds,
      ad: state.activeDecorIds,
      dt: state.decorTransforms,
      m: state.muted,
    });
    void writeTelegramCloud(key, compact);
  }, 2000);
}

export function loadGameSync(profileId?: string): string | null {
  try {
    if (profileId) {
      return window.localStorage.getItem(getProfileKey(profileId)) || null;
    }
    return window.localStorage.getItem(SAVE_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export async function loadBestStoredSave(profileId?: string): Promise<string | null> {
  const key = getProfileKey(profileId);
  const fromLocal = loadGameSync(profileId);
  const fromIdb = profileId ? await idbGet(key) : await idbGet(SAVE_STORAGE_KEY);

  // Prefer whichever save has the latest lastTickAt timestamp
  const pickNewest = (a: string | null, b: string | null): string | null => {
    if (!a) return b;
    if (!b) return a;
    try {
      const pa = JSON.parse(a) as Partial<GameSaveData>;
      const pb = JSON.parse(b) as Partial<GameSaveData>;
      const ta = typeof pa.lastTickAt === 'number' ? pa.lastTickAt : 0;
      const tb = typeof pb.lastTickAt === 'number' ? pb.lastTickAt : 0;
      return tb > ta ? b : a;
    } catch {
      return a;
    }
  };

  let best = pickNewest(fromLocal, fromIdb);
  if (!best) {
    // Only check Telegram CloudStorage if device storage is totally empty
    const tgRaw = await readTelegramCloud(key);
    if (tgRaw) best = tgRaw;
  }
  return best;
}

export function exportSaveToJson(state: GameSaveData): string {
  return JSON.stringify(state, null, 2);
}

export function createLocalProfile(name: string): PlayerProfile {
  const clean = name.trim().slice(0, 28) || 'Kaptan';
  const rand = Math.floor(Math.random() * 1_000_000).toString(36);
  const id = `loc_${Date.now().toString(36)}_${rand}`;
  return {
    id,
    name: clean,
    source: 'local',
    createdAt: Date.now(),
  };
}

export function createTelegramLinkProfile(
  telegramIdRaw: string,
  displayName?: string,
  telegramUsername?: string
): PlayerProfile | null {
  const cleanId = telegramIdRaw.replace(/^tg_/i, '').replace(/[^\d]/g, '').slice(0, 24);
  if (!cleanId || cleanId.length < 4) return null;
  const cleanUser = (telegramUsername ?? '').replace(/^@+/, '').trim().slice(0, 32);
  return {
    id: `tg_${cleanId}`,
    name: (displayName?.trim() || cleanUser || `Oyuncu ${cleanId}`).slice(0, 40),
    username: cleanUser || undefined,
    telegramId: cleanId,
    telegramUsername: cleanUser || undefined,
    source: 'telegram',
    createdAt: Date.now(),
  };
}

/**
 * Clears all old save data left over from previous bots/versions once per device.
 * Returns true if a clean reset occurred on this boot.
 */
export function runOneTimeFreshResetIfNeeded(): boolean {
  try {
    if (window.localStorage.getItem(FRESH_START_EPOCH_KEY) === '1') {
      return false;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith('derin_resif_save') ||
        k.startsWith('akvarium') ||
        k.startsWith('aquarium') ||
        k.startsWith('fshon_save') ||
        k === PROFILE_STORAGE_KEY
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
    window.localStorage.setItem(FRESH_START_EPOCH_KEY, '1');
    // Wipe IndexedDB saves asynchronously
    void openIdb().then((db) => {
      if (!db) return;
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
      } catch {
        // ignore
      }
    });
    return true;
  } catch {
    return false;
  }
}
