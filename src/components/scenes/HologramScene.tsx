import { useEffect, useRef, useState } from 'react';
import { CONTENT } from '../../config/content';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface HologramSceneProps {
  photo: ImageBitmap | HTMLImageElement | null;
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onRevealStarted: () => void;
}

interface StarParticle {
  // Final target coordinates in logical canvas space (0..size)
  tx: number;
  ty: number;
  // Starting chaotic deep-space coordinates
  sx: number;
  sy: number;
  // Spiral swirl angle bias
  swirlAngle: number;
  swirlDist: number;
  // Timing window (0..1 of phase timeline)
  startTime: number;
  duration: number;
  // Appearance
  r: number;
  g: number;
  b: number;
  size: number;
  isEdge: boolean;
  twinklePhase: number;
  twinkleSpeed: number;
}

interface HaloDust {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  color: string;
  phase: number;
}

/**
 * Computes Sobel edge magnitude + luminance-weighted portrait star sampling
 * from the real decrypted couple photograph, then animates thousands of stars
 * swirling inward to construct their outlines, facial features, and luminous
 * hologram portrait — fusing seamlessly into the clear final photo forever.
 */
function buildPortraitAssets(
  photo: ImageBitmap | HTMLImageElement,
  logicalSize: number,
  isMobile: boolean,
): {
  stars: StarParticle[];
  featheredCanvas: HTMLCanvasElement;
  halo: HaloDust[];
} {
  // 1. Render a soft feathered high-resolution oval-edged portrait canvas
  const featherRes = isMobile ? 560 : 760;
  const featheredCanvas = document.createElement('canvas');
  featheredCanvas.width = featherRes;
  featheredCanvas.height = featherRes;
  const fCtx = featheredCanvas.getContext('2d')!;

  const srcW = photo instanceof ImageBitmap ? photo.width : photo.naturalWidth || photo.width;
  const srcH = photo instanceof ImageBitmap ? photo.height : photo.naturalHeight || photo.height;
  // Center-crop square covering portrait
  const cropSide = Math.min(srcW, srcH);
  const cropX = (srcW - cropSide) * 0.5;
  const cropY = (srcH - cropSide) * 0.42;

  fCtx.drawImage(photo, cropX, cropY, cropSide, cropSide, 0, 0, featherRes, featherRes);

  // Apply very gentle warm rose-gold rim lighting tint WITHOUT distorting faces
  fCtx.save();
  fCtx.globalCompositeOperation = 'soft-light';
  const warmTint = fCtx.createRadialGradient(
    featherRes * 0.5,
    featherRes * 0.44,
    featherRes * 0.14,
    featherRes * 0.5,
    featherRes * 0.5,
    featherRes * 0.54,
  );
  warmTint.addColorStop(0, 'rgba(255, 240, 210, 0.2)');
  warmTint.addColorStop(0.68, 'rgba(255, 143, 171, 0.28)');
  warmTint.addColorStop(1, 'rgba(230, 0, 126, 0.55)');
  fCtx.fillStyle = warmTint;
  fCtx.fillRect(0, 0, featherRes, featherRes);
  fCtx.restore();

  // Organic radial soft-edge mask so the portrait floats inside pure starlight
  fCtx.save();
  fCtx.globalCompositeOperation = 'destination-in';
  const maskGrad = fCtx.createRadialGradient(
    featherRes * 0.5,
    featherRes * 0.48,
    featherRes * 0.28,
    featherRes * 0.5,
    featherRes * 0.5,
    featherRes * 0.485,
  );
  maskGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  maskGrad.addColorStop(0.66, 'rgba(255, 255, 255, 0.96)');
  maskGrad.addColorStop(0.84, 'rgba(255, 255, 255, 0.52)');
  maskGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  fCtx.fillStyle = maskGrad;
  fCtx.fillRect(0, 0, featherRes, featherRes);
  fCtx.restore();

  // 2. Analyze pixels & Sobel edge magnitudes on a fast sampling grid
  const sampleN = isMobile ? 168 : 210;
  const sCanvas = document.createElement('canvas');
  sCanvas.width = sampleN;
  sCanvas.height = sampleN;
  const sCtx = sCanvas.getContext('2d', { willReadFrequently: true })!;
  sCtx.drawImage(featheredCanvas, 0, 0, sampleN, sampleN);
  const imgData = sCtx.getImageData(0, 0, sampleN, sampleN).data;

  const luma = new Float32Array(sampleN * sampleN);
  for (let i = 0; i < sampleN * sampleN; i++) {
    const off = i * 4;
    luma[i] = imgData[off] * 0.299 + imgData[off + 1] * 0.587 + imgData[off + 2] * 0.114;
  }

  const edgePool: Array<{ x: number; y: number; r: number; g: number; b: number; mag: number }> = [];
  const fillPool: Array<{ x: number; y: number; r: number; g: number; b: number; weight: number }> = [];
  const pad = logicalSize * 0.04;
  const span = logicalSize - pad * 2;
  const half = sampleN * 0.5;

  for (let y = 1; y < sampleN - 1; y++) {
    for (let x = 1; x < sampleN - 1; x++) {
      const idx = y * sampleN + x;
      const off = idx * 4;
      const a = imgData[off + 3];
      if (a < 32) continue;

      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const radial = Math.sqrt(dx * dx + dy * dy);
      if (radial > 0.96) continue;

      const gx =
        -luma[(y - 1) * sampleN + (x - 1)] +
        luma[(y - 1) * sampleN + (x + 1)] -
        2 * luma[y * sampleN + (x - 1)] +
        2 * luma[y * sampleN + (x + 1)] -
        luma[(y + 1) * sampleN + (x - 1)] +
        luma[(y + 1) * sampleN + (x + 1)];
      const gy =
        -luma[(y - 1) * sampleN + (x - 1)] -
        2 * luma[(y - 1) * sampleN + x] -
        luma[(y - 1) * sampleN + (x + 1)] +
        luma[(y + 1) * sampleN + (x - 1)] +
        2 * luma[(y + 1) * sampleN + x] +
        luma[(y + 1) * sampleN + (x + 1)];

      const mag = Math.sqrt(gx * gx + gy * gy);
      const r = imgData[off];
      const g = imgData[off + 1];
      const b = imgData[off + 2];
      const px = pad + (x / sampleN) * span;
      const py = pad + (y / sampleN) * span;

      // Blend real photo color slightly toward warm champagne/rose-gold hologram starlight
      const lumNorm = luma[idx] / 255;
      const hr = Math.min(255, Math.round(r * 0.72 + 255 * 0.28));
      const hg = Math.min(255, Math.round(g * 0.64 + (165 + lumNorm * 65) * 0.36));
      const hb = Math.min(255, Math.round(b * 0.62 + (182 + lumNorm * 30) * 0.38));

      if (mag > 42 && (x + y) % 2 === 0) {
        edgePool.push({ x: px, y: py, r: hr, g: hg, b: hb, mag });
      }
      if ((x % 2 === 0 && y % 2 === 0) && (lumNorm > 0.14 || radial < 0.78)) {
        fillPool.push({ x: px, y: py, r: hr, g: hg, b: hb, weight: 0.3 + lumNorm * 0.7 });
      }
    }
  }

  // Sort edges strongest-first so silhouette/eyes/smiles take priority
  edgePool.sort((a, b) => b.mag - a.mag);
  const maxEdges = isMobile ? 1800 : 2800;
  const maxFills = isMobile ? 3400 : 5600;
  const selectedEdges = edgePool.slice(0, maxEdges);

  // Shuffle fill pool gently and keep brightest/richest up to maxFills
  for (let i = fillPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = fillPool[i];
    fillPool[i] = fillPool[j];
    fillPool[j] = tmp;
  }
  const selectedFills = fillPool.slice(0, maxFills);

  const stars: StarParticle[] = [];
  const center = logicalSize * 0.5;

  const pushStar = (
    tx: number,
    ty: number,
    r: number,
    g: number,
    b: number,
    isEdge: boolean,
  ) => {
    const ang = Math.random() * Math.PI * 2;
    // Keep starting positions inside circular aperture so zero square clipping occurs
    const dist = logicalSize * (0.28 + Math.random() * 0.2);
    const sx = center + Math.cos(ang) * dist;
    const sy = center + Math.sin(ang) * dist;
    // Edge contour stars gather FIRST (0.5s -> 3.8s); face/detail stars follow (2.0s -> 6.8s)
    const startTime = isEdge
      ? 0.04 + Math.random() * 0.24
      : 0.18 + Math.random() * 0.38;
    const duration = isEdge
      ? 0.22 + Math.random() * 0.16
      : 0.22 + Math.random() * 0.18;

    stars.push({
      tx,
      ty,
      sx,
      sy,
      swirlAngle: (Math.random() - 0.5) * 1.45,
      swirlDist: 18 + Math.random() * 72,
      startTime,
      duration,
      r,
      g,
      b,
      size: isEdge ? 1.15 + Math.random() * 1.1 : 1.05 + Math.random() * 1.15,
      isEdge,
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.8 + Math.random() * 2.8,
    });
  };

  for (const e of selectedEdges) {
    // Give silhouette stars a warmer golden-pink sparkle rim
    pushStar(
      e.x,
      e.y,
      Math.min(255, e.r + 24),
      Math.min(255, e.g + 16),
      Math.min(255, e.b + 8),
      true,
    );
  }
  for (const f of selectedFills) {
    pushStar(f.x, f.y, f.r, f.g, f.b, false);
  }

  // Orbiting serene outer halo stardust
  const haloCount = isMobile ? 54 : 88;
  const haloColors = ['#ffd166', '#fff0b8', '#ffb3c6', '#ff5c8a', '#ff8fab'];
  const halo: HaloDust[] = Array.from({ length: haloCount }, (_, i) => ({
    angle: (Math.PI * 2 * i) / haloCount + Math.random() * 0.2,
    radius: logicalSize * (0.42 + Math.random() * 0.085),
    speed: (Math.random() > 0.5 ? 1 : -1) * (0.08 + Math.random() * 0.14),
    size: 0.9 + Math.random() * 1.9,
    color: haloColors[i % haloColors.length],
    phase: Math.random() * Math.PI * 2,
  }));

  return { stars, featheredCanvas, halo };
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

export function HologramScene({ photo, backdropRef, onRevealStarted }: HologramSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0.5, y: 0.5, active: false });
  const [visible, setVisible] = useState(false);
  const [bloomActive, setBloomActive] = useState(false);
  const [captionShown, setCaptionShown] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    onRevealStarted();
    romanticAudio.setMood('hologram');
    romanticAudio.playHologramSwell();
    return () => window.cancelAnimationFrame(raf);
  }, [onRevealStarted]);

  useEffect(() => {
    if (!photo) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isMobile = window.innerWidth < 640;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = canvas.getBoundingClientRect();
    const logicalSize = Math.max(Math.round(rect.width || Math.min(window.innerWidth * 0.9, 440)), 260);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(logicalSize * dpr);
    canvas.height = Math.floor(logicalSize * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { stars, featheredCanvas, halo } = buildPortraitAssets(photo, logicalSize, isMobile);

    // Master animation timeline in seconds (eternal after ~11s!)
    const TOTAL_ASSEMBLY_SEC = 10.2;
    let startTs = 0;
    let rafId = 0;
    let firedBloom = false;
    let firedCaption = false;
    let firedCompleteAudio = false;

    const render = (ts: number) => {
      if (!startTs) startTs = ts;
      const elapsedSec = reduced ? TOTAL_ASSEMBLY_SEC + 1 : (ts - startTs) / 1000;
      const timeline = Math.min(elapsedSec / TOTAL_ASSEMBLY_SEC, 1);

      ctx.clearRect(0, 0, logicalSize, logicalSize);

      // Subtle rose-gold radial backdrop nebula behind forming stars
      const nebulaAlpha = easeOutCubic(Math.min(elapsedSec / 4.5, 1)) * 0.36;
      if (nebulaAlpha > 0.01) {
        const ng = ctx.createRadialGradient(
          logicalSize * 0.5,
          logicalSize * 0.5,
          logicalSize * 0.08,
          logicalSize * 0.5,
          logicalSize * 0.5,
          logicalSize * 0.49,
        );
        ng.addColorStop(0, `rgba(255, 209, 102, ${nebulaAlpha * 0.52})`);
        ng.addColorStop(0.55, `rgba(255, 92, 138, ${nebulaAlpha * 0.45})`);
        ng.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = ng;
        ctx.fillRect(0, 0, logicalSize, logicalSize);
      }

      // Trigger Bloom & Final Caption on cue (once!)
      if (!firedBloom && elapsedSec >= 7.6) {
        firedBloom = true;
        setBloomActive(true);
        backdropRef.current?.burstStars(32, 0.5, 0.44);
      }
      if (!firedCaption && elapsedSec >= 8.3) {
        firedCaption = true;
        setCaptionShown(true);
      }
      if (!firedCompleteAudio && elapsedSec >= 8.6) {
        firedCompleteAudio = true;
        romanticAudio.playHologramComplete();
      }

      // Stage 4: Blend crisp real portrait photo smoothly AFTER stars construct the contours & faces!
      // Starts softly at ~4.8s, reaches unmistakable razor clarity by ~8.8s, stays FOREVER at 0.94
      const photoReveal = easeInOutQuart(Math.max(0, Math.min((elapsedSec - 4.8) / 4.0, 1)));
      if (photoReveal > 0.005) {
        ctx.save();
        ctx.globalAlpha = photoReveal * 0.95;
        ctx.drawImage(featheredCanvas, 0, 0, logicalSize, logicalSize);
        ctx.restore();
      }

      // Stage 1-3: Render swirling stars assembling into exact portrait contours & features
      // As the real photo becomes crystal clear, interior stars calm into a delicate shimmering veil
      // so the faces stay ultra-clear and unmistakable!
      const starCalmFactor = 1 - Math.max(0, Math.min((elapsedSec - 7.8) / 3.4, 1)) * 0.72;
      const pulseRipple = elapsedSec > 7.6 && elapsedSec < 10.6
        ? Math.sin(((elapsedSec - 7.6) / 3.0) * Math.PI) * 0.25
        : 0;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      for (let i = 0; i < stars.length; i++) {
        const p = stars[i];
        const localT = (timeline - p.startTime) / p.duration;
        if (localT <= 0) {
          // Faint deep-space pre-awakening twinkle
          const wake = Math.min(elapsedSec / 1.4, 1);
          if (wake > 0.05 && i % 6 === 0) {
            const tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(elapsedSec * p.twinkleSpeed + p.twinklePhase));
            ctx.fillStyle = `rgba(255, 224, 190, ${(tw * wake * 0.38).toFixed(3)})`;
            ctx.fillRect(p.sx, p.sy, 1.5, 1.5);
          }
          continue;
        }

        const clamped = Math.min(localT, 1);
        const eased = easeOutCubic(clamped);

        // Spiral swirl inward that relaxes precisely onto target portrait pixel
        const inv = 1 - eased;
        const angle = p.swirlAngle * inv;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const dx = p.sx - p.tx;
        const dy = p.sy - p.ty;
        let x = p.tx + (dx * cosA - dy * sinA) * inv;
        let y = p.ty + (dx * sinA + dy * cosA) * inv;

        // Subtle serene breathing shimmer after locked in place
        if (clamped >= 1 && !reduced) {
          const drift = Math.sin(elapsedSec * 0.9 + p.twinklePhase) * 0.65;
          x += drift * (p.isEdge ? 0.5 : 0.25);
          y += Math.cos(elapsedSec * 0.7 + p.twinklePhase) * 0.55;
        }

        const twinkle = 0.55 + 0.45 * Math.sin(elapsedSec * p.twinkleSpeed + p.twinklePhase);
        const baseAlpha = clamped < 1
          ? (0.35 + eased * 0.65)
          : (p.isEdge ? 0.85 : 0.72) * (starCalmFactor + pulseRipple);
        const alpha = Math.max(0, Math.min(1, baseAlpha * twinkle));
        if (alpha < 0.03) continue;

        const drawSize = p.size * (clamped < 1 ? 1 + inv * 0.85 : 1);
        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha.toFixed(3)})`;

        if (drawSize > 1.75) {
          ctx.beginPath();
          ctx.arc(x, y, drawSize * 0.56, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
        }
      }

      // Soft Hologram Scan-Line sweeping gently upward inside circular aperture (2.6s -> 7.8s)
      if (elapsedSec > 2.6 && elapsedSec < 7.8) {
        const scanT = (elapsedSec - 2.6) / 5.2;
        const scanY = logicalSize * (0.91 - scanT * 0.82);
        const scanFade = Math.sin(scanT * Math.PI);
        ctx.save();
        ctx.beginPath();
        ctx.arc(logicalSize * 0.5, logicalSize * 0.49, logicalSize * 0.45, 0, Math.PI * 2);
        ctx.clip();

        const sGrad = ctx.createLinearGradient(0, scanY - 26, 0, scanY + 26);
        sGrad.addColorStop(0, 'rgba(255, 209, 102, 0)');
        sGrad.addColorStop(0.5, `rgba(255, 224, 178, ${(scanFade * 0.46).toFixed(3)})`);
        sGrad.addColorStop(1, 'rgba(255, 92, 138, 0)');
        ctx.fillStyle = sGrad;
        ctx.fillRect(0, scanY - 26, logicalSize, 52);

        // Bright feathered center glint traveling along the beam
        const beamGlow = ctx.createRadialGradient(
          logicalSize * 0.5,
          scanY,
          2,
          logicalSize * 0.5,
          scanY,
          logicalSize * 0.36,
        );
        beamGlow.addColorStop(0, `rgba(255, 244, 214, ${(scanFade * 0.38).toFixed(3)})`);
        beamGlow.addColorStop(1, 'rgba(255, 209, 102, 0)');
        ctx.fillStyle = beamGlow;
        ctx.fillRect(0, scanY - 20, logicalSize, 40);
        ctx.restore();
      }

      // Expanding delicate completion bloom ring
      if (elapsedSec > 7.4 && elapsedSec < 10.4) {
        const rt = (elapsedSec - 7.4) / 3.0;
        const ringRad = logicalSize * (0.28 + easeOutCubic(rt) * 0.23);
        ctx.strokeStyle = `rgba(255, 224, 160, ${((1 - rt) * 0.65).toFixed(3)})`;
        ctx.lineWidth = 2.5 * (1 - rt * 0.6);
        ctx.beginPath();
        ctx.arc(logicalSize * 0.5, logicalSize * 0.49, ringRad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Eternal delicate outer halo ring of twinkling stars surrounding the portrait
      const haloIntro = easeOutCubic(Math.max(0, Math.min((elapsedSec - 3.8) / 3.8, 1)));
      if (haloIntro > 0.02) {
        const cx = logicalSize * 0.5;
        const cy = logicalSize * 0.49;
        const pActive = pointerRef.current.active;
        const px = pointerRef.current.x * logicalSize;
        const py = pointerRef.current.y * logicalSize;

        for (const h of halo) {
          const ang = h.angle + (reduced ? 0 : elapsedSec * h.speed);
          let rx = cx + Math.cos(ang) * h.radius;
          let ry = cy + Math.sin(ang) * h.radius;

          if (pActive) {
            const ddx = rx - px;
            const ddy = ry - py;
            const d = Math.hypot(ddx, ddy);
            if (d < 90 && d > 1) {
              const push = (1 - d / 90) * 14;
              rx += (ddx / d) * push;
              ry += (ddy / d) * push;
            }
          }

          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(elapsedSec * 2.2 + h.phase));
          ctx.globalAlpha = haloIntro * tw * 0.82;
          ctx.fillStyle = h.color;
          ctx.beginPath();
          ctx.arc(rx, ry, h.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();

      // Delicate rose-gold luminous halo border frame
      if (elapsedSec > 6.5) {
        const borderAlpha = Math.min((elapsedSec - 6.5) / 2.6, 1) * 0.28;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 209, 102, ${borderAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(logicalSize * 0.5, logicalSize * 0.49, logicalSize * 0.435, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Loop forever so the hologram stays gently alive & luminous eternally!
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [photo, backdropRef]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
      active: true,
    };
  };

  return (
    <section
      className={`hologram-stage ${visible ? 'is-visible' : ''}`}
      aria-label="المشهد النهائي"
    >
      <div className="hologram-canvas-wrap">
        <div className={`hologram-outer-aura ${bloomActive ? 'is-bloom' : ''}`} aria-hidden="true" />
        {photo ? (
          <canvas
            ref={canvasRef}
            className="hologram-canvas"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => {
              pointerRef.current.active = false;
            }}
            aria-label="صورتنا سوا بالنجوم والهولوجرام"
          />
        ) : (
          <p className="hologram-error">{CONTENT.password.photoLoadError}</p>
        )}
      </div>

      <p className={`hologram-caption glow-gold-pink ${captionShown ? 'is-shown' : ''}`}>
        {CONTENT.finale.caption}
      </p>
    </section>
  );
}
