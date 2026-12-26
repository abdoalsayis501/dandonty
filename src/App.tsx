import { useCallback, useEffect, useRef, useState } from 'react';
import type { SceneId } from './config/content';
import { AmbientBackdrop, type AmbientBackdropHandle } from './components/AmbientBackdrop';
import { PasswordScene } from './components/scenes/PasswordScene';
import { TeaserScene } from './components/scenes/TeaserScene';
import { GiftBoxScene } from './components/scenes/GiftBoxScene';
import { GreetingsScene } from './components/scenes/GreetingsScene';
import { LetterScene } from './components/scenes/LetterScene';
import { ComedyScene } from './components/scenes/ComedyScene';
import { HologramScene } from './components/scenes/HologramScene';

/**
 * Root experience orchestrator.
 * By design, ZERO completion state is persisted in localStorage, sessionStorage,
 * cookies, or URL hashes — every visit always begins fresh from the Password Gate.
 */
export default function App() {
  const [scene, setScene] = useState<SceneId>('password');
  const [blackout, setBlackout] = useState(false);
  const [photo, setPhoto] = useState<ImageBitmap | HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const backdropRef = useRef<AmbientBackdropHandle | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const handleUnlocked = useCallback(
    (decodedPhoto: ImageBitmap | HTMLImageElement, url: string) => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = url;
      setPhoto(decodedPhoto);
      setScene('teaser');
    },
    [],
  );

  const handleTeaserComplete = useCallback(() => setScene('gift'), []);
  const handleGiftOpened = useCallback(() => setScene('greetings'), []);
  const handleGreetingsComplete = useCallback(() => setScene('letter'), []);
  const handleLetterComplete = useCallback(() => setScene('comedy'), []);
  const handleComedyComplete = useCallback(() => setScene('hologram'), []);
  const handleHologramRevealStarted = useCallback(() => {
    // Lift blackout gently as stars begin to awaken inside the void
    window.setTimeout(() => setBlackout(false), 120);
  }, []);

  const ambientIntensity =
    scene === 'hologram' ? 0.35 : scene === 'letter' ? 0.68 : 1;

  return (
    <main className="app-stage">
      <AmbientBackdrop ref={backdropRef} intensity={ambientIntensity} />
      <div className="stage-vignette" aria-hidden="true" />
      <div className={`blackout-veil ${blackout ? 'is-active' : ''}`} aria-hidden="true" />

      {scene === 'password' && (
        <PasswordScene backdropRef={backdropRef} onUnlocked={handleUnlocked} />
      )}

      {scene === 'teaser' && (
        <TeaserScene backdropRef={backdropRef} onComplete={handleTeaserComplete} />
      )}

      {scene === 'gift' && (
        <GiftBoxScene backdropRef={backdropRef} onOpened={handleGiftOpened} />
      )}

      {scene === 'greetings' && (
        <GreetingsScene backdropRef={backdropRef} onComplete={handleGreetingsComplete} />
      )}

      {scene === 'letter' && (
        <LetterScene backdropRef={backdropRef} onComplete={handleLetterComplete} />
      )}

      {scene === 'comedy' && (
        <ComedyScene
          backdropRef={backdropRef}
          onBlackout={setBlackout}
          onComplete={handleComedyComplete}
        />
      )}

      {scene === 'hologram' && (
        <HologramScene
          photo={photo}
          backdropRef={backdropRef}
          onRevealStarted={handleHologramRevealStarted}
        />
      )}
    </main>
  );
}
