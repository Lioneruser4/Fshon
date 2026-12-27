import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDecorById, getFoodById, getSpeciesById, getStorageTier, getTankTier } from '../game/catalog';
import {
  FriendRequestDoc,
  InboxEventDoc,
  LeaderboardEntry,
  MarketListingDoc,
  MarketOfferDoc,
} from '../game/onlineTypes';
import {
  BABY_START_GROWTH,
  BASE_FRIEND_SLOTS,
  FRIEND_SLOT_STEP,
  applyIncomingRaidReport,
  applyRealTimeElapsed,
  calculateNetWorth,
  getFishSellValue,
  makeUid,
} from '../game/rules';
import { GameSaveData, OwnedFish, RaidReport, RarityId, TankCarcass } from '../game/types';
import { OperationType, db, handleFirestoreError } from './firebase';

function cleanUsername(raw?: string | null): string {
  return (raw ?? '').replace(/^@+/, '').trim().slice(0, 32);
}

function cleanTelegramId(raw?: string | null): string {
  return (raw ?? '').replace(/^tg_/i, '').replace(/[^\d]/g, '').slice(0, 24);
}

export function getDocUpdatedAtMs(data: Record<string, unknown> | null | undefined): number {
  if (!data) return 0;
  const raw = data.updatedAt ?? data.updatedAtMs;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const ts = raw as { toMillis?: () => number; seconds?: number };
    if (typeof ts.toMillis === 'function') {
      const ms = ts.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)) {
      return Math.round(ts.seconds * 1000);
    }
  }
  return 0;
}

export function getCloudRaidEggsFromDoc(data: Record<string, unknown> | null | undefined): unknown[] {
  if (!data) return [];
  const up = data.upgrades && typeof data.upgrades === 'object' ? (data.upgrades as Record<string, unknown>) : null;
  if (up && Array.isArray(up.__raidEggs)) return up.__raidEggs as unknown[];
  if (Array.isArray(data.eggs)) return data.eggs as unknown[];
  return [];
}

export function getCloudRaidCarcassesFromDoc(data: Record<string, unknown> | null | undefined): TankCarcass[] {
  if (!data) return [];
  const up = data.upgrades && typeof data.upgrades === 'object' ? (data.upgrades as Record<string, unknown>) : null;
  const rawList = up && Array.isArray(up.__raidCarcasses) ? (up.__raidCarcasses as unknown[]) : [];
  const out: TankCarcass[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.uid !== 'string' || !r.uid || typeof r.speciesId !== 'string' || !r.speciesId) continue;
    const causeRaw = typeof r.cause === 'string' ? r.cause : 'fight';
    const cause = (causeRaw === 'shark' || causeRaw === 'starvation' ? causeRaw : 'fight') as TankCarcass['cause'];
    const rawY = typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 0.56;
    out.push({
      uid: r.uid,
      speciesId: r.speciesId,
      cause,
      growth: typeof r.growth === 'number' && Number.isFinite(r.growth) ? Math.max(0.5, Math.min(2.5, r.growth)) : 1,
      x: typeof r.x === 'number' && Number.isFinite(r.x) ? Math.max(0.1, Math.min(0.9, r.x)) : 0.5,
      y: Math.max(0.46, Math.min(0.82, rawY)),
      createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    });
  }
  return out.slice(-24);
}

export function computeFishNetWorthFromDoc(data: { fish?: unknown; storedFish?: unknown } | Record<string, unknown>): number {
  const fish = Array.isArray(data.fish) ? (data.fish as OwnedFish[]) : [];
  const storedFish = Array.isArray(data.storedFish) ? (data.storedFish as OwnedFish[]) : [];
  let sum = 0;
  for (const f of [...fish, ...storedFish]) {
    if (!f || typeof f !== 'object' || typeof f.speciesId !== 'string') continue;
    sum += getFishSellValue(expandFishFromCloud(f));
  }
  return Math.max(0, Math.round(sum));
}

function computeDocNetWorth(
  balance: number,
  fish: OwnedFish[],
  storedFish: OwnedFish[],
  ownedDecorIds: string[]
): number {
  const fishVal = [...fish, ...storedFish].reduce((sum, f) => sum + getFishSellValue(f), 0);
  const decorVal = ownedDecorIds.reduce((sum, id) => sum + Math.round(getDecorById(id).price * 0.5), 0);
  return Math.max(0, Math.round(balance + fishVal + decorVal));
}

export const MARKET_LISTING_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 gün (1 hafta)

export function isMarketListingExpired(createdAtMs: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return false;
  return nowMs - createdAtMs >= MARKET_LISTING_TTL_MS;
}

const prunedExpiredIds = new Set<string>();
function pruneExpiredMarketListings(list: MarketListingDoc[], nowMs = Date.now()): MarketListingDoc[] {
  const active: MarketListingDoc[] = [];
  for (const item of list) {
    if (item.status === 'open' && isMarketListingExpired(item.createdAtMs, nowMs)) {
      if (!prunedExpiredIds.has(item.id)) {
        prunedExpiredIds.add(item.id);
        void deleteDoc(doc(db, 'marketListings', item.id)).catch(() => {
          prunedExpiredIds.delete(item.id);
        });
      }
    } else {
      active.push(item);
    }
  }
  return active;
}

function placeFishIntoPlayerArrays(
  fishArr: OwnedFish[],
  storedArr: OwnedFish[],
  tankLevel: number,
  storageLevel: number,
  incomingFish: OwnedFish,
  enforceStorageLimit = true
): { ok: true; fish: OwnedFish[]; storedFish: OwnedFish[]; placement: 'tank' | 'storage' } | { ok: false; error: string } {
  const tier = getTankTier(tankLevel);
  if (fishArr.length < tier.maxFish) {
    return {
      ok: true,
      placement: 'tank',
      fish: [...fishArr, incomingFish],
      storedFish: storedArr,
    };
  }
  const storageCap = getStorageTier(storageLevel || 1).capacity;
  if (enforceStorageLimit && storedArr.length >= storageCap) {
    return {
      ok: false,
      error: `Akvaryum (${tier.maxFish}) ve Depo (${storageCap}) dolu! Yer açmak için balık sat veya depoyu büyüt.`,
    };
  }
  return {
    ok: true,
    placement: 'storage',
    fish: fishArr,
    storedFish: [...storedArr, incomingFish],
  };
}

function compactFishForCloud(f: OwnedFish): OwnedFish {
  const sp = getSpeciesById(f.speciesId);
  const compact: OwnedFish = {
    uid: f.uid,
    speciesId: f.speciesId,
    nickname: f.nickname && f.nickname !== sp.name ? f.nickname.slice(0, 24) : '',
    acquiredAt: Math.round(f.acquiredAt || Date.now()),
    source: f.source ?? 'shop',
    growth: Math.round((f.growth ?? BABY_START_GROWTH) * 10000) / 10000,
    hueShift: Math.round((f.hueShift ?? 0) * 100) / 100,
    hunger: Math.round(Math.max(0, Math.min(100, f.hunger ?? 100)) * 1000) / 1000,
    hp: Math.round(Math.max(0, f.hp ?? sp.maxHp)),
  };
  if (typeof f.rolledSellPrice === 'number' && f.rolledSellPrice > 0) {
    compact.rolledSellPrice = Math.round(f.rolledSellPrice);
  }
  if (typeof f.tradeValue === 'number' && f.tradeValue > 0) {
    compact.tradeValue = Math.round(f.tradeValue);
  }
  return compact;
}

function expandFishFromCloud(raw: OwnedFish): OwnedFish {
  const sp = getSpeciesById(raw.speciesId);
  return {
    uid: raw.uid,
    speciesId: raw.speciesId,
    nickname: raw.nickname && raw.nickname.trim() ? raw.nickname : sp.name,
    acquiredAt: typeof raw.acquiredAt === 'number' ? raw.acquiredAt : Date.now(),
    source: raw.source ?? 'shop',
    growth: typeof raw.growth === 'number' && Number.isFinite(raw.growth) ? raw.growth : BABY_START_GROWTH,
    hueShift: typeof raw.hueShift === 'number' ? raw.hueShift : 0,
    hunger: typeof raw.hunger === 'number' ? raw.hunger : 100,
    hp: typeof raw.hp === 'number' ? raw.hp : sp.maxHp,
    lastEggAt: typeof raw.lastEggAt === 'number' ? raw.lastEggAt : undefined,
    rolledSellPrice:
      typeof raw.rolledSellPrice === 'number' && raw.rolledSellPrice > 0
        ? Math.round(raw.rolledSellPrice)
        : undefined,
    tradeValue:
      typeof raw.tradeValue === 'number' && raw.tradeValue > 0
        ? Math.round(raw.tradeValue)
        : undefined,
  };
}

function compactDecorTransforms(
  transforms?: GameSaveData['decorTransforms']
): Record<string, { x: number; z: number; rotY: number }> {
  const out: Record<string, { x: number; z: number; rotY: number }> = {};
  if (!transforms) return out;
  for (const [id, t] of Object.entries(transforms)) {
    if (!t) continue;
    out[id] = {
      x: Math.round(t.x * 100) / 100,
      z: Math.round(t.z * 100) / 100,
      rotY: Math.round(t.rotY * 100) / 100,
    };
  }
  return out;
}

function compactFoodInventory(inv?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!inv) return out;
  for (const [id, qty] of Object.entries(inv)) {
    const clean = Math.floor(Number(qty) || 0);
    if (clean > 0) out[id] = clean;
  }
  return out;
}

const playerDocCache = new Map<string, { data: Record<string, unknown>; fetchedAt: number }>();
const playerInFlight = new Map<string, Promise<Record<string, unknown> | null>>();
const PLAYER_CACHE_TTL_MS = 180_000;
const LIST_CACHE_TTL_MS = 90_000;

export function getCachedOnlinePlayer(uid: string): Record<string, unknown> | null {
  const hit = playerDocCache.get(uid);
  return hit ? hit.data : null;
}

export function getCachedOnlinePlayerAgeMs(uid: string): number {
  const hit = playerDocCache.get(uid);
  return hit ? Date.now() - hit.fetchedAt : Number.POSITIVE_INFINITY;
}

export function cacheOnlinePlayer(uid: string, data: Record<string, unknown>): void {
  if (!uid || !data) return;
  playerDocCache.set(uid, { data, fetchedAt: Date.now() });
}

