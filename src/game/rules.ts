import {
  CASE_CATALOG,
  COLLECTION_MILESTONES,
  DAILY_MISSION_DEFS,
  DAILY_REWARDS,
  DECOR_CATALOG,
  FISH_CATALOG,
  FOOD_CATALOG,
  PRODUCTION_UNITS,
  RARITIES,
  RARITY_ORDER,
  STORAGE_UPGRADES,
  TANK_THEMES,
  TANK_UPGRADES,
  UPGRADE_TRACKS,
  WHEEL_SEGMENTS,
  getCaseById,
  getDecorById,
  getFoodById,
  getFishStarvationHours,
  getSpeciesById,
  getStorageTier,
  getTankThemeById,
  getTankTier,
  resolveSpeciesId,
} from './catalog';
import {
  CaseDefinition,
  CaseOdds,
  CaseOpeningResult,
  DailyMissionMetric,
  FishSpecies,
  FoodDefinition,
  GameSaveData,
  OwnedFish,
  PlayerProfile,
  ProductionUnitId,
  RarityId,
  RouletteItem,
  RaidFishLite,
  RaidReport,
  TankCarcass,
  TankEgg,
  UpgradeTrackId,
} from './types';

export const SAVE_VERSION = 5;
export const MAX_TANK_FISH = 100; // Hard upper cap (level 14 eternal ocean aquarium)
export const MAX_STORED_FISH = 1000; // Hard upper cap (storage level 10)
export const MAX_TANK_EGGS = 24;
export const MAX_COLLECTED_EGGS = 100;
export const MAX_TANK_CARCASSES = 18;
export const MIN_FISH_GROWTH = 0.30; // Small baby (yavru) minimum scale
export const BABY_START_GROWTH = 0.32; // Newly acquired fish start visibly small
export const ADULT_FISH_GROWTH = 1.0; // Adult milestone scale
export const FULL_GROWTH_HOURS = 72; // 3 real days to reach max size
export const MAX_FISH_GROWTH = 1.35; // Max full-grown trophy size (reached in 3 days)
export const ROULETTE_LENGTH = 24;
export const ROULETTE_WINNER_INDEX = 18;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const WHEEL_MAX_SPINS = 999999; // Unlimited paid spins
export const WHEEL_FREE_SPINS = 10; // 10 free spins every 12 hours
export const ADMIN_TELEGRAM_ID = '976640409';
export const ADMIN_TELEGRAM_USERNAME = 'xaliqmustafayev';

export function isAdminProfile(profile?: PlayerProfile | null): boolean {
  if (!profile) return false;
  const tgId = (profile.telegramId ?? '').replace(/^tg_/i, '').replace(/[^\d]/g, '');
  const idMatch = profile.id === `tg_${ADMIN_TELEGRAM_ID}` || tgId === ADMIN_TELEGRAM_ID;
  const userClean = (profile.telegramUsername ?? profile.username ?? '')
    .replace(/^@+/, '')
    .trim()
    .toLowerCase();
  return idMatch || userClean === ADMIN_TELEGRAM_USERNAME;
}
export const WHEEL_FREE_SPIN_BET = 250;
export const WHEEL_MAX_BET = 500_000;
export const WHEEL_RESET_WINDOW_MS = 12 * 60 * 60 * 1000; // 12 hours
export const WHEEL_COOLDOWN_MS = 0;
export const STARTER_PACK_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 hours
export const PRODUCTION_CAP_MS = 12 * 60 * 60 * 1000; // Accumulates up to 12 hours

export const BASE_FRIEND_SLOTS = 10;
export const FRIEND_SLOT_STEP = 10;
export const FRIEND_SLOT_BASE_PRICE = 10_000;

export function getFriendCapacity(state: GameSaveData): number {
  const upgrades = Math.max(0, Math.floor(state.friendSlotUpgrades ?? 0));
  return BASE_FRIEND_SLOTS + upgrades * FRIEND_SLOT_STEP;
}

export function getNextFriendSlotPrice(state: GameSaveData): number {
  const upgrades = Math.max(0, Math.floor(state.friendSlotUpgrades ?? 0));
  return Math.round(FRIEND_SLOT_BASE_PRICE * Math.pow(2, upgrades));
}

export function buyFriendSlots(
  state: GameSaveData
): { ok: true; state: GameSaveData; newCapacity: number; spent: number } | { ok: false; error: string } {
  const price = getNextFriendSlotPrice(state);
  if (state.balance < price) {
    return { ok: false, error: `Yetersiz bakiye (${price.toLocaleString('en-US')}$ gerekli).` };
  }
  const nextUpgrades = Math.max(0, Math.floor(state.friendSlotUpgrades ?? 0)) + 1;
  const nextState: GameSaveData = {
    ...state,
    balance: state.balance - price,
    friendSlotUpgrades: nextUpgrades,
  };
  return {
    ok: true,
    state: nextState,
    newCapacity: getFriendCapacity(nextState),
    spent: price,
  };
}

export function addFriendToState(
  state: GameSaveData,
  friendUid: string,
  myUid?: string | null
): { ok: true; state: GameSaveData } | { ok: false; error: string } {
  const clean = friendUid.trim();
  if (!clean) return { ok: false, error: 'Geçersiz oyuncu ID.' };
  if (myUid && clean === myUid) return { ok: false, error: 'Kendini arkadaş ekleyemezsin.' };
  const current = Array.isArray(state.friendUids) ? state.friendUids : [];
  if (current.includes(clean)) {
    return { ok: false, error: 'Bu oyuncu zaten arkadaş listende.' };
  }
  const capacity = getFriendCapacity(state);
  if (current.length >= capacity) {
    return {
      ok: false,
      error: `Arkadaş yerin dolu (${current.length}/${capacity}). +10 yer alarak kapasiteni artır!`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      friendUids: [...current, clean],
    },
  };
}

export function removeFriendFromState(state: GameSaveData, friendUid: string): GameSaveData {
  const current = Array.isArray(state.friendUids) ? state.friendUids : [];
  return {
    ...state,
    friendUids: current.filter((id) => id !== friendUid),
  };
}

export interface WheelSpinStatus {
  used: number;
  remaining: number;
  max: number;
  freeRemaining: number;
  freeMax: number;
  freeSpinBet: number;
  resetInMs: number;
  windowStartAt: number;
}

export function getWheelSpinStatus(state: GameSaveData, nowMs = Date.now()): WheelSpinStatus {
  const winStart = typeof state.wheelWindowStartAt === 'number' ? state.wheelWindowStartAt : 0;
  const rawUsed =
    typeof state.wheelSpinsUsedInWindow === 'number' ? Math.max(0, Math.floor(state.wheelSpinsUsedInWindow)) : 0;
  if (!winStart || nowMs - winStart >= WHEEL_RESET_WINDOW_MS) {
    return {
      used: 0,
      remaining: WHEEL_MAX_SPINS,
      max: WHEEL_MAX_SPINS,
      freeRemaining: WHEEL_FREE_SPINS,
      freeMax: WHEEL_FREE_SPINS,
      freeSpinBet: WHEEL_FREE_SPIN_BET,
      resetInMs: 0,
      windowStartAt: 0,
    };
  }
  const rawFree =
    typeof state.wheelFreeSpins === 'number' && Number.isFinite(state.wheelFreeSpins)
      ? Math.max(0, Math.min(WHEEL_FREE_SPINS, Math.floor(state.wheelFreeSpins)))
      : WHEEL_FREE_SPINS;
  return {
    used: rawUsed,
    remaining: WHEEL_MAX_SPINS,
    max: WHEEL_MAX_SPINS,
    freeRemaining: rawFree,
    freeMax: WHEEL_FREE_SPINS,
    freeSpinBet: WHEEL_FREE_SPIN_BET,
    resetInMs: Math.max(0, winStart + WHEEL_RESET_WINDOW_MS - nowMs),
    windowStartAt: winStart,
  };
}

export function getWheelCooldownLeftMs(_state: GameSaveData, _nowMs = Date.now()): number {
  return 0;
}

export const MARKET_ONLY_GOLD_SPECIES_IDS: ReadonlySet<string> = new Set([
  'ocean_whale',
  'orca_whale',
  'leviathan_shark',
  'ocean_god_leviathan_100m',
]);

export function isMarketOnlyFish(fish: OwnedFish): boolean {
  return MARKET_ONLY_GOLD_SPECIES_IDS.has(fish.speciesId);
}

export function isMarketOnlySpecies(speciesId: string, _source?: OwnedFish['source']): boolean {
  return MARKET_ONLY_GOLD_SPECIES_IDS.has(speciesId);
}

export function calculateNetWorth(state: GameSaveData): number {
  // Leaderboard wealth counts fish value only (no cash, no decor).
  const allFish = [...state.fish, ...(state.storedFish ?? [])];
  const fishVal = allFish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  return Math.max(0, Math.round(fishVal));
}

let uidCounter = 0;

