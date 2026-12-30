/**
 * Original synthesized romantic soundtrack & synchronized SFX engine
 * built purely with the Web Audio API (zero external copyrighted audio).
 *
 * - Continuous seamless composition (felt piano + warm velvet strings + celesta music box)
 * - Starts on the first Gift Box interaction and NEVER stops or restarts across scenes
 * - No audio control buttons required
 * - Graceful error handling if browser restricts or lacks Web Audio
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

// Note helper (MIDI -> Hz)
function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 16-bar original romantic chord progression in F major (72 BPM, 4/4)
// Voicings: [bassMidi, ...chordMidis]
const PROGRESSION: ReadonlyArray<{ bass: number; pad: number[]; arp: number[]; melody: Array<[number, number, number]> }> = [
  // 1: Fmaj9
  { bass: 41, pad: [53, 57, 60, 64, 67], arp: [60, 64, 67, 72, 67, 64], melody: [[0, 72, 1.8], [2, 76, 1.6]] },
  // 2: Am7
  { bass: 45, pad: [52, 55, 60, 64, 67], arp: [60, 64, 67, 71, 67, 64], melody: [[0, 76, 1.4], [1.5, 74, 0.9], [2.5, 72, 1.3]] },
  // 3: Dm9
  { bass: 38, pad: [50, 57, 60, 64, 65], arp: [57, 60, 64, 69, 64, 60], melody: [[0, 74, 2.2], [2.5, 72, 1.2]] },
  // 4: Bbmaj7
  { bass: 46, pad: [53, 58, 62, 65, 69], arp: [58, 62, 65, 69, 65, 62], melody: [[0, 69, 1.5], [2, 72, 1.7]] },
  // 5: Gm9
  { bass: 43, pad: [50, 55, 58, 62, 65], arp: [58, 62, 65, 69, 65, 62], melody: [[0, 74, 1.6], [2, 77, 1.6]] },
  // 6: C9sus4
  { bass: 48, pad: [55, 58, 62, 65, 67], arp: [58, 62, 65, 72, 65, 62], melody: [[0, 76, 1.2], [1.5, 74, 1.0], [2.75, 72, 1.1]] },
  // 7: Fmaj7
  { bass: 41, pad: [53, 57, 60, 64], arp: [60, 64, 69, 72, 69, 64], melody: [[0, 72, 2.6]] },
  // 8: C/E
  { bass: 40, pad: [52, 55, 60, 67], arp: [60, 64, 67, 72, 67, 64], melody: [[0, 79, 1.4], [2, 76, 1.6]] },
  // 9: Dm9
  { bass: 38, pad: [50, 53, 57, 64, 67], arp: [57, 60, 64, 69, 72, 69], melody: [[0, 74, 1.5], [1.75, 76, 1.0], [2.8, 77, 1.1]] },
  // 10: Bbmaj7
  { bass: 46, pad: [53, 58, 62, 65, 69], arp: [62, 65, 69, 74, 69, 65], melody: [[0, 81, 1.8], [2, 77, 1.8]] },
  // 11: C6
  { bass: 48, pad: [55, 60, 64, 69], arp: [60, 64, 69, 72, 67, 64], melody: [[0, 76, 2.1], [2.5, 74, 1.2]] },
  // 12: A7sus4 -> Dm7 feel
  { bass: 45, pad: [52, 57, 62, 67], arp: [57, 62, 64, 69, 64, 62], melody: [[0, 73, 1.2], [1.5, 74, 2.0]] },
  // 13: Gm7
  { bass: 43, pad: [50, 55, 58, 62, 65], arp: [58, 62, 65, 70, 65, 62], melody: [[0, 77, 1.5], [1.8, 76, 0.9], [2.8, 74, 1.1]] },
  // 14: Bbmaj7/C
  { bass: 48, pad: [53, 58, 62, 65, 69], arp: [58, 62, 65, 69, 72, 69], melody: [[0, 72, 1.4], [1.75, 74, 1.1], [3, 76, 1.0]] },
  // 15: Fmaj9
  { bass: 41, pad: [53, 57, 60, 64, 67], arp: [60, 64, 67, 72, 76, 72], melody: [[0, 77, 2.2], [2.4, 76, 1.4]] },
  // 16: C13sus4 (gentle open turnaround)
  { bass: 48, pad: [55, 58, 62, 65, 69], arp: [60, 65, 67, 72, 69, 65], melody: [[0, 72, 2.9]] },
];

class RomanticAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicReverbSend: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicStarted = false;
  private schedulerTimer: number | null = null;
  private barIndex = 0;
  private nextBarTime = 0;
  private mood: MusicMood = 'romantic';
  private readonly bpm = 72;

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Gentle master compressor for lush, clip-free phone speakers
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.015;
      comp.release.value = 0.25;

      const master = ctx.createGain();
      master.gain.value = 0.92;
      comp.connect(master);
      master.connect(ctx.destination);

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.0001;
      musicBus.connect(comp);

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 950;
      padFilter.Q.value = 0.65;
      padFilter.connect(musicBus);

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.85;
      sfxBus.connect(comp);

      // Synthesized stereo lush hall reverb IR (3.2s velvety decay)
      const reverb = ctx.createConvolver();
      reverb.buffer = this.createHallImpulse(ctx, 3.2, 2.5);
      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.56;
      const reverbReturn = ctx.createGain();
      reverbReturn.gain.value = 0.62;
      reverbSend.connect(reverb);
      reverb.connect(reverbReturn);
      reverbReturn.connect(comp);

      // Dedicated reverb bus for background music so ducking/silencing music
      // also completely ducks/silences its reverb tail (zero bleed during video!)
      const musicReverbSend = ctx.createGain();
      musicReverbSend.gain.value = 0.0001;
      musicReverbSend.connect(reverbSend);

      // Short noise buffer for soft firework crackle, ribbon rustle & piano hammer feel
      const nLen = ctx.sampleRate * 1.6;
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.masterGain = master;
      this.musicBus = musicBus;
      this.musicReverbSend = musicReverbSend;
      this.sfxBus = sfxBus;
      this.padFilter = padFilter;
      this.reverbSend = reverbSend;
      this.noiseBuffer = nBuf;

      return ctx;
    } catch {
      return null;
    }
  }

  private createHallImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-i / (ctx.sampleRate * 0.015)));
        const white = Math.random() * 2 - 1;
        // High-frequency damping for warm golden hall tone
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env;
      }
    }
    return buffer;
  }

  /**
   * Unlocks Web Audio synchronously inside a user gesture.
   * Safe to call repeatedly across password submit and gift tap.
   */
  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Silent 1-sample buffer unlocks iOS Safari immediately
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore safely
    }
  }

  /**
   * Begins the continuous romantic background score.
   * Once started, it plays seamlessly forever without stopping or restarting.
   */
  public startMusic(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || this.musicStarted) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      this.musicStarted = true;
      this.barIndex = 0;
      const now = ctx.currentTime + 0.08;
      this.nextBarTime = now;

      if (this.musicBus) {
        this.musicBus.gain.cancelScheduledValues(now);
        this.musicBus.gain.setValueAtTime(0.0001, now);
        this.musicBus.gain.exponentialRampToValueAtTime(0.68, now + 2.4);
      }
      if (this.musicReverbSend) {
        this.musicReverbSend.gain.cancelScheduledValues(now);
        this.musicReverbSend.gain.setValueAtTime(0.0001, now);
        this.musicReverbSend.gain.exponentialRampToValueAtTime(1.0, now + 2.4);
      }

      // Schedule lookahead loop (rock-solid timing without drift)
      const pump = () => {
        if (!this.ctx || !this.musicStarted) return;
        const beatSec = 60 / this.bpm;
        const barSec = beatSec * 4;
        while (this.nextBarTime < this.ctx.currentTime + 1.8) {
          this.scheduleBar(this.ctx, this.barIndex % PROGRESSION.length, this.nextBarTime, beatSec);
          this.barIndex += 1;
          this.nextBarTime += barSec;
        }
      };

      pump();
      this.schedulerTimer = window.setInterval(pump, 420);
    } catch {
      // Ignore safely
    }
  }

  /** Exposes the shared AudioContext safely for the voiceover AnalyserNode */
  public getAudioContext(): AudioContext | null {
    return this.ensureContext();
  }

  public setMood(nextMood: MusicMood, fadeDurationSec?: number): void {
    this.mood = nextMood;
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || !this.padFilter || !this.musicStarted) return;
    const now = ctx.currentTime;
    const musicGain = this.musicBus.gain;
    const revGain = this.musicReverbSend?.gain;

    const rampBoth = (targetBus: number, targetRev: number, dur: number, filterHz: number) => {
      musicGain.cancelScheduledValues(now);
      musicGain.setValueAtTime(musicGain.value, now);
      musicGain.linearRampToValueAtTime(targetBus, now + dur);

      if (revGain) {
        revGain.cancelScheduledValues(now);
        revGain.setValueAtTime(revGain.value, now);
        revGain.linearRampToValueAtTime(targetRev, now + dur);
      }

      this.padFilter!.frequency.cancelScheduledValues(now);
      this.padFilter!.frequency.setTargetAtTime(filterHz, now, Math.max(0.18, dur * 0.35));
    };

    try {
      switch (nextMood) {
        case 'romantic':
          if (fadeDurationSec && fadeDurationSec > 0) {
            rampBoth(0.68, 1.0, fadeDurationSec, 980);
          } else {
            musicGain.cancelScheduledValues(now);
            musicGain.setTargetAtTime(0.68, now, 0.45);
            if (revGain) {
              revGain.cancelScheduledValues(now);
              revGain.setTargetAtTime(1.0, now, 0.45);
            }
            this.padFilter.frequency.setTargetAtTime(980, now, 0.6);
          }
          break;
        case 'fireworks':
          musicGain.cancelScheduledValues(now);
          musicGain.setTargetAtTime(0.76, now, 0.4);
          if (revGain) {
            revGain.cancelScheduledValues(now);
            revGain.setTargetAtTime(1.0, now, 0.4);
          }
          this.padFilter.frequency.setTargetAtTime(1450, now, 0.5);
          break;
        case 'letter':
          musicGain.cancelScheduledValues(now);
          musicGain.setTargetAtTime(0.62, now, 0.65);
          if (revGain) {
            revGain.cancelScheduledValues(now);
            revGain.setTargetAtTime(0.95, now, 0.65);
          }
          this.padFilter.frequency.setTargetAtTime(860, now, 0.7);
          break;
        case 'comic':
          musicGain.cancelScheduledValues(now);
          musicGain.setTargetAtTime(0.42, now, 0.14);
          if (revGain) {
            revGain.cancelScheduledValues(now);
            revGain.setTargetAtTime(0.62, now, 0.14);
          }
          this.padFilter.frequency.setTargetAtTime(720, now, 0.2);
          break;
        case 'blackout':
          musicGain.cancelScheduledValues(now);
          musicGain.setTargetAtTime(0.32, now, 0.32);
          if (revGain) {
            revGain.cancelScheduledValues(now);
            revGain.setTargetAtTime(0.45, now, 0.32);
          }
          this.padFilter.frequency.setTargetAtTime(420, now, 0.32);
          break;
        case 'silent':
          // Smoothly mute BOTH dry music and music reverb tail to absolute 0% (~1.0s)
          rampBoth(0, 0, fadeDurationSec ?? 1.0, 220);
          break;
        case 'voiceover':
          // Ultra-soft movie-dialogue ducking (~10% of normal romantic level)
          rampBoth(0.068, 0.085, fadeDurationSec ?? 0.85, 680);
          break;
        case 'hologram':
          musicGain.cancelScheduledValues(now);
          musicGain.setTargetAtTime(0.84, now, 0.9);
          if (revGain) {
            revGain.cancelScheduledValues(now);
            revGain.setTargetAtTime(1.0, now, 0.9);
          }
          this.padFilter.frequency.setTargetAtTime(1750, now, 1.4);
          break;
      }
    } catch {
      // Ignore
    }
  }

  private scheduleBar(ctx: AudioContext, idx: number, t0: number, beatSec: number): void {
    const chord = PROGRESSION[idx];
    const barDur = beatSec * 4;
    if (!this.musicBus || !this.padFilter || !this.musicReverbSend) return;

    // 1. Silky warm detuned string pad
    chord.pad.forEach((midi, i) => {
      const freq = midiToHz(midi);
      const detunes = [-5, 5];
      detunes.forEach((det) => {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        osc.detune.setValueAtTime(det, t0);

        const g = ctx.createGain();
        const peak = this.mood === 'hologram' ? 0.048 : 0.036;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.95);
        g.gain.setValueAtTime(peak * 0.92, t0 + barDur - 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + barDur + 1.4);

        osc.connect(g);
        g.connect(this.padFilter!);
        g.connect(this.musicReverbSend!);
        osc.start(t0);
        osc.stop(t0 + barDur + 1.5);
      });
    });

    // 2. Soft heart sub-bass cradle
    const bassOsc = ctx.createOscillator();
    bassOsc.type = 'sine';
    bassOsc.frequency.setValueAtTime(midiToHz(chord.bass), t0);
    const bassG = ctx.createGain();
    bassG.gain.setValueAtTime(0.0001, t0);
    bassG.gain.linearRampToValueAtTime(0.11, t0 + 0.28);
    bassG.gain.exponentialRampToValueAtTime(0.0001, t0 + barDur + 0.35);
    bassOsc.connect(bassG);
    bassG.connect(this.musicBus);
    bassOsc.start(t0);
    bassOsc.stop(t0 + barDur + 0.45);

    // 3. Delicate felt piano arpeggios (gentle rubato drift)
    const arpStep = beatSec * 0.62;
    chord.arp.forEach((midi, step) => {
      const jitter = (Math.random() - 0.5) * 0.018;
      const nt = t0 + step * arpStep + jitter;
      const vel = this.mood === 'letter' ? 0.065 : this.mood === 'hologram' ? 0.088 : 0.075;
      this.playFeltPianoNote(ctx, midiToHz(midi), nt, beatSec * 2.4, vel);
    });

    // 4. Tender music-box / celesta melody
    const playMelodyHere = this.mood === 'letter' ? idx % 2 === 0 : true;
    if (playMelodyHere) {
      chord.melody.forEach(([beatOff, midi, lenBeats]) => {
        const nt = t0 + beatOff * beatSec;
        const vel = this.mood === 'hologram' ? 0.095 : 0.07;
        this.playMusicBoxNote(ctx, midiToHz(midi), nt, lenBeats * beatSec * 1.4, vel);
      });
    }

    // Extra twinkling sparkle harmonic in fireworks or hologram scenes
    if ((this.mood === 'fireworks' || this.mood === 'hologram') && idx % 2 === 1) {
      const sparkleNote = chord.arp[chord.arp.length - 1] + 12;
      this.playMusicBoxNote(ctx, midiToHz(sparkleNote), t0 + beatSec * 2.5, beatSec * 1.8, 0.042);
    }
  }

  private playFeltPianoNote(ctx: AudioContext, freq: number, time: number, dur: number, vol: number): void {
    if (!this.musicBus || !this.musicReverbSend) return;
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(freq * 3.4, 2400), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.2, 420), time + dur);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, time);
    g1.gain.linearRampToValueAtTime(vol, time + 0.018);
    g1.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, time);
    g2.gain.linearRampToValueAtTime(vol * 0.22, time + 0.012);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + dur * 0.55);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(lp);
    g2.connect(lp);
    lp.connect(this.musicBus);
    lp.connect(this.musicReverbSend);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.05);
    osc2.stop(time + dur + 0.05);
  }

  private playMusicBoxNote(ctx: AudioContext, freq: number, time: number, dur: number, vol: number): void {
    if (!this.musicBus || !this.musicReverbSend) return;
    const ratios = [1, 2.002, 3.01];
    const weights = [1, 0.28, 0.1];

    ratios.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * ratio, time);

      const g = ctx.createGain();
      const d = idx === 0 ? dur : dur * (0.45 / idx);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol * weights[idx], time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + d);

      osc.connect(g);
      g.connect(this.musicBus!);
      g.connect(this.musicReverbSend!);
      osc.start(time);
      osc.stop(time + d + 0.06);
    });
  }

  /* ── Synchronized Cinematic Sound Effects ─────────────────── */

  public playWrongDate(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      // Soft sympathetic two-note descending sigh
      [349.23, 311.13].forEach((hz, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, now + i * 0.16);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + i * 0.16);
        g.gain.linearRampToValueAtTime(0.11, now + i * 0.16 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.34);
        osc.connect(g);
        g.connect(this.sfxBus!);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.38);
      });
    } catch {
      // Ignore
    }
  }

  public playUnlockSuccess(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;
      // Warm ascending romantic harp sparkle (Fmaj9)
      const notes = [523.25, 659.25, 698.46, 783.99, 1046.5];
      notes.forEach((hz, i) => {
        const t = now + i * 0.085;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.1, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        osc.connect(g);
        g.connect(this.sfxBus!);
        g.connect(this.reverbSend!);
        osc.start(t);
        osc.stop(t + 1.15);
      });
    } catch {
      // Ignore
    }
  }

  public playCountdownTick(step: number): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;
      // Rising starlight chimes: 3 -> 2 -> 1
      const hzMap: Record<number, number> = { 3: 523.25, 2: 659.25, 1: 783.99 };
      const hz = hzMap[step] ?? 587.33;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      osc.connect(g);
      g.connect(this.sfxBus);
      g.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + 0.7);
    } catch {
      // Ignore
    }
  }

  public playGiftOpen(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;

      // 1. Soft satin ribbon swoosh
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, now);
        bp.frequency.exponentialRampToValueAtTime(3600, now + 0.55);
        bp.Q.value = 1.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.16, now + 0.18);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.sfxBus);
        src.start(now);
        src.stop(now + 0.75);
      }

      // 2. Warm lid-pop bloom (at +0.62s)
      const popT = now + 0.62;
      const popOsc = ctx.createOscillator();
      popOsc.type = 'sine';
      popOsc.frequency.setValueAtTime(160, popT);
      popOsc.frequency.exponentialRampToValueAtTime(520, popT + 0.09);
      popOsc.frequency.exponentialRampToValueAtTime(220, popT + 0.25);
      const popG = ctx.createGain();
      popG.gain.setValueAtTime(0.0001, popT);
      popG.gain.linearRampToValueAtTime(0.18, popT + 0.015);
      popG.gain.exponentialRampToValueAtTime(0.0001, popT + 0.32);
      popOsc.connect(popG);
      popG.connect(this.sfxBus);
      popOsc.start(popT);
      popOsc.stop(popT + 0.35);

      // 3. Ascending golden starlight shimmer glissando (at +0.66s)
      const shimmer = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1318.5, 1567.98];
      shimmer.forEach((hz, idx) => {
        const t = popT + 0.04 + idx * 0.065;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.095, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
        osc.connect(g);
        g.connect(this.sfxBus!);
        g.connect(this.reverbSend!);
        osc.start(t);
        osc.stop(t + 1.4);
      });
    } catch {
      // Ignore
    }
  }

  public playFireworkBurst(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;

      // Soft warm low thump
      const boom = ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(118 + Math.random() * 26, now);
      boom.frequency.exponentialRampToValueAtTime(38, now + 0.32);
      const boomG = ctx.createGain();
      boomG.gain.setValueAtTime(0.0001, now);
      boomG.gain.linearRampToValueAtTime(0.14, now + 0.01);
      boomG.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      boom.connect(boomG);
      boomG.connect(this.sfxBus);
      boom.start(now);
      boom.stop(now + 0.4);

      // Gentle sparkling noise crackle
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2200, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.075, now + 0.02);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
        src.connect(hp);
        hp.connect(ng);
        ng.connect(this.sfxBus);
        ng.connect(this.reverbSend);
        src.start(now);
        src.stop(now + 0.6);
      }
    } catch {
      // Ignore
    }
  }

  public playTextSparkle(pitchShift = 1): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((1046.5 + Math.random() * 280) * pitchShift, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      osc.connect(g);
      g.connect(this.sfxBus);
      g.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + 0.48);
    } catch {
      // Ignore
    }
  }

  public playHeartbeat(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      // Warm double lub-dub thump
      [0, 0.22].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i === 0 ? 78 : 66, now + offset);
        osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.16);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + offset);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.15 : 0.11, now + offset + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);
        osc.connect(g);
        g.connect(this.sfxBus!);
        osc.start(now + offset);
        osc.stop(now + offset + 0.22);
      });
    } catch {
      // Ignore
    }
  }

  public playComicPop(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      // Playful cheeky spring bounce blip!
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(490, now + 0.2);
      osc.frequency.exponentialRampToValueAtTime(790, now + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch {
      // Ignore
    }
  }

  public playHologramSwell(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;
      // Celestial rising starlight chord swell across 4.5s
      const tones = [261.63, 349.23, 440, 523.25, 659.25, 783.99];
      tones.forEach((hz, i) => {
        const osc = ctx.createOscillator();
        osc.type = i < 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(hz, now);
        osc.detune.setValueAtTime((i - 2.5) * 4, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.032, now + 3.2);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 6.4);
        osc.connect(g);
        g.connect(this.sfxBus!);
        g.connect(this.reverbSend!);
        osc.start(now);
        osc.stop(now + 6.6);
      });
    } catch {
      // Ignore
    }
  }

  public playHologramComplete(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;
      const notes = [698.46, 880, 1046.5, 1318.51, 1567.98];
      notes.forEach((hz, idx) => {
        const t = now + idx * 0.11;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.075, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
        osc.connect(g);
        g.connect(this.sfxBus!);
        g.connect(this.reverbSend!);
        osc.start(t);
        osc.stop(t + 2.5);
      });
    } catch {
      // Ignore
    }
  }

  public playBookOpen(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;

      // Soft parchment page flutter swoosh
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(650, now);
        bp.frequency.exponentialRampToValueAtTime(2400, now + 0.35);
        bp.frequency.exponentialRampToValueAtTime(900, now + 0.72);
        bp.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.sfxBus);
        g.connect(this.reverbSend);
        src.start(now);
        src.stop(now + 0.8);
      }

      // Delicate enchanted fairy sparkle arpeggio as starry cone opens
      const chimes = [698.46, 880, 1046.5, 1318.51, 1567.98];
      chimes.forEach((hz, i) => {
        const t = now + 0.1 + i * 0.085;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.065, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
        osc.connect(g);
        g.connect(this.sfxBus!);
        g.connect(this.reverbSend!);
        osc.start(t);
        osc.stop(t + 1.2);
      });
    } catch {
      // Ignore
    }
  }

  public playBookClose(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;

      // Soft descending parchment settle swoosh
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1900, now);
        bp.frequency.exponentialRampToValueAtTime(520, now + 0.65);
        bp.Q.value = 1.3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.09, now + 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.sfxBus);
        g.connect(this.reverbSend);
        src.start(now);
        src.stop(now + 0.75);
      }

      // Warm closing descending music-box sigh
      const chimes = [1318.51, 1046.5, 880, 698.46];
      chimes.forEach((hz, i) => {
        const t = now + 0.08 + i * 0.11;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.055, t + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
        osc.connect(g);
        g.connect(this.sfxBus!);
        g.connect(this.reverbSend!);
        osc.start(t);
        osc.stop(t + 1.1);
      });
    } catch {
      // Ignore
    }
  }

  public playMemoryWhoosh(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus || !this.reverbSend) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784 + Math.random() * 260, now);
      osc.frequency.exponentialRampToValueAtTime(1174 + Math.random() * 180, now + 0.24);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.018, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(g);
      g.connect(this.sfxBus);
      g.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch {
      // Ignore
    }
  }

  public dispose(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.musicStarted = false;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
    }
  }
}

export const romanticAudio = new RomanticAudioEngine();