function buildPlayerPayload(uid: string, state: GameSaveData, isCreate: boolean) {
  const displayName = (state.profile?.name || 'Kaptan').trim().slice(0, 40) || 'Kaptan';
  const telegramUsername = cleanUsername(state.profile?.telegramUsername || state.profile?.username);
  const telegramId = cleanTelegramId(
    state.profile?.telegramId || (state.profile?.id?.startsWith('tg_') ? state.profile.id : '')
  );
  const fish = state.fish.slice(0, 120).map(compactFishForCloud);
  const storedFish = (state.storedFish ?? []).slice(0, 600).map(compactFishForCloud);
  const balance = Math.max(0, Math.round(isCreate ? Math.min(5_000_000, state.balance) : state.balance));
  const netWorth = computeDocNetWorth(balance, fish, storedFish, state.ownedDecorIds);
  const friendUids = Array.isArray(state.friendUids)
    ? Array.from(new Set(state.friendUids.filter((x) => /^[a-zA-Z0-9_-]{1,128}$/.test(x)))).slice(0, 1010)
    : [];
  const friendSlotUpgrades = Math.max(0, Math.min(100, Math.floor(state.friendSlotUpgrades ?? 0)));

  const payload: Record<string, unknown> = {
    uid,
    displayName,
    telegramId,
    telegramUsername,
    telegramUsernameLower: telegramUsername.toLowerCase(),
    hideTelegram: Boolean(state.profile?.hideTelegram),
    balance,
    netWorth,
    fishCount: fish.length + storedFish.length,
    tankLevel: Math.max(1, Math.min(20, state.tankLevel)),
    storageLevel: Math.max(1, state.storageLevel ?? 1),
    activeThemeId: (state.activeThemeId || 'ocean_blue').slice(0, 64),
    ownedThemeIds: (state.ownedThemeIds ?? ['ocean_blue']).slice(0, 30),
    ownedDecorIds: (state.ownedDecorIds ?? ['decor_chest']).slice(0, 100),
    activeDecorIds: (state.activeDecorIds ?? ['decor_chest']).slice(0, 100),
    decorTransforms: compactDecorTransforms(state.decorTransforms),
    foodInventory: compactFoodInventory(state.foodInventory),
    fish,
    storedFish,
    pendingFish: (state.pendingFish ?? []).slice(0, 50).map(compactFishForCloud),
    upgrades: (() => {
      const baseUp = state.upgrades && typeof state.upgrades === 'object' ? { ...(state.upgrades as Record<string, unknown>) } : {};
      if (state.lastRaidHandledAt && state.lastRaidHandledAt > 0) {
        const prevHandled = typeof baseUp.__raidHandledAt === 'number' ? baseUp.__raidHandledAt : 0;
        baseUp.__raidHandledAt = Math.max(prevHandled, state.lastRaidHandledAt);
        if (Array.isArray(baseUp.__raidCarcasses)) {
          const liveIds = new Set((state.carcasses ?? []).map((c) => c.uid));
          baseUp.__raidCarcasses = (baseUp.__raidCarcasses as Array<Record<string, unknown>>).filter(
            (c) => typeof c?.uid === 'string' && liveIds.has(c.uid)
          );
        }
      }
      if (state.raidAttackers && Object.keys(state.raidAttackers).length > 0) {
        const prev =
          baseUp.__raidAttackers && typeof baseUp.__raidAttackers === 'object'
            ? (baseUp.__raidAttackers as Record<string, unknown>)
            : {};
        const merged: Record<string, number> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0) merged[k] = v;
        }
        for (const [k, v] of Object.entries(state.raidAttackers)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) merged[k] = Math.max(merged[k] ?? 0, v);
        }
        baseUp.__raidAttackers = Object.fromEntries(
          Object.entries(merged).sort((a, b) => b[1] - a[1]).slice(0, 100)
        );
      }
      baseUp.__lastTickAt = Math.round(state.lastTickAt || Date.now());
      return baseUp;
    })(),
    wheelWindowStartAt: Math.max(0, Math.round(state.wheelWindowStartAt ?? 0)),
    wheelSpinsUsedInWindow: Math.max(0, Math.min(1_000_000, Math.floor(state.wheelSpinsUsedInWindow ?? 0))),
    wheelFreeSpins: Math.max(0, Math.min(10, Math.floor(state.wheelFreeSpins ?? 10))),
    friendUids,
    friendSlotUpgrades,
    lastStarterPackAt: Math.max(0, Math.round(state.lastStarterPackAt ?? 0)),
    productionLevels: state.productionLevels ?? {},
    productionLastClaimAt: Math.max(0, Math.round(state.productionLastClaimAt ?? 0)),
    discoveredSpeciesIds: Array.from(new Set(state.discoveredSpeciesIds ?? [])).slice(0, 300),
    claimedCollectionIds: Array.from(new Set(state.claimedCollectionIds ?? [])).slice(0, 60),
    totalCasesOpened: Math.max(0, Math.floor(state.totalCasesOpened ?? 0)),
    totalFishSold: Math.max(0, Math.floor(state.totalFishSold ?? 0)),
    totalEggsSold: Math.max(0, Math.floor(state.totalEggsSold ?? 0)),
    totalPearlsCollected: Math.max(0, Math.floor(state.totalPearlsCollected ?? 0)),
    bestDropValue: Math.max(0, Math.round(state.bestDropValue ?? 0)),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

export async function loadOnlinePlayer(
  uid: string,
  options?: { preferCache?: boolean }
): Promise<Record<string, unknown> | null> {
  if (options?.preferCache) {
    const cached = playerDocCache.get(uid);
    if (cached && Date.now() - cached.fetchedAt < PLAYER_CACHE_TTL_MS) {
      return cached.data;
    }
  }
  const existingReq = playerInFlight.get(uid);
  if (existingReq) return existingReq;
  const path = `players/${uid}`;
  const req = (async () => {
    try {
      const snap = await getDoc(doc(db, 'players', uid));
      if (!snap.exists()) return null;
      const data = snap.data() as Record<string, unknown>;
      cacheOnlinePlayer(uid, data);
      return data;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    } finally {
      playerInFlight.delete(uid);
    }
  })();
  playerInFlight.set(uid, req);
  return req;
}

export async function loadOnlinePlayersBatch(uids: string[]): Promise<LeaderboardEntry[]> {
  const unique = Array.from(new Set(uids.filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)))).slice(0, 60);
  if (unique.length === 0) return [];
  const results = await Promise.all(
    unique.map(async (id) => {
      try {
        const data = await loadOnlinePlayer(id, { preferCache: true });
        if (!data) return null;
        return {
          uid: String(data.uid || id),
          displayName: String(data.displayName || 'Kaptan'),
          telegramId: String(data.telegramId || ''),
          telegramUsername: String(data.telegramUsername || ''),
          hideTelegram: Boolean(data.hideTelegram),
          balance: Number(data.balance || 0),
          netWorth: Number(data.netWorth || 0),
          fishCount: Number(data.fishCount || 0),
          tankLevel: Number(data.tankLevel || 1),
          rank: 0,
        } as LeaderboardEntry;
      } catch {
        return null;
      }
    })
  );
  return results.filter((x): x is LeaderboardEntry => x !== null);
}

