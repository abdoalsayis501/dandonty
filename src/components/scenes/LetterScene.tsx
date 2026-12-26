import { useEffect, useMemo, useRef, useState } from 'react';
import { CONTENT } from '../../config/content';
import { splitPreservingArabicShaping } from '../../utils/arabicReveal';
import { romanticAudio } from '../../audio/romanticAudio';
import type { AmbientBackdropHandle } from '../AmbientBackdrop';

interface LetterSceneProps {
  backdropRef: React.RefObject<AmbientBackdropHandle | null>;
  onComplete: () => void;
}

interface WordEntry {
  paraIdx: number;
  lineIdx: number;
  wordIdx: number;
  text: string;
  globalIdx: number;
  startMs: number;
  durMs: number;
}

export function LetterScene({ backdropRef, onComplete }: LetterSceneProps) {
  const [visible, setVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(-1);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  // Precompute word-by-word RTL light-drawing timeline (never truncates!)
  const { words, totalDurationMs } = useMemo(() => {
    const list: WordEntry[] = [];
    let cursorMs = 350;
    let globalIdx = 0;

    CONTENT.letterParagraphs.forEach((lines, paraIdx) => {
      if (paraIdx > 0) cursorMs += 580; // Warm breath between paragraphs
      lines.forEach((line, lineIdx) => {
        const tokens = splitPreservingArabicShaping(line);
        tokens.forEach((tok, wordIdx) => {
          const charLen = [...tok].length;
          // Slightly slower for longer words so every letter emerges gracefully
          const durMs = Math.min(Math.max(165 + charLen * 24, 210), 420);
          list.push({
            paraIdx,
            lineIdx,
            wordIdx,
            text: tok,
            globalIdx,
            startMs: cursorMs,
            durMs,
          });
          cursorMs += Math.max(durMs - 45, 165);
          globalIdx += 1;
        });
        cursorMs += 190; // gentle pause at line break
      });
    });

    return { words: list, totalDurationMs: cursorMs };
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    romanticAudio.setMood('letter');
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setCurrentIdx(words.length);
      const exitT = window.setTimeout(() => {
        setExiting(true);
        window.setTimeout(onComplete, 450);
      }, 6500);
      return () => window.clearTimeout(exitT);
    }

    const timers: number[] = [];

    words.forEach((w) => {
      const id = window.setTimeout(() => {
        setCurrentIdx(w.globalIdx);

        // Occasional delicate sparkle chime & gentle dust
        if (w.globalIdx % 7 === 0) {
          romanticAudio.playTextSparkle(0.92 + Math.random() * 0.2);
        }

        // Smoothly keep the glowing active word comfortably visible on short mobile screens
        const el = wordRefs.current[w.globalIdx];
        const container = shellRef.current;
        if (el && container) {
          const cRect = container.getBoundingClientRect();
          const eRect = el.getBoundingClientRect();
          const relativeBottom = eRect.bottom - cRect.top;
          if (relativeBottom > container.clientHeight * 0.72) {
            container.scrollTo({
              top: container.scrollTop + (relativeBottom - container.clientHeight * 0.58),
              behavior: 'smooth',
            });
          }
        }
      }, w.startMs);
      timers.push(id);
    });

    // Mark very last word as permanently done glowing + celebrate softly
    const doneT = window.setTimeout(() => {
      setCurrentIdx(words.length);
      backdropRef.current?.burstHearts(14, 0.5, 0.65);
    }, totalDurationMs + 280);
    timers.push(doneT);

    // Hold generously after the entire letter completes so she reads every word comfortably
    const exitT = window.setTimeout(() => {
      setExiting(true);
      window.setTimeout(onComplete, 720);
    }, totalDurationMs + 5000);
    timers.push(exitT);

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [words, totalDurationMs, backdropRef, onComplete]);

  // Helper to lookup word entry
  const wordByKey = useMemo(() => {
    const map = new Map<string, WordEntry>();
    for (const w of words) {
      map.set(`${w.paraIdx}-${w.lineIdx}-${w.wordIdx}`, w);
    }
    return map;
  }, [words]);

  return (
    <section
      className={`scene-layer ${visible && !exiting ? 'is-visible' : ''} ${exiting ? 'is-exiting' : ''}`}
      aria-label="رسالة شخصية"
    >
      <div ref={shellRef} className="letter-shell">
        {CONTENT.letterParagraphs.map((lines, paraIdx) => (
          <div key={paraIdx} className="letter-paragraph">
            {lines.map((line, lineIdx) => {
              const tokens = splitPreservingArabicShaping(line);
              return (
                <p key={lineIdx} className="letter-line" dir="rtl">
                  {tokens.map((tok, wordIdx) => {
                    const entry = wordByKey.get(`${paraIdx}-${lineIdx}-${wordIdx}`)!;
                    const isDrawing = currentIdx === entry.globalIdx;
                    const isDone = currentIdx > entry.globalIdx;
                    return (
                      <span
                        key={wordIdx}
                        ref={(node) => {
                          wordRefs.current[entry.globalIdx] = node;
                        }}
                        className={`letter-word ${isDrawing ? 'is-drawing' : ''} ${isDone ? 'is-done' : ''}`}
                        style={{ '--draw-dur': `${entry.durMs}ms` } as React.CSSProperties}
                      >
                        {tok}
                      </span>
                    );
                  })}
                </p>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
