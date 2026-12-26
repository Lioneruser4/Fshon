import { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  ArrowUpCircle,
  BarChart3,
  Box,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Disc3,
  Fish,
  Gamepad2,
  Gift,
  Home,
  Maximize2,
  Moon,
  Move,
  Palette,
  Pause,
  Shield,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Trophy,
  User,
  Users,
  Utensils,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CASE_CATALOG,
  CASE_ONLY_FISH_CATALOG,
  DECOR_CATALOG,
  FOOD_CATALOG,
  PERSONALITY_META,
  RARITIES,
  SHOP_FISH_CATALOG,
  STORAGE_UPGRADES,
  TANK_THEMES,
  TANK_UPGRADES,
  TEMPERAMENT_LABELS,
  UPGRADE_TRACKS,
  formatCoins,
  getDecorById,
  getFishPersonality,
  getFoodById,
  getSpeciesById,
  getStorageTier,
  getTankTier,
} from '../game/catalog';
import { LangCode, formatHoursLoc, getText, rarityLabel, temperamentLabel } from '../game/i18n';
import {
  formatDropChance,
  formatSpeciesPriceRange,
  getEggIntervalMsForSpecies,
  getFishSellValue,
  getSpeciesDropChanceAnyCase,
  getUpgradeLevel,
  getTradeUpValueRange,
  getUpgradeNextPrice,
  hasVariableCasePrice,
  isMarketOnlyFish,
  isMarketOnlySpecies,
  TRADE_UP_TIERS,
  type TradeUpResult,
} from '../game/rules';
import { DockTab, GameSaveData, OwnedFish, UpgradeTrackId } from '../game/types';
import { soundEngine } from '../game/audio';
import { CaseSvg, CoinSvg, DecorPreviewIcon, EggSvg, FishPreviewIcon } from './FishPreviewIcon';

interface HudAndDockProps {
  save: GameSaveData;
  lang: LangCode;
  activeTab: DockTab;
  dockHidden: boolean;
  feedMode: boolean;
  lightMode: 'day' | 'reef' | 'night';
  selectedFish: OwnedFish | null;
  pendingIncome: number;
  claimableRewardsCount: number;
  onClaimIncome: () => void;
  onOpenRewards: () => void;
  onSelectTab: (tab: DockTab) => void;
  onToggleFeedMode: () => void;
  onCycleLightMode: () => void;
  onOpenWheel: () => void;
  onRescueStarterFish: () => void;
  onUpgradeTank: () => void;
  onUpgradeStorage: () => void;
  onBuyUpgrade: (id: UpgradeTrackId) => void;
  onSelectTheme: (themeId: string) => void;
  onMoveToStorage: (fishUid: string) => void;
  onMoveFromStorage: (fishUid: string) => void;
  onSellStoredFish: (fishUid: string) => void;
  onClaimPendingFish: (fishUid: string) => void;
  onSellPendingFish: (fishUid: string) => void;
  onToggleDockHidden: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onSelectFood: (foodId: string) => void;
  onBuyFood: (foodId: string) => void;
  onBuyFish: (speciesId: string) => void;
  onSellFish: (fishUid: string) => void;
  onBuyDecor: (decorId: string) => void;
  onSellDecor: (decorId: string) => void;
  onToggleDecor: (decorId: string) => void;
  onMoveDecor: (decorId?: string) => void;
  onOpenCase: (caseId: string) => void;
  onTradeUp: (fishUids: string[]) => TradeUpResult;
  onSellEgg: (eggUid: string) => void;
  onSellAllEggs: () => void;
  onHatchEgg: (eggUid: string) => void;
  onDiscardCarcass: (carcassUid: string) => void;
  onCloseSelectedFish: () => void;
  onOpenMarket: () => void;
  onOpenLeaderboard: () => void;
  onOpenPlayers: () => void;
  onOpenMiniGame?: () => void;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  unreadNotificationsCount?: number;
}

function getHungerColor(hunger: number): string {
  if (hunger >= 60) return '#4ade80';
  if (hunger >= 30) return '#fbbf24';
  return '#f87171';
}

