import { useEffect, useRef, useState } from 'react';
import { CONTENT } from '../../config/content';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface SpecialMemorySceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onBlackout: (active: boolean) => void;
  onComplete: () => void;
}

type SpecialPhase =
  | 'intro'
  | 'suspense'
  | 'video'
  | 'afterVideo'
  | 'voice'
  | 'afterVoice'
  | 'fadeout';

/**
 * Romantic Pink-to-Gold Audio Waveform rendered with Canvas 2D.
 * Reacts live to the Web Audio AnalyserNode connected to the voice recording,
 * blending gracefully into an organic animated fallback if analysis is unavailable.
 */
function VoiceWaveformCanvas({
  analyserRef,
  active,
}: {
  analyserRef: React.RefObject<AnalyserNode | null>;
  active: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(Math.round(rect.width || 300), 220);
      const h = Math.max(Math.round(rect.height || 100), 80);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const freqBuf = new Uint8Array(64);
    const barCount = 34;
    const smoothBars = new Float32Array(barCount);
    let smoothEnergy = 0;
    let rafId = 0;
    let startTs = performance.now();

    const draw = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(rect.width || 300, 220);
      const h = Math.max(rect.height || 100, 80);
      const midY = h * 0.5;
      const t = (now - startTs) / 1000;

      ctx.clearRect(0, 0, w, h);

      // Read live spectrum from AnalyserNode when available
      let rawAvg = 0;
      const analyser = analyserRef.current;
      let hasSignal = false;
      if (analyser && activeRef.current) {
        try {
          analyser.getByteFrequencyData(freqBuf);
          let sum = 0;
          for (let i = 0; i < 40; i++) sum += freqBuf[i];
          rawAvg = sum / (40 * 255);
          hasSignal = rawAvg > 0.012;
        } catch {
          hasSignal = false;
        }
      }

      // Smooth energy envelope + lush fallback breathing pulse
      const fallbackEnv = activeRef.current
        ? 0.24 +
          0.22 * Math.pow(0.5 + 0.5 * Math.sin(t * 4.4), 1.6) +
          0.14 * Math.sin(t * 7.2 + 0.8) +
          0.08 * Math.cos(t * 11.1)
        : 0.02;
      const targetEnergy = hasSignal ? Math.min(1, rawAvg * 2.25) : fallbackEnv;
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.16;

      // Soft ambient pink-gold glow behind the waveform center
      const auraGrad = ctx.createRadialGradient(w * 0.5, midY, 4, w * 0.5, midY, w * 0.44);
      auraGrad.addColorStop(0, `rgba(255, 209, 102, ${(0.12 + smoothEnergy * 0.22).toFixed(3)})`);
      auraGrad.addColorStop(0.5, `rgba(255, 92, 138, ${(0.08 + smoothEnergy * 0.16).toFixed(3)})`);
      auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = auraGrad;
      ctx.fillRect(0, 0, w, h);

      // Horizontal Pink -> Fuchsia -> Gold -> Champagne gradient
      const waveGrad = ctx.createLinearGradient(0, 0, w, 0);
      waveGrad.addColorStop(0, 'rgba(255, 92, 138, 0.2)');
      waveGrad.addColorStop(0.18, '#ff5c8a');
      waveGrad.addColorStop(0.45, '#ff1e8e');
      waveGrad.addColorStop(0.68, '#ffd166');
      waveGrad.addColorStop(0.86, '#fff0b8');
      waveGrad.addColorStop(1, 'rgba(255, 209, 102, 0.2)');

      // Layer 1: Delicate mirrored rounded audio bars
      const gap = w / (barCount + 2);
      const barW = Math.max(2.6, Math.min(4.6, gap * 0.52));
      ctx.save();
      ctx.fillStyle = waveGrad;
      ctx.shadowColor = 'rgba(255, 143, 171, 0.65)';
      ctx.shadowBlur = 10;

      for (let i = 0; i < barCount; i++) {
        // Mirror around center so bars bloom symmetrically from the heart
        const normFromCenter = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const bellWindow = Math.pow(1 - normFromCenter, 0.85);
        let mag: number;
        if (hasSignal) {
          const binIdx = Math.min(36, Math.floor(normFromCenter * 28) + 1);
          mag = (freqBuf[binIdx] / 255) * 0.92 * bellWindow;
        } else {
          const osc1 = 0.5 + 0.5 * Math.sin(t * 5.2 + i * 0.48);
          const osc2 = 0.5 + 0.5 * Math.sin(t * 8.1 - i * 0.72);
          mag = (osc1 * 0.55 + osc2 * 0.45) * smoothEnergy * bellWindow;
        }

        const minIdle = 0.055 * bellWindow;
        const targetH = Math.max(minIdle, Math.min(1, mag));
        smoothBars[i] += (targetH - smoothBars[i]) * 0.24;

        const barH = Math.max(3, smoothBars[i] * (h * 0.76));
        const x = gap * (i + 1.5) - barW * 0.5;
        const y = midY - barH * 0.5;
        const radius = barW * 0.5;

        ctx.globalAlpha = 0.35 + bellWindow * 0.55;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, barW, barH, radius);
        } else {
          ctx.rect(x, y, barW, barH);
        }
        ctx.fill();
      }
      ctx.restore();

      // Layer 2: Two silky flowing pink-to-gold sine ribbons weaving across center
      const drawRibbon = (ampScale: number, freq: number, speed: number, alpha: number, widthPx: number, phaseOffset: number) => {
        ctx.save();
        ctx.strokeStyle = waveGrad;
        ctx.lineWidth = widthPx;
        ctx.lineCap = 'round';
        ctx.globalAlpha = alpha;
        ctx.shadowColor = 'rgba(255, 209, 102, 0.7)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        const steps = 72;
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const x = u * w;
          const envelope = Math.sin(u * Math.PI);
          const y =
            midY +
            Math.sin(u * Math.PI * freq + t * speed + phaseOffset) *
              (h * 0.32 * ampScale * (0.28 + smoothEnergy * 0.92)) *
              envelope;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawRibbon(1.0, 3.2, 4.6, 0.85, 2.2, 0);
      drawRibbon(0.72, 4.8, -3.7, 0.55, 1.5, 1.4);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [analyserRef]);

  return (
    <canvas
      ref={canvasRef}
      className="voice-waveform-canvas"
      aria-hidden="true"
    />
  );
}

