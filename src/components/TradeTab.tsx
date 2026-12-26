import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Sparkles } from 'lucide-react';
import { RARITIES, formatCoins, getSpeciesById } from '../game/catalog';
import { LangCode, rarityLabel } from '../game/i18n';
import {
  getFishSellValue,
  TRADE_UP_TIERS,
  type TradeUpInputRarity,
  type TradeUpResult,
} from '../game/rules';
import { soundEngine } from '../game/audio';
import { GameSaveData } from '../game/types';
import { FishPreviewIcon } from './FishPreviewIcon';

type OkResult = Extract<TradeUpResult, { ok: true }>;

interface TradeTabProps {
  save: GameSaveData;
  lang: LangCode;
  onTradeUp: (fishUids: string[]) => TradeUpResult;
}

export function TradeTab({ save, lang, onTradeUp }: TradeTabProps) {
  const [tier, setTier] = useState<TradeUpInputRarity>('rare');
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<OkResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'result'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const tierDef = TRADE_UP_TIERS[tier];
  const pool = [...save.fish, ...(save.storedFish ?? [])]
    .filter((f) => {
      if (f.source === 'starter') return false;
      return getSpeciesById(f.speciesId).rarity === tierDef.inputRarity;
    })
    .sort((a, b) => getFishSellValue(b) - getFishSellValue(a));

  const selectedValid = selected.filter((uid) => pool.some((f) => f.uid === uid)).slice(0, 5);
  const selectedFish = selectedValid
    .map((uid) => pool.find((f) => f.uid === uid))
    .filter((f): f is (typeof pool)[number] => Boolean(f));
  const totalValue = selectedFish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const ready = selectedFish.length === 5 && phase === 'idle';

  const toggleFish = (uid: string) => {
    if (phase !== 'idle') return;
    soundEngine.playTap();
    setResult(null);
    setSelected((prev) => {
      const valid = prev.filter((x) => pool.some((f) => f.uid === x));
      if (valid.includes(uid)) return valid.filter((x) => x !== uid);
      if (valid.length >= 5) return valid;
      return [...valid, uid];
    });
  };

  const handleTrade = () => {
    if (!ready) return;
    const res = onTradeUp(selectedValid);
    if (!res.ok) return;
    setSelected([]);
    setResult(res);
    setPhase('spinning');
    timerRef.current = window.setTimeout(() => {
      setPhase('result');
      soundEngine.playTradeComplete();
    }, 850);
  };

  const resetResult = () => {
    if (phase === 'spinning') return;
    setResult(null);
    setPhase('idle');
  };

  return (
    <div className="space-y-3">
      {/* Rarity tier selector */}
      <div className="flex flex-wrap gap-2">
        {(['rare', 'epic'] as const).map((tierId) => {
          const tDef = TRADE_UP_TIERS[tierId];
          const active = tier === tierId;
          return (
            <button
              key={tierId}
              type="button"
              data-testid={`trade-tier-${tierId}`}
              disabled={phase === 'spinning'}
              onClick={() => {
                soundEngine.playTap();
                setTier(tierId);
                setSelected([]);
                setResult(null);
                setPhase('idle');
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer border transition-all disabled:opacity-50"
              style={{
                backgroundColor: active ? '#f5b727' : 'rgba(255,255,255,0.08)',
                borderColor: active ? '#fef08a' : 'rgba(186,230,253,0.25)',
                color: active ? '#041824' : '#e0f2fe',
              }}
            >
              {rarityLabel(tDef.inputRarity, lang)} → {rarityLabel(tDef.outputRarity, lang)}
            </button>
          );
        })}
      </div>

      {/* CENTER TRADE CONTRACT */}
      {phase === 'result' && result ? (
        <div
          className="trade-reveal-pop relative rounded-2xl p-4 border-2 flex flex-col items-center text-center gap-2 overflow-hidden"
          style={{
            borderColor: RARITIES[result.species.rarity].borderTint,
            background: `radial-gradient(circle at 50% 20%, ${RARITIES[result.species.rarity].bgTint} 0%, rgba(5,20,33,0.96) 72%)`,
            boxShadow: `0 0 32px ${RARITIES[result.species.rarity].glowTint}, inset 0 1px 0 rgba(255,255,255,0.12)`,
          }}
          data-testid="trade-result"
        >
          <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-sky-100/80">
            {lang === 'en' ? 'Trade complete' : lang === 'az' ? 'Dəyişmə tamamlandı' : 'Takas tamamlandı'}
          </div>
          <div
            className="w-28 h-20 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}
          >
            <FishPreviewIcon species={result.species} className="w-28 h-20" />
          </div>
          <div className="font-display font-extrabold text-lg text-white leading-tight">
            {result.species.name}
          </div>
          <div className="text-[11px] font-bold" style={{ color: RARITIES[result.species.rarity].color }}>
            {rarityLabel(result.species.rarity, lang)}
            {result.placement === 'storage'
              ? ` · ${lang === 'en' ? 'Stored' : lang === 'az' ? 'Anbara' : 'Depoya'} eklendi`
              : ''}
          </div>
          <div className="font-mono-num font-extrabold text-base text-[#fde047] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" />
            {formatCoins(result.outputValue)}
          </div>
          <button
            type="button"
            onClick={resetResult}
            className="mt-1 px-5 py-2 rounded-xl text-xs font-extrabold text-[#041824] bg-[#4ade80] hover:bg-[#86efac] cursor-pointer active:scale-[0.97] transition-transform"
          >
            {lang === 'en' ? 'New trade' : lang === 'az' ? 'Yeni dəyişmə' : 'Yeni Takas'}
          </button>
        </div>
      ) : (
        <div
          className="rounded-2xl p-3 border-2 flex flex-col items-center gap-2.5"
          style={{
            borderColor: selectedFish.length > 0 ? '#f5b727' : 'rgba(186,230,253,0.22)',
            background:
              selectedFish.length > 0
                ? 'radial-gradient(circle at 50% 0%, rgba(245,183,39,0.16) 0%, rgba(6,25,40,0.96) 70%)'
                : 'rgba(6, 25, 40, 0.82)',
          }}
        >
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-200/80">
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#fde047]" />
            {lang === 'en' ? 'Trade contract' : lang === 'az' ? 'Dəyişmə müqaviləsi' : 'Takas Sözleşmesi'}
            <span className="font-mono-num text-[#fde047]">{selectedFish.length}/5</span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 w-full max-w-[420px]">
            {[0, 1, 2, 3, 4].map((slot) => {
              const fish = selectedFish[slot];
              if (!fish) {
                return (
                  <div
                    key={`empty-${slot}`}
                    className="trade-slot-in aspect-square rounded-xl border-2 border-dashed border-sky-200/25 flex items-center justify-center text-sky-200/35 text-lg font-bold"
                  >
                    +
                  </div>
                );
              }
              const sp = getSpeciesById(fish.speciesId);
              const r = RARITIES[sp.rarity];
              return (
                <button
                  key={fish.uid}
                  type="button"
                  onClick={() => toggleFish(fish.uid)}
                  title={`${sp.name} · ${formatCoins(getFishSellValue(fish))}`}
                  className="trade-slot-in relative aspect-square rounded-xl border-2 overflow-hidden cursor-pointer active:scale-95 transition-transform"
                  style={{
                    borderColor: r.borderTint,
                    background: `radial-gradient(circle at 50% 35%, ${r.bgTint} 0%, rgba(6,24,38,0.95) 85%)`,
                  }}
                >
                  <FishPreviewIcon species={sp} className="absolute inset-0 w-full h-full" />
                </button>
              );
            })}
          </div>

          {phase === 'spinning' ? (
            <div className="trade-pulse px-4 py-2.5 rounded-xl text-xs font-extrabold text-[#fde047] border border-[#fde047]/40 bg-[#f5b727]/10">
              {lang === 'en' ? 'Trading...' : lang === 'az' ? 'Dəyişilir...' : 'Takas yapılıyor...'}
            </div>
          ) : (
            <>
              <div className="text-[11px] font-mono-num text-sky-100/80">
                {lang === 'en' ? 'Total value' : lang === 'az' ? 'Ümumi dəyər' : 'Toplam değer'}:{' '}
                <strong className="text-[#fde047]">{formatCoins(totalValue)}</strong>
              </div>
              <button
                type="button"
                data-testid="trade-submit-btn"
                disabled={!ready}
                onClick={handleTrade}
                className="w-full max-w-[320px] px-4 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                style={{
                  backgroundColor: ready ? '#f5b727' : 'rgba(148,163,184,0.25)',
                  color: ready ? '#041824' : '#cbd5e1',
                  boxShadow: ready ? '0 6px 18px rgba(245,183,39,0.35)' : 'none',
                }}
              >
                {lang === 'en' ? 'TRADE (5 → 1)' : lang === 'az' ? 'DƏYİŞ (5 → 1)' : 'TAKAS ET (5 → 1)'}
              </button>
            </>
          )}
        </div>
      )}

      {/* INVENTORY GRID: all owned fish of this rarity, 4 per row */}
      <div className="flex items-center justify-between">
        <div className="text-xs font-display font-extrabold text-white">
          {lang === 'en' ? 'My fish' : lang === 'az' ? 'Balıqlarım' : 'Balıklarım'}{' '}
          <span className="font-mono-num text-sky-200/70">({pool.length})</span>
        </div>
        <div className="text-[10px] text-sky-200/65">
          {lang === 'en'
            ? 'Tap a fish to add it to the contract'
            : lang === 'az'
            ? 'Müqaviləyə əlavə etmək üçün balığa toxun'
            : 'Sözleşmeye eklemek için balığa dokun'}
        </div>
      </div>

      {pool.length < 5 ? (
        <div className="rounded-xl p-4 text-center text-xs text-sky-100/75 border border-sky-200/15 bg-[#0b273c]/60">
          {lang === 'en'
            ? `You need at least 5 ${rarityLabel(tierDef.inputRarity, lang)} fish to trade.`
            : lang === 'az'
            ? `Dəyişmək üçün ən azı 5 ${rarityLabel(tierDef.inputRarity, lang)} balıq lazımdır.`
            : `Takas için en az 5 ${rarityLabel(tierDef.inputRarity, lang)} balık gerekir.`}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2" data-testid="trade-fish-grid">
          {pool.map((fish) => {
            const sp = getSpeciesById(fish.speciesId);
            const r = RARITIES[sp.rarity];
            const value = getFishSellValue(fish);
            const isSelected = selectedValid.includes(fish.uid);
            const isLocked = !isSelected && selectedFish.length >= 5;
            return (
              <button
                key={fish.uid}
                type="button"
                disabled={isLocked || phase !== 'idle'}
                onClick={() => toggleFish(fish.uid)}
                className="relative rounded-xl p-1.5 border flex flex-col items-center gap-0.5 text-center cursor-pointer transition-all active:scale-[0.96] disabled:opacity-35 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: isSelected ? 'rgba(34, 80, 60, 0.95)' : 'rgba(11, 36, 54, 0.92)',
                  borderColor: isSelected ? '#4ade80' : r.borderTint,
                  boxShadow: isSelected ? '0 0 0 2px #4ade80' : 'none',
                }}
              >
                <div className="w-full h-10 sm:h-12 rounded-lg overflow-hidden">
                  <FishPreviewIcon species={sp} className="w-full h-full" />
                </div>
                <div className="w-full text-[9px] sm:text-[10px] font-bold text-white truncate leading-tight">
                  {sp.name}
                </div>
                <div className="w-full text-[9px] sm:text-[10px] font-mono-num text-[#fde047] leading-none">
                  {formatCoins(value)}
                </div>
                {isSelected && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#4ade80] text-[#041824] flex items-center justify-center shadow">
                    <Check className="w-3 h-3" strokeWidth={3.5} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
