import { FISH_CATALOG } from './catalog';
import { GameSaveData, RarityId } from './types';

export const FISH_WHEEL_COST = 10_000;
export const FISH_WHEEL_LOSS_PITY = 150_000;
export const FISH_WHEEL_LOSS_PITY_MIN = 100_000;
export const FISH_WHEEL_MISS_PITY = 15;
export const FISH_WHEEL_STRIP_LEN = 40;
export const FISH_WHEEL_WINNER_INDEX = 31;

export type FishWheelRewardKind = 'fish' | 'cash' | 'food' | 'decor' | 'empty';

export interface FishWheelItem {
  id: string;
  kind: FishWheelRewardKind;
  rarity: RarityId;
  speciesId?: string;
  foodId?: string;
  foodQty?: number;
  decorId?: string;
  amount?: number; // cash amount or 0 for empty
  estimatedValue: number;
  label: string;
}

export interface FishWheelPityStatus {
  loss: number;
  missStreak: number;
  lossCap: number;
  missCap: number;
}

export interface FishWheelSpinResult {
  ticketId: string;
  cost: number;
  strip: FishWheelItem[];
  winnerIndex: number;
  winner: FishWheelItem;
  isPityWin: boolean;
  isShockWin: boolean;
  nextLoss: number;
  nextMissStreak: number;
  nextProfit: number;
  nextCooldown: number;
}

export function getFishWheelPityStatus(save: GameSaveData): FishWheelPityStatus {
  const up = (save.upgrades ?? {}) as Record<string, unknown>;
  const rawLoss = typeof up.__fwLoss === 'number' && Number.isFinite(up.__fwLoss) ? up.__fwLoss : 0;
  const rawMiss = typeof up.__fwMiss === 'number' && Number.isFinite(up.__fwMiss) ? up.__fwMiss : 0;
  return {
    loss: Math.max(0, Math.round(rawLoss)),
    missStreak: Math.max(0, Math.floor(rawMiss)),
    lossCap: FISH_WHEEL_LOSS_PITY,
    missCap: FISH_WHEEL_MISS_PITY,
  };
}

function getFishWheelInternalState(save: GameSaveData): { profit: number; cooldown: number } {
  const up = (save.upgrades ?? {}) as Record<string, unknown>;
  const rawProfit = typeof up.__fwProfit === 'number' && Number.isFinite(up.__fwProfit) ? up.__fwProfit : 0;
  const rawCool = typeof up.__fwCool === 'number' && Number.isFinite(up.__fwCool) ? up.__fwCool : 0;
  return {
    profit: Math.max(-500_000, Math.min(2_000_000, Math.round(rawProfit))),
    cooldown: Math.max(0, Math.floor(rawCool)),
  };
}

function isShockReward(item: FishWheelItem): boolean {
  if (item.kind === 'fish') {
    return item.rarity === 'epic' || item.rarity === 'legendary' || item.rarity === 'gold';
  }
  if (item.kind === 'cash') {
    return (item.amount ?? 0) >= 50_000;
  }
  return false;
}

// Minimum cash payout is 50K, low drop chance overall
const CASH_TIERS: Array<{ amount: number; rarity: RarityId; weight: number }> = [
  { amount: 50_000, rarity: 'rare', weight: 1.3 },
  { amount: 75_000, rarity: 'epic', weight: 0.36 },
  { amount: 100_000, rarity: 'gold', weight: 0.14 },
];

function makeCashItem(amount: number, rarity: RarityId): FishWheelItem {
  return {
    id: `cash_${amount}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'cash',
    rarity,
    amount,
    estimatedValue: amount,
    label: `$${amount.toLocaleString('en-US')}`,
  };
}

function makeEmptyItem(): FishWheelItem {
  return {
    id: `empty_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'empty',
    rarity: 'common',
    amount: 0,
    estimatedValue: 0,
    label: '$0',
  };
}

