import { useEffect, useState, type FormEvent } from 'react';
import { CONTENT } from '../../config/content';
import { prefetchEncryptedMoment, verifyAndDecryptMoment } from '../../utils/dateCrypto';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface PasswordSceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onUnlocked: (photo: ImageBitmap | HTMLImageElement, objectUrl: string, cryptoKey: CryptoKey) => void;
}

type GatePhase = 'form' | 'right' | 'love' | 'exit';

export function PasswordScene({ backdropRef, onUnlocked }: PasswordSceneProps) {
  const [dateValue, setDateValue] = useState('');
  const [checking, setChecking] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [showWrong, setShowWrong] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [phase, setPhase] = useState<GatePhase>('form');
  const [rightFading, setRightFading] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setMounted(true));
    // Prefetch encrypted photo bundle so unlocking feels instant
    void prefetchEncryptedMoment().catch(() => {});
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (checking || phase !== 'form') return;

    // Unlock audio engine synchronously inside the user gesture
    romanticAudio.unlock();

    if (!dateValue.trim()) {
      setShowWrong(true);
      setShowHint(true);
      setLoadError(false);
      setShakeKey((k) => k + 1);
      romanticAudio.playWrongDate();
      return;
    }

    setChecking(true);
    setLoadError(false);

    const res = await verifyAndDecryptMoment(dateValue);
    setChecking(false);

    if (!res.ok) {
      if (res.reason === 'load_error') {
        setLoadError(true);
        setShowWrong(false);
        setShowHint(false);
      } else {
        setShowWrong(true);
        setShowHint(false);
        setShakeKey((k) => k + 1);
        romanticAudio.playWrongDate();
        // Reveal hint gracefully just after the message appears
        window.setTimeout(() => setShowHint(true), 420);
      }
      return;
    }

    // Success!
    setShowWrong(false);
    setShowHint(false);
    romanticAudio.playUnlockSuccess();
    backdropRef.current?.burstHearts(24, 0.5, 0.54);
    backdropRef.current?.burstStars(22, 0.5, 0.46);
    setPhase('right');

    // Step 0a -> hold -> gentle fade out
    window.setTimeout(() => setRightFading(true), 2100);

    // Step 0b -> "بحبك يا دودو"
    window.setTimeout(() => {
      setPhase('love');
      romanticAudio.playTextSparkle(1.1);
      backdropRef.current?.burstHearts(30, 0.5, 0.52);
    }, 2850);

    // Exit smoothly -> advance to Teaser Scene
    window.setTimeout(() => setPhase('exit'), 5350);
    window.setTimeout(() => onUnlocked(res.photoBitmap, res.objectUrl, res.cryptoKey), 6050);
  };

  return (
    <section
      className={`scene-layer ${mounted && phase !== 'exit' ? 'is-visible' : ''} ${phase === 'exit' ? 'is-exiting' : ''}`}
      aria-label="شاشة الدخول"
    >
      {phase === 'form' && (
        <div key={shakeKey} className={`password-card ${shakeKey > 0 && showWrong ? 'is-shaking' : ''}`}>
          <div className="password-emblem" aria-hidden="true">
            ♥️
          </div>
          <h1 className="password-brand gradient-title">{CONTENT.brand}</h1>
          <label htmlFor="meeting-date-input" className="password-label">
            {CONTENT.password.promptLabel}
          </label>
          <form className="password-form" onSubmit={handleSubmit} noValidate>
            <input
              id="meeting-date-input"
              className="password-input"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={CONTENT.password.placeholder}
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
              disabled={checking}
              aria-describedby={showWrong ? 'password-feedback-msg' : undefined}
            />
            <button type="submit" className="password-btn" disabled={checking}>
              {checking ? 'ثانية يا قلبي...' : CONTENT.password.submitLabel}
            </button>
          </form>

          <div id="password-feedback-msg" className="password-feedback" role="status" aria-live="polite">
            {loadError && <p className="wrong-msg">{CONTENT.password.photoLoadError}</p>}
            {showWrong && <p className="wrong-msg">{CONTENT.password.wrongMessage}</p>}
            {showWrong && showHint && <p className="hint-msg">{CONTENT.password.hintMessage}</p>}
          </div>
        </div>
      )}

      {phase === 'right' && (
        <div className="unlock-phase">
          <div className="love-aura" aria-hidden="true" />
          <p
            className="unlock-right-msg glow-pink"
            style={{
              opacity: rightFading ? 0 : 1,
              transform: rightFading ? 'translateY(-14px) scale(0.96)' : 'translateY(0) scale(1)',
            }}
          >
            {CONTENT.password.rightMessage}
          </p>
        </div>
      )}

      {(phase === 'love' || phase === 'exit') && (
        <div className="unlock-phase">
          <div className="love-aura" aria-hidden="true" />
          <h2 className="unlock-love-msg glow-gold-pink is-heartbeat">
            {CONTENT.password.loveMessage}
          </h2>
        </div>
      )}
    </section>
  );
}
