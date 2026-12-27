import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Check, FastForward, Fish, HelpCircle, Home, RefreshCw, Sparkles, Square } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { DECOR_CATALOG, RARITIES, formatCoins, getDecorById, getFoodById, getSpeciesById } from '../game/catalog';
import {
  FISH_WHEEL_COST,
  FishWheelItem,
  FishWheelPityStatus,
  FishWheelSpinResult,
} from '../game/fishWheel';
import { LangCode } from '../game/i18n';
import { isMarketOnlySpecies } from '../game/rules';
import { CoinSvg, FishPreviewIcon } from './FishPreviewIcon';

interface FishWheelPanelProps {
  balance: number;
  lang: LangCode;
  pity: FishWheelPityStatus;
  ownedDecorIds: string[];
  onSpinStateChange: (spinning: boolean) => void;
  onRequestSpin: () => FishWheelSpinResult | null;
  onClaimReward: (result: FishWheelSpinResult) => void;
  onSellFishReward?: (ticketId: string, speciesId: string) => boolean;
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
      ) : item.kind === 'decor' && item.decorId ? (() => {
        const dc = getDecorById(item.decorId);
        return (
          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 px-2">
            <div
              className="w-13 h-13 rounded-2xl border flex items-center justify-center"
              style={{
                borderColor: `${dc.accentColor}aa`,
                background: `radial-gradient(circle at 35% 30%, ${dc.accentColor}55, rgba(6,24,38,0.85))`,
                boxShadow: `0 0 18px ${dc.accentColor}55`,
              }}
            >
              <Home className="w-6 h-6 text-white" />
            </div>
            <div className="text-[10px] font-extrabold uppercase tracking-wide" style={{ color: rarity.color }}>
              Dekor
            </div>
          </div>
        );
      })() : item.kind === 'cash' ? (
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
            : item.kind === 'decor' && item.decorId
            ? getDecorById(item.decorId).name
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
            : item.kind === 'decor'
            ? `${rarity.label} Dekor · ${formatCoins(item.estimatedValue)}`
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
  ownedDecorIds,
  onSpinStateChange,
  onRequestSpin,
  onClaimReward,
  onSellFishReward,
}: FishWheelPanelProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);

  const [activeResult, setActiveResult] = useState<FishWheelSpinResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'revealed'>('idle');
  const [fastMode, setFastMode] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const [soldTicketId, setSoldTicketId] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number>(0);
  const autoTimerRef = useRef<number>(0);
  const autoSpinRef = useRef(false);
  const fastModeRef = useRef(false);
  const balanceRef = useRef(balance);
  const lastTickIdxRef = useRef<number>(-1);
  const claimedTicketRef = useRef<string | null>(null);
  const pendingClaimRef = useRef<FishWheelSpinResult | null>(null);
  const onClaimRef = useRef(onClaimReward);
  const onRequestSpinRef = useRef(onRequestSpin);
  const spinningRef = useRef(false);
  onClaimRef.current = onClaimReward;
  onRequestSpinRef.current = onRequestSpin;
  balanceRef.current = balance;
  fastModeRef.current = fastMode;

  // Showcase strip when idle — only displays unowned decors so owned items never tease
  const idlePreview = useMemo<FishWheelItem[]>(() => {
    const ownedSet = new Set(ownedDecorIds ?? []);
    const unownedDecor = DECOR_CATALOG.find((d) => d.price > 0 && !ownedSet.has(d.id));
    const samples: FishWheelItem[] = [
      { id: 'p1', kind: 'fish', rarity: 'rare', speciesId: 'blue_tang', estimatedValue: 100000, label: 'Mavi Tang' },
      { id: 'p2', kind: 'cash', rarity: 'common', amount: 5000, estimatedValue: 5000, label: '$5,000' },
      { id: 'p3', kind: 'fish', rarity: 'epic', speciesId: 'lionfish', estimatedValue: 158000, label: 'Aslan Balığı' },
      unownedDecor
        ? { id: 'p4d', kind: 'decor', rarity: unownedDecor.rarity, decorId: unownedDecor.id, estimatedValue: unownedDecor.price, label: unownedDecor.name }
        : { id: 'p4', kind: 'fish', rarity: 'rare', speciesId: 'pufferfish', estimatedValue: 134000, label: 'Balon Balığı' },
      { id: 'p5', kind: 'food', rarity: 'common', foodId: 'food_basic', foodQty: 12, estimatedValue: 24, label: 'Standart Yem' },
      { id: 'p6', kind: 'cash', rarity: 'gold', amount: 100000, estimatedValue: 100000, label: '$100,000' },
      { id: 'p7', kind: 'fish', rarity: 'legendary', speciesId: 'manta_ray', estimatedValue: 198000, label: 'Dev Manta Vatozu' },
      { id: 'p8', kind: 'fish', rarity: 'common', speciesId: 'goldfish', estimatedValue: 120, label: 'Japon Balığı' },
      { id: 'p9', kind: 'cash', rarity: 'legendary', amount: 50000, estimatedValue: 50000, label: '$50,000' },
      { id: 'p10', kind: 'empty', rarity: 'common', amount: 0, estimatedValue: 0, label: '$0' },
    ];
    return samples;
  }, [ownedDecorIds]);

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
      window.clearTimeout(autoTimerRef.current);
      autoSpinRef.current = false;
      spinningRef.current = false;
      if (pendingClaimRef.current) {
        flushClaim(pendingClaimRef.current);
      }
      onSpinStateChange(false);
    };
  }, [onSpinStateChange]);

  const stopAutoSpin = () => {
    autoSpinRef.current = false;
    setAutoSpin(false);
    window.clearTimeout(autoTimerRef.current);
  };

  const handleSpin = () => {
    if (spinningRef.current || balanceRef.current < FISH_WHEEL_COST) {
      if (balanceRef.current < FISH_WHEEL_COST) stopAutoSpin();
      return;
    }
    const res = onRequestSpinRef.current();
    if (!res) {
      stopAutoSpin();
      return;
    }

    spinningRef.current = true;
    setSoldTicketId(null);
    setActiveResult(res);
    setPhase('spinning');
    onSpinStateChange(true);
    pendingClaimRef.current = res;
    claimedTicketRef.current = null;
    lastTickIdxRef.current = -1;

    requestAnimationFrame(() => {
      const vpW = viewportRef.current?.clientWidth || 780;
      const centerOffset = vpW / 2 - CARD_W / 2;
      const jitter = (Math.random() - 0.5) * (CARD_W * 0.42);
      const targetX = res.winnerIndex * STEP_W - centerOffset + jitter;
      const startX = Math.max(0, 2 * STEP_W - centerOffset);
      const durationMs = fastModeRef.current
        ? 900
        : autoSpinRef.current
        ? 1850
        : 2900;
      const startedAt = performance.now();

      const finish = () => {
        if (stripRef.current) {
          stripRef.current.style.transform = `translate3d(${-targetX}px, 0, 0)`;
        }
        spinningRef.current = false;
        setPhase('revealed');
        onSpinStateChange(false);
        flushClaim(res);

        const val = res.winner.kind === 'cash' ? res.winner.amount ?? 0 : res.winner.estimatedValue;
        if (res.winner.kind !== 'empty') {
          soundEngine.playCaseReveal(res.winner.rarity, val);
        }

        if (autoSpinRef.current) {
          window.clearTimeout(autoTimerRef.current);
          autoTimerRef.current = window.setTimeout(() => {
            if (!autoSpinRef.current) return;
            if (balanceRef.current < FISH_WHEEL_COST) {
              stopAutoSpin();
              return;
            }
            handleSpin();
          }, fastModeRef.current ? 75 : 150);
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

  const toggleAutoSpin = () => {
    if (autoSpinRef.current) {
      stopAutoSpin();
      return;
    }
    if (balanceRef.current < FISH_WHEEL_COST) return;
    autoSpinRef.current = true;
    setAutoSpin(true);
    if (!spinningRef.current) {
      handleSpin();
    }
  };

  const displayItems = activeResult ? activeResult.strip : idlePreview;
  const isRevealed = phase === 'revealed';
  const canSpin = phase !== 'spinning' && balance >= FISH_WHEEL_COST;
  const winner = activeResult?.winner ?? null;
  const winnerRarity = winner ? RARITIES[winner.rarity] ?? RARITIES.common : RARITIES.common;
  const isWinnerMarketOnly =
    winner && winner.kind === 'fish' && winner.speciesId
      ? isMarketOnlySpecies(winner.speciesId, 'case')
      : false;
  const isSold = Boolean(activeResult && soldTicketId === activeResult.ticketId);

  return (
    <div className="w-full space-y-4">
      {/* Top Info */}
      <div className="rounded-2xl border border-[#fde047]/35 bg-[#092438] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200/80">
            {L('Çevirme Ücreti', 'Fırlatma Qiyməti', 'Spin Cost')}
          </div>
          <div className="font-mono-num font-extrabold text-lg text-[#fde047]">
            {formatCoins(FISH_WHEEL_COST)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!autoSpin && balance < FISH_WHEEL_COST}
            onClick={toggleAutoSpin}
            className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors ${
              autoSpin
                ? 'bg-rose-500 border-rose-300 text-white'
                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/35'
            }`}
          >
            {autoSpin ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                {L('Durdur', 'Dayandır', 'Stop')}
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                {L('Oto Aç', 'Avto Aç', 'Auto')}
              </>
            )}
          </button>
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
      </div>

      {/* Wide CS:GO-style Horizontal Strip (5–6 big cards visible!) */}
      <div className="relative rounded-3xl border-2 border-[#f5b727]/55 bg-[#041320] overflow-hidden py-4">
        <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center justify-between">
          <div className="w-0 h-0 border-l-[11px] border-r-[11px] border-t-[16px] border-l-transparent border-r-transparent border-t-[#fde047]" />
          <div className="w-[3px] flex-1 bg-[#fde047] shadow-[0_0_12px_#fde047]" />
          <div className="w-0 h-0 border-l-[11px] border-r-[11px] border-b-[16px] border-l-transparent border-r-transparent border-b-[#fde047]" />
        </div>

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
            {winner.kind === 'empty'
              ? L('Boş Geldi', 'Boş Gəldi', 'Missed')
              : activeResult.isShockWin
              ? L('⚡ NADİR ÖDÜL! ⚡', '⚡ NADİR MÜKAFAT! ⚡', '⚡ RARE DROP! ⚡')
              : L('Kazandın!', 'Qazandın!', 'You Won!')}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-0.5">
            <div className="font-display font-extrabold text-lg sm:text-xl text-white">
              {winner.kind === 'fish' && winner.speciesId
                ? `${getSpeciesById(winner.speciesId).name} (${formatCoins(winner.estimatedValue)})`
                : winner.kind === 'decor' && winner.decorId
                ? `${getDecorById(winner.decorId).name} (${L('Dekor', 'Dekor', 'Decor')})`
                : winner.kind === 'cash'
                ? `+${formatCoins(winner.amount ?? 0)}`
                : winner.kind === 'food'
                ? winner.label
                : '$0'}
            </div>
            {winner.kind === 'fish' && winner.speciesId && onSellFishReward && !isWinnerMarketOnly && (
              isSold ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-500/20 border border-emerald-400/45 text-emerald-200">
                  <Check className="w-3 h-3" />
                  {L('Satıldı', 'Satıldı', 'Sold')}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const ok = onSellFishReward(activeResult.ticketId, winner.speciesId!);
                    if (ok) setSoldTicketId(activeResult.ticketId);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/65 text-emerald-100 cursor-pointer active:scale-[0.95] transition-colors"
                >
                  {L('Sat', 'Sat', 'Sell')} · +{formatCoins(winner.estimatedValue)}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Spin Button */}
      <button
        type="button"
        disabled={autoSpin ? false : !canSpin}
        onClick={autoSpin ? stopAutoSpin : handleSpin}
        className="w-full min-h-[50px] py-3 rounded-2xl font-display font-extrabold text-base border disabled:opacity-45 transition-all cursor-pointer inline-flex items-center justify-center gap-2 active:scale-[0.98]"
        style={{
          color: autoSpin ? '#ffffff' : '#041824',
          borderColor: autoSpin ? '#fca5a5' : 'rgba(254, 240, 138, 0.85)',
          background: autoSpin
            ? 'linear-gradient(180deg, #f43f5e 0%, #be123c 100%)'
            : 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)',
          boxShadow: autoSpin
            ? '0 10px 26px rgba(244,63,94,0.3)'
            : '0 10px 26px rgba(245,158,11,0.32)',
        }}
        data-testid="fish-wheel-spin-btn"
      >
        {autoSpin ? (
          <>
            <Square className="w-4 h-4 fill-current" />
            {L('Oto Açmayı Durdur', 'Avto Açmanı Dayandır', 'Stop Auto-Spin')}
          </>
        ) : (
          <>
            <Sparkles className="w-5 h-5" />
            {phase === 'spinning'
              ? L('Çark Dönüyor...', 'Çarx Fırlanır...', 'Spinning...')
              : `${L('Balık Çarkını Çevir', 'Balıq Çarxını Fırlat', 'Spin Fish Wheel')} · ${formatCoins(FISH_WHEEL_COST)}`}
          </>
        )}
      </button>

      <p className="text-[11px] text-sky-200/70 text-center leading-snug">
        {L(
          'İçerik: Balıklar · Dekorlar · Yemler · Nakit $5K–$100K',
          'Məzmun: Balıqlar · Dekorlar · Yemlər · Nağd $5K–$100K',
          'Contains: Fish · Decors · Food · Cash $5K–$100K'
        )}
      </p>
    </div>
  );
}
