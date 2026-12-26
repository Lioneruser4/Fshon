import { useEffect, useRef, useState } from 'react';
import { LangCode } from '../game/i18n';
import { ModelPreloadProgress, preloadFishModels } from '../game/modelCache';

interface LoadingScreenProps {
  onDone: () => void;
  durationMs?: number;
  modelFiles?: string[];
  lang?: LangCode;
}

/**
 * Lightweight zero-WebGL loading splash that downloads & caches all compressed
 * fish GLB models once to persistent browser storage (Cache API) so return
 * visits load instantly with zero re-downloads and zero extra GPU/WebGL contexts.
 */
export function LoadingScreen({
  onDone,
  durationMs = 2000,
  modelFiles = [],
  lang = 'tr',
}: LoadingScreenProps) {
  const [fading, setFading] = useState(false);
  const barFillRef = useRef<HTMLDivElement | null>(null);
  const pctTextRef = useRef<HTMLSpanElement | null>(null);
  const statusTextRef = useRef<HTMLSpanElement | null>(null);
  const doneCalledRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    let holdTimer = 0;
    let fadeTimer = 0;
    let finished = false;
    const minDuration = Math.max(700, durationMs);
    const maxWaitMs = 28_000;
    const hasModels = modelFiles.length > 0;

    let dlDone = !hasModels;
    let dlLoaded = 0;
    let dlTotal = modelFiles.length;
    let dlCachedHits = 0;

    const L = (tr: string, az: string, en: string) =>
      lang === 'en' ? en : lang === 'az' ? az : tr;

    if (barFillRef.current) barFillRef.current.style.transform = 'scaleX(0)';
    if (pctTextRef.current) pctTextRef.current.textContent = '0%';
    if (statusTextRef.current) {
      statusTextRef.current.textContent = hasModels
        ? L('Balıklar kontrol ediliyor...', 'Balıqlar yoxlanılır...', 'Checking fish models...')
        : L('Yükleniyor...', 'Yüklənir...', 'Loading...');
    }

    if (hasModels) {
      void preloadFishModels(modelFiles, (prog: ModelPreloadProgress) => {
        dlLoaded = prog.loaded;
        dlTotal = prog.total || 1;
        dlCachedHits = prog.cachedHits;
        if (prog.done) {
          dlDone = true;
        }
      });
    }

    const tick = (now: number) => {
      if (finished) return;
      const elapsedMs = now - start;
      const timeP = Math.min(1, Math.max(0, elapsedMs / minDuration));
      const dlP = hasModels && dlTotal > 0 ? Math.min(1, dlLoaded / dlTotal) : 1;

      // Show real download progress when fetching uncached fish; smooth animation when cached
      const allCached = dlTotal > 0 && dlCachedHits >= dlTotal;
      const p = allCached
        ? timeP
        : Math.min(1, Math.max(timeP * 0.15, dlP * 0.92 + (dlDone ? 0.08 : 0)));
      const pct = Math.min(100, Math.round(p * 100));

      if (barFillRef.current) barFillRef.current.style.transform = `scaleX(${p})`;
      if (pctTextRef.current) pctTextRef.current.textContent = `${pct}%`;

      if (statusTextRef.current && hasModels) {
        if (dlDone && allCached) {
          statusTextRef.current.textContent = L('Önbellekten hazır!', 'Keşdən hazırdır!', 'Ready from cache!');
        } else if (dlDone) {
          statusTextRef.current.textContent = L('Hazır!', 'Hazırdır!', 'Ready!');
        } else {
          statusTextRef.current.textContent = L(
            `Balıklar indiriliyor (${dlLoaded}/${dlTotal})`,
            `Balıqlar endirilir (${dlLoaded}/${dlTotal})`,
            `Downloading fish (${dlLoaded}/${dlTotal})`
          );
        }
      }

      const readyToExit = (timeP >= 1 && dlDone) || elapsedMs >= maxWaitMs;
      if (!readyToExit) {
        raf = requestAnimationFrame(tick);
      } else {
        finished = true;
        if (barFillRef.current) barFillRef.current.style.transform = 'scaleX(1)';
        if (pctTextRef.current) pctTextRef.current.textContent = '100%';
        if (statusTextRef.current) {
          statusTextRef.current.textContent = L('Hazır!', 'Hazırdır!', 'Ready!');
        }
        holdTimer = window.setTimeout(() => {
          setFading(true);
          fadeTimer = window.setTimeout(() => {
            if (!doneCalledRef.current) {
              doneCalledRef.current = true;
              onDoneRef.current();
            }
          }, 260);
        }, 120);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      finished = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(holdTimer);
      window.clearTimeout(fadeTimer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs]);

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 select-none transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(ellipse 92% 82% at 50% 20%, #108cb8 0%, #074469 48%, #031a2a 100%)',
      }}
      aria-label="onFish yükleniyor"
    >
      {/* Crisp lightweight vector emblem (no extra WebGL context!) */}
      <div className="relative w-36 h-24 sm:w-44 sm:h-28 mb-2 flex items-center justify-center">
        <div
          className="absolute inset-0 rounded-full opacity-45 pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.55) 0%, rgba(56,189,248,0) 70%)' }}
        />
        <svg viewBox="0 0 160 100" className="relative w-full h-full drop-shadow-lg" aria-hidden="true">
          <defs>
            <linearGradient id="onfish-hero-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="55%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#0369a1" />
            </linearGradient>
          </defs>
          <path
            d="M20 50 L46 32 L42 50 L46 68 Z"
            fill="#38bdf8"
            opacity="0.92"
          />
          <path
            d="M40 50 C52 22, 102 18, 136 50 C102 82, 52 78, 40 50 Z"
            fill="url(#onfish-hero-grad)"
            stroke="#bae6fd"
            strokeWidth="2.5"
          />
          <path d="M72 24 C84 10, 98 12, 100 26 Z" fill="#38bdf8" opacity="0.9" />
          <path d="M74 75 C84 88, 95 86, 97 74 Z" fill="#0284c7" opacity="0.9" />
          <path d="M62 42 C72 48, 72 56, 62 62" stroke="#e0f2fe" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.7" />
          <circle cx="114" cy="44" r="5.5" fill="#031a2a" />
          <circle cx="116" cy="42.2" r="2" fill="#ffffff" />
          <circle cx="144" cy="34" r="4" fill="#bae6fd" opacity="0.75" />
          <circle cx="151" cy="22" r="2.6" fill="#e0f2fe" opacity="0.85" />
          <circle cx="142" cy="18" r="1.8" fill="#ffffff" opacity="0.75" />
        </svg>
      </div>

      {/* Main Game Title */}
      <h1
        className="font-display font-extrabold text-4xl sm:text-6xl tracking-tight text-white text-center"
        style={{
          textShadow: '0 6px 26px rgba(56, 189, 248, 0.5), 0 2px 6px rgba(0, 0, 0, 0.6)',
        }}
      >
        onFish
      </h1>

      {/* Owner Credit */}
      <div className="mt-2.5 px-4 py-1 rounded-full border border-[#fde047]/45 bg-[#041824]/60 text-xs sm:text-sm font-bold tracking-[0.22em] text-[#fde047] uppercase">
        BTbots
      </div>

      {/* Animated Progress Bar */}
      <div className="mt-7 w-64 sm:w-80">
        <div
          className="h-2.5 w-full rounded-full overflow-hidden border border-sky-200/25 p-[2px]"
          style={{ backgroundColor: 'rgba(3, 18, 30, 0.78)' }}
        >
          <div
            ref={barFillRef}
            className="h-full w-full rounded-full"
            style={{
              transform: 'scaleX(0)',
              transformOrigin: 'left center',
              willChange: 'transform',
              background: 'linear-gradient(90deg, #38bdf8 0%, #22d3ee 50%, #fde047 100%)',
              boxShadow: '0 0 14px rgba(56, 189, 248, 0.7)',
            }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] font-mono-num font-bold text-sky-200/80">
          <span ref={statusTextRef}>Yükleniyor...</span>
          <span ref={pctTextRef} className="text-[#fde047]">0%</span>
        </div>
      </div>
    </div>
  );
}