export function HudAndDock({
  save,
  lang,
  activeTab,
  dockHidden,
  feedMode,
  lightMode,
  selectedFish,
  pendingIncome,
  claimableRewardsCount,
  onClaimIncome,
  onOpenRewards,
  onSelectTab,
  onToggleFeedMode,
  onCycleLightMode,
  onOpenWheel,
  onRescueStarterFish,
  onUpgradeTank,
  onUpgradeStorage,
  onBuyUpgrade,
  onSelectTheme,
  onMoveToStorage,
  onMoveFromStorage,
  onSellStoredFish,
  onClaimPendingFish,
  onSellPendingFish,
  onToggleDockHidden,
  onToggleMute,
  onPause,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onSelectFood,
  onBuyFood,
  onBuyFish,
  onSellFish,
  onBuyDecor,
  onSellDecor,
  onToggleDecor,
  onMoveDecor,
  onOpenCase,
  onTradeUp,
  onSellEgg,
  onSellAllEggs,
  onHatchEgg,
  onDiscardCarcass,
  onCloseSelectedFish,
  onOpenMarket,
  onOpenLeaderboard,
  onOpenPlayers,
  onOpenMiniGame,
  isAdmin = false,
  onOpenAdmin,
  unreadNotificationsCount = 0,
}: HudAndDockProps) {
  const [inventoryView, setInventoryView] = useState<'tank' | 'storage'>('tank');
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [marketView, setMarketView] = useState<'fish' | 'foods'>('fish');
  const [tradeRarity, setTradeRarity] = useState<'rare' | 'epic'>('rare');
  const [tradeSelected, setTradeSelected] = useState<string[]>([]);
  const [tradeResult, setTradeResult] = useState<Extract<TradeUpResult, { ok: true }> | null>(null);
  const t = getText(lang);
  const tankTier = getTankTier(save.tankLevel);
  const nextTankTier = TANK_UPGRADES.find((tier) => tier.level === tankTier.level + 1) ?? null;
  const storageTier = getStorageTier(save.storageLevel ?? 1);
  const nextStorageTier = STORAGE_UPGRADES.find((tier) => tier.level === storageTier.level + 1) ?? null;
  const storedFishList = save.storedFish ?? [];
  const pendingFishList = save.pendingFish ?? [];
  const totalStoredFishValue = storedFishList.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const activeSpecies = selectedFish ? getSpeciesById(selectedFish.speciesId) : null;
  const activeFood = getFoodById(save.selectedFoodId);
  const activeFoodCount = save.foodInventory[activeFood.id] ?? 0;
  const totalEggValue = save.eggs.reduce((sum, e) => sum + e.value, 0);
  const hungryCount = save.fish.filter((f) => f.hunger < 35).length;
  const sortedFishByValue = [...save.fish]
    .map((f) => ({ fish: f, species: getSpeciesById(f.speciesId), value: getFishSellValue(f) }))
    .sort((a, b) => b.value - a.value);
  const totalFishValue = sortedFishByValue.reduce((sum, row) => sum + row.value, 0);
  const ownedDecors = save.ownedDecorIds.map((id) => getDecorById(id));
  const totalDecorValue = ownedDecors.reduce((sum, d) => sum + d.price, 0);
  const totalNetWorth = save.balance + totalFishValue + totalStoredFishValue + totalEggValue + totalDecorValue;
  const mostExpensive = sortedFishByValue[0] ?? null;
  const rarePlusCount = sortedFishByValue.filter((row) => row.species.rarity === 'gold' || row.species.rarity === 'legendary').length;
  const sharkCount = sortedFishByValue.filter((row) => row.species.isShark).length;
  const ownedThemeSet = new Set(save.ownedThemeIds ?? ['ocean_blue']);
  const tradePool = [...save.fish, ...storedFishList].filter((f) => {
    if (f.source === 'starter') return false;
    return getSpeciesById(f.speciesId).rarity === TRADE_UP_TIERS[tradeRarity].inputRarity;
  });
  const tradeSelectedValid = tradeSelected.filter((uid) => tradePool.some((f) => f.uid === uid));
  const tradeTotal = tradeSelectedValid.reduce((sum, uid) => {
    const found = tradePool.find((x) => x.uid === uid);
    return sum + (found ? getFishSellValue(found) : 0);
  }, 0);
  const tradeRange = getTradeUpValueRange(tradeTotal);

  return (
    <div className="hud-safe-shell fixed inset-0 z-10 pointer-events-none flex flex-col justify-between">
      {/* Top Compact Perimeter HUD */}
      <div className="shrink-0 w-full max-w-full flex flex-wrap items-start justify-between px-1 sm:px-3 pb-2 gap-1.5 sm:gap-2">
        <div
          className="pointer-events-auto max-w-full flex flex-wrap items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-2xl border border-sky-200/22"
          style={{
            background: 'linear-gradient(180deg, rgba(10, 40, 62, 0.94) 0%, rgba(5, 22, 36, 0.94) 100%)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.38), inset 0 1px 0 rgba(186,230,253,0.18)',
          }}
        >
          <div className="flex items-center gap-2">
            <CoinSvg className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <div className="leading-none">
              <div className="text-[9px] font-bold tracking-wider text-sky-200/75">{t.balance}</div>
              <div className="font-mono-num font-extrabold text-sm sm:text-base text-[#fde047]" data-testid="hud-balance">
                {formatCoins(save.balance)}
              </div>
            </div>
          </div>

          <div className="w-px h-7 bg-sky-200/18" />

          <div className="leading-none">
            <div className="text-[9px] font-bold tracking-wider text-sky-200/75">{t.fish}</div>
            <div className="font-mono-num font-extrabold text-sm sm:text-base text-white flex items-center gap-1" data-testid="hud-fish-count">
              <span>{save.fish.length}/{tankTier.maxFish}</span>
              {hungryCount > 0 && (
                <span className="text-[10px] font-bold text-[#fca5a5]">({hungryCount} {t.hungry})</span>
              )}
            </div>
          </div>

          <div className="w-px h-7 bg-sky-200/18 hidden sm:block" />

          <div className="hidden sm:flex items-center gap-1.5">
            <EggSvg color="#7dd3fc" className="w-4 h-4" />
            <div className="leading-none">
              <div className="text-[9px] font-bold tracking-wider text-sky-200/75">{t.eggs}</div>
              <div className="font-mono-num font-extrabold text-sm sm:text-base text-sky-200">
                {save.eggs.length}
              </div>
            </div>
          </div>

          {save.carcasses.length > 0 && (
            <>
              <div className="w-px h-7 bg-sky-200/18" />
              <div className="leading-none flex items-center gap-1 text-[#fca5a5] text-xs font-extrabold">
                <Trash2 className="w-3.5 h-3.5" />
                <span>{save.carcasses.length}</span>
              </div>
            </>
          )}

          {pendingIncome >= 5 && (
            <>
              <div className="w-px h-7 bg-sky-200/18" />
              <button
                type="button"
                onClick={onClaimIncome}
                className="px-2.5 py-1 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-[#042416] text-xs font-extrabold font-mono-num inline-flex items-center gap-1 cursor-pointer active:scale-[0.95] transition shadow-[0_0_12px_rgba(52,211,153,0.45)]"
                title={lang === 'en' ? 'Collect aquarium income' : lang === 'az' ? 'Akvarium gəlirini topla' : 'Akvaryum gelirini topla'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                +{formatCoins(pendingIncome)}
              </button>
            </>
          )}
        </div>

        {/* Top-Right Active Food Indicator + Rewards + Online Buttons + Audio + Menu */}
        <div className="pointer-events-auto max-w-full flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
          <button
            type="button"
            data-testid="hud-rewards-btn"
            onClick={() => {
              soundEngine.playTap();
              onOpenRewards();
            }}
            className="relative h-9 sm:h-10 px-2 sm:px-3 rounded-xl sm:rounded-2xl border text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap active:scale-[0.96] transition-transform"
            style={{
              background:
                claimableRewardsCount > 0
                  ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                  : 'linear-gradient(180deg, rgba(10, 40, 62, 0.94) 0%, rgba(5, 22, 36, 0.94) 100%)',
              borderColor: claimableRewardsCount > 0 ? '#fef08a' : 'rgba(253,224,71,0.45)',
              color: claimableRewardsCount > 0 ? '#041824' : '#fde047',
              boxShadow:
                claimableRewardsCount > 0
                  ? '0 0 18px rgba(245,183,39,0.52)'
                  : '0 8px 20px rgba(0,0,0,0.34)',
            }}
            title={lang === 'en' ? 'Daily Rewards & Missions' : lang === 'az' ? 'Gündəlik Mükafat və Tapşırıqlar' : 'Günlük Ödül & Görevler'}
          >
            <Gift className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{lang === 'en' ? 'Rewards' : lang === 'az' ? 'Mükafat' : 'Ödül'}</span>
            {claimableRewardsCount > 0 && (
              <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] font-mono-num font-extrabold flex items-center justify-center leading-none">
                {claimableRewardsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="hud-leaderboard-btn"
            onClick={() => {
              soundEngine.playTap();
              onOpenLeaderboard();
            }}
            className="h-9 sm:h-10 px-2 sm:px-3 rounded-xl sm:rounded-2xl border border-sky-300/35 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap bg-[#0b2a42] hover:bg-[#103857] text-sky-100 active:scale-[0.96] transition-transform"
            title={lang === 'en' ? 'Leaderboard' : lang === 'az' ? 'Liderlik Cədvəli' : 'Liderlik Tablosu'}
          >
            <Trophy className="w-4 h-4 shrink-0 text-amber-300" />
            <span className="hidden lg:inline">{lang === 'en' ? 'Ranks' : lang === 'az' ? 'Cədvəl' : 'Liderlik'}</span>
          </button>

          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              data-testid="hud-admin-btn"
              onClick={() => {
                soundEngine.playTap();
                onOpenAdmin();
              }}
              className="h-9 sm:h-10 px-2 sm:px-3 rounded-xl sm:rounded-2xl border border-amber-300/75 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 active:scale-[0.96] transition-transform"
              title="Admin Paneli (God Mode)"
            >
              <Shield className="w-4 h-4 shrink-0 text-amber-300" />
              <span className="hidden md:inline">Admin</span>
            </button>
          )}

          <button
            type="button"
            data-testid="hud-market-btn"
            onClick={() => {
              soundEngine.playTap();
              onOpenMarket();
            }}
            className="h-9 sm:h-10 px-2 sm:px-3 rounded-xl sm:rounded-2xl border border-amber-300/45 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap bg-[#0b2a42] hover:bg-[#103857] text-amber-200 active:scale-[0.96] transition-transform"
            title={lang === 'en' ? 'Online Market' : lang === 'az' ? 'Onlayn Bazar' : 'Online Pazar'}
          >
            <Tag className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{lang === 'en' ? 'Market' : lang === 'az' ? 'Bazar' : 'Pazar'}</span>
          </button>

          <button
            type="button"
            data-testid="hud-stats-btn"
            onClick={() => {
              soundEngine.playTap();
              onSelectTab(activeTab === 'stats' ? 'none' : 'stats');
            }}
            className={`h-9 sm:h-10 w-9 sm:w-10 rounded-xl sm:rounded-2xl border inline-flex items-center justify-center cursor-pointer active:scale-[0.96] transition-transform ${
              activeTab === 'stats'
                ? 'bg-teal-400/30 border-teal-300 text-teal-100'
                : 'bg-[#0b2a42] hover:bg-[#103857] border-teal-300/35 text-teal-200'
            }`}
            title={t.tabStats}
            aria-label={t.tabStats}
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            data-testid="hud-players-btn"
            onClick={() => {
              soundEngine.playTap();
              onOpenPlayers();
            }}
            className="relative h-9 sm:h-10 px-2 sm:px-3 rounded-xl sm:rounded-2xl border border-emerald-300/35 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap bg-[#0b2a42] hover:bg-[#103857] text-emerald-200 active:scale-[0.96] transition-transform"
            title={lang === 'en' ? 'Friends, Requests & Gifts' : lang === 'az' ? 'Dostlar, İstəklər və Hədiyyə' : 'Arkadaşlar, İstekler & Hediye'}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline">{lang === 'en' ? 'Friends' : lang === 'az' ? 'Dostlar' : 'Arkadaşlar'}</span>
            {unreadNotificationsCount > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-[#051828]"
                aria-label="unread"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              if (activeTab === 'shop' && marketView === 'foods') {
                onSelectTab('none');
              } else {
                setMarketView('foods');
                onSelectTab('shop');
              }
            }}
            className="h-9 sm:h-10 px-2 sm:px-3 rounded-xl sm:rounded-2xl border text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap active:scale-[0.96] transition-transform"
            style={{
              background: 'linear-gradient(180deg, rgba(10, 40, 62, 0.94) 0%, rgba(5, 22, 36, 0.94) 100%)',
              borderColor: RARITIES[activeFood.rarity].borderTint,
              color: '#f0f9ff',
              boxShadow: '0 8px 20px rgba(0,0,0,0.34), inset 0 1px 0 rgba(186,230,253,0.16)',
            }}
            title={lang === 'en' ? 'Tap water to drop this food' : lang === 'az' ? 'Ekrana toxunduqda bu yem atılır' : 'Ekrana dokunduğunda bu yem atılır'}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/25"
              style={{ backgroundColor: activeFood.color }}
            />
            <span className="hidden md:inline">{activeFood.name}</span>
            <span className="font-mono-num text-[#fde047]">x{activeFoodCount}</span>
          </button>

          {save.profile && (
            <div
              className="hidden xl:flex items-center gap-1.5 h-10 px-3 rounded-2xl border border-sky-200/22 text-xs font-bold text-sky-100"
              style={{
                background: 'linear-gradient(180deg, rgba(10, 40, 62, 0.94) 0%, rgba(5, 22, 36, 0.94) 100%)',
                boxShadow: '0 8px 20px rgba(0,0,0,0.34), inset 0 1px 0 rgba(186,230,253,0.14)',
              }}
            >
              <User className="w-3.5 h-3.5 text-[#38bdf8]" />
              <span className="max-w-[110px] truncate">{save.profile.name}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={save.muted ? 'Sesi aç' : 'Sesi kapat'}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center text-[#d2eefc] border border-sky-200/24 hover:border-[#38bdf8]/55 cursor-pointer active:scale-[0.95] transition-transform"
            style={{
              background: 'linear-gradient(180deg, rgba(10, 40, 62, 0.94) 0%, rgba(5, 22, 36, 0.94) 100%)',
              boxShadow: '0 8px 20px rgba(0,0,0,0.34), inset 0 1px 0 rgba(186,230,253,0.16)',
            }}
          >
            {save.muted ? <VolumeX className="w-[16px] h-[16px] text-[#fca5a5]" /> : <Volume2 className="w-[16px] h-[16px]" />}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              onPause();
            }}
            aria-label="Menü"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center text-[#fde047] border border-[#f5b727]/40 hover:border-[#fde047]/70 cursor-pointer active:scale-[0.95] transition-transform"
            style={{
              background: 'linear-gradient(180deg, rgba(24, 48, 70, 0.96) 0%, rgba(8, 24, 38, 0.96) 100%)',
              boxShadow: '0 8px 20px rgba(0,0,0,0.38), inset 0 1px 0 rgba(253,224,71,0.2)',
            }}
          >
            <Pause className="w-[16px] h-[16px]" />
          </button>
        </div>
      </div>

      {/* Selected Fish Card */}
      {selectedFish && activeSpecies && !dockHidden && activeTab === 'none' && (
        <div
          className="pointer-events-auto self-start ml-2 sm:ml-4 mb-auto mt-1 w-[min(18rem,calc(100vw-24px))] rounded-xl p-3 border"
          style={{
            backgroundColor: 'rgba(6, 26, 40, 0.94)',
            borderColor: RARITIES[activeSpecies.rarity].borderTint,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-semibold flex items-center gap-1.5">
                <span style={{ color: RARITIES[activeSpecies.rarity].color }}>
                  {rarityLabel(activeSpecies.rarity, lang)}
                </span>
                <span className="text-white/30">·</span>
                <span style={{ color: TEMPERAMENT_LABELS[activeSpecies.temperament].color }}>
                  {temperamentLabel(activeSpecies.temperament, lang)}
                </span>
              </div>
              <div className="font-display font-bold text-base text-white leading-tight mt-0.5">
                {activeSpecies.name}
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseSelectedFish}
              className="p-1 rounded text-sky-200/70 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-3 my-2">
            <div className="w-20 h-13 rounded-lg bg-[#082235]/80 flex items-center justify-center shrink-0">
              <FishPreviewIcon species={activeSpecies} className="w-20 h-13" />
            </div>
            <div className="text-[11px] text-sky-100/85 space-y-0.5 font-mono-num flex-1">
              <div>{t.size}: <span className="text-[#38bdf8] font-bold">{selectedFish.growth.toFixed(2)}x</span></div>
              <div>
                {t.value}:{' '}
                {isMarketOnlyFish(selectedFish) ? (
                  <span className="text-amber-300 font-semibold font-sans">
                    {lang === 'en' ? 'Online Market Only' : lang === 'az' ? 'Yalnız Onlayn Bazar' : 'Sadece Online Pazar'}
                  </span>
                ) : (
                  <span className="text-[#4ade80] font-semibold">{formatCoins(getFishSellValue(selectedFish))}</span>
                )}
              </div>
              <div>{t.hp}: {Math.round(selectedFish.hp)}/{activeSpecies.maxHp}</div>
              {(() => {
                const dropPct = getSpeciesDropChanceAnyCase(activeSpecies.id);
                if (dropPct <= 0) return null;
                return (
                  <div className="font-sans font-bold text-[11px] text-amber-300">
                    {lang === 'en' ? 'Drop chance' : lang === 'az' ? 'Çıxma ehtimalı' : 'Çıkma olasılığı'}:{' '}
                    {formatDropChance(dropPct)}
                  </div>
                );
              })()}
              {(() => {
                const pKey = getFishPersonality(activeSpecies);
                const pm = PERSONALITY_META[pKey];
                return (
                  <div className="font-sans font-bold text-[10px]" style={{ color: pm.color }}>
                    {lang === 'en' ? 'Trait' : lang === 'az' ? 'Xasiyyət' : 'Kişilik'}: {pm.label[lang]}
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="mb-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
              <span className="text-sky-200/80">{t.hunger}</span>
              <span className="font-mono-num" style={{ color: getHungerColor(selectedFish.hunger) }}>
                %{Math.round(selectedFish.hunger)}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${Math.max(2, Math.min(100, selectedFish.hunger))}%`,
                  backgroundColor: getHungerColor(selectedFish.hunger),
                }}
              />
            </div>
          </div>

          <div className="text-[10px] text-sky-200/80 mb-1.5 text-center">
            {lang === 'en'
              ? 'To feed, open the food bowl & drop pellets into the water.'
              : lang === 'az'
              ? 'Yedirtmək üçün yem qabını açıb suya yem at.'
              : 'Beslemek için sağdaki Yem Kabı ile suya yem at.'}
          </div>
          <div className="w-full py-1.5 px-2 rounded-lg text-[10px] font-semibold text-amber-200/90 bg-amber-950/40 border border-amber-400/25 text-center">
            {lang === 'en'
              ? 'To sell this fish, open the Aquarium menu below.'
              : lang === 'az'
              ? 'Satmaq üçün alt menyudan Akvarium bölməsini aç.'
              : 'Balığı satmak için alt menüden Akvaryum sekmesini aç.'}
          </div>
        </div>
      )}

      {/* Always-available Free 5 Starter Fish Rescue Banner when tank is completely empty */}
      {save.fish.length === 0 && activeTab === 'none' && (
        <div
          className="pointer-events-auto self-center my-auto max-w-sm rounded-2xl p-5 border border-[#4ade80]/55 text-center shadow-2xl reveal-pop"
          style={{ backgroundColor: 'rgba(6, 26, 40, 0.95)' }}
        >
          <Fish className="w-9 h-9 text-[#4ade80] mx-auto mb-2" />
          <div className="font-display font-extrabold text-lg text-white">{t.rescueTitle}</div>
          <p className="text-xs text-sky-200/80 mt-1 mb-4">{t.rescueDesc}</p>
          <button
            type="button"
            data-testid="rescue-fish-btn"
            onClick={onRescueStarterFish}
            className="w-full py-3 rounded-xl font-display font-bold text-sm text-[#041824] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer shadow-lg"
          >
            {t.rescueBtn}
          </button>
        </div>
      )}

      {/* Single Expandable Quick Controls Button (Light / Move / Feed / Zoom) lifted above bottom dock */}
      {activeTab === 'none' && (
        <div
          className={`fixed right-2.5 sm:right-4 z-10 pointer-events-auto flex flex-col items-end gap-2 ${
            dockHidden ? 'zoom-controls-dock-hidden' : 'zoom-controls-dock'
          }`}
        >
          {quickMenuOpen && (
            <div
              className="flex flex-col sm:flex-row items-center gap-1.5 p-1.5 rounded-2xl border border-sky-200/28 reveal-pop"
              style={{
                backgroundColor: 'rgba(6, 24, 38, 0.94)',
                boxShadow: '0 10px 26px rgba(0,0,0,0.48)',
              }}
            >
              <button
                type="button"
                onClick={onCycleLightMode}
                data-testid="light-mode-toggle-btn"
                aria-label={lang === 'en' ? 'Aquarium light' : lang === 'az' ? 'Akvarium işığı' : 'Akvaryum ışığı'}
                title={
                  lightMode === 'day'
                    ? lang === 'en' ? 'Light: Daylight' : lang === 'az' ? 'Akvarium İşığı: Gün işığı' : 'Akvaryum Işığı: Günışığı'
                    : lightMode === 'reef'
                    ? lang === 'en' ? 'Light: Reef Blue LED' : lang === 'az' ? 'Akvarium İşığı: Resif Mavi LED' : 'Akvaryum Işığı: Resif Mavisi LED'
                    : lang === 'en' ? 'Light: Night LED' : lang === 'az' ? 'Akvarium İşığı: Gecə LED' : 'Akvaryum Işığı: Gece LED'
                }
                className="w-10 h-10 rounded-xl flex items-center justify-center border active:scale-[0.94] transition-all cursor-pointer"
                style={{
                  background:
                    lightMode === 'reef'
                      ? 'linear-gradient(180deg, #38bdf8 0%, #4f46e5 100%)'
                      : lightMode === 'night'
                      ? 'linear-gradient(180deg, #1e293b 0%, #0f172a 100%)'
                      : 'linear-gradient(180deg, rgba(253,224,71,0.22) 0%, rgba(245,158,11,0.16) 100%)',
                  borderColor:
                    lightMode === 'reef'
                      ? '#7dd3fc'
                      : lightMode === 'night'
                      ? '#818cf8'
                      : 'rgba(253,224,71,0.55)',
                  color: lightMode === 'reef' ? '#ffffff' : lightMode === 'night' ? '#c7d2fe' : '#fde047',
                }}
              >
                {lightMode === 'day' ? (
                  <Sun className="w-[18px] h-[18px]" />
                ) : lightMode === 'reef' ? (
                  <Sparkles className="w-[18px] h-[18px]" />
                ) : (
                  <Moon className="w-[18px] h-[18px]" />
                )}
              </button>

              {save.activeDecorIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onMoveDecor(save.activeDecorIds[0])}
                  data-testid="quick-move-decor-btn"
                  aria-label={t.moveDecor}
                  title={t.moveDecor}
                  className="w-10 h-10 rounded-xl flex items-center justify-center border border-[#38bdf8]/55 text-[#7dd3fc] active:scale-[0.94] transition-all cursor-pointer"
                  style={{ backgroundColor: 'rgba(12, 52, 82, 0.92)' }}
                >
                  <Move className="w-[17px] h-[17px]" />
                </button>
              )}

              <button
                type="button"
                onClick={onToggleFeedMode}
                data-testid="feed-mode-toggle-btn"
                aria-label={feedMode ? 'Yem modunu kapat' : 'Yem modunu aç'}
                title={
                  feedMode
                    ? lang === 'en' ? 'Feed mode active' : lang === 'az' ? 'Yem rejimi açıqdır' : 'Yem modu açık — kapatmak için tekrar dokun'
                    : lang === 'en' ? 'Tap to feed' : lang === 'az' ? 'Yem atmaq üçün toxun' : 'Yem atmak için dokun'
                }
                className="w-10 h-10 rounded-xl flex items-center justify-center border active:scale-[0.94] transition-all cursor-pointer"
                style={{
                  background: feedMode
                    ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                    : 'rgba(14, 48, 72, 0.92)',
                  borderColor: feedMode ? '#fef08a' : 'rgba(253,224,71,0.45)',
                  color: feedMode ? '#041824' : '#fde047',
                  boxShadow: feedMode ? '0 0 16px rgba(245, 183, 39, 0.55)' : 'none',
                }}
              >
                <Utensils className="w-[17px] h-[17px]" />
              </button>

              <div className="w-6 h-px sm:w-px sm:h-6 bg-sky-200/20 my-0.5 sm:my-0 sm:mx-0.5" />

              <button
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  onZoomIn();
                }}
                aria-label={lang === 'en' ? 'Zoom in' : lang === 'az' ? 'Yaxınlaşdır' : 'Yakınlaştır'}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-sky-100 hover:bg-white/10 active:scale-[0.94] transition-transform cursor-pointer"
              >
                <ZoomIn className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  onZoomOut();
                }}
                aria-label={lang === 'en' ? 'Zoom out' : lang === 'az' ? 'Uzaqlaşdır' : 'Uzaklaştır'}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-sky-100 hover:bg-white/10 active:scale-[0.94] transition-transform cursor-pointer"
              >
                <ZoomOut className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  onResetZoom();
                }}
                aria-label={lang === 'en' ? 'Reset view' : lang === 'az' ? 'Bütün akvariumu göstər' : 'Tüm akvaryumu göster'}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-sky-100 hover:bg-white/10 active:scale-[0.94] transition-transform cursor-pointer"
              >
                <Maximize2 className="w-[16px] h-[16px]" />
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="quick-actions-toggle-btn"
            onClick={() => {
              soundEngine.playTap();
              setQuickMenuOpen((v) => !v);
            }}
            aria-expanded={quickMenuOpen}
            aria-label={lang === 'en' ? 'Controls menu' : lang === 'az' ? 'İdarəetmə menyusu' : 'Kontrol menüsü'}
            title={lang === 'en' ? 'Light, Feed & Camera' : lang === 'az' ? 'İşıq, Yem və Kamera' : 'Işık, Yem ve Kamera'}
            className="relative w-11 h-11 rounded-2xl flex items-center justify-center border active:scale-[0.93] transition-all cursor-pointer"
            style={{
              background: quickMenuOpen
                ? 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)'
                : feedMode
                ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                : 'linear-gradient(180deg, rgba(12, 48, 74, 0.94) 0%, rgba(5, 22, 36, 0.95) 100%)',
              borderColor: quickMenuOpen
                ? '#bae6fd'
                : feedMode
                ? '#fef08a'
                : 'rgba(125,211,252,0.42)',
              color: quickMenuOpen || feedMode ? '#041824' : '#e0f2fe',
              boxShadow: '0 8px 22px rgba(0,0,0,0.46)',
            }}
          >
            {quickMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <SlidersHorizontal className="w-5 h-5" />
            )}
            {feedMode && !quickMenuOpen && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#051828]" />
            )}
          </button>
        </div>
      )}

      {feedMode && activeTab === 'none' && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full text-xs font-extrabold text-[#041824] border border-[#fef08a] pointer-events-none whitespace-nowrap"
          style={{
            bottom: dockHidden
              ? 'max(72px, calc(env(safe-area-inset-bottom) + 64px))'
              : 'max(146px, calc(env(safe-area-inset-bottom) + 138px))',
            background: 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)',
            boxShadow: '0 8px 22px rgba(245, 183, 39, 0.45)',
          }}
        >
          {lang === 'en' ? 'Tap water to feed' : lang === 'az' ? 'Yemləmək üçün suya toxun' : 'Yemlemek için suya dokun'} · ({activeFood.name} x{activeFoodCount})
        </div>
      )}

      {/* Bottom Dock + Expandable Drawer */}
      <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-end px-1 sm:px-3 overflow-hidden">
        {!dockHidden && activeTab !== 'none' && (
          <div
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            className="pointer-events-auto mb-2.5 w-full max-w-[1060px] max-h-full min-h-0 rounded-3xl border border-sky-200/24 flex flex-col overflow-hidden"
            style={{
              background: 'linear-gradient(180deg, rgba(9, 34, 54, 0.97) 0%, rgba(4, 18, 30, 0.98) 100%)',
              boxShadow: '0 22px 58px rgba(2,10,18,0.74), inset 0 1px 0 rgba(186,230,253,0.18)',
            }}
          >
            <div
              className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-sky-200/12"
              style={{ background: 'linear-gradient(90deg, rgba(56,189,248,0.1) 0%, rgba(245,183,39,0.06) 100%)' }}
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#f5b727]/16 border border-[#f5b727]/35 flex items-center justify-center shrink-0">
                  {activeTab === 'shop' && (marketView === 'foods' ? <Utensils className="w-4 h-4 text-[#38bdf8]" /> : <ShoppingBag className="w-4 h-4 text-[#34d399]" />)}
                  {activeTab === 'trade' && <ArrowLeftRight className="w-4 h-4 text-[#fbbf24]" />}
                  {activeTab === 'decor' && <Home className="w-4 h-4 text-[#c084fc]" />}
                  {activeTab === 'cases' && <Box className="w-4 h-4 text-[#f87171]" />}
                  {activeTab === 'eggs' && <Sparkles className="w-4 h-4 text-[#22d3ee]" />}
                  {activeTab === 'inventory' && <Fish className="w-4 h-4 text-[#60a5fa]" />}
                  {activeTab === 'stats' && <BarChart3 className="w-4 h-4 text-[#2dd4bf]" />}
                </span>
                <h2 className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                  {activeTab === 'shop' && (marketView === 'foods' ? t.foodsTitle : `${t.shopTitle} (${SHOP_FISH_CATALOG.length})`)}
                  {activeTab === 'trade' && 'Takas'}
                  {activeTab === 'decor' && t.decorTitle}
                  {activeTab === 'cases' && t.casesTitle}
                  {activeTab === 'eggs' && `${t.eggsTitle} (${save.eggs.length})`}
                  {activeTab === 'inventory' && `${t.tankTitle} (${save.fish.length}/${tankTier.maxFish})`}
                  {activeTab === 'stats' && t.statsTitle}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeTab === 'eggs' && save.eggs.length > 0 && (
                  <button
                    type="button"
                    onClick={onSellAllEggs}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold text-[#062113] bg-[#4ade80] hover:bg-[#86efac] active:scale-[0.96] transition-transform cursor-pointer whitespace-nowrap"
                  >
                    {t.sellAll} ({formatCoins(totalEggValue)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    onSelectTab('none');
                  }}
                  aria-label={t.close}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-sky-100/85 hover:text-white bg-white/8 hover:bg-white/15 border border-white/10 active:scale-[0.94] transition-transform cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              data-testid="drawer-scroll-panel"
              className="flex-1 min-h-0 p-3.5 sm:p-4 overflow-y-auto overscroll-contain touch-pan-y drawer-scroll"
            >
              {/* MARKET SUB-TABS: Fish + Foods under one combined dock button */}
              {activeTab === 'shop' && (
                <div className="flex gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTap();
                      setMarketView('fish');
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer border transition-all"
                    style={{
                      backgroundColor: marketView === 'fish' ? '#f5b727' : 'rgba(255,255,255,0.08)',
                      borderColor: marketView === 'fish' ? '#fef08a' : 'rgba(186,230,253,0.25)',
                      color: marketView === 'fish' ? '#041824' : '#e0f2fe',
                    }}
                  >
                    {t.tabShop}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTap();
                      setMarketView('foods');
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer border transition-all"
                    style={{
                      backgroundColor: marketView === 'foods' ? '#f5b727' : 'rgba(255,255,255,0.08)',
                      borderColor: marketView === 'foods' ? '#fef08a' : 'rgba(186,230,253,0.25)',
                      color: marketView === 'foods' ? '#041824' : '#e0f2fe',
                    }}
                  >
                    {t.tabFoods}
                  </button>
                </div>
              )}

              {/* FISH SHOP TAB — Case-exclusive fish are NOT sold here! */}
              {activeTab === 'shop' && marketView === 'fish' && (
                <div className="space-y-3">
                  <div className="rounded-xl p-2.5 border border-[#f5b727]/40 bg-[#f5b727]/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#fde047] flex items-center gap-1.5">
                        <Box className="w-3.5 h-3.5" />
                        {t.caseOnlyBadge} ({CASE_ONLY_FISH_CATALOG.length})
                      </div>
                      <div className="text-[11px] text-sky-100/80">{t.shopCaseNote}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playTap();
                        onSelectTab('cases');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#041824] bg-[#f5b727] hover:bg-[#fbcc50] cursor-pointer whitespace-nowrap"
                    >
                      {t.tabCases} →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {SHOP_FISH_CATALOG.map((species) => {
                      const r = RARITIES[species.rarity];
                      const temp = TEMPERAMENT_LABELS[species.temperament];
                      const canAfford = save.balance >= species.buyPrice;
                      return (
                        <div
                          key={species.id}
                          className="rounded-xl p-2.5 border flex flex-col justify-between gap-2"
                          style={{ backgroundColor: 'rgba(11, 36, 54, 0.92)', borderColor: r.borderTint }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold flex flex-wrap items-center gap-x-1.5">
                                <span style={{ color: r.color }}>{rarityLabel(species.rarity, lang)}</span>
                                <span className="text-white/30">·</span>
                                <span style={{ color: temp.color }}>{temperamentLabel(species.temperament, lang)}</span>
                              </div>
                              <div className="font-display font-bold text-sm text-white truncate">
                                {species.name}
                              </div>
                              <div className="text-[10px] text-sky-200/65 line-clamp-1">
                                {species.description}
                              </div>
                            </div>
                            <FishPreviewIcon species={species} className="w-20 h-13 shrink-0" />
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-sky-100/80 font-mono-num">
                            {hasVariableCasePrice(species) ? (
                              <strong className="text-[#4ade80]">{formatSpeciesPriceRange(species, lang)}</strong>
                            ) : (
                              <span>{t.sell}: <strong className="text-[#4ade80]">{formatCoins(species.sellPrice)}</strong></span>
                            )}
                            <span className="text-white/30">·</span>
                            <span>{t.eggValue}: <strong className="text-sky-200">{formatCoins(species.eggValue)}</strong></span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onBuyFish(species.id)}
                            className="w-full py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-opacity"
                            style={{
                              backgroundColor: canAfford ? '#f5b727' : 'rgba(148, 163, 184, 0.25)',
                              color: canAfford ? '#041824' : '#cbd5e1',
                            }}
                          >
                            {t.buy} · {formatCoins(species.buyPrice)}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Case-Exclusive Ultra-Rare Fish Showcase (Shown in market, NOT purchasable!) */}
                  <div className="pt-2 space-y-2.5">
                    <div className="flex items-center justify-between border-t border-sky-200/15 pt-3">
                      <div className="text-xs font-display font-extrabold text-[#fde047] flex items-center gap-1.5">
                        <Box className="w-3.5 h-3.5" />
                        {lang === 'en'
                          ? `Case-Exclusive Fish (${CASE_ONLY_FISH_CATALOG.length})`
                          : lang === 'az'
                          ? `Yalnız Qutulardan Çıxan Xüsusi Balıqlar (${CASE_ONLY_FISH_CATALOG.length})`
                          : `Sadece Kasalardan Çıkan Özel Balıklar (${CASE_ONLY_FISH_CATALOG.length})`}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {CASE_ONLY_FISH_CATALOG.map((species) => {
                        const r = RARITIES[species.rarity];
                        const temp = TEMPERAMENT_LABELS[species.temperament];
                        const exCase = species.exclusiveCaseId
                          ? CASE_CATALOG.find((c) => c.id === species.exclusiveCaseId)
                          : null;
                        const labelText = exCase
                          ? lang === 'en'
                            ? `Only in ${exCase.name}`
                            : lang === 'az'
                            ? `Yalnız ${exCase.name}`
                            : `Sadece ${exCase.name}`
                          : lang === 'en'
                          ? 'Case Exclusive'
                          : lang === 'az'
                          ? 'Yalnız Qutuda'
                          : 'Sadece Kasada';
                        return (
                          <div
                            key={species.id}
                            className="rounded-xl p-2.5 border flex flex-col justify-between gap-2"
                            style={{
                              background: exCase
                                ? 'linear-gradient(160deg, rgba(66,46,6,0.52) 0%, rgba(11,36,54,0.95) 100%)'
                                : 'rgba(11, 36, 54, 0.88)',
                              borderColor: exCase ? '#facc15' : r.borderTint,
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold flex flex-wrap items-center gap-x-1.5">
                                  <span style={{ color: r.color }}>{rarityLabel(species.rarity, lang)}</span>
                                  <span className="text-white/30">·</span>
                                  <span style={{ color: temp.color }}>{temperamentLabel(species.temperament, lang)}</span>
                                </div>
                                <div className="font-display font-bold text-sm text-white truncate">
                                  {species.name}
                                </div>
                                <div className="text-[10px] text-sky-200/70 line-clamp-1">
                                  {species.description}
                                </div>
                              </div>
                              <FishPreviewIcon species={species} className="w-20 h-13 shrink-0" />
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-sky-100/80 font-mono-num">
                              {isMarketOnlySpecies(species.id, 'case') ? (
                                <span className="text-sky-200/80">
                                  {lang === 'en' ? 'Seller sets price' : lang === 'az' ? 'Qiyməti satıcı təyin edir' : 'Fiyatı satıcı belirler'}
                                </span>
                              ) : (
                                <>
                                  {hasVariableCasePrice(species) ? (
                                    <strong className="text-[#4ade80]">{formatSpeciesPriceRange(species, lang)}</strong>
                                  ) : (
                                    <span>{t.sell}: <strong className="text-[#4ade80]">{formatCoins(species.sellPrice)}</strong></span>
                                  )}
                                  <span className="text-white/30">·</span>
                                  <span>{t.eggValue}: <strong className="text-sky-200">{formatCoins(species.eggValue)}</strong></span>
                                </>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled
                              className="w-full py-1.5 rounded-lg text-[11px] font-bold border cursor-not-allowed truncate px-2"
                              style={{
                                backgroundColor: exCase ? 'rgba(250, 204, 21, 0.14)' : 'rgba(148, 163, 184, 0.15)',
                                borderColor: exCase ? 'rgba(250, 204, 21, 0.5)' : 'rgba(148, 163, 184, 0.3)',
                                color: exCase ? '#fde047' : '#cbd5e1',
                              }}
                            >
                              {labelText}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* FOODS TAB (inside combined Market) */}
              {activeTab === 'shop' && marketView === 'foods' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {FOOD_CATALOG.map((food) => {
                    const r = RARITIES[food.rarity];
                    const owned = save.foodInventory[food.id] ?? 0;
                    const selected = save.selectedFoodId === food.id;
                    const canAfford = save.balance >= food.packPrice;
                    return (
                      <div
                        key={food.id}
                        className="rounded-xl p-3 border flex flex-col justify-between gap-2.5"
                        style={{
                          backgroundColor: selected ? 'rgba(20, 56, 82, 0.96)' : 'rgba(11, 36, 54, 0.92)',
                          borderColor: selected ? '#f5b727' : r.borderTint,
                        }}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center"
                            style={{
                              background: `radial-gradient(circle at 35% 32%, #ffffffaa 0%, ${food.color} 55%, #09131c 100%)`,
                              boxShadow: `0 0 14px ${food.emissiveColor ?? food.color}77`,
                            }}
                          >
                            <Utensils className="w-4 h-4 text-white" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-semibold" style={{ color: r.color }}>
                              {r.label} · Stok: <span className="text-white font-mono-num">x{owned}</span>
                            </div>
                            <div className="font-display font-bold text-sm text-white truncate">{food.name}</div>
                            <div className="text-[10px] text-sky-200/70 line-clamp-1">{food.description}</div>
                          </div>
                        </div>

                        <div className="text-[10px] font-mono-num text-sky-100/85 flex items-center gap-2">
                          <span className="text-[#4ade80]">+{food.hungerRestore} {lang === 'en' ? 'Fullness' : lang === 'az' ? 'Toxluq' : 'Tokluk'}</span>
                          <span className="text-white/30">·</span>
                          <span className="text-[#fde047]">+{Math.round(food.growthGain * 100)}% {lang === 'en' ? 'Growth' : lang === 'az' ? 'Böyümə' : 'Büyüme'}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectFood(food.id)}
                            disabled={owned <= 0}
                            className="py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-40"
                            style={{
                              backgroundColor: selected ? '#38bdf8' : 'rgba(255,255,255,0.12)',
                              color: selected ? '#041824' : '#e2f4ff',
                            }}
                          >
                            {selected ? (lang === 'en' ? 'Selected' : lang === 'az' ? 'Seçilib' : 'Seçili') : (lang === 'en' ? 'Select' : 'Seç')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onBuyFood(food.id)}
                            className="py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                            style={{
                              backgroundColor: canAfford ? '#f5b727' : 'rgba(148,163,184,0.25)',
                              color: canAfford ? '#041824' : '#cbd5e1',
                            }}
                          >
                            +{food.packQty} · {formatCoins(food.packPrice)}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TRADE-UP TAB: 5 same-rarity fish -> 1 next-rarity fish */}
              {activeTab === 'trade' && (
                <div className="space-y-3">
                  <div className="rounded-xl p-2.5 border border-amber-300/35 bg-amber-400/10 text-[11px] text-sky-100/90">
                    {lang === 'en'
                      ? 'Trade 5 fish of the same rarity for 1 fish of the next rarity. Result value is based on the total value of the 5 fish: usually ~70-85%, sometimes 100-120%, very rarely 150%. Starter fish cannot be traded.'
                      : lang === 'az'
                      ? 'Eyni nadirlikdə 5 balığı növbəti nadirlikdə 1 balığa dəyiş. Nəticənin dəyəri 5 balığın ümumi dəyərinə görədir: adətən ~70-85%, bəzən 100-120%, çox nadir hallarda 150%. Başlanğıc balıqlar dəyişdirilə bilməz.'
                      : 'Aynı nadirlikte 5 balığı bir üst nadirlikte 1 balıkla değiştir. Sonucun değeri 5 balığın toplam değerine göre belirlenir: genelde ~%70-85, bazen %100-120, çok nadiren %150. Başlangıç balıkları takas edilemez.'}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(['rare', 'epic'] as const).map((tierId) => {
                      const tier = TRADE_UP_TIERS[tierId];
                      const active = tradeRarity === tierId;
                      return (
                        <button
                          key={tierId}
                          type="button"
                          data-testid={`trade-tier-${tierId}`}
                          onClick={() => {
                            soundEngine.playTap();
                            setTradeRarity(tierId);
                            setTradeSelected([]);
                            setTradeResult(null);
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer border transition-all"
                          style={{
                            backgroundColor: active ? '#f5b727' : 'rgba(255,255,255,0.08)',
                            borderColor: active ? '#fef08a' : 'rgba(186,230,253,0.25)',
                            color: active ? '#041824' : '#e0f2fe',
                          }}
                        >
                          {rarityLabel(tier.inputRarity, lang)} → {rarityLabel(tier.outputRarity, lang)}
                        </button>
                      );
                    })}
                  </div>

                  {tradeResult && (
                    <div className="rounded-xl p-3 border border-[#4ade80]/50 bg-[#052e1b]/70 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-[#86efac] uppercase tracking-wide">
                          {lang === 'en' ? 'Trade result' : lang === 'az' ? 'Dəyişmə nəticəsi' : 'Takas sonucu'}
                        </div>
                        <div className="font-display font-extrabold text-sm text-white truncate">
                          {tradeResult.species.name}{' '}
                          <span style={{ color: RARITIES[tradeResult.species.rarity].color }}>
                            ({rarityLabel(tradeResult.species.rarity, lang)})
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-num text-sky-100/85">
                          {lang === 'en' ? 'Value' : 'Değer'}:{' '}
                          <strong className="text-[#fde047]">{formatCoins(tradeResult.outputValue)}</strong>
                          {' · '}
                          {tradeResult.outputValue >= tradeResult.inputTotal ? '+' : ''}
                          {Math.round((tradeResult.outputValue / Math.max(1, tradeResult.inputTotal) - 1) * 100)}%
                          {tradeResult.placement === 'storage'
                            ? ` · ${lang === 'en' ? 'Stored' : lang === 'az' ? 'Anbara' : 'Depoya'} eklendi`
                            : ''}
                        </div>
                      </div>
                      <FishPreviewIcon species={tradeResult.species} className="w-20 h-13 shrink-0" />
                      <button
                        type="button"
                        onClick={() => setTradeResult(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#041824] bg-[#4ade80] cursor-pointer"
                      >
                        {lang === 'en' ? 'OK' : 'Tamam'}
                      </button>
                    </div>
                  )}

                  <div className="rounded-xl p-2.5 border border-sky-200/20 bg-[#0b273c]/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-sky-100">
                      {lang === 'en' ? 'Selected' : lang === 'az' ? 'Seçilib' : 'Seçili'}: {tradeSelectedValid.length}/5
                      {tradeTotal > 0 && (
                        <span className="ml-2 font-mono-num text-[#fde047]">
                          {lang === 'en' ? 'Total' : 'Toplam'}: {formatCoins(tradeTotal)}
                          <span className="text-sky-200/80">
                            {' · '}
                            {lang === 'en' ? 'Possible result' : 'Olası sonuç'}: {formatCoins(tradeRange.min)} – {formatCoins(tradeRange.max)}
                          </span>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="trade-submit-btn"
                      disabled={tradeSelectedValid.length !== 5}
                      onClick={() => {
                        const res = onTradeUp(tradeSelectedValid);
                        if (res.ok) {
                          setTradeSelected([]);
                          setTradeResult(res);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{
                        backgroundColor: tradeSelectedValid.length === 5 ? '#f5b727' : 'rgba(148,163,184,0.25)',
                        color: tradeSelectedValid.length === 5 ? '#041824' : '#cbd5e1',
                      }}
                    >
                      {lang === 'en' ? 'Trade (5 → 1)' : lang === 'az' ? 'Dəyiş (5 → 1)' : 'Takas Et (5 → 1)'}
                    </button>
                  </div>

                  {tradePool.length < 5 ? (
                    <div className="rounded-xl p-4 text-center text-xs text-sky-100/75 border border-sky-200/15 bg-[#0b273c]/60">
                      {lang === 'en'
                        ? `You need at least 5 ${rarityLabel(TRADE_UP_TIERS[tradeRarity].inputRarity, lang)} fish to trade.`
                        : lang === 'az'
                        ? `Dəyişmək üçün ən azı 5 ${rarityLabel(TRADE_UP_TIERS[tradeRarity].inputRarity, lang)} balıq lazımdır.`
                        : `Takas için en az 5 ${rarityLabel(TRADE_UP_TIERS[tradeRarity].inputRarity, lang)} balık gerekir.`}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {tradePool.map((fish) => {
                        const sp = getSpeciesById(fish.speciesId);
                        const r = RARITIES[sp.rarity];
                        const value = getFishSellValue(fish);
                        const selected = tradeSelectedValid.includes(fish.uid);
                        const inTank = save.fish.some((f) => f.uid === fish.uid);
                        const full = tradeSelectedValid.length >= 5 && !selected;
                        return (
                          <button
                            key={fish.uid}
                            type="button"
                            disabled={full}
                            onClick={() => {
                              soundEngine.playTap();
                              setTradeResult(null);
                              setTradeSelected((prev) => {
                                const validPrev = prev.filter((uid) => tradePool.some((f) => f.uid === uid));
                                if (validPrev.includes(fish.uid)) return validPrev.filter((uid) => uid !== fish.uid);
                                if (validPrev.length >= 5) return validPrev;
                                return [...validPrev, fish.uid];
                              });
                            }}
                            className="rounded-xl p-2.5 border flex items-center justify-between gap-2 text-left cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                            style={{
                              backgroundColor: selected ? 'rgba(34, 80, 60, 0.95)' : 'rgba(11, 36, 54, 0.92)',
                              borderColor: selected ? '#4ade80' : r.borderTint,
                              boxShadow: selected ? '0 0 0 2px #4ade80' : 'none',
                            }}
                          >
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold" style={{ color: r.color }}>
                                {rarityLabel(sp.rarity, lang)}
                              </div>
                              <div className="font-display font-bold text-sm text-white truncate">{sp.name}</div>
                              <div className="text-[11px] font-mono-num text-[#fde047]">
                                {formatCoins(value)}
                                <span className="text-sky-200/70">
                                  {' · '}
                                  {inTank
                                    ? lang === 'en'
                                      ? 'Tank'
                                      : lang === 'az'
                                      ? 'Akvarium'
                                      : 'Tank'
                                    : lang === 'en'
                                    ? 'Storage'
                                    : lang === 'az'
                                    ? 'Anbar'
                                    : 'Depo'}
                                </span>
                              </div>
                            </div>
                            <span
                              className="w-5 h-5 rounded-md shrink-0 flex items-center justify-center border text-[11px] font-bold"
                              style={{
                                borderColor: selected ? '#4ade80' : '#64748b',
                                backgroundColor: selected ? '#4ade80' : 'transparent',
                                color: '#041824',
                              }}
                            >
                              {selected ? '✓' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* DECORATIONS + TANK SIZE UPGRADE TAB (with Real 3D Preview Images!) */}
              {activeTab === 'decor' && (
                <div className="space-y-3">
                  {/* Paid Aquarium Size Upgrade Banner */}
                  <div
                    className="rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3"
                    style={{
                      background: 'linear-gradient(90deg, rgba(14, 52, 82, 0.96) 0%, rgba(9, 36, 56, 0.96) 100%)',
                      borderColor: '#38bdf8',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#38bdf8]/20 border border-[#38bdf8]/40 flex items-center justify-center shrink-0">
                        <ArrowUpCircle className="w-5 h-5 text-[#38bdf8]" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white">
                          {t.tankUpgradeTitle}: {tankTier.name[lang]} ({t.tankLevel} {tankTier.level}/{TANK_UPGRADES.length})
                        </div>
                        <div className="text-[11px] font-mono-num text-sky-200/80">
                          {t.capacity}: <strong className="text-[#4ade80]">{tankTier.maxFish}</strong>
                          {nextTankTier && (
                            <> → <strong className="text-[#fde047]">{nextTankTier.maxFish}</strong> ({nextTankTier.name[lang]})</>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {save.activeDecorIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onMoveDecor(save.activeDecorIds[0])}
                          className="px-3.5 py-2 rounded-xl text-xs font-display font-bold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 border border-[#38bdf8]/50 text-[#e0f2fe] bg-[#0ea5e9]/20 hover:bg-[#0ea5e9]/35"
                        >
                          <Move className="w-3.5 h-3.5 text-[#38bdf8]" />
                          {lang === 'en' ? 'Move Decor' : lang === 'az' ? 'Əşyaları Daşı' : 'Eşyaları Taşı'}
                        </button>
                      )}
                      {nextTankTier ? (
                        <button
                          type="button"
                          data-testid="upgrade-tank-btn"
                          onClick={onUpgradeTank}
                          className="px-4 py-2 rounded-xl text-xs font-display font-bold cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: save.balance >= nextTankTier.price ? '#38bdf8' : 'rgba(148,163,184,0.28)',
                            color: save.balance >= nextTankTier.price ? '#041824' : '#cbd5e1',
                          }}
                        >
                          {t.tankUpgradeBtn} · {formatCoins(nextTankTier.price)}
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#fde047] bg-[#f5b727]/15 border border-[#f5b727]/35">
                          {t.tankMax}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Storage (Depo) Capacity Upgrade Banner */}
                  <div
                    className="rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3"
                    style={{
                      background: 'linear-gradient(90deg, rgba(50, 26, 78, 0.92) 0%, rgba(24, 18, 48, 0.94) 100%)',
                      borderColor: '#a78bfa',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/45 flex items-center justify-center shrink-0">
                        <Archive className="w-5 h-5 text-violet-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white">
                          {lang === 'en' ? 'Fish Storage' : lang === 'az' ? 'Balıq Anbarı' : 'Balık Deposu'}: {storageTier.name[lang]} (Lv {storageTier.level}/{STORAGE_UPGRADES.length})
                        </div>
                        <div className="text-[11px] font-mono-num text-violet-200/85">
                          {storedFishList.length}/{storageTier.capacity}
                          {nextStorageTier && (
                            <> → <strong className="text-[#fde047]">{nextStorageTier.capacity}</strong> ({nextStorageTier.name[lang]})</>
                          )}
                        </div>
                      </div>
                    </div>
                    {nextStorageTier ? (
                      <button
                        type="button"
                        data-testid="upgrade-storage-btn"
                        onClick={onUpgradeStorage}
                        className="px-4 py-2 rounded-xl text-xs font-display font-bold cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: save.balance >= nextStorageTier.price ? '#a78bfa' : 'rgba(148,163,184,0.28)',
                          color: save.balance >= nextStorageTier.price ? '#0f0724' : '#cbd5e1',
                        }}
                      >
                        {lang === 'en' ? 'Expand Storage' : lang === 'az' ? 'Anbarı Böyüt' : 'Depoyu Büyüt'} · {formatCoins(nextStorageTier.price)}
                      </button>
                    ) : (
                      <span className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#fde047] bg-[#f5b727]/15 border border-[#f5b727]/35">
                        {t.tankMax}
                      </span>
                    )}
                  </div>

                  {/* Functional Equipment Upgrades */}
                  <div className="rounded-xl p-2.5 border border-emerald-400/30 bg-[#071f31]/85 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-display font-bold text-emerald-300">
                      <Zap className="w-3.5 h-3.5" />
                      {lang === 'en' ? 'Aquarium Upgrades' : lang === 'az' ? 'Akvarium Yüksəltmələri' : 'Akvaryum Yükseltmeleri'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {UPGRADE_TRACKS.map((track) => {
                        const lvl = getUpgradeLevel(save, track.id);
                        const nextPrice = getUpgradeNextPrice(save, track.id);
                        const canAfford = nextPrice !== null && save.balance >= nextPrice;
                        return (
                          <div
                            key={track.id}
                            className="rounded-lg p-2.5 border flex flex-col justify-between gap-2 bg-[#0a263a]/90"
                            style={{ borderColor: `${track.color}55` }}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <div className="font-display font-bold text-xs text-white truncate">{track.name[lang]}</div>
                                <span className="text-[10px] font-mono-num font-bold shrink-0" style={{ color: track.color }}>
                                  Lv {lvl}/{track.maxLevel}
                                </span>
                              </div>
                              <div className="text-[10px] text-sky-200/70 mt-0.5 leading-snug">{track.desc[lang]}</div>
                              <div className="mt-1 text-[10px] font-mono-num font-bold" style={{ color: track.color }}>
                                {track.effectLabel(lvl, lang)}
                              </div>
                              <div className="flex gap-1 mt-1.5">
                                {Array.from({ length: track.maxLevel }).map((_, i) => (
                                  <div
                                    key={i}
                                    className="h-1 flex-1 rounded-full"
                                    style={{ backgroundColor: i < lvl ? track.color : 'rgba(255,255,255,0.14)' }}
                                  />
                                ))}
                              </div>
                            </div>
                            {nextPrice !== null ? (
                              <button
                                type="button"
                                onClick={() => onBuyUpgrade(track.id)}
                                className="w-full py-1.5 rounded-lg text-[11px] font-bold cursor-pointer"
                                style={{
                                  backgroundColor: canAfford ? track.color : 'rgba(148,163,184,0.24)',
                                  color: canAfford ? '#041824' : '#cbd5e1',
                                }}
                              >
                                {lang === 'en' ? 'Upgrade' : lang === 'az' ? 'Yüksəlt' : 'Yükselt'} · {formatCoins(nextPrice)}
                              </button>
                            ) : (
                              <div className="w-full py-1 rounded-lg text-center text-[10px] font-bold text-[#fde047] bg-[#f5b727]/15 border border-[#f5b727]/35">
                                MAX
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Buyable Flat Solid Aquarium Backdrop Themes */}
                  <div className="rounded-xl p-2.5 border border-sky-300/25 bg-[#071f31]/85 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-display font-bold text-sky-200">
                      <Palette className="w-3.5 h-3.5 text-[#38bdf8]" />
                      {lang === 'en' ? 'Backdrop Themes' : lang === 'az' ? 'Arxa Fon Temaları' : 'Akvaryum Temaları'}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {TANK_THEMES.map((theme) => {
                        const owned = ownedThemeSet.has(theme.id) || theme.price === 0;
                        const active = (save.activeThemeId ?? 'ocean_blue') === theme.id;
                        const canAfford = save.balance >= theme.price;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => onSelectTheme(theme.id)}
                            className="rounded-lg p-2 border text-left flex flex-col gap-1.5 cursor-pointer transition-transform active:scale-[0.97]"
                            style={{
                              backgroundColor: 'rgba(10, 34, 52, 0.92)',
                              borderColor: active ? theme.accent : 'rgba(255,255,255,0.14)',
                            }}
                          >
                            <div
                              className="w-full h-5 rounded-md border border-white/15"
                              style={{ backgroundColor: theme.wallBg }}
                            />
                            <div className="font-display font-bold text-[11px] text-white truncate">{theme.name[lang]}</div>
                            <div
                              className="text-[10px] font-mono-num font-bold"
                              style={{
                                color: active ? '#4ade80' : owned ? '#bae6fd' : canAfford ? '#fde047' : '#94a3b8',
                              }}
                            >
                              {active
                                ? lang === 'en' ? 'Active' : lang === 'az' ? 'Aktiv' : 'Aktif'
                                : owned
                                ? lang === 'en' ? 'Equip' : lang === 'az' ? 'İstifadə et' : 'Kullan'
                                : formatCoins(theme.price)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {[...DECOR_CATALOG].sort((a, b) => a.price - b.price).map((d) => {
                      const r = RARITIES[d.rarity];
                      const owned = save.ownedDecorIds.includes(d.id);
                      const active = save.activeDecorIds.includes(d.id);
                      const canAfford = save.balance >= d.price;
                      return (
                        <div
                          key={d.id}
                          className="rounded-xl p-2.5 border flex flex-col justify-between gap-2"
                          style={{ backgroundColor: 'rgba(11, 36, 54, 0.92)', borderColor: r.borderTint }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                                <span style={{ color: r.color }}>{rarityLabel(d.rarity, lang)}</span>
                                <span className="text-white/30">·</span>
                                <span className={d.isLit ? 'text-[#fde047]' : 'text-sky-200/70'}>
                                  {d.isLit ? t.lit : t.plain}
                                </span>
                              </div>
                              <div className="font-display font-bold text-sm text-white mt-0.5 leading-snug">{d.name}</div>
                              <div className="text-[10px] text-sky-200/70 mt-0.5 line-clamp-2">{d.description}</div>
                            </div>
                            <div className="rounded-lg bg-[#082235]/85 p-0.5 border border-white/10 shrink-0">
                              <DecorPreviewIcon decor={d} className="w-20 h-14" />
                            </div>
                          </div>

                          {owned ? (
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onToggleDecor(d.id)}
                                  className="flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                                  style={{
                                    backgroundColor: active ? '#4ade80' : 'rgba(255,255,255,0.14)',
                                    color: active ? '#041824' : '#e2f4ff',
                                  }}
                                >
                                  {active ? t.ownedInTank : t.placeInTank}
                                </button>
                                {active && (
                                  <button
                                    type="button"
                                    onClick={() => onMoveDecor(d.id)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1 border border-[#38bdf8]/45 text-[#7dd3fc] bg-[#0ea5e9]/20 hover:bg-[#0ea5e9]/35 shrink-0"
                                  >
                                    <Move className="w-3.5 h-3.5" />
                                    {lang === 'en' ? 'Move' : lang === 'az' ? 'Daşı' : 'Taşı'}
                                  </button>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => onSellDecor(d.id)}
                                className="w-full py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border border-rose-400/45 text-rose-200 bg-rose-500/20 hover:bg-rose-500/35"
                              >
                                Sat · +{formatCoins(Math.max(10, Math.round(d.price * 0.5)))} (%50)
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onBuyDecor(d.id)}
                              className="w-full py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                              style={{
                                backgroundColor: canAfford ? '#f5b727' : 'rgba(148, 163, 184, 0.25)',
                                color: canAfford ? '#041824' : '#cbd5e1',
                              }}
                            >
                              {t.buy} · {formatCoins(d.price)}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CASES TAB (Fish Cases Only) */}
              {activeTab === 'cases' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[...CASE_CATALOG].filter((c) => c.kind === 'fish').sort((a, b) => a.price - b.price).map((caseDef) => {
                    const canAfford = save.balance >= caseDef.price;
                    return (
                      <div
                        key={caseDef.id}
                        className="rounded-xl p-3.5 border flex flex-col justify-between gap-2.5"
                        style={{
                          background: 'linear-gradient(180deg, rgba(12, 39, 58, 0.96) 0%, rgba(7, 25, 40, 0.96) 100%)',
                          borderColor: caseDef.accentColor,
                        }}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <CaseSvg accent={caseDef.accentColor} className="w-11 h-9" />
                            <div className="text-right">
                              <div className="text-[9px] text-sky-200/70">
                                {caseDef.kind === 'food' ? t.caseFoodTag : t.caseFishTag}
                              </div>
                              <div className="font-mono-num font-bold text-sm text-[#fde047]">
                                {formatCoins(caseDef.price)}
                              </div>
                            </div>
                          </div>
                          <div className="font-display font-bold text-sm text-white">{caseDef.name}</div>
                          <div className="text-[11px] text-sky-200/70">{caseDef.subtitle}</div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenCase(caseDef.id)}
                          className="w-full py-2 rounded-lg text-xs font-display font-bold cursor-pointer"
                          style={{
                            backgroundColor: canAfford ? caseDef.accentColor : 'rgba(148,163,184,0.28)',
                            color: canAfford ? '#041824' : '#cbd5e1',
                          }}
                        >
                          {t.openCase} · {formatCoins(caseDef.price)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* EGGS TAB */}
              {activeTab === 'eggs' && (
                save.eggs.length === 0 ? (
                  <div className="py-8 text-center text-sky-200/75 text-sm">
                    {lang === 'en'
                      ? 'No eggs yet. Fed fish lay eggs over time.'
                      : lang === 'az'
                      ? 'Hələ yumurta yoxdur. Balıqlar yemləndikcə vaxtla yumurta qoyur.'
                      : 'Henüz yumurta yok. Balıklar beslendikçe zamanla yumurta bırakır.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {save.eggs.map((egg) => {
                      const species = getSpeciesById(egg.speciesId);
                      const r = RARITIES[species.rarity];
                      return (
                        <div
                          key={egg.uid}
                          className="rounded-xl p-2.5 border flex flex-col gap-2"
                          style={{ backgroundColor: 'rgba(11, 36, 54, 0.92)', borderColor: r.borderTint }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <EggSvg color={species.primaryColor} className="w-8 h-8 shrink-0" />
                              <div className="min-w-0">
                                <div className="font-display font-bold text-sm text-white truncate">{species.name}</div>
                                <div className="text-[10px] font-mono-num" style={{ color: r.color }}>
                                  {r.label} · {formatCoins(egg.value)}
                                </div>
                              </div>
                            </div>
                            <FishPreviewIcon species={species} className="w-14 h-9 shrink-0" />
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => onHatchEgg(egg.uid)}
                              className="py-1.5 rounded-lg text-xs font-bold text-[#041824] bg-[#38bdf8] cursor-pointer"
                            >
                              Çatlat
                            </button>
                            <button
                              type="button"
                              onClick={() => onSellEgg(egg.uid)}
                              className="py-1.5 rounded-lg text-xs font-bold text-[#052113] bg-[#4ade80] cursor-pointer"
                            >
                              Sat ({formatCoins(egg.value)})
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* INVENTORY + STORAGE (DEPO) + CARCASSES + FREE RESCUE TAB */}
              {activeTab === 'inventory' && (
                <div className="space-y-3">
                  {/* Akvaryum / Depo sub-tabs */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInventoryView('tank')}
                      className="px-3.5 py-2 rounded-xl text-xs font-display font-bold cursor-pointer inline-flex items-center gap-1.5 border"
                      style={{
                        backgroundColor: inventoryView === 'tank' ? '#0ea5e9' : 'rgba(255,255,255,0.08)',
                        color: inventoryView === 'tank' ? '#041824' : '#e2f4ff',
                        borderColor: inventoryView === 'tank' ? '#7dd3fc' : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      <Fish className="w-3.5 h-3.5" />
                      {lang === 'en' ? 'Aquarium' : lang === 'az' ? 'Akvarium' : 'Akvaryum'} ({save.fish.length}/{tankTier.maxFish})
                    </button>
                    <button
                      type="button"
                      data-testid="storage-subtab-btn"
                      onClick={() => setInventoryView('storage')}
                      className="px-3.5 py-2 rounded-xl text-xs font-display font-bold cursor-pointer inline-flex items-center gap-1.5 border"
                      style={{
                        backgroundColor: inventoryView === 'storage' ? '#a78bfa' : 'rgba(255,255,255,0.08)',
                        color: inventoryView === 'storage' ? '#0f0724' : '#e2f4ff',
                        borderColor: inventoryView === 'storage' ? '#c4b5fd' : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      <Archive className="w-3.5 h-3.5" />
                      {lang === 'en' ? 'Storage' : lang === 'az' ? 'Anbar' : 'Depo'} ({storedFishList.length}/{storageTier.capacity})
                    </button>
                  </div>

                  {pendingFishList.length > 0 && (
                    <div
                      className="rounded-xl p-3 border space-y-2"
                      style={{
                        background: 'linear-gradient(90deg, rgba(120, 53, 15, 0.45) 0%, rgba(45, 24, 12, 0.72) 100%)',
                        borderColor: 'rgba(251, 191, 36, 0.55)',
                      }}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-display font-bold text-amber-200">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {lang === 'en'
                          ? `Held Fish (${pendingFishList.length}) — make space to claim`
                          : lang === 'az'
                          ? `Gözləmədəki Balıqlar (${pendingFishList.length}) — yer açıb götür və ya sat`
                          : `Bekletilen Balıklar (${pendingFishList.length}) — yer açınca al veya sat`}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {pendingFishList.map((pf) => {
                          const psp = getSpeciesById(pf.speciesId);
                          const pr = RARITIES[psp.rarity];
                          const pVal = getFishSellValue(pf);
                          const pMarketOnly = isMarketOnlyFish(pf);
                          return (
                            <div
                              key={pf.uid}
                              className="rounded-lg p-2 border bg-[#061826]/90 flex flex-col gap-2"
                              style={{ borderColor: pr.borderTint }}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-12 h-9 rounded bg-white/5 flex items-center justify-center shrink-0">
                                  <FishPreviewIcon species={psp} className="w-10 h-8" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-white truncate">{psp.name}</div>
                                  <div className="text-[10px] font-mono-num" style={{ color: pr.color }}>
                                    {pMarketOnly
                                      ? (lang === 'en' ? 'Market only' : 'Pazarda Sat')
                                      : formatCoins(pVal)}
                                  </div>
                                </div>
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onClaimPendingFish(pf.uid)}
                                  className="flex-1 py-1.5 rounded-lg text-[11px] font-bold bg-sky-400 hover:bg-sky-300 text-[#041824] cursor-pointer"
                                >
                                  {lang === 'en' ? 'Claim' : lang === 'az' ? 'Götür' : 'Al'}
                                </button>
                                {!pMarketOnly && (
                                  <button
                                    type="button"
                                    onClick={() => onSellPendingFish(pf.uid)}
                                    className="flex-1 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-400 hover:bg-emerald-300 text-[#041824] cursor-pointer"
                                  >
                                    {lang === 'en' ? 'Sell' : 'Sat'} ({formatCoins(pVal)})
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {inventoryView === 'storage' ? (
                    <div className="space-y-3">
                      <div
                        className="rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3"
                        style={{
                          background: 'linear-gradient(90deg, rgba(50, 26, 78, 0.92) 0%, rgba(24, 18, 48, 0.94) 100%)',
                          borderColor: '#a78bfa',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-white">
                            {storageTier.name[lang]} · {storedFishList.length}/{storageTier.capacity}
                          </div>
                          <div className="text-[11px] text-violet-200/85 mt-0.5">
                            {lang === 'en'
                              ? 'Stored fish never starve. When the aquarium is full, new fish go straight to storage.'
                              : lang === 'az'
                              ? 'Anbardakı balıqlar acmır. Akvarium dolu olsa yeni balıqlar avtomatik anbara düşür.'
                              : 'Depodaki balıklar acıkmaz. Akvaryum doluysa yeni balıklar otomatik depoya düşer.'}
                          </div>
                        </div>
                        {nextStorageTier ? (
                          <button
                            type="button"
                            onClick={onUpgradeStorage}
                            className="px-4 py-2 rounded-xl text-xs font-display font-bold cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor: save.balance >= nextStorageTier.price ? '#a78bfa' : 'rgba(148,163,184,0.28)',
                              color: save.balance >= nextStorageTier.price ? '#0f0724' : '#cbd5e1',
                            }}
                          >
                            {lang === 'en' ? 'Expand' : lang === 'az' ? 'Böyüt' : 'Depoyu Büyüt'} ({nextStorageTier.capacity}) · {formatCoins(nextStorageTier.price)}
                          </button>
                        ) : (
                          <span className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#fde047] bg-[#f5b727]/15 border border-[#f5b727]/35">
                            MAX
                          </span>
                        )}
                      </div>

                      {storedFishList.length === 0 ? (
                        <div className="py-8 text-center text-violet-200/75 text-sm">
                          {lang === 'en'
                            ? 'Storage is empty.'
                            : lang === 'az'
                            ? 'Anbar boşdur.'
                            : 'Depoda henüz balık yok.'}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {[...storedFishList]
                            .sort((a, b) => getFishSellValue(b) - getFishSellValue(a))
                            .map((fish) => {
                              const species = getSpeciesById(fish.speciesId);
                              const r = RARITIES[species.rarity];
                              const temp = TEMPERAMENT_LABELS[species.temperament];
                              const sellVal = getFishSellValue(fish);
                              return (
                                <div
                                  key={fish.uid}
                                  className="rounded-xl p-2.5 border flex flex-col gap-2"
                                  style={{ backgroundColor: 'rgba(28, 22, 52, 0.9)', borderColor: r.borderTint }}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <FishPreviewIcon species={species} className="w-16 h-11 shrink-0" />
                                    <div className="min-w-0 flex-1">
                                      <div className="font-display font-bold text-sm text-white truncate">{species.name}</div>
                                      <div className="text-[10px] font-mono-num flex items-center gap-1 flex-wrap">
                                        <span style={{ color: temp.color }}>{temp.label}</span>
                                        <span className="text-white/30">·</span>
                                        <span className="text-[#38bdf8]">{fish.growth.toFixed(2)}x</span>
                                        <span className="text-white/30">·</span>
                                        <span className={isMarketOnlyFish(fish) ? 'text-amber-300 font-semibold' : 'text-[#4ade80]'}>
                                          {isMarketOnlyFish(fish) ? (lang === 'en' ? 'Market Only' : lang === 'az' ? 'Bazar Məhsulu' : 'Pazar Ürünü') : formatCoins(sellVal)}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onMoveFromStorage(fish.uid)}
                                      className="py-1.5 rounded-lg text-[11px] font-bold text-[#041824] bg-[#38bdf8] hover:bg-[#7dd3fc] cursor-pointer"
                                    >
                                      {lang === 'en' ? 'To Tank' : lang === 'az' ? 'Akvariuma Al' : 'Akvaryuma Al'}
                                    </button>
                                    {isMarketOnlyFish(fish) ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onSelectTab('none');
                                          onOpenMarket();
                                        }}
                                        className="py-1.5 rounded-lg text-[11px] font-bold text-[#041824] bg-amber-400 hover:bg-amber-300 cursor-pointer"
                                      >
                                        {lang === 'en' ? 'Sell on Market' : lang === 'az' ? 'Bazarda Sat' : 'Pazarda Sat'}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => onSellStoredFish(fish.uid)}
                                        className="py-1.5 rounded-lg text-[11px] font-bold text-[#052113] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer"
                                      >
                                        {lang === 'en' ? 'Sell' : 'Sat'} ({formatCoins(sellVal)})
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {save.fish.length === 0 && (
                        <div className="rounded-xl p-4 border border-[#4ade80]/50 bg-[#14532d]/30 text-center">
                          <div className="font-display font-bold text-base text-white">{t.rescueTitle}</div>
                          <p className="text-xs text-sky-100/80 mt-1 mb-3">{t.rescueDesc}</p>
                          <button
                            type="button"
                            onClick={onRescueStarterFish}
                            className="px-5 py-2.5 rounded-xl text-xs font-display font-bold text-[#041824] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer"
                          >
                            {t.rescueBtn}
                          </button>
                        </div>
                      )}

                      {save.carcasses.length > 0 && (
                        <div className="rounded-xl p-2.5 border border-red-500/40 bg-red-950/35">
                          <div className="text-xs font-bold text-red-200 mb-2 flex items-center gap-1.5">
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.cleanupTitle} ({save.carcasses.length})
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {save.carcasses.map((c) => {
                              const sp = getSpeciesById(c.speciesId);
                              return (
                                <button
                                  key={c.uid}
                                  type="button"
                                  onClick={() => onDiscardCarcass(c.uid)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-red-100 bg-red-900/60 hover:bg-red-700/70 border border-red-400/35 inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  {sp.name} ({c.cause === 'shark' ? t.trashEaten : t.trashStarved}) · {t.discardTrash}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {save.fish.map((fish) => {
                          const species = getSpeciesById(fish.speciesId);
                          const r = RARITIES[species.rarity];
                          const temp = TEMPERAMENT_LABELS[species.temperament];
                          const sellVal = getFishSellValue(fish);
                          return (
                            <div
                              key={fish.uid}
                              className="rounded-xl p-2.5 border flex flex-col gap-1.5"
                              style={{ backgroundColor: 'rgba(11, 36, 54, 0.92)', borderColor: r.borderTint }}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <FishPreviewIcon species={species} className="w-16 h-11 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="font-display font-bold text-sm text-white truncate">{species.name}</div>
                                  <div className="text-[10px] font-mono-num flex items-center gap-1 flex-wrap">
                                    <span style={{ color: temp.color }}>{temp.label}</span>
                                    <span className="text-white/30">·</span>
                                    <span className="text-[#38bdf8]">{fish.growth.toFixed(2)}x</span>
                                    <span className="text-white/30">·</span>
                                    <span className={isMarketOnlyFish(fish) ? 'text-amber-300 font-semibold' : 'text-[#4ade80]'}>
                                      {isMarketOnlyFish(fish) ? (lang === 'en' ? 'Market Only' : lang === 'az' ? 'Bazar Məhsulu' : 'Pazar Ürünü') : formatCoins(sellVal)}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                                  <div
                                    className="h-full"
                                    style={{
                                      width: `${Math.max(2, Math.min(100, fish.hunger))}%`,
                                      backgroundColor: getHungerColor(fish.hunger),
                                    }}
                                  />
                                </div>
                                <span
                                  className="text-[10px] font-mono-num font-semibold w-9 text-right"
                                  style={{ color: getHungerColor(fish.hunger) }}
                                >
                                  %{Math.round(fish.hunger)}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onMoveToStorage(fish.uid)}
                                  className="py-1.5 rounded-lg text-[11px] font-bold text-violet-100 bg-violet-600/45 hover:bg-violet-500/60 border border-violet-400/40 cursor-pointer"
                                >
                                  {lang === 'en' ? 'Store' : lang === 'az' ? 'Anbara' : 'Depoya Al'}
                                </button>
                                {isMarketOnlyFish(fish) ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectTab('none');
                                      onOpenMarket();
                                    }}
                                    className="py-1.5 rounded-lg text-[11px] font-bold text-[#041824] bg-amber-400 hover:bg-amber-300 cursor-pointer"
                                  >
                                    {lang === 'en' ? 'Sell on Market' : lang === 'az' ? 'Bazarda Sat' : 'Pazarda Sat'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onSellFish(fish.uid)}
                                    className="py-1.5 rounded-lg text-[11px] font-bold text-[#052113] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer"
                                  >
                                    {lang === 'en' ? 'Sell' : 'Sat'} ({formatCoins(sellVal)})
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* AQUARIUM SUMMARY TABLE (TABLO) */}
              {activeTab === 'stats' && (
                <div className="space-y-3">
                  {/* Top Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-xl p-3 border border-emerald-400/40 bg-emerald-950/45">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/80">
                        {lang === 'en' ? 'Fish Value' : lang === 'az' ? 'Balıq Dəyəri' : 'Balık Değeri'}
                      </div>
                      <div className="font-mono-num font-extrabold text-base sm:text-lg text-emerald-300 mt-0.5">
                        {formatCoins(totalFishValue)}
                      </div>
                    </div>
                    <div className="rounded-xl p-3 border border-violet-400/40 bg-violet-950/45">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-violet-200/80">
                        {lang === 'en' ? 'Decor Value' : lang === 'az' ? 'Əşya Dəyəri' : 'Eşya Değeri'}
                      </div>
                      <div className="font-mono-num font-extrabold text-base sm:text-lg text-violet-300 mt-0.5">
                        {formatCoins(totalDecorValue)}
                      </div>
                    </div>
                    <div className="rounded-xl p-3 border border-amber-400/45 bg-amber-950/45">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/85">
                        {t.balance}
                      </div>
                      <div className="font-mono-num font-extrabold text-base sm:text-lg text-[#fde047] mt-0.5">
                        {formatCoins(save.balance)}
                      </div>
                    </div>
                    <div className="rounded-xl p-3 border border-cyan-300/50 bg-cyan-950/50">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-200/85">
                        {lang === 'en' ? 'Net Worth' : lang === 'az' ? 'Ümumi Sərvət' : 'Toplam Servet'}
                      </div>
                      <div className="font-mono-num font-extrabold text-base sm:text-lg text-[#67e8f9] mt-0.5">
                        {formatCoins(totalNetWorth)}
                      </div>
                    </div>
                  </div>

                  {/* Quick Composition Strip */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num">
                    <span className="px-2.5 py-1 rounded-lg bg-white/8 border border-white/12 text-sky-100">
                      {lang === 'en' ? 'Fish' : lang === 'az' ? 'Balıq' : 'Balık'}: <strong>{save.fish.length}/{tankTier.maxFish}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-violet-500/18 border border-violet-400/40 text-violet-200">
                      {lang === 'en' ? 'Storage' : lang === 'az' ? 'Anbar' : 'Depo'}: <strong>{storedFishList.length}/{storageTier.capacity} ({formatCoins(totalStoredFishValue)})</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200">
                      {lang === 'en' ? 'Rare / Special ★' : lang === 'az' ? 'Nadir / Xüsusi ★' : 'Nadir / Özel ★'}: <strong>{rarePlusCount}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200">
                      {lang === 'en' ? 'Predator' : 'Yırtıcı'}: <strong>{sharkCount}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
                      {t.eggs}: <strong>{save.eggs.length} ({formatCoins(totalEggValue)})</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200">
                      {lang === 'en' ? 'Decor' : lang === 'az' ? 'Əşya' : 'Eşya'}: <strong>{ownedDecors.length}</strong>
                    </span>
                  </div>

                  {/* Most Expensive Fish Spotlight */}
                  {mostExpensive && (
                    <div
                      className="rounded-2xl p-3 border flex flex-wrap items-center justify-between gap-3"
                      style={{
                        background: 'linear-gradient(90deg, rgba(120, 74, 8, 0.45) 0%, rgba(12, 39, 58, 0.94) 100%)',
                        borderColor: RARITIES[mostExpensive.species.rarity].color,
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-20 h-14 rounded-xl bg-[#072032]/85 flex items-center justify-center border border-white/10 shrink-0">
                          <FishPreviewIcon species={mostExpensive.species} className="w-20 h-14" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#fde047] flex items-center gap-1">
                            <Crown className="w-3.5 h-3.5" />
                            {lang === 'en' ? 'Most Valuable Fish' : lang === 'az' ? 'Ən Bahalı Balıq' : 'En Pahalı Balık'}
                          </div>
                          <div className="font-display font-extrabold text-base text-white truncate">
                            {mostExpensive.species.name}
                          </div>
                          <div className="text-[11px] font-mono-num text-sky-200/85">
                            <span style={{ color: RARITIES[mostExpensive.species.rarity].color }}>
                              {rarityLabel(mostExpensive.species.rarity, lang)}
                            </span>
                            {' · '}
                            {mostExpensive.fish.growth.toFixed(2)}x
                            {' · '}
                            🥚 {formatHoursLoc(getEggIntervalMsForSpecies(mostExpensive.species) / 3600000, lang)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-emerald-200/80 font-bold">{lang === 'en' ? 'Current Value' : lang === 'az' ? 'Cari Dəyər' : 'Güncel Değer'}</div>
                        <div className="font-mono-num font-extrabold text-xl text-[#4ade80]">
                          {formatCoins(mostExpensive.value)}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Sorted Fish Table */}
                  <div className="rounded-xl border border-sky-200/18 overflow-hidden bg-[#071f31]/80">
                    <div className="px-3 py-2 border-b border-sky-200/12 flex items-center justify-between text-xs font-display font-bold text-sky-100">
                      <span>{lang === 'en' ? 'All Aquarium Fish (High to Low)' : lang === 'az' ? 'Akvariumdakı Bütün Balıqlar (Bahadan Ucuza)' : 'Akvaryumdaki Tüm Balıklar (Pahalıdan Ucuza)'}</span>
                      <span className="font-mono-num text-sky-300">{sortedFishByValue.length}</span>
                    </div>
                    {sortedFishByValue.length === 0 ? (
                      <div className="p-4 text-center text-xs text-sky-200/70">
                        {lang === 'en' ? 'No fish in aquarium yet.' : lang === 'az' ? 'Akvariumda hələ balıq yoxdur.' : 'Akvaryumda henüz balık yok.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
                          <thead>
                            <tr className="bg-white/5 text-sky-200/75 text-[10px] uppercase tracking-wider">
                              <th className="py-2 px-2.5">#</th>
                              <th className="py-2 px-2">{lang === 'en' ? 'Fish' : lang === 'az' ? 'Balıq' : 'Balık'}</th>
                              <th className="py-2 px-2 hidden sm:table-cell">{lang === 'en' ? 'Rarity' : 'Nadirlik'}</th>
                              <th className="py-2 px-2 text-center">{lang === 'en' ? 'Size' : lang === 'az' ? 'Ölçü' : 'Boy'}</th>
                              <th className="py-2 px-2 text-center">{t.eggs}</th>
                              <th className="py-2 px-2.5 text-right">{lang === 'en' ? 'Value' : lang === 'az' ? 'Dəyər' : 'Değer'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/8 font-mono-num">
                            {sortedFishByValue.map((row, idx) => {
                              const r = RARITIES[row.species.rarity];
                              const eggHrs = getEggIntervalMsForSpecies(row.species) / 3600000;
                              return (
                                <tr key={row.fish.uid} className={idx === 0 ? 'bg-amber-500/10' : 'hover:bg-white/5'}>
                                  <td className="py-1.5 px-2.5 text-sky-300/80 font-bold">{idx + 1}</td>
                                  <td className="py-1.5 px-2 font-sans">
                                    <div className="flex items-center gap-2 min-w-[120px]">
                                      <FishPreviewIcon species={row.species} className="w-10 h-7 shrink-0" />
                                      <div className="min-w-0">
                                        <div className="font-bold text-white truncate max-w-[140px] sm:max-w-[200px]">
                                          {row.species.name}
                                        </div>
                                        <div className="text-[10px] sm:hidden" style={{ color: r.color }}>
                                          {rarityLabel(row.species.rarity, lang)}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-1.5 px-2 hidden sm:table-cell font-sans font-bold" style={{ color: r.color }}>
                                    {rarityLabel(row.species.rarity, lang)}
                                  </td>
                                  <td className="py-1.5 px-2 text-center text-sky-200">{row.fish.growth.toFixed(2)}x</td>
                                  <td className="py-1.5 px-2 text-center text-cyan-200">{formatHoursLoc(eggHrs, lang)}</td>
                                  <td className="py-1.5 px-2.5 text-right font-extrabold text-[#4ade80]">
                                    {formatCoins(row.value)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Owned Decorations Summary */}
                  {ownedDecors.length > 0 && (
                    <div className="rounded-xl border border-violet-300/20 bg-[#0b1f34]/80 p-3">
                      <div className="flex items-center justify-between text-xs font-display font-bold text-violet-200 mb-2">
                        <span>{lang === 'en' ? `Owned Decor (${ownedDecors.length})` : lang === 'az' ? `Sahib Olunan Əşyalar (${ownedDecors.length})` : `Sahip Olunan Eşyalar (${ownedDecors.length})`}</span>
                        <span className="font-mono-num text-violet-300">{formatCoins(totalDecorValue)}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ownedDecors.map((d) => (
                          <span
                            key={d.id}
                            className="px-2 py-1 rounded-lg text-[10px] font-semibold border border-violet-400/25 bg-violet-950/40 text-violet-100"
                          >
                            {d.name} · <span className="font-mono-num text-violet-300">{formatCoins(d.price)}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Collapsible Unified Bottom Dock — raised safely above mobile home gesture bar with roomy non-scrolling grid */}
        <div className="shrink-0 pointer-events-auto w-full flex flex-col items-center">
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              onToggleDockHidden();
            }}
            className="mb-1 px-4 py-1.5 min-h-[30px] rounded-t-xl text-[11px] font-bold text-sky-100/90 hover:text-white border border-b-0 border-sky-200/24 inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform"
            style={{
              background: 'linear-gradient(180deg, rgba(13, 48, 74, 0.94) 0%, rgba(6, 26, 40, 0.94) 100%)',
              boxShadow: '0 -4px 12px rgba(0,0,0,0.22)',
            }}
          >
            {dockHidden ? (
              <>
                <ChevronUp className="w-3.5 h-3.5 text-[#fde047]" />
                {t.show}
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5 text-sky-300" />
                {t.hide}
              </>
            )}
          </button>

          {!dockHidden && (
            <nav
              aria-label="Akvaryum araçları"
              className="dock-nav-bar p-1.5 sm:p-2 rounded-[20px] border border-sky-200/25"
              style={{
                background: 'linear-gradient(180deg, rgba(8, 30, 48, 0.96) 0%, rgba(4, 15, 26, 0.98) 100%)',
                boxShadow: '0 14px 36px rgba(0,0,0,0.58), inset 0 1px 0 rgba(186,230,253,0.2)',
              }}
            >
              {(
                [
                  { id: 'shop' as const, label: 'Market', Icon: ShoppingBag, badge: 0, bg: 'linear-gradient(180deg, #10b981 0%, #047857 100%)', border: '#6ee7b7', glow: 'rgba(16,185,129,0.42)' },
                  { id: 'trade' as const, label: 'Takas', Icon: ArrowLeftRight, badge: 0, bg: 'linear-gradient(180deg, #0ea5e9 0%, #0369a1 100%)', border: '#7dd3fc', glow: 'rgba(14,165,233,0.42)' },
                  { id: 'decor' as const, label: t.tabDecor, Icon: Home, badge: 0, bg: 'linear-gradient(180deg, #8b5cf6 0%, #6d28d9 100%)', border: '#c4b5fd', glow: 'rgba(139,92,246,0.42)' },
                  { id: 'cases' as const, label: t.tabCases, Icon: Box, badge: 0, bg: 'linear-gradient(180deg, #ef4444 0%, #b91c1c 100%)', border: '#fca5a5', glow: 'rgba(239,68,68,0.46)' },
                  { id: 'eggs' as const, label: t.tabEggs, Icon: Sparkles, badge: save.eggs.length, bg: 'linear-gradient(180deg, #06b6d4 0%, #0e7490 100%)', border: '#67e8f9', glow: 'rgba(6,182,212,0.42)' },
                  { id: 'inventory' as const, label: t.tabTank, Icon: Fish, badge: save.fish.length + pendingFishList.length, bg: 'linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)', border: '#93c5fd', glow: 'rgba(59,130,246,0.42)' },
                ]
              ).map(({ id, label, Icon, badge, bg, border, glow }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`dock-${id}-btn`}
                    onClick={() => {
                      soundEngine.playTap();
                      onSelectTab(active ? 'none' : id);
                    }}
                    className="relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[48px] sm:min-h-[44px] px-1 sm:px-3 py-1.5 sm:py-2 rounded-2xl text-[10px] sm:text-xs font-display font-extrabold cursor-pointer whitespace-nowrap active:scale-[0.94] transition-all border text-white"
                    style={{
                      background: bg,
                      borderColor: active ? '#fef08a' : border,
                      boxShadow: active
                        ? `0 0 0 2px #fde047, 0 6px 20px ${glow}`
                        : `0 4px 12px ${glow}55, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      filter: active ? 'brightness(1.12)' : 'none',
                    }}
                  >
                    <Icon className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0 drop-shadow-sm" />
                    <span className="leading-none drop-shadow-sm">{label}</span>
                    {badge > 0 && (
                      <span
                        className="absolute -top-1 -right-1 sm:static sm:ml-0.5 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-mono-num font-extrabold flex items-center justify-center leading-none border border-white/60"
                        style={{
                          backgroundColor: '#fef08a',
                          color: '#041824',
                        }}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {onOpenMiniGame && (
                <button
                  type="button"
                  data-testid="dock-minigame-btn"
                  onClick={() => {
                    soundEngine.playTap();
                    onSelectTab('none');
                    onOpenMiniGame();
                  }}
                  className="relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[48px] sm:min-h-[44px] px-1 sm:px-3 py-1.5 sm:py-2 rounded-2xl text-[10px] sm:text-xs font-display font-extrabold cursor-pointer whitespace-nowrap active:scale-[0.94] transition-all border text-white"
                  style={{
                    background: 'linear-gradient(180deg, #14b8a6 0%, #0f766e 100%)',
                    borderColor: '#5eead4',
                    boxShadow: '0 4px 12px rgba(20,184,166,0.34), inset 0 1px 0 rgba(255,255,255,0.28)',
                  }}
                >
                  <Gamepad2 className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0 drop-shadow-sm" />
                  <span className="leading-none drop-shadow-sm">{lang === 'en' ? 'Games' : 'Oyun'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="dock-wheel-btn"
                onClick={() => {
                  soundEngine.playTap();
                  onSelectTab('none');
                  onOpenWheel();
                }}
                className="dock-wheel-span flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[48px] sm:min-h-[44px] px-1 sm:px-3.5 py-1.5 sm:py-2 rounded-2xl text-[10px] sm:text-xs font-display font-extrabold cursor-pointer whitespace-nowrap text-[#fffbeb] border border-[#fef08a]/80 active:scale-[0.94] transition-transform"
                style={{
                  background: 'linear-gradient(180deg, #f59e0b 0%, #b45309 100%)',
                  boxShadow: '0 4px 14px rgba(245, 158, 11, 0.45), inset 0 1px 0 rgba(254, 240, 138, 0.5)',
                }}
              >
                <Disc3 className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0" />
                <span className="leading-none">{t.tabWheel}</span>
              </button>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
