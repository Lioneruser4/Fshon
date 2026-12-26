import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, FastForward, Fish, HelpCircle, ShoppingBag, Sparkles, X } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { formatCoins, getCaseById, getFoodById, getSpeciesById, RARITIES } from '../game/catalog';
import { LangCode, getText } from '../game/i18n';
import { formatDropChance, formatSpeciesPriceRange, getFoodCaseDropValue, getSpeciesDropChanceInCase, hasVariableCasePrice, isMarketOnlySpecies } from '../game/rules';
import { CaseOpeningResult } from '../game/types';
import { CaseSvg, CoinSvg, FishPreviewIcon } from './FishPreviewIcon';

interface CaseOpeningModalProps {
  opening: CaseOpeningResult;
  balance: number;
  lang: LangCode;
  isCompletelyFull: boolean;
  onAddFishToTank: (speciesId: string, rolledSellPrice?: number) => void;
  onQuickSellLastFish: (speciesId: string) => void;
  onParkPendingFish: (speciesId: string, rolledSellPrice?: number) => void;
  onSellPendingFishNow: (speciesId: string, rolledSellPrice?: number) => void;
  onClaimFood: (foodId: string, qty: number) => void;
  onOpenMarket: () => void;
  onOpenAnother: (caseId: string) => void;
  onClose: () => void;
}

const CARD_W = 138;
const CARD_GAP = 10;
const STEP_W = CARD_W + CARD_GAP;

function FoodOrbIcon({ color, emissiveColor, size = 44 }: { color: string; emissiveColor?: string; size?: number }) {
  return (
    <div
      className="rounded-full flex items-center justify-center shadow-lg"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 34% 32%, #ffffffaa 0%, ${color} 55%, #09131c 100%)`,
        boxShadow: `0 0 18px ${emissiveColor ?? color}88`,
      }}
    >
      <Sparkles className="w-4 h-4 text-white/90" />
    </div>
  );
}

/**
 * CS:GO-style golden mystery card displayed on the roulette strip so gold fish
 * are kept secret until the case finishes opening.
 */
function MysteryGoldCard() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-2 relative">
      <div
        className="w-16 h-16 rounded-2xl border border-amber-300/70 flex items-center justify-center relative"
        style={{
          background: 'radial-gradient(circle at 50% 35%, rgba(250,204,21,0.35), rgba(120,53,15,0.65) 80%)',
          boxShadow: '0 0 18px rgba(250,204,21,0.35)',
        }}
      >
        <Fish className="w-8 h-8 text-amber-200/80" />
        <HelpCircle className="w-5 h-5 text-amber-100 absolute -top-1.5 -right-1.5 bg-[#451a03] rounded-full" />
      </div>
    </div>
  );
}

