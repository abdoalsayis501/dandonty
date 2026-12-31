/**
 * Zero-stutter pre-rendered romantic music loop & ultra-light SFX engine.
 *
 * - Plays pre-rendered seamless 16-bar loop (`./media/background-music.m4a`)
 *   through a single lightweight GainNode (NO real-time oscillators or FFT
 *   convolver reverb on the phone CPU — zero crackling/buzzing/stuttering!).
 * - Safe headroom (master gain <= 0.65) prevents clipping on mobile speakers.
 * - Full background pause/resume lifecycle (visibilitychange, pagehide,
 *   and native Android onPause/onStop/onResume bridge) without restarting.
 */

export type MusicMood =
  | 'romantic'
  | 'fireworks'
  | 'letter'
  | 'comic'
  | 'blackout'
  | 'silent'
  | 'voiceover'
  | 'hologram';

type MediaLifecycleHandler = (state: 'pause' | 'resume' | 'destroy') => void;

const NORMAL_LEVEL = 0.56;

const MOOD_LEVEL: Record<MusicMood, number> = {
  romantic: NORMAL_LEVEL,
  fireworks: 0.62,
  letter: 0.48,
  comic: 0.32,
  blackout: 0.24,
  silent: 0.0,
  voiceover: 0.06, // ~10.7% of normal romantic level (movie-dialogue ducking)
  hologram: 0.64,
};

class RomanticAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgAudio: HTMLAudioElement | null = null;
  private bgSourceConnected = false;
  private noiseBuffer: AudioBuffer | null = null;

  private musicStarted = false;
  private bgPausedForApp = false;
  private pausedForVideo = false;
  private pauseFadeTimer: number | null = null;
  private mood: MusicMood = 'romantic';
  private currentGainTarget = NORMAL_LEVEL;
  private volumeRafId: number | null = null;
  private lifecycleBound = false;
  private mediaHandlers = new Set<MediaLifecycleHandler>();

  constructor() {
    this.bindLifecycle();
  }

  public registerMediaLifecycle(handler: MediaLifecycleHandler): () => void {
    this.mediaHandlers.add(handler);
    return () => {
      this.mediaHandlers.delete(handler);
    };
  }

  private bindLifecycle(): void {
    if (this.lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.lifecycleBound = true;

    const dispatch = (state: 'pause' | 'resume' | 'destroy') => {
      if (state === 'pause') {
        this.pauseForBackground();
      } else if (state === 'resume') {
        this.resumeFromBackground();
      } else if (state === 'destroy') {
        this.dispose();
      }
      this.mediaHandlers.forEach((fn) => {
        try {
          fn(state);
        } catch {
          // Ignore handler errors
        }
      });
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        dispatch('pause');
      } else {
        dispatch('resume');
      }
    });

    window.addEventListener('pagehide', () => dispatch('pause'));
    window.addEventListener('pageshow', (e) => {
      if (!document.hidden || e.persisted) {
        dispatch('resume');
      }
    });

    // Global bridge invoked synchronously by Android MainActivity onPause/onStop/onResume/onDestroy
    const win = window as unknown as {
      __dandontyLifecycle?: (state: 'pause' | 'resume' | 'destroy') => void;
    };
    win.__dandontyLifecycle = (state) => dispatch(state);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx({ latencyHint: 'playback' });
      this.ctx = ctx;

      // Single clean music GainNode directly to destination (zero heavy DSP/reverb/clipping!)
      const musicGain = ctx.createGain();
      musicGain.gain.value = 0.0001;
      musicGain.connect(ctx.destination);

      // Gentle separate SFX GainNode with generous headroom (<= 0.55)
      const sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.52;
      sfxGain.connect(ctx.destination);

      // Tiny short noise buffer for soft ribbon/page swoosh SFX
      const nLen = Math.floor(ctx.sampleRate * 0.8);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.musicGain = musicGain;
      this.sfxGain = sfxGain;
      this.noiseBuffer = nBuf;
      return ctx;
    } catch {
      return null;
    }
  }

  private ensureBgAudio(): HTMLAudioElement | null {
    if (this.bgAudio) return this.bgAudio;
    try {
      const audio = new Audio('./media/background-music.m4a');
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 1.0; // Controlled cleanly via musicGain (or fallback direct volume)
      audio.setAttribute('playsinline', 'true');
      this.bgAudio = audio;
      return audio;
    } catch {
      return null;
    }
  }

  private connectBgAudioToGain(): boolean {
    if (this.bgSourceConnected) return true;
    const ctx = this.ensureContext();
    const audio = this.ensureBgAudio();
    if (!ctx || !audio || !this.musicGain) return false;
    try {
      const src = ctx.createMediaElementSource(audio);
      src.connect(this.musicGain);
      this.bgSourceConnected = true;
      return true;
    } catch {
      return false;
    }
  }

  private rampDirectVolume(audio: HTMLAudioElement, target: number, durSec: number): void {
    if (this.volumeRafId !== null) {
      window.cancelAnimationFrame(this.volumeRafId);
      this.volumeRafId = null;
    }
    const startVol = audio.volume;
    const clampedTarget = Math.max(0, Math.min(0.65, target));
    const durMs = Math.max(durSec * 1000, 120);
    const startTs = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - startTs) / durMs, 1);
      try {
        audio.volume = startVol + (clampedTarget - startVol) * t;
      } catch {
        return;
      }
      if (t < 1) {
        this.volumeRafId = window.requestAnimationFrame(tick);
      } else {
        this.volumeRafId = null;
      }
    };
    this.volumeRafId = window.requestAnimationFrame(tick);
  }

  private setGainSmooth(target: number, durSec: number): void {
    const clamped = Math.max(0, Math.min(0.65, target));
    this.currentGainTarget = clamped;

    const ctx = this.ctx;
    if (this.bgSourceConnected && ctx && this.musicGain) {
      try {
        const now = ctx.currentTime;
        const g = this.musicGain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(Math.max(0, g.value), now);
        g.linearRampToValueAtTime(clamped, now + Math.max(durSec, 0.08));
        return;
      } catch {
        // Fall through to direct element volume
      }
    }

    if (this.bgAudio) {
      this.rampDirectVolume(this.bgAudio, clamped, durSec);
    }
  }

  public getAudioContext(): AudioContext | null {
    return this.ensureContext();
  }

  /**
   * Unlocks Web Audio & preloads the seamless background music loop synchronously inside a user gesture.
   */
  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const audio = this.ensureBgAudio();
      if (audio) {
        audio.load();
      }
      if (ctx) {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch {
      // Ignore safely
    }
  }

  /**
   * Starts the pre-rendered seamless romantic music loop once.
   * Never restarts across scenes.
   */
  public startMusic(): void {
    try {
      if (this.musicStarted) return;
      const ctx = this.ensureContext();
      const audio = this.ensureBgAudio();
      if (!audio) return;

      if (ctx && ctx.state === 'suspended' && !document.hidden) {
        void ctx.resume().catch(() => {});
      }

      const usingGainNode = this.connectBgAudioToGain();
      this.musicStarted = true;
      this.bgPausedForApp = false;

      if (usingGainNode && this.musicGain && ctx) {
        const now = ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(0.0001, now);
      } else {
        audio.volume = 0.001;
      }

      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Will resume cleanly if unlocked on next gesture
        });
      }

      const target = MOOD_LEVEL[this.mood] ?? NORMAL_LEVEL;
      this.setGainSmooth(target, 1.8);
    } catch {
      // Ignore safely
    }
  }

  public setMood(nextMood: MusicMood, fadeDurationSec?: number): void {
    this.mood = nextMood;
    if (!this.musicStarted) return;
    if (this.pausedForVideo && nextMood !== 'silent') {
      return;
    }
    const target = MOOD_LEVEL[nextMood] ?? NORMAL_LEVEL;
    const defaultDur =
      nextMood === 'silent'
        ? 0.6
        : nextMood === 'voiceover'
          ? 0.85
          : nextMood === 'comic'
            ? 0.25
            : nextMood === 'hologram'
              ? 1.4
              : 1.0;
    this.setGainSmooth(target, fadeDurationSec ?? defaultDur);
  }

  /**
   * Fades background music smoothly to 0% over ~0.6s and then ACTUALLY calls bgAudio.pause()
   * so Android's Audio Focus & MediaCodec never contend with the couple video stream!
   */
  public pauseMusicForVideo(fadeSec = 0.6): void {
    this.mood = 'silent';
    this.pausedForVideo = true;
    if (this.pauseFadeTimer !== null) {
      window.clearTimeout(this.pauseFadeTimer);
      this.pauseFadeTimer = null;
    }
    if (!this.musicStarted) return;

    this.setGainSmooth(0, fadeSec);
    const delayMs = Math.max(120, Math.round(fadeSec * 1000) + 40);
    this.pauseFadeTimer = window.setTimeout(() => {
      this.pauseFadeTimer = null;
      if (!this.pausedForVideo) return;
      try {
        if (this.bgAudio && !this.bgAudio.paused) {
          this.bgAudio.pause();
        }
      } catch {
        // Ignore safely
      }
    }, delayMs);
  }

  /**
   * Resumes background music via bgAudio.play() right from the exact paused timestamp
   * (never restarting from 0) and fades softly up to the requested mood (e.g. ~10% voiceover bed).
   */
  public resumeMusicAfterVideo(nextMood: MusicMood = 'voiceover', fadeSec = 0.85): void {
    this.pausedForVideo = false;
    this.mood = nextMood;
    if (this.pauseFadeTimer !== null) {
      window.clearTimeout(this.pauseFadeTimer);
      this.pauseFadeTimer = null;
    }
    if (!this.musicStarted || document.hidden) return;

    try {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (this.bgAudio) {
        if (this.bgSourceConnected && this.musicGain && this.ctx) {
          const now = this.ctx.currentTime;
          this.musicGain.gain.cancelScheduledValues(now);
          this.musicGain.gain.setValueAtTime(0.0001, now);
        } else {
          this.bgAudio.volume = 0.001;
        }
        if (this.bgAudio.paused) {
          const p = this.bgAudio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      }
      const target = MOOD_LEVEL[nextMood] ?? NORMAL_LEVEL;
      this.setGainSmooth(target, fadeSec);
    } catch {
      // Ignore safely
    }
  }

  /**
   * Immediately pauses background music & suspends AudioContext when app goes to background.
   * Preserves exact playback position (currentTime) so resume continues smoothly.
   */
  public pauseForBackground(): void {
    try {
      if (this.volumeRafId !== null) {
        window.cancelAnimationFrame(this.volumeRafId);
        this.volumeRafId = null;
      }
      if (this.bgAudio && !this.bgAudio.paused) {
        this.bgAudio.pause();
        this.bgPausedForApp = true;
      }
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } catch {
      // Ignore safely
    }
  }

  /**
   * Resumes background music smoothly from the exact paused position when returning to app.
   * Never restarts music from 0, and stays paused while the couple video is active.
   */
  public resumeFromBackground(): void {
    try {
      if (!this.musicStarted || document.hidden) return;
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (this.pausedForVideo) {
        // Keep background music paused while video is playing
        return;
      }
      if (this.bgAudio && this.bgPausedForApp) {
        this.bgPausedForApp = false;
        if (this.bgSourceConnected && this.musicGain && this.ctx) {
          const now = this.ctx.currentTime;
          this.musicGain.gain.cancelScheduledValues(now);
          this.musicGain.gain.setValueAtTime(this.currentGainTarget, now);
        }
        const p = this.bgAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      }
    } catch {
      // Ignore safely
    }
  }

  /* ── Ultra-Light Clean Sound Effects (zero heavy DSP/reverb!) ─────────── */

  private playTone(
    freq: number,
    timeOffset: number,
    dur: number,
    peak: number,
    type: OscillatorType = 'sine',
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || ctx.state === 'suspended') return;
    const t0 = ctx.currentTime + timeOffset;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private playSoftWhoosh(fStart: number, fEnd: number, dur: number, peak: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer || ctx.state === 'suspended') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(fStart, now);
    bp.frequency.exponentialRampToValueAtTime(fEnd, now + dur);
    bp.Q.value = 1.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.04);
  }

  public playWrongDate(): void {
    try {
      this.playTone(349.23, 0, 0.3, 0.14);
      this.playTone(311.13, 0.15, 0.34, 0.13);
    } catch {
      // Ignore
    }
  }

  public playUnlockSuccess(): void {
    try {
      const notes = [523.25, 659.25, 698.46, 783.99, 1046.5];
      notes.forEach((hz, i) => this.playTone(hz, i * 0.085, 0.85, 0.11));
    } catch {
      // Ignore
    }
  }

  public playCountdownTick(step: number): void {
    try {
      const hzMap: Record<number, number> = { 3: 523.25, 2: 659.25, 1: 783.99 };
      this.playTone(hzMap[step] ?? 587.33, 0, 0.55, 0.13);
    } catch {
      // Ignore
    }
  }

  public playGiftOpen(): void {
    try {
      this.playSoftWhoosh(900, 3200, 0.55, 0.16);
      this.playTone(180, 0.6, 0.28, 0.16, 'sine', 420);
      const shimmer = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      shimmer.forEach((hz, i) => this.playTone(hz, 0.66 + i * 0.075, 0.9, 0.08));
    } catch {
      // Ignore
    }
  }

  public playFireworkBurst(): void {
    try {
      this.playTone(118 + Math.random() * 24, 0, 0.32, 0.13, 'sine', 40);
      this.playSoftWhoosh(2400, 1200, 0.38, 0.07);
    } catch {
      // Ignore
    }
  }

  public playTextSparkle(pitchShift = 1): void {
    try {
      this.playTone((1046.5 + Math.random() * 240) * pitchShift, 0, 0.38, 0.045);
    } catch {
      // Ignore
    }
  }

  public playHeartbeat(): void {
    try {
      this.playTone(78, 0, 0.18, 0.15, 'sine', 36);
      this.playTone(66, 0.22, 0.2, 0.12, 'sine', 34);
    } catch {
      // Ignore
    }
  }

  public playComicPop(): void {
    try {
      this.playTone(260, 0, 0.24, 0.14, 'triangle', 720);
    } catch {
      // Ignore
    }
  }

  public playHologramSwell(): void {
    try {
      const tones = [261.63, 349.23, 440, 523.25, 659.25];
      tones.forEach((hz, i) => this.playTone(hz, i * 0.12, 3.2, 0.032));
    } catch {
      // Ignore
    }
  }

  public playHologramComplete(): void {
    try {
      const notes = [698.46, 880, 1046.5, 1318.51];
      notes.forEach((hz, idx) => this.playTone(hz, idx * 0.11, 1.4, 0.075));
    } catch {
      // Ignore
    }
  }

  public playBookOpen(): void {
    try {
      this.playSoftWhoosh(680, 2200, 0.58, 0.1);
      const chimes = [698.46, 880, 1046.5, 1318.51];
      chimes.forEach((hz, i) => this.playTone(hz, 0.1 + i * 0.085, 0.78, 0.065));
    } catch {
      // Ignore
    }
  }

  public playBookClose(): void {
    try {
      this.playSoftWhoosh(1800, 520, 0.58, 0.08);
      const chimes = [1318.51, 1046.5, 880, 698.46];
      chimes.forEach((hz, i) => this.playTone(hz, 0.08 + i * 0.1, 0.78, 0.055));
    } catch {
      // Ignore
    }
  }

  public playMemoryWhoosh(): void {
    try {
      this.playTone(784 + Math.random() * 200, 0, 0.25, 0.025, 'sine', 1174);
    } catch {
      // Ignore
    }
  }

  public dispose(): void {
    try {
      if (this.pauseFadeTimer !== null) {
        window.clearTimeout(this.pauseFadeTimer);
        this.pauseFadeTimer = null;
      }
      if (this.volumeRafId !== null) {
        window.cancelAnimationFrame(this.volumeRafId);
        this.volumeRafId = null;
      }
      this.pausedForVideo = false;
      if (this.bgAudio) {
        this.bgAudio.pause();
        this.bgAudio.src = '';
        this.bgAudio = null;
      }
      this.musicStarted = false;
      this.bgSourceConnected = false;
      if (this.ctx) {
        void this.ctx.close().catch(() => {});
        this.ctx = null;
      }
    } catch {
      // Ignore
    }
  }
}

export const romanticAudio = new RomanticAudioEngine();
