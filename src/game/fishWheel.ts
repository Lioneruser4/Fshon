import { DECOR_CATALOG, FISH_CATALOG, FOOD_CATALOG } from './catalog';
import { GameSaveData, RarityId } from './types';

export const FISH_WHEEL_COST = 10_000;
export const FISH_WHEEL_LOSS_PITY = 50_000;
export const FISH_WHEEL_MISS_PITY = 10;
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
  if (item.kind === 'decor') {
    return item.rarity === 'epic' || item.rarity === 'legendary' || item.rarity === 'gold' || item.estimatedValue >= 5_000;
  }
  return false;
}

const CASH_TIERS: Array<{ amount: number; rarity: RarityId; weight: number }> = [
  { amount: 5_000, rarity: 'common', weight: 13.0 },
  { amount: 10_000, rarity: 'rare', weight: 3.3 },
  { amount: 15_000, rarity: 'rare', weight: 1.0 },
  { amount: 25_000, rarity: 'epic', weight: 0.48 },
  { amount: 50_000, rarity: 'legendary', weight: 0.18 },
  { amount: 100_000, rarity: 'gold', weight: 0.04 },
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

function getUnownedDecorPool(ownedDecorIds: Set<string>) {
  return DECOR_CATALOG.filter((d) => d.price > 0 && !ownedDecorIds.has(d.id));
}

function pickRandomDecor(ownedDecorIds: Set<string>, rng: () => number, dampened: boolean): FishWheelItem | null {
  const pool = getUnownedDecorPool(ownedDecorIds);
  if (pool.length === 0) return null;

  const weights = pool.map((d) => {
    const rarityWeight =
      d.rarity === 'gold' ? 0.35 :
      d.rarity === 'legendary' ? 0.9 :
      d.rarity === 'epic' ? 2.5 :
      d.rarity === 'rare' ? 6.5 :
      14.0;
    const priceFactor = 1 / Math.pow(Math.max(100, d.price) / 100, dampened ? 0.65 : 0.42);
    return rarityWeight * priceFactor;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  let picked = pool[0];
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      picked = pool[i];
      break;
    }
  }

  return {
    id: `decor_${picked.id}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'decor',
    rarity: picked.rarity,
    decorId: picked.id,
    estimatedValue: Math.max(0, picked.price),
    label: picked.name,
  };
}

function pickRandomFishByRarity(rarity: RarityId, rng: () => number): FishWheelItem {
  const pool = FISH_CATALOG.filter((f) => f.rarity === rarity);
  const safePool = pool.length > 0 ? pool : FISH_CATALOG;
  // Include all fish species of this rarity with only a light preference for lower-value fish
  const sorted = [...safePool].sort((a, b) => a.sellPrice - b.sellPrice);
  let pick = sorted[Math.floor(rng() * sorted.length)];
  if ((rarity === 'common' || rarity === 'rare') && sorted.length > 2) {
    const u = Math.pow(rng(), 1.08);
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
 * Fish Wheel rarity distribution inside the 13% fish bucket:
 * - common: 87.5% (effective 11.375%)
 * - rare (blue): 9.0% (effective 1.17% — nudged up slightly)
 * - epic (purple): 3.0% (effective 0.39% — nudged up slightly)
 * - legendary (red): 0.42% (effective 0.0546% — kept very rare)
 * - gold (yellow): 0.08% (effective 0.0104% — kept very rare)
 */
const CASE_FISH_ODDS = {
  common: 87.5,
  rare: 9.0,
  epic: 3.0,
  legendary: 0.42,
  gold: 0.08,
};

/**
 * Silent dynamic win-dampening when player is ahead on recent profit or on big-win cooldown.
 * Never exposed anywhere in the UI.
 */
function rollFishWheelReward(
  ownedDecorIds: Set<string>,
  profit: number,
  cooldown: number,
  rng: () => number
): FishWheelItem {
  const hasUnownedDecors = getUnownedDecorPool(ownedDecorIds).length > 0;
  // Soft dampening factor in [0, 1] when player is recently net-positive or right after a big hit
  const profitHeat = profit > 0 ? Math.min(1, profit / 45_000) : 0;
  const coolHeat = cooldown > 0 ? Math.min(1, cooldown / 4) : 0;
  const damp = Math.min(1, Math.max(profitHeat, coolHeat * 0.9));
  const isDampened = damp > 0.15;

  // Base weights (sum = 100): Food 62, Cash 18, Fish 13, Decor 4 (if unowned), Empty 3
  let foodW = 62.0;
  let decorW = hasUnownedDecors ? 4.0 : 0.0;
  let fishW = 13.0;
  let emptyW = 3.0;
  const cashTiers = CASH_TIERS.map((t) => ({ ...t }));

  if (!hasUnownedDecors) {
    foodW += 3.0;
    cashTiers[0].weight += 1.0;
  }

  // Quietly trim high-value payouts and shift weight toward food / $5K / empty when hot
  if (damp > 0) {
    let trimmed = 0;
    for (let i = 1; i < cashTiers.length; i++) {
      const cut = cashTiers[i].weight * (0.45 * damp);
      cashTiers[i].weight -= cut;
      trimmed += cut;
    }
    if (decorW > 0) {
      const dCut = decorW * (0.4 * damp);
      decorW -= dCut;
      trimmed += dCut;
    }
    const fCut = fishW * (0.25 * damp);
    fishW -= fCut;
    trimmed += fCut;

    foodW += trimmed * 0.62;
    cashTiers[0].weight += trimmed * 0.28;
    emptyW += trimmed * 0.10;
  }

  const cashSum = cashTiers.reduce((s, t) => s + t.weight, 0);
  const total = foodW + cashSum + emptyW + decorW + fishW;
  const r = rng() * total;
  let acc = 0;

  acc += foodW;
  if (r < acc) return pickRandomFood(rng);

  for (const tier of cashTiers) {
    acc += tier.weight;
    if (r < acc) return makeCashItem(tier.amount, tier.rarity);
  }

  acc += emptyW;
  if (r < acc) return makeEmptyItem();

  if (decorW > 0) {
    acc += decorW;
    if (r < acc) {
      const decorItem = pickRandomDecor(ownedDecorIds, rng, isDampened);
      if (decorItem) return decorItem;
      return pickRandomFood(rng);
    }
  }

  // Fish tiers (exact case rarity distribution, slightly tightened for rare+ during hot streaks)
  const rareScale = 1 - 0.35 * damp;
  const rareP = CASE_FISH_ODDS.rare * rareScale;
  const epicP = CASE_FISH_ODDS.epic * rareScale;
  const legP = CASE_FISH_ODDS.legendary * rareScale;
  const goldP = CASE_FISH_ODDS.gold * rareScale;
  const commonP = 100 - (rareP + epicP + legP + goldP);

  const fr = rng() * 100;
  let facc = commonP;
  if (fr < facc) return pickRandomFishByRarity('common', rng);
  facc += rareP;
  if (fr < facc) return pickRandomFishByRarity('rare', rng);
  facc += epicP;
  if (fr < facc) return pickRandomFishByRarity('epic', rng);
  facc += legP;
  if (fr < facc) return pickRandomFishByRarity('legendary', rng);
  return pickRandomFishByRarity('gold', rng);
}

/**
 * Visual roulette strip filler items. NEVER includes already-owned decors so players
 * never see duplicate owned decors spinning past.
 */
function rollDisplayStripItem(ownedDecorIds: Set<string>, rng: () => number): FishWheelItem {
  const hasUnownedDecors = getUnownedDecorPool(ownedDecorIds).length > 0;
  const r = rng() * 100;
  if (r < 34) return pickRandomFood(rng);
  if (r < 45) return makeCashItem(5_000, 'common');
  if (r < 49) return makeCashItem(10_000, 'rare');
  if (r < 51.5) return makeCashItem(15_000, 'rare');
  if (r < 53.5) return makeCashItem(25_000, 'epic');
  if (r < 54.5) return makeCashItem(50_000, 'legendary');
  if (r < 55.0) return makeCashItem(100_000, 'gold');
  if (r < 58) return makeEmptyItem();
  if (hasUnownedDecors && r < 66) {
    const d = pickRandomDecor(ownedDecorIds, rng, false);
    if (d) return d;
  }
  const fr = rng() * 100;
  if (fr < 56) return pickRandomFishByRarity('common', rng);
  if (fr < 80) return pickRandomFishByRarity('rare', rng);
  if (fr < 92) return pickRandomFishByRarity('epic', rng);
  if (fr < 98) return pickRandomFishByRarity('legendary', rng);
  return pickRandomFishByRarity('gold', rng);
}

export function createFishWheelSpin(
  save: GameSaveData,
  rng: () => number = Math.random
): FishWheelSpinResult {
  const pity = getFishWheelPityStatus(save);
  const internal = getFishWheelInternalState(save);
  const ownedSet = new Set<string>(save.ownedDecorIds ?? []);

  const winner: FishWheelItem = rollFishWheelReward(ownedSet, internal.profit, internal.cooldown, rng);
  const shock = isShockReward(winner);

  // Track internal net profit (slowly decays when negative so normal play stays balanced)
  const netDelta = winner.estimatedValue - FISH_WHEEL_COST;
  const decayedProfit = internal.profit > 0
    ? Math.max(0, Math.round(internal.profit * 0.88))
    : Math.round(internal.profit * 0.92);
  const nextProfit = Math.max(-500_000, Math.min(2_000_000, decayedProfit + Math.round(netDelta)));

  let nextCooldown = Math.max(0, internal.cooldown - 1);
  if (shock || winner.estimatedValue >= 15_000 || winner.kind === 'decor') {
    nextCooldown = Math.min(8, nextCooldown + (shock ? 4 : 2));
  }

  let nextLoss = pity.loss;
  let nextMissStreak = pity.missStreak;
  if (shock || winner.estimatedValue >= 25_000) {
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

  // If winner is a decor, exclude it from filler slots too so it doesn't show twice on the same strip
  const stripOwnedSet = new Set<string>(ownedSet);
  if (winner.kind === 'decor' && winner.decorId) {
    stripOwnedSet.add(winner.decorId);
  }

  const strip: FishWheelItem[] = [];
  for (let i = 0; i < FISH_WHEEL_STRIP_LEN; i++) {
    strip.push(i === FISH_WHEEL_WINNER_INDEX ? winner : rollDisplayStripItem(stripOwnedSet, rng));
  }

  return {
    ticketId: `fw_${Date.now()}_${Math.floor(rng() * 1_000_000)}`,
    cost: FISH_WHEEL_COST,
    strip,
    winnerIndex: FISH_WHEEL_WINNER_INDEX,
    winner,
    isPityWin: false,
    isShockWin: shock,
    nextLoss,
    nextMissStreak,
    nextProfit,
    nextCooldown,
  };
}
