import { useEffect, useState } from 'react';
import { CONTENT } from '../../config/content';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface ComedySceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onBlackout: (active: boolean) => void;
  onComplete: () => void;
}

type BeatId = 'kiss' | 'just' | 'wait' | 'together' | 'take' | 'blackout';

export function ComedyScene({ backdropRef, onBlackout, onComplete }: ComedySceneProps) {
  const [beat, setBeat] = useState<BeatId>('kiss');
  const [visible, setVisible] = useState(false);
  const [dotCount, setDotCount] = useState(0);

  useEffect(() => {
    const timers: number[] = [];
    const raf = window.requestAnimationFrame(() => setVisible(true));

    // Beat 1: "عاوز بوسة بقى 🙂🌝" (lingers warmly!)
    romanticAudio.setMood('romantic');
    romanticAudio.playHeartbeat();
    backdropRef.current?.burstHearts(18, 0.5, 0.54);
    timers.push(window.setTimeout(() => romanticAudio.playHeartbeat(), 1900));

    // Exit Beat 1 -> Beat 2: "بس كده 🙂" (appears simply, leaves fairly quickly)
    timers.push(
      window.setTimeout(() => setVisible(false), 3400),
    );
    timers.push(
      window.setTimeout(() => {
        setBeat('just');
        setVisible(true);
        romanticAudio.playTextSparkle(0.95);
      }, 3950),
    );

    // Exit Beat 2 -> Beat 3: "ولا أقولك" (comedic visual contrast + cheeky pop!)
    timers.push(
      window.setTimeout(() => setVisible(false), 5350),
    );
    timers.push(
      window.setTimeout(() => {
        setBeat('wait');
        setVisible(true);
        romanticAudio.setMood('comic');
        romanticAudio.playComicPop();
        backdropRef.current?.burstStars(18, 0.5, 0.5);
      }, 5680),
    );

    // Exit Beat 3 -> Beat 4: "دا حتى الهدية مش هتحلى غير بوجودنا سوا يابنت يا دودو 😁"
    timers.push(
      window.setTimeout(() => setVisible(false), 7480),
    );
    timers.push(
      window.setTimeout(() => {
        setBeat('together');
        setVisible(true);
        romanticAudio.setMood('romantic');
        romanticAudio.playTextSparkle(1.12);
        backdropRef.current?.burstHearts(26, 0.5, 0.56);
      }, 8050),
    );
    timers.push(
      window.setTimeout(() => {
        backdropRef.current?.burstHearts(16, 0.3, 0.62);
        backdropRef.current?.burstHearts(16, 0.7, 0.62);
      }, 9400),
    );

    // Exit Beat 4 -> Beat 5: "خد دي ...." (playful suspense dot-by-dot)
    timers.push(
      window.setTimeout(() => setVisible(false), 11850),
    );
    timers.push(
      window.setTimeout(() => {
        setBeat('take');
        setVisible(true);
        setDotCount(0);
        romanticAudio.playTextSparkle(1.0);
      }, 12450),
    );

    // Reveal the 4 dots playfully one by one
    [1, 2, 3, 4].forEach((d) => {
      timers.push(
        window.setTimeout(() => {
          setDotCount(d);
          romanticAudio.playTextSparkle(0.95 + d * 0.08);
        }, 12850 + d * 340),
      );
    });

    // Fade to pure black blackout pause before the Starfield Hologram Finale!
    timers.push(
      window.setTimeout(() => {
        setVisible(false);
        romanticAudio.setMood('blackout');
        onBlackout(true);
      }, 14850),
    );

    timers.push(
      window.setTimeout(() => {
        setBeat('blackout');
        onComplete();
      }, 15850),
    );

    return () => {
      window.cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [backdropRef, onBlackout, onComplete]);

  return (
    <section
      className={`scene-layer ${visible ? 'is-visible' : 'is-exiting'}`}
      aria-live="polite"
    >
      {beat === 'kiss' && (
        <div className="comedy-beat is-heartbeat">
          <div className="love-aura" aria-hidden="true" />
          <p className="beat-kiss glow-gold-pink">{CONTENT.comedy.kiss}</p>
        </div>
      )}

      {beat === 'just' && (
        <div className="comedy-beat">
          <p className="beat-just">{CONTENT.comedy.justThat}</p>
        </div>
      )}

      {beat === 'wait' && (
        <div className="comedy-beat">
          <div className="beat-comic-box">
            <span className="comic-spark s1" aria-hidden="true" />
            <span className="comic-spark s2" aria-hidden="true" />
            <span className="comic-spark s3" aria-hidden="true" />
            <span className="comic-spark s4" aria-hidden="true" />
            <p className="beat-comic-text">{CONTENT.comedy.orWait}</p>
          </div>
        </div>
      )}

      {beat === 'together' && (
        <div className="comedy-beat">
          <div className="greeting-lantern-glow" aria-hidden="true" />
          <p className="beat-together glow-gold-pink">{CONTENT.comedy.together}</p>
        </div>
      )}

      {beat === 'take' && (
        <div className="comedy-beat">
          <p className="beat-take">
            خد دي{' '}
            <span aria-hidden="true">
              {'.'.repeat(dotCount)}
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
