import { useCallback, useEffect, useState } from 'react';
import { CONTENT } from '../../config/content';
import { LightText } from '../LightText';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface TeaserSceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onComplete: () => void;
}

export function TeaserScene({ backdropRef, onComplete }: TeaserSceneProps) {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<'text' | 'count' | 'exit'>('text');
  const [countIndex, setCountIndex] = useState(0);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    romanticAudio.playTextSparkle(0.95);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const handleTextDone = useCallback(() => {
    window.setTimeout(() => {
      setStep('count');
      setCountIndex(0);
    }, 750);
  }, []);

  useEffect(() => {
    if (step !== 'count') return;
    const currentLabel = Number(CONTENT.teaser.countdown[countIndex]);
    romanticAudio.playCountdownTick(currentLabel);
    backdropRef.current?.burstStars(currentLabel === 1 ? 26 : 16, 0.5, 0.5);

    const t = window.setTimeout(() => {
      if (countIndex < CONTENT.teaser.countdown.length - 1) {
        setCountIndex((i) => i + 1);
      } else {
        setStep('exit');
        window.setTimeout(onComplete, 520);
      }
    }, 920);

    return () => window.clearTimeout(t);
  }, [step, countIndex, backdropRef, onComplete]);

  return (
    <section
      className={`scene-layer ${visible && step !== 'exit' ? 'is-visible' : ''} ${step === 'exit' ? 'is-exiting' : ''}`}
      aria-live="polite"
    >
      {step === 'text' && (
        <LightText
          text={CONTENT.teaser.text}
          durationMs={2350}
          className="teaser-text glow-pink"
          onComplete={handleTextDone}
        />
      )}

      {step === 'count' && (
        <div key={countIndex} className="countdown-stage">
          <div className="countdown-ring" aria-hidden="true" />
          <span className="countdown-num">{CONTENT.teaser.countdown[countIndex]}</span>
        </div>
      )}
    </section>
  );
}
