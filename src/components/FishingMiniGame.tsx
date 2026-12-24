import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowDown, Coins, Fish, X } from 'lucide-react';
import { FISH_CATALOG, RARITIES, SHOP_FISH_CATALOG, formatCoins } from '../game/catalog';
import { soundEngine } from '../game/audio';
import { FishSpecies, RarityId } from '../game/types';
import { CaseSvg, CoinSvg } from './FishPreviewIcon';

interface FishingMiniGameProps {
  availableCases: number;
  onCatchFish: (speciesId: string) => boolean;
  onCatchCoins: (amount: number) => void;
  onComboCase: () => void;
  onOpenCase: () => void;
  onClose: () => void;
}

interface SwimFish {
  id: string;
  species: FishSpecies;
  direction: 'left' | 'right';
  lane: number;
  duration: number;
}

interface CoinTarget {
  id: string;
  lane: number;
  value: number;
  direction: 'left' | 'right';
}

const RARITY_CHANCES: Array<[RarityId, number]> = [
  ['common', 0.84],
  ['rare', 0.12],
  ['epic', 0.03],
  ['legendary', 0.009],
  ['gold', 0.001],
];

function chooseFish(): FishSpecies {
  const roll = Math.random();
  let accumulated = 0;
  let rarity: RarityId = 'common';
  for (const [candidate, chance] of RARITY_CHANCES) {
    accumulated += chance;
    if (roll < accumulated) {
      rarity = candidate;
      break;
    }
  }

  const candidates = SHOP_FISH_CATALOG.filter((species) => species.rarity === rarity);
  const pool = candidates.length ? candidates : FISH_CATALOG.filter((species) => species.rarity === 'common');
  return pool[Math.floor(Math.random() * pool.length)];
}

function FishSilhouette({ species }: { species: FishSpecies }) {
  return (
    <svg viewBox="0 0 88 48" className="w-full h-full drop-shadow-[0_4px_7px_rgba(0,0,0,0.45)]" aria-hidden="true">
      <path d="M22 24 4 10v28l18-14Z" fill={species.secondaryColor} />
      <ellipse cx="46" cy="24" rx="28" ry="15" fill={species.primaryColor} stroke="#ffffffaa" strokeWidth="1.5" />
      <path d="m40 11 8-8 7 10M40 37l8 8 7-10" fill={species.secondaryColor} opacity=".88" />
      <path d="M34 17c5 5 5 9 0 14" fill="none" stroke={species.secondaryColor} strokeWidth="3" opacity=".85" />
      <circle cx="63" cy="21" r="2.5" fill="#fff" />
      <circle cx="64" cy="21" r="1.1" fill="#08283d" />
    </svg>
  );
}