export function CaseOpeningModal({
  opening,
  balance,
  lang,
  isCompletelyFull,
  onAddFishToTank,
  onQuickSellLastFish,
  onParkPendingFish,
  onSellPendingFishNow,
  onClaimFood,
  onOpenMarket,
  onOpenAnother,
  onClose,
}: CaseOpeningModalProps) {
  const t = getText(lang);
  const [phase, setPhase] = useState<'spinning' | 'revealed'>('spinning');
  const [actionState, setActionState] = useState<'added' | 'sold' | 'claimed' | 'pending_choice' | 'parked'>('added');
  const [fastSpin, setFastSpin] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rafRef = useRef<number>(0);
  const revealTimerRef = useRef<number>(0);
  const lastTickIndexRef = useRef<number>(-1);
  const doneRef = useRef(false);
  const autoGrantedKeyRef = useRef<string | null>(null);
  const fastSpinRef = useRef(fastSpin);
  const progressRef = useRef(0);
  const lastFrameRef = useRef(0);

  fastSpinRef.current = fastSpin;

  const caseDef = useMemo(() => getCaseById(opening.caseId), [opening.caseId]);
  const isFood = opening.kind === 'food';
  const winnerSpecies = useMemo(
    () => (isFood ? null : getSpeciesById(opening.winnerItemId)),
    [isFood, opening.winnerItemId]
  );
  const winnerFood = useMemo(
    () => (isFood ? getFoodById(opening.winnerItemId) : null),
    [isFood, opening.winnerItemId]
  );
  const winnerRarityKey = isFood
    ? (winnerFood?.rarity ?? 'common')
    : (winnerSpecies?.rarity ?? 'common');
  const winnerRarity = RARITIES[winnerRarityKey] ?? RARITIES.common;
  const winnerSellPrice = !isFood && winnerSpecies
    ? (opening.rolledSellPrice ?? winnerSpecies.sellPrice)
    : 0;
  const winnerValue = isFood ? (winnerFood?.packPrice ?? 0) : winnerSellPrice;
  const canOpenAgain = balance >= caseDef.price;
  const isMarketOnly = !isFood && winnerSpecies ? isMarketOnlySpecies(winnerSpecies.id, 'case') : false;
  const winnerDropPct = useMemo(
    () => (!isFood && winnerSpecies ? getSpeciesDropChanceInCase(caseDef, winnerSpecies.id) : 0),
    [caseDef, isFood, winnerSpecies]
  );

  const openingUniqueKey = useMemo(
    () => `${opening.caseId}_${opening.winnerItemId}_${opening.winnerIndex}_${opening.strip[0]?.key ?? ''}`,
    [opening]
  );

  const autoGrantWinner = () => {
    if (autoGrantedKeyRef.current === openingUniqueKey) return;
    autoGrantedKeyRef.current = openingUniqueKey;
    if (isFood && winnerFood) {
      onClaimFood(winnerFood.id, opening.winnerQty);
      setActionState('claimed');
    } else if (winnerSpecies) {
      if (isCompletelyFull) {
        setActionState('pending_choice');
      } else {
        onAddFishToTank(winnerSpecies.id, opening.rolledSellPrice);
        setActionState('added');
      }
    }
  };

  const getExactTargetX = (winnerIdx: number): number => {
    const vpW = viewportRef.current?.clientWidth || 720;
    const cardEl = cardRefs.current[winnerIdx];
    if (cardEl && cardEl.offsetWidth > 0) {
      return cardEl.offsetLeft + cardEl.offsetWidth / 2 - vpW / 2;
    }
    return winnerIdx * STEP_W + CARD_W / 2 - vpW / 2;
  };

  useEffect(() => {
    setPhase('spinning');
    setActionState(isFood ? 'claimed' : 'added');
    if (stripRef.current) {
      stripRef.current.style.transform = 'translate3d(0px, 0, 0)';
    }
    doneRef.current = false;
    lastTickIndexRef.current = -1;
    progressRef.current = 0;
    lastFrameRef.current = performance.now();
    soundEngine.playCaseOpen();

    const jitterNorm = (((opening.winnerIndex * 17) % 24) - 12) / 100;

    const step = (now: number) => {
      if (doneRef.current) return;
      const dt = Math.min(80, Math.max(1, now - lastFrameRef.current));
      lastFrameRef.current = now;

      const durationMs = fastSpinRef.current ? 1100 : 3200;
      progressRef.current = Math.min(1, progressRef.current + dt / durationMs);
      const progress = progressRef.current;

      const vpW = viewportRef.current?.clientWidth || 720;
      const exactCenterX = getExactTargetX(opening.winnerIndex);
      const cardEl = cardRefs.current[opening.winnerIndex];
      const safeJitter = jitterNorm * (cardEl?.offsetWidth || CARD_W) * (1 - Math.pow(progress, 6));
      const targetX = exactCenterX + safeJitter;

      const eased = 1 - Math.pow(1 - progress, 3.8);
      const currentX = eased * targetX;
      if (stripRef.current) {
        stripRef.current.style.transform = `translate3d(${-currentX}px, 0, 0)`;
      }

      const centerSlot = Math.floor((currentX + vpW / 2) / STEP_W);
      if (centerSlot !== lastTickIndexRef.current && centerSlot >= 0) {
        lastTickIndexRef.current = centerSlot;
        soundEngine.playCaseTick(1 - progress);
      }

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        if (stripRef.current) {
          stripRef.current.style.transform = `translate3d(${-exactCenterX}px, 0, 0)`;
        }
        doneRef.current = true;
        autoGrantWinner();
        soundEngine.playCaseReveal(winnerRarity.id, winnerValue);
        revealTimerRef.current = window.setTimeout(() => {
          setPhase('revealed');
        }, 260);
      }
    };

    if (!Array.isArray(opening.strip) || opening.strip.length === 0) {
      doneRef.current = true;
      autoGrantWinner();
      setPhase('revealed');
      return;
    }

    rafRef.current = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(revealTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening]);

  // Safety: if user closes modal while still spinning or before choosing, never lose a paid fish!
  const handleClose = () => {
    if (autoGrantedKeyRef.current !== openingUniqueKey) {
      autoGrantWinner();
      if (!isFood && winnerSpecies && isCompletelyFull) {
        onParkPendingFish(winnerSpecies.id, opening.rolledSellPrice);
      }
    } else if (actionState === 'pending_choice' && !isFood && winnerSpecies) {
      onParkPendingFish(winnerSpecies.id, opening.rolledSellPrice);
    }
    onClose();
  };

  const skipSpin = () => {
    if (doneRef.current) return;
    cancelAnimationFrame(rafRef.current);
    window.clearTimeout(revealTimerRef.current);
    if (stripRef.current) {
      stripRef.current.style.transform = `translate3d(${-getExactTargetX(opening.winnerIndex)}px, 0, 0)`;
    }
    doneRef.current = true;
    progressRef.current = 1;
    autoGrantWinner();
    setPhase('revealed');
    soundEngine.playCaseReveal(winnerRarity.id, winnerValue);
  };

  const handleSell = () => {
    if (actionState === 'sold' || !winnerSpecies || isMarketOnly) return;
    if (actionState === 'pending_choice') {
      setActionState('sold');
      soundEngine.playCoin();
      onSellPendingFishNow(winnerSpecies.id, opening.rolledSellPrice);
      return;
    }
    setActionState('sold');
    soundEngine.playCoin();
    onQuickSellLastFish(winnerSpecies.id);
  };

  const handleParkPending = () => {
    if (actionState !== 'pending_choice' || !winnerSpecies) return;
    setActionState('parked');
    soundEngine.playTap();
    onParkPendingFish(winnerSpecies.id, opening.rolledSellPrice);
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center px-3 sm:px-4 overflow-y-auto overscroll-contain touch-pan-y tg-modal-safe"
      style={{ backgroundColor: 'rgba(3, 14, 24, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label={`${caseDef.name} açılımı`}
    >
      <div
        className="my-auto w-full max-w-4xl max-h-[94dvh] rounded-2xl border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'rgba(8, 28, 44, 0.99)',
          borderColor: phase === 'revealed' ? winnerRarity.borderTint : 'rgba(125, 211, 252, 0.22)',
          boxShadow:
            phase === 'revealed'
              ? `0 24px 80px ${winnerRarity.glowTint}`
              : '0 24px 70px rgba(0,0,0,0.65)',
        }}
      >
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/10">
          <div className="flex items-center gap-3">
            <CaseSvg accent={caseDef.accentColor} className="w-10 h-8" />
            <div>
              <h2 className="font-display font-bold text-lg text-white leading-tight">{caseDef.name}</h2>
              <p className="text-xs text-sky-200/75">
                {phase === 'spinning'
                  ? t.wheelSpinning
                  : `${winnerRarity.csLabel} · ${winnerRarity.label}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 border border-amber-300/35 text-xs font-mono-num font-bold text-[#fde047]">
              <CoinSvg className="w-3.5 h-3.5" />
              {formatCoins(balance)}
            </div>
            {phase === 'spinning' && (
              <button
                type="button"
                onClick={skipSpin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-100 bg-white/10 hover:bg-white/20 cursor-pointer whitespace-nowrap"
              >
                <FastForward className="w-3.5 h-3.5" />
                {t.skip}
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 text-xs text-sky-100/80 px-1.5 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={fastSpin}
                onChange={(e) => setFastSpin(e.target.checked)}
                className="accent-[#f5b727]"
              />
              {t.fast}
            </label>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t.close}
              className="p-2 rounded-lg text-sky-200/80 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {phase === 'spinning' ? (
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-6 sm:py-10">
            <div
              ref={viewportRef}
              className="relative w-full h-44 rounded-xl overflow-hidden border border-sky-200/15"
              style={{ backgroundColor: 'rgba(4, 15, 25, 0.94)' }}
            >
              <div
                className="absolute inset-y-0 left-0 w-24 z-20 pointer-events-none"
                style={{ background: 'linear-gradient(90deg, rgba(4,15,25,0.98), rgba(4,15,25,0))' }}
              />
              <div
                className="absolute inset-y-0 right-0 w-24 z-20 pointer-events-none"
                style={{ background: 'linear-gradient(270deg, rgba(4,15,25,0.98), rgba(4,15,25,0))' }}
              />
              <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] z-30 bg-[#f5b727] shadow-[0_0_14px_rgba(245,183,39,0.9)]" />
              <div
                ref={stripRef}
                className="absolute top-4 bottom-4 left-0 flex items-center"
                style={{
                  gap: `${CARD_GAP}px`,
                  transform: 'translate3d(0px, 0, 0)',
                  willChange: 'transform',
                }}
              >
                {opening.strip.map((slot, idx) => {
                  const r = RARITIES[slot.rarity];
                  if (slot.kind === 'food') {
                    const food = getFoodById(slot.itemId);
                    return (
                      <div
                        key={slot.key}
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        className="shrink-0 h-36 rounded-lg flex flex-col justify-between overflow-hidden border"
                        style={{
                          width: `${CARD_W}px`,
                          background: `linear-gradient(180deg, rgba(16,42,62,0.95) 0%, ${r.bgTint} 100%)`,
                          borderColor: 'rgba(255,255,255,0.12)',
                        }}
                      >
                        <div className="flex-1 flex items-center justify-center p-2">
                          <FoodOrbIcon color={food.color} emissiveColor={food.emissiveColor} size={50} />
                        </div>
                        <div
                          className="px-2.5 py-1.5 border-t"
                          style={{ backgroundColor: 'rgba(5, 19, 31, 0.92)', borderColor: r.color, borderTopWidth: '3px' }}
                        >
                          <div className="text-[11px] font-semibold text-white truncate">{food.name}</div>
                          <div className="text-[10px] font-mono-num" style={{ color: r.color }}>
                            x{slot.grantQty ?? food.packQty}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // CS:GO mystery gold card! Hide identity until opened.
                  if (slot.rarity === 'gold') {
                    return (
                      <div
                        key={slot.key}
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        className="shrink-0 h-36 rounded-lg flex flex-col justify-between overflow-hidden border"
                        style={{
                          width: `${CARD_W}px`,
                          background: 'linear-gradient(180deg, rgba(120,53,15,0.95) 0%, rgba(217,119,6,0.55) 100%)',
                          borderColor: 'rgba(250,204,21,0.55)',
                        }}
                      >
                        <MysteryGoldCard />
                        <div
                          className="px-2.5 py-1.5 border-t text-center"
                          style={{ backgroundColor: 'rgba(30, 14, 4, 0.95)', borderColor: '#facc15', borderTopWidth: '3px' }}
                        >
                          <div className="text-[11px] font-extrabold text-amber-200 truncate">★ ??? ★</div>
                          <div className="text-[10px] text-amber-300/90 font-semibold">Özel Altın Balık</div>
                        </div>
                      </div>
                    );
                  }

                  const sp = getSpeciesById(slot.itemId);
                  return (
                    <div
                      key={slot.key}
                      ref={(el) => {
                        cardRefs.current[idx] = el;
                      }}
                      className="shrink-0 h-36 rounded-lg flex flex-col justify-between overflow-hidden border"
                      style={{
                        width: `${CARD_W}px`,
                        background: `linear-gradient(180deg, rgba(16,42,62,0.95) 0%, ${r.bgTint} 100%)`,
                        borderColor: 'rgba(255,255,255,0.12)',
                      }}
                    >
                      <div className="flex-1 flex items-center justify-center p-2">
                        <FishPreviewIcon species={sp} className="w-24 h-16" />
                      </div>
                      <div
                        className="px-2.5 py-1.5 border-t"
                        style={{ backgroundColor: 'rgba(5, 19, 31, 0.92)', borderColor: r.color, borderTopWidth: '3px' }}
                      >
                        <div className="text-[11px] font-semibold text-white truncate">{sp.name}</div>
                        <div className="text-[10px] font-mono-num" style={{ color: r.color }}>
                          {hasVariableCasePrice(sp)
                            ? formatSpeciesPriceRange(sp, lang)
                            : formatCoins(sp.sellPrice)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="text-center text-xs text-sky-200/70 mt-4">
              ★ Altın balıklar açılımda gizli tutulur ve durduğunda ortaya çıkar.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col items-center text-center reveal-pop">
            <div
              className="w-full max-w-md rounded-2xl p-6 border mb-5"
              style={{
                background: `radial-gradient(circle at 50% 35%, ${winnerRarity.glowTint}, rgba(8, 28, 44, 0.95) 72%)`,
                borderColor: winnerRarity.borderTint,
              }}
            >
              <div className="text-xs font-semibold tracking-wider mb-1" style={{ color: winnerRarity.color }}>
                {winnerRarity.csLabel} · {winnerRarity.label}
              </div>
              <h3 className="font-display font-extrabold text-3xl text-white mb-4">
                {isFood ? `${winnerFood?.name ?? 'Yem'} (x${opening.winnerQty})` : (winnerSpecies?.name ?? 'Balık')}
              </h3>
              <div className="flex justify-center py-3">
                {isFood && winnerFood ? (
                  <FoodOrbIcon color={winnerFood.color} emissiveColor={winnerFood.emissiveColor} size={86} />
                ) : winnerSpecies ? (
                  <FishPreviewIcon species={winnerSpecies} className="w-56 h-36" />
                ) : null}
              </div>
              {isFood && winnerFood ? (
                <div className="mt-3 text-sm text-sky-100/85 font-mono-num">
                  +{winnerFood.hungerRestore} tokluk · +{Math.round(winnerFood.growthGain * 100)}% büyüme
                  <div className="mt-1.5 text-xs font-bold text-emerald-300">
                    Otomatik envantere eklendi · Değer: {formatCoins(getFoodCaseDropValue(winnerFood, opening.winnerQty))}
                  </div>
                </div>
              ) : winnerSpecies ? (
                <div className="mt-3 flex flex-col items-center gap-1.5 text-sm text-sky-100/85 font-mono-num">
                  <div className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-amber-200 bg-amber-950/55 border border-amber-400/35 rounded-full px-3 py-0.5">
                    <span>
                      {lang === 'en'
                        ? `Drop chance: ${formatDropChance(winnerDropPct)}`
                        : lang === 'az'
                        ? `Çıxma ehtimalı: ${formatDropChance(winnerDropPct)}`
                        : `Çıkma olasılığı: ${formatDropChance(winnerDropPct)}`}
                    </span>
                  </div>
                  {!isMarketOnly && (
                    <>
                      <div className="flex items-center justify-center gap-4 mt-0.5">
                        <span className="inline-flex items-center gap-1.5">
                          <CoinSvg className="w-4 h-4" />
                          {t.sell}: {formatCoins(winnerSellPrice)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{t.eggValue}: {formatCoins(winnerSpecies!.eggValue)}</span>
                      </div>
                      {hasVariableCasePrice(winnerSpecies!) && (
                        <div className="text-[11px] text-sky-200/80 font-mono-num">
                          {formatSpeciesPriceRange(winnerSpecies!, lang)}
                        </div>
                      )}
                    </>
                  )}
                  {actionState === 'pending_choice' ? (
                    <div className="text-xs font-bold text-amber-200 bg-red-950/75 border border-red-400/50 rounded-lg px-3.5 py-2 mt-1 font-sans leading-relaxed">
                      {lang === 'en'
                        ? 'Aquarium and Storage are full — no space! Sell it now or Hold it to claim after making space.'
                        : lang === 'az'
                        ? 'Akvarium və Anbar doludur — yeriniz yoxdur! İndi sat və ya beklet (sonra yer açıb götür).'
                        : 'Akvaryum ve Depo dolu — yeriniz yok! Şimdi sat veya beklet (yer açınca tekrar al).'}
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5 mt-1">
                      {actionState === 'parked' ? (
                        <Clock className="w-3.5 h-3.5 text-amber-300" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      {actionState === 'sold'
                        ? (lang === 'en'
                          ? `Sold (+${formatCoins(winnerSellPrice)})`
                          : `Satıldı (+${formatCoins(winnerSellPrice)})`)
                        : actionState === 'parked'
                        ? (lang === 'en'
                          ? 'Held safely in pending list (Aquarium tab)'
                          : lang === 'az'
                          ? 'Gözləmə siyahısına saxlanıldı (Akvarium bölməsi)'
                          : 'Bekletme listesine alındı (Akvaryum sekmesi)')
                        : (lang === 'en'
                          ? 'Auto-added to Aquarium / Storage'
                          : lang === 'az'
                          ? 'Akvariuma / Anbara avtomatik əlavə edildi'
                          : 'Akvaryuma / Depoya otomatik eklendi')}
                    </div>
                  )}
                  {isMarketOnly ? (
                    <div className="text-xs text-amber-200 bg-amber-950/65 border border-amber-400/45 rounded-lg px-3.5 py-2 mt-1 font-sans leading-relaxed">
                      {lang === 'en'
                        ? 'Ultra-rare trophy! Cannot be sold to the game — only on the Online Market for any price.'
                        : lang === 'az'
                        ? 'Ən nadir növ! Oyunun özünə satıla bilməz — yalnız Onlayn Bazarda istədiyin qiymətə sata bilərsən.'
                        : 'En nadir tür! Oyunun kendisine satılamaz — sadece Online Pazarda istediğin fiyata satabilirsin.'}
                    </div>
                  ) : winnerSpecies!.rarity === 'gold' ? (
                    <div className="text-xs text-amber-100 bg-amber-950/65 border border-amber-400/45 rounded-lg px-3.5 py-2 mt-1 font-sans leading-relaxed">
                      {lang === 'en'
                        ? `You can sell this to the game for ${formatCoins(winnerSellPrice)}, or list it on the Market for any price.`
                        : lang === 'az'
                        ? `Bunu oyunun özünə ${formatCoins(winnerSellPrice)} qarşılığında sata bilərsən və ya Bazarda istədiyin qiymətə sata bilərsən.`
                        : `Bunu oyunun kendisine ${formatCoins(winnerSellPrice)} karşılığında satabilirsin veya Pazarda istediğin fiyata satabilirsin.`}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {!isFood && winnerSpecies && actionState === 'pending_choice' ? (
                <>
                  {!isMarketOnly && (
                    <button
                      type="button"
                      onClick={handleSell}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-sm text-[#081f14] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer whitespace-nowrap"
                    >
                      <CoinSvg className="w-4 h-4" />
                      {lang === 'en' ? 'Sell' : 'Sat'} ({formatCoins(winnerSellPrice)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleParkPending}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-sm text-[#041824] bg-amber-400 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                  >
                    <Clock className="w-4 h-4" />
                    {lang === 'en' ? 'Hold for Later' : lang === 'az' ? 'Gözlət (Saxla)' : 'Beklet (Sakla)'}
                  </button>
                </>
              ) : !isFood && winnerSpecies && actionState !== 'sold' && actionState !== 'parked' && (
                isMarketOnly ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onOpenMarket();
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-sm text-[#041824] bg-amber-400 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {lang === 'en' ? 'Sell on Market' : lang === 'az' ? 'Bazarda Sat' : 'Pazarda Sat'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSell}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-sm text-[#081f14] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer whitespace-nowrap"
                    >
                      <CoinSvg className="w-4 h-4" />
                      {lang === 'en' ? 'Sell' : 'Sat'} ({formatCoins(winnerSellPrice)})
                    </button>
                    {winnerSpecies.rarity === 'gold' && (
                      <button
                        type="button"
                        onClick={() => {
                          handleClose();
                          onOpenMarket();
                        }}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-sm text-[#041824] bg-amber-400 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        {lang === 'en' ? 'Sell on Market' : lang === 'az' ? 'Bazarda Sat' : 'Pazarda Sat'}
                      </button>
                    )}
                  </>
                )
              )}

              <button
                type="button"
                disabled={!canOpenAgain || actionState === 'pending_choice'}
                onClick={() => onOpenAnother(caseDef.id)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-sm text-[#081726] bg-[#fbbf24] hover:bg-[#fde047] disabled:bg-slate-700 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed transition whitespace-nowrap"
              >
                {t.openAgain} ({formatCoins(caseDef.price)})
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
