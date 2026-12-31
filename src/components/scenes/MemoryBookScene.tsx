import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CONTENT } from '../../config/content';
import {
  decryptMemoryEntry,
  getMemoriesManifest,
  type MemoryMetaEntry,
} from '../../utils/dateCrypto';
import { romanticAudio } from '../../audio/romanticAudio';

interface MemoryBookSceneProps {
  coverUrl: string | null;
  cryptoKey: CryptoKey | null;
  onComplete: () => void;
}

type BookStage = 'enter' | 'settle' | 'open' | 'beam' | 'photos' | 'closing' | 'fadeout';
type PhotoPhase = 'enter' | 'hold' | 'exit';

const ENTER_MS = 700;
const HOLD_MS = 1500;
const EXIT_MS = 700;
const HOLD_THRESHOLD_MS = 220;
const BOOK_CLOSE_MS = 1350;
const FADE_TO_BLACK_MS = 1150;

interface ConeStar {
  u: number; // -1..1 horizontal fraction inside cone width
  v: number; // 0..1 vertical (0=top, 1=book throat)
  r: number;
  speed: number;
  phase: number;
  twinkleSpeed: number;
  color: string;
}

interface FrameSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
  phase: number;
}

interface BurstSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function easeOutBack(t: number): number {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function MemoryBookScene({ coverUrl, cryptoKey, onComplete }: MemoryBookSceneProps) {
  const memories: MemoryMetaEntry[] = useMemo(() => getMemoriesManifest(), []);
  const totalMemories = memories.length;

  const [bookStage, setBookStage] = useState<BookStage>('enter');
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [isHoldingUI, setIsHoldingUI] = useState(false);
  const [sceneOpacity, setSceneOpacity] = useState(1);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoCardRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  // Refs synced for 60fps requestAnimationFrame animation loop without React churn
  const bookStageRef = useRef<BookStage>('enter');
  bookStageRef.current = bookStage;
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;

  const coneSpreadRef = useRef(0); // 0=closed, 1=full starry portal cone
  const fadeProgressRef = useRef(0); // 0=bright, 1=pure black fade-out
  const closingElapsedRef = useRef(0);
  const sparkBurstQueueRef = useRef<Array<{ count: number; spread: number }>>([]);

  // Photo phase state machine driven inside RAF so Press & Hold freezes with frame accuracy!
  const photoPhaseRef = useRef<PhotoPhase>('enter');
  const photoElapsedRef = useRef(0);
  const photoEnterDirRef = useRef<'next' | 'prev'>('next'); // next = from left, prev = from right
  const photoExitDirRef = useRef<'next' | 'prev'>('next'); // next = out right, prev = out left
  const exitDurationRef = useRef(EXIT_MS);
  const bounceElapsedRef = useRef(-1); // >= 0 plays gentle left-edge bounce on index 0
  const isHoldingRef = useRef(false);
  const didHoldRef = useRef(false);
  const didSwipeRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const advancingRef = useRef(false);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Sliding-window cache (keeps [idx-2 .. idx+3] decoded so Swipe Left rewind is instant with zero flicker)
  const fileUrlMapRef = useRef<Map<string, string>>(new Map());
  const inFlightMapRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const unmountedRef = useRef(false);

  const ensureFileLoaded = useCallback(
    async (entry: MemoryMetaEntry): Promise<string | null> => {
      if (!cryptoKey) return null;
      const existing = fileUrlMapRef.current.get(entry.file);
      if (existing) return existing;

      const inflight = inFlightMapRef.current.get(entry.file);
      if (inflight) return inflight;

      const p = decryptMemoryEntry(cryptoKey, entry)
        .then((url) => {
          inFlightMapRef.current.delete(entry.file);
          if (unmountedRef.current) {
            URL.revokeObjectURL(url);
            return null;
          }
          fileUrlMapRef.current.set(entry.file, url);
          return url;
        })
        .catch(() => {
          inFlightMapRef.current.delete(entry.file);
          return null;
        });

      inFlightMapRef.current.set(entry.file, p);
      return p;
    },
    [cryptoKey],
  );