export function FishingMiniGame({
  availableCases,
  onCatchFish,
  onCatchCoins,
  onComboCase,
  onOpenCase,
  onClose,
}: FishingMiniGameProps) {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLDivElement | null>(null);
  const fishRefs = useRef(new Map<string, HTMLDivElement>());
  const coinRefs = useRef(new Map<string, HTMLDivElement>());
  const timerRefs = useRef<number[]>([]);
  const lastCatchAtRef = useRef(0);
  const comboRef = useRef(0);
  const [fish, setFish] = useState<SwimFish[]>([]);
  const [coins, setCoins] = useState<CoinTarget[]>([]);
  const [arenaWidth, setArenaWidth] = useState(800);
  const [combo, setCombo] = useState(0);
  const [shooting, setShooting] = useState(false);
  const [shotX, setShotX] = useState<number | null>(null);
  const [message, setMessage] = useState('Ox sola-sağa gedir — balığa tuşla!');

  const spawnFish = useCallback(() => {
    setFish((current) => {
      if (current.length >= 7) return current;
      const species = chooseFish();
      const costly = species.rarity === 'gold' || species.rarity === 'legendary' || species.sellPrice > 1000;
      return [
        ...current,
        {
          id: `${Date.now()}-${Math.random()}`,
          species,
          direction: Math.random() < 0.5 ? 'left' : 'right',
          lane: 43 + Math.random() * 38,
          duration: costly ? 5.2 + Math.random() * 1.8 : 7 + Math.random() * 3,
        },
      ];
    });
  }, []);

  useEffect(() => {
    if (!arenaRef.current) return;
    const observer = new ResizeObserver(([entry]) => setArenaWidth(entry.contentRect.width));
    observer.observe(arenaRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    spawnFish();
    const spawnTimer = window.setInterval(spawnFish, 1150);
    const coinTimer = window.setInterval(() => {
      setCoins((current) =>
        current.length >= 3
          ? current
          : [
              ...current,
              {
                id: `coin-${Date.now()}`,
                lane: 52 + Math.random() * 28,
                value: 4 + Math.floor(Math.random() * 17),
                direction: Math.random() < 0.5 ? 'left' : 'right',
              },
            ]
      );
    }, 2800);
    return () => {
      window.clearInterval(spawnTimer);
      window.clearInterval(coinTimer);
      for (const timer of timerRefs.current) window.clearTimeout(timer);
    };
  }, [spawnFish]);

  const registerCatch = (kind: 'fish' | 'coin', value?: number) => {
    if (kind === 'coin') {
      setMessage(`+${formatCoins(value ?? 0)} balaca pul`);
      soundEngine.playCoin();
      return;
    }
    const now = Date.now();
    comboRef.current = now - lastCatchAtRef.current <= 8000 ? comboRef.current + 1 : 1;
    lastCatchAtRef.current = now;
    setCombo(comboRef.current);
    setMessage('Balıq avtomatik akvariuma əlavə olundu!');
    schedule(() => {
      if (Date.now() - lastCatchAtRef.current >= 8000) {
        comboRef.current = 0;
        setCombo(0);
      }
    }, 8000);
    if (comboRef.current >= 5) {
      comboRef.current = 0;
      lastCatchAtRef.current = 0;
      setCombo(0);
      onComboCase();
      setMessage('5-lik combo! Balıq kasası qazandın.');
      soundEngine.playHatch();
      return;
    }
    soundEngine.playCoin();
  };

  const schedule = (callback: () => void, delay: number) => {
    const timer = window.setTimeout(() => {
      timerRefs.current = timerRefs.current.filter((item) => item !== timer);
      callback();
    }, delay);
    timerRefs.current.push(timer);
  };

  const shoot = () => {
    if (shooting || !arenaRef.current || !arrowRef.current) return;
    soundEngine.playTap();
    const arena = arenaRef.current.getBoundingClientRect();
    const arrowBounds = arrowRef.current.getBoundingClientRect();
    const targetX = arrowBounds.left + arrowBounds.width / 2 - arena.left;
    setShotX(targetX);
    setShooting(true);

    schedule(() => {
      const fishHit = fish.find((item) => {
        const node = fishRefs.current.get(item.id);
        if (!node) return false;
        const rect = node.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2 - arena.left;
        return Math.abs(centerX - targetX) <= Math.max(14, rect.width * 0.32);
      });
      if (fishHit) {
        setFish((current) => current.filter((item) => item.id !== fishHit.id));
        fishRefs.current.delete(fishHit.id);
        if (onCatchFish(fishHit.species.id)) {
          registerCatch('fish');
        } else {
          comboRef.current = 0;
          setCombo(0);
          setMessage('Akvaryum və anbar doludur — balıq yerləşdirilə bilmədi.');
        }
      } else {
        const coinHit = coins.find((item) => {
          const node = coinRefs.current.get(item.id);
          if (!node) return false;
          const rect = node.getBoundingClientRect();
          const centerX = rect.left + rect.width / 2 - arena.left;
          return Math.abs(centerX - targetX) <= 20;
        });
        if (coinHit) {
          setCoins((current) => current.filter((item) => item.id !== coinHit.id));
          coinRefs.current.delete(coinHit.id);
          onCatchCoins(coinHit.value);
          registerCatch('coin', coinHit.value);
        } else {
          setMessage('Ox boş qayıtdı — bir də yoxla!');
          comboRef.current = 0;
          setCombo(0);
        }
      }
      schedule(() => {
        setShooting(false);
        setShotX(null);
      }, 180);
    }, 330);
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#031522] text-white" role="dialog" aria-modal="true" aria-label="Balıq tutma mini oyunu">
      <header className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-cyan-200/15 bg-[#061d2c]">
        <div className="min-w-0">
          <h2 className="font-display text-lg sm:text-2xl font-extrabold text-cyan-100 flex items-center gap-2">
            <Fish className="w-5 h-5 text-cyan-300" /> Balıq ovu
          </h2>
          <p className="text-[11px] sm:text-xs text-sky-100/75 truncate">Nadir balıqlar kiçik və sürətlidir — tuşlamağı dəqiq et!</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1.5 rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 text-xs">
            <Coins className="w-4 h-4 text-amber-300" /> Balaca pullar da üzür
          </div>
          <button type="button" onClick={onClose} aria-label="Bağla" className="modal-close-button">
            <X className="w-6 h-6" />
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 p-2 sm:p-4 flex flex-col">
        <div
          ref={arenaRef}
          className="relative flex-1 min-h-[250px] overflow-hidden rounded-2xl border border-cyan-200/20 bg-[radial-gradient(ellipse_at_50%_110%,#0b6577_0%,#073349_43%,#041b2b_100%)] shadow-[inset_0_0_60px_rgba(0,0,0,.45)]"
          onPointerDown={shoot}
          role="button"
          tabIndex={0}
          aria-label="Ox atmaq üçün toxun"
          onKeyDown={(event) => {
            if (event.key === ' ' || event.key === 'Enter') shoot();
          }}
        >
          <div className="absolute inset-x-0 top-[22%] h-px bg-cyan-100/10" />
          <div className="absolute inset-x-0 top-[42%] h-px bg-cyan-100/10" />
          <div className="absolute inset-x-0 top-[63%] h-px bg-cyan-100/10" />
          <div className="absolute inset-x-0 top-[84%] h-px bg-cyan-100/10" />

          {!shooting && (
            <div ref={arrowRef} className="fishing-arrow absolute z-20 top-[3%] left-1/2 w-10 h-12 flex flex-col items-center text-amber-200 pointer-events-none">
              <div className="w-1 h-6 rounded-full bg-amber-200 shadow-[0_0_12px_#facc15]" />
              <ArrowDown className="w-6 h-6 -mt-1 drop-shadow-[0_0_8px_#facc15]" />
            </div>
          )}
          {shooting && shotX !== null && (
            <div className="fishing-shot absolute z-20 top-[3%] w-10 h-12 flex flex-col items-center text-amber-200 pointer-events-none" style={{ left: shotX, transform: 'translateX(-50%)' }}>
              <div className="w-1 h-6 rounded-full bg-amber-200 shadow-[0_0_12px_#facc15]" />
              <ArrowDown className="w-6 h-6 -mt-1" />
            </div>
          )}

          {fish.map((item) => {
            const isRare = item.species.rarity !== 'common';
            const isHardTarget = isRare || item.species.sellPrice > 1000;
            const size = isHardTarget ? 38 : 54;
            return (
              <div
                key={item.id}
                ref={(node) => {
                  if (node) fishRefs.current.set(item.id, node);
                  else fishRefs.current.delete(item.id);
                }}
                className={`fishing-fish absolute z-10 ${item.direction === 'right' ? 'fishing-swim-right' : 'fishing-swim-left'}`}
                onAnimationEnd={() => setFish((current) => current.filter((fishItem) => fishItem.id !== item.id))}
                style={{
                  top: `${item.lane}%`,
                  left: item.direction === 'right' ? -size : arenaWidth,
                  width: size,
                  height: size * 0.58,
                  animationDuration: `${item.duration}s`,
                  '--swim-distance': `${arenaWidth + size * 2}px`,
                  filter: isRare ? `drop-shadow(0 0 8px ${RARITIES[item.species.rarity].color})` : undefined,
                } as CSSProperties}
              >
                <FishSilhouette species={item.species} />
              </div>
            );
          })}

          {coins.map((coin) => (
            <div
              key={coin.id}
              ref={(node) => {
                if (node) coinRefs.current.set(coin.id, node);
                else coinRefs.current.delete(coin.id);
              }}
              className={`fishing-fish absolute z-10 ${coin.direction === 'right' ? 'fishing-swim-right' : 'fishing-swim-left'}`}
              onAnimationEnd={() => setCoins((current) => current.filter((coinItem) => coinItem.id !== coin.id))}
              style={{
                top: `${coin.lane}%`,
                left: coin.direction === 'right' ? -28 : arenaWidth,
                width: 28,
                height: 28,
                animationDuration: '8s',
                '--swim-distance': `${arenaWidth + 56}px`,
              } as CSSProperties}
            >
              <CoinSvg className="w-full h-full" />
            </div>
          ))}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-cyan-100/20 bg-[#031522]/70 px-3 py-1.5 text-center text-xs sm:text-sm font-bold text-cyan-50 pointer-events-none">
            {shooting ? 'Ox atıldı…' : message}
          </div>
        </div>

        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pt-2.5">
          <div className="flex items-center gap-2">
            <span className="rounded-xl px-3 py-2 border border-cyan-200/20 bg-[#08293b] text-xs sm:text-sm font-bold">
              Combo: <span className="text-amber-300">{combo}/5</span>
            </span>
            <span className="hidden sm:inline text-[11px] text-sky-100/65">5 balığı 8 saniyə içində tut → bonus kassa</span>
          </div>
          <button
            type="button"
            disabled={availableCases <= 0}
            onClick={onOpenCase}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-200/45 bg-amber-400/15 px-3 py-2 text-xs sm:text-sm font-extrabold text-amber-100 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[.97]"
          >
            <CaseSvg accent="#facc15" className="w-7 h-6" />
            Bonus kassa ×{availableCases}
          </button>
        </div>
      </div>
      <div className="sr-only">Atış zamanı oxun xəttindəki balığı və ya pulu tutmağa çalış.</div>
    </div>
  );
}
