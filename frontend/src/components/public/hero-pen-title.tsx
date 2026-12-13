"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PenLine, RotateCcw } from "lucide-react";

/**
 * Hero headline written by an animated pen, right-to-left, in Vazirmatn.
 * The full headline is always in the aria-label; the visual reveal never
 * blocks reading, and reduced-motion shows the finished headline at once.
 */
export function HeroPenTitle({ line1, line2 }: { line1: string; line2: string }) {
  const [progress, setProgress] = useState(1); // 0..1 across both lines
  const [playing, setPlaying] = useState(false);
  const frame = useRef<number | null>(null);

  const play = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress(1);
      setPlaying(false);
      return;
    }
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    setPlaying(true);
    const started = performance.now();
    const duration = 1900;
    const tick = (now: number) => {
      const value = Math.min(1, (now - started) / duration);
      setProgress(value);
      if (value < 1) {
        frame.current = requestAnimationFrame(tick);
      } else {
        setPlaying(false);
        frame.current = null;
      }
    };
    setProgress(0);
    frame.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    const start = requestAnimationFrame(() => play());
    return () => {
      cancelAnimationFrame(start);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [play]);

  // Line 1 writes during the first 55%, line 2 during the rest.
  const lineProgress = (index: number) =>
    index === 0
      ? Math.min(1, progress / 0.55)
      : Math.max(0, Math.min(1, (progress - 0.55) / 0.45));
  const activeLine = progress < 0.55 ? 0 : 1;
  const activeProgress = lineProgress(activeLine);
  const done = progress >= 1;

  const renderLine = (text: string, index: number) => {
    const value = lineProgress(index);
    // Reveal from the right (RTL writing direction): clip the left side away.
    const clip = `inset(0 0 0 ${(1 - value) * 100}%)`;
    const keyword = "بک‌اند";
    const at = text.indexOf(keyword);
    return (
      <span className="relative block" aria-hidden="true">
        <span className="block pb-[0.24em]" style={{ clipPath: clip }}>
          {at >= 0 ? (
            <>
              {text.slice(0, at)}
              <span className={`nb-underline text-brand ${done ? "nb-underline-done" : ""}`}>
                {keyword}
              </span>
              {text.slice(at + keyword.length)}
            </>
          ) : (
            text
          )}
        </span>
      </span>
    );
  };

  return (
    <div className="relative">
      <h1
        id="welcome-heading"
        aria-label={`${line1} ${line2}`}
        className="relative text-3xl leading-snug font-black sm:text-4xl"
      >
        {renderLine(line1, 0)}
        {renderLine(line2, 1)}
        {playing && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute z-10 text-brand"
            style={{
              // Pen nib follows the writing edge, right to left, line by line.
              insetInlineStart: `${activeProgress * 92}%`,
              top: activeLine === 0 ? "0.55em" : "calc(1.375em + 0.24em + 0.55em)",
              transform: "translate(30%, -70%) rotate(-18deg)",
            }}
          >
            <PenLine className="size-6" strokeWidth={2} />
          </span>
        )}
      </h1>
      <button
        type="button"
        onClick={play}
        aria-label="نوشتن دوباره‌ی تیتر"
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <RotateCcw aria-hidden="true" className="size-[18px]" strokeWidth={2} />
        نوشتن دوباره
      </button>
    </div>
  );
}
