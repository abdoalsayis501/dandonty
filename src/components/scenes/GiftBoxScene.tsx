import { useEffect, useRef, useState } from 'react';
import { CONTENT } from '../../config/content';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface GiftBoxSceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onOpened: () => void;
}

type OpenStage = 'idle' | 'untie' | 'ribbon' | 'lid' | 'exit';

export function GiftBoxScene({ backdropRef, onOpened }: GiftBoxSceneProps) {
  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<OpenStage>('idle');
  const openingRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => {
      window.cancelAnimationFrame(raf);
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleOpen = () => {
    if (openingRef.current) return;
    openingRef.current = true;

    // Crucial mobile autoplay gesture: unlock + play gift SFX + start continuous music!
    romanticAudio.unlock();
    romanticAudio.playGiftOpen();
    romanticAudio.startMusic();

    // Continuous 4-step physical gift opening choreography
    setStage('untie');

    timersRef.current.push(
      window.setTimeout(() => {
        setStage('ribbon');
      }, 420),
    );

    timersRef.current.push(
      window.setTimeout(() => {
        setStage('lid');
        backdropRef.current?.burstGiftExplosion();
      }, 780),
    );

    timersRef.current.push(
      window.setTimeout(() => {
        backdropRef.current?.burstHearts(20, 0.5, 0.42);
      }, 1250),
    );

    timersRef.current.push(
      window.setTimeout(() => {
        setStage('exit');
      }, 2250),
    );

    timersRef.current.push(
      window.setTimeout(() => {
        onOpened();
      }, 2880),
    );
  };

  const stageClasses = [
    'gift-stage',
    stage !== 'idle' ? 'is-opening' : '',
    stage === 'ribbon' || stage === 'lid' || stage === 'exit' ? 'is-ribbon-off' : '',
    stage === 'lid' || stage === 'exit' ? 'is-lid-open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={`scene-layer ${visible && stage !== 'exit' ? 'is-visible' : ''} ${stage === 'exit' ? 'is-exiting' : ''}`}
      aria-label="صندوق الهدية"
    >
      <div className={stageClasses}>
        <div className="gift-halo" aria-hidden="true" />

        <button
          type="button"
          className="gift-button"
          onClick={handleOpen}
          aria-label="اضغطي لفتح صندوق الهدية"
        >
          <div className="gift-shadow" aria-hidden="true" />

          <div className="gift-float">
            {/* Volumetric golden-pink light beams erupting from open box */}
            <div className="gift-light-burst" aria-hidden="true" />
            <div className="gift-inner-glow" aria-hidden="true" />

            {/* Independent Satin Bow SVG */}
            <div className="gift-bow" aria-hidden="true">
              <svg viewBox="0 0 220 96" fill="none">
                <defs>
                  <linearGradient id="goldLoopL" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fff4c4" />
                    <stop offset="45%" stopColor="#ffd166" />
                    <stop offset="100%" stopColor="#c48112" />
                  </linearGradient>
                  <linearGradient id="goldLoopR" x1="1" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fff4c4" />
                    <stop offset="45%" stopColor="#ffd166" />
                    <stop offset="100%" stopColor="#c48112" />
                  </linearGradient>
                  <linearGradient id="goldTail" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffd166" />
                    <stop offset="100%" stopColor="#b07010" />
                  </linearGradient>
                </defs>

                {/* Ribbon Tails */}
                <path
                  className="bow-tail-left"
                  d="M104 54 C80 62, 52 74, 24 88 L42 90 L38 72 C62 64, 86 58, 108 56 Z"
                  fill="url(#goldTail)"
                />
                <path
                  className="bow-tail-right"
                  d="M116 54 C140 62, 168 74, 196 88 L178 90 L182 72 C158 64, 134 58, 112 56 Z"
                  fill="url(#goldTail)"
                />

                {/* Left Bow Loop */}
                <path
                  className="bow-loop-left"
                  d="M108 50 C88 12, 18 4, 24 44 C28 68, 82 60, 108 54 Z"
                  fill="url(#goldLoopL)"
                  stroke="#fff2bc"
                  strokeWidth="1.5"
                />
                <path
                  className="bow-loop-left"
                  d="M94 48 C74 28, 42 26, 42 42 C42 52, 74 52, 94 48 Z"
                  fill="#b87610"
                  opacity="0.38"
                />

                {/* Right Bow Loop */}
                <path
                  className="bow-loop-right"
                  d="M112 50 C132 12, 202 4, 196 44 C192 68, 138 60, 112 54 Z"
                  fill="url(#goldLoopR)"
                  stroke="#fff2bc"
                  strokeWidth="1.5"
                />
                <path
                  className="bow-loop-right"
                  d="M126 48 C146 28, 178 26, 178 42 C178 52, 146 52, 126 48 Z"
                  fill="#b87610"
                  opacity="0.38"
                />

                {/* Center Silk Knot */}
                <rect
                  className="bow-knot"
                  x="94"
                  y="36"
                  width="32"
                  height="28"
                  rx="11"
                  fill="url(#goldLoopL)"
                  stroke="#fff6d6"
                  strokeWidth="1.5"
                />
              </svg>
            </div>

            {/* Volumetric Box Lid */}
            <div className="gift-lid" aria-hidden="true">
              <div className="gift-lid-ribbon" />
            </div>

            {/* Volumetric Box Body */}
            <div className="gift-body" aria-hidden="true">
              <div className="gift-ribbon-v" />
              <div className="gift-ribbon-h" />
              <div className="gift-seal">♥</div>
            </div>
          </div>
        </button>

        <span className="gift-hint" aria-hidden={stage !== 'idle'}>
          {CONTENT.gift.hint}
        </span>
      </div>
    </section>
  );
}