export function makeUid(prefix: string, rand = Math.random): string {
  uidCounter = (uidCounter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}_${Math.floor(rand() * 1_000_000).toString(36)}`;
}

export function hasVariableCasePrice(species: FishSpecies): boolean {
  if (MARKET_ONLY_GOLD_SPECIES_IDS.has(species.id)) return false;
  return species.rarity !== 'common';
}

export function getSpeciesPriceRange(species: FishSpecies): { min: number; max: number } {
  // Her balığın sabit, kendi fiyatı vardır (rastgele fiyat yok).
  const base = species.sellPrice;
  return { min: base, max: base };
}

export function formatShortPrice(n: number): string {
  if (n >= 1000) {
    const k = n / 1000;
    const str = Number.isInteger(k) ? String(k) : k.toFixed(1).replace(/\.0$/, '');
    return `${str}k`;
  }
  return String(n);
}

export function formatSpeciesPriceRange(species: FishSpecies, lang: 'tr' | 'az' | 'en' = 'tr'): string {
  const { min, max } = getSpeciesPriceRange(species);
  const prefix = lang === 'en' ? 'Sell' : lang === 'az' ? 'Satış' : 'Satış';
  if (min === max) {
    return `${prefix}: ${formatShortPrice(max)}$`;
  }
  return `${prefix}: ${formatShortPrice(min)}-${formatShortPrice(max)}$`;
}

export function rollSpeciesCasePrice(_species: FishSpecies, _rng: () => number = Math.random): number | undefined {
  return undefined;
}

/**
 * Dynamic sell value grows as the player feeds rarer foods!
 */
export function getFishSellValue(fish: OwnedFish): number {
  if (fish.source === 'starter') return 0;
  if (typeof fish.tradeValue === 'number' && Number.isFinite(fish.tradeValue) && fish.tradeValue > 0) {
    return Math.max(5, Math.round(fish.tradeValue));
  }
  const sp = getSpeciesById(fish.speciesId);
  const basePrice = sp.sellPrice;
  const mult = Math.pow(Math.max(0.85, fish.growth), 1.3);
  return Math.max(5, Math.round(basePrice * mult));
}

/**
 * Owner aggression 0..1: users with more money and more fish get more aggressive fish.
 * A new player with only starter fish is 0; a rich collector (fish value + cash) approaches 1.
 */
export function getOwnerAggression(state: GameSaveData): number {
  const ownFish = [...state.fish, ...(state.storedFish ?? [])];
  const fishValue = ownFish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const cashPart = Math.max(0, state.balance - 200_000) * 0.25;
  const wealthScore = Math.min(1, Math.max(0, (fishValue + cashPart) / 1_500_000));
  const countScore = Math.min(1, ownFish.length / 25);
  return Math.min(1, Math.max(0, wealthScore * 0.7 + countScore * 0.3));
}

export function recordDiscoveredSpecies(state: GameSaveData, speciesId: string): GameSaveData {
  const prev = state.discoveredSpeciesIds ?? [];
  if (prev.includes(speciesId)) return state;
  return { ...state, discoveredSpeciesIds: [...prev, speciesId] };
}

export function normalizeOdds(odds: CaseOdds): Record<RarityId, number> {
  const total = RARITY_ORDER.reduce((sum, key) => sum + Math.max(0, odds[key]), 0);
  if (total <= 0) {
    return { common: 1, rare: 0, epic: 0, legendary: 0, gold: 0 };
  }
  return {
    common: Math.max(0, odds.common) / total,
    rare: Math.max(0, odds.rare) / total,
    epic: Math.max(0, odds.epic) / total,
    legendary: Math.max(0, odds.legendary) / total,
    gold: Math.max(0, odds.gold) / total,
  };
}

export function rollRarity(odds: CaseOdds, rng: () => number = Math.random): RarityId {
  const norm = normalizeOdds(odds);
  const roll = Math.min(0.999999, Math.max(0, rng()));
  let acc = 0;
  let lastPositive: RarityId = 'common';
  for (const rarity of RARITY_ORDER) {
    if (norm[rarity] > 0) {
      lastPositive = rarity;
      acc += norm[rarity];
      if (roll < acc) return rarity;
    }
  }
  return lastPositive;
}

export function getEligibleFishForCase(caseDef: CaseDefinition): FishSpecies[] {
  const pool = caseDef.dropPool
    .map((id) => getSpeciesById(id))
    .filter((species, idx, arr) => arr.findIndex((x) => x.id === species.id) === idx);
  if (pool.length > 0) return pool;
  return FISH_CATALOG;
}

export function getEligibleFoodForCase(caseDef: CaseDefinition): FoodDefinition[] {
  const pool = caseDef.dropPool
    .map((id) => getFoodById(id))
    .filter((food, idx, arr) => arr.findIndex((x) => x.id === food.id) === idx);
  if (pool.length > 0) return pool;
  return FOOD_CATALOG;
}

export function computeFoodCaseGrantQty(caseDef: CaseDefinition, food: FoodDefinition): number {
  const minRatio = Math.max(0.5, caseDef.minValueRatio ?? 0.5);
  const minTarget = Math.ceil(caseDef.price * minRatio);
  if (food.packPrice >= minTarget) return food.packQty;
  const unitPrice = Math.max(1, food.packPrice / Math.max(1, food.packQty));
  return Math.max(food.packQty, Math.ceil(minTarget / unitPrice));
}

export function getFoodCaseDropValue(food: FoodDefinition, qty: number): number {
  const unitPrice = food.packPrice / Math.max(1, food.packQty);
  return Math.round(unitPrice * qty);
}

export function getCaseMinReturnValue(caseDef: CaseDefinition): number {
  if (caseDef.kind === 'food') {
    const list = getEligibleFoodForCase(caseDef);
    return Math.min(...list.map((f) => getFoodCaseDropValue(f, computeFoodCaseGrantQty(caseDef, f))));
  }
  const list = getEligibleFishForCase(caseDef);
  return Math.min(...list.map((s) => s.sellPrice));
}

function pickRarityWeightedFish(
  list: FishSpecies[],
  rarity: RarityId,
  rng: () => number
): FishSpecies {
  const weights = list.map((sp) => {
    const price = Math.max(100, sp.sellPrice);
    if (rarity === 'gold' || rarity === 'legendary') {
      // More expensive fish are rarer, and sharks/predators are rarer than peaceful whales/fish of similar price!
      const priceFactor = 1 / Math.pow(price, 1.45);
      const sharkFactor = sp.isShark ? 0.5 : 1.0;
      return priceFactor * sharkFactor;
    }
    // Near-uniform variety inside common/rare/epic so players don't keep pulling the exact same 1-2 cheapest fish!
    return 1 / Math.pow(price, 0.12);
  });
  const total = weights.reduce((s, w) => s + w, 0);
  const roll = Math.min(0.999999, Math.max(0, rng())) * total;
  let acc = 0;
  for (let i = 0; i < list.length; i++) {
    acc += weights[i];
    if (roll < acc) return list[i];
  }
  return list[0];
}

function pickValueBalancedWeighted<T>(
  list: T[],
  getPrice: (item: T) => number,
  casePrice: number,
  rng: () => number
): T {
  const weights = list.map((item) => {
    const val = Math.max(10, getPrice(item));
    const ratio = val / Math.max(1, casePrice);
    if (ratio <= 1.0) {
      return 1 / Math.pow(Math.max(0.25, ratio), 1.15);
    }
    return 1 / (Math.pow(ratio, 2.5) * 2.2);
  });
  const total = weights.reduce((s, w) => s + w, 0);
  const roll = Math.min(0.999999, Math.max(0, rng())) * total;
  let acc = 0;
  for (let i = 0; i < list.length; i++) {
    acc += weights[i];
    if (roll < acc) return list[i];
  }
  return list[0];
}

export const TOP_1_FISH_DROP_CHANCE = 0.0003; // En pahalı balık: 0.03%
export const TOP_2_FISH_DROP_CHANCE = 0.0005; // Pahalı sarı balıklar: 0.05%
export const TOP_3_FISH_DROP_CHANCE = 0.0005; // Pahalı sarı balıklar: 0.05%

export function getCaseGoldBreakdown(caseDef: CaseDefinition): { species: FishSpecies; chance: number }[] {
  if (caseDef.kind !== 'fish') return [];
  if (caseDef.goldDropWeights) {
    return Object.entries(caseDef.goldDropWeights)
      .map(([id, chance]) => ({ species: getSpeciesById(id), chance }))
      .sort((a, b) => a.chance - b.chance || b.species.sellPrice - a.species.sellPrice);
  }
  const golds = getEligibleFishForCase(caseDef)
    .filter((s) => s.rarity === 'gold')
    .sort((a, b) => b.sellPrice - a.sellPrice);
  if (golds.length === 0) return [];
  const totalGold = Math.max(0, caseDef.odds.gold) / 100;
  return golds.map((species) => ({ species, chance: totalGold / golds.length }));
}

export function getCaseTopTierDrops(caseDef: CaseDefinition): { species: FishSpecies; chance: number }[] {
  return getCaseGoldBreakdown(caseDef).slice(0, 4);
}

export function getSpeciesDropChanceInCase(caseDef: CaseDefinition, speciesId: string): number {
  if (caseDef.kind !== 'fish') return 0;
  const sp = getSpeciesById(speciesId);
  if (sp.rarity === 'gold') {
    if (caseDef.goldDropWeights && speciesId in caseDef.goldDropWeights) {
      return caseDef.goldDropWeights[speciesId] * 100;
    }
    const golds = getEligibleFishForCase(caseDef).filter((s) => s.rarity === 'gold');
    return golds.length > 0 ? Math.max(0, caseDef.odds.gold) / golds.length : 0;
  }
  const pool = getEligibleFishForCase(caseDef).filter((s) => s.rarity === sp.rarity);
  if (pool.length === 0) return 0;
  const rarityPct = Math.max(0, caseDef.odds[sp.rarity] ?? 0);
  return rarityPct / pool.length;
}

export function getSpeciesDropChanceAnyCase(speciesId: string): number {
  const sp = getSpeciesById(speciesId);
  const fishCases = CASE_CATALOG.filter(
    (c) =>
      c.kind === 'fish' &&
      (c.goldDropWeights?.[speciesId] !== undefined || c.dropPool.includes(speciesId))
  );
  if (fishCases.length === 0) return 0;
  const preferred = sp.exclusiveCaseId ? fishCases.find((c) => c.id === sp.exclusiveCaseId) : undefined;
  const ordered = preferred ? [preferred, ...fishCases.filter((c) => c !== preferred)] : fishCases;
  for (const c of ordered) {
    const pct = getSpeciesDropChanceInCase(c, speciesId);
    if (pct > 0) return pct;
  }
  return 0;
}

export function formatDropChance(percent: number): string {
  if (percent <= 0) return '0%';
  if (percent < 0.01) return `${percent.toFixed(3)}%`;
  if (percent < 1) return `${percent.toFixed(2)}%`;
  const rounded = Number(percent.toFixed(2));
  return `${rounded}%`;
}

export function pickSpeciesForRarity(
  caseDef: CaseDefinition,
  rarity: RarityId,
  rng: () => number = Math.random,
  excludeIds?: string | Set<string>
): FishSpecies {
  const excluded =
    typeof excludeIds === 'string'
      ? new Set([excludeIds])
      : excludeIds ?? new Set<string>();
  const eligible = getEligibleFishForCase(caseDef).filter((s) => !excluded.has(s.id));
  const pool = eligible.filter((species) => species.rarity === rarity);
  if (pool.length > 0) {
    return pickRarityWeightedFish(pool, rarity, rng);
  }
  const fallbackPool = eligible.length > 0 ? eligible : getEligibleFishForCase(caseDef);
  return pickRarityWeightedFish(fallbackPool, rarity, rng);
}

export function pickFoodForRarity(
  caseDef: CaseDefinition,
  rarity: RarityId,
  rng: () => number = Math.random
): FoodDefinition {
  const eligible = getEligibleFoodForCase(caseDef);
  const pool = eligible.filter((food) => food.rarity === rarity);
  if (pool.length > 0) {
    return pickValueBalancedWeighted(pool, (f) => f.packPrice, caseDef.price, rng);
  }
  return pickValueBalancedWeighted(eligible, (f) => f.packPrice, caseDef.price, rng);
}

function getEffectiveNonGoldOdds(
  baseOdds: CaseOdds,
  totalCasesOpened?: number
): CaseOdds {
  if (typeof totalCasesOpened !== 'number' || totalCasesOpened >= 18) {
    return { ...baseOdds, gold: 0 };
  }
  const nonGoldTotal = Math.max(1, 100 - Math.max(0, baseOdds.gold));
  // Silent early-player boost: blue & purple boosted gently, red boosted very slightly; gold stays untouched
  let rare = baseOdds.rare;
  let epic = baseOdds.epic;
  let legendary = baseOdds.legendary;
  if (totalCasesOpened < 6) {
    rare = Math.max(rare, 12.0);
    epic = Math.max(epic, 4.5);
    legendary = Math.max(legendary, 0.85);
  } else if (totalCasesOpened < 12) {
    rare = Math.max(rare, 7.5);
    epic = Math.max(epic, 2.6);
    legendary = Math.max(legendary, 0.68);
  } else {
    rare = Math.max(rare, 4.8);
    epic = Math.max(epic, 1.6);
    legendary = Math.max(legendary, 0.58);
  }
  const common = Math.max(0, nonGoldTotal - rare - epic - legendary);
  return {
    common,
    rare,
    epic,
    legendary,
    gold: 0,
  };
}

function rollFishOutcome(
  caseDef: CaseDefinition,
  rng: () => number,
  isTeaserStrip = false,
  totalCasesOpened?: number
): FishSpecies {
  const goldEntries = getCaseGoldBreakdown(caseDef);
  if (goldEntries.length > 0) {
    const mult = isTeaserStrip ? 2.0 : 1.0;
    const r0 = Math.min(0.999999, Math.max(0, rng()));
    let acc = 0;
    for (const entry of goldEntries) {
      acc += entry.chance * mult;
      if (r0 < acc) {
        return entry.species;
      }
    }
    const nonGoldOdds = isTeaserStrip
      ? { ...caseDef.odds, gold: 0 }
      : getEffectiveNonGoldOdds(caseDef.odds, totalCasesOpened);
    const r = rollRarity(nonGoldOdds, rng);
    const excludeIds = new Set(goldEntries.map((entry) => entry.species.id));
    return pickSpeciesForRarity(caseDef, r, rng, excludeIds);
  }

  const r = rollRarity(caseDef.odds, rng);
  return pickSpeciesForRarity(caseDef, r, rng);
}

export function createCaseOpening(
  caseId: string,
  rng: () => number = Math.random,
  totalCasesOpened?: number
): CaseOpeningResult {
  const caseDef = getCaseById(caseId);

  if (caseDef.kind === 'food') {
    const winnerRarity = rollRarity(caseDef.odds, rng);
    const winnerFood = pickFoodForRarity(caseDef, winnerRarity, rng);
    const winnerQty = computeFoodCaseGrantQty(caseDef, winnerFood);
    const strip: RouletteItem[] = [];
    for (let i = 0; i < ROULETTE_LENGTH; i++) {
      if (i === ROULETTE_WINNER_INDEX) {
        strip.push({
          key: `slot_${i}_${winnerFood.id}`,
          itemId: winnerFood.id,
          kind: 'food',
          rarity: winnerFood.rarity,
          grantQty: winnerQty,
        });
      } else {
        const r = rollRarity(caseDef.odds, rng);
        const f = pickFoodForRarity(caseDef, r, rng);
        strip.push({
          key: `slot_${i}_${f.id}`,
          itemId: f.id,
          kind: 'food',
          rarity: f.rarity,
          grantQty: computeFoodCaseGrantQty(caseDef, f),
        });
      }
    }
    return {
      caseId: caseDef.id,
      kind: 'food',
      winnerItemId: winnerFood.id,
      winnerQty,
      strip,
      winnerIndex: ROULETTE_WINNER_INDEX,
    };
  }

  const winnerSpecies = rollFishOutcome(caseDef, rng, false, totalCasesOpened);
  const rolledSellPrice = rollSpeciesCasePrice(winnerSpecies, rng);
  const strip: RouletteItem[] = [];
  for (let i = 0; i < ROULETTE_LENGTH; i++) {
    if (i === ROULETTE_WINNER_INDEX) {
      strip.push({
        key: `slot_${i}_${winnerSpecies.id}`,
        itemId: winnerSpecies.id,
        kind: 'fish',
        rarity: winnerSpecies.rarity,
      });
    } else {
      const sp = rollFishOutcome(caseDef, rng, true);
      strip.push({
        key: `slot_${i}_${sp.id}`,
        itemId: sp.id,
        kind: 'fish',
        rarity: sp.rarity,
      });
    }
  }

  return {
    caseId: caseDef.id,
    kind: 'fish',
    winnerItemId: winnerSpecies.id,
    winnerQty: 1,
    strip,
    winnerIndex: ROULETTE_WINNER_INDEX,
    rolledSellPrice,
  };
}

export const EGG_INTERVAL_MS = 30 * 60 * 1000; // Balıklar yumurtaları daha yavaş bırakır

/**
 * Fast, rewarding egg cycle: cheaper fish lay eggs every few minutes; rare trophy fish take longer.
 * Still pauses automatically until the player collects the pending egg!
 */
export function getEggIntervalMsForSpecies(sp: FishSpecies): number {
  const min = 60 * 1000;
  const price = sp.sellPrice;
  if (price <= 32) return 20 * min;
  if (price <= 45) return 35 * min;
  if (price <= 150) return 60 * min;
  if (price <= 500) return 90 * min;
  if (price <= 1500) return 150 * min;
  if (price <= 5000) return 240 * min;
  if (price <= 15000) return 360 * min;
  if (price <= 60000) return 480 * min;
  return 720 * min;
}

export function createFishInstance(
  speciesId: string,
  source: OwnedFish['source'],
  rng: () => number = Math.random,
  initialHunger = 100
): OwnedFish {
  const species = getSpeciesById(speciesId);
  const now = Date.now();
  return {
    uid: makeUid('fish', rng),
    speciesId: species.id,
    nickname: species.name,
    acquiredAt: now,
    source,
    growth: Number((BABY_START_GROWTH + rng() * 0.04).toFixed(3)),
    hueShift: Number(((rng() - 0.5) * 0.03).toFixed(3)),
    hunger: Math.max(0, Math.min(100, initialHunger)),
    hp: species.maxHp,
    lastEggAt: now,
  };
}

export function createEggInstance(
  parentFish: OwnedFish,
  rng: () => number = Math.random
): TankEgg {
  const species = getSpeciesById(parentFish.speciesId);
  const growthBonus = Math.pow(Math.max(1, parentFish.growth), 0.7);
  return {
    uid: makeUid('egg', rng),
    speciesId: species.id,
    parentFishUid: parentFish.uid,
    value: Math.max(10, Math.min(10000, Math.round(species.eggValue * growthBonus * 2.0))),
    createdAt: Date.now(),
    x: Number((0.14 + rng() * 0.72).toFixed(3)),
    y: Number((0.28 + rng() * 0.44).toFixed(3)),
    z: Number(((rng() - 0.5) * 0.4).toFixed(3)),
    collected: false,
  };
}

export function createCarcassInstance(
  fish: OwnedFish,
  cause: 'shark' | 'starvation' | 'fight',
  rng: () => number = Math.random
): TankCarcass {
  return {
    uid: makeUid('carcass', rng),
    speciesId: fish.speciesId,
    cause,
    growth: fish.growth,
    x: Number((0.15 + rng() * 0.7).toFixed(3)),
    y: Number((0.46 + rng() * 0.28).toFixed(3)),
    createdAt: Date.now(),
  };
}

/**
 * Clean, realistic starter tank: EXACTLY 5 starter fish + starter coins + starter basic food + starter chest!
 */
export function createInitialSaveState(profile: PlayerProfile | null = null): GameSaveData {
  const now = Date.now();
  return {
    version: SAVE_VERSION,
    profile,
    language: null,
    tankLevel: 1,
    storageLevel: 1,
    balance: 400,
    dayCount: 1,
    totalElapsedMs: 0,
    lastTickAt: now,
    selectedFoodId: 'food_basic',
    foodInventory: {
      food_basic: 12,
      food_spirulina: 4,
    },
    ownedDecorIds: ['decor_chest'],
    activeDecorIds: ['decor_chest'],
    fish: [
      createFishInstance('clownfish', 'starter', Math.random, 94),
      createFishInstance('neon_tetra', 'starter', Math.random, 88),
      createFishInstance('guppy', 'starter', Math.random, 90),
      createFishInstance('goldfish', 'starter', Math.random, 92),
      createFishInstance('cardinalfish', 'starter', Math.random, 86),
    ],
    storedFish: [],
    eggs: [],
    carcasses: [],
    totalEggsSold: 0,
    totalFishSold: 0,
    totalCasesOpened: 0,
    totalFishDied: 0,
    totalPredatorKills: 0,
    totalCarcassesCleaned: 0,
    bestDropValue: 0,
    muted: false,
    qualityMode: 'auto',
    lastIncomeClaimAt: now,
    ownedThemeIds: ['ocean_blue'],
    activeThemeId: 'ocean_blue',
    upgrades: {},
  };
}

/**
 * ONLY sharks hunt, and they ALWAYS start from the lowest rarity / cheapest non-shark fish!
 */
export function pickSharkTarget(
  shark: OwnedFish,
  allFish: OwnedFish[]
): OwnedFish | null {
  const sharkSp = getSpeciesById(shark.speciesId);
  if (!sharkSp.isShark) return null;

  const preyCandidates = allFish.filter((f) => {
    if (f.uid === shark.uid) return false;
    const sp = getSpeciesById(f.speciesId);
    return !sp.isShark;
  });

  if (preyCandidates.length === 0) return null;

  preyCandidates.sort((a, b) => {
    const spA = getSpeciesById(a.speciesId);
    const spB = getSpeciesById(b.speciesId);
    const tierDiff = RARITIES[spA.rarity].order - RARITIES[spB.rarity].order;
    if (tierDiff !== 0) return tierDiff;
    return getFishSellValue(a) - getFishSellValue(b);
  });

  return preyCandidates[0];
}

/**
 * Real-time elapsed hunger drain: every fish in the tank starves to 0 in 24h
 * (starvationHours = 24 for all species). Fish in storage (storedFish) do not starve.
 * Starved fish become persistent carcasses floating in water until tapped to discard.
 */
export function applyRealTimeElapsed(
  state: GameSaveData,
  elapsedMs: number,
  nowMs = Date.now()
): { state: GameSaveData; starved: OwnedFish[]; newCarcasses: TankCarcass[]; newEggs: TankEgg[] } {
  const safeMs = Math.max(0, Math.min(elapsedMs, 14 * DAY_MS));
  if (safeMs <= 0) {
    return { state: { ...state, lastTickAt: nowMs }, starved: [], newCarcasses: [], newEggs: [] };
  }

  const elapsedHours = safeMs / (60 * 60 * 1000);
  const nextTotalMs = state.totalElapsedMs + safeMs;
  const nextDayCount = Math.floor(nextTotalMs / DAY_MS) + 1;

  // Track which fish already have an uncollected egg waiting in the tank
  const uncollectedParents = new Set<string>();
  for (const egg of state.eggs) {
    if (!egg.collected) uncollectedParents.add(egg.parentFishUid);
  }

  const survivors: OwnedFish[] = [];
  const starved: OwnedFish[] = [];
  const newCarcasses: TankCarcass[] = [];
  const newEggs: TankEgg[] = [];
  // Uncollected eggs wait in the tank; collected eggs stay in the Eggs tab until sold or hatched.
  const collectedEggs = state.eggs.filter((e) => e.collected).slice(-MAX_COLLECTED_EGGS);
  const activeEggsBefore = state.eggs.filter((e) => !e.collected);
  let totalEggCount = activeEggsBefore.length;

  const autoFeedLvl = getUpgradeLevel(state, 'autoFeed');
  const hasStockedFood = Object.values(state.foodInventory ?? {}).some((q) => q > 0);
  const hungerDrainMult = hasStockedFood && autoFeedLvl > 0 ? Math.max(0.75, 1 - autoFeedLvl * 0.05) : 1;
  const eggBoostLvl = getUpgradeLevel(state, 'eggBoost');
  const eggIntervalMult = Math.max(0.75, 1 - eggBoostLvl * 0.04);
  const growthBoostLvl = getUpgradeLevel(state, 'growthBoost');
  const eggValueMult = 1 + growthBoostLvl * 0.25;

  for (const fish of state.fish) {
    const sp = getSpeciesById(fish.speciesId);
    const starvationHours = getFishStarvationHours(sp);
    const drain = (100 / Math.max(1, starvationHours)) * elapsedHours * hungerDrainMult;
    const nextHunger = Math.max(0, fish.hunger - drain);
    if (nextHunger <= 0) {
      starved.push({ ...fish, hunger: 0 });
      newCarcasses.push(createCarcassInstance(fish, 'starvation'));
      continue;
    }

    let nextLastEggAt = typeof fish.lastEggAt === 'number' && Number.isFinite(fish.lastEggAt)
      ? fish.lastEggAt
      : nowMs;

    // Price-scaled real-time egg cycle (cheaper fish faster, expensive slower). Pauses while fish has an uncollected egg!
    const fishEggIntervalMs = Math.round(getEggIntervalMsForSpecies(sp) * eggIntervalMult);
    if (uncollectedParents.has(fish.uid)) {
      nextLastEggAt = nowMs;
    } else if (
      nextHunger >= 35 &&
      totalEggCount < MAX_TANK_EGGS &&
      nowMs - nextLastEggAt >= fishEggIntervalMs
    ) {
      const laid = createEggInstance(fish);
      laid.value = Math.min(10000, Math.round(laid.value * eggValueMult));
      laid.createdAt = nowMs;
      newEggs.push(laid);
      uncollectedParents.add(fish.uid);
      totalEggCount += 1;
      nextLastEggAt = nowMs;
    }

    const nextHp =
      nextHunger >= 40 && fish.hp < sp.maxHp
        ? Math.min(sp.maxHp, Number((fish.hp + elapsedHours * 18).toFixed(1)))
        : fish.hp;

    // Natural 3-day (72h) growth curve from small baby (0.32) to max size (1.35) while alive & fed
    const baseGrowthPerHour = (MAX_FISH_GROWTH - BABY_START_GROWTH) / FULL_GROWTH_HOURS;
    const growthBoostMult = 1 + growthBoostLvl * 0.15;
    let nextGrowth = fish.growth;
    if (nextHunger >= 15 && nextGrowth < MAX_FISH_GROWTH) {
      nextGrowth = Math.min(
        MAX_FISH_GROWTH,
        Number((nextGrowth + baseGrowthPerHour * elapsedHours * growthBoostMult).toFixed(4))
      );
    }

    survivors.push({
      ...fish,
      growth: nextGrowth,
      hunger: Number(nextHunger.toFixed(4)),
      hp: nextHp,
      lastEggAt: nextLastEggAt,
    });
  }

  const combinedCarcasses = [...state.carcasses, ...newCarcasses].slice(-MAX_TANK_CARCASSES);
  const combinedEggs = [...collectedEggs, ...activeEggsBefore, ...newEggs].slice(-(MAX_COLLECTED_EGGS + MAX_TANK_EGGS));

  return {
    starved,
    newCarcasses,
    newEggs,
    state: {
      ...state,
      dayCount: nextDayCount,
      totalElapsedMs: nextTotalMs,
      lastTickAt: nowMs,
      fish: survivors,
      eggs: combinedEggs,
      carcasses: combinedCarcasses,
      totalFishDied: state.totalFishDied + starved.length,
    },
  };
}

/**
 * Feed a single fish with a specific food rarity, restoring hunger/HP and physically growing the fish!
 */
export function feedFishWithFood(
  state: GameSaveData,
  fishUid: string,
  foodId: string
): GameSaveData {
  const food = getFoodById(foodId);
  const growthMult = 1 + getUpgradeLevel(state, 'growthBoost') * 0.15;
  return {
    ...state,
    fish: state.fish.map((f) => {
      if (f.uid !== fishUid) return f;
      const sp = getSpeciesById(f.speciesId);
      const nextGrowth = Math.min(MAX_FISH_GROWTH, Number((f.growth + food.growthGain * growthMult).toFixed(4)));
      return {
        ...f,
        hunger: Math.min(100, Number((f.hunger + food.hungerRestore).toFixed(2))),
        hp: Math.min(sp.maxHp, f.hp + food.hpRestore),
        growth: nextGrowth,
      };
    }),
  };
}

export function consumeFoodUnit(
  state: GameSaveData,
  foodId: string
): { ok: true; state: GameSaveData; food: FoodDefinition } | { ok: false; error: string } {
  const food = getFoodById(foodId);
  const owned = state.foodInventory[food.id] ?? 0;
  if (owned <= 0) {
    return { ok: false, error: `${food.name} kalmadı! Yem mağazasından satın al veya kasa aç.` };
  }
  return {
    ok: true,
    food,
    state: {
      ...state,
      foodInventory: {
        ...state.foodInventory,
        [food.id]: owned - 1,
      },
    },
  };
}

export function buyFoodPack(
  state: GameSaveData,
  foodId: string
): { ok: true; state: GameSaveData; food: FoodDefinition } | { ok: false; error: string } {
  const food = getFoodById(foodId);
  if (state.balance < food.packPrice) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  return {
    ok: true,
    food,
    state: {
      ...state,
      balance: state.balance - food.packPrice,
      foodInventory: {
        ...state.foodInventory,
        [food.id]: (state.foodInventory[food.id] ?? 0) + food.packQty,
      },
      selectedFoodId: food.id,
    },
  };
}

export function applySharkAttack(
  state: GameSaveData,
  sharkUid: string,
  targetUid: string
): { state: GameSaveData; killed: OwnedFish | null; carcass: TankCarcass | null; damage: number } {
  const shark = state.fish.find((f) => f.uid === sharkUid);
  const target = state.fish.find((f) => f.uid === targetUid);
  if (!shark || !target) return { state, killed: null, carcass: null, damage: 0 };

  const sharkSp = getSpeciesById(shark.speciesId);
  const targetSp = getSpeciesById(target.speciesId);
  const aggression = getOwnerAggression(state);
  // Rich owners: predators hunt more often; calm tanks only hunt when truly hungry.
  if (!sharkSp.isShark || targetSp.isShark || shark.hunger >= 35 + aggression * 20) {
    return { state, killed: null, carcass: null, damage: 0 };
  }

  const dmg = Math.max(8, Math.round(sharkSp.attackDamage * (0.45 + aggression * 0.35)));
  const fatalFrac = 0.12 + aggression * 0.08;
  const nextHp = target.hp - dmg <= targetSp.maxHp * fatalFrac ? 0 : Math.max(0, target.hp - dmg);

  if (nextHp <= 0) {
    const hungerGain = Math.max(40, Math.min(80, Math.round(RARITIES[targetSp.rarity].order * 18 + 26)));
    const carcass = createCarcassInstance(target, 'shark');
    return {
      killed: target,
      carcass,
      damage: dmg,
      state: {
        ...state,
        fish: state.fish
          .filter((f) => f.uid !== targetUid)
          .map((f) =>
            f.uid === sharkUid
              ? { ...f, hunger: Math.min(100, Number((f.hunger + hungerGain).toFixed(1))) }
              : f
          ),
        carcasses: [...state.carcasses, carcass].slice(-MAX_TANK_CARCASSES),
        totalFishDied: state.totalFishDied + 1,
        totalPredatorKills: state.totalPredatorKills + 1,
      },
    };
  }

  return {
    killed: null,
    carcass: null,
    damage: dmg,
    state: {
      ...state,
      fish: state.fish.map((f) => (f.uid === targetUid ? { ...f, hp: nextHp } : f)),
    },
  };
}

/**
 * Skirmish damage between hungry aggressive/predator fish.
 * Well-fed fish only chase playfully and NEVER kill each other.
 */
export function applyFishFightDamage(
  state: GameSaveData,
  attackerUid: string,
  victimUid: string,
  rng: () => number = Math.random
): { state: GameSaveData; killed: OwnedFish | null; damage: number } {
  const attacker = state.fish.find((f) => f.uid === attackerUid);
  const victim = state.fish.find((f) => f.uid === victimUid);
  if (!attacker || !victim || attackerUid === victimUid) {
    return { state, killed: null, damage: 0 };
  }
  const attackerSp = getSpeciesById(attacker.speciesId);
  const aggression = getOwnerAggression(state);
  const isHostile =
    aggression >= 0.35 ||
    attackerSp.isShark ||
    /piranha|swordfish|marlin|sailfish|lionfish|moray|eel|orca|megalodon|kraken|leviathan|viper/i.test(
      attackerSp.id
    );
  if (!isHostile || attacker.hunger >= 38 + aggression * 20) {
    return { state, killed: null, damage: 0 };
  }

  const victimSp = getSpeciesById(victim.speciesId);
  const baseDmg = Math.max(
    2,
    Math.round(victimSp.maxHp * (0.025 + rng() * 0.025) * (1 + aggression * 0.8))
  );
  const rawHp = victim.hp - baseDmg;

  // Rich owners fight harder: slightly higher chance of a fatal wound.
  const fatalThreshold = Math.max(6, victimSp.maxHp * (0.1 + aggression * 0.08));
  const deathChance = 0.1 + aggression * 0.25;
  const dies = rawHp <= 0 || (rawHp <= fatalThreshold && rng() < deathChance);
  if (dies && victim.hp <= fatalThreshold) {
    const carcass = createCarcassInstance(victim, 'fight', rng);
    return {
      killed: victim,
      damage: baseDmg,
      state: {
        ...state,
        fish: state.fish.filter((f) => f.uid !== victimUid),
        carcasses: [...state.carcasses, carcass].slice(-MAX_TANK_CARCASSES),
        totalFishDied: state.totalFishDied + 1,
      },
    };
  }

  const nextHp = Math.max(3, rawHp);
  return {
    killed: null,
    damage: baseDmg,
    state: {
      ...state,
      fish: state.fish.map((f) => (f.uid === victimUid ? { ...f, hp: nextHp } : f)),
    },
  };
}

export function discardCarcass(
  state: GameSaveData,
  carcassUid: string
): { ok: true; state: GameSaveData } | { ok: false } {
  if (!state.carcasses.some((c) => c.uid === carcassUid)) return { ok: false };
  return {
    ok: true,
    state: {
      ...state,
      carcasses: state.carcasses.filter((c) => c.uid !== carcassUid),
      totalCarcassesCleaned: state.totalCarcassesCleaned + 1,
    },
  };
}

export type FishPlacement = 'tank' | 'swapped' | 'storage';

function findCheapestFishInList(list: OwnedFish[]): OwnedFish | null {
  if (list.length === 0) return null;
  let cheapest = list[0];
  let minVal = getFishSellValue(cheapest);
  for (let i = 1; i < list.length; i++) {
    const val = getFishSellValue(list[i]);
    if (val < minVal) {
      minVal = val;
      cheapest = list[i];
    }
  }
  return cheapest;
}

/**
 * Places a newly acquired fish into the aquarium.
 * When the aquarium is full, automatically places it into storage (Depo).
 * When both aquarium and storage are full, returns an error so no buy/gift/receive happens.
 */
export function isTankAndStorageFull(state: GameSaveData): boolean {
  const maxFish = getTankTier(state.tankLevel).maxFish;
  const stored = state.storedFish ?? [];
  const maxStorage = getStorageTier(state.storageLevel ?? 1).capacity;
  return state.fish.length >= maxFish && stored.length >= maxStorage;
}

export function placeFishWithAutoStorage(
  state: GameSaveData,
  newFish: OwnedFish
):
  | { ok: true; state: GameSaveData; placement: FishPlacement; swappedOut?: OwnedFish }
  | { ok: false; error: string } {
  const maxFish = getTankTier(state.tankLevel).maxFish;
  const stored = state.storedFish ?? [];
  const maxStorage = getStorageTier(state.storageLevel ?? 1).capacity;

  if (state.fish.length < maxFish) {
    return {
      ok: true,
      placement: 'tank',
      state: {
        ...state,
        fish: [...state.fish, newFish],
      },
    };
  }

  if (stored.length >= maxStorage) {
    return {
      ok: false,
      error: `Akvaryum (${maxFish}) ve Depo (${maxStorage}) dolu! Yer açmak için balık sat veya depoyu büyüt.`,
    };
  }

  return {
    ok: true,
    placement: 'storage',
    state: {
      ...state,
      storedFish: [...stored, newFish],
    },
  };
}

export function addCaseFishWithAutoStorage(
  state: GameSaveData,
  speciesId: string,
  rng: () => number = Math.random,
  rolledSellPrice?: number
):
  | { ok: true; state: GameSaveData; fish: OwnedFish; placement: FishPlacement; swappedOut?: OwnedFish }
  | { ok: false; error: string } {
  const sp = getSpeciesById(speciesId);
  const baseFish = createFishInstance(speciesId, 'case', rng);
  const finalRolled = typeof rolledSellPrice === 'number' && rolledSellPrice > 0
    ? rolledSellPrice
    : rollSpeciesCasePrice(sp, rng);
  const newFish: OwnedFish = finalRolled ? { ...baseFish, rolledSellPrice: finalRolled } : baseFish;
  const placed = placeFishWithAutoStorage(state, newFish);
  if (!placed.ok) return placed;
  return {
    ok: true,
    fish: newFish,
    placement: placed.placement,
    swappedOut: placed.swappedOut,
    state: recordDiscoveredSpecies(
      {
        ...placed.state,
        bestDropValue: Math.max(placed.state.bestDropValue, finalRolled ?? sp.sellPrice),
      },
      speciesId
    ),
  };
}

export const MAX_PENDING_FISH = 50;

export function parkPendingFish(
  state: GameSaveData,
  speciesId: string,
  rolledSellPrice?: number,
  rng: () => number = Math.random
): { state: GameSaveData; fish: OwnedFish } {
  const sp = getSpeciesById(speciesId);
  const baseFish = createFishInstance(speciesId, 'case', rng);
  const finalRolled = typeof rolledSellPrice === 'number' && rolledSellPrice > 0
    ? rolledSellPrice
    : rollSpeciesCasePrice(sp, rng);
  const fish: OwnedFish = finalRolled ? { ...baseFish, rolledSellPrice: finalRolled } : baseFish;
  const pending = [...(state.pendingFish ?? []), fish].slice(-MAX_PENDING_FISH);
  return {
    fish,
    state: recordDiscoveredSpecies(
      {
        ...state,
        pendingFish: pending,
        bestDropValue: Math.max(state.bestDropValue, finalRolled ?? sp.sellPrice),
      },
      speciesId
    ),
  };
}

export function claimPendingFish(
  state: GameSaveData,
  fishUid: string
):
  | { ok: true; state: GameSaveData; fish: OwnedFish; placement: FishPlacement }
  | { ok: false; error: string } {
  const pending = state.pendingFish ?? [];
  const target = pending.find((f) => f.uid === fishUid);
  if (!target) {
    return { ok: false, error: 'Bekleyen balık bulunamadı.' };
  }
  const placed = placeFishWithAutoStorage(state, target);
  if (!placed.ok) return placed;
  return {
    ok: true,
    fish: target,
    placement: placed.placement,
    state: {
      ...placed.state,
      pendingFish: pending.filter((f) => f.uid !== fishUid),
    },
  };
}

export function sellPendingFish(
  state: GameSaveData,
  fishUid: string
): { ok: true; state: GameSaveData; earned: number; species: FishSpecies } | { ok: false; error: string } {
  const pending = state.pendingFish ?? [];
  const target = pending.find((f) => f.uid === fishUid);
  if (!target) {
    return { ok: false, error: 'Bekleyen balık bulunamadı.' };
  }
  const species = getSpeciesById(target.speciesId);
  if (isMarketOnlyFish(target)) {
    return { ok: false, error: 'Bu nadir balık oyunun kendisine satılamaz, sadece online pazarda satılabilir!' };
  }
  const earned = getFishSellValue(target);
  return {
    ok: true,
    earned,
    species,
    state: {
      ...state,
      balance: state.balance + earned,
      pendingFish: pending.filter((f) => f.uid !== fishUid),
      totalFishSold: state.totalFishSold + 1,
    },
  };
}

export function upgradeStorage(
  state: GameSaveData
): { ok: true; state: GameSaveData; newLevel: number; capacity: number } | { ok: false; error: string } {
  const current = getStorageTier(state.storageLevel ?? 1);
  const next = STORAGE_UPGRADES.find((t) => t.level === current.level + 1);
  if (!next) {
    return { ok: false, error: 'Depo zaten maksimum kapasitede.' };
  }
  if (state.balance < next.price) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  return {
    ok: true,
    newLevel: next.level,
    capacity: next.capacity,
    state: {
      ...state,
      storageLevel: next.level,
      balance: state.balance - next.price,
    },
  };
}

export function moveFishToStorage(
  state: GameSaveData,
  fishUid: string
): { ok: true; state: GameSaveData; species: FishSpecies } | { ok: false; error: string } {
  const target = state.fish.find((f) => f.uid === fishUid);
  if (!target) return { ok: false, error: 'Balık bulunamadı.' };
  const stored = state.storedFish ?? [];
  const maxStorage = getStorageTier(state.storageLevel ?? 1).capacity;
  if (stored.length >= maxStorage) {
    return { ok: false, error: `Depo dolu (${maxStorage})! Depoyu büyüt veya balık sat.` };
  }
  return {
    ok: true,
    species: getSpeciesById(target.speciesId),
    state: {
      ...state,
      fish: state.fish.filter((f) => f.uid !== fishUid),
      storedFish: [...stored, target],
    },
  };
}

export function moveFishFromStorageToTank(
  state: GameSaveData,
  fishUid: string
): { ok: true; state: GameSaveData; species: FishSpecies; swappedOut?: OwnedFish } | { ok: false; error: string } {
  const stored = state.storedFish ?? [];
  const target = stored.find((f) => f.uid === fishUid);
  if (!target) return { ok: false, error: 'Balık depoda bulunamadı.' };
  const remainingStored = stored.filter((f) => f.uid !== fishUid);
  const maxFish = getTankTier(state.tankLevel).maxFish;

  if (state.fish.length < maxFish) {
    return {
      ok: true,
      species: getSpeciesById(target.speciesId),
      state: {
        ...state,
        fish: [...state.fish, target],
        storedFish: remainingStored,
      },
    };
  }

  // Tank is full: swap target with cheapest fish currently in the tank!
  const cheapest = findCheapestFishInList(state.fish);
  if (!cheapest) {
    return { ok: false, error: 'Akvaryum dolu.' };
  }
  return {
    ok: true,
    species: getSpeciesById(target.speciesId),
    swappedOut: cheapest,
    state: {
      ...state,
      fish: [...state.fish.filter((f) => f.uid !== cheapest.uid), target],
      storedFish: [...remainingStored, cheapest],
    },
  };
}

export function sellStoredFish(
  state: GameSaveData,
  fishUid: string
): { ok: true; state: GameSaveData; earned: number; species: FishSpecies } | { ok: false; error: string } {
  const stored = state.storedFish ?? [];
  const target = stored.find((f) => f.uid === fishUid);
  if (!target) {
    return { ok: false, error: 'Balık depoda bulunamadı.' };
  }
  const species = getSpeciesById(target.speciesId);
  if (target.source === 'starter') {
    return { ok: false, error: 'Ücretsiz başlangıç balığı satılamaz!' };
  }
  if (isMarketOnlyFish(target)) {
    return { ok: false, error: 'Bu nadir balık oyunun kendisine satılamaz, sadece online pazarda satılabilir!' };
  }
  const earned = getFishSellValue(target);
  return {
    ok: true,
    earned,
    species,
    state: {
      ...state,
      balance: state.balance + earned,
      storedFish: stored.filter((f) => f.uid !== fishUid),
      totalFishSold: state.totalFishSold + 1,
    },
  };
}

export function buyFish(
  state: GameSaveData,
  speciesId: string,
  rng: () => number = Math.random
):
  | { ok: true; state: GameSaveData; fish: OwnedFish; placement: FishPlacement; swappedOut?: OwnedFish }
  | { ok: false; error: string } {
  const species = getSpeciesById(speciesId);
  if (species.caseOnly) {
    return { ok: false, error: 'Bu özel balık sadece kasalardan çıkar!' };
  }
  if (state.balance < species.buyPrice) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  const fish = createFishInstance(species.id, 'shop', rng);
  const placed = placeFishWithAutoStorage(state, fish);
  if (!placed.ok) return placed;
  return {
    ok: true,
    fish,
    placement: placed.placement,
    swappedOut: placed.swappedOut,
    state: recordDiscoveredSpecies(
      {
        ...placed.state,
        balance: state.balance - species.buyPrice,
      },
      species.id
    ),
  };
}

export function getStarterPackStatus(
  state: GameSaveData,
  nowMs = Date.now()
): { ready: boolean; cooldownMs: number; hasFish: boolean } {
  const hasFish = state.fish.length > 0 || (state.storedFish?.length ?? 0) > 0;
  const lastAt = Math.max(0, state.lastStarterPackAt ?? 0);
  const cooldownMs = Math.max(0, lastAt + STARTER_PACK_COOLDOWN_MS - nowMs);
  return {
    ready: !hasFish && cooldownMs <= 0,
    cooldownMs,
    hasFish,
  };
}

export function claimFreeStarterPack(
  state: GameSaveData,
  rng: () => number = Math.random,
  nowMs = Date.now()
): { ok: true; state: GameSaveData } | { ok: false; error: string } {
  if (state.fish.length > 0 || (state.storedFish?.length ?? 0) > 0) {
    return { ok: false, error: 'Akvaryumda veya depoda zaten balık var.' };
  }
  const status = getStarterPackStatus(state, nowMs);
  if (status.cooldownMs > 0) {
    const hrs = Math.floor(status.cooldownMs / (60 * 60 * 1000));
    const mins = Math.max(1, Math.ceil((status.cooldownMs % (60 * 60 * 1000)) / 60000));
    return {
      ok: false,
      error: `Ücretsiz 5 balık 12 saatte bir alınabilir. Kalan: ${hrs}s ${mins}dk`,
    };
  }
  const starterIds = ['clownfish', 'neon_tetra', 'guppy', 'goldfish', 'cardinalfish'];
  const newFish = starterIds.map((id) => createFishInstance(id, 'starter', rng, 92));
  const mergedDiscovered = Array.from(new Set([...(state.discoveredSpeciesIds ?? []), ...starterIds]));
  return {
    ok: true,
    state: {
      ...state,
      fish: newFish,
      lastStarterPackAt: nowMs,
      discoveredSpeciesIds: mergedDiscovered,
    },
  };
}

export function upgradeTank(
  state: GameSaveData
): { ok: true; state: GameSaveData; newLevel: number; maxFish: number } | { ok: false; error: string } {
  const current = getTankTier(state.tankLevel);
  const next = TANK_UPGRADES.find((t) => t.level === current.level + 1);
  if (!next) {
    return { ok: false, error: 'Akvaryum zaten maksimum boyutta.' };
  }
  if (state.balance < next.price) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  return {
    ok: true,
    newLevel: next.level,
    maxFish: next.maxFish,
    state: {
      ...state,
      tankLevel: next.level,
      balance: state.balance - next.price,
    },
  };
}

export function spinMoneyWheel(
  state: GameSaveData,
  bet: number,
  rng: () => number = Math.random,
  nowMs = Date.now(),
  useFreeSpin = false
):
  | {
      ok: true;
      state: GameSaveData;
      segmentIndex: number;
      multiplier: number;
      winAmount: number;
      bonusSpins: number;
      usedFreeSpin: boolean;
      effectiveBet: number;
    }
  | { ok: false; error: string } {
  const spinStatus = getWheelSpinStatus(state, nowMs);
  const wantFree = Boolean(useFreeSpin && spinStatus.freeRemaining > 0);

  if (wantFree && spinStatus.freeRemaining <= 0) {
    return { ok: false, error: 'Ücretsiz çevirme hakkın kalmadı!' };
  }

  const effectiveBet = wantFree
    ? WHEEL_FREE_SPIN_BET
    : Math.min(Math.max(0, Math.floor(state.balance)), Math.round(bet));
  if (!Number.isFinite(effectiveBet) || effectiveBet <= 0) {
    return { ok: false, error: 'Geçerli bir bahis seç.' };
  }
  if (!wantFree && state.balance < effectiveBet) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }

  const totalWeight = WHEEL_SEGMENTS.reduce((sum, seg) => sum + seg.weight, 0);
  const roll = Math.min(0.999999, Math.max(0, rng())) * totalWeight;
  let acc = 0;
  let segmentIndex = 0;
  for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
    acc += WHEEL_SEGMENTS[i].weight;
    if (roll < acc) {
      segmentIndex = i;
      break;
    }
  }

  const segment = WHEEL_SEGMENTS[segmentIndex];
  const winAmount = Math.round(effectiveBet * segment.multiplier);
  const nextBalance = wantFree ? state.balance + winAmount : state.balance - effectiveBet + winAmount;
  const nextWindowStart = spinStatus.windowStartAt > 0 ? spinStatus.windowStartAt : nowMs;
  const nextUsed = wantFree ? spinStatus.used : spinStatus.used + 1;
  const nextFree = wantFree ? Math.max(0, spinStatus.freeRemaining - 1) : spinStatus.freeRemaining;

  return {
    ok: true,
    segmentIndex,
    multiplier: segment.multiplier,
    winAmount,
    bonusSpins: 0,
    usedFreeSpin: wantFree,
    effectiveBet: wantFree ? 0 : effectiveBet,
    state: {
      ...state,
      balance: Math.max(0, nextBalance),
      lastWheelMultiplier: segment.multiplier,
      lastWheelSpinAt: nowMs,
      wheelWindowStartAt: nextWindowStart,
      wheelSpinsUsedInWindow: nextUsed,
      wheelFreeSpins: nextFree,
      wheelFreeSpinBet: wantFree ? WHEEL_FREE_SPIN_BET : 0,
      totalWheelSpins: (state.totalWheelSpins ?? 0) + 1,
    },
  };
}

export function sellFish(
  state: GameSaveData,
  fishUid: string
): { ok: true; state: GameSaveData; earned: number; species: FishSpecies } | { ok: false; error: string } {
  const target = state.fish.find((f) => f.uid === fishUid);
  if (!target) {
    return { ok: false, error: 'Balık bulunamadı.' };
  }
  const species = getSpeciesById(target.speciesId);
  if (target.source === 'starter') {
    return { ok: false, error: 'Ücretsiz başlangıç balığı satılamaz!' };
  }
  if (isMarketOnlyFish(target)) {
    return { ok: false, error: 'Bu nadir balık oyunun kendisine satılamaz, sadece online pazarda satılabilir!' };
  }
  const earned = getFishSellValue(target);
  return {
    ok: true,
    earned,
    species,
    state: {
      ...state,
      balance: state.balance + earned,
      fish: state.fish.filter((f) => f.uid !== fishUid),
      totalFishSold: state.totalFishSold + 1,
    },
  };
}

export function sellEgg(
  state: GameSaveData,
  eggUid: string
): { ok: true; state: GameSaveData; earned: number; species: FishSpecies } | { ok: false; error: string } {
  const target = state.eggs.find((e) => e.uid === eggUid);
  if (!target) return { ok: false, error: 'Yumurta bulunamadı.' };
  const species = getSpeciesById(target.speciesId);
  return {
    ok: true,
    earned: target.value,
    species,
    state: {
      ...state,
      balance: state.balance + target.value,
      eggs: state.eggs.filter((e) => e.uid !== eggUid),
      totalEggsSold: state.totalEggsSold + 1,
    },
  };
}

export function sellAllEggs(
  state: GameSaveData
): { state: GameSaveData; count: number; earned: number } {
  if (state.eggs.length === 0) return { state, count: 0, earned: 0 };
  const earned = state.eggs.reduce((sum, e) => sum + e.value, 0);
  const count = state.eggs.length;
  return {
    count,
    earned,
    state: {
      ...state,
      balance: state.balance + earned,
      eggs: [],
      totalEggsSold: state.totalEggsSold + count,
    },
  };
}

export function hatchEgg(
  state: GameSaveData,
  eggUid: string,
  rng: () => number = Math.random
):
  | { ok: true; state: GameSaveData; fish: OwnedFish; placement: FishPlacement; swappedOut?: OwnedFish }
  | { ok: false; error: string } {
  const target = state.eggs.find((e) => e.uid === eggUid);
  if (!target) return { ok: false, error: 'Yumurta bulunamadı.' };
  const fish = createFishInstance(target.speciesId, 'egg', rng);
  const placed = placeFishWithAutoStorage(state, fish);
  if (!placed.ok) return placed;
  return {
    ok: true,
    fish,
    placement: placed.placement,
    swappedOut: placed.swappedOut,
    state: recordDiscoveredSpecies(
      {
        ...placed.state,
        eggs: state.eggs.filter((e) => e.uid !== eggUid),
      },
      target.speciesId
    ),
  };
}

export function buyDecor(
  state: GameSaveData,
  decorId: string
): { ok: true; state: GameSaveData } | { ok: false; error: string } {
  const decor = getDecorById(decorId);
  if (state.ownedDecorIds.includes(decor.id)) {
    return { ok: false, error: 'Bu eşya zaten sende var.' };
  }
  if (state.balance < decor.price) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  return {
    ok: true,
    state: {
      ...state,
      balance: state.balance - decor.price,
      ownedDecorIds: [...state.ownedDecorIds, decor.id],
      activeDecorIds: [...state.activeDecorIds, decor.id],
    },
  };
}

export function sellDecor(
  state: GameSaveData,
  decorId: string
): { ok: true; state: GameSaveData; earned: number } | { ok: false; error: string } {
  if (!state.ownedDecorIds.includes(decorId)) {
    return { ok: false, error: 'Bu eşya sende yok.' };
  }
  const decor = getDecorById(decorId);
  const earned = Math.max(10, Math.round(decor.price * 0.5));
  const nextTransforms = state.decorTransforms ? { ...state.decorTransforms } : undefined;
  if (nextTransforms) {
    delete nextTransforms[decorId];
  }
  return {
    ok: true,
    earned,
    state: {
      ...state,
      balance: state.balance + earned,
      ownedDecorIds: state.ownedDecorIds.filter((id) => id !== decorId),
      activeDecorIds: state.activeDecorIds.filter((id) => id !== decorId),
      decorTransforms: nextTransforms,
    },
  };
}

export function getUpgradeLevel(state: GameSaveData, id: UpgradeTrackId): number {
  const def = UPGRADE_TRACKS.find((u) => u.id === id);
  const maxLvl = def?.maxLevel ?? 5;
  const raw = state.upgrades?.[id];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(maxLvl, Math.floor(raw)));
}

export function getUpgradeNextPrice(state: GameSaveData, id: UpgradeTrackId): number | null {
  const def = UPGRADE_TRACKS.find((u) => u.id === id);
  if (!def) return null;
  const lvl = getUpgradeLevel(state, id);
  if (lvl >= def.maxLevel) return null;
  return def.levelPrices[lvl] ?? null;
}

export function buyUpgrade(
  state: GameSaveData,
  id: UpgradeTrackId
): { ok: true; state: GameSaveData; newLevel: number; price: number } | { ok: false; error: string } {
  const price = getUpgradeNextPrice(state, id);
  if (price === null) {
    return { ok: false, error: 'Bu yükseltme zaten maksimum seviyede!' };
  }
  if (state.balance < price) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  const newLevel = getUpgradeLevel(state, id) + 1;
  return {
    ok: true,
    newLevel,
    price,
    state: {
      ...state,
      balance: state.balance - price,
      upgrades: {
        ...(state.upgrades ?? {}),
        [id]: newLevel,
      },
    },
  };
}

export function buyOrEquipTheme(
  state: GameSaveData,
  themeId: string
): { ok: true; state: GameSaveData; purchased: boolean } | { ok: false; error: string } {
  const theme = getTankThemeById(themeId);
  const owned = new Set(state.ownedThemeIds ?? ['ocean_blue']);
  if (owned.has(theme.id) || theme.price === 0) {
    owned.add(theme.id);
    return {
      ok: true,
      purchased: false,
      state: {
        ...state,
        ownedThemeIds: Array.from(owned),
        activeThemeId: theme.id,
      },
    };
  }
  if (state.balance < theme.price) {
    return { ok: false, error: 'Yetersiz bakiye.' };
  }
  owned.add(theme.id);
  return {
    ok: true,
    purchased: true,
    state: {
      ...state,
      balance: state.balance - theme.price,
      ownedThemeIds: Array.from(owned),
      activeThemeId: theme.id,
    },
  };
}

/**
 * Income balance by wealth (cash + fish value):
 * new/poor players earn more, rich players earn much less.
 * <=100k: x1.35, 100k-400k: 1.35 -> 0.85, 400k-800k: 0.85 -> 0.6,
 * 800k-2M: 0.6 -> 0.25, >=2M: x0.2.
 */
export function getIncomeWealthMultiplier(state: GameSaveData): number {
  const ownFish = [...state.fish, ...(state.storedFish ?? [])];
  const fishValue = ownFish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const wealth = Math.max(0, state.balance) + fishValue;
  if (wealth <= 100_000) return 1.35;
  if (wealth <= 400_000) return 1.35 - ((wealth - 100_000) / 300_000) * 0.5;
  if (wealth <= 800_000) return 0.85 - ((wealth - 400_000) / 400_000) * 0.25;
  if (wealth <= 2_000_000) return 0.6 - ((wealth - 800_000) / 1_200_000) * 0.35;
  return 0.2;
}

export function getAquariumIncomePerMinute(state: GameSaveData): number {
  if (state.fish.length === 0) return 0;
  const fishValue = state.fish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const filterMult = 1 + getUpgradeLevel(state, 'filter') * 0.35;
  const wealthMult = getIncomeWealthMultiplier(state);
  // Düşük pasif gelir: 2 saatte bir toplanır, filtre yükseltmesiyle büyür.
  // Yeni oyuncuya ekstra, zengine çok daha az gelir.
  const base = Math.max(3, Math.round(fishValue * 0.00006 * filterMult));
  return Math.max(1, Math.round(base * wealthMult));
}

export function getPendingPassiveIncome(state: GameSaveData, nowMs = Date.now()): number {
  const ratePerMin = getAquariumIncomePerMinute(state);
  if (ratePerMin <= 0) return 0;
  const lastClaim = typeof state.lastIncomeClaimAt === 'number' && Number.isFinite(state.lastIncomeClaimAt)
    ? state.lastIncomeClaimAt
    : nowMs;
  const elapsedMin = Math.max(0, Math.min(120, (nowMs - lastClaim) / 60000));
  return Math.floor(elapsedMin * ratePerMin);
}

export const UPKEEP_CASH_THRESHOLD = 500_000;
export const UPKEEP_CASH_RATE = 0.03; // 3% of cash above 500k, once per day

export function getDailyUpkeep(state: GameSaveData): {
  cashTax: number;
  fishTax: number;
  total: number;
  fishValue: number;
} {
  const cashTax = Math.floor(Math.max(0, state.balance - UPKEEP_CASH_THRESHOLD) * UPKEEP_CASH_RATE);
  const fishValue = [...state.fish, ...(state.storedFish ?? [])].reduce((sum, f) => sum + getFishSellValue(f), 0);
  const fishTax = Math.round(fishValue * 0.01); // 1% of fish value, once per day
  return { cashTax, fishTax, total: cashTax + fishTax, fishValue };
}

/**
 * Daily money sink: once per calendar day, takes 3% of cash above 500k and 1% of fish value.
 * Never pushes balance below 0. Players with no fish and <500k cash pay nothing.
 */
export function applyDailyUpkeepIfDue(
  state: GameSaveData,
  nowMs = Date.now()
): { state: GameSaveData; charged: number; cashTax: number; fishTax: number } {
  const today = getDayKey(nowMs);
  if (state.lastUpkeepDay === today) {
    return { state, charged: 0, cashTax: 0, fishTax: 0 };
  }
  const due = getDailyUpkeep(state);
  const charged = Math.min(Math.max(0, Math.round(state.balance)), due.total);
  const cashTax = due.cashTax > 0 ? Math.min(charged, due.cashTax) : 0;
  const fishTax = Math.max(0, charged - cashTax);
  if (charged <= 0) {
    // Nothing to take; still mark the day so it is not charged retroactively later today.
    return { state: { ...state, lastUpkeepDay: today }, charged: 0, cashTax: 0, fishTax: 0 };
  }
  return {
    state: {
      ...state,
      balance: Math.max(0, state.balance - charged),
      lastUpkeepDay: today,
    },
    charged,
    cashTax,
    fishTax,
  };
}

export function claimPassiveIncome(
  state: GameSaveData,
  nowMs = Date.now()
): { ok: true; state: GameSaveData; earned: number; tax: number } | { ok: false; error: string } {
  const earned = getPendingPassiveIncome(state, nowMs);
  if (earned < 1) {
    return { ok: false, error: 'Henüz toplanacak gelir yok.' };
  }
  const upkeep = applyDailyUpkeepIfDue(state, nowMs);
  return {
    ok: true,
    earned,
    tax: upkeep.charged,
    state: {
      ...upkeep.state,
      balance: upkeep.state.balance + earned,
      lastIncomeClaimAt: nowMs,
    },
  };
}

export function toggleDecor(state: GameSaveData, decorId: string): GameSaveData {
  if (!state.ownedDecorIds.includes(decorId)) return state;
  const isActive = state.activeDecorIds.includes(decorId);
  return {
    ...state,
    activeDecorIds: isActive
      ? state.activeDecorIds.filter((id) => id !== decorId)
      : [...state.activeDecorIds, decorId],
  };
}

export function getDayKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function canClaimDailyReward(state: GameSaveData, nowMs = Date.now()): boolean {
  return state.lastDailyRewardDay !== getDayKey(nowMs);
}

export function getNextDailyRewardTier(state: GameSaveData, nowMs = Date.now()) {
  const today = getDayKey(nowMs);
  const prevStreak = Math.max(0, state.dailyRewardStreak ?? 0);
  if (state.lastDailyRewardDay === today) {
    const idx = Math.max(0, (prevStreak - 1) % DAILY_REWARDS.length);
    return DAILY_REWARDS[idx];
  }
  const yesterday = getDayKey(nowMs - DAY_MS);
  const nextStreak = state.lastDailyRewardDay === yesterday ? (prevStreak % DAILY_REWARDS.length) + 1 : 1;
  return DAILY_REWARDS[nextStreak - 1];
}

export function claimDailyReward(
  state: GameSaveData,
  nowMs = Date.now()
): {
  ok: true;
  state: GameSaveData;
  tier: (typeof DAILY_REWARDS)[number];
  streak: number;
} | { ok: false; error: string } {
  const today = getDayKey(nowMs);
  if (state.lastDailyRewardDay === today) {
    return { ok: false, error: 'Bugünkü ödülünü zaten aldın!' };
  }
  const yesterday = getDayKey(nowMs - DAY_MS);
  const prevStreak = Math.max(0, state.dailyRewardStreak ?? 0);
  const nextStreak = state.lastDailyRewardDay === yesterday ? (prevStreak % DAILY_REWARDS.length) + 1 : 1;
  const tier = DAILY_REWARDS[nextStreak - 1];

  const nextFoods = { ...state.foodInventory };
  if (tier.foodId && tier.foodQty) {
    nextFoods[tier.foodId] = (nextFoods[tier.foodId] ?? 0) + tier.foodQty;
  }

  return {
    ok: true,
    tier,
    streak: nextStreak,
    state: {
      ...state,
      balance: state.balance + tier.cash,
      foodInventory: nextFoods,
      wheelFreeSpins: (state.wheelFreeSpins ?? 0) + (tier.freeSpins ?? 0),
      wheelFreeSpinBet:
        tier.freeSpins && !(state.wheelFreeSpinBet && state.wheelFreeSpinBet > 0)
          ? Math.max(100, Math.min(1000, Math.round(state.balance * 0.1) || 100))
          : state.wheelFreeSpinBet,
      lastDailyRewardDay: today,
      dailyRewardStreak: nextStreak,
    },
  };
}

export function ensureMissionDay(state: GameSaveData, nowMs = Date.now()): GameSaveData {
  const today = getDayKey(nowMs);
  if (state.missionDay === today) return state;
  return {
    ...state,
    missionDay: today,
    missionProgress: {},
    missionClaimed: [],
  };
}

export function trackMissionProgress(
  state: GameSaveData,
  metric: DailyMissionMetric,
  delta = 1,
  nowMs = Date.now()
): GameSaveData {
  const synced = ensureMissionDay(state, nowMs);
  const prev = synced.missionProgress ?? {};
  const nextVal = Math.max(0, (prev[metric] ?? 0) + delta);
  return {
    ...synced,
    missionProgress: {
      ...prev,
      [metric]: nextVal,
    },
  };
}

export function getMissionStatuses(state: GameSaveData, nowMs = Date.now()) {
  const today = getDayKey(nowMs);
  const sameDay = state.missionDay === today;
  const progressMap = sameDay ? state.missionProgress ?? {} : {};
  const claimedSet = new Set(sameDay ? state.missionClaimed ?? [] : []);
  return DAILY_MISSION_DEFS.map((def) => {
    const progress = Math.min(def.target, progressMap[def.metric] ?? 0);
    const claimed = claimedSet.has(def.id);
    const ready = !claimed && progress >= def.target;
    return { def, progress, claimed, ready };
  });
}

export function claimDailyMission(
  state: GameSaveData,
  missionId: string,
  nowMs = Date.now()
): { ok: true; state: GameSaveData; rewardCash: number; rewardFoodQty?: number; rewardFoodId?: string } | { ok: false; error: string } {
  const synced = ensureMissionDay(state, nowMs);
  const def = DAILY_MISSION_DEFS.find((m) => m.id === missionId);
  if (!def) return { ok: false, error: 'Görev bulunamadı.' };
  const claimed = synced.missionClaimed ?? [];
  if (claimed.includes(def.id)) {
    return { ok: false, error: 'Bu ödül zaten alındı.' };
  }
  const progress = synced.missionProgress?.[def.metric] ?? 0;
  if (progress < def.target) {
    return { ok: false, error: 'Görev henüz tamamlanmadı.' };
  }
  const nextFoods = { ...synced.foodInventory };
  if (def.rewardFoodId && def.rewardFoodQty) {
    nextFoods[def.rewardFoodId] = (nextFoods[def.rewardFoodId] ?? 0) + def.rewardFoodQty;
  }
  return {
    ok: true,
    rewardCash: def.rewardCash,
    rewardFoodId: def.rewardFoodId,
    rewardFoodQty: def.rewardFoodQty,
    state: {
      ...synced,
      balance: synced.balance + def.rewardCash,
      foodInventory: nextFoods,
      missionClaimed: [...claimed, def.id],
    },
  };
}

export function getTreasurePearlValue(state: GameSaveData, rng: () => number = Math.random): number {
  const fishValue = state.fish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const pearlMult = 1 + getUpgradeLevel(state, 'pearlBoost') * 0.5;
  const base = Math.max(10, Math.min(15_000, Math.round((fishValue * 0.0005 + state.tankLevel * 4) * pearlMult)));
  const roll = 0.8 + rng() * 0.9;
  return Math.max(8, Math.round(base * roll));
}

// ============================================================================
// PASSIVE PRODUCTION FARMS (İnci İstiridyesi / Mercan Çiftliği / etc.)
// ============================================================================

export function getProductionUnitLevel(state: GameSaveData, unitId: ProductionUnitId): number {
  return Math.max(0, Math.floor(state.productionLevels?.[unitId] ?? 0));
}

export function getProductionRatePerHour(state: GameSaveData): number {
  let total = 0;
  for (const unit of PRODUCTION_UNITS) {
    const lv = getProductionUnitLevel(state, unit.id);
    if (lv > 0) {
      total += unit.hourlyIncomeByLevel[Math.min(lv - 1, unit.hourlyIncomeByLevel.length - 1)] ?? 0;
    }
  }
  if (total <= 0) return 0;
  // Yeni oyuncuya ekstra, zengine daha az gelir.
  return Math.max(1, Math.round(total * getIncomeWealthMultiplier(state)));
}

export function getPendingProductionIncome(state: GameSaveData, nowMs = Date.now()): number {
  const ratePerHour = getProductionRatePerHour(state);
  if (ratePerHour <= 0) return 0;
  const lastAt = state.productionLastClaimAt ?? 0;
  if (lastAt <= 0) return 0;
  const elapsedMs = Math.max(0, Math.min(PRODUCTION_CAP_MS, nowMs - lastAt));
  return Math.floor((ratePerHour * elapsedMs) / (60 * 60 * 1000));
}

export function buyProductionUnit(
  state: GameSaveData,
  unitId: ProductionUnitId,
  nowMs = Date.now()
): { ok: true; state: GameSaveData; newLevel: number; price: number } | { ok: false; error: string } {
  const unit = PRODUCTION_UNITS.find((u) => u.id === unitId);
  if (!unit) return { ok: false, error: 'Üretim tesisi bulunamadı.' };
  const currentLv = getProductionUnitLevel(state, unitId);
  if (currentLv >= unit.maxLevel) return { ok: false, error: 'Maksimum seviyede!' };
  const price = unit.levelPrices[currentLv] ?? 999999;
  if (state.balance < price) return { ok: false, error: 'Yetersiz bakiye.' };

  // Settle any pending production first so upgrading never loses accrued earnings
  const pending = getPendingProductionIncome(state, nowMs);
  return {
    ok: true,
    newLevel: currentLv + 1,
    price,
    state: {
      ...state,
      balance: state.balance - price + pending,
      productionLevels: {
        ...(state.productionLevels ?? {}),
        [unitId]: currentLv + 1,
      },
      productionLastClaimAt: nowMs,
    },
  };
}

export function claimProductionIncome(
  state: GameSaveData,
  nowMs = Date.now()
): { ok: true; state: GameSaveData; earned: number; tax: number } | { ok: false; error: string } {
  const earned = getPendingProductionIncome(state, nowMs);
  if (earned <= 0) return { ok: false, error: 'Henüz toplanacak üretim yok.' };
  const upkeep = applyDailyUpkeepIfDue(state, nowMs);
  return {
    ok: true,
    earned,
    tax: upkeep.charged,
    state: {
      ...upkeep.state,
      balance: upkeep.state.balance + earned,
      productionLastClaimAt: nowMs,
    },
  };
}

// ============================================================================
// COLLECTION / AQUARIUM ALBUM MILESTONES
// ============================================================================

export function getDiscoveredSpeciesSet(state: GameSaveData): Set<string> {
  const set = new Set<string>(state.discoveredSpeciesIds ?? []);
  for (const f of state.fish) set.add(f.speciesId);
  for (const f of state.storedFish ?? []) set.add(f.speciesId);
  return set;
}

export function getCollectionMilestoneStatuses(state: GameSaveData) {
  const discovered = getDiscoveredSpeciesSet(state);
  const claimed = new Set(state.claimedCollectionIds ?? []);
  return COLLECTION_MILESTONES.map((def) => {
    let current = 0;
    let target = 1;
    if (def.kind === 'count') {
      current = discovered.size;
      target = def.targetCount ?? 5;
    } else if (def.rarity) {
      const allInRarity = FISH_CATALOG.filter((sp) => sp.rarity === def.rarity);
      target = Math.max(1, allInRarity.length);
      current = allInRarity.filter((sp) => discovered.has(sp.id)).length;
    }
    const isClaimed = claimed.has(def.id);
    const ready = !isClaimed && current >= target;
    return { def, current, target, claimed: isClaimed, ready };
  });
}

export function claimCollectionMilestone(
  state: GameSaveData,
  milestoneId: string
): { ok: true; state: GameSaveData; rewardCash: number } | { ok: false; error: string } {
  const statuses = getCollectionMilestoneStatuses(state);
  const hit = statuses.find((s) => s.def.id === milestoneId);
  if (!hit) return { ok: false, error: 'Koleksiyon hedefi bulunamadı.' };
  if (hit.claimed) return { ok: false, error: 'Bu ödül zaten alındı.' };
  if (!hit.ready) return { ok: false, error: 'Bu hedef henüz tamamlanmadı.' };
  const discovered = Array.from(getDiscoveredSpeciesSet(state));
  return {
    ok: true,
    rewardCash: hit.def.rewardCash,
    state: {
      ...state,
      balance: state.balance + hit.def.rewardCash,
      discoveredSpeciesIds: discovered,
      claimedCollectionIds: [...(state.claimedCollectionIds ?? []), milestoneId],
    },
  };
}

export function getClaimableRewardsCount(state: GameSaveData, nowMs = Date.now()): number {
  const daily = canClaimDailyReward(state, nowMs) ? 1 : 0;
  const missions = getMissionStatuses(state, nowMs).filter((m) => m.ready).length;
  const production = getPendingProductionIncome(state, nowMs) >= 10 ? 1 : 0;
  const collection = getCollectionMilestoneStatuses(state).filter((c) => c.ready).length;
  return daily + missions + production + collection;
}

// ============================================================================
// ============================================================================
// TRADE-UP (CS:GO style): Any 5 non-starter fish (White → Gold) -> 1 fish
// Value-based output with at least 60% floor, silent balance + loss pity,
// and strict cap excluding the most expensive apex fish.
// ============================================================================

export type TradeUpInputRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'gold';
export type TradeUpBand = 'low' | 'mid' | 'high';

const RARITY_ORDER_LIST: TradeUpInputRarity[] = ['common', 'rare', 'epic', 'legendary', 'gold'];

// Most expensive apex fish are never handed out via Trade-Up
const TRADE_UP_BLOCKED_APEX_IDS = new Set<string>([
  'ocean_god_leviathan_100m',
  'leviathan_shark',
  'orca_whale',
  'ocean_whale',
]);

export const TRADE_UP_COUNT = 5;
export const TRADE_UP_TIERS: Record<
  TradeUpInputRarity,
  { inputRarity: RarityId; outputRarity: RarityId; inputCount: number }
> = {
  common: { inputRarity: 'common', outputRarity: 'rare', inputCount: TRADE_UP_COUNT },
  rare: { inputRarity: 'rare', outputRarity: 'epic', inputCount: TRADE_UP_COUNT },
  epic: { inputRarity: 'epic', outputRarity: 'legendary', inputCount: TRADE_UP_COUNT },
  legendary: { inputRarity: 'legendary', outputRarity: 'gold', inputCount: TRADE_UP_COUNT },
  gold: { inputRarity: 'gold', outputRarity: 'gold', inputCount: TRADE_UP_COUNT },
};

function getNextRarity(r: RarityId): RarityId {
  const idx = RARITY_ORDER_LIST.indexOf(r as TradeUpInputRarity);
  if (idx < 0) return 'rare';
  return RARITY_ORDER_LIST[Math.min(RARITY_ORDER_LIST.length - 1, idx + 1)];
}

export function fileTradeUpPoolForRarity(outputRarity: RarityId): FishSpecies[] {
  const inCasePool = new Set<string>();
  for (const c of CASE_CATALOG) {
    for (const id of c.dropPool ?? []) inCasePool.add(id);
    if (c.ultraDropId) inCasePool.add(c.ultraDropId);
    for (const id of Object.keys(c.goldDropWeights ?? {})) inCasePool.add(id);
  }
  const notApex = (sp: FishSpecies) => !TRADE_UP_BLOCKED_APEX_IDS.has(sp.id);
  const fromCases = FISH_CATALOG.filter((sp) => sp.rarity === outputRarity && inCasePool.has(sp.id) && notApex(sp));
  const rawPool = fromCases.length > 0 ? fromCases : FISH_CATALOG.filter((sp) => sp.rarity === outputRarity && notApex(sp));
  const sorted = [...rawPool].sort((a, b) => a.sellPrice - b.sellPrice);
  // Always keep the single most expensive fish of gold tier out of Trade-Up drops
  if (outputRarity === 'gold' && sorted.length > 3) {
    return sorted.slice(0, -1);
  }
  return sorted;
}

function getTradeUpInternalState(state: GameSaveData): { loss: number; profit: number; streak: number } {
  const up = (state.upgrades ?? {}) as Record<string, unknown>;
  const loss = typeof up.__tuLoss === 'number' && Number.isFinite(up.__tuLoss) ? up.__tuLoss : 0;
  const profit = typeof up.__tuProfit === 'number' && Number.isFinite(up.__tuProfit) ? up.__tuProfit : 0;
  const streak = typeof up.__tuStreak === 'number' && Number.isFinite(up.__tuStreak) ? up.__tuStreak : 0;
  return {
    loss: Math.max(0, Math.min(20_000_000, Math.round(loss))),
    profit: Math.max(-2_000_000, Math.min(10_000_000, Math.round(profit))),
    streak: Math.max(0, Math.min(50, Math.floor(streak))),
  };
}

export function rollTradeUpMultiplier(
  rng: () => number = Math.random,
  internal?: { loss: number; profit: number; streak: number },
  inputTotal = 0
): { multiplier: number; band: TradeUpBand; isRecovery?: boolean } {
  const profit = internal?.profit ?? 0;
  const loss = internal?.loss ?? 0;
  const streak = internal?.streak ?? 0;

  // Silent pity: if player lost several times in a row or lost a lot, give a fair recovery win (never apex)
  const triggerRecovery =
    streak >= 4 || (inputTotal > 0 && loss >= inputTotal * 1.6);
  if (triggerRecovery) {
    return {
      multiplier: 1.15 + rng() * 0.35, // 1.15x – 1.50x
      band: 'mid',
      isRecovery: true,
    };
  }

  // Silent house balancing: when player is ahead on recent profit, tighten odds toward the 0.60x–0.85x floor
  const isHot = profit > 0;
  const lossChance = isHot ? 0.78 : 0.62;
  const midChance = isHot ? 0.96 : 0.89;
  const solidChance = isHot ? 0.995 : 0.98;

  const r = rng();
  if (r < lossChance) {
    // At least 60% floor (e.g. 500k -> >= 300k, 100k -> >= 60k)
    return { multiplier: 0.6 + rng() * 0.25, band: 'low' };
  }
  if (r < midChance) {
    return { multiplier: 0.95 + rng() * 0.3, band: 'mid' };
  }
  if (r < solidChance) {
    return { multiplier: 1.3 + rng() * 0.35, band: 'high' };
  }
  // Rare big hit (capped strictly away from the most expensive apex fish)
  return { multiplier: 1.7 + rng() * 0.3, band: 'high' };
}

export function getTradeUpValueRange(totalValue: number): { min: number; max: number } {
  const base = Math.max(0, Math.round(totalValue));
  return { min: Math.round(base * 0.6), max: Math.round(base * 2.0) };
}

export function getTradeUpEligibleFish(
  state: GameSaveData,
  inputRarity: TradeUpInputRarity | 'all' = 'all'
): OwnedFish[] {
  const all = [...state.fish, ...(state.storedFish ?? [])];
  return all.filter((f) => {
    if (f.source === 'starter') return false;
    if (inputRarity === 'all') return true;
    return getSpeciesById(f.speciesId).rarity === inputRarity;
  });
}

export type TradeUpOk = {
  ok: true;
  state: GameSaveData;
  consumed: OwnedFish[];
  fish: OwnedFish;
  species: FishSpecies;
  inputTotal: number;
  outputValue: number;
  multiplier: number;
  band: TradeUpBand;
  placement: FishPlacement;
  swappedOut?: OwnedFish;
};
export type TradeUpResult = TradeUpOk | { ok: false; error: string };

export function createTradeUp(
  state: GameSaveData,
  fishUids: string[],
  rng: () => number = Math.random
): TradeUpResult {
  if (!Array.isArray(fishUids) || fishUids.length !== TRADE_UP_COUNT) {
    return { ok: false, error: `Takas için tam ${TRADE_UP_COUNT} balık seçmelisin.` };
  }
  const uniqueUids = Array.from(new Set(fishUids));
  if (uniqueUids.length !== TRADE_UP_COUNT) {
    return { ok: false, error: 'Aynı balığı birden fazla kez seçemezsin.' };
  }

  const tank = state.fish;
  const stored = state.storedFish ?? [];
  const consumed: OwnedFish[] = [];
  for (const uid of uniqueUids) {
    const found = tank.find((f) => f.uid === uid) ?? stored.find((f) => f.uid === uid);
    if (!found) return { ok: false, error: 'Seçilen balıklardan biri artık sende değil.' };
    consumed.push(found);
  }

  if (consumed.some((f) => f.source === 'starter')) {
    return { ok: false, error: 'Ücretsiz başlangıç balıkları takasta kullanılamaz.' };
  }

  const inputTotal = consumed.reduce((sum, f) => sum + getFishSellValue(f), 0);
  if (inputTotal <= 0) {
    return { ok: false, error: 'Bu balıkların takas değeri yok.' };
  }

  const rarities = consumed.map((f) => getSpeciesById(f.speciesId).rarity);
  const uniqueRarities = new Set(rarities);
  let highestIdx = 0;
  for (const r of rarities) {
    const idx = RARITY_ORDER_LIST.indexOf(r as TradeUpInputRarity);
    if (idx > highestIdx) highestIdx = idx;
  }
  const highestInputRarity = RARITY_ORDER_LIST[highestIdx] ?? 'common';

  const internal = getTradeUpInternalState(state);
  const roll = rollTradeUpMultiplier(rng, internal, inputTotal);
  // Hard floor: always at least 60% of total input value (e.g. 500k -> min 300k)
  const outputValue = Math.max(5, Math.round(inputTotal * Math.max(0.6, roll.multiplier)));

  // Choose output rarity:
  // - 5 same-rarity fish step up 1 rarity tier (e.g. 5 white -> 1 blue, 5 blue -> 1 purple, etc.)
  // - Mixed inputs use highest input rarity (and bump +1 tier on mid/high hits when below gold)
  let outputRarity: RarityId =
    uniqueRarities.size === 1
      ? getNextRarity(highestInputRarity)
      : roll.band === 'high' || (roll.band === 'mid' && rng() < 0.45)
      ? getNextRarity(highestInputRarity)
      : highestInputRarity;

  // Never jump straight from pure common to gold — cap huge single-step jumps cleanly
  if (highestInputRarity === 'common' && outputRarity !== 'rare' && outputRarity !== 'epic') {
    outputRarity = 'rare';
  }

  let pool = fileTradeUpPoolForRarity(outputRarity);
  if (pool.length === 0) {
    pool = FISH_CATALOG.filter((sp) => !TRADE_UP_BLOCKED_APEX_IDS.has(sp.id));
  }
  if (pool.length === 0) {
    return { ok: false, error: 'Bu takas için uygun balık bulunamadı.' };
  }

  // Pick a species close in catalog value to the rolled outputValue (varied among top 4 closest)
  const byCloseness = [...pool].sort(
    (a, b) => Math.abs(a.sellPrice - outputValue) - Math.abs(b.sellPrice - outputValue)
  );
  const candidateCount = Math.min(byCloseness.length, Math.max(2, Math.min(5, Math.ceil(pool.length * 0.45))));
  const candidates = byCloseness.slice(0, candidateCount);
  const species = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];

  const baseFish = createFishInstance(species.id, 'trade', rng);
  const newFish: OwnedFish = {
    ...baseFish,
    tradeValue: outputValue,
  };

  // Update silent house-balance / loss-recovery state
  const delta = outputValue - inputTotal;
  let nextLoss = internal.loss;
  let nextProfit = internal.profit;
  let nextStreak = internal.streak;
  if (roll.isRecovery) {
    nextLoss = 0;
    nextStreak = 0;
    nextProfit = Math.max(0, Math.round(internal.profit * 0.5));
  } else if (delta < 0) {
    nextLoss = Math.min(20_000_000, internal.loss + Math.abs(delta));
    nextProfit = Math.max(-2_000_000, Math.round(internal.profit * 0.75) + delta);
    nextStreak = Math.min(50, internal.streak + 1);
  } else {
    nextLoss = Math.max(0, internal.loss - delta);
    nextProfit = Math.min(10_000_000, Math.round(internal.profit * 0.85) + delta);
    nextStreak = Math.max(0, internal.streak - 1);
  }

  const nextUpgrades = {
    ...(state.upgrades ?? {}),
    __tuLoss: Math.round(nextLoss),
    __tuProfit: Math.round(nextProfit),
    __tuStreak: Math.floor(nextStreak),
  } as GameSaveData['upgrades'];

  const consumedSet = new Set(uniqueUids);
  const remaining: GameSaveData = {
    ...state,
    upgrades: nextUpgrades,
    fish: tank.filter((f) => !consumedSet.has(f.uid)),
    storedFish: stored.filter((f) => !consumedSet.has(f.uid)),
  };
  const placed = placeFishWithAutoStorage(remaining, newFish);
  if (!placed.ok) {
    return { ok: false, error: placed.error };
  }
  return {
    ok: true,
    state: recordDiscoveredSpecies(placed.state, species.id),
    consumed,
    fish: newFish,
    species,
    inputTotal,
    outputValue,
    multiplier: roll.multiplier,
    band: roll.band,
    placement: placed.placement,
    swappedOut: placed.swappedOut,
  };
}

// ============================================================================
// RAID MODE (PvP aquarium attacks)
// ============================================================================

export const RAID_SQUAD_SIZE = 5;
export const RAID_MIN_TARGET_FISH_VALUE = 100_000;
export const RAID_DAILY_ATTACK_LIMIT = 5;
export const RAID_SAME_TARGET_COOLDOWN_MS = 0; // legacy export kept for compatibility
export const RAID_ONLINE_WINDOW_MS = 60 * 1000;
export const RAID_RICH_WEALTH_THRESHOLD = 800_000;
export const RAID_RICH_DAILY_ATTACK_LIMIT = RAID_DAILY_ATTACK_LIMIT;
export const RAID_RICH_COOLDOWN_MS = 0; // hourly cooldown completely removed per user request
export const RAID_EGG_LOOT_RATE = 0.5;
export const RAID_FISH_LOOT_RATE = 0.2;

export function getRaidDayKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getRaidDailyStatus(
  state: GameSaveData,
  nowMs = Date.now()
): { day: string; used: number; limit: number; remaining: number } {
  const day = getRaidDayKey(nowMs);
  const used = state.raidDailyDay === day ? Math.max(0, Math.floor(state.raidDailyCount ?? 0)) : 0;
  return {
    day,
    used,
    limit: RAID_DAILY_ATTACK_LIMIT,
    remaining: Math.max(0, RAID_DAILY_ATTACK_LIMIT - used),
  };
}

/**
 * Returns true if the target attacked ME more recently than my last attack on THEM.
 * Revenge attacks bypass the 5/day limit indefinitely (ping-pong allowed forever!).
 */
export function isRevengeRaidTarget(attackerState: GameSaveData, targetUid: string): boolean {
  if (!targetUid) return false;
  const incomingAt = attackerState.raidAttackers?.[targetUid] ?? 0;
  const myLastAttackAt = attackerState.raidTargets?.[targetUid] ?? 0;
  return incomingAt > 0 && incomingAt > myLastAttackAt;
}
const RAID_PREDATOR_RE =
  /piranha|swordfish|marlin|sailfish|lionfish|moray|eel|orca|megalodon|kraken|leviathan|viper|shark|hammerhead|barracuda/i;

export interface RaidTargetSnapshot {
  uid: string;
  displayName: string;
  onlineAt: number;
  fish: OwnedFish[];
  storedFish: OwnedFish[];
  eggs: TankEgg[];
  ownedDecorIds: string[];
  activeDecorIds: string[];
}

export function getOwnedFishTotalValue(fish: OwnedFish[], storedFish: OwnedFish[] = []): number {
  return [...fish, ...storedFish].reduce((sum, f) => sum + getFishSellValue(f), 0);
}

export function getPlayerWealth(state: GameSaveData): number {
  return Math.max(0, state.balance) + getOwnedFishTotalValue(state.fish, state.storedFish ?? []);
}

export function isTargetOnline(onlineAt: number | undefined | null, nowMs = Date.now()): boolean {
  if (typeof onlineAt !== 'number' || !Number.isFinite(onlineAt) || onlineAt <= 0) return false;
  return nowMs - onlineAt < RAID_ONLINE_WINDOW_MS;
}

export function isRaidAggressiveFish(fish: OwnedFish): boolean {
  const sp = getSpeciesById(fish.speciesId);
  return Boolean(sp.isShark) || RAID_PREDATOR_RE.test(sp.id);
}

/**
 * Battle power. Value (rarity/price) is the base: expensive fish resist well even if peaceful.
 * Predators get a bigger bonus. Gold fish resistance stays high because power scales with value.
 */
export function getRaidFishPower(fish: OwnedFish, side: 'attacker' | 'defender', _richAttacker = false): number {
  const value = Math.max(0, getFishSellValue(fish));
  const strength = Math.sqrt(value + 40) * Math.max(0.85, Math.min(1.6, fish.growth || 1));
  const aggressive = isRaidAggressiveFish(fish);
  const power =
    side === 'attacker'
      ? strength * (aggressive ? 1.55 : 0.85) + (aggressive ? 10 : 3)
      : strength * (aggressive ? 1.45 : 0.95) + (aggressive ? 8 : 3);
  return Math.max(1, Math.round(power * 10) / 10);
}

export function getRaidPowerSummary(
  attackerSquad: OwnedFish[],
  defenderFish: OwnedFish[]
): { attackerPower: number; defenderPower: number; winChancePct: number } {
  const attackerPower = Math.round(
    attackerSquad.reduce((sum, f) => sum + getRaidFishPower(f, 'attacker'), 0)
  );
  const defenderPower = Math.round(
    defenderFish.reduce((sum, f) => sum + getRaidFishPower(f, 'defender'), 0)
  );
  if (attackerPower <= 0 && defenderPower <= 0) return { attackerPower: 0, defenderPower: 0, winChancePct: 0 };
  if (attackerPower <= 0) return { attackerPower: 0, defenderPower, winChancePct: 0 };
  if (defenderPower <= 0) return { attackerPower, defenderPower: 0, winChancePct: 100 };
  const aW = Math.pow(attackerPower, 2.2);
  const dW = Math.pow(defenderPower, 2.2);
  return {
    attackerPower,
    defenderPower,
    winChancePct: Math.max(1, Math.min(99, Math.round((aW / (aW + dW)) * 100))),
  };
}

export function getAutoRaidSquad(
  attackerState: GameSaveData,
  defenderCount: number,
  _defenderAggressiveCount = defenderCount
): OwnedFish[] {
  const allAttackerFish = [...attackerState.fish, ...(attackerState.storedFish ?? [])];
  const aggressiveFish = allAttackerFish
    .filter(isRaidAggressiveFish)
    .sort((a, b) => getRaidFishPower(b, 'attacker') - getRaidFishPower(a, 'attacker'));
  const desiredCount = Math.min(aggressiveFish.length, Math.max(1, defenderCount));
  return aggressiveFish.slice(0, desiredCount);
}

export function getRaidSquadFish(state: GameSaveData): OwnedFish[] {
  const all = [...state.fish, ...(state.storedFish ?? [])];
  const out: OwnedFish[] = [];
  for (const uid of state.raidSquad ?? []) {
    const found = all.find((f) => f.uid === uid);
    if (found && !out.some((f) => f.uid === found.uid)) out.push(found);
    if (out.length >= RAID_SQUAD_SIZE) break;
  }
  return out;
}

export function toggleRaidSquadFish(
  state: GameSaveData,
  fishUid: string
): { ok: true; state: GameSaveData } | { ok: false; error: string } {
  const all = [...state.fish, ...(state.storedFish ?? [])];
  if (!all.some((f) => f.uid === fishUid)) {
    return { ok: false, error: 'Balık bulunamadı.' };
  }
  const prev = getRaidSquadFish(state).map((f) => f.uid);
  if (prev.includes(fishUid)) {
    return { ok: true, state: { ...state, raidSquad: prev.filter((uid) => uid !== fishUid) } };
  }
  if (prev.length >= RAID_SQUAD_SIZE) {
    return { ok: false, error: `Saldırı timine en fazla ${RAID_SQUAD_SIZE} balık seçebilirsin.` };
  }
  return { ok: true, state: { ...state, raidSquad: [...prev, fishUid] } };
}

export function getRaidBlockReason(
  attackerState: GameSaveData,
  target: Pick<RaidTargetSnapshot, 'uid' | 'onlineAt' | 'fish' | 'storedFish'>,
  nowMs = Date.now()
): string | null {
  const targetValue = getOwnedFishTotalValue(target.fish, target.storedFish ?? []);
  if (targetValue < RAID_MIN_TARGET_FISH_VALUE) {
    return `Toplam balık değeri ${formatShortPrice(RAID_MIN_TARGET_FISH_VALUE).replace('$', '')}$ altındaki oyunculara saldırılamaz.`;
  }
  if (isTargetOnline(target.onlineAt, nowMs)) {
    return 'Rakip şu an oyunda. Sadece çevrimdışı oyunculara saldırabilirsin.';
  }
  if (target.fish.length === 0) {
    return 'Rakibin akvaryumunda balık yok.';
  }
  // No hourly cooldown! Only 5 normal attacks per day — unlimited revenge if target attacked me!
  const isRevenge = isRevengeRaidTarget(attackerState, target.uid);
  if (!isRevenge) {
    const daily = getRaidDailyStatus(attackerState, nowMs);
    if (daily.remaining <= 0) {
      return `Günlük saldırı limitin doldu (${daily.used}/${daily.limit}). Yarın tekrar saldırabilir veya sana saldıranlara limitsiz karşı saldırı yapabilirsin.`;
    }
  }
  const availableAttackerFish = [...attackerState.fish, ...(attackerState.storedFish ?? [])];
  if (availableAttackerFish.length === 0) {
    return 'Saldırmak için en az 1 balığın olmalı.';
  }
  if (!availableAttackerFish.some(isRaidAggressiveFish)) {
    return 'Saldırmak için en az 1 saldırgan balığın (köpekbalığı, pirana, kılıç balığı vb.) olmalı.';
  }
  return null;
}

export interface RaidBattleEvent {
  kind: 'attackerKilledDefender' | 'defenderKilledAttacker';
  killerSpeciesId: string;
  victimSpeciesId: string;
  killerUid?: string;
  victimUid?: string;
}

export interface RaidBattleOutcome {
  attackerWon: boolean;
  events: RaidBattleEvent[];
  attackerAlive: OwnedFish[];
  attackerDead: OwnedFish[];
  defenderAlive: OwnedFish[];
  defenderDead: OwnedFish[];
}

export function simulateRaidBattle(
  attackerFish: OwnedFish[],
  defenderFish: OwnedFish[],
  richAttacker: boolean,
  rng: () => number = Math.random
): RaidBattleOutcome {
  const aAlive = attackerFish.map((f) => ({ f, power: getRaidFishPower(f, 'attacker', richAttacker) }));
  const dAlive = defenderFish.map((f) => ({ f, power: getRaidFishPower(f, 'defender', richAttacker) }));
  const events: RaidBattleEvent[] = [];
  const attackerDead: OwnedFish[] = [];
  const defenderDead: OwnedFish[] = [];

  while (aAlive.length > 0 && dAlive.length > 0) {
    const ai = Math.min(aAlive.length - 1, Math.floor(rng() * aAlive.length));
    const di = Math.min(dAlive.length - 1, Math.floor(rng() * dAlive.length));
    const a = aAlive[ai];
    const d = dAlive[di];
    const aW = Math.pow(a.power, 2.2);
    const dW = Math.pow(d.power, 2.2);
    const pA = aW / (aW + dW);
    if (rng() < pA) {
      events.push({
        kind: 'attackerKilledDefender',
        killerSpeciesId: a.f.speciesId,
        victimSpeciesId: d.f.speciesId,
        killerUid: a.f.uid,
        victimUid: d.f.uid,
      });
      defenderDead.push(d.f);
      dAlive.splice(di, 1);
    } else {
      events.push({
        kind: 'defenderKilledAttacker',
        killerSpeciesId: d.f.speciesId,
        victimSpeciesId: a.f.speciesId,
        killerUid: d.f.uid,
        victimUid: a.f.uid,
      });
      attackerDead.push(a.f);
      aAlive.splice(ai, 1);
    }
  }

  return {
    attackerWon: dAlive.length === 0 && aAlive.length > 0,
    events,
    attackerAlive: aAlive.map((x) => x.f),
    attackerDead,
    defenderAlive: dAlive.map((x) => x.f),
    defenderDead,
  };
}

function pickRandomItems<T>(list: T[], count: number, rng: () => number): T[] {
  const arr = [...list];
  const out: T[] = [];
  const n = Math.max(0, Math.min(arr.length, count));
  for (let i = 0; i < n; i++) {
    const idx = Math.min(arr.length - 1, Math.floor(rng() * arr.length));
    out.push(arr[idx]);
    arr.splice(idx, 1);
  }
  return out;
}

// Picks `count` items with probability proportional to their value*growth, so that
// expensive and grown fish are more likely to be looted than cheap/small ones.
function pickWeightedItems<T>(list: T[], count: number, weightFn: (item: T) => number, rng: () => number): T[] {
  const remaining = [...list];
  const out: T[] = [];
  const n = Math.max(0, Math.min(remaining.length, count));
  for (let i = 0; i < n; i++) {
    const weights = remaining.map((item) => Math.max(1, weightFn(item)));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    let idx = 0;
    for (let j = 0; j < weights.length; j++) {
      r -= weights[j];
      if (r <= 0) {
        idx = j;
        break;
      }
    }
    out.push(remaining[idx]);
    remaining.splice(idx, 1);
  }
  return out;
}

function raidFishLite(f: OwnedFish): RaidFishLite {
  return { uid: f.uid, speciesId: f.speciesId, growth: f.growth, value: getFishSellValue(f) };
}

export interface RaidResult {
  ok: true;
  targetUid: string;
  targetName: string;
  attackerWon: boolean;
  events: RaidBattleEvent[];
  attackerDead: Array<{ speciesId: string; value: number }>;
  attackerAliveCount: number;
  defenderDeadCount: number;
  defenderAliveCount: number;
  lootFish: Array<{ speciesId: string; value: number }>;
  eggsTaken: number;
  deadDefenderFish: RaidFishLite[];
  lootedDefenderFish: RaidFishLite[];
  lootedEggUids: string[];
  lootedDecorIds: string[];
  richAfter: boolean;
  cooldownUntil: number;
  report: RaidReport;
  newState: GameSaveData;
}

export type RaidExecution = RaidResult | { ok: false; error: string };

/**
 * Runs a full PvP raid: validates, simulates battle, moves loot to the attacker,
 * returns the new attacker state and the victim report.
 */
export function executeRaid(
  attackerState: GameSaveData,
  attackerUid: string,
  attackerName: string,
  target: RaidTargetSnapshot,
  nowMs = Date.now(),
  rng: () => number = Math.random
): RaidExecution {
  const defenderAggressiveCount = target.fish.filter(isRaidAggressiveFish).length;
  const squad = getAutoRaidSquad(attackerState, target.fish.length, defenderAggressiveCount);
  const block = getRaidBlockReason(attackerState, target, nowMs);
  if (block) return { ok: false, error: block };

  const richBefore = getPlayerWealth(attackerState) >= RAID_RICH_WEALTH_THRESHOLD;
  const outcome = simulateRaidBattle(squad, target.fish, richBefore, rng);
  const attackerDeadUids = new Set(outcome.attackerDead.map((f) => f.uid));

  // Loot: 2 of every 5 defeated fish (only if attacker won), 80% of uncollected tank eggs.
  const lootCandidates = outcome.defenderDead.filter((f) => getFishSellValue(f) > 0);
  const lootCount = outcome.attackerWon ? Math.round(lootCandidates.length * RAID_FISH_LOOT_RATE) : 0;
  const lootedDefender = pickWeightedItems(
    lootCandidates,
    lootCount,
    (f) => getFishSellValue(f) * Math.max(1, f.growth),
    rng
  );
  const tankEggs = outcome.attackerWon ? target.eggs.filter((e) => !e.collected) : [];
  const eggCount = outcome.attackerWon ? Math.round(tankEggs.length * RAID_EGG_LOOT_RATE) : 0;
  const lootedEggs = pickRandomItems(tankEggs, eggCount, rng);

  // Loot: active decor IDs shown on the target's aquarium screen (only if attacker won).
  const attackerOwnedDecor = new Set(attackerState.ownedDecorIds ?? []);
  const decorCandidates = outcome.attackerWon
    ? (target.activeDecorIds ?? []).filter((id) => {
        if (!id || attackerOwnedDecor.has(id)) return false;
        const def = getDecorById(id);
        return def.kind === 'mint_coral_rock' || /coral/i.test(def.id) || /coral/i.test(def.name);
      })
    : [];
  const decorLootCount = outcome.attackerWon
    ? decorCandidates.length <= 5
      ? decorCandidates.length
      : Math.round(decorCandidates.length * 0.5)
    : 0;
  const lootedDecorIds = pickRandomItems(decorCandidates, decorLootCount, rng);

  // Build new attacker state: remove dead fish, show fallen tank fish as floating carcasses, add looted fish/eggs.
  const attackerTankDeadCarcasses: TankCarcass[] = outcome.attackerDead.map((df) =>
    createCarcassInstance(df, 'fight', rng)
  );
  let nextState: GameSaveData = {
    ...attackerState,
    fish: attackerState.fish.filter((f) => !attackerDeadUids.has(f.uid)),
    storedFish: (attackerState.storedFish ?? []).filter((f) => !attackerDeadUids.has(f.uid)),
    carcasses: [...attackerState.carcasses, ...attackerTankDeadCarcasses].slice(-MAX_TANK_CARCASSES),
    totalFishDied: attackerState.totalFishDied + outcome.attackerDead.length,
  };

  const lootFishAdded: OwnedFish[] = [];
  for (const victimFish of lootedDefender) {
    const sp = getSpeciesById(victimFish.speciesId);
    const cloned: OwnedFish = {
      ...victimFish,
      uid: makeUid('fish', rng),
      source: 'raid',
      nickname: '',
      acquiredAt: nowMs,
      hunger: 80,
      hp: sp.maxHp,
      lastEggAt: nowMs,
    };
    const placed = placeFishWithAutoStorage(nextState, cloned);
    if (placed.ok) {
      nextState = placed.state;
      lootFishAdded.push(cloned);
    }
  }

  const lootEggsAdded: TankEgg[] = lootedEggs.map((e) => ({
    ...e,
    uid: makeUid('egg', rng),
    parentFishUid: '',
    collected: false,
    createdAt: e.createdAt || nowMs,
  }));
  if (lootEggsAdded.length > 0) {
    nextState = {
      ...nextState,
      eggs: [...nextState.eggs, ...lootEggsAdded].slice(-(MAX_COLLECTED_EGGS + MAX_TANK_EGGS)),
    };
  }

  if (lootedDecorIds.length > 0) {
    nextState = {
      ...nextState,
      ownedDecorIds: Array.from(new Set([...(nextState.ownedDecorIds ?? []), ...lootedDecorIds])),
      activeDecorIds: Array.from(new Set([...(nextState.activeDecorIds ?? []), ...lootedDecorIds])),
    };
  }

  // Track last attack timestamp per target (used for ping-pong revenge check)
  const prevTargets = attackerState.raidTargets ?? {};
  const nextTargets: Record<string, number> = {};
  for (const [k, v] of Object.entries(prevTargets)) {
    if (typeof v === 'number' && Number.isFinite(v)) nextTargets[k] = v;
  }
  nextTargets[target.uid] = nowMs;
  const targetKeys = Object.keys(nextTargets).slice(-100);
  const cappedTargets: Record<string, number> = {};
  for (const k of targetKeys) cappedTargets[k] = nextTargets[k];

  // Daily 5-attack counter — unlimited revenge attacks do NOT consume daily quota!
  const isRevenge = isRevengeRaidTarget(attackerState, target.uid);
  const daily = getRaidDailyStatus(attackerState, nowMs);
  const nextDailyCount = isRevenge ? daily.used : daily.used + 1;
  const cooldownUntil = 0;
  nextState = {
    ...nextState,
    raidTargets: cappedTargets,
    raidDailyDay: daily.day,
    raidDailyCount: nextDailyCount,
    raidCooldownUntil: 0,
    raidSquad: getRaidSquadFish(nextState).map((f) => f.uid),
  };

  const deadDefenderLite = outcome.defenderDead.map(raidFishLite);
  const lootedLites = lootedDefender.map(raidFishLite);
  const attackerDeadLite = outcome.attackerDead.map((f) => ({
    speciesId: f.speciesId,
    value: getFishSellValue(f),
  }));
  const attackerLootLite = lootFishAdded.map((f) => ({
    speciesId: f.speciesId,
    value: getFishSellValue(f),
  }));

  const report: RaidReport = {
    attackerUid,
    attackerName: attackerName || 'Kaptan',
    attackedAt: nowMs,
    attackerWon: outcome.attackerWon,
    deadFish: deadDefenderLite,
    lootedFish: lootedLites,
    lootedEggUids: lootedEggs.map((e) => e.uid),
    eggsTaken: lootEggsAdded.length,
    attackerDead: attackerDeadLite,
    attackerLoot: attackerLootLite,
    lootedDecorIds,
  };

  return {
    ok: true,
    targetUid: target.uid,
    targetName: target.displayName || 'Kaptan',
    attackerWon: outcome.attackerWon,
    events: outcome.events,
    attackerDead: attackerDeadLite,
    attackerAliveCount: outcome.attackerAlive.length,
    defenderDeadCount: outcome.defenderDead.length,
    defenderAliveCount: outcome.defenderAlive.length,
    lootFish: attackerLootLite,
    eggsTaken: lootEggsAdded.length,
    deadDefenderFish: deadDefenderLite,
    lootedDefenderFish: lootedLites,
    lootedEggUids: report.lootedEggUids,
    lootedDecorIds: report.lootedDecorIds,
    richAfter: false,
    cooldownUntil,
    report,
    newState: nextState,
  };
}

export function sanitizeRaidReport(raw: unknown): RaidReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const attackedAt = typeof o.attackedAt === 'number' && Number.isFinite(o.attackedAt) ? o.attackedAt : 0;
  if (attackedAt <= 0) return null;
  const lite = (v: unknown): RaidFishLite | null => {
    if (!v || typeof v !== 'object') return null;
    const r = v as Record<string, unknown>;
    if (typeof r.speciesId !== 'string' || !r.speciesId) return null;
    return {
      uid: typeof r.uid === 'string' ? r.uid : '',
      speciesId: r.speciesId,
      growth: typeof r.growth === 'number' && Number.isFinite(r.growth) ? r.growth : 1,
      value: typeof r.value === 'number' && Number.isFinite(r.value) ? Math.max(0, Math.round(r.value)) : 0,
    };
  };
  const liteList = (v: unknown): RaidFishLite[] =>
    Array.isArray(v)
      ? v.map(lite).filter((x): x is RaidFishLite => x !== null && Boolean(x.speciesId)).slice(0, 200)
      : [];
  const simpleList = (v: unknown): Array<{ speciesId: string; value: number }> =>
    Array.isArray(v)
      ? v
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .filter((x) => typeof x.speciesId === 'string')
          .map((x) => ({
            speciesId: String(x.speciesId),
            value: typeof x.value === 'number' && Number.isFinite(x.value) ? Math.max(0, Math.round(x.value)) : 0,
          }))
          .slice(0, 20)
      : [];
  return {
    attackerUid: typeof o.attackerUid === 'string' ? o.attackerUid.slice(0, 128) : '',
    attackerName: typeof o.attackerName === 'string' ? o.attackerName.slice(0, 40) : 'Kaptan',
    attackedAt,
    attackerWon: Boolean(o.attackerWon),
    deadFish: liteList(o.deadFish),
    lootedFish: liteList(o.lootedFish),
    lootedEggUids: Array.isArray(o.lootedEggUids)
      ? (o.lootedEggUids as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 200)
      : [],
    eggsTaken: typeof o.eggsTaken === 'number' && Number.isFinite(o.eggsTaken) ? Math.max(0, Math.floor(o.eggsTaken)) : 0,
    attackerDead: simpleList(o.attackerDead),
    attackerLoot: simpleList(o.attackerLoot),
    lootedDecorIds: Array.isArray(o.lootedDecorIds)
      ? (o.lootedDecorIds as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 200)
      : [],
  };
}

/** Applies an unread raid report to the victim's local state (dead fish -> carcasses, loot removed). */
export function applyIncomingRaidReport(state: GameSaveData, rawReport: unknown): GameSaveData {
  const report = sanitizeRaidReport(rawReport);
  if (!report) return state;
  if (report.attackedAt <= (state.lastRaidHandledAt ?? 0)) return state;
  if (report.attackerUid && state.profile?.id && report.attackerUid === state.profile.id) {
    return { ...state, lastRaidHandledAt: report.attackedAt };
  }
  const removedFishUids = new Set<string>();
  for (const f of report.deadFish) if (f.uid) removedFishUids.add(f.uid);
  for (const f of report.lootedFish) if (f.uid) removedFishUids.add(f.uid);
  const removedEggUids = new Set(report.lootedEggUids);
  const removedDecorIds = new Set(report.lootedDecorIds ?? []);

  const existingCarcassUids = new Set(state.carcasses.map((c) => c.uid));
  const carcasses: TankCarcass[] = report.deadFish
    .filter((df) => !df.uid || !existingCarcassUids.has(`raid_c_${report.attackedAt}_${df.uid}`))
    .map((df) => ({
      ...createCarcassInstance(
        { speciesId: df.speciesId, growth: df.growth, uid: df.uid } as OwnedFish,
        'fight'
      ),
      uid: df.uid ? `raid_c_${report.attackedAt}_${df.uid}` : makeUid('carcass'),
    }));

  const nextAttackers: Record<string, number> = { ...(state.raidAttackers ?? {}) };
  if (report.attackerUid && report.attackedAt > 0) {
    nextAttackers[report.attackerUid] = Math.max(nextAttackers[report.attackerUid] ?? 0, report.attackedAt);
  }
  return {
    ...state,
    fish: state.fish.filter((f) => !removedFishUids.has(f.uid)),
    storedFish: (state.storedFish ?? []).filter((f) => !removedFishUids.has(f.uid)),
    eggs: state.eggs.filter((e) => !removedEggUids.has(e.uid)),
    ownedDecorIds: (state.ownedDecorIds ?? []).filter((id) => !removedDecorIds.has(id)),
    activeDecorIds: (state.activeDecorIds ?? []).filter((id) => !removedDecorIds.has(id)),
    decorTransforms: state.decorTransforms
      ? Object.fromEntries(
          Object.entries(state.decorTransforms).filter(([id]) => !removedDecorIds.has(id))
        )
      : state.decorTransforms,
    carcasses: [...state.carcasses, ...carcasses].slice(-MAX_TANK_CARCASSES),
    raidSquad: (state.raidSquad ?? []).filter((uid) => !removedFishUids.has(uid)),
    raidAttackers: nextAttackers,
    totalFishDied: state.totalFishDied + report.deadFish.length,
    lastRaidHandledAt: report.attackedAt,
    pendingRaidReport: report,
  };
}

export function sanitizeSaveData(raw: unknown, fallbackProfile: PlayerProfile | null = null): GameSaveData {
  if (!raw || typeof raw !== 'object') return createInitialSaveState(fallbackProfile);
  const obj = raw as Record<string, unknown>;

  // Compact Telegram CloudStorage recovery support
  if (typeof obj.v === 'number' && !Array.isArray(obj.fish)) {
    const base = createInitialSaveState((obj.p as PlayerProfile) ?? fallbackProfile);
    return {
      ...base,
      balance: typeof obj.b === 'number' ? Math.max(0, Math.round(obj.b)) : base.balance,
      dayCount: typeof obj.d === 'number' ? Math.max(1, Math.floor(obj.d)) : base.dayCount,
      totalElapsedMs: typeof obj.e === 'number' ? Math.max(0, obj.e) : 0,
      lastTickAt: typeof obj.t === 'number' ? obj.t : Date.now(),
      selectedFoodId: typeof obj.sf === 'string' ? obj.sf : 'food_basic',
      foodInventory: (obj.fi as Record<string, number>) ?? base.foodInventory,
      ownedDecorIds: Array.isArray(obj.od) ? (obj.od as string[]) : base.ownedDecorIds,
      activeDecorIds: Array.isArray(obj.ad) ? (obj.ad as string[]) : base.activeDecorIds,
      decorTransforms:
        obj.dt && typeof obj.dt === 'object'
          ? (obj.dt as Record<string, { x: number; z: number; rotY: number }>)
          : base.decorTransforms,
      muted: Boolean(obj.m),
    };
  }

  const validSpecies = new Set(FISH_CATALOG.map((s) => s.id));
  const validFoods = new Set(FOOD_CATALOG.map((f) => f.id));
  const validDecors = new Set(DECOR_CATALOG.map((d) => d.id));

  const fish = Array.isArray(obj.fish)
    ? (obj.fish as OwnedFish[])
        .filter((f) => Boolean(f && typeof f.uid === 'string' && typeof f.speciesId === 'string'))
        .map((f) => {
          const speciesId = resolveSpeciesId(f.speciesId);
          return { ...f, speciesId };
        })
        .filter((f) => validSpecies.has(f.speciesId))
        .map((f) => {
          const sp = getSpeciesById(f.speciesId);
          return {
            ...f,
            growth:
              typeof f.growth === 'number' && Number.isFinite(f.growth)
                ? Math.max(MIN_FISH_GROWTH, Math.min(MAX_FISH_GROWTH, f.growth))
                : BABY_START_GROWTH,
            hunger:
              typeof f.hunger === 'number' && Number.isFinite(f.hunger)
                ? Math.max(0, Math.min(100, f.hunger))
                : 90,
            hp:
              typeof f.hp === 'number' && Number.isFinite(f.hp)
                ? Math.max(1, Math.min(sp.maxHp, f.hp))
                : sp.maxHp,
            lastEggAt:
              typeof f.lastEggAt === 'number' && Number.isFinite(f.lastEggAt)
                ? f.lastEggAt
                : Date.now(),
            tradeValue:
              typeof f.tradeValue === 'number' && Number.isFinite(f.tradeValue) && f.tradeValue > 0
                ? Math.round(f.tradeValue)
                : undefined,
          };
        })
        .slice(0, MAX_TANK_FISH)
    : [];

  const eggs = Array.isArray(obj.eggs)
    ? (obj.eggs as TankEgg[])
        .filter((e) => Boolean(e && typeof e.uid === 'string' && typeof e.speciesId === 'string'))
        .map((e) => ({ ...e, speciesId: resolveSpeciesId(e.speciesId) }))
        .filter((e) => validSpecies.has(e.speciesId))
        .slice(0, MAX_COLLECTED_EGGS + MAX_TANK_EGGS)
    : [];

  const carcasses = Array.isArray(obj.carcasses)
    ? (obj.carcasses as TankCarcass[])
        .filter((c) => Boolean(c && typeof c.uid === 'string' && typeof c.speciesId === 'string'))
        .map((c) => ({ ...c, speciesId: resolveSpeciesId(c.speciesId) }))
        .filter((c) => validSpecies.has(c.speciesId))
        .slice(0, MAX_TANK_CARCASSES)
    : [];

  const foodInventory: Record<string, number> = { food_basic: 6 };
  if (obj.foodInventory && typeof obj.foodInventory === 'object') {
    for (const [k, v] of Object.entries(obj.foodInventory as Record<string, unknown>)) {
      if (validFoods.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        foodInventory[k] = Math.max(0, Math.round(v));
      }
    }
  }

  const ownedDecorIds = Array.isArray(obj.ownedDecorIds)
    ? Array.from(new Set((obj.ownedDecorIds as string[]).filter((id) => validDecors.has(id))))
    : ['decor_chest'];
  const activeDecorIds = Array.isArray(obj.activeDecorIds)
    ? (obj.activeDecorIds as string[]).filter((id) => ownedDecorIds.includes(id))
    : ownedDecorIds.includes('decor_chest')
    ? ['decor_chest']
    : [];

  const rawProfile = obj.profile as PlayerProfile | null | undefined;
  const profile =
    rawProfile && typeof rawProfile.id === 'string' && typeof rawProfile.name === 'string'
      ? rawProfile
      : fallbackProfile;

  const selectedFoodId =
    typeof obj.selectedFoodId === 'string' && validFoods.has(obj.selectedFoodId)
      ? obj.selectedFoodId
      : 'food_basic';

  const fresh = createInitialSaveState(profile);
  const now = Date.now();

  const rawLang = obj.language;
  const language: 'tr' | 'az' | 'en' | null =
    rawLang === 'tr' || rawLang === 'az' || rawLang === 'en' ? rawLang : null;

  const rawLevel = typeof obj.tankLevel === 'number' && Number.isFinite(obj.tankLevel)
    ? Math.max(1, Math.min(TANK_UPGRADES.length, Math.floor(obj.tankLevel)))
    : 1;

  const rawStorageLevel = typeof obj.storageLevel === 'number' && Number.isFinite(obj.storageLevel)
    ? Math.max(1, Math.min(STORAGE_UPGRADES.length, Math.floor(obj.storageLevel)))
    : 1;

  const storedFish = Array.isArray(obj.storedFish)
    ? (obj.storedFish as OwnedFish[])
        .filter((f) => Boolean(f && typeof f.uid === 'string' && typeof f.speciesId === 'string'))
        .map((f) => ({ ...f, speciesId: resolveSpeciesId(f.speciesId) }))
        .filter((f) => validSpecies.has(f.speciesId))
        .map((f) => {
          const sp = getSpeciesById(f.speciesId);
          return {
            ...f,
            growth:
              typeof f.growth === 'number' && Number.isFinite(f.growth)
                ? Math.max(MIN_FISH_GROWTH, Math.min(MAX_FISH_GROWTH, f.growth))
                : BABY_START_GROWTH,
            hunger:
              typeof f.hunger === 'number' && Number.isFinite(f.hunger)
                ? Math.max(0, Math.min(100, f.hunger))
                : 90,
            hp:
              typeof f.hp === 'number' && Number.isFinite(f.hp)
                ? Math.max(1, Math.min(sp.maxHp, f.hp))
                : sp.maxHp,
            lastEggAt:
              typeof f.lastEggAt === 'number' && Number.isFinite(f.lastEggAt)
                ? f.lastEggAt
                : Date.now(),
            tradeValue:
              typeof f.tradeValue === 'number' && Number.isFinite(f.tradeValue) && f.tradeValue > 0
                ? Math.round(f.tradeValue)
                : undefined,
          };
        })
        .slice(0, MAX_STORED_FISH)
    : [];

  const decorTransforms: Record<string, { x: number; z: number; rotY: number }> = {};
  if (obj.decorTransforms && typeof obj.decorTransforms === 'object') {
    for (const [id, raw] of Object.entries(obj.decorTransforms as Record<string, unknown>)) {
      if (!validDecors.has(id) || !raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      if (typeof r.x === 'number' && typeof r.z === 'number' && Number.isFinite(r.x) && Number.isFinite(r.z)) {
        decorTransforms[id] = {
          x: Math.max(-74, Math.min(74, r.x)),
          z: Math.max(-12, Math.min(10, r.z)),
          rotY: typeof r.rotY === 'number' && Number.isFinite(r.rotY) ? r.rotY : 0,
        };
      }
    }
  }

  return {
    version: SAVE_VERSION,
    profile,
    language,
    tankLevel: rawLevel,
    storageLevel: rawStorageLevel,
    balance: typeof obj.balance === 'number' && Number.isFinite(obj.balance) ? Math.max(0, Math.round(obj.balance)) : fresh.balance,
    dayCount: typeof obj.dayCount === 'number' && Number.isFinite(obj.dayCount) ? Math.max(1, Math.floor(obj.dayCount)) : 1,
    totalElapsedMs: typeof obj.totalElapsedMs === 'number' && Number.isFinite(obj.totalElapsedMs) ? Math.max(0, obj.totalElapsedMs) : 0,
    lastTickAt: typeof obj.lastTickAt === 'number' && Number.isFinite(obj.lastTickAt) ? obj.lastTickAt : now,
    selectedFoodId,
    foodInventory,
    ownedDecorIds,
    activeDecorIds,
    decorTransforms,
    fish: Array.isArray(obj.fish) ? fish : fresh.fish,
    storedFish,
    eggs,
    carcasses,
    totalEggsSold: typeof obj.totalEggsSold === 'number' ? Math.max(0, Math.round(obj.totalEggsSold)) : 0,
    totalFishSold: typeof obj.totalFishSold === 'number' ? Math.max(0, Math.round(obj.totalFishSold)) : 0,
    totalCasesOpened: typeof obj.totalCasesOpened === 'number' ? Math.max(0, Math.round(obj.totalCasesOpened)) : 0,
    totalFishDied: typeof obj.totalFishDied === 'number' ? Math.max(0, Math.round(obj.totalFishDied)) : 0,
    totalPredatorKills: typeof obj.totalPredatorKills === 'number' ? Math.max(0, Math.round(obj.totalPredatorKills)) : 0,
    totalCarcassesCleaned: typeof obj.totalCarcassesCleaned === 'number' ? Math.max(0, Math.round(obj.totalCarcassesCleaned)) : 0,
    bestDropValue: typeof obj.bestDropValue === 'number' ? Math.max(0, Math.round(obj.bestDropValue)) : 0,
    muted: Boolean(obj.muted),
    lastWheelMultiplier:
      typeof obj.lastWheelMultiplier === 'number' && Number.isFinite(obj.lastWheelMultiplier)
        ? obj.lastWheelMultiplier
        : null,
    lastWheelSpinAt:
      typeof obj.lastWheelSpinAt === 'number' && Number.isFinite(obj.lastWheelSpinAt)
        ? Math.max(0, obj.lastWheelSpinAt)
        : 0,
    wheelWindowStartAt:
      typeof obj.wheelWindowStartAt === 'number' && Number.isFinite(obj.wheelWindowStartAt)
        ? Math.max(0, obj.wheelWindowStartAt)
        : 0,
    wheelSpinsUsedInWindow:
      typeof obj.wheelSpinsUsedInWindow === 'number' && Number.isFinite(obj.wheelSpinsUsedInWindow)
        ? Math.max(0, Math.floor(obj.wheelSpinsUsedInWindow))
        : 0,
    wheelFreeSpins:
      typeof obj.wheelFreeSpins === 'number' && Number.isFinite(obj.wheelFreeSpins)
        ? Math.max(0, Math.min(WHEEL_FREE_SPINS, Math.floor(obj.wheelFreeSpins)))
        : WHEEL_FREE_SPINS,
    wheelFreeSpinBet:
      typeof obj.wheelFreeSpinBet === 'number' && Number.isFinite(obj.wheelFreeSpinBet)
        ? Math.max(0, Math.round(obj.wheelFreeSpinBet))
        : 0,
    qualityMode:
      obj.qualityMode === 'low' || obj.qualityMode === 'high' || obj.qualityMode === 'auto'
        ? obj.qualityMode
        : 'auto',
    lastIncomeClaimAt:
      typeof obj.lastIncomeClaimAt === 'number' && Number.isFinite(obj.lastIncomeClaimAt)
        ? obj.lastIncomeClaimAt
        : now,
    lastUpkeepDay: typeof obj.lastUpkeepDay === 'string' ? obj.lastUpkeepDay : null,
    pendingWheelWin:
      obj.pendingWheelWin &&
      typeof obj.pendingWheelWin === 'object' &&
      typeof (obj.pendingWheelWin as Record<string, unknown>).ticketId === 'string' &&
      typeof (obj.pendingWheelWin as Record<string, unknown>).winAmount === 'number' &&
      (obj.pendingWheelWin as Record<string, unknown>).winAmount as number > 0
        ? {
            ticketId: String((obj.pendingWheelWin as Record<string, unknown>).ticketId),
            winAmount: Math.round(Number((obj.pendingWheelWin as Record<string, unknown>).winAmount)),
            bet: Math.max(0, Math.round(Number((obj.pendingWheelWin as Record<string, unknown>).bet ?? 0))),
            multiplier: Number((obj.pendingWheelWin as Record<string, unknown>).multiplier ?? 0),
          }
        : null,
    lastDailyRewardDay: typeof obj.lastDailyRewardDay === 'string' ? obj.lastDailyRewardDay : null,
    dailyRewardStreak:
      typeof obj.dailyRewardStreak === 'number' && Number.isFinite(obj.dailyRewardStreak)
        ? Math.max(0, Math.floor(obj.dailyRewardStreak))
        : 0,
    missionDay: typeof obj.missionDay === 'string' ? obj.missionDay : null,
    missionProgress:
      obj.missionProgress && typeof obj.missionProgress === 'object'
        ? (Object.fromEntries(
            Object.entries(obj.missionProgress as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
              .map(([k, v]) => [k, Math.max(0, Math.floor(v as number))])
          ) as Record<string, number>)
        : {},
    missionClaimed: Array.isArray(obj.missionClaimed)
      ? (obj.missionClaimed as unknown[]).filter((x): x is string => typeof x === 'string')
      : [],
    totalPearlsCollected:
      typeof obj.totalPearlsCollected === 'number' && Number.isFinite(obj.totalPearlsCollected)
        ? Math.max(0, Math.floor(obj.totalPearlsCollected))
        : 0,
    totalWheelSpins:
      typeof obj.totalWheelSpins === 'number' && Number.isFinite(obj.totalWheelSpins)
        ? Math.max(0, Math.floor(obj.totalWheelSpins))
        : 0,
    ownedThemeIds: (() => {
      const validThemes = new Set(TANK_THEMES.map((t) => t.id));
      const baseSet = new Set<string>(['ocean_blue']);
      if (Array.isArray(obj.ownedThemeIds)) {
        for (const id of obj.ownedThemeIds) {
          if (typeof id === 'string' && validThemes.has(id)) baseSet.add(id);
        }
      }
      return Array.from(baseSet);
    })(),
    activeThemeId: (() => {
      const validThemes = new Set(TANK_THEMES.map((t) => t.id));
      return typeof obj.activeThemeId === 'string' && validThemes.has(obj.activeThemeId)
        ? obj.activeThemeId
        : 'ocean_blue';
    })(),
    upgrades: (() => {
      const validIds = new Set(UPGRADE_TRACKS.map((u) => u.id));
      const clean: Partial<Record<UpgradeTrackId, number>> = {};
      if (obj.upgrades && typeof obj.upgrades === 'object') {
        for (const [k, v] of Object.entries(obj.upgrades as Record<string, unknown>)) {
          if (validIds.has(k as UpgradeTrackId) && typeof v === 'number' && Number.isFinite(v)) {
            const def = UPGRADE_TRACKS.find((u) => u.id === k);
            clean[k as UpgradeTrackId] = Math.max(0, Math.min(def?.maxLevel ?? 5, Math.floor(v)));
          } else if (k === '__seenAnnId' && typeof v === 'string' && v.trim().length > 0 && v.length <= 80) {
            (clean as Record<string, unknown>).__seenAnnId = v.trim();
          } else if ((k === '__fwLoss' || k === '__fwMiss' || k === '__fwCool' || k === '__lastTickAt' || k === '__tuLoss' || k === '__tuStreak') && typeof v === 'number' && Number.isFinite(v)) {
            (clean as Record<string, unknown>)[k] = Math.max(0, Math.round(v));
          } else if ((k === '__fwProfit' || k === '__tuProfit') && typeof v === 'number' && Number.isFinite(v)) {
            (clean as Record<string, unknown>)[k] = Math.max(-2000000, Math.min(10000000, Math.round(v)));
          }
        }
      }
      return clean;
    })(),
    friendUids: Array.isArray(obj.friendUids)
      ? Array.from(
          new Set(
            (obj.friendUids as unknown[]).filter(
              (x): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(x)
            )
          )
        ).slice(0, 1010)
      : [],
    friendSlotUpgrades:
      typeof obj.friendSlotUpgrades === 'number' && Number.isFinite(obj.friendSlotUpgrades)
        ? Math.max(0, Math.min(100, Math.floor(obj.friendSlotUpgrades)))
        : 0,
    lastStarterPackAt:
      typeof obj.lastStarterPackAt === 'number' && Number.isFinite(obj.lastStarterPackAt)
        ? Math.max(0, obj.lastStarterPackAt)
        : 0,
    productionLevels: (() => {
      const validUnits = new Set(PRODUCTION_UNITS.map((u) => u.id));
      const clean: Partial<Record<ProductionUnitId, number>> = {};
      if (obj.productionLevels && typeof obj.productionLevels === 'object') {
        for (const [k, v] of Object.entries(obj.productionLevels as Record<string, unknown>)) {
          if (validUnits.has(k as ProductionUnitId) && typeof v === 'number' && Number.isFinite(v)) {
            const def = PRODUCTION_UNITS.find((u) => u.id === k);
            clean[k as ProductionUnitId] = Math.max(0, Math.min(def?.maxLevel ?? 5, Math.floor(v)));
          }
        }
      }
      return clean;
    })(),
    productionLastClaimAt:
      typeof obj.productionLastClaimAt === 'number' && Number.isFinite(obj.productionLastClaimAt)
        ? Math.max(0, obj.productionLastClaimAt)
        : 0,
    discoveredSpeciesIds: (() => {
      const discovered = new Set<string>();
      if (Array.isArray(obj.discoveredSpeciesIds)) {
        for (const id of obj.discoveredSpeciesIds) {
          if (typeof id === 'string' && validSpecies.has(id)) discovered.add(id);
        }
      }
      for (const f of fish) discovered.add(f.speciesId);
      for (const f of storedFish) discovered.add(f.speciesId);
      return Array.from(discovered);
    })(),
    claimedCollectionIds: Array.isArray(obj.claimedCollectionIds)
      ? Array.from(
          new Set(
            (obj.claimedCollectionIds as unknown[]).filter(
              (x): x is string => typeof x === 'string' && COLLECTION_MILESTONES.some((m) => m.id === x)
            )
          )
        )
      : [],
    raidSquad: Array.isArray(obj.raidSquad)
      ? Array.from(
          new Set((obj.raidSquad as unknown[]).filter((x): x is string => typeof x === 'string'))
        ).slice(0, RAID_SQUAD_SIZE)
      : [],
    raidTargets: (() => {
      const out: Record<string, number> = {};
      if (obj.raidTargets && typeof obj.raidTargets === 'object') {
        for (const [k, v] of Object.entries(obj.raidTargets as Record<string, unknown>)) {
          if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
        }
      }
      return out;
    })(),
    raidAttackers: (() => {
      const out: Record<string, number> = {};
      if (obj.raidAttackers && typeof obj.raidAttackers === 'object') {
        for (const [k, v] of Object.entries(obj.raidAttackers as Record<string, unknown>)) {
          if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
        }
      }
      return out;
    })(),
    raidDailyDay: typeof obj.raidDailyDay === 'string' ? obj.raidDailyDay : undefined,
    raidDailyCount:
      typeof obj.raidDailyCount === 'number' && Number.isFinite(obj.raidDailyCount)
        ? Math.max(0, Math.floor(obj.raidDailyCount))
        : 0,
    raidCooldownUntil: 0,
    lastRaidHandledAt:
      typeof obj.lastRaidHandledAt === 'number' && Number.isFinite(obj.lastRaidHandledAt)
        ? Math.max(0, obj.lastRaidHandledAt)
        : 0,
    pendingRaidReport: sanitizeRaidReport(obj.pendingRaidReport),
  };
}

export function getCaseDropStats(caseId: string): { rarity: RarityId; percent: number }[] {
  const caseDef = getCaseById(caseId);
  const norm = normalizeOdds(caseDef.odds);
  return RARITY_ORDER.map((rarity) => ({
    rarity,
    percent: Number((norm[rarity] * 100).toFixed(1)),
  })).filter((row) => row.percent > 0);
}

export function getDefaultCase(): CaseDefinition {
  return CASE_CATALOG[0];
}