  // Maintain strict sliding window: preload [idx-2 .. idx+3], revoke outside
  const syncSlidingWindow = useCallback(
    (idx: number) => {
      if (!cryptoKey || totalMemories === 0) return;

      const keepFiles = new Set<string>();
      const start = Math.max(0, idx - 2);
      const end = Math.min(totalMemories - 1, idx + 3);
      for (let i = start; i <= end; i++) {
        keepFiles.add(memories[i].file);
      }

      // Immediately revoke finished object URLs no longer needed by the active window
      for (const [file, url] of Array.from(fileUrlMapRef.current.entries())) {
        if (!keepFiles.has(file)) {
          URL.revokeObjectURL(url);
          fileUrlMapRef.current.delete(file);
        }
      }

      // Preload active photo first, then next 3 upcoming photos
      for (let i = idx; i <= end; i++) {
        const entry = memories[i];
        void ensureFileLoaded(entry).then((url) => {
          if (i === activeIndexRef.current && url && !unmountedRef.current) {
            setActiveUrl(url);
          }
        });
      }
      // Preload previous 2 photos so Swipe Left rewind is immediate with zero flicker
      for (let i = idx - 1; i >= start; i--) {
        void ensureFileLoaded(memories[i]);
      }
    },
    [cryptoKey, totalMemories, memories, ensureFileLoaded],
  );

