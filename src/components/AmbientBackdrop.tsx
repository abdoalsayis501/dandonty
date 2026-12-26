import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { romanticAudio } from '../audio/romanticAudio';

export interface AmbientBackdropHandle {
  launchFirework: (xNorm?: number, targetYNorm?: number) => void;
  burstGiftExplosion: () => void;
  burstHearts: (count?: number, xNorm?: number, yNorm?: number) => void;
  burstStars: (count?: number, xNorm?: number, yNorm?: number) => void;
}

interface TwinkleStar {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  hueColor: string;
}

interface FloatingHeart {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  swayPhase: number;
  swayAmp: number;
  alpha: number;
  color: string;
  rotation: number;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  isStar?: boolean;
  isHeart?: boolean;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  trail: Array<{ x: number; y: number }>;
}

// Strict warm romantic hues for ambient layers (no blue/purple/silver!)
const ROMANTIC_COLORS = ['#ff5c8a', '#ff8fab', '#ffb3c6', '#ffd166', '#fff0b8', '#ff1e8e', '#e6007e'];
// Festive joyful rainbow hues specifically reserved for fireworks!
const FIREWORK_RAINBOW = [
  '#ff3b5c', // coral crimson
  '#ff8a00', // vivid tangerine
  '#ffd60a', // radiant gold
  '#4ade80', // festive emerald lime
  '#2dd4bf', // bright warm mint
  '#ff2d85', // hot fuchsia pink
  '#ffe680', // warm champagne spark
  '#ff6b35', // sunset orange
];

