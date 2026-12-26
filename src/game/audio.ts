import { assetUrl } from './paths';
import { RarityId } from './types';

type SoundKey = 'feed_plop' | 'shock' | 'trade_up';

const SOUND_FILES: Record<SoundKey, string> = {
  feed_plop: 'audio/feed_plop.mp3',
  shock: 'audio/shock.mp3',
  trade_up: 'audio/trade_up.mp3',
};

/**
 * Clean crisp casino-style synthesized audio engine:
 * - Only wheel, case, and feed sounds play (all UI/menu sounds stay silent).
 * - Wheel ticks sound like a ceramic/wood casino flapper peg click (~22ms).
 * - Case ticks sound like a snappy slot-reel mechanical click (~18ms).
 * - Case open sounds like a bright casino latch + short rising chime (~260ms).
 * - Case & wheel reveal hits are sparkling, rarity-tiered casino bell chords (~0.28–0.56s).
 * - Wheel lose is a muted, crisp two-note casino miss (~260ms).
 */
class AquariumAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private loading = new Map<SoundKey, Promise<AudioBuffer | null>>();
  private preloaded = false;
  private lastTickMs = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private globalUnlockBound = false;

  private resumeContext(ctx: AudioContext): void {
    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      ctx.resume().catch(() => {});
    }
  }

  private bindGlobalUnlock(): void {
    if (this.globalUnlockBound || typeof document === 'undefined') return;
    this.globalUnlockBound = true;
    const wake = () => this.unlock();
    document.addEventListener('pointerdown', wake, { capture: true, passive: true });
    document.addEventListener('touchstart', wake, { capture: true, passive: true });
    document.addEventListener('keydown', wake, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.ctx) {
        this.resumeContext(this.ctx);
      }
    });
    document.addEventListener('focusin', () => {
      if (this.ctx) this.resumeContext(this.ctx);
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.bindGlobalUnlock();
    if (this.ctx) {
      const state = this.ctx.state as string;
      if (state === 'closed') {
        this.ctx = null;
      }
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    this.resumeContext(this.ctx);
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.08);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.preloaded) {
      this.preloaded = true;
      void this.preloadAll();
    }
  }

  public preloadAll(): void {
    if (typeof window === 'undefined') return;
    (Object.keys(SOUND_FILES) as SoundKey[]).forEach((key) => {
      void this.loadBuffer(key);
    });
  }

  private loadBuffer(key: SoundKey): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) return Promise.resolve(cached);
    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const p = fetch(assetUrl(SOUND_FILES[key]))
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (!arr) return null;
        const ctx = this.ensureContext();
        if (!ctx) return null;
        return ctx.decodeAudioData(arr);
      })
      .then((decoded) => {
        if (decoded) this.buffers.set(key, decoded);
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.loading.delete(key);
      });

    this.loading.set(key, p);
    return p;
  }

  private playBuffer(key: SoundKey, volume = 0.6, playbackRate = 1): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const buf = this.buffers.get(key);
    if (!buf) {
      void this.loadBuffer(key).then((loaded) => {
        if (loaded && !this.muted && this.ctx && this.ctx.state === 'running') {
          this.triggerNode(this.ctx, loaded, volume, playbackRate);
        }
      });
      return;
    }
    this.triggerNode(ctx, buf, volume, playbackRate);
  }

  private triggerNode(ctx: AudioContext, buf: AudioBuffer, volume: number, playbackRate: number): void {
    try {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buf;
      src.playbackRate.value = Math.max(0.5, Math.min(2.0, playbackRate));
      gain.gain.value = Math.max(0.01, Math.min(1.0, volume));
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore playback race errors gracefully
    }
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    endFreq?: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t0 = ctx.currentTime + startOffset;
    const tEnd = t0 + duration;

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), tEnd);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(tEnd + 0.02);
  }

  private playFilteredClick(
    ctx: AudioContext,
    centerFreq: number,
    q: number,
    duration: number,
    gainPeak: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = centerFreq;
    filter.Q.value = q;
    const g = ctx.createGain();
    const t0 = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.01);
  }

  private playCasinoBellChord(rarity: RarityId): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      if (rarity === 'common') {
        // Short clean casino coin ding (~0.28s)
        this.playTone(ctx, 783.99, 0.0, 0.16, 0.16, 'sine');
        this.playTone(ctx, 1046.5, 0.045, 0.24, 0.15, 'triangle');
      } else if (rarity === 'rare') {
        // Bright 2-note slot chime (~0.36s)
        this.playTone(ctx, 880.0, 0.0, 0.18, 0.14, 'triangle');
        this.playTone(ctx, 1174.66, 0.055, 0.28, 0.16, 'sine');
        this.playTone(ctx, 1760.0, 0.08, 0.26, 0.08, 'sine');
      } else if (rarity === 'epic') {
        // Sparkling 3-note casino arpeggio (~0.44s)
        this.playTone(ctx, 659.25, 0.0, 0.22, 0.14, 'triangle');
        this.playTone(ctx, 987.77, 0.05, 0.26, 0.16, 'triangle');
        this.playTone(ctx, 1318.51, 0.10, 0.34, 0.17, 'sine');
        this.playTone(ctx, 1975.53, 0.13, 0.30, 0.09, 'sine');
      } else if (rarity === 'legendary') {
        // Punchy casino winning bell triad (~0.50s)
        this.playTone(ctx, 160, 0.0, 0.10, 0.16, 'triangle', 72);
        this.playTone(ctx, 587.33, 0.0, 0.36, 0.13, 'triangle');
        this.playTone(ctx, 880.0, 0.045, 0.38, 0.15, 'triangle');
        this.playTone(ctx, 1174.66, 0.09, 0.40, 0.18, 'sine');
        this.playTone(ctx, 1760.0, 0.14, 0.36, 0.12, 'sine');
      } else {
        // Gold ★: crisp glittering high casino bell shower (~0.56s)
        this.playTone(ctx, 135, 0.0, 0.14, 0.20, 'triangle', 60);
        this.playTone(ctx, 783.99, 0.0, 0.40, 0.14, 'triangle');
        this.playTone(ctx, 1046.5, 0.04, 0.42, 0.16, 'triangle');
        this.playTone(ctx, 1318.51, 0.08, 0.44, 0.16, 'sine');
        this.playTone(ctx, 1567.98, 0.12, 0.44, 0.17, 'sine');
        this.playTone(ctx, 2093.0, 0.16, 0.40, 0.13, 'sine');
        this.playTone(ctx, 2637.02, 0.20, 0.34, 0.08, 'sine');
      }
    } catch {
      // ignore audio context races
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  // Menu / UI / ambient sounds disabled (only wheel, case, and feed sounds play!)
  public playTap(): void {}

  public playClick(): void {}

  public playBubble(_pitchScale = 1): void {}

  public playFeedPlop(): void {
    this.playBuffer('feed_plop', 0.54, 0.92 + Math.random() * 0.18);
  }

  // Coin / button / sell sounds are silent (only spin, wheel and feed sounds play).
  public playCoin(): void {}

  public playBigWin(): void {
    this.playCasinoBellChord('legendary');
  }

  public playJackpot(): void {
    this.playCasinoBellChord('gold');
  }

  public playLose(): void {}

  public playWheelWin(_rarity: RarityId = 'rare'): void {}

  public playWheelLose(): void {}

  public playEggLay(): void {}

  public playEggCollect(): void {}

  public playHatch(): void {}

  public playWheelTick(speedRatio = 1): void {
    if (this.muted || typeof window === 'undefined') return;
    const now = performance.now();
    if (now - this.lastTickMs < 24) return;
    this.lastTickMs = now;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      // Crisp casino wheel flapper peg click (~22ms)
      const clamped = Math.min(1, Math.max(0, speedRatio));
      const freq = 1450 + (1 - clamped) * 650;
      this.playFilteredClick(ctx, freq, 5.2, 0.022, 0.24);
      this.playTone(ctx, 560 + (1 - clamped) * 240, 0.0, 0.024, 0.09, 'triangle', 210);
    } catch {
      // ignore
    }
  }

  public playWheelStop(): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      // Solid magnetic wheel lock thump (~95ms)
      this.playFilteredClick(ctx, 900, 3.0, 0.032, 0.22);
      this.playTone(ctx, 240, 0.0, 0.09, 0.18, 'triangle', 95);
    } catch {
      // ignore
    }
  }

  public playCaseOpen(): void {}

  public playCaseTick(speedRatio = 1): void {
    if (this.muted || typeof window === 'undefined') return;
    const now = performance.now();
    if (now - this.lastTickMs < 22) return;
    this.lastTickMs = now;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      // Snappy mechanical slot-reel click (~18ms)
      const clamped = Math.min(1, Math.max(0, speedRatio));
      const freq = 2200 + (1 - clamped) * 700;
      this.playFilteredClick(ctx, freq, 6.5, 0.018, 0.19);
      this.playTone(ctx, 880 + (1 - clamped) * 320, 0.0, 0.018, 0.06, 'sine', 420);
    } catch {
      // ignore
    }
  }

  public playCaseReveal(rarity: RarityId, _itemValue = 0): void {
    // Shock impact when a purple (epic) or red (legendary) fish drops from a case.
    if (rarity === 'epic' || rarity === 'legendary') {
      this.playBuffer('shock', 0.72, rarity === 'legendary' ? 0.92 : 1);
    } else if (rarity === 'gold') {
      this.playBuffer('shock', 0.78, 0.88);
      this.playCasinoBellChord('gold');
    }
  }

  public playTradeComplete(): void {
    this.playBuffer('trade_up', 0.7, 1);
  }

  public playBite(): void {}

  public playFishDied(): void {}
}

export const soundEngine = new AquariumAudio();
