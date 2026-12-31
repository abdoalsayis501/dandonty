import { useCallback, useEffect, useRef, useState } from 'react';
import { CONTENT, type SceneId } from './config/content';
import { decryptBookCover } from './utils/dateCrypto';
import { AmbientBackdrop, type AmbientBackdropHandle } from './components/AmbientBackdrop';
import { PasswordScene } from './components/scenes/PasswordScene';
import { TeaserScene } from './components/scenes/TeaserScene';
import { GiftBoxScene } from './components/scenes/GiftBoxScene';
import { GreetingsScene } from './components/scenes/GreetingsScene';
import { LetterScene } from './components/scenes/LetterScene';
import { ComedyScene } from './components/scenes/ComedyScene';
import { MemoryBookScene } from './components/scenes/MemoryBookScene';
import { SpecialMemoryScene } from './components/scenes/SpecialMemoryScene';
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
  const [cryptoKey, setCryptoKey] = useState<CryptoKey | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  const coverUrlRef = useRef<string | null>(null);
  const videoBlobUrlRef = useRef<string | null>(null);
  const videoPreloadStartedRef = useRef(false);
  const backdropRef = useRef<AmbientBackdropHandle | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
      if (videoBlobUrlRef.current) URL.revokeObjectURL(videoBlobUrlRef.current);
    };
  }, []);

  const preloadVideoAsBlob = useCallback(() => {
    if (videoPreloadStartedRef.current) return;
    videoPreloadStartedRef.current = true;
    void fetch(CONTENT.specialMemory.videoSrc, { cache: 'default' })
      .then((res) => {
        if (!res.ok) throw new Error(`Video preload failed: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const blob = new Blob([buf], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        if (videoBlobUrlRef.current) URL.revokeObjectURL(videoBlobUrlRef.current);
        videoBlobUrlRef.current = url;
        setVideoBlobUrl(url);
      })
      .catch(() => {
        // SpecialMemoryScene will retry / gracefully fall back if needed
        videoPreloadStartedRef.current = false;
      });
  }, []);

  const handleUnlocked = useCallback(
    (decodedPhoto: ImageBitmap | HTMLImageElement, url: string, key: CryptoKey) => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = url;
      setPhoto(decodedPhoto);
      setCryptoKey(key);
      setScene('teaser');

      // Preload & decode the «أجمل الذكريات» book cover well ahead of the book scene
      void decryptBookCover(key)
        .then((cUrl) => {
          if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
          coverUrlRef.current = cUrl;
          setCoverUrl(cUrl);
        })
        .catch(() => {});
    },
    [],
  );

  const handleTeaserComplete = useCallback(() => setScene('gift'), []);
  const handleGiftOpened = useCallback(() => setScene('greetings'), []);
  const handleGreetingsComplete = useCallback(() => setScene('letter'), []);
  const handleLetterComplete = useCallback(() => setScene('comedy'), []);
  const handleComedyComplete = useCallback(() => {
    // Move directly from the pure-black pause into the «أجمل الذكريات» Book scene
    // and start preloading the entire couple video into RAM as a Blob URL!
    setScene('book');
    preloadVideoAsBlob();
    window.setTimeout(() => setBlackout(false), 180);
  }, [preloadVideoAsBlob]);
  const handleBookComplete = useCallback(() => {
    // Book retracted beam, smoothly closed, and faded quietly -> begin Special Memory sequence!
    setBlackout(false);
    setScene('special');
    // Free cover image URL once book scene is finished
    if (coverUrlRef.current) {
      URL.revokeObjectURL(coverUrlRef.current);
      coverUrlRef.current = null;
      setCoverUrl(null);
    }
  }, []);
  const handleSpecialComplete = useCallback(() => {
    // Free video Blob URL now that SpecialMemoryScene has finished completely
    if (videoBlobUrlRef.current) {
      URL.revokeObjectURL(videoBlobUrlRef.current);
      videoBlobUrlRef.current = null;
      setVideoBlobUrl(null);
    }
    // Finished «وأجمل صورة في السنة» fade-to-black -> launch Starfield Hologram Finale immediately!
    setBlackout(true);
    setScene('hologram');
  }, []);
  const handleHologramRevealStarted = useCallback(() => {
    window.setTimeout(() => setBlackout(false), 120);
  }, []);

  const ambientIntensity =
    scene === 'book'
      ? 0
      : scene === 'special'
        ? 0.55
        : scene === 'hologram'
          ? 0.35
          : scene === 'letter'
            ? 0.68
            : 1;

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

      {scene === 'book' && (
        <MemoryBookScene
          coverUrl={coverUrl}
          cryptoKey={cryptoKey}
          onComplete={handleBookComplete}
        />
      )}

      {scene === 'special' && (
        <SpecialMemoryScene
          videoBlobUrl={videoBlobUrl}
          backdropRef={backdropRef}
          onBlackout={setBlackout}
          onComplete={handleSpecialComplete}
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
