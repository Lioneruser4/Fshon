import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getSpeciesById, resolveSpeciesId } from '../game/catalog';
import {
  executeRaid,
  getOwnedFishTotalValue,
  getRaidBlockReason,
  isTargetOnline,
  type RaidResult,
  type RaidTargetSnapshot,
} from '../game/rules';
import { GameSaveData, OwnedFish, TankEgg } from '../game/types';
import { db } from './firebase';
import { cacheOnlinePlayer, computeFishNetWorthFromDoc } from './onlineService';

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizeCloudFish(raw: unknown): OwnedFish | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.uid !== 'string' || !r.uid || typeof r.speciesId !== 'string' || !r.speciesId) return null;
  const speciesId = resolveSpeciesId(r.speciesId);
  const sp = getSpeciesById(speciesId);
  const sourceRaw = typeof r.source === 'string' ? r.source : 'shop';
  const source = (
    ['starter', 'shop', 'egg', 'case', 'trade', 'raid'].includes(sourceRaw) ? sourceRaw : 'shop'
  ) as OwnedFish['source'];
  return {
    uid: r.uid,
    speciesId,
    nickname: typeof r.nickname === 'string' && r.nickname.trim() ? r.nickname : sp.name,
    acquiredAt: num(r.acquiredAt, Date.now()),
    source,
    growth: num(r.growth, 1),
    hueShift: num(r.hueShift, 0),
    hunger: num(r.hunger, 100),
    hp: num(r.hp, sp.maxHp),
    rolledSellPrice:
      typeof r.rolledSellPrice === 'number' && r.rolledSellPrice > 0 ? Math.round(r.rolledSellPrice) : undefined,
    tradeValue:
      typeof r.tradeValue === 'number' && Number.isFinite(r.tradeValue) && r.tradeValue > 0
        ? Math.round(r.tradeValue)
        : undefined,
  };
}

function normalizeCloudEgg(raw: unknown): TankEgg | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.uid !== 'string' || !r.uid || typeof r.speciesId !== 'string' || !r.speciesId) return null;
  return {
    uid: r.uid,
    speciesId: resolveSpeciesId(r.speciesId),
    parentFishUid: typeof r.parentFishUid === 'string' ? r.parentFishUid : '',
    value: Math.max(0, Math.round(num(r.value, 0))),
    createdAt: num(r.createdAt, Date.now()),
    x: num(r.x, 0.5),
    y: num(r.y, 0.4),
    z: num(r.z, 0),
    collected: Boolean(r.collected),
  };
}

export function buildRaidTargetSnapshot(targetUid: string, data: Record<string, unknown>): RaidTargetSnapshot {
  const fishRaw = Array.isArray(data.fish) ? (data.fish as unknown[]) : [];
  const storedRaw = Array.isArray(data.storedFish) ? (data.storedFish as unknown[]) : [];
  const eggsRaw = Array.isArray(data.eggs) ? (data.eggs as unknown[]) : [];
  return {
    uid: targetUid,
    displayName: typeof data.displayName === 'string' && data.displayName.trim() ? data.displayName.slice(0, 40) : 'Kaptan',
    onlineAt: num(data.onlineAt, 0),
    fish: fishRaw.map(normalizeCloudFish).filter((f): f is OwnedFish => f !== null),
    storedFish: storedRaw.map(normalizeCloudFish).filter((f): f is OwnedFish => f !== null),
    eggs: eggsRaw.map(normalizeCloudEgg).filter((e): e is TankEgg => e !== null),
  };
}

export interface RaidTargetInfo {
  snapshot: RaidTargetSnapshot;
  fishValue: number;
  online: boolean;
  blockReason: string | null;
}