  // Cleanup ALL object URLs on unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
      for (const url of fileUrlMapRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      fileUrlMapRef.current.clear();
      inFlightMapRef.current.clear();
    };
  }, []);

  // Preload first 4 photos immediately when the book scene mounts!
  useEffect(() => {
    syncSlidingWindow(0);
  }, [syncSlidingWindow]);

  // Choreographed Book Intro Timeline:
  // enter (0-820ms) -> settle (820-1650ms) -> open (1650-2450ms) -> beam (2450-3250ms) -> photos
  useEffect(() => {
    romanticAudio.setMood('romantic');
    const timers: number[] = [];

    timers.push(window.setTimeout(() => setBookStage('settle'), 820));
    timers.push(
      window.setTimeout(() => {
        setBookStage('open');
        sparkBurstQueueRef.current.push({ count: 36, spread: 1.0 });
        romanticAudio.playBookOpen();
      }, 1680),
    );
    timers.push(window.setTimeout(() => setBookStage('beam'), 2280));
    timers.push(
      window.setTimeout(() => {
        if (totalMemories === 0) {
          setBookStage('closing');
          closingElapsedRef.current = 0;
          sparkBurstQueueRef.current.push({ count: 28, spread: 0.85 });
          romanticAudio.playBookClose();
          return;
        }
        setBookStage('photos');
        photoPhaseRef.current = 'enter';
        photoElapsedRef.current = 0;
        advancingRef.current = false;
        romanticAudio.playMemoryWhoosh();
      }, 3120),
    );

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [totalMemories]);

  // Dedicated helper to advance forward (next) OR rewind (prev) with natural direction & speed
  const triggerExitAndAdvance = useCallback(
    (dir: 'next' | 'prev' = 'next', fast = false) => {
      if (advancingRef.current || completedRef.current) return;
      if (bookStageRef.current !== 'photos') return;

      if (dir === 'prev' && activeIndexRef.current <= 0) {
        // Gentle horizontal bounce on the first photo without breaking the sequence
        bounceElapsedRef.current = 0;
        romanticAudio.playMemoryWhoosh();
        return;
      }

      advancingRef.current = true;
      photoExitDirRef.current = dir;
      exitDurationRef.current = fast ? 360 : EXIT_MS;
      photoPhaseRef.current = 'exit';
      photoElapsedRef.current = 0;

      if (dir === 'next' && activeIndexRef.current >= totalMemories - 1) {
        // Last photo exiting -> retract starry cone beam & smoothly close the book!
        sparkBurstQueueRef.current.push({ count: 18, spread: 0.7 });
      }
    },
    [totalMemories],
  );

  // Smart gesture disambiguation:
  // - Press & Hold (>= 220ms, movement < 12px) => pause frame-accurately until lift
  // - Quick Tap (no hold, no swipe) => skip to next photo
  // - Horizontal Swipe (|dx| >= 45px && |dx| > |dy|) => right = next, left = prev (cancels Hold & Tap!)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (bookStageRef.current !== 'photos') return;
    if (activePointerIdRef.current !== null) return;

    activePointerIdRef.current = e.pointerId;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    didHoldRef.current = false;
    didSwipeRef.current = false;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
    }

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (didSwipeRef.current) return;
      isHoldingRef.current = true;
      didHoldRef.current = true;
      setIsHoldingUI(true);
    }, HOLD_THRESHOLD_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    const start = pointerStartRef.current;
    if (!start || didSwipeRef.current) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Cancel pending Hold timer once finger drifts >= 12px
    if ((absX >= 12 || absY >= 12) && holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    // Horizontal swipe threshold: |dx| >= 45px and dominantly horizontal
    if (absX >= 45 && absX > absY) {
      didSwipeRef.current = true;
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      isHoldingRef.current = false;
      didHoldRef.current = false;
      setIsHoldingUI(false);

      if (bookStageRef.current === 'photos' && photoPhaseRef.current !== 'exit') {
        if (dx > 0) {
          // Swipe Right => push current out right fast & bring next photo (index + 1)
          triggerExitAndAdvance('next', true);
        } else {
          // Swipe Left => bring previous photo (index - 1) smoothly from right (or gentle bounce on 0)
          triggerExitAndAdvance('prev', true);
        }
      }
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>, allowQuickTap: boolean) => {
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    activePointerIdRef.current = null;
    pointerStartRef.current = null;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const wasSwiping = didSwipeRef.current;
    const wasHolding = didHoldRef.current;
    didSwipeRef.current = false;
    isHoldingRef.current = false;
    setIsHoldingUI(false);

    if (wasSwiping) {
      // Swipe already executed immediately in handlePointerMove
      return;
    }

    if (wasHolding) {
      // Release after Press & Hold: ONLY resume animation — NEVER skip!
      didHoldRef.current = false;
      return;
    }

    if (allowQuickTap && bookStageRef.current === 'photos' && photoPhaseRef.current !== 'exit') {
      // Quick Tap: jump straight to next photo (or exit last photo into closing book!)
      triggerExitAndAdvance('next', true);
    }
  };

  // Master 60fps Canvas Starry Cone Portal + 3D Photo Transform Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const starPalette = ['#fff8f0', '#fff0b8', '#ffd166', '#ffb3c6', '#ff8fab', '#ff5c8a'];
    const coneStarCount = width < 520 ? 96 : 145;
    const coneStars: ConeStar[] = Array.from({ length: coneStarCount }, () => ({
      u: Math.random() * 2 - 1,
      v: Math.random(),
      r: 0.7 + Math.random() * 2.0,
      speed: 0.045 + Math.random() * 0.11,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.8 + Math.random() * 3.2,
      color: starPalette[Math.floor(Math.random() * starPalette.length)],
    }));

    // Subtle floating sparks accompanying the open book & photos
    const sparks: FrameSpark[] = Array.from({ length: width < 520 ? 28 : 44 }, () => ({
      x: 0.15 + Math.random() * 0.7,
      y: 0.12 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.015,
      vy: -(0.01 + Math.random() * 0.03),
      size: 1.4 + Math.random() * 2.6,
      alpha: 0.35 + Math.random() * 0.55,
      color: Math.random() > 0.45 ? '#ffd166' : '#ff8fab',
      phase: Math.random() * Math.PI * 2,
    }));

    const burstSparks: BurstSpark[] = [];
    const burstColors = ['#fff0b8', '#ffd166', '#ff8fab', '#ff5c8a', '#e6007e'];

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (now: number) => {
      const rawDt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const dtMs = rawDt * 1000;
      const stage = bookStageRef.current;

      // Consume queued golden/pink spark bursts emitted on open & close
      while (sparkBurstQueueRef.current.length > 0) {
        const req = sparkBurstQueueRef.current.shift()!;
        const originX = width * 0.5;
        const originY = height * 0.77;
        for (let i = 0; i < req.count; i++) {
          const ang = -Math.PI * (0.12 + Math.random() * 0.76);
          const spd = (95 + Math.random() * 240) * req.spread;
          burstSparks.push({
            x: originX + (Math.random() - 0.5) * 44,
            y: originY + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 30,
            size: 1.8 + Math.random() * 3.1,
            life: 0,
            maxLife: 0.75 + Math.random() * 0.9,
            color: burstColors[Math.floor(Math.random() * burstColors.length)],
          });
        }
      }

      // Smoothly animate cone opening & retracting spread
      const targetCone =
        stage === 'beam' || stage === 'photos'
          ? 1
          : stage === 'open'
            ? 0.38
            : 0;
      const coneRate = stage === 'closing' ? 3.8 : stage === 'fadeout' ? 5.2 : 3.2;
      coneSpreadRef.current += (targetCone - coneSpreadRef.current) * Math.min(1, rawDt * coneRate);

      // Hold 'closing' while starry beam retracts & 3D book cover shuts smoothly
      if (stage === 'closing') {
        closingElapsedRef.current += dtMs;
        if (closingElapsedRef.current >= BOOK_CLOSE_MS) {
          setBookStage('fadeout');
          bookStageRef.current = 'fadeout';
        }
      }

      // Quietly fade the closed book & scene to pure black before transition phrases begin
      if (stage === 'fadeout' && !completedRef.current) {
        fadeProgressRef.current = Math.min(1, fadeProgressRef.current + dtMs / FADE_TO_BLACK_MS);
        setSceneOpacity(1 - easeInOutCubic(fadeProgressRef.current));
        if (fadeProgressRef.current >= 1) {
          completedRef.current = true;
          onCompleteRef.current();
          return;
        }
      }

      // Draw Starry Conical Beam inside pure #000000 void
      ctx.clearRect(0, 0, width, height);
      const spread = coneSpreadRef.current;
      if (spread > 0.01) {
        const cx = width * 0.5;
        const bookOriginY = height * 0.77;
        const topY = height * 0.02;
        const throatHalfW = Math.max(18, Math.min(width * 0.075, 42)) * (0.4 + 0.6 * spread);
        const topHalfW = Math.min(width * 0.72, height * 0.56) * spread;

        // 1. Soft atmospheric outer gold/pink halo bleeding beyond the cone edges
        ctx.save();
        const outerGlow = ctx.createRadialGradient(
          cx,
          bookOriginY - height * 0.06,
          throatHalfW * 0.4,
          cx,
          bookOriginY - height * 0.32,
          Math.max(topHalfW * 1.12, 120),
        );
        outerGlow.addColorStop(0, `rgba(255, 224, 148, ${(0.52 * spread).toFixed(3)})`);
        outerGlow.addColorStop(0.28, `rgba(255, 92, 138, ${(0.28 * spread).toFixed(3)})`);
        outerGlow.addColorStop(0.68, `rgba(230, 0, 126, ${(0.1 * spread).toFixed(3)})`);
        outerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = outerGlow;
        ctx.beginPath();
        ctx.moveTo(cx - throatHalfW * 1.6, bookOriginY + 12);
        ctx.lineTo(cx - topHalfW * 1.35, topY - 20);
        ctx.lineTo(cx + topHalfW * 1.35, topY - 20);
        ctx.lineTo(cx + throatHalfW * 1.6, bookOriginY + 12);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // 2. Clipped Cone Interior: Deep velvet-black night sky full of rising twinkling stars!
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx - throatHalfW, bookOriginY);
        ctx.quadraticCurveTo(
          cx - (throatHalfW + topHalfW) * 0.48,
          (bookOriginY + topY) * 0.56,
          cx - topHalfW,
          topY,
        );
        ctx.lineTo(cx + topHalfW, topY);
        ctx.quadraticCurveTo(
          cx + (throatHalfW + topHalfW) * 0.48,
          (bookOriginY + topY) * 0.56,
          cx + throatHalfW,
          bookOriginY,
        );
        ctx.closePath();
        ctx.clip();

        // Rich dark starry sky gradient inside the magical portal cone
        const skyGrad = ctx.createLinearGradient(0, bookOriginY, 0, topY);
        skyGrad.addColorStop(0, `rgba(255, 214, 120, ${(0.42 * spread).toFixed(3)})`);
        skyGrad.addColorStop(0.14, `rgba(68, 12, 34, ${(0.72 * spread).toFixed(3)})`);
        skyGrad.addColorStop(0.45, `rgba(16, 4, 10, ${(0.88 * spread).toFixed(3)})`);
        skyGrad.addColorStop(0.88, `rgba(6, 1, 4, ${(0.9 * spread).toFixed(3)})`);
        skyGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, topY - 10, width, bookOriginY - topY + 20);

        // Moving twinkling stars inside the cone
        const tSec = now / 1000;
        for (const s of coneStars) {
          s.v -= s.speed * rawDt;
          if (s.v < 0) {
            s.v = 1;
            s.u = Math.random() * 2 - 1;
          }
          const halfWAtV = throatHalfW + (topHalfW - throatHalfW) * Math.pow(1 - s.v, 0.92);
          const sx = cx + s.u * halfWAtV * 0.94;
          const sy = topY + s.v * (bookOriginY - topY);

          // Soft fade near very top and edges so it feels like a dreamy portal
          const edgeFade = Math.max(0, 1 - Math.pow(Math.abs(s.u), 2.4));
          const topFade = Math.min(1, s.v * 3.8);
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * s.twinkleSpeed + s.phase));
          const alpha = spread * edgeFade * topFade * tw;
          if (alpha < 0.04) continue;

          ctx.globalAlpha = alpha;
          ctx.fillStyle = s.color;
          if (s.r > 1.85) {
            // Crisp four-point star sparkle
            const rr = s.r * 2.1;
            ctx.beginPath();
            for (let k = 0; k < 8; k++) {
              const rad = k % 2 === 0 ? rr : rr * 0.28;
              const ang = (k * Math.PI) / 4;
              const px = sx + Math.cos(ang) * rad;
              const py = sy + Math.sin(ang) * rad;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // 3. Soft feathered golden-pink volumetric edge glows (zero sharp hard lines!)
        ctx.save();
        ctx.lineCap = 'round';
        ctx.filter = 'blur(8px)';
        const drawBeamWall = (side: -1 | 1) => {
          const wallGrad = ctx.createLinearGradient(0, bookOriginY, 0, topY);
          wallGrad.addColorStop(0, `rgba(255, 240, 184, ${(0.72 * spread).toFixed(3)})`);
          wallGrad.addColorStop(0.24, `rgba(255, 209, 102, ${(0.42 * spread).toFixed(3)})`);
          wallGrad.addColorStop(0.62, `rgba(255, 92, 138, ${(0.22 * spread).toFixed(3)})`);
          wallGrad.addColorStop(1, 'rgba(255, 92, 138, 0)');

          ctx.strokeStyle = wallGrad;
          ctx.lineWidth = 28;
          ctx.globalAlpha = 0.24;
          ctx.beginPath();
          ctx.moveTo(cx + side * throatHalfW, bookOriginY);
          ctx.quadraticCurveTo(
            cx + side * (throatHalfW + topHalfW) * 0.48,
            (bookOriginY + topY) * 0.56,
            cx + side * topHalfW,
            topY,
          );
          ctx.stroke();

          ctx.lineWidth = 10;
          ctx.globalAlpha = 0.32;
          ctx.stroke();
        };
        drawBeamWall(-1);
        drawBeamWall(1);
        ctx.filter = 'none';

        // Glowing golden base flare right at the open book seam
        const seamGlow = ctx.createRadialGradient(
          cx,
          bookOriginY + 2,
          2,
          cx,
          bookOriginY,
          Math.max(width * 0.3 * spread, 56),
        );
        seamGlow.addColorStop(0, `rgba(255, 248, 224, ${(0.95 * spread).toFixed(3)})`);
        seamGlow.addColorStop(0.32, `rgba(255, 209, 102, ${(0.64 * spread).toFixed(3)})`);
        seamGlow.addColorStop(0.68, `rgba(255, 92, 138, ${(0.24 * spread).toFixed(3)})`);
        seamGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = seamGlow;
        ctx.beginPath();
        ctx.ellipse(cx, bookOriginY, Math.max(width * 0.32 * spread, 56), 44 * spread + 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Accompanying soft pink/gold drifting sparks during book open, memories & close
      if (
        stage === 'open' ||
        stage === 'beam' ||
        stage === 'photos' ||
        stage === 'closing' ||
        stage === 'fadeout'
      ) {
        ctx.save();
        const tSec = now / 1000;
        const mult =
          stage === 'fadeout'
            ? 1 - fadeProgressRef.current
            : stage === 'closing'
              ? Math.max(0.15, 1 - closingElapsedRef.current / BOOK_CLOSE_MS)
              : 1;
        for (const sp of sparks) {
          sp.x += sp.vx * rawDt;
          sp.y += sp.vy * rawDt;
          if (sp.y < 0.08) {
            sp.y = 0.72;
            sp.x = 0.22 + Math.random() * 0.56;
          }
          const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(tSec * 2.8 + sp.phase));
          ctx.globalAlpha = sp.alpha * tw * mult * 0.78;
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x * width, sp.y * height, sp.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 4b. Active golden/pink puff bursts emitted on book open & close
      if (burstSparks.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = burstSparks.length - 1; i >= 0; i--) {
          const b = burstSparks[i];
          b.life += rawDt;
          if (b.life >= b.maxLife) {
            burstSparks.splice(i, 1);
            continue;
          }
          b.x += b.vx * rawDt;
          b.y += b.vy * rawDt;
          b.vx *= Math.pow(0.28, rawDt);
          b.vy = b.vy * Math.pow(0.32, rawDt) + 95 * rawDt; // gentle gravity drift
          const lifeT = b.life / b.maxLife;
          const alpha = (1 - lifeT) * (1 - lifeT);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = b.color;
          ctx.shadowColor = b.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.size * (1 - lifeT * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Drive 3D Photo Card transform & micro-zoom smoothly at 60fps
      const card = photoCardRef.current;
      if (card && stage === 'photos') {
        const phase = photoPhaseRef.current;
        if (!isHoldingRef.current) {
          photoElapsedRef.current += dtMs;
        }
        const elapsed = photoElapsedRef.current;
        const tilt = activeIndexRef.current % 2 === 0 ? 2 : -2;

        // Gentle horizontal bounce when user swipes left on the very first photo (index === 0)
        let bounceOffsetVw = 0;
        let bounceRotZ = 0;
        if (bounceElapsedRef.current >= 0) {
          bounceElapsedRef.current += dtMs;
          const bp = bounceElapsedRef.current / 420;
          if (bp >= 1) {
            bounceElapsedRef.current = -1;
          } else {
            const wave = Math.sin(bp * Math.PI * 2) * (1 - bp);
            bounceOffsetVw = -9.5 * wave;
            bounceRotZ = -4.2 * wave;
          }
        }

        if (phase === 'enter') {
          const p = Math.min(elapsed / ENTER_MS, 1);
          const e = easeOutBack(p);
          const enterFromRight = photoEnterDirRef.current === 'prev';
          const dirSign = enterFromRight ? 1 : -1;
          const tx = (1 - easeOutCubic(p)) * (58 * dirSign) + bounceOffsetVw;
          const tz = (1 - easeOutCubic(p)) * -260;
          const sc = 0.32 + Math.min(e, 1.03) * 0.68;
          const ry = (1 - easeOutCubic(p)) * (-30 * dirSign);
          const rz = tilt * easeOutCubic(p) + (1 - easeOutCubic(p)) * (8 * dirSign) + bounceRotZ;
          const op = Math.min(1, p * 2.1);

          card.style.transform = `translate3d(${tx.toFixed(2)}vw, 0, ${tz.toFixed(1)}px) scale(${sc.toFixed(4)}) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
          card.style.opacity = op.toFixed(3);

          if (progressBarRef.current) {
            progressBarRef.current.style.transform = `scaleX(${(activeIndexRef.current / Math.max(totalMemories, 1)).toFixed(4)})`;
          }

          if (p >= 1) {
            photoPhaseRef.current = 'hold';
            photoElapsedRef.current = 0;
          }
        } else if (phase === 'hold') {
          const p = Math.min(elapsed / HOLD_MS, 1);
          // Living micro-zoom: 1.0 -> 1.04 continuously while held in center
          const microScale = 1 + p * 0.04;
          card.style.transform = `translate3d(${bounceOffsetVw.toFixed(2)}vw, 0, 0) scale(${microScale.toFixed(4)}) rotateY(0deg) rotateZ(${(tilt + bounceRotZ).toFixed(2)}deg)`;
          card.style.opacity = '1';

          if (progressBarRef.current) {
            progressBarRef.current.style.transform = `scaleX(${((activeIndexRef.current + p) / Math.max(totalMemories, 1)).toFixed(4)})`;
          }

          if (p >= 1) {
            triggerExitAndAdvance('next', false);
          }
        } else if (phase === 'exit') {
          const dur = exitDurationRef.current;
          const p = Math.min(elapsed / dur, 1);
          const e = easeInCubic(p);
          const goingPrev = photoExitDirRef.current === 'prev';
          const dirSign = goingPrev ? -1 : 1;
          const tx = e * (64 * dirSign);
          const tz = -e * 250;
          const sc = 1.04 - e * 0.72;
          const ry = -e * (28 * dirSign);
          const rz = tilt + e * (9 * dirSign);
          const op = Math.max(0, 1 - Math.pow(p, 1.35));

          card.style.transform = `translate3d(${tx.toFixed(2)}vw, 0, ${tz.toFixed(1)}px) scale(${sc.toFixed(4)}) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
          card.style.opacity = op.toFixed(3);

          if (p >= 1 && stage === 'photos') {
            if (goingPrev) {
              const prevIdx = Math.max(0, activeIndexRef.current - 1);
              const prevEntry = memories[prevIdx];
              const cachedUrl = fileUrlMapRef.current.get(prevEntry.file) ?? null;
              activeIndexRef.current = prevIdx;
              setActiveIndex(prevIdx);
              if (cachedUrl) {
                setActiveUrl(cachedUrl);
              }
              syncSlidingWindow(prevIdx);
              photoEnterDirRef.current = 'prev';
              advancingRef.current = false;
              photoPhaseRef.current = 'enter';
              photoElapsedRef.current = 0;
              romanticAudio.playMemoryWhoosh();
            } else {
              const nextIdx = activeIndexRef.current + 1;
              if (nextIdx >= totalMemories) {
                // Last unique photo finished -> retract starry beam, close book smoothly with sparkles!
                card.style.opacity = '0';
                closingElapsedRef.current = 0;
                bookStageRef.current = 'closing';
                setBookStage('closing');
                sparkBurstQueueRef.current.push({ count: 32, spread: 0.92 });
                romanticAudio.playBookClose();
              } else {
                const nextEntry = memories[nextIdx];
                const cachedUrl = fileUrlMapRef.current.get(nextEntry.file) ?? null;
                activeIndexRef.current = nextIdx;
                setActiveIndex(nextIdx);
                if (cachedUrl) {
                  setActiveUrl(cachedUrl);
                }
                syncSlidingWindow(nextIdx);
                photoEnterDirRef.current = 'next';
                advancingRef.current = false;
                photoPhaseRef.current = 'enter';
                photoElapsedRef.current = 0;
                romanticAudio.playMemoryWhoosh();
              }
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [memories, totalMemories, syncSlidingWindow, triggerExitAndAdvance]);

  // Also ensure activeUrl syncs if current memory finished decoding slightly after mount
  useEffect(() => {
    const entry = memories[activeIndex];
    if (!entry) return;
    const hit = fileUrlMapRef.current.get(entry.file);
    if (hit) {
      setActiveUrl(hit);
    } else {
      void ensureFileLoaded(entry).then((url) => {
        if (url && activeIndexRef.current === activeIndex && !unmountedRef.current) {
          setActiveUrl(url);
        }
      });
    }
  }, [activeIndex, memories, ensureFileLoaded]);

  const bookClasses = [
    'magic-book-wrap',
    bookStage === 'enter' ? 'is-enter' : '',
    bookStage === 'settle' ? 'is-settled' : '',
    bookStage === 'open' || bookStage === 'beam' || bookStage === 'photos'
      ? 'is-settled is-open'
      : '',
    bookStage === 'closing' ? 'is-settled is-closing' : '',
    bookStage === 'fadeout' ? 'is-settled is-closing is-dimming' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className="book-scene"
      style={{ opacity: sceneOpacity }}
      aria-label="كتاب أجمل الذكريات"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Dedicated Starry Cone Portal Canvas */}
      <canvas ref={canvasRef} className="book-cone-canvas" aria-hidden="true" />

      {/* Subtle top Story progress filament */}
      {bookStage === 'photos' && totalMemories > 0 && (
        <div className="story-progress-track" aria-hidden="true">
          <div
            ref={progressBarRef}
            className="story-progress-fill"
            style={{
              transform: `scaleX(${(activeIndex / Math.max(totalMemories, 1)).toFixed(4)})`,
            }}
          />
        </div>
      )}

      {/* 3D Floating Memory Photo Stage (Press & Hold / Quick Tap / Swipe Right & Left) */}
      {bookStage === 'photos' && (
        <div
          className="memory-touch-zone"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => endPointer(e, true)}
          onPointerCancel={(e) => endPointer(e, false)}
          onPointerLeave={(e) => {
            if (isHoldingRef.current || activePointerIdRef.current !== null) endPointer(e, false);
          }}
        >
          <div className="memory-perspective">
            <div
              ref={photoCardRef}
              className={`memory-card ${isHoldingUI ? 'is-holding' : ''}`}
              style={{ opacity: 0 }}
            >
              {activeUrl && (
                <img
                  src={activeUrl}
                  alt={`ذكرى ${activeIndex + 1}`}
                  className="memory-photo"
                  draggable={false}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enchanted 3D Book «أجمل الذكريات» using the exact attached cover asset */}
      <div className="book-stage-anchor" aria-hidden="true">
        <div className={bookClasses}>
          {/* Inner glowing cream-gold parchment pages revealed when cover opens */}
          <div className="magic-book-base">
            <div className="magic-pages-left" />
            <div className="magic-pages-right" />
            <div className="magic-spine-glow" />
          </div>

          {/* Two-sided Hinged Front Cover displaying exact uploaded «أجمل الذكريات» art seamlessly on #000 */}
          <div className="magic-book-cover">
            <div className="magic-cover-front">
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={CONTENT.book.coverAlt}
                  className="magic-cover-img"
                  draggable={false}
                />
              ) : (
                <div className="magic-cover-fallback">
                  <span>{CONTENT.book.title}</span>
                </div>
              )}
            </div>
            <div className="magic-cover-back" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  );
}
