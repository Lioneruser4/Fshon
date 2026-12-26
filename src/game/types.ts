export type RarityId = 'common' | 'rare' | 'epic' | 'legendary' | 'gold';

export type FishTemperament = 'peaceful' | 'shark';

export type GameScreenState = 'login' | 'title' | 'playing' | 'paused';

export type DockTab =
  | 'none'
  | 'shop'
  | 'foods'
  | 'decor'
  | 'cases'
  | 'wheel'
  | 'eggs'
  | 'inventory'
  | 'stats'
  | 'market'
  | 'trade'
  | 'leaderboard'
  | 'players';

export interface PlayerProfile {
  id: string;
  name: string;
  username?: string;
  telegramId?: string;
  telegramUsername?: string;
  hideTelegram?: boolean;
  source: 'telegram' | 'local';
  createdAt: number;
}

export interface RarityMeta {
  id: RarityId;
  label: string;
  csLabel: string;
  color: string;
  bgTint: string;
  borderTint: string;
  glowTint: string;
  order: number;
  starvationHours: number;
}

export interface FishSpecies {
  id: string;
  name: string;
  latinName: string;
  rarity: RarityId;
  temperament: FishTemperament;
  isShark: boolean;
  caseOnly?: boolean; // Exclusive to cases (NOT sold directly in shop!)
  exclusiveCaseId?: string; // Specific case that drops this fish
  buyPrice: number;
  sellPrice: number; // Base sell price at growth 1.0
  eggValue: number;
  starvationHours: number; // 24h for all fish (tank fish die if not fed within 24h)
  maxHp: number;
  attackDamage: number; // Only sharks deal damage
  eggIntervalSec: number;
  scale: number;
  swimSpeed: number;
  primaryColor: string;
  secondaryColor: string;
  emissiveColor?: string;
  modelFile: string; // relative path like 'models/fish/clownfish.glb' or 'procedural:orca'
  modelTint?: string;
  modelPattern?:
    | 'tiger'
    | 'mako'
    | 'gold_metallic'
    | 'obsidian_glow'
    | 'megalodon'
    | 'orca'
    | 'hammerhead'
    | 'leviathan'
    | 'discus_blue'
    | 'arowana_gold'
    | 'seahorse_gold'
    | 'jellyfish_moon'
    | 'eagle_ray'
    | 'flame_angel'
    | 'black_clown'
    | 'kohaku_koi'
    | 'ruby_betta'
    | 'regal_butterfly'
    | 'blue_marlin'
    | 'blacktip_shark'
    | 'chrome_mirror'
    | 'iridescent_pearl'
    | 'neon_aurora'
    | 'solar_phoenix'
    | 'celestial_diamond'
    | 'crimson_inferno'
    | 'cyber_abyss'
    | 'narwhal_ivory'
    | 'beluga_arctic'
    | 'electric_eel'
    | 'royal_nautilus'
    | 'crystal_jelly'
    | 'sakura_koi'
    | 'sapphire_marlin'
    | 'emerald_shark'
    | 'amethyst_betta'
    | 'obsidian_gold'
    | 'rose_gold'
    | 'sunset_coral'
    | 'cobalt_viper'
    | 'sovereign_king';
  modelForwardYaw?: number;
  description: string;
}

export interface FoodDefinition {
  id: string;
  name: string;
  rarity: RarityId;
  packPrice: number;
  packQty: number;
  hungerRestore: number;
  hpRestore: number;
  growthGain: number; // Adds to fish.growth up to MAX_FISH_GROWTH
  color: string;
  emissiveColor?: string;
  description: string;
}

export type DecorKind =
  | 'house_plain'
  | 'house_lit'
  | 'car_plain'
  | 'car_lit'
  | 'castle_lit'
  | 'lighthouse_lit'
  | 'streetlight_lit'
  | 'chest_lit'
  | 'boat_plain'
  | 'sail_ship'
  | 'viking_boat'
  | 'led_arch_lit'
  | 'pearl_lamp_lit'
  | 'volcano_lit'
  | 'bubble_wall_lit'
  | 'ferrari_black'
  | 'ferrari_gold'
  | 'modern_villa_lit'
  | 'temple_lit'
  | 'lantern_pagoda_lit'
  | 'crystal_fountain_lit'
  | 'mint_pirate_ship'
  | 'mint_treasure_chest'
  | 'mint_amethyst_crystal'
  | 'mint_alien_crystal'
  | 'mint_quartz_crystal'
  | 'mint_volcano'
  | 'mint_coral_rock'
  | 'mint_stone_arch'
  | 'mint_temple_statue'
  | 'mint_oil_lamp'
  | 'mint_starfish'
  | 'mint_abalone_shell';

