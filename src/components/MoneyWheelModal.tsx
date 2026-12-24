import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Disc3, Sparkles, X } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { WHEEL_SEGMENTS, formatCoins } from '../game/catalog';
import { LangCode, getText } from '../game/i18n';
import { WHEEL_MAX_BET, WheelSpinStatus } from '../game/rules';

export interface WheelSpinTicket {
  ticketId: string;
  segmentIndex: number;
  multiplier: number;
  winAmount: number;
  bet: number;
  bonusSpins?: number;
  usedFreeSpin?: boolean;
}

interface MoneyWheelModalProps {
  balance: number;
  lang: LangCode;
  spinStatus: WheelSpinStatus;
  onRequestSpin: (bet: number) => WheelSpinTicket | null;
  onRevealWin: (ticket: WheelSpinTicket) => void;
  onClose: () => void;
}

const SLICE_COUNT = WHEEL_SEGMENTS.length;
const SLICE_DEG = 360 / SLICE_COUNT;
const BET_PRESETS = [25, 50, 100, 250, 500, 1000, 2500, 5000];

function formatPresetLabel(amt: number): string {
  if (amt >= 1000) return `${amt / 1000}k`;
  return String(amt);
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlicePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export function MoneyWheelModal({
  balance,
  lang,
  spinStatus,
  onRequestSpin,
  onRevealWin,
  onClose,
}: MoneyWheelModalProps) {
  const t = getText(lang);
  const [bet, setBet] = useState<number>(() => Math.min(100, Math.max(25, Math.min(balance, WHEEL_MAX_BET))));
  const [rotationDeg, setRotationDeg] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [pointerBounce, setPointerBounce] = useState(false);
  const [lastResult, setLastResult] = useState<WheelSpinTicket | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const rafRef = useRef<number>(0);
  const finishTimerRef = useRef<number>(0);
  const rotationRef = useRef(0);
  const lastSliceRef = useRef(-1);
  const activeTicketRef = useRef<WheelSpinTicket | null>(null);
  const paidTicketIdRef = useRef<string | null>(null);
  const onRevealWinRef = useRef(onRevealWin);
  onRevealWinRef.current = onRevealWin;

  useEffect(() => {
    if (spinStatus.remaining > 0) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [spinStatus.remaining]);

  const flushActiveTicket = (ticket: WheelSpinTicket | null) => {
    if (!ticket) return;
    if (paidTicketIdRef.current === ticket.ticketId) return;
    paidTicketIdRef.current = ticket.ticketId;
    activeTicketRef.current = null;
    window.clearTimeout(finishTimerRef.current);
    cancelAnimationFrame(rafRef.current);
    onRevealWinRef.current(ticket);
  };

  useEffect(() => {
    const handleVis = () => {
      if (document.hidden && activeTicketRef.current) {
        flushActiveTicket(activeTicketRef.current);
      }
    };
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
      window.clearTimeout(finishTimerRef.current);
      cancelAnimationFrame(rafRef.current);
      if (activeTicketRef.current) {
        flushActiveTicket(activeTicketRef.current);
      }
    };
  }, []);

  const liveResetMs =
    spinStatus.windowStartAt > 0
      ? Math.max(0, spinStatus.windowStartAt + 12 * 60 * 60 * 1000 - nowTick)
      : spinStatus.resetInMs;

  const safeBet = Math.max(0, Math.min(Math.round(bet), Math.min(balance, WHEEL_MAX_BET)));
  const canSpin = !spinning && spinStatus.remaining > 0 && safeBet > 0;

  const slices = useMemo(() => {
    const cx = 160;
    const cy = 160;
    const r = 144;
    return WHEEL_SEGMENTS.map((seg, i) => {
      const startA = i * SLICE_DEG;
      const endA = (i + 1) * SLICE_DEG;
      const midA = startA + SLICE_DEG / 2;
      const labelPos = polarToCartesian(cx, cy, r * 0.7, midA);
      return {
        seg,
        i,
        path: describeSlicePath(cx, cy, r, startA, endA),
        midA,
        labelPos,
      };
    });
  }, []);

  const studs = useMemo(() => {
    const cx = 160;
    const cy = 160;
    const r = 152;
    return Array.from({ length: SLICE_COUNT * 2 }, (_, i) =>
      polarToCartesian(cx, cy, r, i * (360 / (SLICE_COUNT * 2)))
    );
  }, []);

  const handleSpin = () => {
    if (!canSpin) return;
    const ticket = onRequestSpin(safeBet);
    if (!ticket) return;

    activeTicketRef.current = ticket;
    paidTicketIdRef.current = null;
    setSpinning(true);
    setLastResult(null);

    const startRot = rotationRef.current;
    const currentMod = ((startRot % 360) + 360) % 360;
    const sliceCenter = ticket.segmentIndex * SLICE_DEG + SLICE_DEG / 2;
    const jitter = (Math.random() - 0.5) * SLICE_DEG * 0.55;
    const desiredMod = ((360 - (sliceCenter + jitter)) % 360 + 360) % 360;
    let delta = desiredMod - currentMod;
    if (delta < 0) delta += 360;
    const fullSpins = 5 * 360;
    const endRot = startRot + fullSpins + delta;

    const durationMs = 3600;
    const startedAt = performance.now();

    const finishSpin = () => {
      if (paidTicketIdRef.current === ticket.ticketId) return;
      rotationRef.current = endRot;
      setRotationDeg(endRot);
      setSpinning(false);
      setLastResult(ticket);
      flushActiveTicket(ticket);
      soundEngine.playWheelStop();
      window.setTimeout(() => {
        if (ticket.multiplier >= 5) {
          soundEngine.playWheelWin('gold');
        } else if (ticket.multiplier >= 2) {
          soundEngine.playWheelWin('epic');
        } else if (ticket.multiplier >= 1) {
          soundEngine.playWheelWin('common');
        } else {
          soundEngine.playWheelLose();
        }
      }, 90);
    };

    window.clearTimeout(finishTimerRef.current);
    finishTimerRef.current = window.setTimeout(finishSpin, durationMs + 180);

    const step = (now: number) => {
      const p = Math.min(1, (now - startedAt) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3.6);
      const cur = startRot + (endRot - startRot) * eased;
      rotationRef.current = cur;
      setRotationDeg(cur);

      const pointerAngle = ((360 - (cur % 360)) % 360 + 360) % 360;
      const crossed = Math.floor(pointerAngle / SLICE_DEG);
      if (crossed !== lastSliceRef.current) {
        lastSliceRef.current = crossed;
        soundEngine.playWheelTick(1 - p);
        setPointerBounce(true);
        window.setTimeout(() => setPointerBounce(false), 60);
      }

      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        finishSpin();
      }
    };

    rafRef.current = requestAnimationFrame(step);
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center px-3 sm:px-5 overflow-y-auto overscroll-contain touch-pan-y"
      style={{
        backgroundColor: 'rgba(2, 12, 22, 0.9)',
        paddingTop: 'max(18px, calc(env(safe-area-inset-top) + 12px))',
        paddingBottom: 'max(28px, calc(env(safe-area-inset-bottom) + 18px))',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t.wheelTitle}
    >
      <div
        className="my-auto w-full max-w-3xl max-h-full rounded-3xl border border-[#f5b727]/45 flex flex-col overflow-hidden"
        style={{
          background: 'linear-gradient(180deg, rgba(10, 38, 60, 0.99) 0%, rgba(5, 20, 34, 0.99) 100%)',
          boxShadow: '0 26px 76px rgba(0,0,0,0.72)',
        }}
      >
        <div
          className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-sky-200/12"
          style={{ background: 'linear-gradient(90deg, rgba(245,183,39,0.12) 0%, rgba(14,165,233,0.06) 100%)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#f5b727]/18 border border-[#f5b727]/40 shrink-0">
              <Disc3 className={`w-5 h-5 text-[#fde047] ${spinning ? 'animate-spin' : ''}`} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-lg text-white leading-tight truncate">
                {t.wheelTitle}
              </h2>
              <p className="text-xs text-sky-200/75 font-mono-num">
                Kalan hak: <strong className="text-amber-300">{spinStatus.remaining} / {spinStatus.max}</strong> · 12 saatte yenilenir
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 rounded-lg text-sky-200/80 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 flex flex-col md:flex-row items-center justify-center gap-6">
          <div className="relative w-[270px] h-[270px] sm:w-[300px] sm:h-[300px] shrink-0">
            <div
              className="absolute left-1/2 -top-2 -translate-x-1/2 z-20 transition-transform duration-75"
              style={{ transform: `translateX(-50%) rotate(${pointerBounce ? 14 : 0}deg)` }}
            >
              <div className="w-0 h-0 border-l-[12px] border-r-[12px] border-t-[24px] border-l-transparent border-r-transparent border-t-[#fde047] drop-shadow-[0_4px_10px_rgba(0,0,0,0.7)]" />
            </div>

            <svg viewBox="0 0 320 320" className="w-full h-full">
              <circle cx="160" cy="160" r="154" fill="#061826" stroke="#f5b727" strokeWidth="3" />
              <g style={{ transform: `rotate(${rotationDeg}deg)`, transformOrigin: '160px 160px' }}>
                {slices.map((s) => (
                  <g key={s.i}>
                    <path d={s.path} fill={s.seg.color} stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                    <text
                      x={s.labelPos.x}
                      y={s.labelPos.y}
                      fill="#ffffff"
                      fontSize="11.5"
                      fontWeight="800"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${s.midA} ${s.labelPos.x} ${s.labelPos.y})`}
                    >
                      {s.seg.label}
                    </text>
                  </g>
                ))}
              </g>
              {studs.map((pt, i) => (
                <circle
                  key={i}
                  cx={pt.x}
                  cy={pt.y}
                  r={i % 2 === 0 ? 3.5 : 2.2}
                  fill={i % 2 === 0 ? '#fef08a' : '#f59e0b'}
                  opacity={spinning ? (i % 2 === 0 ? 1 : 0.6) : 0.92}
                />
              ))}
              <circle cx="160" cy="160" r="27" fill="#f5b727" stroke="#78350f" strokeWidth="4" />
              <circle cx="160" cy="160" r="17" fill="#061f30" stroke="#fde047" strokeWidth="1.2" />
              <text x="160" y="165" fill="#fde047" fontSize="15" fontWeight="800" textAnchor="middle">
                $
              </text>
            </svg>
          </div>

          <div className="w-full max-w-xs flex flex-col gap-3.5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-200/80 mb-2">
                {t.wheelBet} (Maks {formatCoins(WHEEL_MAX_BET)})
              </div>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {BET_PRESETS.map((amt) => {
                  const active = safeBet === amt;
                  const affordable = balance >= amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={spinning || spinStatus.remaining <= 0 || !affordable}
                      onClick={() => {
                        soundEngine.playTap();
                        setBet(amt);
                      }}
                      className="min-h-[40px] py-2 rounded-xl font-mono-num text-xs font-bold border cursor-pointer disabled:opacity-35 transition-colors"
                      style={{
                        background: active
                          ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)'
                          : 'rgba(12, 42, 64, 0.92)',
                        borderColor: active ? '#fef08a' : 'rgba(125,211,252,0.22)',
                        color: active ? '#041824' : '#e2f4ff',
                      }}
                    >
                      {formatPresetLabel(amt)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl p-3.5 border border-[#f5b727]/28 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num bg-[#092438]">
              <span className="text-sky-200/80">
                Bahis: <strong className="text-white">{formatCoins(safeBet)}</strong>
              </span>
              <span className="text-[#fde047] font-extrabold">5x★ = {formatCoins(safeBet * 5)}</span>
            </div>

            {spinStatus.remaining <= 0 && (
              <div className="rounded-2xl px-4 py-3 border border-amber-400/45 bg-amber-950/60 text-amber-200 text-xs flex items-center justify-center gap-2 font-mono-num">
                <Clock className="w-4 h-4 shrink-0" />
                <span>10 hakkın doldu · Yenilenme: {formatCountdown(liveResetMs)}</span>
              </div>
            )}

            <button
              type="button"
              data-testid="wheel-spin-btn"
              onClick={() => {
                soundEngine.playTap();
                handleSpin();
              }}
              disabled={!canSpin}
              className="w-full min-h-[52px] py-3 rounded-2xl font-display font-extrabold text-base text-[#041824] border border-[#fef08a]/80 disabled:opacity-45 transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              style={{
                background: 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)',
              }}
            >
              <Sparkles className="w-5 h-5" />
              {spinning
                ? t.wheelSpinning
                : spinStatus.remaining <= 0
                ? '12 Saat Bekle'
                : `${t.wheelSpin} · ${formatCoins(safeBet)}`}
            </button>

            {lastResult && (
              <div
                className="rounded-2xl px-4 py-3 border text-center reveal-pop"
                style={{
                  backgroundColor:
                    lastResult.multiplier >= 2
                      ? 'rgba(22, 163, 74, 0.25)'
                      : lastResult.multiplier >= 1
                      ? 'rgba(13, 148, 136, 0.25)'
                      : 'rgba(127, 29, 29, 0.28)',
                  borderColor:
                    lastResult.multiplier >= 2
                      ? '#4ade80'
                      : lastResult.multiplier >= 1
                      ? '#2dd4bf'
                      : '#ef4444',
                }}
              >
                <div className="font-display font-extrabold text-sm text-white">
                  {lastResult.multiplier > 0
                    ? `${lastResult.multiplier}x · +${formatCoins(lastResult.winAmount)}`
                    : t.wheelLose}
                </div>
              </div>
            )}

            <p className="text-[11px] text-sky-200/70 text-center leading-snug">
              Dengeli ekonomi: 12 saatte 10 dönüş, en yüksek çarpan 5x (%0.5).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
