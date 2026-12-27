import { FISH_CATALOG, FOOD_CATALOG } from './catalog';
import { GameSaveData, RarityId } from './types';

export const FISH_WHEEL_COST = 10_000;
export const FISH_WHEEL_LOSS_PITY = 50_000;
export const FISH_WHEEL_MISS_PITY = 10;
export const FISH_WHEEL_STRIP_LEN = 40;
export const FISH_WHEEL_WINNER_INDEX = 31;

export type FishWheelRewardKind = 'fish' | 'cash' | 'food' | 'empty';

export interface FishWheelItem {
  id: string;
  kind: FishWheelRewardKind;
  rarity: RarityId;
  speciesId?: string;
  foodId?: string;
  foodQty?: number;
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

function isShockReward(item: FishWheelItem): boolean {
  if (item.kind === 'fish') {
    return item.rarity === 'epic' || item.rarity === 'legendary' || item.rarity === 'gold';
  }
  if (item.kind === 'cash') {
    return (item.amount ?? 0) >= 50_000;
  }
  return false;
}

const CASH_TIERS: Array<{ amount: number; rarity: RarityId; weight: number }> = [
  { amount: 5_000, rarity: 'common', weight: 26.0 },
  { amount: 10_000, rarity: 'rare', weight: 7.0 },
  { amount: 15_000, rarity: 'rare', weight: 3.0 },
  { amount: 25_000, rarity: 'epic', weight: 1.5 },
  { amount: 50_000, rarity: 'legendary', weight: 0.35 },
  { amount: 100_000, rarity: 'gold', weight: 0.1 },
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

function pickRandomFishByRarity(rarity: RarityId, rng: () => number): FishWheelItem {
  const pool = FISH_CATALOG.filter((f) => f.rarity === rarity);
  const safePool = pool.length > 0 ? pool : FISH_CATALOG;
  // Slightly prefer lower/mid priced fish inside common/rare just like cases
  const sorted = [...safePool].sort((a, b) => a.sellPrice - b.sellPrice);
  let pick = sorted[Math.floor(rng() * sorted.length)];
  if ((rarity === 'common' || rarity === 'rare') && sorted.length > 2) {
    const u = Math.pow(rng(), 1.35);
    pick = sorted[Math.min(sorted.length - 1, Math.floor(u * sorted.length))];
  }
  return {
    id: `fish_${pick.id}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'fish',
    rarity: pick.rarity,
    speciesId: pick.id,
    estimatedValue: Math.max(0, pick.sellPrice || pick.buyPrice || 100),
    label: pick.name,
  };
}

function pickRandomFood(rng: () => number): FishWheelItem {
  const weights = FOOD_CATALOG.map((f) => {
    if (f.rarity === 'common') return 26;
    if (f.rarity === 'rare') return 14;
    if (f.rarity === 'epic') return 6;
    if (f.rarity === 'legendary') return 2.2;
    return 0.7;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  let food = FOOD_CATALOG[0];
  for (let i = 0; i < FOOD_CATALOG.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      food = FOOD_CATALOG[i];
      break;
    }
  }
  const qty = Math.max(2, Math.min(8, Math.round(food.packQty * (food.rarity === 'common' ? 2 : 1))));
  const est = Math.round((food.packPrice / Math.max(1, food.packQty)) * qty);
  return {
    id: `food_${food.id}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'food',
    rarity: food.rarity,
    foodId: food.id,
    foodQty: qty,
    estimatedValue: est,
    label: `${food.name} x${qty}`,
  };
}

/**
 * Rolls one reward using user-specified probabilities:
 * - Foods: 38.0%
 * - Cash: $5K (26%), $10K (7%), $15K (3%), $25K (1.5%), $50K (0.35%), $100K (0.10%) => 37.95%
 * - Fish (case-like rarity odds): common 11.5%, rare 5.2%, epic 1.7%, legendary 0.5%, gold 0.10% => 19.0%
 * - $0 Empty: 5.05%
 * Total = 100.00%
 */
function rollFishWheelReward(rng: () => number): FishWheelItem {
  const r = rng() * 100;
  let acc = 0;

  // Foods (38%)
  acc += 38.0;
  if (r < acc) return pickRandomFood(rng);

  // Cash tiers (37.95%)
  for (const tier of CASH_TIERS) {
    acc += tier.weight;
    if (r < acc) return makeCashItem(tier.amount, tier.rarity);
  }

  // Empty $0 (5.05%)
  acc += 5.05;
  if (r < acc) return makeEmptyItem();

  // Fish tiers (19.0% total, matching CS:GO case scarcity!)
  const fr = rng() * 19.0;
  if (fr < 11.5) return pickRandomFishByRarity('common', rng);
  if (fr < 16.7) return pickRandomFishByRarity('rare', rng);
  if (fr < 18.4) return pickRandomFishByRarity('epic', rng);
  if (fr < 18.9) return pickRandomFishByRarity('legendary', rng);
  return pickRandomFishByRarity('gold', rng);
}

/**
 * Filler cards for the visual roulette strip so players always see an exciting mix
 * of cheap -> expensive fish, cash prizes, foods, and occasional $0!
 */
function rollDisplayStripItem(rng: () => number): FishWheelItem {
  const r = rng() * 100;
  if (r < 28) return pickRandomFood(rng);
  if (r < 42) return makeCashItem(5_000, 'common');
  if (r < 50) return makeCashItem(10_000, 'rare');
  if (r < 55) return makeCashItem(15_000, 'rare');
  if (r < 59) return makeCashItem(25_000, 'epic');
  if (r < 62) return makeCashItem(50_000, 'legendary');
  if (r < 64) return makeCashItem(100_000, 'gold');
  if (r < 68) return makeEmptyItem();
  // Showcase fish from cheap to expensive across the strip!
  const fr = rng() * 100;
  if (fr < 36) return pickRandomFishByRarity('common', rng);
  if (fr < 62) return pickRandomFishByRarity('rare', rng);
  if (fr < 82) return pickRandomFishByRarity('epic', rng);
  if (fr < 94) return pickRandomFishByRarity('legendary', rng);
  return pickRandomFishByRarity('gold', rng);
}

export function createFishWheelSpin(
  save: GameSaveData,
  rng: () => number = Math.random
): FishWheelSpinResult {
  const pity = getFishWheelPityStatus(save);
  const triggerPity = pity.loss >= FISH_WHEEL_LOSS_PITY || pity.missStreak >= FISH_WHEEL_MISS_PITY;

  const winner: FishWheelItem = triggerPity
    ? makeCashItem(50_000, 'legendary')
    : rollFishWheelReward(rng);

  const shock = isShockReward(winner);
  let nextLoss = pity.loss;
  let nextMissStreak = pity.missStreak;

  if (triggerPity || shock || winner.estimatedValue >= 25_000) {
    nextLoss = 0;
    nextMissStreak = 0;
  } else if (winner.estimatedValue < FISH_WHEEL_COST) {
    const netLost = Math.max(0, FISH_WHEEL_COST - winner.estimatedValue);
    nextLoss = Math.min(FISH_WHEEL_LOSS_PITY, pity.loss + netLost);
    nextMissStreak = pity.missStreak + 1;
  } else {
    // Broke even or slight profit ($10k-$24k): reduce tracked loss by profit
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
  };
}