export async function ensureAndSyncPlayer(uid: string, state: GameSaveData): Promise<Record<string, unknown> | null> {
  const path = `players/${uid}`;
  try {
    const ref = doc(db, 'players', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = buildPlayerPayload(uid, state, true);
      await setDoc(ref, payload);
      cacheOnlinePlayer(uid, payload);
      return payload;
    }
    const data = snap.data() as Record<string, unknown>;
    cacheOnlinePlayer(uid, data);
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveOnlinePlayerState(uid: string, state: GameSaveData): Promise<void> {
  const path = `players/${uid}`;
  const ref = doc(db, 'players', uid);
  const payload = buildPlayerPayload(uid, state, false);
  delete payload.createdAt;
  try {
    await updateDoc(ref, payload);
    cacheOnlinePlayer(uid, payload);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'not-found') {
      try {
        const createPayload = buildPlayerPayload(uid, state, true);
        await setDoc(ref, createPayload);
        cacheOnlinePlayer(uid, createPayload);
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function mergeOnlineDocIntoSave(
  base: GameSaveData,
  onlineData: Record<string, unknown>,
  options?: { localTickAt?: number; preferCloud?: boolean }
): GameSaveData {
  const cloudUpdatedMs = getDocUpdatedAtMs(onlineData);
  const keepLocalProgress =
    !options?.preferCloud &&
    typeof options?.localTickAt === 'number' &&
    options.localTickAt > 0 &&
    cloudUpdatedMs > 0 &&
    options.localTickAt > cloudUpdatedMs;

  const localFishByUid = new Map(base.fish.map((f) => [f.uid, f]));
  const fish = keepLocalProgress
    ? base.fish
    : Array.isArray(onlineData.fish)
    ? (onlineData.fish as OwnedFish[]).map((raw) => {
        const exp = expandFishFromCloud(raw);
        const local = localFishByUid.get(exp.uid);
        if (!local) return exp;
        return {
          ...exp,
          growth: Math.max(exp.growth, local.growth),
        };
      })
    : base.fish;
  const localStoredByUid = new Map((base.storedFish ?? []).map((f) => [f.uid, f]));
  const storedFish = keepLocalProgress
    ? base.storedFish ?? []
    : Array.isArray(onlineData.storedFish)
    ? (onlineData.storedFish as OwnedFish[]).map((raw) => {
        const exp = expandFishFromCloud(raw);
        const local = localStoredByUid.get(exp.uid);
        if (!local) return exp;
        return {
          ...exp,
          growth: Math.max(exp.growth, local.growth),
        };
      })
    : base.storedFish ?? [];
  const telegramId = typeof onlineData.telegramId === 'string' ? onlineData.telegramId : base.profile?.telegramId;
  const telegramUsername =
    typeof onlineData.telegramUsername === 'string'
      ? onlineData.telegramUsername
      : base.profile?.telegramUsername;
  const displayName =
    typeof onlineData.displayName === 'string' && onlineData.displayName.trim()
      ? onlineData.displayName
      : base.profile?.name || 'Kaptan';

  const onlineUpgrades =
    onlineData.upgrades && typeof onlineData.upgrades === 'object'
      ? (onlineData.upgrades as Record<string, unknown>)
      : null;
  const cloudRaidReport =
    onlineUpgrades && onlineUpgrades.__raidReport && typeof onlineUpgrades.__raidReport === 'object'
      ? (onlineUpgrades.__raidReport as RaidReport)
      : undefined;
  const mergedRaidAttackers: Record<string, number> = { ...(base.raidAttackers ?? {}) };
  if (onlineUpgrades && onlineUpgrades.__raidAttackers && typeof onlineUpgrades.__raidAttackers === 'object') {
    for (const [k, v] of Object.entries(onlineUpgrades.__raidAttackers as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        mergedRaidAttackers[k] = Math.max(mergedRaidAttackers[k] ?? 0, v);
      }
    }
  }
  if (cloudRaidReport?.attackerUid && typeof cloudRaidReport.attackedAt === 'number' && cloudRaidReport.attackedAt > 0) {
    mergedRaidAttackers[cloudRaidReport.attackerUid] = Math.max(
      mergedRaidAttackers[cloudRaidReport.attackerUid] ?? 0,
      cloudRaidReport.attackedAt
    );
  }

  const cloudHandledAt =
    onlineUpgrades && typeof onlineUpgrades.__raidHandledAt === 'number' && Number.isFinite(onlineUpgrades.__raidHandledAt)
      ? onlineUpgrades.__raidHandledAt
      : 0;
  const mergedState: GameSaveData = {
    ...base,
    lastRaidHandledAt: Math.max(base.lastRaidHandledAt ?? 0, cloudHandledAt),
    profile: {
      id: base.profile?.id || String(onlineData.uid || 'online'),
      name: displayName,
      username: telegramUsername || base.profile?.username,
      telegramId,
      telegramUsername,
      hideTelegram:
        typeof onlineData.hideTelegram === 'boolean'
          ? onlineData.hideTelegram
          : Boolean(base.profile?.hideTelegram),
      source: telegramId ? 'telegram' : base.profile?.source || 'local',
      createdAt: base.profile?.createdAt || Date.now(),
    },
    balance: keepLocalProgress
      ? base.balance
      : typeof onlineData.balance === 'number'
      ? Math.max(0, Math.round(onlineData.balance))
      : base.balance,
    tankLevel: typeof onlineData.tankLevel === 'number' ? Math.max(1, onlineData.tankLevel) : base.tankLevel,
    storageLevel:
      typeof onlineData.storageLevel === 'number' ? Math.max(1, onlineData.storageLevel) : base.storageLevel ?? 1,
    activeThemeId: typeof onlineData.activeThemeId === 'string' ? onlineData.activeThemeId : base.activeThemeId,
    ownedThemeIds: Array.isArray(onlineData.ownedThemeIds)
      ? (onlineData.ownedThemeIds as string[])
      : base.ownedThemeIds,
    ownedDecorIds: Array.isArray(onlineData.ownedDecorIds)
      ? (onlineData.ownedDecorIds as string[])
      : base.ownedDecorIds,
    activeDecorIds: Array.isArray(onlineData.activeDecorIds)
      ? (onlineData.activeDecorIds as string[])
      : base.activeDecorIds,
    decorTransforms:
      onlineData.decorTransforms && typeof onlineData.decorTransforms === 'object'
        ? (onlineData.decorTransforms as GameSaveData['decorTransforms'])
        : base.decorTransforms,
    foodInventory:
      onlineData.foodInventory && typeof onlineData.foodInventory === 'object'
        ? (onlineData.foodInventory as Record<string, number>)
        : base.foodInventory,
    fish,
    storedFish,
    pendingFish: Array.isArray(onlineData.pendingFish)
      ? (onlineData.pendingFish as OwnedFish[]).map(expandFishFromCloud)
      : base.pendingFish ?? [],
    pendingRaidReport: base.pendingRaidReport ?? null,
    raidAttackers: mergedRaidAttackers,
    upgrades: (() => {
      const baseSeenAnn = (base.upgrades as Record<string, unknown> | undefined)?.__seenAnnId;
      if (onlineUpgrades) {
        const merged = { ...onlineUpgrades };
        if (typeof merged.__seenAnnId !== 'string' && typeof baseSeenAnn === 'string' && baseSeenAnn) {
          merged.__seenAnnId = baseSeenAnn;
        }
        return merged as unknown as GameSaveData['upgrades'];
      }
      return base.upgrades;
    })(),
    wheelWindowStartAt:
      typeof onlineData.wheelWindowStartAt === 'number' ? onlineData.wheelWindowStartAt : base.wheelWindowStartAt,
    wheelSpinsUsedInWindow:
      typeof onlineData.wheelSpinsUsedInWindow === 'number'
        ? onlineData.wheelSpinsUsedInWindow
        : base.wheelSpinsUsedInWindow,
    wheelFreeSpins:
      typeof onlineData.wheelFreeSpins === 'number'
        ? Math.max(0, Math.min(10, Math.floor(onlineData.wheelFreeSpins)))
        : base.wheelFreeSpins,
    friendUids: Array.isArray(onlineData.friendUids)
      ? Array.from(
          new Set(
            (onlineData.friendUids as unknown[]).filter(
              (x): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(x)
            )
          )
        ).slice(0, 1010)
      : base.friendUids ?? [],
    friendSlotUpgrades:
      typeof onlineData.friendSlotUpgrades === 'number'
        ? Math.max(0, Math.min(100, Math.floor(onlineData.friendSlotUpgrades)))
        : base.friendSlotUpgrades ?? 0,
    lastStarterPackAt:
      typeof onlineData.lastStarterPackAt === 'number'
        ? Math.max(base.lastStarterPackAt ?? 0, onlineData.lastStarterPackAt)
        : base.lastStarterPackAt ?? 0,
    productionLevels:
      onlineData.productionLevels && typeof onlineData.productionLevels === 'object'
        ? (onlineData.productionLevels as GameSaveData['productionLevels'])
        : base.productionLevels ?? {},
    productionLastClaimAt:
      typeof onlineData.productionLastClaimAt === 'number'
        ? onlineData.productionLastClaimAt
        : base.productionLastClaimAt ?? 0,
    discoveredSpeciesIds: Array.isArray(onlineData.discoveredSpeciesIds)
      ? Array.from(
          new Set([
            ...(base.discoveredSpeciesIds ?? []),
            ...(onlineData.discoveredSpeciesIds as string[]).filter((x) => typeof x === 'string'),
          ])
        ).slice(0, 300)
      : base.discoveredSpeciesIds ?? [],
    claimedCollectionIds: Array.isArray(onlineData.claimedCollectionIds)
      ? Array.from(
          new Set([
            ...(base.claimedCollectionIds ?? []),
            ...(onlineData.claimedCollectionIds as string[]).filter((x) => typeof x === 'string'),
          ])
        ).slice(0, 60)
      : base.claimedCollectionIds ?? [],
    totalCasesOpened:
      typeof onlineData.totalCasesOpened === 'number' ? onlineData.totalCasesOpened : base.totalCasesOpened,
    totalFishSold: typeof onlineData.totalFishSold === 'number' ? onlineData.totalFishSold : base.totalFishSold,
    totalEggsSold: typeof onlineData.totalEggsSold === 'number' ? onlineData.totalEggsSold : base.totalEggsSold,
    totalPearlsCollected:
      typeof onlineData.totalPearlsCollected === 'number'
        ? onlineData.totalPearlsCollected
        : base.totalPearlsCollected,
    bestDropValue: typeof onlineData.bestDropValue === 'number' ? onlineData.bestDropValue : base.bestDropValue,
    lastTickAt: keepLocalProgress
      ? base.lastTickAt
      : (() => {
          const rawCloudTick =
            onlineUpgrades && typeof onlineUpgrades.__lastTickAt === 'number' && onlineUpgrades.__lastTickAt > 0
              ? onlineUpgrades.__lastTickAt
              : cloudUpdatedMs;
          return rawCloudTick > 0 ? rawCloudTick : Date.now();
        })(),
  };

  let finalState = mergedState;
  if (!keepLocalProgress) {
    const nowMs = Date.now();
    const offlineMs = nowMs - finalState.lastTickAt;
    if (offlineMs > 5000) {
      finalState = applyRealTimeElapsed(finalState, offlineMs, nowMs).state;
    }
  }

  if (cloudRaidReport) {
    return applyIncomingRaidReport(finalState, cloudRaidReport);
  }
  return finalState;
}

export async function updateTelegramVisibility(
  uid: string,
  hideTelegram: boolean
): Promise<boolean> {
  const clean = Boolean(hideTelegram);
  const path = `players/${uid}`;
  try {
    await updateDoc(doc(db, 'players', uid), {
      hideTelegram: clean,
      updatedAt: serverTimestamp(),
    });
    const cached = playerDocCache.get(uid);
    if (cached) {
      cacheOnlinePlayer(uid, { ...cached.data, hideTelegram: clean });
    }
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

const leaderboardCache = new Map<string, { top10: LeaderboardEntry[]; me: LeaderboardEntry | null }>();

export function getCachedLeaderboard(
  uid: string | null | undefined
): { top10: LeaderboardEntry[]; me: LeaderboardEntry | null } | null {
  return leaderboardCache.get(uid || '__anon__') ?? null;
}

export async function loadLeaderboard(
  currentUid?: string | null,
  localFallback?: {
    displayName: string;
    telegramId?: string;
    telegramUsername?: string;
    hideTelegram?: boolean;
    balance: number;
    netWorth: number;
    fishCount: number;
    tankLevel: number;
  }
): Promise<{
  top10: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}> {
  const path = 'players';
  const cacheKey = currentUid || '__anon__';
  try {
    const q = query(collection(db, 'players'), orderBy('netWorth', 'desc'), limit(10));
    const snap = await getDocs(q);
    const top10: LeaderboardEntry[] = snap.docs.map((d, idx) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Kaptan'),
        telegramId: String(data.telegramId || ''),
        telegramUsername: String(data.telegramUsername || ''),
        hideTelegram: Boolean(data.hideTelegram),
        balance: Number(data.balance || 0),
        netWorth: Number(data.netWorth || 0),
        fishCount: Number(data.fishCount || 0),
        tankLevel: Number(data.tankLevel || 1),
        rank: idx + 1,
      };
    });

    if (!currentUid) {
      if (!localFallback) {
        const res = { top10, me: null };
        leaderboardCache.set(cacheKey, res);
        return res;
      }
      const higherQ = query(collection(db, 'players'), where('netWorth', '>', localFallback.netWorth));
      const countSnap = await getCountFromServer(higherQ);
      const res = {
        top10,
        me: {
          uid: 'local',
          displayName: localFallback.displayName || 'Kaptan',
          telegramId: localFallback.telegramId || '',
          telegramUsername: localFallback.telegramUsername || '',
          hideTelegram: Boolean(localFallback.hideTelegram),
          balance: localFallback.balance,
          netWorth: localFallback.netWorth,
          fishCount: localFallback.fishCount,
          tankLevel: localFallback.tankLevel,
          rank: Number(countSnap.data().count) + 1,
        },
      };
      leaderboardCache.set(cacheKey, res);
      return res;
    }

    const inTop = top10.find((e) => e.uid === currentUid);
    if (inTop) {
      const res = { top10, me: inTop };
      leaderboardCache.set(cacheKey, res);
      return res;
    }

    const mySnap = await getDoc(doc(db, 'players', currentUid));
    if (!mySnap.exists()) {
      const res = { top10, me: null };
      leaderboardCache.set(cacheKey, res);
      return res;
    }
    const myData = mySnap.data();
    const myNetWorth = Number(myData.netWorth || 0);

    // Count how many players strictly exceed myNetWorth -> rank = count + 1
    const higherQ = query(collection(db, 'players'), where('netWorth', '>', myNetWorth));
    const countSnap = await getCountFromServer(higherQ);
    const myRank = Number(countSnap.data().count) + 1;

    const res = {
      top10,
      me: {
        uid: currentUid,
        displayName: String(myData.displayName || 'Kaptan'),
        telegramId: String(myData.telegramId || ''),
        telegramUsername: String(myData.telegramUsername || ''),
        hideTelegram: Boolean(myData.hideTelegram),
        balance: Number(myData.balance || 0),
        netWorth: myNetWorth,
        fishCount: Number(myData.fishCount || 0),
        tankLevel: Number(myData.tankLevel || 1),
        rank: myRank,
      },
    };
    leaderboardCache.set(cacheKey, res);
    return res;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

let defaultSearchCache: { list: LeaderboardEntry[]; fetchedAt: number } | null = null;
let defaultSearchInFlight: Promise<LeaderboardEntry[]> | null = null;

export function getCachedSearchPlayers(): LeaderboardEntry[] | null {
  return defaultSearchCache ? defaultSearchCache.list : null;
}

export async function searchPlayersByTelegram(
  rawQuery: string,
  options?: { force?: boolean }
): Promise<LeaderboardEntry[]> {
  const cleaned = rawQuery.trim();
  if (!cleaned) {
    if (
      !options?.force &&
      defaultSearchCache &&
      Date.now() - defaultSearchCache.fetchedAt < LIST_CACHE_TTL_MS
    ) {
      return defaultSearchCache.list;
    }
    if (defaultSearchInFlight) return defaultSearchInFlight;
  }

  const usernameLower = cleanUsername(cleaned).toLowerCase();
  const tgId = cleanTelegramId(cleaned);
  const path = 'players';

  const run = async (): Promise<LeaderboardEntry[]> => {
    try {
      const resultsMap = new Map<string, LeaderboardEntry>();
      if (tgId && tgId.length >= 3) {
        const qId = query(collection(db, 'players'), where('telegramId', '==', tgId), limit(10));
        const snapId = await getDocs(qId);
        for (const d of snapId.docs) {
          const data = d.data();
          if (data.hideTelegram) continue;
          resultsMap.set(d.id, {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || 'Kaptan'),
            telegramId: String(data.telegramId || ''),
            telegramUsername: String(data.telegramUsername || ''),
            hideTelegram: Boolean(data.hideTelegram),
            balance: Number(data.balance || 0),
            netWorth: Number(data.netWorth || 0),
            fishCount: Number(data.fishCount || 0),
            tankLevel: Number(data.tankLevel || 1),
            rank: 0,
          });
        }
      }

      if (usernameLower) {
        const qUser = query(
          collection(db, 'players'),
          where('telegramUsernameLower', '>=', usernameLower),
          where('telegramUsernameLower', '<=', `${usernameLower}\uf8ff`),
          limit(12)
        );
        const snapUser = await getDocs(qUser);
        for (const d of snapUser.docs) {
          if (resultsMap.has(d.id)) continue;
          const data = d.data();
          if (data.hideTelegram) continue;
          resultsMap.set(d.id, {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || 'Kaptan'),
            telegramId: String(data.telegramId || ''),
            telegramUsername: String(data.telegramUsername || ''),
            hideTelegram: Boolean(data.hideTelegram),
            balance: Number(data.balance || 0),
            netWorth: Number(data.netWorth || 0),
            fishCount: Number(data.fishCount || 0),
            tankLevel: Number(data.tankLevel || 1),
            rank: 0,
          });
        }
      }

      // List top players if query is empty (capped to 15 to save mobile data)
      if (!cleaned) {
        const qRecent = query(collection(db, 'players'), orderBy('netWorth', 'desc'), limit(15));
        const snapRecent = await getDocs(qRecent);
        for (const d of snapRecent.docs) {
          const data = d.data();
          resultsMap.set(d.id, {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || 'Kaptan'),
            telegramId: String(data.telegramId || ''),
            telegramUsername: String(data.telegramUsername || ''),
            hideTelegram: Boolean(data.hideTelegram),
            balance: Number(data.balance || 0),
            netWorth: Number(data.netWorth || 0),
            fishCount: Number(data.fishCount || 0),
            tankLevel: Number(data.tankLevel || 1),
            rank: 0,
          });
        }
        const list = Array.from(resultsMap.values());
        defaultSearchCache = { list, fetchedAt: Date.now() };
        return list;
      } else if (resultsMap.size === 0 && /^[a-zA-Z0-9_-]{8,128}$/.test(cleaned)) {
        const snapUid = await getDoc(doc(db, 'players', cleaned));
        if (snapUid.exists()) {
          const data = snapUid.data();
          resultsMap.set(snapUid.id, {
            uid: String(data.uid || snapUid.id),
            displayName: String(data.displayName || 'Kaptan'),
            telegramId: String(data.telegramId || ''),
            telegramUsername: String(data.telegramUsername || ''),
            balance: Number(data.balance || 0),
            netWorth: Number(data.netWorth || 0),
            fishCount: Number(data.fishCount || 0),
            tankLevel: Number(data.tankLevel || 1),
            rank: 0,
          });
        }
      }

      return Array.from(resultsMap.values());
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    } finally {
      if (!cleaned) defaultSearchInFlight = null;
    }
  };

  const p = run();
  if (!cleaned) defaultSearchInFlight = p;
  return p;
}

function pushInboxEventSafe(
  toUid: string,
  event: Omit<InboxEventDoc, 'id' | 'read' | 'createdAtMs' | 'createdAt'>
): Promise<void> {
  const eventId = makeUid('evt');
  const writePromise = setDoc(doc(db, 'inbox', toUid, 'events', eventId), {
    ...event,
    fromName: (event.fromName || 'Kaptan').slice(0, 40),
    fromUsername: cleanUsername(event.fromUsername).slice(0, 40),
    title: event.title.slice(0, 80),
    detail: event.detail.slice(0, 200),
    amount: Math.max(0, Math.round(event.amount)),
    read: false,
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  }).catch((err) => {
    console.error('Inbox notification skipped:', err);
  });
  return writePromise;
}

function mapInboxDoc(id: string, data: Record<string, unknown>): InboxEventDoc {
  return {
    id,
    type: data.type as InboxEventDoc['type'],
    fromUid: String(data.fromUid || ''),
    fromName: String(data.fromName || 'Kaptan'),
    fromUsername: String(data.fromUsername || ''),
    title: String(data.title || ''),
    detail: String(data.detail || ''),
    amount: Number(data.amount || 0),
    read: Boolean(data.read),
    createdAtMs: Number(data.createdAtMs || 0),
  };
}

const inboxCache = new Map<string, InboxEventDoc[]>();
const incomingFriendReqCache = new Map<string, FriendRequestDoc[]>();
const outgoingFriendReqCache = new Map<string, FriendRequestDoc[]>();
let openMarketCache: MarketListingDoc[] | null = null;
const myListingsCache = new Map<string, MarketListingDoc[]>();
const incomingOffersCache = new Map<string, MarketOfferDoc[]>();
const outgoingOffersCache = new Map<string, MarketOfferDoc[]>();

export function getCachedInboxEvents(uid: string): InboxEventDoc[] | null {
  return inboxCache.get(uid) ?? null;
}

export function getCachedIncomingFriendRequests(uid: string): FriendRequestDoc[] | null {
  return incomingFriendReqCache.get(uid) ?? null;
}

export function getCachedOutgoingFriendRequests(uid: string): FriendRequestDoc[] | null {
  return outgoingFriendReqCache.get(uid) ?? null;
}

export function getCachedOpenMarketListings(): MarketListingDoc[] | null {
  return openMarketCache;
}

export function getCachedMyMarketListings(uid: string): MarketListingDoc[] | null {
  return myListingsCache.get(uid) ?? null;
}

export function getCachedIncomingOffers(uid: string): MarketOfferDoc[] | null {
  return incomingOffersCache.get(uid) ?? null;
}

export function getCachedOutgoingOffers(uid: string): MarketOfferDoc[] | null {
  return outgoingOffersCache.get(uid) ?? null;
}

export function subscribeInboxNotifications(
  uid: string,
  onEvents: (events: InboxEventDoc[]) => void
): () => void {
  const cached = inboxCache.get(uid);
  if (cached) onEvents(cached);
  const q = query(collection(db, 'inbox', uid, 'events'), orderBy('createdAtMs', 'desc'), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapInboxDoc(d.id, d.data() as Record<string, unknown>));
      inboxCache.set(uid, list);
      onEvents(list);
    },
    (err) => {
      console.error('Inbox listener warning:', err);
    }
  );
}

export async function loadInboxEvents(uid: string): Promise<InboxEventDoc[]> {
  const path = `inbox/${uid}/events`;
  try {
    const q = query(collection(db, 'inbox', uid, 'events'), orderBy('createdAtMs', 'desc'), limit(30));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => mapInboxDoc(d.id, d.data() as Record<string, unknown>));
    inboxCache.set(uid, list);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ============================================================================
// TWO-WAY FRIEND REQUESTS (Requires recipient acceptance!)
// ============================================================================

function mapFriendRequestDoc(id: string, data: Record<string, unknown>): FriendRequestDoc {
  return {
    id,
    fromUid: String(data.fromUid || ''),
    fromName: String(data.fromName || 'Kaptan'),
    fromUsername: String(data.fromUsername || ''),
    toUid: String(data.toUid || ''),
    toName: String(data.toName || 'Kaptan'),
    toUsername: String(data.toUsername || ''),
    status: (data.status as FriendRequestDoc['status']) || 'pending',
    createdAtMs: Number(data.createdAtMs || 0),
  };
}

const incomingReqFetchedAt = new Map<string, number>();
const outgoingReqFetchedAt = new Map<string, number>();

export async function loadIncomingFriendRequests(
  uid: string,
  options?: { force?: boolean }
): Promise<FriendRequestDoc[]> {
  const cached = incomingFriendReqCache.get(uid);
  const fetchedAt = incomingReqFetchedAt.get(uid) ?? 0;
  if (!options?.force && cached && Date.now() - fetchedAt < LIST_CACHE_TTL_MS) {
    return cached;
  }
  const path = 'friendRequests';
  try {
    const q = query(
      collection(db, 'friendRequests'),
      where('toUid', '==', uid),
      where('status', '==', 'pending'),
      limit(30)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => mapFriendRequestDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    incomingFriendReqCache.set(uid, list);
    incomingReqFetchedAt.set(uid, Date.now());
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadOutgoingFriendRequests(
  uid: string,
  options?: { force?: boolean }
): Promise<FriendRequestDoc[]> {
  const cached = outgoingFriendReqCache.get(uid);
  const fetchedAt = outgoingReqFetchedAt.get(uid) ?? 0;
  if (!options?.force && cached && Date.now() - fetchedAt < LIST_CACHE_TTL_MS) {
    return cached;
  }
  const path = 'friendRequests';
  try {
    const q = query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', uid),
      where('status', '==', 'pending'),
      limit(30)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => mapFriendRequestDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    outgoingFriendReqCache.set(uid, list);
    outgoingReqFetchedAt.set(uid, Date.now());
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendFriendRequest(
  fromUid: string,
  fromName: string,
  fromUsername: string,
  toPlayer: { uid: string; displayName: string; telegramUsername?: string }
): Promise<FriendRequestDoc> {
  if (fromUid === toPlayer.uid) throw new Error('Kendine arkadaşlık isteği gönderemezsin.');
  const path = 'friendRequests';
  try {
    // Check if an open pending request already exists in either direction
    const [outSnap, inSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'friendRequests'),
          where('fromUid', '==', fromUid),
          where('toUid', '==', toPlayer.uid),
          where('status', '==', 'pending'),
          limit(1)
        )
      ),
      getDocs(
        query(
          collection(db, 'friendRequests'),
          where('fromUid', '==', toPlayer.uid),
          where('toUid', '==', fromUid),
          where('status', '==', 'pending'),
          limit(1)
        )
      ),
    ]);
    if (!outSnap.empty) {
      throw new Error('Bu oyuncuya zaten arkadaşlık isteği gönderdin.');
    }
    if (!inSnap.empty) {
      throw new Error('Bu oyuncu sana zaten istek gönderdi! Arkadaşlar sekmesinden kabul et.');
    }

    const reqId = makeUid('frq');
    const createdAtMs = Date.now();
    const payload = {
      fromUid,
      fromName: (fromName || 'Kaptan').slice(0, 40),
      fromUsername: cleanUsername(fromUsername).slice(0, 40),
      toUid: toPlayer.uid,
      toName: (toPlayer.displayName || 'Kaptan').slice(0, 40),
      toUsername: cleanUsername(toPlayer.telegramUsername).slice(0, 40),
      status: 'pending' as const,
      createdAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'friendRequests', reqId), payload);

    void pushInboxEventSafe(toPlayer.uid, {
      type: 'friend_request',
      fromUid,
      fromName: payload.fromName,
      fromUsername: payload.fromUsername,
      title: `Arkadaşlık İsteği: ${payload.fromName}`,
      detail: `${payload.fromName} seninle arkadaş olmak istiyor. Arkadaşlar sekmesinden kabul veya reddet.`,
      amount: 0,
    });

    return {
      id: reqId,
      fromUid: payload.fromUid,
      fromName: payload.fromName,
      fromUsername: payload.fromUsername,
      toUid: payload.toUid,
      toName: payload.toName,
      toUsername: payload.toUsername,
      status: 'pending',
      createdAtMs,
    };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 95) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(
  actorUid: string,
  requestId: string
): Promise<{ friendUid: string; friendName: string; alreadyResolved?: boolean }> {
  const reqRef = doc(db, 'friendRequests', requestId);
  let fromUid = '';
  let fromName = 'Kaptan';
  let toName = 'Kaptan';
  let toUsername = '';
  let alreadyResolved = false;

  try {
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(reqRef);
      if (!rSnap.exists()) {
        // Request was already accepted/cancelled/deleted elsewhere — clean resolution!
        alreadyResolved = true;
        return;
      }
      const rData = rSnap.data();
      if (rData.toUid !== actorUid) throw new Error('Bu isteği sadece alıcı kabul edebilir.');
      fromUid = String(rData.fromUid || '');
      fromName = String(rData.fromName || 'Kaptan');
      if (rData.status !== 'pending') {
        // Clean up orphaned non-pending request document so it never stays stuck
        tx.delete(reqRef);
        alreadyResolved = true;
        return;
      }

      const fromRef = doc(db, 'players', fromUid);
      const toRef = doc(db, 'players', actorUid);
      const fSnap = await tx.get(fromRef);
      const tSnap = await tx.get(toRef);
      if (!fSnap.exists() || !tSnap.exists()) {
        tx.delete(reqRef);
        alreadyResolved = true;
        return;
      }

      const fData = fSnap.data();
      const tData = tSnap.data();
      toName = String(tData.displayName || 'Kaptan');
      toUsername = String(tData.telegramUsername || '');

      const fFriends = Array.isArray(fData.friendUids) ? [...(fData.friendUids as string[])] : [];
      const tFriends = Array.isArray(tData.friendUids) ? [...(tData.friendUids as string[])] : [];
      const alreadyBothFriends = tFriends.includes(fromUid) && fFriends.includes(actorUid);

      if (alreadyBothFriends) {
        tx.delete(reqRef);
        alreadyResolved = true;
        return;
      }

      const fCap = BASE_FRIEND_SLOTS + Math.max(0, Math.floor(Number(fData.friendSlotUpgrades || 0))) * FRIEND_SLOT_STEP;
      const tCap = BASE_FRIEND_SLOTS + Math.max(0, Math.floor(Number(tData.friendSlotUpgrades || 0))) * FRIEND_SLOT_STEP;

      if (!tFriends.includes(fromUid) && tFriends.length >= tCap) {
        throw new Error(`Arkadaş yerin dolu (${tFriends.length}/${tCap}). +10 yer alarak kabul edebilirsin!`);
      }
      if (!fFriends.includes(actorUid) && fFriends.length >= fCap) {
        throw new Error(`${fromName} oyuncusunun arkadaş listesi dolu.`);
      }

      if (!tFriends.includes(fromUid)) tFriends.push(fromUid);
      if (!fFriends.includes(actorUid)) fFriends.push(actorUid);

      tx.delete(reqRef);
      tx.update(toRef, { friendUids: tFriends, updatedAt: serverTimestamp() });
      tx.update(fromRef, { friendUids: fFriends, updatedAt: serverTimestamp() });
    });

    // Always invalidate request caches so stale notifications never reappear!
    incomingFriendReqCache.delete(actorUid);
    incomingReqFetchedAt.delete(actorUid);
    if (fromUid) {
      outgoingFriendReqCache.delete(fromUid);
      outgoingReqFetchedAt.delete(fromUid);
    }

    if (!alreadyResolved && fromUid) {
      void pushInboxEventSafe(fromUid, {
        type: 'friend_accepted',
        fromUid: actorUid,
        fromName: toName,
        fromUsername: toUsername,
        title: `Arkadaşlık Kabul Edildi!`,
        detail: `${toName} arkadaşlık isteğini kabul etti.`,
        amount: 0,
      });
    }

    return { friendUid: fromUid, friendName: fromName, alreadyResolved };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 95) throw err;
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${requestId}`);
  }
}

export async function rejectOrCancelFriendRequest(
  actorUid: string,
  requestId: string,
  mode: 'reject' | 'cancel'
): Promise<void> {
  const reqRef = doc(db, 'friendRequests', requestId);
  try {
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(reqRef);
      if (!rSnap.exists()) return;
      const rData = rSnap.data();
      if (mode === 'reject' && rData.toUid !== actorUid) throw new Error('Yetkin yok.');
      if (mode === 'cancel' && rData.fromUid !== actorUid) throw new Error('Yetkin yok.');
      tx.delete(reqRef);
    });
    incomingFriendReqCache.delete(actorUid);
    incomingReqFetchedAt.delete(actorUid);
    outgoingFriendReqCache.delete(actorUid);
    outgoingReqFetchedAt.delete(actorUid);
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 95) throw err;
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${requestId}`);
  }
}