export interface DecorTransform {
  x: number;
  z: number;
  rotY: number;
}

export interface DecorDefinition {
  id: string;
  name: string;
  rarity: RarityId;
  kind: DecorKind;
  isLit: boolean;
  price: number;
  defaultX: number; // -20..20
  defaultZ: number; // -7..4
  scale: number;
  accentColor: string;
  modelFile?: string;
  description: string;
}

export interface OwnedFish {
  uid: string;
  speciesId: string;
  nickname: string;
  acquiredAt: number;
  source: 'starter' | 'shop' | 'egg' | 'case' | 'trade' | 'raid';
  growth: number; // 0.85..2.10 (bigger fish sell for more!)
  hueShift: number;
  hunger: number; // 0..100
  hp: number; // 0..maxHp
  lastEggAt?: number; // timestamp of last laid egg (1 egg every 6 real hours = 2 per 12h)
  rolledSellPrice?: number; // random base value rolled inside species average range when dropped from a case
  tradeValue?: number; // exact sell value from a Trade-Up (overrides catalog price)
}

export interface RaidFishLite {
  uid: string;
  speciesId: string;
  growth: number;
  value: number;
}

/** Incoming raid report written to the victim's player document by the attacker. */
export interface RaidReport {
  attackerUid: string;
  attackerName: string;
  attackedAt: number; // ms timestamp
  attackerWon: boolean;
  deadFish: RaidFishLite[]; // defender fish that died in battle
  lootedFish: RaidFishLite[]; // defender fish taken as loot (subset of deadFish)
  lootedEggUids: string[]; // tank egg uids taken as loot
  eggsTaken: number;
  attackerDead: Array<{ speciesId: string; value: number }>;
  attackerLoot: Array<{ speciesId: string; value: number }>;
  lootedDecorIds: string[]; // decor IDs taken from the target's active aquarium screen
}

export interface TankEgg {
  uid: string;
  speciesId: string;
  parentFishUid: string;
  value: number;
  createdAt: number;
  x: number; // normalized 0.1..0.9 across tank width
  y: number; // normalized 0.25..0.78 across tank height
  z: number;
  collected: boolean;
}

export interface TankCarcass {
  uid: string;
  speciesId: string;
  cause: 'shark' | 'starvation' | 'fight';
  growth: number;
  x: number; // normalized 0.12..0.88
  y: number; // world Y offset 0..1
  createdAt: number;
}

export interface CaseOdds {
  common: number;
  rare: number;
  epic: number;
  legendary: number;
  gold: number;
}

export interface CaseDefinition {
  id: string;
  kind: 'fish' | 'food';
  name: string;
  subtitle: string;
  price: number;
  accentColor: string;
  accentDark: string;
  odds: CaseOdds;
  minValueRatio?: number; // Minimum item value guaranteed as fraction of case price (e.g. 0.5 = 50%)
  ultraDropId?: string; // Optional ultra-rare apex fish ID
  ultraDropChance?: number; // Exact probability 0..1 of winning ultraDropId
  goldDropWeights?: Record<string, number>; // Exact probability (0..1) per gold fish ID
  dropPool: string[];
}

export interface RouletteItem {
  key: string;
  itemId: string;
  kind: 'fish' | 'food';
  rarity: RarityId;
  grantQty?: number;
}

export interface CaseOpeningResult {
  caseId: string;
  kind: 'fish' | 'food';
  winnerItemId: string;
  winnerQty: number;
  strip: RouletteItem[];
  winnerIndex: number;
  rolledSellPrice?: number;
}

export interface TankUpgradeTier {
  level: number;
  name: Record<'tr' | 'az' | 'en', string>;
  price: number;
  maxFish: number;
  worldHalfWidth: number;
  maxY: number;
}

export interface StorageUpgradeTier {
  level: number;
  name: Record<'tr' | 'az' | 'en', string>;
  price: number;
  capacity: number;
}