function toFishWheelItem(pick: (typeof FISH_CATALOG)[number]): FishWheelItem {
  return {
    id: `fish_${pick.id}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'fish',
    rarity: pick.rarity,
    speciesId: pick.id,
    estimatedValue: Math.max(0, pick.sellPrice || pick.buyPrice || 100),
    label: pick.name,
  };
}

function getMidTierFishPool() {
  const pool = FISH_CATALOG.filter((f) => f.sellPrice >= 25_000 && f.sellPrice <= 55_000);
  if (pool.length > 0) return pool;
  return FISH_CATALOG.filter((f) => f.rarity === 'rare');
}

function pickRandomMidFish(rng: () => number): FishWheelItem {
  const pool = getMidTierFishPool();
  const pick = pool[Math.floor(rng() * pool.length)] ?? FISH_CATALOG[0];
  return toFishWheelItem(pick);
}

function pickRandomHighRareFish(rng: () => number): FishWheelItem {
  const pool = FISH_CATALOG.filter((f) => f.rarity === 'rare' && f.sellPrice > 55_000);
  const safePool = pool.length > 0 ? pool : FISH_CATALOG.filter((f) => f.rarity === 'rare');
  const pick = safePool[Math.floor(rng() * safePool.length)] ?? FISH_CATALOG[0];
  return toFishWheelItem(pick);
}

function pickRandomFishByRarity(rarity: RarityId, rng: () => number): FishWheelItem {
  if (rarity === 'common') {
    const pool = FISH_CATALOG.filter((f) => f.rarity === 'common' && f.sellPrice < 10_000);
    const safePool = pool.length > 0 ? pool : FISH_CATALOG.filter((f) => f.rarity === 'common');
    const pick = safePool[Math.floor(rng() * safePool.length)] ?? FISH_CATALOG[0];
    return toFishWheelItem(pick);
  }
  const pool = FISH_CATALOG.filter((f) => f.rarity === rarity);
  const safePool = pool.length > 0 ? pool : FISH_CATALOG;
  const pick = safePool[Math.floor(rng() * safePool.length)] ?? FISH_CATALOG[0];
  return toFishWheelItem(pick);
}

/**
 * Fish-only wheel (+ rare 50K/75K/100K cash & small $0 slot).
 * Base weights (sum = 100):
 * - common fish (< 10K): 81.0% (keeps economy balanced so not everyone profits)
 * - mid fish (30K-50K): 6.0%
 * - rare fish (100K+): 3.6%
 * - epic fish (125K-147K): 2.1%
 * - legendary fish (150K-280K): 0.42%
 * - gold fish (500K-7.5M): 0.08%
 * - cash (50K+): 1.8%
 * - empty ($0): 5.0%
 *
 * Silent profit dampening trims rare+ payouts slightly during hot streaks.
 */
function rollFishWheelReward(
  profit: number,
  cooldown: number,
  rng: () => number
): FishWheelItem {
  const profitHeat = profit > 0 ? Math.min(1, profit / 55_000) : 0;
  const coolHeat = cooldown > 0 ? Math.min(1, cooldown / 4) : 0;
  const damp = Math.min(1, Math.max(profitHeat, coolHeat * 0.9));

  let commonW = 81.0;
  let midW = 6.0;
  let rareW = 3.6;
  let epicW = 2.1;
  let legW = 0.42;
  let goldW = 0.08;
  let emptyW = 5.0;
  const cashTiers = CASH_TIERS.map((t) => ({ ...t }));

  if (damp > 0) {
    let trimmed = 0;
    const cut = (w: number, factor: number) => {
      const c = w * factor * damp;
      trimmed += c;
      return w - c;
    };
    midW = cut(midW, 0.25);
    rareW = cut(rareW, 0.42);
    epicW = cut(epicW, 0.42);
    legW = cut(legW, 0.35);
    goldW = cut(goldW, 0.2);
    for (const tier of cashTiers) {
      tier.weight = cut(tier.weight, 0.45);
    }
    commonW += trimmed * 0.85;
    emptyW += trimmed * 0.15;
  }

  const cashSum = cashTiers.reduce((s, t) => s + t.weight, 0);
  const total = commonW + midW + rareW + epicW + legW + goldW + cashSum + emptyW;
  const r = rng() * total;
  let acc = 0;

  acc += commonW;
  if (r < acc) return pickRandomFishByRarity('common', rng);
  acc += midW;
  if (r < acc) return pickRandomMidFish(rng);
  acc += rareW;
  if (r < acc) return pickRandomHighRareFish(rng);
  acc += epicW;
  if (r < acc) return pickRandomFishByRarity('epic', rng);
  acc += legW;
  if (r < acc) return pickRandomFishByRarity('legendary', rng);
  acc += goldW;
  if (r < acc) return pickRandomFishByRarity('gold', rng);
  for (const tier of cashTiers) {
    acc += tier.weight;
    if (r < acc) return makeCashItem(tier.amount, tier.rarity);
  }
  return makeEmptyItem();
}

/**
 * Visual roulette strip filler items: fish only (<10K, 30K-50K, blue->gold) + rare 50K+ cash & $0.
 */
function rollDisplayStripItem(rng: () => number): FishWheelItem {
  const r = rng() * 100;
  if (r < 42) return pickRandomFishByRarity('common', rng);
  if (r < 58) return pickRandomMidFish(rng);
  if (r < 72) return pickRandomHighRareFish(rng);
  if (r < 83) return pickRandomFishByRarity('epic', rng);
  if (r < 90) return pickRandomFishByRarity('legendary', rng);
  if (r < 93.5) return pickRandomFishByRarity('gold', rng);
  if (r < 95.8) return makeCashItem(50_000, 'rare');
  if (r < 96.6) return makeCashItem(75_000, 'epic');
  if (r < 97.1) return makeCashItem(100_000, 'gold');
  return makeEmptyItem();
}

export function createFishWheelSpin(
  save: GameSaveData,
  rng: () => number = Math.random
): FishWheelSpinResult {
  const pity = getFishWheelPityStatus(save);
  const internal = getFishWheelInternalState(save);

  // Silent motivation pity: after 100K-150K net losses, reward a 30K-50K fish (never announced in UI)
  const triggerPity =
    pity.loss >= FISH_WHEEL_LOSS_PITY_MIN &&
    (pity.loss >= FISH_WHEEL_LOSS_PITY || rng() < 0.42);

  const winner: FishWheelItem = triggerPity
    ? pickRandomMidFish(rng)
    : rollFishWheelReward(internal.profit, internal.cooldown, rng);
  const shock = isShockReward(winner);

  // Track internal net profit (slowly decays so normal play stays balanced)
  const netDelta = winner.estimatedValue - FISH_WHEEL_COST;
  const decayedProfit =
    internal.profit > 0
      ? Math.max(0, Math.round(internal.profit * 0.88))
      : Math.round(internal.profit * 0.92);
  const nextProfit = Math.max(-500_000, Math.min(2_000_000, decayedProfit + Math.round(netDelta)));

  let nextCooldown = Math.max(0, internal.cooldown - 1);
  if (shock || winner.estimatedValue >= 30_000) {
    nextCooldown = Math.min(8, nextCooldown + (shock ? 4 : 2));
  }

  let nextLoss = pity.loss;
  let nextMissStreak = pity.missStreak;
  if (triggerPity || shock || winner.estimatedValue >= 30_000) {
    nextLoss = 0;
    nextMissStreak = 0;
  } else if (winner.estimatedValue < FISH_WHEEL_COST) {
    const netLost = Math.max(0, FISH_WHEEL_COST - winner.estimatedValue);
    nextLoss = Math.min(FISH_WHEEL_LOSS_PITY, pity.loss + netLost);
    nextMissStreak = pity.missStreak + 1;
  } else {
    nextLoss = Math.max(0, pity.loss - (winner.estimatedValue - FISH_WHEEL_COST));
    nextMissStreak = Math.max(0, pity.missStreak - 1);
  }

  const strip: FishWheelItem[] = [];
  for (let i = 0; i < FISH_WHEEL_STRIP_LEN; i++) {
    strip.push(i === FISH_WHEEL_WINNER_INDEX ? winner : rollDisplayStripItem(rng));
  }

  return {
    ticketId: `fw_${Date.now()}_${Math.floor(rng() * 1_000_000)}`,
    cost: FISH_WHEEL_COST,
    strip,
    winnerIndex: FISH_WHEEL_WINNER_INDEX,
    winner,
    isPityWin: triggerPity,
    isShockWin: shock,
    nextLoss,
    nextMissStreak,
    nextProfit,
    nextCooldown,
  };
}
