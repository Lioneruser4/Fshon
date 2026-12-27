import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Sparkles } from 'lucide-react';
import { RARITIES, formatCoins, getSpeciesById } from '../game/catalog';
import { LangCode, rarityLabel } from '../game/i18n';
import {
  getFishSellValue,
  type TradeUpInputRarity,
  type TradeUpResult,
} from '../game/rules';
import { soundEngine } from '../game/audio';
import { GameSaveData } from '../game/types';
import { FishPreviewIcon } from './FishPreviewIcon';

type OkResult = Extract<TradeUpResult, { ok: true }>;
type FilterMode = 'all' | TradeUpInputRarity;

const FILTER_OPTIONS: FilterMode[] = ['all', 'common', 'rare', 'epic', 'legendary', 'gold'];

interface TradeTabProps {
  save: GameSaveData;
  lang: LangCode;
  onTradeUp: (fishUids: string[]) => TradeUpResult;
}

export function TradeTab({ save, lang, onTradeUp }: TradeTabProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);

  const [filter, setFilter] = useState<FilterMode>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<OkResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'result'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const allTradeable = [...save.fish, ...(save.storedFish ?? [])]
    .filter((f) => f.source !== 'starter')
    .sort((a, b) => getFishSellValue(b) - getFishSellValue(a));

  const visiblePool = filter === 'all'
    ? allTradeable
    : allTradeable.filter((f) => getSpeciesById(f.speciesId).rarity === filter);

  const selectedValid = selected.filter((uid) => allTradeable.some((f) => f.uid === uid)).slice(0, 5);
  const selectedFish = selectedValid
    .map((uid) => allTradeable.find((f) => f.uid === uid))
    .filter((f): f is (typeof allTradeable)[number] => Boolean(f));
  const totalValue = selectedFish.reduce((sum, f) => sum + getFishSellValue(f), 0);
  const ready = selectedFish.length === 5 && phase === 'idle';

  const toggleFish = (uid: string) => {
    if (phase !== 'idle') return;
    setResult(null);
    setSelected((prev) => {
      const valid = prev.filter((x) => allTradeable.some((f) => f.uid === x));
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
      // Only play crisp 0.5s CS:GO rare sound for purple (epic) and above
      soundEngine.playCaseReveal(res.species.rarity, res.outputValue);
    }, 850);
  };

  const resetResult = () => {
    if (phase === 'spinning') return;
    setResult(null);
    setPhase('idle');
  };

  return (
    <div className="space-y-3">
      {/* Rarity filter selector: ALL (mixed) + White / Blue / Purple / Red / Gold */}
      <div className="flex flex-wrap gap-1.5">
        {FILTER_OPTIONS.map((mode) => {
          const active = filter === mode;
          const accent = mode === 'all' ? '#f5b727' : RARITIES[mode].color;
          const label = mode === 'all' ? L('Tümü', 'Hamısı', 'All') : rarityLabel(mode, lang);
          return (
            <button
              key={mode}
              type="button"
              data-testid={`trade-tier-${mode}`}
              disabled={phase === 'spinning'}
              onClick={() => {
                setFilter(mode);
                setResult(null);
                setPhase('idle');
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer border transition-all disabled:opacity-50"
              style={{
                backgroundColor: active ? accent : 'rgba(255,255,255,0.08)',
                borderColor: active ? '#ffffffaa' : `${accent}66`,
                color: active ? '#041824' : '#e0f2fe',
              }}
            >
              {label}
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
            {L('Takas tamamlandı', 'Dəyişmə tamamlandı', 'Trade complete')}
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
              ? ` · ${L('Depoya eklendi', 'Anbara əlavə edildi', 'Stored')}`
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
            {L('Yeni Takas', 'Yeni dəyişmə', 'New trade')}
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
            {L('Takas Sözleşmesi', 'Dəyişmə müqaviləsi', 'Trade contract')}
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
              {L('Takas yapılıyor...', 'Dəyişilir...', 'Trading...')}
            </div>
          ) : (
            <>
              <div className="text-[11px] font-mono-num text-sky-100/80 text-center">
                {L('Toplam değer', 'Ümumi dəyər', 'Total value')}:{' '}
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
                {L('TAKAS ET (5 → 1)', 'DƏYİŞ (5 → 1)', 'TRADE (5 → 1)')}
              </button>
            </>
          )}
        </div>
      )}

      {/* INVENTORY GRID */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-display font-extrabold text-white">
          {L('Balıklarım', 'Balıqlarım', 'My fish')}{' '}
          <span className="font-mono-num text-sky-200/70">({visiblePool.length})</span>
        </div>
        <div className="text-[10px] text-sky-200/65 text-right">
          {L(
            'Beyazdan sarıya istediğin 5 balığı seç',
            'Ağdan sarıya istədiyin 5 balığı seç',
            'Pick any 5 fish from white to gold'
          )}
        </div>
      </div>

      {allTradeable.length < 5 ? (
        <div className="rounded-xl p-4 text-center text-xs text-sky-100/75 border border-sky-200/15 bg-[#0b273c]/60">
          {L(
            'Takas için en az 5 balık gerekir (başlangıç balıkları hariç).',
            'Dəyişmək üçün ən azı 5 balıq lazımdır (başlanğıc balıqları istisna).',
            'You need at least 5 non-starter fish to trade.'
          )}
        </div>
      ) : visiblePool.length === 0 ? (
        <div className="rounded-xl p-4 text-center text-xs text-sky-100/75 border border-sky-200/15 bg-[#0b273c]/60">
          {L(
            'Bu renkte balığın yok. Tümü sekmesinden karışık seçebilirsin.',
            'Bu rəngdə balığın yoxdur. Hamısı bölməsindən qarışıq seçə bilərsən.',
            'No fish in this tier. Switch to All to mix rarities.'
          )}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2" data-testid="trade-fish-grid">
          {visiblePool.map((fish) => {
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
