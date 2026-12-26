import { useCallback, useEffect, useState } from 'react';
import { CONTENT } from '../../config/content';
import { LightText } from '../LightText';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface GreetingsSceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onComplete: () => void;
}

type GreetSub = 'first' | 'second' | 'third' | 'exit';

export function GreetingsScene({ backdropRef, onComplete }: GreetingsSceneProps) {
  const [visible, setVisible] = useState(false);
  const [sub, setSub] = useState<GreetSub>('first');
  const [fadingSub, setFadingSub] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    romanticAudio.setMood('fireworks');
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Synchronized Rainbow Fireworks during Scene 3.1
  useEffect(() => {
    if (sub !== 'first') return;
    const launches: Array<[number, number, number]> = [
      [150, 0.22, 0.26],
      [620, 0.78, 0.24],
      [1200, 0.5, 0.19],
      [1950, 0.28, 0.3],
      [2550, 0.72, 0.28],
      [3300, 0.48, 0.22],
    ];
    const timers = launches.map(([delay, x, y]) =>
      window.setTimeout(() => {
        backdropRef.current?.launchFirework(x, y);
      }, delay),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [sub, backdropRef]);

  const handleFirstDone = useCallback(() => {
    window.setTimeout(() => {
      setFadingSub(true);
      window.setTimeout(() => {
        setFadingSub(false);
        setSub('second');
        romanticAudio.setMood('romantic');
        romanticAudio.playTextSparkle(1.05);
        backdropRef.current?.launchFirework(0.32, 0.25);
        backdropRef.current?.burstHearts(16, 0.5, 0.58);
      }, 620);
    }, 1850);
  }, [backdropRef]);

  // Sub-scene 3.2 timer (after entrance settles)
  useEffect(() => {
    if (sub !== 'second') return;
    const echo = window.setTimeout(() => backdropRef.current?.launchFirework(0.68, 0.26), 1100);
    const fadeT = window.setTimeout(() => setFadingSub(true), 3150);
    const nextT = window.setTimeout(() => {
      setFadingSub(false);
      setSub('third');
      romanticAudio.playHeartbeat();
      backdropRef.current?.burstStars(24, 0.5, 0.5);
    }, 3780);
    return () => {
      window.clearTimeout(echo);
      window.clearTimeout(fadeT);
      window.clearTimeout(nextT);
    };
  }, [sub, backdropRef]);

  const [thirdDone, setThirdDone] = useState(false);

  const handleThirdDone = useCallback(() => {
    setThirdDone(true);
  }, []);

  useEffect(() => {
    if (!thirdDone) return;
    romanticAudio.playHeartbeat();
    const hb2 = window.setTimeout(() => romanticAudio.playHeartbeat(), 1900);
    let innerT = 0;
    const exitT = window.setTimeout(() => {
      setSub('exit');
      innerT = window.setTimeout(onComplete, 700);
    }, 2850);
    return () => {
      window.clearTimeout(hb2);
      window.clearTimeout(exitT);
      window.clearTimeout(innerT);
    };
  }, [thirdDone, onComplete]);

  return (
    <section
      className={`scene-layer ${visible && sub !== 'exit' ? 'is-visible' : ''} ${sub === 'exit' ? 'is-exiting' : ''}`}
      aria-live="polite"
    >
      <div
        style={{
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
          opacity: fadingSub ? 0 : 1,
          transform: fadingSub ? 'scale(0.96) translateY(-10px)' : 'scale(1) translateY(0)',
          transition: 'opacity 0.6s ease, transform 0.6s ease',
        }}
      >
        {sub === 'first' && (
          <LightText
            text={CONTENT.greetings.first}
            durationMs={2300}
            className="greeting-heading glow-gold-pink"
            onComplete={handleFirstDone}
          />
        )}

        {sub === 'second' && (
          <>
            <div className="greeting-lantern-glow" aria-hidden="true" />
            <p className="greeting-second glow-gold">{CONTENT.greetings.second}</p>
          </>
        )}

        {(sub === 'third' || sub === 'exit') && (
          <div className="is-heartbeat">
            <div className="love-aura" aria-hidden="true" />
            <LightText
              text={CONTENT.greetings.third}
              dir="ltr"
              durationMs={1900}
              className="greeting-english"
              onComplete={handleThirdDone}
            />
          </div>
        )}
      </div>
    </section>
  );
}
