import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, FastForward, Fish, HelpCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { RARITIES, formatCoins, getFoodById, getSpeciesById } from '../game/catalog';
import {
  FISH_WHEEL_COST,
  FishWheelItem,
  FishWheelPityStatus,
  FishWheelSpinResult,
} from '../game/fishWheel';
import { LangCode } from '../game/i18n';
import { CoinSvg, FishPreviewIcon } from './FishPreviewIcon';

interface FishWheelPanelProps {
  balance: number;
  lang: LangCode;
  pity: FishWheelPityStatus;
  onSpinStateChange: (spinning: boolean) => void;
  onRequestSpin: () => FishWheelSpinResult | null;
  onClaimReward: (result: FishWheelSpinResult) => void;
}

const CARD_W = 138;
const CARD_GAP = 10;
const STEP_W = CARD_W + CARD_GAP;

function FoodOrb({ color, emissiveColor }: { color: string; emissiveColor?: string }) {
  return (
    <div
      className="w-12 h-12 rounded-full flex items-center justify-center"
      style={{
        background: `radial-gradient(circle at 34% 32%, #ffffffaa 0%, ${color} 58%, #09131c 100%)`,
        boxShadow: `0 0 18px ${emissiveColor ?? color}88`,
      }}
    >
      <Sparkles className="w-5 h-5 text-white/95" />
    </div>
  );
}

function StripCard({
  item,
  revealed,
  isWinner,
}: {
  item: FishWheelItem;
  revealed: boolean;
  isWinner: boolean;
}) {
  const rarity = RARITIES[item.rarity] ?? RARITIES.common;
  const isEmpty = item.kind === 'empty';
  const isMysteryGold = item.kind === 'fish' && item.rarity === 'gold' && !revealed;

  const borderColor = isEmpty
    ? 'rgba(148, 163, 184, 0.35)'
    : isWinner && revealed
    ? rarity.color
    : `${rarity.color}aa`;

  const bg = isEmpty
    ? 'linear-gradient(180deg, rgba(30,41,59,0.92) 0%, rgba(15,23,42,0.98) 100%)'
    : isMysteryGold
    ? 'linear-gradient(180deg, rgba(120,53,15,0.88) 0%, rgba(69,26,3,0.98) 100%)'
    : `linear-gradient(180deg, ${rarity.bgTint} 0%, rgba(6,24,38,0.98) 100%)`;

  return (
    <div
      className="shrink-0 rounded-2xl border-2 flex flex-col justify-between overflow-hidden select-none relative"
      style={{
        width: CARD_W,
        height: 172,
        background: bg,
        borderColor,
        boxShadow: isWinner && revealed ? `0 0 22px ${rarity.color}99` : undefined,
      }}
    >
      <div
        className="h-1.5 w-full shrink-0"
        style={{ backgroundColor: isEmpty ? '#475569' : rarity.color }}
      />

      {isMysteryGold ? (
        <div className="flex-1 flex flex-col items-center justify-center p-2 gap-1.5">
          <div className="w-14 h-14 rounded-2xl border border-amber-300/70 bg-amber-500/20 flex items-center justify-center relative">
            <Fish className="w-8 h-8 text-amber-200" />
            <HelpCircle className="w-5 h-5 text-amber-100 absolute -top-1.5 -right-1.5 bg-[#451a03] rounded-full" />
          </div>
          <div className="text-[11px] font-extrabold text-amber-200 uppercase tracking-wider">★ GİZLİ ★</div>
        </div>
      ) : item.kind === 'fish' && item.speciesId ? (
        <div className="flex-1 flex flex-col items-center justify-center px-1.5 pt-1">
          <FishPreviewIcon species={getSpeciesById(item.speciesId)} className="w-[104px] h-[74px]" />
        </div>
      ) : item.kind === 'cash' ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-1.5 px-2">
          <CoinSvg className="w-12 h-12" />
          <div
            className="font-mono-num font-extrabold text-base leading-none"
            style={{ color: (item.amount ?? 0) >= 50_000 ? '#fde047' : '#ffffff' }}
          >
            {formatCoins(item.amount ?? 0)}
          </div>
        </div>
      ) : item.kind === 'food' && item.foodId ? (() => {
        const fd = getFoodById(item.foodId);
        return (
          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 px-2">
            <FoodOrb color={fd.color} emissiveColor={fd.emissiveColor} />
            <div className="text-[11px] font-extrabold text-sky-100">x{item.foodQty ?? 1}</div>
          </div>
        );
      })() : (
        <div className="flex-1 flex flex-col items-center justify-center gap-1.5 px-2">
          <div className="w-12 h-12 rounded-full bg-slate-700/50 border border-slate-500/45 flex items-center justify-center">
            <Ban className="w-6 h-6 text-slate-300" />
          </div>
          <div className="font-mono-num font-extrabold text-base text-slate-300">$0</div>
        </div>
      )}

      <div className="px-2 pb-2 pt-1 text-center bg-black/35">
        <div className="text-[11px] font-bold text-white truncate">
          {isMysteryGold
            ? 'Altın Sürpriz'
            : item.kind === 'fish' && item.speciesId
            ? getSpeciesById(item.speciesId).name
            : item.kind === 'cash'
            ? (item.amount ?? 0) >= 50_000
              ? 'Büyük Ödül!'
              : 'Nakit Para'
            : item.kind === 'food' && item.foodId
            ? getFoodById(item.foodId).name
            : 'Boş ($0)'}
        </div>
        <div
          className="text-[10px] font-semibold truncate"
          style={{ color: isEmpty ? '#94a3b8' : rarity.color }}
        >
          {isEmpty
            ? 'Kayıp'
            : isMysteryGold
            ? '★ Sarı Balık'
            : item.kind === 'fish'
            ? `${rarity.label} · ${formatCoins(item.estimatedValue)}`
            : item.kind === 'cash'
            ? formatCoins(item.amount ?? 0)
            : `${rarity.label} Yem`}
        </div>
      </div>
    </div>
  );
}

