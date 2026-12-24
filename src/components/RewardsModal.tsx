import { useState } from 'react';
import { Check, Gift, ListChecks, Sparkles, X } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { DAILY_REWARDS, formatCoins, getFoodById } from '../game/catalog';
import { LangCode } from '../game/i18n';
import { canClaimDailyReward, getMissionStatuses } from '../game/rules';
import { GameSaveData } from '../game/types';

interface RewardsModalProps {
  save: GameSaveData;
  lang: LangCode;
  onClaimDaily: () => void;
  onClaimMission: (missionId: string) => void;
  onClose: () => void;
}

export function RewardsModal({
  save,
  lang,
  onClaimDaily,
  onClaimMission,
  onClose,
}: RewardsModalProps) {
  const dailyReady = canClaimDailyReward(save);
  const missions = getMissionStatuses(save);
  const missionsReadyCount = missions.filter((m) => m.ready).length;
  const [tab, setTab] = useState<'daily' | 'missions'>(dailyReady ? 'daily' : 'missions');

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
                {lang === 'en' ? 'Rewards & Missions' : lang === 'az' ? 'Mükafat & Tapşırıqlar' : 'Ödül & Görevler'}
              </h2>
              <p className="text-[11px] text-sky-200/80 truncate">
                {lang === 'en'
                  ? 'Daily streak, missions & floating pearls in the tank'
                  : lang === 'az'
                  ? 'Gündəlik bonus, tapşırıqlar və sudakı qızıl incilər'
                  : 'Günlük seri, görevler ve sudaki altın inciler'}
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

        {/* Tab Bar */}
        <div className="px-4 pt-3 pb-2 grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setTab('daily');
            }}
            className="min-h-[42px] rounded-2xl px-3 py-2 text-xs sm:text-sm font-display font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-all active:scale-[0.97]"
            style={{
              background: tab === 'daily' ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)' : 'rgba(255,255,255,0.06)',
              borderColor: tab === 'daily' ? '#fef08a' : 'rgba(255,255,255,0.12)',
              color: tab === 'daily' ? '#041824' : '#e0f2fe',
            }}
          >
            <Gift className="w-4 h-4" />
            <span>{lang === 'en' ? 'Daily' : lang === 'az' ? 'Gündəlik' : 'Günlük Ödül'}</span>
            {dailyReady && (
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white/80" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setTab('missions');
            }}
            className="min-h-[42px] rounded-2xl px-3 py-2 text-xs sm:text-sm font-display font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-all active:scale-[0.97]"
            style={{
              background: tab === 'missions' ? 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)' : 'rgba(255,255,255,0.06)',
              borderColor: tab === 'missions' ? '#bae6fd' : 'rgba(255,255,255,0.12)',
              color: tab === 'missions' ? '#041824' : '#e0f2fe',
            }}
          >
            <ListChecks className="w-4 h-4" />
            <span>{lang === 'en' ? 'Missions' : lang === 'az' ? 'Tapşırıqlar' : 'Görevler'}</span>
            {missionsReadyCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#fef08a] text-[#041824] text-[10px] font-mono-num font-extrabold flex items-center justify-center">
                {missionsReadyCount}
              </span>
            )}
          </button>
        </div>

        {/* Content */}
        <div className="px-4 pb-4 pt-1 overflow-y-auto space-y-2.5">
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
                        {lang === 'en' ? `Day ${tier.day}` : lang === 'az' ? `${tier.day}. Gün` : `${tier.day}. Gün`}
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
                      className="min-w-[74px] min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-45 shrink-0 active:scale-[0.95]"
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
        </div>
      </div>
    </div>
  );
}
