"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { PenLine } from "lucide-react";

const SESSION_KEY = "kia-hero-pen-written";
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
/** Snappy typing: ~45ms per letter, line 1 done in roughly 1.2s. */
const CHAR_MS = 45;

/**
 * Hero headline typed letter-by-letter right-to-left (mockup option ۱),
 * pen following the caret as each letter lands, underline drawn under
 * the keyword at the end, second line fading in after. SSR/first paint
 * shows the finished text (never a late/blank hero); the typing only
 * enhances after mount, once per session (refresh replays), and
 * reduced-motion keeps it finished instantly. The invisible remainder
 * reserves the full width/height, so nothing shifts while typing.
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
    const navigation = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    try {
      if (navigation?.type !== "reload" && sessionStorage.getItem(SESSION_KEY))
        return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Storage unavailable: just play.
    }
    setTyped(0);
    setPlaying(true);
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      setTyped(count);
      if (count >= letters.length) {
        window.clearInterval(timer);
        setPlaying(false);
      }
    }, CHAR_MS);
    return () => window.clearInterval(timer);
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
                className="absolute -top-[0.9em] right-0 size-6 -rotate-[18deg]"
                strokeWidth={2}
              />
            </span>
          )}
          <span className="invisible">{rest}</span>
        </span>
        <span
          aria-hidden="true"
          className="mx-auto mt-2 block max-w-xl text-base leading-relaxed font-bold text-muted-foreground transition-opacity duration-500 sm:text-lg"
          style={{ opacity: done ? 1 : 0 }}
        >
          {line2}
        </span>
      </h1>
    </div>
  );
}
