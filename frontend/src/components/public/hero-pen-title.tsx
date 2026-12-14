"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { PenLine } from "lucide-react";

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
/** Calm handwriting pace: ~100ms per letter, the 25-letter line lands
 *  in about 2.5s — slow enough to actually watch it being written. */
const CHAR_MS = 100;
/** Brief settle after mount/fonts so the first letters are seen, not
 *  typed away behind hydration or a font swap. */
const START_DELAY_MS = 300;
/** Never wait on fonts forever: typing starts by this deadline. */
const FONT_WAIT_MS = 700;

/**
 * Hero headline typed letter-by-letter right-to-left, pen following
 * the caret as each letter lands, underline drawn under the keyword
 * at the end, second line fading in after. SSR/no-JS shows the
 * finished text (readable without JavaScript); on mount the layout
 * effect resets to zero before the browser paints the hydrated tree,
 * then typing starts once fonts are ready (capped wait) on every
 * visit — no session gate, so it is reliably visible instead of
 * sometimes already finished. Reduced-motion keeps it finished
 * instantly. The invisible remainder reserves the full width/height,
 * so nothing shifts while typing.
 */
export function HeroPenTitle({
  line1,
  line2,
  keyword = "همیشه",
}: {
  line1: string;
  line2: string;
  keyword?: string;
}) {
  const letters = Array.from(line1);
  const [typed, setTyped] = useState(letters.length);
  const [playing, setPlaying] = useState(false);
  const done = typed >= letters.length;

  useIsoLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Reset before paint: the finished SSR text never flashes, then
    // re-types from the first letter.
    setTyped(0);
    let cancelled = false;
    let interval: number | undefined;
    let delay: number | undefined;
    const start = () => {
      if (cancelled) return;
      delay = window.setTimeout(() => {
        if (cancelled) return;
        setPlaying(true);
        let count = 0;
        interval = window.setInterval(() => {
          count += 1;
          setTyped(count);
          if (count >= letters.length) {
            window.clearInterval(interval);
            setPlaying(false);
          }
        }, CHAR_MS);
      }, START_DELAY_MS);
    };
    const fontsReady =
      document.fonts?.ready ?? Promise.resolve();
    void Promise.race([
      fontsReady,
      new Promise((resolve) => window.setTimeout(resolve, FONT_WAIT_MS)),
    ]).then(start);
    return () => {
      cancelled = true;
      if (delay !== undefined) window.clearTimeout(delay);
      if (interval !== undefined) window.clearInterval(interval);
    };
    // letters is derived from the static line1 prop.
  }, []);

  const visible = letters.slice(0, typed).join("");
  const rest = letters.slice(typed).join("");
  const at = line1.indexOf(keyword);
  const keywordTyped = done || (at >= 0 && typed >= at + keyword.length);

  const renderVisible = () => {
    if (at < 0 || typed <= at) return visible;
    const before = line1.slice(0, at);
    const kwVisible = visible.slice(at, at + keyword.length);
    const after = visible.slice(at + keyword.length);
    return (
      <>
        {before}
        <span
          className={`nb-underline text-brand ${keywordTyped ? "nb-underline-done" : ""}`}
        >
          {kwVisible}
        </span>
        {after}
      </>
    );
  };

  return (
    <div className="relative">
      <h1
        id="welcome-heading"
        aria-label={`${line1} ${line2}`}
        className="nb-hero-title relative leading-snug font-black"
      >
        <span aria-hidden="true" className="relative block pb-[0.24em] whitespace-nowrap">
          {renderVisible()}
          {playing && (
            <span className="pointer-events-none relative inline-block w-0 align-baseline text-brand">
              <PenLine
                className="absolute -top-[0.9em] right-0 size-7 -rotate-[18deg]"
                strokeWidth={2}
              />
            </span>
          )}
          <span className="invisible">{rest}</span>
        </span>
        <span
          aria-hidden="true"
          className="mt-5 block max-w-2xl text-lg leading-relaxed font-bold text-muted-foreground transition-opacity duration-500 sm:mt-6 sm:text-xl"
          style={{ opacity: done ? 1 : 0 }}
        >
          {line2}
        </span>
      </h1>
    </div>
  );
}
