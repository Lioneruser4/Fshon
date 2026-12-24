import { useState } from 'react';
import { BookOpen, Check, Factory, Gift, ListChecks, Sparkles, X } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { DAILY_REWARDS, FISH_CATALOG, PRODUCTION_UNITS, formatCoins, getFoodById } from '../game/catalog';
import { LangCode } from '../game/i18n';
import {
  canClaimDailyReward,
  getCollectionMilestoneStatuses,
  getDiscoveredSpeciesSet,
  getMissionStatuses,
  getPendingProductionIncome,
  getProductionRatePerHour,
  getProductionUnitLevel,
} from '../game/rules';
import { GameSaveData, ProductionUnitId } from '../game/types';

interface RewardsModalProps {
  save: GameSaveData;
  lang: LangCode;
  onClaimDaily: () => void;
  onClaimMission: (missionId: string) => void;
  onBuyProduction: (unitId: ProductionUnitId) => void;
  onClaimProduction: () => void;
  onClaimCollection: (milestoneId: string) => void;
  onClose: () => void;
}

export function RewardsModal({
  save,
  lang,
  onClaimDaily,
  onClaimMission,
  onBuyProduction,
  onClaimProduction,
  onClaimCollection,
  onClose,
}: RewardsModalProps) {
  const dailyReady = canClaimDailyReward(save);
  const missions = getMissionStatuses(save);
  const missionsReadyCount = missions.filter((m) => m.ready).length;
  const prodRate = getProductionRatePerHour(save);
  const prodPending = getPendingProductionIncome(save);
  const discovered = getDiscoveredSpeciesSet(save);
  const collectionItems = getCollectionMilestoneStatuses(save);
  const collectionReadyCount = collectionItems.filter((c) => c.ready).length;
  const collectionPct = Math.min(100, Math.round((discovered.size / Math.max(1, FISH_CATALOG.length)) * 100));

  const [tab, setTab] = useState<'daily' | 'missions' | 'production' | 'collection'>(
    dailyReady
      ? 'daily'
      : missionsReadyCount > 0
      ? 'missions'
      : prodPending >= 10
      ? 'production'
      : collectionReadyCount > 0
      ? 'collection'
      : 'production'
  );

  const currentStreak = Math.max(0, save.dailyRewardStreak ?? 0);
  const activeDayNumber = dailyReady
    ? ((currentStreak % DAILY_REWARDS.length) + 1)
    : Math.max(1, ((currentStreak - 1) % DAILY_REWARDS.length) + 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      style={{
        backgroundColor: 'rgba(2, 12, 22, 0.82)',
        paddingTop: 'max(18px, calc(env(safe-area-inset-top) + 10px))',
        paddingBottom: 'max(22px, calc(env(safe-area-inset-bottom) + 12px))',
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg rounded-3xl overflow-hidden border border-[#f5b727]/40 flex flex-col max-h-[88vh]"
        style={{
          background: 'linear-gradient(180deg, rgba(10, 38, 60, 0.98) 0%, rgba(4, 18, 30, 0.99) 100%)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.68), inset 0 1px 0 rgba(254,240,138,0.22)',
        }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 border-b border-sky-200/14 flex items-center justify-between gap-2 shrink-0"
          style={{ background: 'linear-gradient(90deg, rgba(245,183,39,0.16) 0%, rgba(14,165,233,0.12) 100%)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#f59e0b]/25 border border-[#fde047]/45 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-[#fde047]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-white leading-tight truncate">
                {lang === 'en' ? 'Rewards & Progress' : lang === 'az' ? 'Mükafat & İnkişaf' : 'Ödül & Gelişim'}
              </h2>
              <p className="text-[11px] text-sky-200/80 truncate">
                {lang === 'en'
                  ? 'Daily streak, missions, farms & species album'
                  : lang === 'az'
                  ? 'Gündəlik bonus, tapşırıqlar, istehsal və kolleksiya'
                  : 'Günlük seri, görevler, pasif üretim ve koleksiyon'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              onClose();
            }}
            aria-label="Kapat"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 text-sky-100 flex items-center justify-center cursor-pointer shrink-0 active:scale-[0.94]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-Tab Bar (2x2 on narrow phones, 4-in-a-row on wider screens) */}
        <div className="px-3.5 pt-3 pb-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setTab('daily');
            }}
            className="min-h-[38px] rounded-xl px-2 py-1.5 text-[11px] sm:text-xs font-display font-extrabold flex items-center justify-center gap-1 cursor-pointer border transition-all active:scale-[0.97]"
            style={{
              background: tab === 'daily' ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)' : 'rgba(255,255,255,0.06)',
              borderColor: tab === 'daily' ? '#fef08a' : 'rgba(255,255,255,0.12)',
              color: tab === 'daily' ? '#041824' : '#e0f2fe',
            }}
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'en' ? 'Daily' : lang === 'az' ? 'Gündəlik' : 'Günlük'}</span>
            {dailyReady && <span className="w-2 h-2 rounded-full bg-red-500 ring-1 ring-white/80 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setTab('missions');
            }}
            className="min-h-[38px] rounded-xl px-2 py-1.5 text-[11px] sm:text-xs font-display font-extrabold flex items-center justify-center gap-1 cursor-pointer border transition-all active:scale-[0.97]"
            style={{
              background: tab === 'missions' ? 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)' : 'rgba(255,255,255,0.06)',
              borderColor: tab === 'missions' ? '#bae6fd' : 'rgba(255,255,255,0.12)',
              color: tab === 'missions' ? '#041824' : '#e0f2fe',
            }}
          >
            <ListChecks className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'en' ? 'Missions' : lang === 'az' ? 'Tapşırıq' : 'Görevler'}</span>
            {missionsReadyCount > 0 && (
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#fef08a] text-[#041824] text-[10px] font-mono-num font-extrabold flex items-center justify-center shrink-0">
                {missionsReadyCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setTab('production');
            }}
            className="min-h-[38px] rounded-xl px-2 py-1.5 text-[11px] sm:text-xs font-display font-extrabold flex items-center justify-center gap-1 cursor-pointer border transition-all active:scale-[0.97]"
            style={{
              background: tab === 'production' ? 'linear-gradient(180deg, #4ade80 0%, #16a34a 100%)' : 'rgba(255,255,255,0.06)',
              borderColor: tab === 'production' ? '#bbf7d0' : 'rgba(255,255,255,0.12)',
              color: tab === 'production' ? '#042416' : '#e0f2fe',
            }}
          >
            <Factory className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'en' ? 'Farms' : lang === 'az' ? 'İstehsal' : 'Üretim'}</span>
            {prodPending >= 10 && <span className="w-2 h-2 rounded-full bg-[#fde047] ring-1 ring-black/40 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setTab('collection');
            }}
            className="min-h-[38px] rounded-xl px-2 py-1.5 text-[11px] sm:text-xs font-display font-extrabold flex items-center justify-center gap-1 cursor-pointer border transition-all active:scale-[0.97]"
            style={{
              background: tab === 'collection' ? 'linear-gradient(180deg, #c084fc 0%, #7c3aed 100%)' : 'rgba(255,255,255,0.06)',
              borderColor: tab === 'collection' ? '#e9d5ff' : 'rgba(255,255,255,0.12)',
              color: tab === 'collection' ? '#ffffff' : '#e0f2fe',
            }}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lang === 'en' ? 'Album' : lang === 'az' ? 'Kolleksiya' : 'Koleksiyon'}</span>
            {collectionReadyCount > 0 && (
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#fef08a] text-[#041824] text-[10px] font-mono-num font-extrabold flex items-center justify-center shrink-0">
                {collectionReadyCount}
              </span>
            )}
          </button>
        </div>

        {/* Content */}
        <div className="px-3.5 sm:px-4 pb-4 pt-1 overflow-y-auto space-y-2.5">
          {tab === 'daily' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DAILY_REWARDS.map((tier) => {
                  const claimedBefore = dailyReady
                    ? tier.day < activeDayNumber
                    : tier.day <= activeDayNumber;
                  const isToday = tier.day === activeDayNumber;
                  const foodName = tier.foodId ? getFoodById(tier.foodId).name.split(' ')[0] : null;
                  return (
                    <div
                      key={tier.day}
                      className={`rounded-2xl p-2.5 border text-center relative ${tier.day === 7 ? 'col-span-2 sm:col-span-2' : ''}`}
                      style={{
                        background: isToday && dailyReady
                          ? 'linear-gradient(180deg, rgba(245,158,11,0.34) 0%, rgba(180,83,9,0.28) 100%)'
                          : claimedBefore
                          ? 'rgba(16,185,129,0.16)'
                          : 'rgba(255,255,255,0.05)',
                        borderColor: isToday && dailyReady
                          ? '#fde047'
                          : claimedBefore
                          ? 'rgba(74,222,128,0.45)'
                          : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-200/80">
                        {lang === 'en' ? `Day ${tier.day}` : `${tier.day}. Gün`}
                      </div>
                      <div className="font-mono-num font-extrabold text-sm sm:text-base text-[#fde047] mt-1">
                        +{formatCoins(tier.cash)}
                      </div>
                      <div className="text-[10px] text-sky-100/85 mt-0.5 leading-tight min-h-[14px]">
                        {tier.freeSpins ? `+${tier.freeSpins} SPIN` : ''}
                        {tier.freeSpins && foodName ? ' · ' : ''}
                        {foodName && tier.foodQty ? `${foodName} x${tier.foodQty}` : ''}
                      </div>
                      {claimedBefore && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-400 text-[#042416] flex items-center justify-center">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!dailyReady}
                onClick={() => {
                  soundEngine.playCoin();
                  onClaimDaily();
                }}
                className="w-full min-h-[48px] py-3 rounded-2xl font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 border cursor-pointer disabled:opacity-45 active:scale-[0.98] transition-all"
                style={{
                  background: dailyReady
                    ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                    : 'rgba(255,255,255,0.08)',
                  borderColor: dailyReady ? '#fef08a' : 'rgba(255,255,255,0.16)',
                  color: dailyReady ? '#041824' : '#cbd5e1',
                  boxShadow: dailyReady ? '0 8px 24px rgba(245,158,11,0.36)' : 'none',
                }}
              >
                <Sparkles className="w-4 h-4" />
                {dailyReady
                  ? lang === 'en'
                    ? `Claim Day ${activeDayNumber} Reward!`
                    : lang === 'az'
                    ? `${activeDayNumber}. Gün Mükafatını Al!`
                    : `${activeDayNumber}. Gün Ödülünü Al!`
                  : lang === 'en'
                  ? 'Already claimed today — come back tomorrow!'
                  : lang === 'az'
                  ? 'Bugünkü mükafat alındı — sabah yenidən gəl!'
                  : 'Bugünkü ödül alındı — yarın tekrar gel!'}
              </button>
            </>
          )}

          {tab === 'missions' && (
            <div className="space-y-2">
              {missions.map(({ def, progress, claimed, ready }) => {
                const pct = Math.min(100, Math.round((progress / Math.max(1, def.target)) * 100));
                return (
                  <div
                    key={def.id}
                    className="rounded-2xl p-3 border flex items-center justify-between gap-3"
                    style={{
                      background: ready
                        ? 'linear-gradient(90deg, rgba(16,185,129,0.22) 0%, rgba(14,165,233,0.12) 100%)'
                        : 'rgba(255,255,255,0.05)',
                      borderColor: ready
                        ? '#4ade80'
                        : claimed
                        ? 'rgba(74,222,128,0.3)'
                        : 'rgba(255,255,255,0.12)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {def.label[lang]}
                        </span>
                        <span className="text-[11px] font-mono-num font-bold text-sky-200/85 shrink-0">
                          {progress}/{def.target}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden mt-1.5">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: claimed || ready ? '#4ade80' : '#38bdf8',
                          }}
                        />
                      </div>
                      <div className="text-[11px] font-mono-num text-[#fde047] font-bold mt-1">
                        +{formatCoins(def.rewardCash)}
                        {def.rewardFoodId && def.rewardFoodQty
                          ? ` · ${getFoodById(def.rewardFoodId).name.split(' ')[0]} x${def.rewardFoodQty}`
                          : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => {
                        soundEngine.playCoin();
                        onClaimMission(def.id);
                      }}
                      className="min-w-[68px] min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-45 shrink-0 active:scale-[0.95]"
                      style={{
                        background: ready
                          ? 'linear-gradient(180deg, #4ade80 0%, #16a34a 100%)'
                          : claimed
                          ? 'rgba(16,185,129,0.2)'
                          : 'rgba(255,255,255,0.08)',
                        color: ready ? '#042416' : claimed ? '#86efac' : '#cbd5e1',
                      }}
                    >
                      {claimed ? '✓' : ready ? (lang === 'en' ? 'Claim' : 'Al') : `${pct}%`}
                    </button>
                  </div>
                );
              })}

              <div className="rounded-2xl px-3 py-2 bg-[#f59e0b]/12 border border-[#fde047]/28 text-[11px] text-amber-100/90 text-center">
                {lang === 'en'
                  ? `Pearls collected: ${save.totalPearlsCollected ?? 0} · Tap glowing golden pearls inside the aquarium for instant cash!`
                  : lang === 'az'
                  ? `Yığılan inci: ${save.totalPearlsCollected ?? 0} · Akvariumda üzən qızıl incilərə basaraq dərhal pul qazan!`
                  : `Toplanan inci: ${save.totalPearlsCollected ?? 0} · Akvaryumda süzülen altın incilere dokunarak anında para kazan!`}
              </div>
            </div>
          )}

          {tab === 'production' && (
            <div className="space-y-2.5">
              {/* Summary & Claim Banner */}
              <div
                className="rounded-2xl p-3.5 border border-emerald-400/40 flex items-center justify-between gap-3"
                style={{
                  background: 'linear-gradient(90deg, rgba(6,78,59,0.58) 0%, rgba(14,116,144,0.28) 100%)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-emerald-200/90 uppercase tracking-wide">
                    {lang === 'en' ? 'Hourly Production' : lang === 'az' ? 'Saatlıq İstehsal' : 'Saatlik Pasif Üretim'}
                  </div>
                  <div className="font-mono-num font-extrabold text-base sm:text-lg text-white leading-tight mt-0.5">
                    {formatCoins(prodRate)} / {lang === 'en' ? 'hr' : 'saat'}
                  </div>
                  <div className="text-[11px] text-sky-100/80 font-mono-num mt-0.5">
                    {lang === 'en'
                      ? `Stored (12h max): ${formatCoins(prodPending)}`
                      : lang === 'az'
                      ? `Yığılan (maks 12 saat): ${formatCoins(prodPending)}`
                      : `Biriken (maks 12 saat): ${formatCoins(prodPending)}`}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={prodPending <= 0}
                  onClick={onClaimProduction}
                  className="min-w-[82px] min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-display font-extrabold cursor-pointer disabled:opacity-45 shrink-0 active:scale-[0.95]"
                  style={{
                    background: prodPending > 0
                      ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                      : 'rgba(255,255,255,0.1)',
                    color: prodPending > 0 ? '#041824' : '#cbd5e1',
                  }}
                >
                  {lang === 'en' ? 'Collect' : lang === 'az' ? 'Yığ' : 'Topla'}
                </button>
              </div>

              {/* Production Unit Cards */}
              {PRODUCTION_UNITS.map((unit) => {
                const lv = getProductionUnitLevel(save, unit.id);
                const isMax = lv >= unit.maxLevel;
                const currentRate = lv > 0 ? unit.hourlyIncomeByLevel[lv - 1] ?? 0 : 0;
                const nextRate = !isMax ? unit.hourlyIncomeByLevel[lv] ?? currentRate : currentRate;
                const nextPrice = !isMax ? unit.levelPrices[lv] ?? 0 : 0;
                const canAfford = !isMax && save.balance >= nextPrice;

                return (
                  <div
                    key={unit.id}
                    className="rounded-2xl p-3 border border-white/12 bg-white/5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: unit.color }}
                        />
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {unit.name[lang]}
                        </span>
                        <span className="text-[10px] font-mono-num font-extrabold px-1.5 py-0.5 rounded-md bg-white/10 text-sky-100 shrink-0">
                          Lv.{lv}/{unit.maxLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-sky-200/75 mt-0.5 leading-snug">
                        {unit.desc[lang]}
                      </p>
                      <div className="text-[11px] font-mono-num font-bold text-emerald-300 mt-1">
                        {lv > 0 ? `${formatCoins(currentRate)}/saat` : `${lang === 'en' ? 'Unowned' : 'Alınmadı'}`}
                        {!isMax && (
                          <span className="text-[#fde047]">
                            {` → ${formatCoins(nextRate)}/saat`}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isMax || !canAfford}
                      onClick={() => onBuyProduction(unit.id)}
                      className="min-w-[86px] min-h-[42px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer disabled:opacity-45 shrink-0 flex flex-col items-center justify-center leading-tight active:scale-[0.95]"
                      style={{
                        background: isMax
                          ? 'rgba(16,185,129,0.22)'
                          : canAfford
                          ? 'linear-gradient(180deg, #4ade80 0%, #16a34a 100%)'
                          : 'rgba(255,255,255,0.08)',
                        color: isMax ? '#86efac' : canAfford ? '#042416' : '#cbd5e1',
                      }}
                    >
                      {isMax ? (
                        <span>MAX</span>
                      ) : (
                        <>
                          <span>{lv === 0 ? (lang === 'en' ? 'Buy' : 'Al') : (lang === 'en' ? 'Upgrade' : 'Yükselt')}</span>
                          <span className="font-mono-num text-[10px] opacity-90">{formatCoins(nextPrice)}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}

              <div className="rounded-xl px-3 py-2 bg-sky-500/10 border border-sky-300/20 text-[11px] text-sky-100/85 text-center">
                {lang === 'en'
                  ? 'Production keeps running while offline and caps at 12 hours.'
                  : lang === 'az'
                  ? 'İstehsal oyundan çıxsan da işləyir, maksimum 12 saat yığılır.'
                  : 'Üretim tesisleri sen oyunda yokken de kazanır, en fazla 12 saat birikir.'}
              </div>
            </div>
          )}

          {tab === 'collection' && (
            <div className="space-y-2.5">
              {/* Album Progress Summary */}
              <div
                className="rounded-2xl p-3.5 border border-purple-400/35"
                style={{
                  background: 'linear-gradient(90deg, rgba(88,28,135,0.45) 0%, rgba(14,116,144,0.24) 100%)',
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-white">
                  <span>
                    {lang === 'en'
                      ? 'Aquarium Album'
                      : lang === 'az'
                      ? 'Akvarium Albomu'
                      : 'Akvaryum Albümü'}
                  </span>
                  <span className="font-mono-num text-[#fde047]">
                    {discovered.size} / {FISH_CATALOG.length} ({collectionPct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/12 overflow-hidden mt-2">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${collectionPct}%`,
                      background: 'linear-gradient(90deg, #c084fc 0%, #38bdf8 100%)',
                    }}
                  />
                </div>
                <p className="text-[11px] text-purple-100/80 mt-1.5">
                  {lang === 'en'
                    ? 'Every unique fish you own, hatch or unbox unlocks album rewards forever.'
                    : lang === 'az'
                    ? 'Aldığın, kasadan çıxardığın və yumurtadan çıxan hər növ alboma yazılır.'
                    : 'Satın aldığın, kasadan çıkardığın ve yumurtadan çıkan her yeni tür albüme işlenir.'}
                </p>
              </div>

              {/* Collection Milestone Cards */}
              {collectionItems.map(({ def, current, target, claimed, ready }) => {
                const pct = Math.min(100, Math.round((current / Math.max(1, target)) * 100));
                return (
                  <div
                    key={def.id}
                    className="rounded-2xl p-3 border flex items-center justify-between gap-3"
                    style={{
                      background: ready
                        ? 'linear-gradient(90deg, rgba(168,85,247,0.26) 0%, rgba(16,185,129,0.16) 100%)'
                        : 'rgba(255,255,255,0.05)',
                      borderColor: ready
                        ? '#c084fc'
                        : claimed
                        ? 'rgba(74,222,128,0.3)'
                        : 'rgba(255,255,255,0.12)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {def.label[lang]}
                        </span>
                        <span className="text-[11px] font-mono-num font-bold text-sky-200/85 shrink-0">
                          {current}/{target}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden mt-1.5">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: claimed || ready ? '#4ade80' : '#c084fc',
                          }}
                        />
                      </div>
                      <div className="text-[11px] font-mono-num text-[#fde047] font-bold mt-1">
                        +{formatCoins(def.rewardCash)}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => {
                        soundEngine.playCoin();
                        onClaimCollection(def.id);
                      }}
                      className="min-w-[68px] min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-45 shrink-0 active:scale-[0.95]"
                      style={{
                        background: ready
                          ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                          : claimed
                          ? 'rgba(16,185,129,0.2)'
                          : 'rgba(255,255,255,0.08)',
                        color: ready ? '#041824' : claimed ? '#86efac' : '#cbd5e1',
                      }}
                    >
                      {claimed ? '✓' : ready ? (lang === 'en' ? 'Claim' : 'Al') : `${pct}%`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

