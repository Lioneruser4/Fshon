import { assetUrl } from './paths';
import { RarityId } from './types';

type SoundKey =
  | 'case_open'
  | 'case_tick'
  | 'wheel_stop'
  | 'reveal_common'
  | 'reveal_rare'
  | 'reveal_epic'
  | 'reveal_gold'
  | 'shock';

const SOUND_FILES: Record<SoundKey, string> = {
  case_open: 'audio/case_open.mp3',
  case_tick: 'audio/case_tick.mp3',
  wheel_stop: 'audio/wheel_stop.mp3',
  reveal_common: 'audio/reveal_common.mp3',
  reveal_rare: 'audio/reveal_rare.mp3',
  reveal_epic: 'audio/reveal_epic.mp3',
  reveal_gold: 'audio/reveal_gold.mp3',
  shock: 'audio/shock.mp3',
};

/**
 * Case-only audio engine:
 * - ALL button/UI/menu/feed/coin/trade/ambient sounds are completely silenced.
 * - ONLY case/wheel roulette tick, open, stop, and reveal sounds play.
 * - Epic (purple), Legendary (red), Gold (yellow) drops or big cash (>= 50k) trigger the CS:GO-style shock sound!
 */
class AquariumAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private loading = new Map<SoundKey, Promise<AudioBuffer | null>>();
  private preloaded = false;
  private lastTickMs = 0;
  private noiseBuffer: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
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

  private playBuffer(key: SoundKey, volume = 0.72, playbackRate = 1): boolean {
    if (this.muted || typeof window === 'undefined') return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const buf = this.buffers.get(key);
    if (!buf) {
      void this.loadBuffer(key);
      return false;
    }
    this.triggerNode(ctx, buf, volume, playbackRate);
    return true;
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
    src.start(0);
    src.stop(t0 + duration + 0.01);
  }

  private playShockSynthFallback(ctx: AudioContext): void {
    try {
      // Dramatic CS:GO-style sub impact + high shimmer chord
      this.playTone(ctx, 130, 0.0, 0.35, 0.32, 'sawtooth', 48);
      this.playTone(ctx, 659.25, 0.02, 0.45, 0.14, 'triangle');
      this.playTone(ctx, 987.77, 0.06, 0.50, 0.16, 'triangle');
      this.playTone(ctx, 1318.51, 0.10, 0.55, 0.18, 'sine');
      this.playTone(ctx, 1975.53, 0.14, 0.52, 0.14, 'sine');
    } catch {
      // ignore
    }
  }

  private playCasinoBellChord(rarity: RarityId): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      if (rarity === 'common') {
        this.playTone(ctx, 783.99, 0.0, 0.16, 0.14, 'sine');
        this.playTone(ctx, 1046.5, 0.045, 0.24, 0.13, 'triangle');
      } else {
        this.playTone(ctx, 880.0, 0.0, 0.18, 0.14, 'triangle');
        this.playTone(ctx, 1174.66, 0.055, 0.28, 0.15, 'sine');
      }
    } catch {
      // ignore
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  // ALL non-case button/UI/ambient sounds are completely silenced!
  public playTap(): void {}
  public playClick(): void {}
  public playBubble(_pitchScale = 1): void {}
  public playFeedPlop(): void {}
  public playCoin(): void {}
  public playLose(): void {}
  public playWheelLose(): void {}
  public playEggLay(): void {}
  public playEggCollect(): void {}
  public playHatch(): void {}
  public playBite(): void {}
  public playFishDied(): void {}
  public playTradeComplete(): void {}

  public playShock(): void {
    if (this.muted || typeof window === 'undefined') return;
    const played = this.playBuffer('shock', 0.92, 1.0);
    if (!played) {
      const ctx = this.ensureContext();
      if (ctx) this.playShockSynthFallback(ctx);
    }
  }

  public playBigWin(): void {
    this.playShock();
  }

  public playJackpot(): void {
    this.playShock();
  }

  public playWheelWin(rarity: RarityId = 'rare', itemValue = 0): void {
    this.playCaseReveal(rarity, itemValue);
  }

  public playWheelTick(speedRatio = 1): void {
    this.playCaseTick(speedRatio);
  }

  public playWheelStop(): void {
    if (this.muted || typeof window === 'undefined') return;
    if (this.playBuffer('wheel_stop', 0.65, 1.0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      this.playFilteredClick(ctx, 900, 3.0, 0.032, 0.22);
      this.playTone(ctx, 240, 0.0, 0.09, 0.16, 'triangle', 95);
    } catch {
      // ignore
    }
  }

  public playCaseOpen(): void {
    if (this.muted || typeof window === 'undefined') return;
    if (this.playBuffer('case_open', 0.72, 1.0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      this.playFilteredClick(ctx, 2100, 3.5, 0.03, 0.2);
      this.playTone(ctx, 523.25, 0.015, 0.14, 0.12, 'triangle');
      this.playTone(ctx, 783.99, 0.08, 0.18, 0.14, 'sine');
    } catch {
      // ignore
    }
  }

  public playCaseTick(speedRatio = 1): void {
    if (this.muted || typeof window === 'undefined') return;
    const now = performance.now();
    if (now - this.lastTickMs < 24) return;
    this.lastTickMs = now;
    const clamped = Math.min(1, Math.max(0, speedRatio));
    if (this.playBuffer('case_tick', 0.45, 0.94 + (1 - clamped) * 0.14)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const freq = 2200 + (1 - clamped) * 700;
      this.playFilteredClick(ctx, freq, 6.5, 0.018, 0.19);
      this.playTone(ctx, 880 + (1 - clamped) * 320, 0.0, 0.018, 0.06, 'sine', 420);
    } catch {
      // ignore
    }
  }

  public playCaseReveal(rarity: RarityId, itemValue = 0): void {
    if (this.muted || typeof window === 'undefined') return;
    // CS:GO-style shock sound for purple (epic), red (legendary), gold (yellow), or big cash (>= 50k)!
    if (rarity === 'epic' || rarity === 'legendary' || rarity === 'gold' || itemValue >= 50000) {
      this.playShock();
      return;
    }
    if (rarity === 'rare') {
      if (!this.playBuffer('reveal_rare', 0.65, 1.0)) this.playCasinoBellChord('rare');
      return;
    }
    if (!this.playBuffer('reveal_common', 0.58, 1.0)) this.playCasinoBellChord('common');
  }
}

export const soundEngine = new AquariumAudio();