export function FishWheelPanel({
  balance,
  lang,
  pity,
  onSpinStateChange,
  onRequestSpin,
  onClaimReward,
}: FishWheelPanelProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);

  const [activeResult, setActiveResult] = useState<FishWheelSpinResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'revealed'>('idle');
  const [fastMode, setFastMode] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number>(0);
  const lastTickIdxRef = useRef<number>(-1);
  const claimedTicketRef = useRef<string | null>(null);
  const pendingClaimRef = useRef<FishWheelSpinResult | null>(null);
  const onClaimRef = useRef(onClaimReward);
  onClaimRef.current = onClaimReward;

  // Placeholder showcase strip when idle so the screen immediately looks alive with 5-6 cards!
  const idlePreview = useMemo<FishWheelItem[]>(() => {
    const samples: FishWheelItem[] = [
      { id: 'p1', kind: 'food', rarity: 'common', foodId: 'food_basic', foodQty: 12, estimatedValue: 24, label: 'Standart Yem' },
      { id: 'p2', kind: 'cash', rarity: 'common', amount: 5000, estimatedValue: 5000, label: '$5,000' },
      { id: 'p3', kind: 'fish', rarity: 'rare', speciesId: 'blue_tang', estimatedValue: 180, label: 'Mavi Tang' },
      { id: 'p4', kind: 'cash', rarity: 'gold', amount: 100000, estimatedValue: 100000, label: '$100,000' },
      { id: 'p5', kind: 'fish', rarity: 'epic', speciesId: 'lionfish', estimatedValue: 900, label: 'Aslan Balığı' },
      { id: 'p6', kind: 'cash', rarity: 'legendary', amount: 50000, estimatedValue: 50000, label: '$50,000' },
      { id: 'p7', kind: 'food', rarity: 'rare', foodId: 'food_krill', foodQty: 5, estimatedValue: 65, label: 'Vitaminli Krill' },
      { id: 'p8', kind: 'empty', rarity: 'common', amount: 0, estimatedValue: 0, label: '$0' },
    ];
    return samples;
  }, []);

  const flushClaim = (res: FishWheelSpinResult | null) => {
    if (!res) return;
    if (claimedTicketRef.current === res.ticketId) return;
    claimedTicketRef.current = res.ticketId;
    pendingClaimRef.current = null;
    cancelAnimationFrame(rafRef.current);
    onClaimRef.current(res);
  };

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && pendingClaimRef.current) {
        flushClaim(pendingClaimRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      cancelAnimationFrame(rafRef.current);
      if (pendingClaimRef.current) {
        flushClaim(pendingClaimRef.current);
      }
      onSpinStateChange(false);
    };
  }, [onSpinStateChange]);

  const handleSpin = () => {
    if (phase === 'spinning' || balance < FISH_WHEEL_COST) return;
    const res = onRequestSpin();
    if (!res) return;

    setActiveResult(res);
    setPhase('spinning');
    onSpinStateChange(true);
    pendingClaimRef.current = res;
    claimedTicketRef.current = null;
    lastTickIdxRef.current = -1;

    soundEngine.playCaseOpen();

    // Wait a tick for strip DOM to mount before measuring viewport width
    requestAnimationFrame(() => {
      const vpW = viewportRef.current?.clientWidth || 780;
      const centerOffset = vpW / 2 - CARD_W / 2;
      const jitter = (Math.random() - 0.5) * (CARD_W * 0.42);
      const targetX = res.winnerIndex * STEP_W - centerOffset + jitter;
      const startX = Math.max(0, 2 * STEP_W - centerOffset);
      const durationMs = fastMode ? 1450 : 4200;
      const startedAt = performance.now();

      const finish = () => {
        if (stripRef.current) {
          stripRef.current.style.transform = `translate3d(${-targetX}px, 0, 0)`;
        }
        setPhase('revealed');
        onSpinStateChange(false);
        flushClaim(res);

        const val = res.winner.kind === 'cash' ? res.winner.amount ?? 0 : res.winner.estimatedValue;
        if (res.winner.kind === 'empty') {
          soundEngine.playWheelStop();
        } else {
          soundEngine.playCaseReveal(res.winner.rarity, val);
        }
      };

      const step = (now: number) => {
        const p = Math.min(1, (now - startedAt) / durationMs);
        const eased = 1 - Math.pow(1 - p, 3.8);
        const curX = startX + (targetX - startX) * eased;

        if (stripRef.current) {
          stripRef.current.style.transform = `translate3d(${-curX}px, 0, 0)`;
        }

        const centerIdx = Math.floor((curX + vpW / 2) / STEP_W);
        if (centerIdx !== lastTickIdxRef.current) {
          lastTickIdxRef.current = centerIdx;
          soundEngine.playCaseTick(1 - p);
        }

        if (p < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          finish();
        }
      };

      rafRef.current = requestAnimationFrame(step);
    });
  };

  const displayItems = activeResult ? activeResult.strip : idlePreview;
  const isRevealed = phase === 'revealed';
  const canSpin = phase !== 'spinning' && balance >= FISH_WHEEL_COST;
  const lossPct = Math.min(100, Math.round((pity.loss / pity.lossCap) * 100));
  const winner = activeResult?.winner ?? null;
  const winnerRarity = winner ? RARITIES[winner.rarity] ?? RARITIES.common : RARITIES.common;

  return (
    <div className="w-full space-y-4">
      {/* Top Info + Pity Guarantee */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[#fde047]/35 bg-[#092438] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200/80">
              {L('Çevirme Ücreti', 'Fırlatma Qiyməti', 'Spin Cost')}
            </div>
            <div className="font-mono-num font-extrabold text-lg text-[#fde047]">
              {formatCoins(FISH_WHEEL_COST)}
            </div>
          </div>
          <button
            type="button"
            disabled={phase === 'spinning'}
            onClick={() => setFastMode((v) => !v)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
              fastMode
                ? 'bg-sky-400 border-sky-200 text-[#041824]'
                : 'bg-white/6 border-white/15 text-sky-100'
            }`}
          >
            <FastForward className="w-3.5 h-3.5" />
            {L('Hızlı', 'Sürətli', 'Fast')}
          </button>
        </div>

        <div className="rounded-2xl border border-emerald-400/35 bg-[#07262d] px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-emerald-200">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              {L('Şans Koruması ($50K Garanti)', 'Şans Qoruması ($50K Zəmanət)', 'Pity Shield ($50K Guarantee)')}
            </span>
            <span className="font-mono-num">
              {formatCoins(pity.loss)} / {formatCoins(pity.lossCap)}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-all"
              style={{ width: `${lossPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Wide CS:GO-style Horizontal Strip (5–6 big cards visible!) */}
      <div className="relative rounded-3xl border-2 border-[#f5b727]/55 bg-[#041320] overflow-hidden py-4">
        {/* Center Selector Needle */}
        <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center justify-between">
          <div className="w-0 h-0 border-l-[11px] border-r-[11px] border-t-[16px] border-l-transparent border-r-transparent border-t-[#fde047]" />
          <div className="w-[3px] flex-1 bg-[#fde047] shadow-[0_0_12px_#fde047]" />
          <div className="w-0 h-0 border-l-[11px] border-r-[11px] border-b-[16px] border-l-transparent border-r-transparent border-b-[#fde047]" />
        </div>

        {/* Left/Right edge fades */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-16 z-10"
          style={{ background: 'linear-gradient(90deg, rgba(4,19,32,0.96) 0%, transparent 100%)' }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-16 z-10"
          style={{ background: 'linear-gradient(270deg, rgba(4,19,32,0.96) 0%, transparent 100%)' }}
        />

        <div ref={viewportRef} className="w-full overflow-hidden">
          <div
            ref={stripRef}
            className="flex items-center"
            style={{
              gap: CARD_GAP,
              paddingLeft: activeResult ? 0 : 12,
              willChange: 'transform',
            }}
          >
            {displayItems.map((item, idx) => (
              <StripCard
                key={activeResult ? `${activeResult.ticketId}_${idx}` : item.id}
                item={item}
                revealed={!activeResult || isRevealed}
                isWinner={Boolean(activeResult && idx === activeResult.winnerIndex)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Reveal Result Card */}
      {isRevealed && activeResult && winner && (
        <div
          className="rounded-2xl border-2 px-4 py-3 text-center reveal-pop"
          style={{
            borderColor: winner.kind === 'empty' ? '#64748b' : winnerRarity.color,
            backgroundColor: winner.kind === 'empty' ? 'rgba(30,41,59,0.7)' : `${winnerRarity.bgTint}`,
          }}
        >
          <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: winner.kind === 'empty' ? '#cbd5e1' : winnerRarity.color }}>
            {activeResult.isPityWin
              ? L('★ ŞANS KORUMASI ÖDÜLÜ! ★', '★ ŞANS QORUMASI MÜKAFATI! ★', '★ PITY REFUND JACKPOT! ★')
              : winner.kind === 'empty'
              ? L('Boş Geldi', 'Boş Gəldi', 'Missed')
              : activeResult.isShockWin
              ? L('⚡ ŞOK ÖDÜL! ⚡', '⚡ ŞOK MÜKAFAT! ⚡', '⚡ SHOCK DROP! ⚡')
              : L('Kazandın!', 'Qazandın!', 'You Won!')}
          </div>
          <div className="font-display font-extrabold text-lg sm:text-xl text-white mt-0.5">
            {winner.kind === 'fish' && winner.speciesId
              ? `${getSpeciesById(winner.speciesId).name} (${formatCoins(winner.estimatedValue)})`
              : winner.kind === 'cash'
              ? `+${formatCoins(winner.amount ?? 0)}`
              : winner.kind === 'food'
              ? winner.label
              : '$0'}
          </div>
        </div>
      )}

      {/* Spin Button */}
      <button
        type="button"
        disabled={!canSpin}
        onClick={handleSpin}
        className="w-full min-h-[50px] py-3 rounded-2xl font-display font-extrabold text-base text-[#041824] border border-[#fef08a]/85 disabled:opacity-45 transition-all cursor-pointer inline-flex items-center justify-center gap-2 active:scale-[0.98]"
        style={{
          background: 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)',
          boxShadow: '0 10px 26px rgba(245,158,11,0.32)',
        }}
        data-testid="fish-wheel-spin-btn"
      >
        <Sparkles className="w-5 h-5" />
        {phase === 'spinning'
          ? L('Çark Dönüyor...', 'Çarx Fırlanır...', 'Spinning...')
          : `${L('Balık Çarkını Çevir', 'Balıq Çarxını Fırlat', 'Spin Fish Wheel')} · ${formatCoins(FISH_WHEEL_COST)}`}
      </button>

      <p className="text-[11px] text-sky-200/70 text-center leading-snug">
        {L(
          'İçerik: Yem (%38) · Nakit $5K–$100K (%38) · Balık (%19, kasa oranları: mor/kırmızı/sarı çok nadir) · $0 Boş (%5). $50K kayıp veya 10 kayıp serisinde $50K garanti!',
          'Məzmun: Yem (38%) · Nağd $5K–$100K (38%) · Balıq (19%, kasa nisbətləri) · $0 Boş (5%). $50K itki və ya 10 uduzmadan sonra $50K zəmanət!',
          'Pool: Food (38%) · Cash $5K–$100K (38%) · Fish (19%, case odds) · $0 Empty (5%). Guaranteed $50K refund after $50K loss or 10 misses!'
        )}
      </p>
    </div>
  );
}