// ============================================================================
// GLOBAL ADMIN BROADCAST ANNOUNCEMENT (One-time popup per player)
// ============================================================================

export interface GlobalAnnouncement {
  id: string;
  title: string;
  message: string;
  sentByUid: string;
  sentAtMs: number;
}

const ANNOUNCEMENT_DOC_REF = () => doc(db, 'systemConfig', 'announcement');

export async function publishGlobalAnnouncement(
  adminUid: string,
  title: string,
  message: string
): Promise<GlobalAnnouncement> {
  const cleanTitle = (title || 'Duyuru').trim().slice(0, 80) || 'Duyuru';
  const cleanMessage = (message || '').trim().slice(0, 800);
  if (!cleanMessage) {
    throw new Error('Duyuru mesajı boş olamaz.');
  }
  const payload: GlobalAnnouncement = {
    id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    message: cleanMessage,
    sentByUid: (adminUid || 'admin').slice(0, 128),
    sentAtMs: Date.now(),
  };
  await setDoc(ANNOUNCEMENT_DOC_REF(), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
  return payload;
}

export async function clearGlobalAnnouncement(): Promise<void> {
  await deleteDoc(ANNOUNCEMENT_DOC_REF());
}

export function subscribeGlobalAnnouncement(
  cb: (ann: GlobalAnnouncement | null) => void
): () => void {
  try {
    return onSnapshot(
      ANNOUNCEMENT_DOC_REF(),
      (snap) => {
        if (!snap.exists()) {
          cb(null);
          return;
        }
        const d = snap.data() as Record<string, unknown>;
        const id = typeof d.id === 'string' ? d.id.trim() : '';
        const message = typeof d.message === 'string' ? d.message.trim() : '';
        if (!id || !message) {
          cb(null);
          return;
        }
        cb({
          id,
          title: typeof d.title === 'string' && d.title.trim() ? d.title.trim() : 'Duyuru',
          message,
          sentByUid: typeof d.sentByUid === 'string' ? d.sentByUid : '',
          sentAtMs: typeof d.sentAtMs === 'number' && Number.isFinite(d.sentAtMs) ? d.sentAtMs : 0,
        });
      },
      () => {
        // Ignore transient offline/permission errors silently
      }
    );
  } catch {
    return () => {};
  }
}

export async function markInboxEventRead(uid: string, eventId: string): Promise<void> {
  const path = `inbox/${uid}/events/${eventId}`;
  try {
    await updateDoc(doc(db, 'inbox', uid, 'events', eventId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// ATOMIC PEER-TO-PEER MONEY & GIFT TRANSFERS
// ============================================================================

export async function sendMoneyToPlayer(
  fromUid: string,
  toUid: string,
  amountRaw: number,
  note = ''
): Promise<{ newBalance: number }> {
  const amount = Math.round(amountRaw);
  if (fromUid === toUid) throw new Error('Kendine para gönderemezsin.');
  if (!Number.isFinite(amount) || amount < 1) throw new Error('Geçerli bir tutar gir.');

  const fromRef = doc(db, 'players', fromUid);
  const toRef = doc(db, 'players', toUid);
  let fromName = 'Kaptan';
  let fromUsername = '';
  let newBalance = 0;

  try {
    await runTransaction(db, async (tx) => {
      const fromSnap = await tx.get(fromRef);
      const toSnap = await tx.get(toRef);
      if (!fromSnap.exists()) throw new Error('Hesabın bulunamadı.');
      if (!toSnap.exists()) throw new Error('Alıcı oyuncu bulunamadı.');

      const fData = fromSnap.data();
      const tData = toSnap.data();
      fromName = String(fData.displayName || 'Kaptan');
      fromUsername = String(fData.telegramUsername || '');

      const fBal = Number(fData.balance || 0);
      if (fBal < amount) throw new Error('Yetersiz bakiye.');

      const tBal = Number(tData.balance || 0);
      newBalance = fBal - amount;

      const fFish = Array.isArray(fData.fish) ? (fData.fish as OwnedFish[]) : [];
      const fStored = Array.isArray(fData.storedFish) ? (fData.storedFish as OwnedFish[]) : [];
      const fDecor = Array.isArray(fData.ownedDecorIds) ? (fData.ownedDecorIds as string[]) : [];

      const tFish = Array.isArray(tData.fish) ? (tData.fish as OwnedFish[]) : [];
      const tStored = Array.isArray(tData.storedFish) ? (tData.storedFish as OwnedFish[]) : [];
      const tDecor = Array.isArray(tData.ownedDecorIds) ? (tData.ownedDecorIds as string[]) : [];

      tx.update(fromRef, {
        balance: newBalance,
        netWorth: computeDocNetWorth(newBalance, fFish, fStored, fDecor),
        updatedAt: serverTimestamp(),
      });
      tx.update(toRef, {
        balance: tBal + amount,
        netWorth: computeDocNetWorth(tBal + amount, tFish, tStored, tDecor),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(toUid, {
      type: 'money_received',
      fromUid,
      fromName,
      fromUsername,
      title: `+$${amount.toLocaleString('en-US')} geldi`,
      detail: note.trim() ? `${fromName}: "${note.trim().slice(0, 120)}"` : `${fromName} sana para gönderdi.`,
      amount,
    });

    return { newBalance };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `players/${toUid}`);
  }
}

export async function sendFishGiftToPlayer(
  fromUid: string,
  toUid: string,
  fishUid: string
): Promise<{ giftedSpeciesName: string }> {
  if (fromUid === toUid) throw new Error('Kendine hediye gönderemezsin.');
  const fromRef = doc(db, 'players', fromUid);
  const toRef = doc(db, 'players', toUid);
  let fromName = 'Kaptan';
  let fromUsername = '';
  let giftedSpeciesName = '';

  try {
    await runTransaction(db, async (tx) => {
      const fromSnap = await tx.get(fromRef);
      const toSnap = await tx.get(toRef);
      if (!fromSnap.exists() || !toSnap.exists()) throw new Error('Oyuncu bulunamadı.');

      const fData = fromSnap.data();
      const tData = toSnap.data();
      fromName = String(fData.displayName || 'Kaptan');
      fromUsername = String(fData.telegramUsername || '');

      const fFish = Array.isArray(fData.fish) ? (fData.fish as OwnedFish[]) : [];
      const fStored = Array.isArray(fData.storedFish) ? (fData.storedFish as OwnedFish[]) : [];
      const targetFish = fFish.find((f) => f.uid === fishUid) || fStored.find((f) => f.uid === fishUid);
      if (!targetFish) throw new Error('Balık envanterinde bulunamadı.');

      const nextFFish = fFish.filter((f) => f.uid !== fishUid);
      const nextFStored = fStored.filter((f) => f.uid !== fishUid);
      const fBal = Number(fData.balance || 0);
      const fDecor = Array.isArray(fData.ownedDecorIds) ? (fData.ownedDecorIds as string[]) : [];

      const tFish = Array.isArray(tData.fish) ? (tData.fish as OwnedFish[]) : [];
      const tStored = Array.isArray(tData.storedFish) ? (tData.storedFish as OwnedFish[]) : [];
      const tTankLevel = Number(tData.tankLevel || 1);
      const tStorageLevel = Number(tData.storageLevel || 1);
      const tBal = Number(tData.balance || 0);
      const tDecor = Array.isArray(tData.ownedDecorIds) ? (tData.ownedDecorIds as string[]) : [];

      const placed = placeFishIntoPlayerArrays(tFish, tStored, tTankLevel, tStorageLevel, targetFish, true);
      if (!placed.ok) {
        throw new Error('Alıcının akvaryumu ve deposu dolu! Balık gönderilemedi.');
      }
      giftedSpeciesName = getSpeciesById(targetFish.speciesId).name;

      tx.update(fromRef, {
        fish: nextFFish,
        storedFish: nextFStored,
        fishCount: nextFFish.length + nextFStored.length,
        netWorth: computeDocNetWorth(fBal, nextFFish, nextFStored, fDecor),
        updatedAt: serverTimestamp(),
      });
      tx.update(toRef, {
        fish: placed.fish,
        storedFish: placed.storedFish,
        fishCount: placed.fish.length + placed.storedFish.length,
        netWorth: computeDocNetWorth(tBal, placed.fish, placed.storedFish, tDecor),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(toUid, {
      type: 'fish_gift',
      fromUid,
      fromName,
      fromUsername,
      title: `Hediye balık: ${giftedSpeciesName}`,
      detail: `${fromName} sana ${giftedSpeciesName} hediye etti!`,
      amount: 0,
    });
    return { giftedSpeciesName };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `players/${toUid}`);
  }
}

export async function sendFoodGiftToPlayer(
  fromUid: string,
  toUid: string,
  foodId: string,
  qtyRaw: number
): Promise<void> {
  const qty = Math.max(1, Math.floor(qtyRaw));
  if (fromUid === toUid) throw new Error('Kendine hediye gönderemezsin.');
  const fromRef = doc(db, 'players', fromUid);
  const toRef = doc(db, 'players', toUid);
  let fromName = 'Kaptan';
  let fromUsername = '';

  try {
    await runTransaction(db, async (tx) => {
      const fromSnap = await tx.get(fromRef);
      const toSnap = await tx.get(toRef);
      if (!fromSnap.exists() || !toSnap.exists()) throw new Error('Oyuncu bulunamadı.');

      const fData = fromSnap.data();
      const tData = toSnap.data();
      fromName = String(fData.displayName || 'Kaptan');
      fromUsername = String(fData.telegramUsername || '');

      const fInv = { ...((fData.foodInventory as Record<string, number>) ?? {}) };
      if ((fInv[foodId] ?? 0) < qty) throw new Error('Yeterli yem yok.');
      fInv[foodId] = Math.max(0, (fInv[foodId] ?? 0) - qty);
      if (fInv[foodId] === 0) delete fInv[foodId];

      const tInv = { ...((tData.foodInventory as Record<string, number>) ?? {}) };
      tInv[foodId] = (tInv[foodId] ?? 0) + qty;

      tx.update(fromRef, { foodInventory: fInv, updatedAt: serverTimestamp() });
      tx.update(toRef, { foodInventory: tInv, updatedAt: serverTimestamp() });
    });

    const food = getFoodById(foodId);
    void pushInboxEventSafe(toUid, {
      type: 'food_gift',
      fromUid,
      fromName,
      fromUsername,
      title: `Hediye yem: ${food.name} x${qty}`,
      detail: `${fromName} sana ${qty} adet ${food.name} gönderdi!`,
      amount: 0,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `players/${toUid}`);
  }
}

// ============================================================================
// ATOMIC ONLINE MARKETPLACE (LISTINGS + OFFERS + ESCROW + ZERO-LOSS TRADES)
// ============================================================================

export function subscribeOpenMarketListings(
  onListings: (listings: MarketListingDoc[]) => void
): () => void {
  if (openMarketCache) onListings(pruneExpiredMarketListings(openMarketCache));
  const q = query(collection(db, 'marketListings'), where('status', '==', 'open'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const raw = snap.docs
        .map((d) => mapListingDoc(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      const list = pruneExpiredMarketListings(raw);
      openMarketCache = list;
      onListings(list);
    },
    (err) => {
      console.error('Market listener warning:', err);
    }
  );
}

export async function loadOpenMarketListings(): Promise<MarketListingDoc[]> {
  const path = 'marketListings';
  try {
    const q = query(
      collection(db, 'marketListings'),
      where('status', '==', 'open'),
      limit(50)
    );
    const snap = await getDocs(q);
    const raw = snap.docs
      .map((d) => mapListingDoc(d.id, d.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const list = pruneExpiredMarketListings(raw);
    openMarketCache = list;
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadMyMarketListings(uid: string): Promise<MarketListingDoc[]> {
  const path = 'marketListings';
  try {
    const q = query(
      collection(db, 'marketListings'),
      where('sellerUid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const raw = snap.docs
      .map((d) => mapListingDoc(d.id, d.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const list = pruneExpiredMarketListings(raw);
    myListingsCache.set(uid, list);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function mapListingDoc(id: string, data: Record<string, unknown>): MarketListingDoc {
  return {
    id,
    sellerUid: String(data.sellerUid || ''),
    sellerName: String(data.sellerName || 'Kaptan'),
    sellerUsername: String(data.sellerUsername || ''),
    sellerTelegramId: String(data.sellerTelegramId || ''),
    fish: data.fish as OwnedFish,
    speciesId: String(data.speciesId || ''),
    speciesName: String(data.speciesName || ''),
    speciesNameLower: String(data.speciesNameLower || ''),
    rarity: (data.rarity as RarityId) || 'common',
    fromCase: Boolean(data.fromCase),
    askPrice: Number(data.askPrice || 0),
    status: (data.status as MarketListingDoc['status']) || 'open',
    buyerUid: String(data.buyerUid || ''),
    soldPrice: Number(data.soldPrice || 0),
    offerCount: Number(data.offerCount || 0),
    createdAtMs: Number(data.createdAtMs || 0),
  };
}

export async function createMarketListing(
  sellerUid: string,
  fishUid: string,
  askPriceRaw: number
): Promise<string> {
  const askPrice = Math.round(askPriceRaw);
  if (!Number.isFinite(askPrice) || askPrice < 1 || askPrice > 100_000_000) {
    throw new Error('Geçerli bir satış fiyatı gir ($1 - $100M).');
  }

  const listingId = makeUid('mkt');
  const sellerRef = doc(db, 'players', sellerUid);
  const listingRef = doc(db, 'marketListings', listingId);

  try {
    await runTransaction(db, async (tx) => {
      const sellerSnap = await tx.get(sellerRef);
      if (!sellerSnap.exists()) throw new Error('Oyuncu profili bulunamadı.');

      const sData = sellerSnap.data();
      const sFish = Array.isArray(sData.fish) ? (sData.fish as OwnedFish[]) : [];
      const sStored = Array.isArray(sData.storedFish) ? (sData.storedFish as OwnedFish[]) : [];
      const targetFish = sFish.find((f) => f.uid === fishUid) || sStored.find((f) => f.uid === fishUid);
      if (!targetFish) throw new Error('Balık envanterinde bulunamadı.');

      const nextFish = sFish.filter((f) => f.uid !== fishUid);
      const nextStored = sStored.filter((f) => f.uid !== fishUid);
      const sp = getSpeciesById(targetFish.speciesId);

      tx.update(sellerRef, {
        fish: nextFish,
        storedFish: nextStored,
        fishCount: nextFish.length + nextStored.length,
        netWorth: computeDocNetWorth(
          Number(sData.balance || 0),
          nextFish,
          nextStored,
          Array.isArray(sData.ownedDecorIds) ? (sData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });

      tx.set(listingRef, {
        sellerUid,
        sellerName: String(sData.displayName || 'Kaptan').slice(0, 40),
        sellerUsername: String(sData.telegramUsername || '').slice(0, 40),
        sellerTelegramId: String(sData.telegramId || '').slice(0, 32),
        fish: targetFish,
        speciesId: sp.id,
        speciesName: sp.name.slice(0, 80),
        speciesNameLower: sp.name.toLowerCase().slice(0, 80),
        rarity: sp.rarity,
        fromCase: targetFish.source === 'case' || Boolean(sp.caseOnly),
        askPrice,
        status: 'open',
        buyerUid: '',
        soldPrice: 0,
        offerCount: 0,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return listingId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `marketListings/${listingId}`);
  }
}

export async function cancelMarketListing(sellerUid: string, listingId: string): Promise<void> {
  const listingRef = doc(db, 'marketListings', listingId);
  const sellerRef = doc(db, 'players', sellerUid);

  try {
    await runTransaction(db, async (tx) => {
      const lSnap = await tx.get(listingRef);
      const sSnap = await tx.get(sellerRef);
      if (!lSnap.exists()) throw new Error('İlan bulunamadı.');
      if (!sSnap.exists()) throw new Error('Profil bulunamadı.');

      const lData = lSnap.data();
      if (lData.sellerUid !== sellerUid) throw new Error('Sadece kendi ilanını iptal edebilirsin.');
      if (lData.status !== 'open') throw new Error('Bu ilan zaten kapalı.');

      const sData = sSnap.data();
      const sFish = Array.isArray(sData.fish) ? (sData.fish as OwnedFish[]) : [];
      const sStored = Array.isArray(sData.storedFish) ? (sData.storedFish as OwnedFish[]) : [];
      const placed = placeFishIntoPlayerArrays(
        sFish,
        sStored,
        Number(sData.tankLevel || 1),
        Number(sData.storageLevel || 1),
        lData.fish as OwnedFish,
        false
      );
      if (!placed.ok) throw new Error(placed.error);

      tx.delete(listingRef);
      tx.update(sellerRef, {
        fish: placed.fish,
        storedFish: placed.storedFish,
        fishCount: placed.fish.length + placed.storedFish.length,
        netWorth: computeDocNetWorth(
          Number(sData.balance || 0),
          placed.fish,
          placed.storedFish,
          Array.isArray(sData.ownedDecorIds) ? (sData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `marketListings/${listingId}`);
  }
}

export async function buyMarketListingNow(buyerUid: string, listingId: string): Promise<{ paid: number; speciesName: string }> {
  const listingRef = doc(db, 'marketListings', listingId);
  const buyerRef = doc(db, 'players', buyerUid);
  let sellerUid = '';
  let buyerName = 'Kaptan';
  let buyerUsername = '';
  let paid = 0;
  let speciesName = '';

  try {
    await runTransaction(db, async (tx) => {
      const lSnap = await tx.get(listingRef);
      if (!lSnap.exists()) throw new Error('İlan bulunamadı.');
      const lData = lSnap.data();
      if (lData.status !== 'open') throw new Error('Bu ilan artık aktif değil.');
      if (isMarketListingExpired(Number(lData.createdAtMs || 0))) {
        throw new Error('Bu ilanın 1 haftalık süresi dolmuş.');
      }
      sellerUid = String(lData.sellerUid);
      if (sellerUid === buyerUid) throw new Error('Kendi ilanını satın alamazsın.');

      paid = Number(lData.askPrice || 0);
      speciesName = String(lData.speciesName || 'Balık');

      const sellerRef = doc(db, 'players', sellerUid);
      const bSnap = await tx.get(buyerRef);
      const sSnap = await tx.get(sellerRef);
      if (!bSnap.exists() || !sSnap.exists()) throw new Error('Oyuncu verisi bulunamadı.');

      const bData = bSnap.data();
      const sData = sSnap.data();
      buyerName = String(bData.displayName || 'Kaptan');
      buyerUsername = String(bData.telegramUsername || '');

      const bBal = Number(bData.balance || 0);
      if (bBal < paid) throw new Error('Yetersiz bakiye.');

      const bFish = Array.isArray(bData.fish) ? (bData.fish as OwnedFish[]) : [];
      const bStored = Array.isArray(bData.storedFish) ? (bData.storedFish as OwnedFish[]) : [];
      const placed = placeFishIntoPlayerArrays(
        bFish,
        bStored,
        Number(bData.tankLevel || 1),
        Number(bData.storageLevel || 1),
        lData.fish as OwnedFish,
        true
      );
      if (!placed.ok) throw new Error(placed.error);

      const sBal = Number(sData.balance || 0);
      const sFish = Array.isArray(sData.fish) ? (sData.fish as OwnedFish[]) : [];
      const sStored = Array.isArray(sData.storedFish) ? (sData.storedFish as OwnedFish[]) : [];

      tx.update(listingRef, {
        status: 'sold',
        buyerUid,
        soldPrice: paid,
        updatedAt: serverTimestamp(),
      });
      tx.update(buyerRef, {
        balance: bBal - paid,
        fish: placed.fish,
        storedFish: placed.storedFish,
        fishCount: placed.fish.length + placed.storedFish.length,
        netWorth: computeDocNetWorth(
          bBal - paid,
          placed.fish,
          placed.storedFish,
          Array.isArray(bData.ownedDecorIds) ? (bData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
      tx.update(sellerRef, {
        balance: sBal + paid,
        netWorth: computeDocNetWorth(
          sBal + paid,
          sFish,
          sStored,
          Array.isArray(sData.ownedDecorIds) ? (sData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(sellerUid, {
      type: 'market_sold',
      fromUid: buyerUid,
      fromName: buyerName,
      fromUsername: buyerUsername,
      title: `Satıldı: ${speciesName}`,
      detail: `${buyerName} ilanını $${paid.toLocaleString('en-US')} karşılığında satın aldı.`,
      amount: paid,
    });

    return { paid, speciesName };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `marketListings/${listingId}`);
  }
}

export async function createMarketOffer(
  buyerUid: string,
  listingId: string,
  amountRaw: number,
  message = ''
): Promise<string> {
  const amount = Math.round(amountRaw);
  if (!Number.isFinite(amount) || amount < 1 || amount > 100_000_000) {
    throw new Error('Geçerli bir teklif tutarı gir.');
  }

  const offerId = makeUid('ofr');
  const listingRef = doc(db, 'marketListings', listingId);
  const buyerRef = doc(db, 'players', buyerUid);
  const offerRef = doc(db, 'marketOffers', offerId);

  let sellerUid = '';
  let buyerName = 'Kaptan';
  let buyerUsername = '';
  let speciesName = '';

  try {
    await runTransaction(db, async (tx) => {
      const lSnap = await tx.get(listingRef);
      const bSnap = await tx.get(buyerRef);
      if (!lSnap.exists()) throw new Error('İlan bulunamadı.');
      if (!bSnap.exists()) throw new Error('Oyuncu profili bulunamadı.');

      const lData = lSnap.data();
      if (lData.status !== 'open') throw new Error('Bu ilan artık teklife kapalı.');
      if (isMarketListingExpired(Number(lData.createdAtMs || 0))) {
        throw new Error('Bu ilanın 1 haftalık süresi dolmuş.');
      }
      sellerUid = String(lData.sellerUid);
      if (sellerUid === buyerUid) throw new Error('Kendi ilanına teklif veremezsin.');

      const bData = bSnap.data();
      buyerName = String(bData.displayName || 'Kaptan');
      buyerUsername = String(bData.telegramUsername || '');
      speciesName = String(lData.speciesName || 'Balık');

      const bBal = Number(bData.balance || 0);
      if (bBal < amount) throw new Error('Teklif için yeterli bakiyen yok (tutar emanette tutulur).');

      const bFish = Array.isArray(bData.fish) ? (bData.fish as OwnedFish[]) : [];
      const bStored = Array.isArray(bData.storedFish) ? (bData.storedFish as OwnedFish[]) : [];

      // Escrow buyer's money atomically so offers are 100% real and zero-error!
      tx.update(buyerRef, {
        balance: bBal - amount,
        netWorth: computeDocNetWorth(
          bBal - amount,
          bFish,
          bStored,
          Array.isArray(bData.ownedDecorIds) ? (bData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
      tx.update(listingRef, {
        offerCount: Number(lData.offerCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      tx.set(offerRef, {
        listingId,
        listingSpeciesName: speciesName.slice(0, 80),
        listingRarity: (lData.rarity as RarityId) || 'common',
        sellerUid,
        buyerUid,
        buyerName: buyerName.slice(0, 40),
        buyerUsername: buyerUsername.slice(0, 40),
        amount,
        message: message.trim().slice(0, 160),
        status: 'pending',
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(sellerUid, {
      type: 'market_offer',
      fromUid: buyerUid,
      fromName: buyerName,
      fromUsername: buyerUsername,
      title: `Yeni Teklif: $${amount.toLocaleString('en-US')}`,
      detail: `${buyerName}, ${speciesName} için $${amount.toLocaleString('en-US')} teklif etti.`,
      amount,
    });
    return offerId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `marketOffers/${offerId}`);
  }
}

export async function loadIncomingOffers(sellerUid: string): Promise<MarketOfferDoc[]> {
  const path = 'marketOffers';
  try {
    const q = query(
      collection(db, 'marketOffers'),
      where('sellerUid', '==', sellerUid),
      limit(30)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => mapOfferDoc(d.id, d.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    incomingOffersCache.set(sellerUid, list);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadMyOutgoingOffers(buyerUid: string): Promise<MarketOfferDoc[]> {
  const path = 'marketOffers';
  try {
    const q = query(
      collection(db, 'marketOffers'),
      where('buyerUid', '==', buyerUid),
      limit(30)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => mapOfferDoc(d.id, d.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    outgoingOffersCache.set(buyerUid, list);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function mapOfferDoc(id: string, data: Record<string, unknown>): MarketOfferDoc {
  return {
    id,
    listingId: String(data.listingId || ''),
    listingSpeciesName: String(data.listingSpeciesName || ''),
    listingRarity: (data.listingRarity as RarityId) || 'common',
    sellerUid: String(data.sellerUid || ''),
    buyerUid: String(data.buyerUid || ''),
    buyerName: String(data.buyerName || 'Kaptan'),
    buyerUsername: String(data.buyerUsername || ''),
    amount: Number(data.amount || 0),
    message: String(data.message || ''),
    status: (data.status as MarketOfferDoc['status']) || 'pending',
    createdAtMs: Number(data.createdAtMs || 0),
  };
}

export async function acceptMarketOffer(sellerUid: string, offerId: string): Promise<void> {
  const offerRef = doc(db, 'marketOffers', offerId);
  let buyerUid = '';
  let sellerName = 'Kaptan';
  let sellerUsername = '';
  let speciesName = '';
  let amount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const oSnap = await tx.get(offerRef);
      if (!oSnap.exists()) throw new Error('Teklif bulunamadı.');
      const oData = oSnap.data();
      if (oData.sellerUid !== sellerUid) throw new Error('Bu teklif sana ait değil.');
      if (oData.status !== 'pending') throw new Error('Bu teklif artık beklemede değil.');

      const listingRef = doc(db, 'marketListings', String(oData.listingId));
      const lSnap = await tx.get(listingRef);
      if (!lSnap.exists()) throw new Error('İlan bulunamadı.');
      const lData = lSnap.data();
      if (lData.status !== 'open') throw new Error('İlan zaten satıldı veya iptal edildi.');

      buyerUid = String(oData.buyerUid);
      amount = Number(oData.amount || 0);
      speciesName = String(lData.speciesName || 'Balık');

      const sellerRef = doc(db, 'players', sellerUid);
      const buyerRef = doc(db, 'players', buyerUid);
      const sSnap = await tx.get(sellerRef);
      const bSnap = await tx.get(buyerRef);
      if (!sSnap.exists() || !bSnap.exists()) throw new Error('Oyuncu verisi bulunamadı.');

      const sData = sSnap.data();
      const bData = bSnap.data();
      sellerName = String(sData.displayName || 'Kaptan');
      sellerUsername = String(sData.telegramUsername || '');

      const sBal = Number(sData.balance || 0);
      const sFish = Array.isArray(sData.fish) ? (sData.fish as OwnedFish[]) : [];
      const sStored = Array.isArray(sData.storedFish) ? (sData.storedFish as OwnedFish[]) : [];

      const bBal = Number(bData.balance || 0);
      const bFish = Array.isArray(bData.fish) ? (bData.fish as OwnedFish[]) : [];
      const bStored = Array.isArray(bData.storedFish) ? (bData.storedFish as OwnedFish[]) : [];
      const placed = placeFishIntoPlayerArrays(
        bFish,
        bStored,
        Number(bData.tankLevel || 1),
        Number(bData.storageLevel || 1),
        lData.fish as OwnedFish,
        true
      );
      if (!placed.ok) {
        throw new Error('Alıcının akvaryumu ve deposu dolu olduğu için teklif kabul edilemiyor.');
      }

      // Atomic transfer: money to seller, fish to buyer (buyer already escrowed money on offer create!)
      tx.delete(offerRef);
      tx.update(listingRef, {
        status: 'sold',
        buyerUid,
        soldPrice: amount,
        updatedAt: serverTimestamp(),
      });
      tx.update(sellerRef, {
        balance: sBal + amount,
        netWorth: computeDocNetWorth(
          sBal + amount,
          sFish,
          sStored,
          Array.isArray(sData.ownedDecorIds) ? (sData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
      tx.update(buyerRef, {
        fish: placed.fish,
        storedFish: placed.storedFish,
        fishCount: placed.fish.length + placed.storedFish.length,
        netWorth: computeDocNetWorth(
          bBal,
          placed.fish,
          placed.storedFish,
          Array.isArray(bData.ownedDecorIds) ? (bData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(buyerUid, {
      type: 'offer_accepted',
      fromUid: sellerUid,
      fromName: sellerName,
      fromUsername: sellerUsername,
      title: `Teklifin kabul edildi: ${speciesName}`,
      detail: `${sellerName} $${amount.toLocaleString('en-US')} teklifini kabul etti. Balık akvaryumunda/depoda!`,
      amount,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `marketOffers/${offerId}`);
  }
}

export async function rejectOrCancelMarketOffer(
  actorUid: string,
  offerId: string,
  mode: 'reject' | 'cancel' | 'refund'
): Promise<void> {
  const offerRef = doc(db, 'marketOffers', offerId);
  let notifyBuyerUid = '';
  let speciesName = '';
  let amount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const oSnap = await tx.get(offerRef);
      if (!oSnap.exists()) throw new Error('Teklif bulunamadı.');
      const oData = oSnap.data();
      if (oData.status !== 'pending') throw new Error('Bu teklif zaten sonuçlanmış.');

      if (mode === 'reject' && oData.sellerUid !== actorUid) throw new Error('Yetkin yok.');
      if ((mode === 'cancel' || mode === 'refund') && oData.buyerUid !== actorUid) throw new Error('Yetkin yok.');

      notifyBuyerUid = String(oData.buyerUid);
      speciesName = String(oData.listingSpeciesName || 'Balık');
      amount = Number(oData.amount || 0);

      const buyerRef = doc(db, 'players', notifyBuyerUid);
      const bSnap = await tx.get(buyerRef);
      if (!bSnap.exists()) throw new Error('Alıcı profili bulunamadı.');
      const bData = bSnap.data();
      const bBal = Number(bData.balance || 0);
      const bFish = Array.isArray(bData.fish) ? (bData.fish as OwnedFish[]) : [];
      const bStored = Array.isArray(bData.storedFish) ? (bData.storedFish as OwnedFish[]) : [];

      tx.delete(offerRef);
      tx.update(buyerRef, {
        balance: bBal + amount,
        netWorth: computeDocNetWorth(
          bBal + amount,
          bFish,
          bStored,
          Array.isArray(bData.ownedDecorIds) ? (bData.ownedDecorIds as string[]) : []
        ),
        updatedAt: serverTimestamp(),
      });
    });

    if (mode === 'reject' && notifyBuyerUid) {
      void pushInboxEventSafe(notifyBuyerUid, {
        type: 'offer_rejected',
        fromUid: actorUid,
        fromName: 'Pazar',
        fromUsername: '',
        title: `Teklif reddedildi (${speciesName})`,
        detail: `$${amount.toLocaleString('en-US')} tutarın hesabına iade edildi.`,
        amount,
      });
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `marketOffers/${offerId}`);
  }
}

export function getDisplayNetWorth(state: GameSaveData): number {
  return calculateNetWorth(state);
}

// ============================================================================
// REAL-TIME CROSS-DEVICE PLAYER SYNC (Single Telegram Account!)
// ============================================================================

export function subscribeOnlinePlayer(
  uid: string,
  onUpdate: (data: Record<string, unknown>, hasPendingWrites: boolean) => void
): () => void {
  const ref = doc(db, 'players', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      cacheOnlinePlayer(uid, data);
      onUpdate(data, snap.metadata.hasPendingWrites);
    },
    (err) => {
      console.error('Player live sync warning:', err);
    }
  );
}

// ============================================================================
// ADMIN GOD MODE OPERATIONS (UI gated strictly to Telegram ID 976640409)
// ============================================================================

export async function adminLoadAllPlayers(maxCount = 50): Promise<LeaderboardEntry[]> {
  const path = 'players';
  try {
    const q = query(collection(db, 'players'), orderBy('netWorth', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d, idx) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Kaptan'),
        telegramId: String(data.telegramId || ''),
        telegramUsername: String(data.telegramUsername || ''),
        balance: Number(data.balance || 0),
        netWorth: Number(data.netWorth || 0),
        fishCount: Number(data.fishCount || 0),
        tankLevel: Number(data.tankLevel || 1),
        rank: idx + 1,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminSendMoney(
  targetUid: string,
  amountRaw: number,
  adminUid: string,
  note = 'Yönetici hediyesi'
): Promise<number> {
  const amount = Math.round(amountRaw);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Geçerli bir tutar gir.');
  const targetRef = doc(db, 'players', targetUid);
  let nextBal = 0;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetRef);
      if (!snap.exists()) throw new Error('Oyuncu bulunamadı.');
      const data = snap.data();
      const curBal = Number(data.balance || 0);
      nextBal = Math.min(1_000_000_000, curBal + amount);
      const fish = Array.isArray(data.fish) ? (data.fish as OwnedFish[]) : [];
      const stored = Array.isArray(data.storedFish) ? (data.storedFish as OwnedFish[]) : [];
      const decors = Array.isArray(data.ownedDecorIds) ? (data.ownedDecorIds as string[]) : [];
      tx.update(targetRef, {
        balance: nextBal,
        netWorth: computeDocNetWorth(nextBal, fish, stored, decors),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(targetUid, {
      type: 'money_received',
      fromUid: adminUid,
      fromName: 'Yönetici',
      fromUsername: 'xaliqmustafayev',
      title: `+$${amount.toLocaleString('en-US')} gönderildi`,
      detail: note.slice(0, 120),
      amount,
    });
    return nextBal;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `players/${targetUid}`);
  }
}

export async function adminSetPlayerBalance(targetUid: string, balanceRaw: number): Promise<number> {
  const nextBal = Math.max(0, Math.min(1_000_000_000, Math.round(balanceRaw)));
  const targetRef = doc(db, 'players', targetUid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetRef);
      if (!snap.exists()) throw new Error('Oyuncu bulunamadı.');
      const data = snap.data();
      const fish = Array.isArray(data.fish) ? (data.fish as OwnedFish[]) : [];
      const stored = Array.isArray(data.storedFish) ? (data.storedFish as OwnedFish[]) : [];
      const decors = Array.isArray(data.ownedDecorIds) ? (data.ownedDecorIds as string[]) : [];
      tx.update(targetRef, {
        balance: nextBal,
        netWorth: computeDocNetWorth(nextBal, fish, stored, decors),
        updatedAt: serverTimestamp(),
      });
    });
    return nextBal;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `players/${targetUid}`);
  }
}

export async function adminSendFish(
  targetUid: string,
  speciesId: string,
  adminUid: string
): Promise<{ speciesName: string }> {
  const sp = getSpeciesById(speciesId);
  const targetRef = doc(db, 'players', targetUid);
  const newFish: OwnedFish = {
    uid: makeUid('admfish'),
    speciesId: sp.id,
    nickname: sp.name,
    acquiredAt: Date.now(),
    source: 'case',
    growth: BABY_START_GROWTH,
    hueShift: 0,
    hunger: 100,
    hp: sp.maxHp,
    lastEggAt: Date.now(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetRef);
      if (!snap.exists()) throw new Error('Oyuncu bulunamadı.');
      const data = snap.data();
      const fish = Array.isArray(data.fish) ? (data.fish as OwnedFish[]) : [];
      const stored = Array.isArray(data.storedFish) ? (data.storedFish as OwnedFish[]) : [];
      const tankLevel = Number(data.tankLevel || 1);
      const storageLevel = Number(data.storageLevel || 1);
      const bal = Number(data.balance || 0);
      const decors = Array.isArray(data.ownedDecorIds) ? (data.ownedDecorIds as string[]) : [];
      const placed = placeFishIntoPlayerArrays(fish, stored, tankLevel, storageLevel, newFish, false);
      if (!placed.ok) throw new Error(placed.error);
      tx.update(targetRef, {
        fish: placed.fish,
        storedFish: placed.storedFish,
        fishCount: placed.fish.length + placed.storedFish.length,
        netWorth: computeDocNetWorth(bal, placed.fish, placed.storedFish, decors),
        updatedAt: serverTimestamp(),
      });
    });

    void pushInboxEventSafe(targetUid, {
      type: 'fish_gift',
      fromUid: adminUid,
      fromName: 'Yönetici',
      fromUsername: 'xaliqmustafayev',
      title: `Hediye balık: ${sp.name}`,
      detail: `Yönetici sana ${sp.name} gönderdi!`,
      amount: 0,
    });
    return { speciesName: sp.name };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && err.message.length < 90) throw err;
    handleFirestoreError(err, OperationType.WRITE, `players/${targetUid}`);
  }
}

export async function adminDeletePlayer(targetUid: string): Promise<void> {
  const path = `players/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'players', targetUid));
    playerDocCache.delete(targetUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

