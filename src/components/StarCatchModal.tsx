import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Gamepad2, Heart, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { formatCoins } from '../game/catalog';
import { LangCode } from '../game/i18n';

interface StarCatchModalProps {
  lang?: LangCode;
  onComplete: (rewardCash: number, bonusFoodQty: number, score: number) => void;
  onBack?: () => void;
  onClose: () => void;
}

type ItemKind = 'food' | 'star' | 'pearl' | 'gem' | 'mine';

interface FallingItem {
  id: number;
  kind: ItemKind;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  swayPhase: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const GAME_DURATION_SEC = 35;

export function StarCatchModal({ lang = 'tr', onComplete, onBack, onClose }: StarCatchModalProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  const [hudScore, setHudScore] = useState(0);
  const [hudTime, setHudTime] = useState(GAME_DURATION_SEC);
  const [hudLives, setHudLives] = useState(3);
  const [hudCombo, setHudCombo] = useState(1);
  const [hudWaveLabel, setHudWaveLabel] = useState(() => L('Sakin Başlangıç', 'Sakit Başlanğıc', 'Calm Start'));
  const [finalResult, setFinalResult] = useState<{ score: number; cash: number; food: number; caught: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<'ready' | 'playing' | 'done'>('ready');
  phaseRef.current = phase;

  const stateRef = useRef({
    playerX: 0.5,
    targetX: 0.5,
    tilt: 0,
    score: 0,
    caught: 0,
    combo: 1,
    streak: 0,
    lives: 3,
    elapsed: 0,
    spawnTimer: 0,
    shake: 0,
    hitFlash: 0,
    nextId: 1,
    items: [] as FallingItem[],
    particles: [] as BurstParticle[],
    floats: [] as FloatText[],
    bubbles: Array.from({ length: 18 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 2 + Math.random() * 5,
      s: 0.04 + Math.random() * 0.09,
    })),
    keys: { left: false, right: false },
  });

  const endGame = () => {
    const s = stateRef.current;
    const cash = Math.max(15, Math.min(450, Math.round(s.score * 0.22)));
    const food = s.score >= 300 ? 4 : s.score >= 160 ? 2 : s.score >= 70 ? 1 : 0;
    setFinalResult({ score: s.score, cash, food, caught: s.caught });
    setPhase('done');
    if (s.score >= 120) soundEngine.playWheelWin('epic');
    else soundEngine.playCoin();
    onComplete(cash, food, s.score);
  };

  const startGame = () => {
    soundEngine.playTap();
    stateRef.current = {
      ...stateRef.current,
      playerX: 0.5,
      targetX: 0.5,
      tilt: 0,
      score: 0,
      caught: 0,
      combo: 1,
      streak: 0,
      lives: 3,
      elapsed: 0,
      spawnTimer: 0.2,
      shake: 0,
      hitFlash: 0,
      items: [],
      particles: [],
      floats: [],
    };
    setHudScore(0);
    setHudTime(GAME_DURATION_SEC);
    setHudLives(3);
    setHudCombo(1);
    setHudWaveLabel(L('Sakin Başlangıç', 'Sakit Başlanğıc', 'Calm Start'));
    setFinalResult(null);
    setPhase('playing');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') stateRef.current.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') stateRef.current.keys.right = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') stateRef.current.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') stateRef.current.keys.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = containerRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let hudSync = 0;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(280, Math.floor(rect.width * dpr));
      canvas.height = Math.max(280, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const spawnBurst = (x: number, y: number, color: string, count = 10) => {
      const s = stateRef.current;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 60 + Math.random() * 140;
        s.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 20,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.25,
          color,
          size: 2.5 + Math.random() * 3.5,
        });
      }
    };

    const drawStar = (x: number, y: number, r: number, rot: number, fill: string, stroke: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r : r * 0.46;
        const a = (Math.PI * i) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = stroke;
      ctx.stroke();
      ctx.restore();
    };

    const drawMine = (x: number, y: number, r: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
        ctx.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1b2e';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#f87171';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#ff3b30';
      ctx.fill();
      ctx.restore();
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) * 0.001));
      lastTs = ts;
      const w = wrap.clientWidth || 360;
      const h = wrap.clientHeight || 420;
      const s = stateRef.current;

      // Underwater gradient backdrop
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0a486e');
      grad.addColorStop(0.55, '#062c47');
      grad.addColorStop(1, '#041726');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Animated sunbeams
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const bx = w * (0.12 + i * 0.25) + Math.sin(ts * 0.0005 + i) * 24;
        const beamGrad = ctx.createLinearGradient(bx, 0, bx + 40, h * 0.85);
        beamGrad.addColorStop(0, 'rgba(125,211,252,0.14)');
        beamGrad.addColorStop(1, 'rgba(125,211,252,0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(bx - 26, 0);
        ctx.lineTo(bx + 26, 0);
        ctx.lineTo(bx + 85, h * 0.9);
        ctx.lineTo(bx - 12, h * 0.9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Ambient bubbles
      ctx.fillStyle = 'rgba(186, 230, 253, 0.26)';
      for (const b of s.bubbles) {
        b.y -= b.s * dt;
        if (b.y < -0.05) {
          b.y = 1.05;
          b.x = Math.random();
        }
        ctx.beginPath();
        ctx.arc(b.x * w + Math.sin(ts * 0.002 + b.r) * 6, b.y * h, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (phaseRef.current === 'playing') {
        s.elapsed += dt;
        const remain = Math.max(0, GAME_DURATION_SEC - s.elapsed);
        // Alternating difficulty waves: easy -> hard -> breather -> fast climax!
        const sec = s.elapsed;
        let speedMul = 1.0;
        let spawnInterval = 0.72;
        let mineChance = 0.14;
        let waveLabel = L('Sakin Başlangıç', 'Sakit Başlanğıc', 'Calm Start');
        if (sec >= 7 && sec < 15) {
          speedMul = 1.48;
          spawnInterval = 0.48;
          mineChance = 0.24;
          waveLabel = L('Hızlı Dalga!', 'Sürətli Dalğa!', 'Fast Wave!');
        } else if (sec >= 15 && sec < 22) {
          speedMul = 0.95;
          spawnInterval = 0.42;
          mineChance = 0.08;
          waveLabel = L('Bonus Yağmuru ★', 'Bonus Yağışı ★', 'Bonus Rain ★');
        } else if (sec >= 22 && sec < 30) {
          speedMul = 1.72;
          spawnInterval = 0.39;
          mineChance = 0.27;
          waveLabel = L('Usta Modu!', 'Usta Rejimi!', 'Pro Mode!');
        } else if (sec >= 30) {
          speedMul = 1.92;
          spawnInterval = 0.34;
          mineChance = 0.22;
          waveLabel = L('Altın Final!', 'Qızıl Final!', 'Gold Finale!');
        }

        // Player movement (keyboard + smooth pointer follow)
        if (s.keys.left) s.targetX -= 1.05 * dt;
        if (s.keys.right) s.targetX += 1.05 * dt;
        s.targetX = Math.max(0.08, Math.min(0.92, s.targetX));
        const prevX = s.playerX;
        s.playerX += (s.targetX - s.playerX) * Math.min(1, dt * 15);
        s.tilt = Math.max(-0.35, Math.min(0.35, (s.playerX - prevX) * 28));

        // Spawn falling items
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = spawnInterval * (0.82 + Math.random() * 0.36);
          const r = Math.random();
          let kind: ItemKind = 'food';
          if (r < mineChance) kind = 'mine';
          else if (r < mineChance + 0.07) kind = 'gem';
          else if (r < mineChance + 0.22) kind = 'pearl';
          else if (r < mineChance + 0.56) kind = 'star';
          else kind = 'food';

          const baseVy = kind === 'gem' ? 0.38 : kind === 'mine' ? 0.31 : kind === 'star' ? 0.29 : 0.26;
          s.items.push({
            id: s.nextId++,
            kind,
            x: 0.08 + Math.random() * 0.84,
            y: -0.06,
            vy: baseVy * speedMul * (0.9 + Math.random() * 0.24),
            size: kind === 'gem' ? 15 : kind === 'mine' ? 16 : kind === 'pearl' ? 14 : 15,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 3.4,
            swayPhase: Math.random() * Math.PI * 2,
          });
        }

        const px = s.playerX * w;
        const py = h - 54;
        const catchRadius = 38;

        for (let i = s.items.length - 1; i >= 0; i--) {
          const it = s.items[i];
          it.y += it.vy * dt;
          it.rot += it.vrot * dt;
          const ix = it.x * w + Math.sin(ts * 0.004 + it.swayPhase) * (it.kind === 'mine' ? 10 : 6);
          const iy = it.y * h;
          const dist = Math.hypot(ix - px, iy - py);

          if (dist < catchRadius + it.size * 0.65) {
            s.items.splice(i, 1);
            if (it.kind === 'mine') {
              s.lives -= 1;
              s.combo = 1;
              s.streak = 0;
              s.shake = 12;
              s.hitFlash = 0.45;
              spawnBurst(ix, iy, '#ef4444', 16);
              s.floats.push({ x: ix, y: iy, text: '-1 ♥', color: '#fca5a5', life: 0, maxLife: 0.75 });
              soundEngine.playBite();
              if (s.lives <= 0) {
                endGame();
                break;
              }
            } else {
              s.streak += 1;
              s.caught += 1;
              s.combo = s.streak >= 14 ? 5 : s.streak >= 9 ? 4 : s.streak >= 5 ? 3 : s.streak >= 2 ? 2 : 1;
              const basePts = it.kind === 'gem' ? 60 : it.kind === 'pearl' ? 35 : it.kind === 'star' ? 22 : 12;
              const gained = basePts * s.combo;
              s.score += gained;
              const color =
                it.kind === 'gem'
                  ? '#f472b6'
                  : it.kind === 'pearl'
                  ? '#e0f2fe'
                  : it.kind === 'star'
                  ? '#fde047'
                  : '#4ade80';
              spawnBurst(ix, iy, color, 11);
              s.floats.push({
                x: ix,
                y: iy,
                text: `+${gained}${s.combo > 1 ? ` x${s.combo}` : ''}`,
                color,
                life: 0,
                maxLife: 0.7,
              });
              soundEngine.playBubble(0.95 + Math.min(0.6, s.combo * 0.1));
            }
            continue;
          }

          if (it.y > 1.08) {
            if (it.kind === 'star' || it.kind === 'pearl' || it.kind === 'gem') {
              s.streak = 0;
              s.combo = 1;
            }
            s.items.splice(i, 1);
          }
        }

        if (remain <= 0 && phaseRef.current === 'playing') {
          endGame();
        }

        hudSync += dt;
        if (hudSync >= 0.08) {
          hudSync = 0;
          setHudScore(s.score);
          setHudTime(Math.ceil(remain));
          setHudLives(s.lives);
          setHudCombo(s.combo);
          setHudWaveLabel(waveLabel);
        }
      }

      // Apply screen shake
      ctx.save();
      if (s.shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
        s.shake *= Math.pow(0.05, dt);
      }

      // Draw falling items
      for (const it of s.items) {
        const ix = it.x * w + Math.sin(ts * 0.004 + it.swayPhase) * (it.kind === 'mine' ? 10 : 6);
        const iy = it.y * h;
        if (it.kind === 'star') {
          drawStar(ix, iy, it.size, it.rot, '#fde047', '#d97706');
        } else if (it.kind === 'pearl') {
          const pg = ctx.createRadialGradient(ix - 4, iy - 4, 2, ix, iy, it.size);
          pg.addColorStop(0, '#ffffff');
          pg.addColorStop(0.7, '#bae6fd');
          pg.addColorStop(1, '#38bdf8');
          ctx.beginPath();
          ctx.arc(ix, iy, it.size * 0.88, 0, Math.PI * 2);
          ctx.fillStyle = pg;
          ctx.fill();
        } else if (it.kind === 'gem') {
          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(it.rot * 0.5);
          ctx.beginPath();
          ctx.moveTo(0, -it.size);
          ctx.lineTo(it.size * 0.82, 0);
          ctx.lineTo(0, it.size);
          ctx.lineTo(-it.size * 0.82, 0);
          ctx.closePath();
          ctx.fillStyle = '#ec4899';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#fbcfe8';
          ctx.stroke();
          ctx.restore();
        } else if (it.kind === 'food') {
          ctx.beginPath();
          ctx.arc(ix, iy, it.size * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = '#4ade80';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#15803d';
          ctx.stroke();
        } else {
          drawMine(ix, iy, it.size, it.rot);
        }
      }

      // Draw animated golden-coral catcher fish/net
      const px = s.playerX * w;
      const py = h - 54;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(s.tilt);
      // Glow halo
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
      ctx.fill();
      // Basket rim
      ctx.beginPath();
      ctx.ellipse(0, 2, 34, 15, 0, 0, Math.PI);
      ctx.fillStyle = '#0ea5e9';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#fde047';
      ctx.stroke();
      // Rim top
      ctx.beginPath();
      ctx.ellipse(0, 2, 34, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#082f49';
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Cute side fins
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-34, 2);
      ctx.lineTo(-46, -8);
      ctx.lineTo(-44, 12);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(34, 2);
      ctx.lineTo(46, -8);
      ctx.lineTo(44, 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Draw particles
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          s.particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 180 * dt;
        ctx.globalAlpha = 1 - pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating texts
      ctx.font = '800 15px Outfit, system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let i = s.floats.length - 1; i >= 0; i--) {
        const fl = s.floats[i];
        fl.life += dt;
        if (fl.life >= fl.maxLife) {
          s.floats.splice(i, 1);
          continue;
        }
        fl.y -= 48 * dt;
        ctx.globalAlpha = 1 - fl.life / fl.maxLife;
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // Red damage flash
      if (s.hitFlash > 0) {
        ctx.fillStyle = `rgba(239, 68, 68, ${s.hitFlash * 0.45})`;
        ctx.fillRect(0, 0, w, h);
        s.hitFlash = Math.max(0, s.hitFlash - dt * 1.8);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const updatePointerX = (clientX: number) => {
    const wrap = containerRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    stateRef.current.targetX = (clientX - rect.left) / Math.max(1, rect.width);
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="tg-modal-safe fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain touch-pan-y"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Yem ve Yıldız Yağmuru"
    >
      <div className="my-auto w-full max-w-xl max-h-[94dvh] rounded-3xl border border-amber-300/45 bg-[#061f33] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-sky-200/15 bg-[#051828]">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label={L('Oyunlar', 'Oyunlar', 'Games')}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/50 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-base text-white leading-tight truncate">
                {L('Yem & Yıldız Yağmuru', 'Yem & Ulduz Yağışı', 'Feed & Star Rain')}
              </h2>
              <p className="text-[11px] text-sky-200/80 truncate">{hudWaveLabel}</p>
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

        {/* Live HUD strip */}
        <div className="shrink-0 px-4 py-2 bg-[#07263d] border-b border-white/10 flex items-center justify-between gap-2 text-xs font-mono-num">
          <span className="font-extrabold text-[#fde047]">{L('Skor', 'Xal', 'Score')}: {hudScore}</span>
          <span className="font-extrabold text-sky-200">{L('Süre', 'Vaxt', 'Time')}: {hudTime}s</span>
          <span className="font-extrabold text-emerald-300">x{hudCombo}</span>
          <span className="inline-flex items-center gap-0.5">
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                className={`w-4 h-4 ${i < hudLives ? 'text-rose-400 fill-rose-400' : 'text-white/20'}`}
              />
            ))}
          </span>
        </div>

        {/* Canvas Arena */}
        <div
          ref={containerRef}
          className="relative w-full h-[50dvh] min-h-[220px] max-h-[460px] touch-none select-none overflow-hidden"
          onPointerDown={(e) => updatePointerX(e.clientX)}
          onPointerMove={(e) => {
            if (e.buttons > 0 || e.pointerType === 'touch') updatePointerX(e.clientX);
          }}
          onTouchMove={(e) => {
            if (e.touches[0]) updatePointerX(e.touches[0].clientX);
          }}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />

          {phase === 'ready' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#041824]/70">
              <Sparkles className="w-10 h-10 text-amber-300 mb-2" />
              <h3 className="font-display font-extrabold text-xl text-white">
                {L('Yıldızları Yakala!', 'Ulduzları Tut!', 'Catch the Stars!')}
              </h3>
              <p className="text-xs text-sky-100/90 mt-1.5 max-w-xs leading-relaxed">
                {L(
                  'Parmağınla sepeti sağa-sola kaydır. Yıldız, İnci, Yem ve Elmasları topla; kırmızı dikenli mayından kaç! Dalgalar bazen sakinleşir, bazen hızlanır!',
                  'Barmağınla səbəti sağa-sola sürüşdür. Ulduz, Mirvari, Yem və Almazları topla; qırmızı tikanlı minadan qaç! Dalğalar bəzən sakitləşir, bəzən sürətlənir!',
                  'Slide the basket left & right. Catch stars, pearls, food & gems; dodge red mines! Waves alternate calm and fast!'
                )}
              </p>
              <button
                type="button"
                onClick={startGame}
                className="mt-4 px-8 py-3 rounded-2xl bg-gradient-to-b from-[#fde047] to-[#f59e0b] text-[#041824] font-display font-extrabold text-base inline-flex items-center gap-2 cursor-pointer shadow-lg active:scale-[0.96]"
              >
                <Play className="w-5 h-5 fill-current" />
                {L('Başla', 'Başla', 'Start')}
              </button>
            </div>
          )}

          {phase === 'done' && finalResult && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#041824]/82">
              <div className="font-display font-extrabold text-2xl text-[#fde047]">
                +{formatCoins(finalResult.cash)}
              </div>
              <div className="text-sm font-bold text-white mt-1">
                {L('Skor', 'Xal', 'Score')}: {finalResult.score} · {L('Yakalanan', 'Tutulan', 'Caught')}: {finalResult.caught}
              </div>
              {finalResult.food > 0 && (
                <div className="text-xs font-bold text-emerald-300 mt-1">
                  Bonus: +{finalResult.food} {L('Karides Yemi!', 'Krevet Yemi!', 'Shrimp Feed!')}
                </div>
              )}
              <div className="flex gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={startGame}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-b from-[#fde047] to-[#f59e0b] text-[#041824] font-display font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  {L('Tekrar Oyna', 'Yenidən Oyna', 'Play Again')}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm cursor-pointer"
                >
                  {L('Çık', 'Çıx', 'Exit')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