export async function fetchRaidTargetInfo(
  targetUid: string,
  attackerState: GameSaveData,
  nowMs = Date.now()
): Promise<{ ok: true; info: RaidTargetInfo } | { ok: false; error: string }> {
  try {
    const snap = await getDoc(doc(db, 'players', targetUid));
    if (!snap.exists()) return { ok: false, error: 'Oyuncu bulunamadı.' };
    const data = snap.data() as Record<string, unknown>;
    cacheOnlinePlayer(targetUid, data);
    const snapshot = buildRaidTargetSnapshot(targetUid, data);
    return {
      ok: true,
      info: {
        snapshot,
        fishValue: getOwnedFishTotalValue(snapshot.fish, snapshot.storedFish),
        online: isTargetOnline(snapshot.onlineAt, nowMs),
        blockReason: getRaidBlockReason(attackerState, snapshot, nowMs),
      },
    };
  } catch {
    return { ok: false, error: 'Rakip bilgisi alınamadı. Bağlantını kontrol et.' };
  }
}

/**
 * Performs a full PvP raid:
 * 1. Reads the target's fresh player document (must be offline, fish value >= 100k, cooldown ok).
 * 2. Simulates the battle and loot locally with rules.executeRaid.
 * 3. Writes the victim's remaining fish/eggs and the raid report to their player document.
 * Returns the raid result including the new attacker state.
 */
export async function performPlayerRaid(params: {
  attackerState: GameSaveData;
  attackerUid: string;
  attackerName: string;
  targetUid: string;
  nowMs?: number;
  rng?: () => number;
}): Promise<RaidResult | { ok: false; error: string }> {
  const { attackerState, attackerUid, attackerName, targetUid } = params;
  const nowMs = params.nowMs ?? Date.now();
  if (!attackerUid || attackerUid === targetUid) {
    return { ok: false, error: 'Kendine saldıramazsın.' };
  }

  let data: Record<string, unknown>;
  try {
    const snap = await getDoc(doc(db, 'players', targetUid));
    if (!snap.exists()) return { ok: false, error: 'Oyuncu bulunamadı.' };
    data = snap.data() as Record<string, unknown>;
    cacheOnlinePlayer(targetUid, data);
  } catch {
    return { ok: false, error: 'Rakip bilgisi alınamadı. Bağlantını kontrol et.' };
  }

  const snapshot = buildRaidTargetSnapshot(targetUid, data);
  const res = executeRaid(attackerState, attackerUid, attackerName, snapshot, nowMs, params.rng);
  if (!res.ok) return res;

  const deadUids = new Set<string>();
  for (const f of res.deadDefenderFish) if (f.uid) deadUids.add(f.uid);
  for (const f of res.lootedDefenderFish) if (f.uid) deadUids.add(f.uid);
  const lootedEggSet = new Set(res.lootedEggUids);

  const rawFish = Array.isArray(data.fish) ? (data.fish as Array<Record<string, unknown>>) : [];
  const rawStored = Array.isArray(data.storedFish) ? (data.storedFish as Array<Record<string, unknown>>) : [];
  const rawEggs = Array.isArray(data.eggs) ? (data.eggs as Array<Record<string, unknown>>) : [];

  const remainingFish = rawFish.filter((f) => !(f && typeof f.uid === 'string' && deadUids.has(f.uid)));
  const remainingEggs = rawEggs.filter((e) => !(e && typeof e.uid === 'string' && lootedEggSet.has(e.uid)));
  const netWorth = computeFishNetWorthFromDoc({ fish: remainingFish, storedFish: rawStored });
  const fishCount = remainingFish.length + rawStored.length;

  try {
    await updateDoc(doc(db, 'players', targetUid), {
      fish: remainingFish,
      eggs: remainingEggs,
      netWorth,
      fishCount,
      raidReport: res.report,
      updatedAt: serverTimestamp(),
    });
  } catch {
    return { ok: false, error: 'Saldırı kaydedilemedi (bağlantı veya kural hatası).' };
  }

  cacheOnlinePlayer(targetUid, {
    ...data,
    fish: remainingFish,
    eggs: remainingEggs,
    netWorth,
    fishCount,
    raidReport: res.report,
  });

  return res;
}