function drawHeartPath(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size * 0.5;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.45);
  ctx.bezierCurveTo(x - s * 1.15, y - s * 0.35, x - s * 0.95, y - s * 1.25, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.95, y - s * 1.25, x + s * 1.15, y - s * 0.35, x, y + s * 0.45);
  ctx.closePath();
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.32;
    const ang = (i * Math.PI) / 4;
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export const AmbientBackdrop = forwardRef<AmbientBackdropHandle, { intensity?: number }>(
  function AmbientBackdrop({ intensity = 1 }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const intensityRef = useRef(intensity);
    intensityRef.current = intensity;

    const apiState = useRef<{
      width: number;
      height: number;
      particles: DustParticle[];
      rockets: Rocket[];
      flashAlpha: number;
      flashColor: string;
    }>({
      width: 0,
      height: 0,
      particles: [],
      rockets: [],
      flashAlpha: 0,
      flashColor: '#ffd166',
    });

    const explodeFirework = (x: number, y: number) => {
      const st = apiState.current;
      const baseColor = FIREWORK_RAINBOW[Math.floor(Math.random() * FIREWORK_RAINBOW.length)];
      const secondary = FIREWORK_RAINBOW[(FIREWORK_RAINBOW.indexOf(baseColor) + 2 + Math.floor(Math.random() * 3)) % FIREWORK_RAINBOW.length];
      const count = st.width < 520 ? 54 : 84;
      st.flashAlpha = 0.14;
      st.flashColor = baseColor;
      romanticAudio.playFireworkBurst();

      // Multi-ring rainbow chrysanthemum burst
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const ring = i % 3 === 0 ? 0.62 : 1;
        const speed = (2.1 + Math.random() * 3.4) * ring * (st.width < 520 ? 0.85 : 1.05);
        st.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 52 + Math.random() * 38,
          size: i % 4 === 0 ? 3.2 : 1.8 + Math.random() * 1.4,
          color: i % 2 === 0 ? baseColor : i % 3 === 0 ? '#fff6cf' : secondary,
          gravity: 0.048,
          isStar: i % 9 === 0,
        });
      }
      // Inner rainbow shimmer core
      for (let i = 0; i < 16; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.6 + Math.random() * 1.6;
        st.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 40 + Math.random() * 24,
          size: 2.2,
          color: FIREWORK_RAINBOW[i % FIREWORK_RAINBOW.length],
          gravity: 0.025,
          isStar: true,
        });
      }
    };

    useImperativeHandle(ref, () => ({
      launchFirework(xNorm?: number, targetYNorm?: number) {
        const st = apiState.current;
        const w = st.width || window.innerWidth;
        const h = st.height || window.innerHeight;
        const startX = (xNorm ?? 0.18 + Math.random() * 0.64) * w;
        const targetY = (targetYNorm ?? 0.16 + Math.random() * 0.3) * h;
        const color = FIREWORK_RAINBOW[Math.floor(Math.random() * FIREWORK_RAINBOW.length)];
        st.rockets.push({
          x: startX,
          y: h + 12,
          vx: (Math.random() - 0.5) * 1.1,
          vy: -(h < 700 ? 11.5 : 13.5) - Math.random() * 2.5,
          targetY,
          color,
          trail: [],
        });
      },
      burstGiftExplosion() {
        const st = apiState.current;
        const cx = (st.width || window.innerWidth) * 0.5;
        const cy = (st.height || window.innerHeight) * 0.44;
        const count = (st.width || 400) < 520 ? 95 : 140;
        st.flashAlpha = 0.24;
        st.flashColor = '#ffd166';
        for (let i = 0; i < count; i++) {
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.65;
          const speed = 2.8 + Math.random() * 8.2;
          st.particles.push({
            x: cx + (Math.random() - 0.5) * 32,
            y: cy + (Math.random() - 0.5) * 18,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            maxLife: 65 + Math.random() * 55,
            size: i % 5 === 0 ? 7.5 : 3 + Math.random() * 3.5,
            color: ROMANTIC_COLORS[i % ROMANTIC_COLORS.length],
            gravity: 0.072,
            isStar: i % 3 === 0,
            isHeart: i % 7 === 0,
          });
        }
      },
      burstHearts(count = 22, xNorm = 0.5, yNorm = 0.55) {
        const st = apiState.current;
        const cx = (st.width || window.innerWidth) * xNorm;
        const cy = (st.height || window.innerHeight) * yNorm;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 0.9 + Math.random() * 3.6;
          st.particles.push({
            x: cx + (Math.random() - 0.5) * 60,
            y: cy + (Math.random() - 0.5) * 40,
            vx: Math.cos(angle) * speed * 0.7,
            vy: Math.sin(angle) * speed - 1.8,
            life: 0,
            maxLife: 70 + Math.random() * 50,
            size: 10 + Math.random() * 14,
            color: ['#ff5c8a', '#ff8fab', '#ff1e8e', '#ffd166'][i % 4],
            gravity: -0.025,
            isHeart: true,
          });
        }
      },
      burstStars(count = 36, xNorm = 0.5, yNorm = 0.5) {
        const st = apiState.current;
        const cx = (st.width || window.innerWidth) * xNorm;
        const cy = (st.height || window.innerHeight) * yNorm;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.2 + Math.random() * 4.5;
          st.particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            maxLife: 45 + Math.random() * 38,
            size: 3.5 + Math.random() * 5,
            color: ['#fff0b8', '#ffd166', '#ffb3c6', '#ff5c8a'][i % 4],
            gravity: 0.015,
            isStar: true,
          });
        }
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
        apiState.current.width = width;
        apiState.current.height = height;
      };
      resize();
      window.addEventListener('resize', resize);

      const starCount = width < 560 ? 75 : 135;
      const stars: TwinkleStar[] = Array.from({ length: starCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.7 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.032,
        hueColor: ['#fff8f0', '#ffe4b5', '#ffd166', '#ffb3c6', '#ff8fab'][Math.floor(Math.random() * 5)],
      }));

      const heartCount = width < 560 ? 11 : 18;
      const hearts: FloatingHeart[] = Array.from({ length: heartCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        size: 11 + Math.random() * 17,
        vy: 0.25 + Math.random() * 0.45,
        vx: (Math.random() - 0.5) * 0.2,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.35 + Math.random() * 0.55,
        alpha: 0.14 + Math.random() * 0.28,
        color: ROMANTIC_COLORS[Math.floor(Math.random() * ROMANTIC_COLORS.length)],
        rotation: (Math.random() - 0.5) * 0.35,
      }));

      const handleResizeSpread = () => {
        const prevW = width || 1;
        const prevH = height || 1;
        resize();
        const sx = width / prevW;
        const sy = height / prevH;
        for (const s of stars) {
          s.x *= sx;
          s.y *= sy;
        }
        for (const h of hearts) {
          h.x *= sx;
          h.y *= sy;
        }
      };
      window.removeEventListener('resize', resize);
      window.addEventListener('resize', handleResizeSpread);

      let rafId = 0;
      let frame = 0;

      const tick = () => {
        frame += 1;
        const mult = intensityRef.current;
        ctx.clearRect(0, 0, width, height);

        const st = apiState.current;

        // Warm sky illumination flash on fireworks/gift burst
        if (st.flashAlpha > 0.004) {
          ctx.save();
          ctx.globalAlpha = st.flashAlpha;
          const grad = ctx.createRadialGradient(width * 0.5, height * 0.32, 0, width * 0.5, height * 0.32, width * 0.85);
          grad.addColorStop(0, st.flashColor);
          grad.addColorStop(1, 'transparent');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
          st.flashAlpha *= 0.92;
        }

        // Twinkling romantic stars
        for (const s of stars) {
          if (!reduced) s.phase += s.speed;
          const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(s.phase));
          ctx.save();
          ctx.globalAlpha = twinkle * (0.55 + 0.45 * Math.min(mult, 1));
          ctx.fillStyle = s.hueColor;
          if (s.r > 1.75) {
            drawFourPointStar(ctx, s.x % width, s.y % height, s.r * 2.1);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(s.x % width, s.y % height, s.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Floating translucent hearts in background
        if (mult > 0.05) {
          for (const h of hearts) {
            if (!reduced) {
              h.y -= h.vy * Math.max(mult, 0.5);
              h.swayPhase += 0.018;
              h.x += Math.sin(h.swayPhase) * h.swayAmp + h.vx;
              if (h.y < -40) {
                h.y = height + 30;
                h.x = Math.random() * width;
              }
            }
            ctx.save();
            ctx.translate(h.x, h.y);
            ctx.rotate(h.rotation + Math.sin(h.swayPhase) * 0.08);
            ctx.globalAlpha = h.alpha * Math.min(mult, 1);
            ctx.fillStyle = h.color;
            drawHeartPath(ctx, 0, 0, h.size);
            ctx.fill();
            ctx.restore();
          }
        }

        // Rising firework rockets
        for (let i = st.rockets.length - 1; i >= 0; i--) {
          const r = st.rockets[i];
          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 10) r.trail.shift();
          r.x += r.vx;
          r.y += r.vy;
          r.vy += 0.14;

          ctx.save();
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          for (let j = 1; j < r.trail.length; j++) {
            ctx.globalAlpha = (j / r.trail.length) * 0.85;
            ctx.beginPath();
            ctx.moveTo(r.trail[j - 1].x, r.trail[j - 1].y);
            ctx.lineTo(r.trail[j].x, r.trail[j].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#fff6cf';
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          if (r.y <= r.targetY || r.vy >= -0.8) {
            explodeFirework(r.x, r.y);
            st.rockets.splice(i, 1);
          }
        }

        // Bursts, sparks, golden stars & hearts
        ctx.save();
        for (let i = st.particles.length - 1; i >= 0; i--) {
          const p = st.particles[i];
          p.life += 1;
          if (p.life >= p.maxLife) {
            st.particles.splice(i, 1);
            continue;
          }
          p.x += p.vx;
          p.y += p.vy;
          p.vy += p.gravity;
          p.vx *= 0.985;
          p.vy *= 0.988;

          const t = p.life / p.maxLife;
          const alpha = Math.pow(1 - t, 1.35);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          if (p.isHeart) {
            drawHeartPath(ctx, p.x, p.y, p.size * (1 - t * 0.3));
            ctx.fill();
          } else if (p.isStar) {
            drawFourPointStar(ctx, p.x, p.y, p.size * (1 - t * 0.35));
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (1 - t * 0.45), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // Keep particles light even on older mobile devices
        if (st.particles.length > 520) {
          st.particles.splice(0, st.particles.length - 520);
        }

        // Soft drifting dust sparkle every ~22 frames
        if (!reduced && mult > 0.25 && frame % 22 === 0 && st.particles.length < 220) {
          st.particles.push({
            x: Math.random() * width,
            y: height + 10,
            vx: (Math.random() - 0.5) * 0.5,
            vy: -0.6 - Math.random() * 0.9,
            life: 0,
            maxLife: 110 + Math.random() * 80,
            size: 1.6 + Math.random() * 2.2,
            color: Math.random() > 0.45 ? '#ffd166' : '#ffb3c6',
            gravity: -0.005,
            isStar: Math.random() > 0.55,
          });
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', handleResizeSpread);
      };
    }, []);

    return <canvas ref={canvasRef} className="ambient-canvas" aria-hidden="true" />;
  },
);
