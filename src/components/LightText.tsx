import { useEffect, useRef, useState } from 'react';

interface LightTextProps {
  text: string;
  durationMs?: number;
  delayMs?: number;
  dir?: 'rtl' | 'ltr';
  className?: string;
  onComplete?: () => void;
}

/**
 * Renders connected Arabic (RTL) or calligraphic English (LTR) text as if
 * drawn by a glowing beam of light — WITHOUT breaking Arabic cursive ligatures.
 */
export function LightText({
  text,
  durationMs = 2200,
  delayMs = 0,
  dir = 'rtl',
  className = '',
  onComplete,
}: LightTextProps) {
  const [pct, setPct] = useState(0);
  const [active, setActive] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setPct(100);
      setActive(false);
      const doneT = window.setTimeout(() => onCompleteRef.current?.(), Math.min(durationMs * 0.4, 500));
      return () => window.clearTimeout(doneT);
    }

    let rafId = 0;
    let startT = 0;
    let completed = false;

    const timer = window.setTimeout(() => {
      setActive(true);
      const step = (now: number) => {
        if (!startT) startT = now;
        const raw = Math.min((now - startT) / durationMs, 1);
        // Smooth gentle ease so the light pen accelerates slightly then settles softly
        const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
        setPct(eased * 100);
        if (raw < 1) {
          rafId = window.requestAnimationFrame(step);
        } else if (!completed) {
          completed = true;
          setActive(false);
          onCompleteRef.current?.();
        }
      };
      rafId = window.requestAnimationFrame(step);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(rafId);
    };
  }, [text, durationMs, delayMs]);

  const isLtr = dir === 'ltr';
  const showSheen = active && pct > 2 && pct < 98;

  return (
    <span
      className="light-write-wrap"
      style={
        {
          '--reveal-pct': `${pct.toFixed(2)}%`,
          '--sheen-opacity': showSheen ? '1' : '0',
        } as React.CSSProperties
      }
    >
      <span className={`light-write-text ${isLtr ? 'is-ltr' : ''} ${className}`} dir={dir}>
        {text}
      </span>
      <span className={`light-write-sheen ${isLtr ? 'is-ltr' : ''}`} aria-hidden="true" />
    </span>
  );
}