export function SpecialMemoryScene({
  backdropRef,
  onBlackout,
  onComplete,
}: SpecialMemorySceneProps) {
  const [phase, setPhase] = useState<SpecialPhase>('intro');
  const [phaseVisible, setPhaseVisible] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaSourceCreatedRef = useRef(false);
  const videoDoneRef = useRef(false);
  const voiceDoneRef = useRef(false);
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // Ensure both media files start preloading immediately when this scene mounts
  useEffect(() => {
    if (videoRef.current) {
      try {
        videoRef.current.load();
      } catch {
        // Ignore
      }
    }
    if (audioRef.current) {
      try {
        audioRef.current.load();
      } catch {
        // Ignore
      }
    }
  }, []);

  // Step 1: «وأجمل ذكرى في السنة كلها» -> Step 2: «هي» -> fade music to 0% -> Step 3: Video
  useEffect(() => {
    if (phase !== 'intro') return;
    const timers: number[] = [];

    romanticAudio.setMood('romantic');
    const raf = window.requestAnimationFrame(() => setPhaseVisible(true));
    romanticAudio.playTextSparkle(1.06);
    backdropRef.current?.burstHearts(16, 0.5, 0.55);
    backdropRef.current?.burstStars(20, 0.5, 0.45);

    timers.push(window.setTimeout(() => setPhaseVisible(false), 2650));
    timers.push(
      window.setTimeout(() => {
        if (!unmountedRef.current) setPhase('suspense');
      }, 3350),
    );

    return () => {
      window.cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phase, backdropRef]);

  // Step 2: «هي» alone in center with gentle suspense + fade music to complete silence (0%) over ~1.0s
  useEffect(() => {
    if (phase !== 'suspense') return;
    const timers: number[] = [];

    const raf = window.requestAnimationFrame(() => setPhaseVisible(true));
    romanticAudio.playHeartbeat();
    backdropRef.current?.burstStars(14, 0.5, 0.5);

    // Begin fading background music smoothly to 0% ~1.0s before the video starts
    timers.push(
      window.setTimeout(() => {
        romanticAudio.setMood('silent', 1.0);
      }, 1150),
    );

    timers.push(window.setTimeout(() => setPhaseVisible(false), 1900));
    timers.push(
      window.setTimeout(() => {
        if (!unmountedRef.current) setPhase('video');
      }, 2500),
    );

    return () => {
      window.cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phase, backdropRef]);

  // Step 3: Upright rotated couple video with original boosted audio (music is at 0%)
  // Transition ONLY on genuine `ended` event after playback actually starts,
  // with a pause-aware dynamic safety timer tied to real video.duration starting AFTER `playing`.
  useEffect(() => {
    if (phase !== 'video') return;
    videoDoneRef.current = false;
    romanticAudio.setMood('silent', 0.25);

    const raf = window.requestAnimationFrame(() => setPhaseVisible(true));
    const video = videoRef.current;

    let safetyTimer: number | null = null;
    let remainingMs = 0;
    let timerStartedAt = 0;
    let hasPlayed = false;
    let pausedByApp = false;
    let retryTimer: number | null = null;

    const clearSafety = () => {
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    const finishVideo = () => {
      if (videoDoneRef.current || unmountedRef.current) return;
      videoDoneRef.current = true;
      clearSafety();
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      setPhaseVisible(false);
      // Fade video out quietly (~0.75s), then brief calm silence before «ياروحي انتي يا دندن🥹»
      window.setTimeout(() => {
        if (!unmountedRef.current) setPhase('afterVideo');
      }, 760);
    };

    const startDynamicSafety = (ms: number) => {
      clearSafety();
      remainingMs = ms;
      timerStartedAt = performance.now();
      safetyTimer = window.setTimeout(finishVideo, ms);
    };

    const unregisterLifecycle = romanticAudio.registerMediaLifecycle((state) => {
      if (!video || videoDoneRef.current) return;
      if (state === 'pause') {
        if (!video.paused) {
          pausedByApp = true;
          try {
            video.pause();
          } catch {
            // Ignore
          }
        }
        if (safetyTimer !== null) {
          remainingMs = Math.max(800, remainingMs - (performance.now() - timerStartedAt));
          clearSafety();
        }
      } else if (state === 'resume' && pausedByApp && !document.hidden) {
        pausedByApp = false;
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        if (hasPlayed && remainingMs > 0) {
          startDynamicSafety(remainingMs);
        }
      }
    });

    if (video) {
      if (video.readyState >= 1 && video.currentTime > 0.05) {
        try {
          video.currentTime = 0;
        } catch {
          // Ignore
        }
      }
      video.muted = false;
      video.volume = 1.0;

      const onEnded = () => {
        if (!hasPlayed && video.currentTime < 0.2) return;
        clearSafety();
        window.setTimeout(finishVideo, 240);
      };

      const onPlaying = () => {
        hasPlayed = true;
        const durSec =
          Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        // Dynamic safety timer starts strictly AFTER `playing` fires
        startDynamicSafety(Math.max(durSec, 4.6) * 1000 + 3000);
      };

      const onError = () => {
        // Only fall through on a genuine fatal media error
        clearSafety();
        window.setTimeout(finishVideo, 1200);
      };

      const tryPlay = () => {
        if (videoDoneRef.current || unmountedRef.current || document.hidden) return;
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            // Do NOT install a short cutoff timer on transient AbortError!
            if (err && err.name === 'AbortError') return;
            if (!hasPlayed && !videoDoneRef.current && !unmountedRef.current) {
              retryTimer = window.setTimeout(() => {
                if (!hasPlayed && !videoDoneRef.current && !document.hidden) {
                  const p2 = video.play();
                  if (p2 && typeof p2.catch === 'function') {
                    p2.catch(() => {
                      // Truly blocked autoplay after retry -> advance gracefully
                      startDynamicSafety(5500);
                    });
                  }
                }
              }, 350);
            }
          });
        }
      };

      const onCanPlay = () => {
        if (!hasPlayed && video.paused && !pausedByApp) {
          tryPlay();
        }
      };

      video.addEventListener('ended', onEnded);
      video.addEventListener('playing', onPlaying);
      video.addEventListener('error', onError);
      video.addEventListener('canplay', onCanPlay);

      tryPlay();

      return () => {
        window.cancelAnimationFrame(raf);
        clearSafety();
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        unregisterLifecycle();
        video.removeEventListener('ended', onEnded);
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('error', onError);
        video.removeEventListener('canplay', onCanPlay);
        try {
          video.pause();
        } catch {
          // Ignore
        }
      };
    }

    return () => {
      window.cancelAnimationFrame(raf);
      clearSafety();
      unregisterLifecycle();
    };
  }, [phase]);

  // Step 4: Voice note «وأنا كمان عاوز أقولك حاجة» + Pink-to-Gold Waveform + ~10% ducked music bed
  useEffect(() => {
    if (phase !== 'voice') return;
    voiceDoneRef.current = false;

    // Raise background music gently to ~10% cinematic movie-dialogue bed!
    romanticAudio.setMood('voiceover', 0.85);
    const raf = window.requestAnimationFrame(() => setPhaseVisible(true));
    const audio = audioRef.current;

    let safetyTimer: number | null = null;
    let remainingMs = 0;
    let timerStartedAt = 0;
    let hasPlayed = false;
    let pausedByApp = false;

    const clearSafety = () => {
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    const finishVoice = () => {
      if (voiceDoneRef.current || unmountedRef.current) return;
      voiceDoneRef.current = true;
      clearSafety();
      setPhaseVisible(false);
      // Smoothly return music back to normal romantic level over ~1.5s!
      romanticAudio.setMood('romantic', 1.5);
      window.setTimeout(() => {
        if (!unmountedRef.current) setPhase('afterVoice');
      }, 760);
    };

    const startDynamicSafety = (ms: number) => {
      clearSafety();
      remainingMs = ms;
      timerStartedAt = performance.now();
      safetyTimer = window.setTimeout(finishVoice, ms);
    };

    const unregisterLifecycle = romanticAudio.registerMediaLifecycle((state) => {
      if (!audio || voiceDoneRef.current) return;
      if (state === 'pause') {
        if (!audio.paused) {
          pausedByApp = true;
          try {
            audio.pause();
          } catch {
            // Ignore
          }
        }
        if (safetyTimer !== null) {
          remainingMs = Math.max(800, remainingMs - (performance.now() - timerStartedAt));
          clearSafety();
        }
      } else if (state === 'resume' && pausedByApp && !document.hidden) {
        pausedByApp = false;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        if (hasPlayed && remainingMs > 0) {
          startDynamicSafety(remainingMs);
        }
      }
    });

    if (audio) {
      // Connect audio element to Web Audio AnalyserNode once (safe fallback if blocked)
      if (!mediaSourceCreatedRef.current) {
        try {
          const ctx = romanticAudio.getAudioContext();
          if (ctx) {
            if (ctx.state === 'suspended' && !document.hidden) {
              void ctx.resume().catch(() => {});
            }
            const srcNode = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            analyser.smoothingTimeConstant = 0.78;
            srcNode.connect(analyser);
            analyser.connect(ctx.destination);
            analyserRef.current = analyser;
            mediaSourceCreatedRef.current = true;
          }
        } catch {
          // Gracefully fall back to organic animated waveform without interrupting playback
          analyserRef.current = null;
        }
      }

      if (audio.readyState >= 1 && audio.currentTime > 0.05) {
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore
        }
      }
      audio.muted = false;
      audio.volume = 1.0;

      const onEnded = () => {
        clearSafety();
        window.setTimeout(finishVoice, 240);
      };
      const onError = () => {
        clearSafety();
        window.setTimeout(finishVoice, 3200);
      };
      const onPlaying = () => {
        hasPlayed = true;
        const durSec =
          Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        startDynamicSafety(Math.max(durSec, 3.6) * 1000 + 2500);
      };

      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      audio.addEventListener('playing', onPlaying);

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (err && err.name === 'AbortError') return;
          startDynamicSafety(4500);
        });
      }

      return () => {
        window.cancelAnimationFrame(raf);
        clearSafety();
        unregisterLifecycle();
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
        audio.removeEventListener('playing', onPlaying);
        try {
          audio.pause();
        } catch {
          // Ignore
        }
      };
    }

    return () => {
      window.cancelAnimationFrame(raf);
      clearSafety();
      unregisterLifecycle();
    };
  }, [phase]);

  // Step 3b: Calm silence (~0.6s) -> «ياروحي انتي يا دندن🥹» (~2.4s hold) -> gradual fade out -> voice scene
  useEffect(() => {
    if (phase !== 'afterVideo') return;
    const timers: number[] = [];

    // Keep background music completely silent during the calm 0.6s pause & phrase reveal
    romanticAudio.setMood('silent', 0.2);

    // 1. Short calm silence (~600ms) before revealing the phrase softly
    timers.push(
      window.setTimeout(() => {
        if (unmountedRef.current) return;
        setPhaseVisible(true);
        romanticAudio.playTextSparkle(1.04);
        backdropRef.current?.burstHearts(14, 0.5, 0.54);
      }, 600),
    );

    // 2. Hold comfortably for ~2.4s after showing, then fade out gradually completely (~750ms)
    timers.push(
      window.setTimeout(() => {
        if (!unmountedRef.current) setPhaseVisible(false);
      }, 600 + 2400),
    );

    timers.push(
      window.setTimeout(() => {
        if (!unmountedRef.current) setPhase('voice');
      }, 600 + 2400 + 820),
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phase, backdropRef]);

  // Step 5: «وأجمل صورة في السنة» -> Gradual Fade-to-Black -> Starfield Hologram Finale!
  useEffect(() => {
    if (phase !== 'afterVoice') return;
    const timers: number[] = [];

    const raf = window.requestAnimationFrame(() => setPhaseVisible(true));
    romanticAudio.playTextSparkle(1.12);
    backdropRef.current?.burstHearts(20, 0.5, 0.54);
    backdropRef.current?.burstStars(24, 0.5, 0.45);

    timers.push(
      window.setTimeout(() => {
        setPhaseVisible(false);
        onBlackout(true);
        setPhase('fadeout');
      }, 2850),
    );

    return () => {
      window.cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phase, backdropRef, onBlackout]);

  useEffect(() => {
    if (phase !== 'fadeout') return;
    const t = window.setTimeout(() => {
      if (!unmountedRef.current) onComplete();
    }, 1050);
    return () => window.clearTimeout(t);
  }, [phase, onComplete]);

  return (
    <section
      className="special-memory-stage"
      aria-label="أجمل ذكرى في السنة كلها"
    >
      {/* Preloaded upright couple video (rendered cleanly in video phase, zero controls!) */}
      <div
        className={`special-video-wrap ${phase === 'video' && phaseVisible ? 'is-shown' : ''}`}
        aria-hidden={phase !== 'video'}
      >
        <div className="special-video-frame">
          <video
            ref={videoRef}
            className="special-video-el"
            src={CONTENT.specialMemory.videoSrc}
            preload="auto"
            playsInline
            disablePictureInPicture
            controlsList="nodownload noplaybackrate noremoteplayback"
          />
        </div>
      </div>

      {/* Preloaded voice note audio (zero controls!) */}
      <audio
        ref={audioRef}
        src={CONTENT.specialMemory.voiceSrc}
        preload="auto"
        playsInline
      />

      {/* Phase 1: «وأجمل ذكرى في السنة كلها» */}
      {phase === 'intro' && (
        <div className={`special-text-beat ${phaseVisible ? 'is-shown' : ''}`}>
          <div className="love-aura" aria-hidden="true" />
          <p className="special-intro-text glow-gold-pink">
            {CONTENT.specialMemory.introLine}
          </p>
        </div>
      )}

      {/* Phase 2: «هي» */}
      {phase === 'suspense' && (
        <div className={`special-text-beat is-heartbeat ${phaseVisible ? 'is-shown' : ''}`}>
          <div className="greeting-lantern-glow" aria-hidden="true" />
          <p className="special-suspense-word glow-gold">
            {CONTENT.specialMemory.suspenseWord}
          </p>
        </div>
      )}

      {/* Phase 3b: «ياروحي انتي يا دندن🥹» */}
      {phase === 'afterVideo' && (
        <div className={`special-text-beat ${phaseVisible ? 'is-shown' : ''}`}>
          <div className="love-aura" aria-hidden="true" />
          <p className="special-intro-text glow-gold-pink">
            {CONTENT.specialMemory.afterVideoLine}
          </p>
        </div>
      )}

      {/* Phase 4: «وأنا كمان عاوز أقولك حاجة» + Romantic Pink-to-Gold Audio Waveform */}
      {phase === 'voice' && (
        <div className={`special-voice-beat ${phaseVisible ? 'is-shown' : ''}`}>
          <div className="love-aura" aria-hidden="true" />
          <p className="special-voice-text glow-gold-pink">
            {CONTENT.specialMemory.voiceIntroLine}
          </p>
          <div className="voice-waveform-wrap">
            <VoiceWaveformCanvas
              analyserRef={analyserRef}
              active={phaseVisible}
            />
          </div>
        </div>
      )}

      {/* Phase 5: «وأجمل صورة في السنة» */}
      {(phase === 'afterVoice' || phase === 'fadeout') && (
        <div className={`special-text-beat ${phase === 'afterVoice' && phaseVisible ? 'is-shown' : ''}`}>
          <div className="love-aura" aria-hidden="true" />
          <p className="special-after-text glow-gold-pink">
            {CONTENT.specialMemory.beforeHologramLine}
          </p>
        </div>
      )}
    </section>
  );
}
