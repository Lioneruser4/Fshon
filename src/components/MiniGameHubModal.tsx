import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Fish,
  Gamepad2,
  Heart,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { formatCoins } from '../game/catalog';
import { LangCode } from '../game/i18n';
import { StarCatchModal } from './StarCatchModal';

type MiniGameId = 'hub' | 'star_catch' | 'shark_escape' | 'fishing_timing';

interface MiniGameHubModalProps {
  lang?: LangCode;
  onComplete: (rewardCash: number, bonusFoodQty: number, score: number, gameLabel?: string) => void;
  onClose: () => void;
}

/* ============================================================================
 * 1. KÖPEKBALIĞINDAN KAÇ (Shark Escape — Underwater Swim / Dodge Runner)
 * ============================================================================ */
interface EscapeObstacle {
  id: number;
  kind: 'coral' | 'shark' | 'pearl' | 'coin';
  x: number; // 0..1.2
  y: number; // 0..1
  w: number; // normalized width or radius
  h: number; // normalized height (for coral)
  vx: number;
  gapY?: number; // for coral pair
  gapH?: number;
  scored?: boolean;
  phase: number;
}

function SharkEscapeGame({
  lang,
  onComplete,
  onBack,
  onClose,
}: {
  lang: LangCode;
  onComplete: (rewardCash: number, bonusFoodQty: number, score: number, label: string) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  const [hudScore, setHudScore] = useState(0);
  const [hudLives, setHudLives] = useState(3);
  const [hudCombo, setHudCombo] = useState(1);
  const [finalResult, setFinalResult] = useState<{ score: number; cash: number; food: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<'ready' | 'playing' | 'done'>('ready');
  phaseRef.current = phase;

  const stateRef = useRef({
    py: 0.48,
    vy: 0,
    holding: false,
    invuln: 0,
    elapsed: 0,
    spawnTimer: 0,
    sharkTimer: 1.6,
    score: 0,
    lives: 3,
    streak: 0,
    combo: 1,
    shake: 0,
    flash: 0,
    nextId: 1,
    entities: [] as EscapeObstacle[],
    particles: [] as { x: number; y: number; vx: number; vy: number; life: number; max: number; c: string; r: number }[],
    floats: [] as { x: number; y: number; t: string; c: string; life: number }[],
    bubbles: Array.from({ length: 16 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 2 + Math.random() * 4,
      s: 0.05 + Math.random() * 0.08,
    })),
  });

  const finishGame = () => {
    const s = stateRef.current;
    const cash = Math.max(45, Math.min(3200, Math.round(s.score * 1.45)));
    const food = s.score >= 220 ? 4 : s.score >= 120 ? 2 : s.score >= 55 ? 1 : 0;
    setFinalResult({ score: s.score, cash, food });
    setPhase('done');
    if (s.score >= 100) soundEngine.playWheelWin('epic');
    else soundEngine.playCoin();
    onComplete(cash, food, s.score, L('Köpekbalığından Kaç', 'Akuladan Qaç', 'Shark Escape'));
  };

  const startGame = () => {
    soundEngine.playTap();
    const s = stateRef.current;
    s.py = 0.48;
    s.vy = 0;
    s.holding = false;
    s.invuln = 0;
    s.elapsed = 0;
    s.spawnTimer = 0.4;
    s.sharkTimer = 1.8;
    s.score = 0;
    s.lives = 3;
    s.streak = 0;
    s.combo = 1;
    s.shake = 0;
    s.flash = 0;
    s.entities = [];
    s.particles = [];
    s.floats = [];
    setHudScore(0);
    setHudLives(3);
    setHudCombo(1);
    setFinalResult(null);
    setPhase('playing');
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        stateRef.current.holding = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        stateRef.current.holding = false;
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastTs = performance.now();
    let syncAcc = 0;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(280, Math.floor(rect.width * dpr));
      canvas.height = Math.max(280, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const burst = (x: number, y: number, c: string, count = 10) => {
      const s = stateRef.current;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 55 + Math.random() * 140;
        s.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 0, max: 0.45 + Math.random() * 0.2, c, r: 2.5 + Math.random() * 3 });
      }
    };

    const damage = (ix: number, iy: number) => {
      const s = stateRef.current;
      if (s.invuln > 0) return;
      s.lives -= 1;
      s.invuln = 1.1;
      s.streak = 0;
      s.combo = 1;
      s.shake = 12;
      s.flash = 0.5;
      burst(ix, iy, '#f43f5e', 16);
      s.floats.push({ x: ix, y: iy, t: '-1 ♥', c: '#fda4af', life: 0 });
      soundEngine.playBite();
      if (s.lives <= 0) finishGame();
    };

    const drawShark = (x: number, y: number, r: number, t: number) => {
      ctx.save();
      ctx.translate(x, y);
      const tailWag = Math.sin(t * 14) * 5;
      // Tail
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(r * 1.85, -r * 0.58 + tailWag);
      ctx.lineTo(r * 1.55, tailWag * 0.4);
      ctx.lineTo(r * 1.85, r * 0.52 + tailWag);
      ctx.closePath();
      ctx.fill();
      // Body
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.35, r * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      // Belly
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.ellipse(-r * 0.08, r * 0.22, r * 1.0, r * 0.28, 0, 0, Math.PI);
      ctx.fill();
      // Dorsal fin
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(-r * 0.15, -r * 0.5);
      ctx.lineTo(r * 0.35, -r * 1.08);
      ctx.lineTo(r * 0.52, -r * 0.42);
      ctx.closePath();
      ctx.fill();
      // Glowing eye & menacing teeth
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(-r * 0.72, -r * 0.12, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 1.18, r * 0.18);
      ctx.lineTo(-r * 0.7, r * 0.26);
      ctx.stroke();
      ctx.restore();
    };

    const drawPlayerFish = (x: number, y: number, vy: number, invuln: number, t: number) => {
      if (invuln > 0 && Math.floor(invuln * 14) % 2 === 0) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.max(-0.55, Math.min(0.55, vy * 0.85)));
      const wag = Math.sin(t * 16) * 4;
      // Tail
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(-29, -11 + wag);
      ctx.lineTo(-29, 11 + wag);
      ctx.closePath();
      ctx.fill();
      // Body
      const bg = ctx.createLinearGradient(-16, -12, 18, 12);
      bg.addColorStop(0, '#38bdf8');
      bg.addColorStop(1, '#0284c7');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Stripe
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.ellipse(-2, 0, 4, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      // Eye
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(10, -3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(11.5, -3, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) * 0.001));
      lastTs = ts;
      const w = wrap.clientWidth || 360;
      const h = wrap.clientHeight || 380;
      const s = stateRef.current;

      // Backdrop gradient
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#075985');
      grad.addColorStop(0.6, '#052b47');
      grad.addColorStop(1, '#021220');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Bubbles
      ctx.fillStyle = 'rgba(186,230,253,0.22)';
      for (const b of s.bubbles) {
        b.x -= b.s * dt * 1.4;
        b.y -= b.s * dt * 0.5;
        if (b.x < -0.05) b.x = 1.05;
        if (b.y < -0.05) b.y = 1.05;
        ctx.beginPath();
        ctx.arc(b.x * w, b.y * h, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (phaseRef.current === 'playing') {
        s.elapsed += dt;
        s.invuln = Math.max(0, s.invuln - dt);
        const speedMul = 1 + Math.min(0.95, s.elapsed / 38);

        // Smooth swim physics
        const accel = s.holding ? -2.35 : 1.95;
        s.vy += accel * dt;
        s.vy = Math.max(-0.78, Math.min(0.78, s.vy));
        s.py += s.vy * dt;
        if (s.py < 0.07) {
          s.py = 0.07;
          s.vy = 0;
        }
        if (s.py > 0.92) {
          s.py = 0.92;
          s.vy = -0.15;
          damage(w * 0.22, s.py * h);
        }

        // Spawn coral pillars + coins/pearls
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = (2.15 / speedMul) * (0.88 + Math.random() * 0.25);
          const gapH = Math.max(0.29, 0.39 - Math.min(0.08, s.elapsed * 0.002));
          const gapY = 0.22 + Math.random() * (0.78 - gapH - 0.1);
          s.entities.push({
            id: s.nextId++,
            kind: 'coral',
            x: 1.12,
            y: 0,
            w: 0.095,
            h: 1,
            gapY,
            gapH,
            vx: 0.34 * speedMul,
            phase: Math.random() * Math.PI * 2,
          });
          // Collectible pearl or coin in gap
          const isPearl = Math.random() < 0.35;
          s.entities.push({
            id: s.nextId++,
            kind: isPearl ? 'pearl' : 'coin',
            x: 1.16,
            y: gapY + gapH * (0.3 + Math.random() * 0.4),
            w: isPearl ? 14 : 13,
            h: 0,
            vx: 0.34 * speedMul,
            phase: Math.random() * Math.PI * 2,
          });
        }

        // Spawn lunging sharks
        s.sharkTimer -= dt;
        if (s.sharkTimer <= 0) {
          s.sharkTimer = Math.max(1.25, (2.7 / speedMul)) * (0.8 + Math.random() * 0.45);
          s.entities.push({
            id: s.nextId++,
            kind: 'shark',
            x: 1.18,
            y: 0.14 + Math.random() * 0.72,
            w: 22,
            h: 0,
            vx: (0.48 + Math.random() * 0.14) * speedMul,
            phase: Math.random() * Math.PI * 2,
          });
        }

        const px = w * 0.22;
        const py = s.py * h;

        for (let i = s.entities.length - 1; i >= 0; i--) {
          const e = s.entities[i];
          e.x -= e.vx * dt;
          if (e.x < -0.25) {
            s.entities.splice(i, 1);
            continue;
          }

          if (e.kind === 'coral') {
            const cx = e.x * w;
            const cw = e.w * w;
            const topH = (e.gapY ?? 0.3) * h;
            const botY = ((e.gapY ?? 0.3) + (e.gapH ?? 0.34)) * h;
            if (!e.scored && cx + cw < px) {
              e.scored = true;
              s.score += 10;
              s.floats.push({ x: px, y: py - 24, t: '+10', c: '#bae6fd', life: 0 });
            }
            if (px + 14 > cx && px - 14 < cx + cw) {
              if (py - 10 < topH || py + 10 > botY) {
                damage(px, py);
              }
            }
          } else if (e.kind === 'shark') {
            const sx = e.x * w;
            const sy = e.y * h + Math.sin(ts * 0.004 + e.phase) * 14;
            if (Math.hypot(sx - px, sy - py) < 34) {
              s.entities.splice(i, 1);
              damage(px, py);
            }
          } else {
            const cx = e.x * w;
            const cy = e.y * h + Math.sin(ts * 0.005 + e.phase) * 6;
            if (Math.hypot(cx - px, cy - py) < 30) {
              s.entities.splice(i, 1);
              s.streak += 1;
              s.combo = s.streak >= 10 ? 4 : s.streak >= 6 ? 3 : s.streak >= 3 ? 2 : 1;
              const pts = (e.kind === 'pearl' ? 35 : 20) * s.combo;
              s.score += pts;
              burst(cx, cy, e.kind === 'pearl' ? '#bae6fd' : '#fde047', 10);
              s.floats.push({ x: cx, y: cy, t: `+${pts}`, c: e.kind === 'pearl' ? '#e0f2fe' : '#fde047', life: 0 });
              soundEngine.playBubble(1.0 + Math.min(0.5, s.combo * 0.1));
            }
          }
        }

        syncAcc += dt;
        if (syncAcc >= 0.08) {
          syncAcc = 0;
          setHudScore(s.score);
          setHudLives(s.lives);
          setHudCombo(s.combo);
        }
      }

      // Shake transform
      ctx.save();
      if (s.shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
        s.shake *= Math.pow(0.05, dt);
      }

      // Draw entities
      for (const e of s.entities) {
        if (e.kind === 'coral') {
          const cx = e.x * w;
          const cw = e.w * w;
          const topH = (e.gapY ?? 0.3) * h;
          const botY = ((e.gapY ?? 0.3) + (e.gapH ?? 0.34)) * h;
          const cg = ctx.createLinearGradient(cx, 0, cx + cw, 0);
          cg.addColorStop(0, '#0f766e');
          cg.addColorStop(0.5, '#14b8a6');
          cg.addColorStop(1, '#115e59');
          ctx.fillStyle = cg;
          ctx.fillRect(cx, 0, cw, topH);
          ctx.fillRect(cx, botY, cw, h - botY);
          ctx.strokeStyle = '#99f6e4';
          ctx.lineWidth = 2;
          ctx.strokeRect(cx, -2, cw, topH + 2);
          ctx.strokeRect(cx, botY, cw, h - botY + 2);
        } else if (e.kind === 'shark') {
          drawShark(e.x * w, e.y * h + Math.sin(ts * 0.004 + e.phase) * 14, e.w, ts * 0.001);
        } else if (e.kind === 'pearl') {
          const cx = e.x * w;
          const cy = e.y * h + Math.sin(ts * 0.005 + e.phase) * 6;
          const pg = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, e.w);
          pg.addColorStop(0, '#ffffff');
          pg.addColorStop(0.7, '#bae6fd');
          pg.addColorStop(1, '#38bdf8');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(cx, cy, e.w * 0.9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const cx = e.x * w;
          const cy = e.y * h + Math.sin(ts * 0.005 + e.phase) * 6;
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(cx, cy, e.w * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#b45309';
          ctx.stroke();
        }
      }

      drawPlayerFish(w * 0.22, s.py * h, s.vy, s.invuln, ts * 0.001);

      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.life += dt;
        if (pt.life >= pt.max) {
          s.particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        ctx.globalAlpha = 1 - pt.life / pt.max;
        ctx.fillStyle = pt.c;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.font = '800 14px Outfit, system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let i = s.floats.length - 1; i >= 0; i--) {
        const fl = s.floats[i];
        fl.life += dt;
        if (fl.life > 0.7) {
          s.floats.splice(i, 1);
          continue;
        }
        fl.y -= 42 * dt;
        ctx.globalAlpha = 1 - fl.life / 0.7;
        ctx.fillStyle = fl.c;
        ctx.fillText(fl.t, fl.x, fl.y);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      if (s.flash > 0) {
        ctx.fillStyle = `rgba(244,63,94,${s.flash * 0.42})`;
        ctx.fillRect(0, 0, w, h);
        s.flash = Math.max(0, s.flash - dt * 2);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="my-auto w-full max-w-xl max-h-[94dvh] rounded-3xl border border-rose-300/45 bg-[#061f33] flex flex-col overflow-hidden shadow-2xl">
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-sky-200/15 bg-[#051828]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label={L('Oyunlar', 'Oyunlar', 'Games')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-300/50 flex items-center justify-center shrink-0">
            <Fish className="w-5 h-5 text-rose-300" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-base text-white leading-tight truncate">
              {L('Köpekbalığından Kaç', 'Akuladan Qaç', 'Shark Escape')}
            </h2>
            <p className="text-[11px] text-sky-200/80 truncate">
              {L('Basılı tut yüksel, bırak süzül', 'Basılı saxla qalx, burax en', 'Hold to swim up, release to dive')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={L('Kapat', 'Bağla', 'Close')}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="shrink-0 px-4 py-2 bg-[#07263d] border-b border-white/10 flex items-center justify-between gap-2 text-xs font-mono-num">
        <span className="font-extrabold text-[#fde047]">{L('Skor', 'Xal', 'Score')}: {hudScore}</span>
        <span className="font-extrabold text-emerald-300">x{hudCombo}</span>
        <span className="inline-flex items-center gap-0.5">
          {[0, 1, 2].map((i) => (
            <Heart key={i} className={`w-4 h-4 ${i < hudLives ? 'text-rose-400 fill-rose-400' : 'text-white/20'}`} />
          ))}
        </span>
      </div>

      <div
        ref={wrapRef}
        className="relative w-full h-[50dvh] min-h-[220px] max-h-[460px] touch-none select-none overflow-hidden cursor-pointer"
        onPointerDown={() => {
          stateRef.current.holding = true;
        }}
        onPointerUp={() => {
          stateRef.current.holding = false;
        }}
        onPointerLeave={() => {
          stateRef.current.holding = false;
        }}
        onPointerCancel={() => {
          stateRef.current.holding = false;
        }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />

        {phase === 'ready' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#041824]/72">
            <Fish className="w-10 h-10 text-rose-300 mb-2" />
            <h3 className="font-display font-extrabold text-xl text-white">
              {L('Köpekbalığından Kaç!', 'Akuladan Qaç!', 'Escape the Sharks!')}
            </h3>
            <p className="text-xs text-sky-100/90 mt-1.5 max-w-xs leading-relaxed">
              {L(
                'Ekrana basılı tutunca balığın yükselir, bırakınca aşağı süzülür. Mercan engellerinden ve aç köpekbalıklarından kaç; inci ve altın topla!',
                'Ekrana basılı saxladıqda balığın qalxır, buraxdıqda aşağı enir. Mərcan maneələrindən və ac akulalardan qaç; mirvari və qızıl topla!',
                'Hold to rise, release to glide down. Dodge coral pillars & sharks while grabbing pearls and coins!'
              )}
            </p>
            <button
              type="button"
              onClick={startGame}
              className="mt-4 px-8 py-3 rounded-2xl bg-gradient-to-b from-rose-400 to-rose-600 text-white font-display font-extrabold text-base inline-flex items-center gap-2 cursor-pointer shadow-lg active:scale-[0.96]"
            >
              <Play className="w-5 h-5 fill-current" />
              {L('Başla', 'Başla', 'Start')}
            </button>
          </div>
        )}

        {phase === 'done' && finalResult && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#041824]/84">
            <div className="font-display font-extrabold text-2xl text-[#fde047]">+{formatCoins(finalResult.cash)}</div>
            <div className="text-sm font-bold text-white mt-1">
              {L('Skor', 'Xal', 'Score')}: {finalResult.score}
            </div>
            {finalResult.food > 0 && (
              <div className="text-xs font-bold text-emerald-300 mt-1">
                Bonus: +{finalResult.food} {L('Karides Yemi!', 'Krevet Yemi!', 'Shrimp Feed!')}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2.5 mt-4">
              <button
                type="button"
                onClick={startGame}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-b from-rose-400 to-rose-600 text-white font-display font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                {L('Tekrar Oyna', 'Yenidən Oyna', 'Play Again')}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm cursor-pointer"
              >
                {L('Oyunlar', 'Oyunlar', 'Games')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. OLTA ZAMANLAMASI (Fishing Timing — Reflex Gauge Game)
 * ============================================================================ */
function FishingTimingGame({
  lang,
  onComplete,
  onBack,
  onClose,
}: {
  lang: LangCode;
  onComplete: (rewardCash: number, bonusFoodQty: number, score: number, label: string) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  const [cursor, setCursor] = useState(0.5);
  const [zoneStart, setZoneStart] = useState(0.36);
  const [zoneWidth, setZoneWidth] = useState(0.26);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [castsLeft, setCastsLeft] = useState(5);
  const [caughtCount, setCaughtCount] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; color: string } | null>(null);
  const [finalResult, setFinalResult] = useState<{ score: number; cash: number; food: number; caught: number } | null>(null);

  const animRef = useRef({
    pos: 0.5,
    dir: 1,
    speed: 0.72,
    zoneStart: 0.36,
    zoneWidth: 0.26,
    score: 0,
    streak: 0,
    castsLeft: 5,
    caught: 0,
  });
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const randomizeZone = (nextStreak: number) => {
    const a = animRef.current;
    const width = Math.max(0.11, 0.26 - nextStreak * 0.022);
    const start = 0.06 + Math.random() * (0.88 - width);
    a.zoneWidth = width;
    a.zoneStart = start;
    a.speed = Math.min(2.15, 0.75 + nextStreak * 0.16);
    setZoneWidth(width);
    setZoneStart(start);
  };

  const startGame = () => {
    soundEngine.playTap();
    const a = animRef.current;
    a.pos = 0.1;
    a.dir = 1;
    a.score = 0;
    a.streak = 0;
    a.castsLeft = 5;
    a.caught = 0;
    randomizeZone(0);
    setScore(0);
    setStreak(0);
    setCastsLeft(5);
    setCaughtCount(0);
    setFeedback(null);
    setFinalResult(null);
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    let raf = 0;
    let lastTs = performance.now();
    const step = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) * 0.001));
      lastTs = ts;
      const a = animRef.current;
      a.pos += a.dir * a.speed * dt;
      if (a.pos >= 1) {
        a.pos = 1;
        a.dir = -1;
      } else if (a.pos <= 0) {
        a.pos = 0;
        a.dir = 1;
      }
      setCursor(a.pos);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const handleCastStrike = () => {
    if (phaseRef.current !== 'playing') return;
    const a = animRef.current;
    const center = a.zoneStart + a.zoneWidth / 2;
    const dist = Math.abs(a.pos - center);
    const perfectHalf = Math.max(0.025, a.zoneWidth * 0.18);
    const hitHalf = a.zoneWidth / 2;

    if (dist <= perfectHalf) {
      a.streak += 1;
      a.caught += 1;
      const mult = Math.min(5, a.streak);
      const pts = 120 * mult;
      a.score += pts;
      setScore(a.score);
      setStreak(a.streak);
      setCaughtCount(a.caught);
      // Every 3 perfects grants +1 bonus cast!
      if (a.streak % 3 === 0) {
        a.castsLeft = Math.min(7, a.castsLeft + 1);
        setCastsLeft(a.castsLeft);
        setFeedback({ text: `MÜKEMMEL! +${pts} (+1 Atış)`, color: '#fde047' });
      } else {
        setFeedback({ text: `${L('MÜKEMMEL!', 'MÜKƏMMƏL!', 'PERFECT!')} +${pts} (x${mult})`, color: '#fde047' });
      }
      soundEngine.playWheelWin('epic');
      randomizeZone(a.streak);
    } else if (dist <= hitHalf) {
      a.streak += 1;
      a.caught += 1;
      const mult = Math.min(5, a.streak);
      const pts = 65 * mult;
      a.score += pts;
      setScore(a.score);
      setStreak(a.streak);
      setCaughtCount(a.caught);
      setFeedback({ text: `${L('YAKALADIN!', 'TUTDUN!', 'CAUGHT!')} +${pts} (x${mult})`, color: '#4ade80' });
      soundEngine.playCoin();
      randomizeZone(a.streak);
    } else {
      a.streak = 0;
      a.castsLeft -= 1;
      setStreak(0);
      setCastsLeft(a.castsLeft);
      setFeedback({ text: L('KAÇTI!', 'QAÇDI!', 'MISSED!'), color: '#fda4af' });
      soundEngine.playBite();
      if (a.castsLeft <= 0) {
        const cash = Math.max(40, Math.min(3500, Math.round(a.score * 1.15)));
        const food = a.caught >= 8 ? 4 : a.caught >= 4 ? 2 : a.caught >= 2 ? 1 : 0;
        setFinalResult({ score: a.score, cash, food, caught: a.caught });
        setPhase('done');
        onComplete(cash, food, a.score, L('Olta Zamanlaması', 'Tilov Vaxtlama', 'Fishing Timing'));
        return;
      }
      randomizeZone(0);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && phaseRef.current === 'playing') {
        e.preventDefault();
        handleCastStrike();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bullseyeStart = zoneStart + zoneWidth * 0.32;
  const bullseyeWidth = zoneWidth * 0.36;

  return (
    <div className="my-auto w-full max-w-xl max-h-[94dvh] rounded-3xl border border-emerald-300/45 bg-[#061f33] flex flex-col overflow-hidden shadow-2xl">
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-sky-200/15 bg-[#051828]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label={L('Oyunlar', 'Oyunlar', 'Games')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-300/50 flex items-center justify-center shrink-0">
            <Target className="w-5 h-5 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-base text-white leading-tight truncate">
              {L('Olta Zamanlaması', 'Tilov Vaxtlama', 'Fishing Timing')}
            </h2>
            <p className="text-[11px] text-sky-200/80 truncate">
              {L('Yeşilde veya altında yakala!', 'Yaşılda və ya qızılda tut!', 'Tap on green or gold center!')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={L('Kapat', 'Bağla', 'Close')}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="shrink-0 px-4 py-2 bg-[#07263d] border-b border-white/10 flex items-center justify-between gap-2 text-xs font-mono-num">
        <span className="font-extrabold text-[#fde047]">{L('Skor', 'Xal', 'Score')}: {score}</span>
        <span className="font-extrabold text-emerald-300">x{Math.min(5, Math.max(1, streak))}</span>
        <span className="inline-flex items-center gap-1 text-sky-200 font-bold">
          {L('Kalan Hak', 'Qalan Haqq', 'Lives')}: {castsLeft}
        </span>
      </div>

      <div className="p-5 sm:p-7 flex flex-col items-center justify-center gap-5 min-h-[340px] bg-gradient-to-b from-[#073252] via-[#05233a] to-[#031320]">
        {phase === 'ready' && (
          <div className="text-center space-y-3">
            <Target className="w-12 h-12 text-emerald-300 mx-auto" />
            <h3 className="font-display font-extrabold text-xl text-white">
              {L('Refleksini Dene!', 'Refleksini Yoxla!', 'Test Your Timing!')}
            </h3>
            <p className="text-xs text-sky-100/85 max-w-xs mx-auto leading-relaxed">
              {L(
                'İbre yeşil bölgedeyken ÇEK butonuna dokun. Altın orta noktayı tutturursan 2 kat puan ve seride bonus hak kazanırsın!',
                'İbrə yaşıl bölgədə olanda ÇƏK düyməsinə toxun. Qızıl orta nöqtəni tutsan 2 qat xal və bonus haqq qazanırsan!',
                'Tap PULL when the needle is in the green zone. Hit the golden center for double points & streak bonus casts!'
              )}
            </p>
            <button
              type="button"
              onClick={startGame}
              className="mt-2 px-8 py-3 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-[#041824] font-display font-extrabold text-base inline-flex items-center gap-2 cursor-pointer shadow-lg active:scale-[0.96]"
            >
              <Play className="w-5 h-5 fill-current" />
              {L('Başla', 'Başla', 'Start')}
            </button>
          </div>
        )}

        {phase === 'playing' && (
          <div className="w-full max-w-md space-y-5">
            <div className="text-center min-h-[28px]">
              {feedback ? (
                <span className="font-display font-extrabold text-lg" style={{ color: feedback.color }}>
                  {feedback.text}
                </span>
              ) : (
                <span className="text-xs font-semibold text-sky-200/75">
                  {L('Yakalanan', 'Tutulan', 'Caught')}: {caughtCount}
                </span>
              )}
            </div>

            {/* Timing Gauge */}
            <div className="relative w-full h-14 rounded-2xl bg-[#041522] border-2 border-sky-300/35 overflow-hidden shadow-inner">
              {/* Green catch zone */}
              <div
                className="absolute inset-y-0 bg-emerald-500/75 border-x-2 border-emerald-200"
                style={{ left: `${zoneStart * 100}%`, width: `${zoneWidth * 100}%` }}
              />
              {/* Gold perfect bullseye */}
              <div
                className="absolute inset-y-0 bg-amber-300/90"
                style={{ left: `${bullseyeStart * 100}%`, width: `${bullseyeWidth * 100}%` }}
              />
              {/* Moving needle */}
              <div
                className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_16px_rgba(255,255,255,0.95)] border border-slate-900"
                style={{ left: `${cursor * 100}%` }}
              />
            </div>

            <button
              type="button"
              onClick={handleCastStrike}
              className="w-full py-4 rounded-2xl bg-gradient-to-b from-emerald-300 to-emerald-500 hover:from-emerald-200 hover:to-emerald-400 active:scale-[0.97] text-[#041824] font-display font-extrabold text-xl cursor-pointer shadow-lg transition-transform"
            >
              {L('ÇEK!', 'ÇƏK!', 'PULL!')}
            </button>
          </div>
        )}

        {phase === 'done' && finalResult && (
          <div className="text-center space-y-2">
            <div className="font-display font-extrabold text-3xl text-[#fde047]">
              +{formatCoins(finalResult.cash)}
            </div>
            <div className="text-sm font-bold text-white">
              {L('Skor', 'Xal', 'Score')}: {finalResult.score} · {L('Yakalanan', 'Tutulan', 'Caught')}: {finalResult.caught}
            </div>
            {finalResult.food > 0 && (
              <div className="text-xs font-bold text-emerald-300">
                Bonus: +{finalResult.food} {L('Karides Yemi!', 'Krevet Yemi!', 'Shrimp Feed!')}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2.5 pt-3">
              <button
                type="button"
                onClick={startGame}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-[#041824] font-display font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                {L('Tekrar Oyna', 'Yenidən Oyna', 'Play Again')}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm cursor-pointer"
              >
                {L('Oyunlar', 'Oyunlar', 'Games')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * MINI GAME HUB SELECTOR
 * ============================================================================ */
export function MiniGameHubModal({ lang = 'tr', onComplete, onClose }: MiniGameHubModalProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);
  const [activeGame, setActiveGame] = useState<MiniGameId>('hub');

  if (activeGame === 'star_catch') {
    return (
      <StarCatchModal
        lang={lang}
        onComplete={(cash, food, score) =>
          onComplete(cash, food, score, L('Yem & Yıldız', 'Yem & Ulduz', 'Feed & Star'))
        }
        onBack={() => setActiveGame('hub')}
        onClose={onClose}
      />
    );
  }

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="tg-modal-safe fixed inset-0 z-50 flex items-start justify-center px-3 overflow-y-auto overscroll-contain touch-pan-y"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-label={L('Mini Oyunlar', 'Mini Oyunlar', 'Mini Games')}
    >
      {activeGame === 'shark_escape' ? (
        <SharkEscapeGame
          lang={lang}
          onComplete={onComplete}
          onBack={() => setActiveGame('hub')}
          onClose={onClose}
        />
      ) : activeGame === 'fishing_timing' ? (
        <FishingTimingGame
          lang={lang}
          onComplete={onComplete}
          onBack={() => setActiveGame('hub')}
          onClose={onClose}
        />
      ) : (
        <div className="my-auto w-full max-w-xl max-h-[90dvh] rounded-3xl border border-cyan-300/40 bg-[#061f33] flex flex-col overflow-hidden shadow-2xl">
          <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-sky-200/15 bg-[#051828]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-300/45 flex items-center justify-center shrink-0">
                <Gamepad2 className="w-5 h-5 text-cyan-300" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-extrabold text-base sm:text-lg text-white leading-tight truncate">
                  {L('Mini Oyunlar', 'Mini Oyunlar', 'Mini Games')}
                </h2>
                <p className="text-[11px] text-sky-200/80 truncate">
                  {L('Oynamak istediğin oyunu seç, para ve yem kazan!', 'Oynamaq istədiyin oyunu seç, pul və yem qazan!', 'Pick a game to earn cash & bonus feed!')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={L('Kapat', 'Bağla', 'Close')}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto drawer-scroll p-4 grid grid-cols-1 gap-3">
            {/* Game 1: Star Catch */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                setActiveGame('star_catch');
              }}
              className="w-full text-left rounded-2xl border border-amber-300/45 bg-[#092438] hover:bg-[#0e324d] p-4 flex items-center gap-3.5 cursor-pointer transition-colors"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-300/55 flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-extrabold text-sm sm:text-base text-white">
                  {L('Yem & Yıldız Yağmuru', 'Yem & Ulduz Yağışı', 'Feed & Star Rain')}
                </div>
                <div className="text-xs text-sky-200/75 line-clamp-2">
                  {L('Yıldız, inci ve yemleri yakala; mayınlardan kaç.', 'Ulduz, mirvari və yemləri tut; minalardan qaç.', 'Catch stars, pearls & food; dodge mines.')}
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-amber-400 text-[#041824] font-display font-extrabold text-xs shrink-0">
                {L('Oyna', 'Oyna', 'Play')}
              </span>
            </button>

            {/* Game 2: Shark Escape */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                setActiveGame('shark_escape');
              }}
              className="w-full text-left rounded-2xl border border-rose-300/45 bg-[#092438] hover:bg-[#0e324d] p-4 flex items-center gap-3.5 cursor-pointer transition-colors"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-300/55 flex items-center justify-center shrink-0">
                <Fish className="w-6 h-6 text-rose-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-extrabold text-sm sm:text-base text-white">
                  {L('Köpekbalığından Kaç', 'Akuladan Qaç', 'Shark Escape')}
                </div>
                <div className="text-xs text-sky-200/75 line-clamp-2">
                  {L('Mercan ve köpekbalıklarından kaçıp inci & altın topla.', 'Mərcan və akulalardan qaçıb mirvari & qızıl topla.', 'Dodge corals & sharks while collecting pearls & coins.')}
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-rose-400 text-[#041824] font-display font-extrabold text-xs shrink-0">
                {L('Oyna', 'Oyna', 'Play')}
              </span>
            </button>

            {/* Game 3: Fishing Timing */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                setActiveGame('fishing_timing');
              }}
              className="w-full text-left rounded-2xl border border-emerald-300/45 bg-[#092438] hover:bg-[#0e324d] p-4 flex items-center gap-3.5 cursor-pointer transition-colors"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-300/55 flex items-center justify-center shrink-0">
                <Target className="w-6 h-6 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-extrabold text-sm sm:text-base text-white">
                  {L('Olta Zamanlaması', 'Tilov Vaxtlama', 'Fishing Timing')}
                </div>
                <div className="text-xs text-sky-200/75 line-clamp-2">
                  {L('İbre yeşil/altın bölgedeyken yakala, seriyi katla!', 'İbrə yaşıl/qızıl bölgədə olanda tut, seriyanı artır!', 'Tap when the needle hits green or gold for combo cash!')}
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-emerald-400 text-[#041824] font-display font-extrabold text-xs shrink-0">
                {L('Oyna', 'Oyna', 'Play')}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