export interface GameSaveData {
  version: number;
  profile: PlayerProfile | null;
  language: 'tr' | 'az' | 'en' | null;
  tankLevel: number;
  storageLevel?: number;
  balance: number;
  dayCount: number;
  totalElapsedMs: number;
  lastTickAt: number;
  selectedFoodId: string;
  foodInventory: Record<string, number>;
  ownedDecorIds: string[];
  activeDecorIds: string[];
  decorTransforms?: Record<string, DecorTransform>;
  fish: OwnedFish[];
  storedFish?: OwnedFish[];
  pendingFish?: OwnedFish[];
  eggs: TankEgg[];
  carcasses: TankCarcass[];
  totalEggsSold: number;
  totalFishSold: number;
  totalCasesOpened: number;
  totalFishDied: number;
  totalPredatorKills: number;
  totalCarcassesCleaned: number;
  bestDropValue: number;
  muted: boolean;
  lastWheelMultiplier?: number | null;
  lastWheelSpinAt?: number;
  wheelWindowStartAt?: number;
  wheelSpinsUsedInWindow?: number;
  wheelFreeSpins?: number;
  wheelFreeSpinBet?: number;
  qualityMode?: 'auto' | 'low' | 'high';
  lastIncomeClaimAt?: number;
  lastUpkeepDay?: string | null;
  // Raid mode
  raidSquad?: string[]; // persistent attacker squad fish uids (max 5)
  raidTargets?: Record<string, number>; // targetUid -> newest timestamp I attacked them
  raidAttackers?: Record<string, number>; // attackerUid -> newest timestamp they attacked me (unlimited revenge!)
  raidDailyDay?: string; // YYYY-MM-DD local calendar day for daily limit
  raidDailyCount?: number; // non-revenge attacks used today (max 5)
  raidCooldownUntil?: number; // legacy field (unused — hourly cooldown removed)
  lastRaidHandledAt?: number; // newest incoming report already applied
  pendingRaidReport?: RaidReport | null; // unread incoming attack banner
  pendingWheelWin?: { ticketId: string; winAmount: number; bet: number; multiplier: number } | null;
  lastDailyRewardDay?: string | null;
  dailyRewardStreak?: number;
  missionDay?: string | null;
  missionProgress?: Record<string, number>;
  missionClaimed?: string[];
  totalPearlsCollected?: number;
  totalWheelSpins?: number;
  ownedThemeIds?: string[];
  activeThemeId?: string;
  upgrades?: Partial<Record<UpgradeTrackId, number>>;
  friendUids?: string[];
  friendSlotUpgrades?: number;
  lastStarterPackAt?: number;
  productionLevels?: Partial<Record<ProductionUnitId, number>>;
  productionLastClaimAt?: number;
  discoveredSpeciesIds?: string[];
  claimedCollectionIds?: string[];
}

export type ProductionUnitId = 'pearl_oyster' | 'coral_farm' | 'golden_kelp' | 'abyss_lab';

export interface ProductionUnitDef {
  id: ProductionUnitId;
  name: Record<'tr' | 'az' | 'en', string>;
  desc: Record<'tr' | 'az' | 'en', string>;
  color: string;
  maxLevel: number;
  levelPrices: number[];
  hourlyIncomeByLevel: number[];
}

export interface CollectionMilestoneDef {
  id: string;
  kind: 'count' | 'rarity';
  targetCount?: number;
  rarity?: RarityId;
  rewardCash: number;
  label: Record<'tr' | 'az' | 'en', string>;
}

export type UpgradeTrackId =
  | 'filter'
  | 'eggBoost'
  | 'pearlBoost'
  | 'growthBoost'
  | 'autoFeed';

export interface UpgradeTrackDef {
  id: UpgradeTrackId;
  name: Record<'tr' | 'az' | 'en', string>;
  desc: Record<'tr' | 'az' | 'en', string>;
  color: string;
  maxLevel: number;
  levelPrices: number[];
  effectLabel: (level: number, lang: 'tr' | 'az' | 'en') => string;
}

export interface TankThemeDef {
  id: string;
  name: Record<'tr' | 'az' | 'en', string>;
  price: number;
  sceneBg: string;
  wallBg: string;
  swatch: string;
  accent: string;
}

export type FishPersonality = 'shy' | 'playful' | 'social' | 'lazy' | 'guardian' | 'hunter';

export type DailyMissionMetric = 'feed' | 'egg' | 'pearl' | 'wheel' | 'case' | 'clean';

export interface DailyMissionDef {
  id: string;
  metric: DailyMissionMetric;
  target: number;
  rewardCash: number;
  rewardFoodId?: string;
  rewardFoodQty?: number;
  label: Record<'tr' | 'az' | 'en', string>;
}

export interface DailyRewardTier {
  day: number;
  cash: number;
  freeSpins?: number;
  foodId?: string;
  foodQty?: number;
}

