"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PenLine } from "lucide-react";

const SESSION_KEY = "kia-hero-pen-written";
/** Layout effect on the client (pre-paint), plain effect during SSR. */
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
const DURATION_MS = 1400;
/** Small breath between the two lines, as a share of the whole run. */
const LINE_GAP = 0.06;

/** Slight ease-in-out: mostly steady handwriting, softened at the ends. */
function handEase(value: number) {
  const cubic =
    value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
  return 0.35 * value + 0.65 * cubic;
}

/**
 * Hero headline written by an animated pen, right-to-left, in Vazirmatn.
 * The pen follows the measured width of each line, so it always sits at
 * the actual writing point. It plays once on mount/refresh — a
 * client-side return in the same session shows the finished headline —
 * and reduced-motion shows it finished at once. The full headline is
 * always in the aria-label; the visual reveal never blocks reading.
 */
export function HeroPenTitle({
  line1,
  line2,
  keyword = "دفتر",
}: {
  line1: string;
  line2: string;
  keyword?: string;
}) {
  // SSR/first paint shows the finished title (never a blank hero while
  // hydration is pending); the pen animation only enhances it after
  // mount, and reduced-motion keeps it finished instantly.
  const [progress, setProgress] = useState(1); // 0..1 across both lines
  const [playing, setPlaying] = useState(false);
  const [widths, setWidths] = useState<[number, number]>([0, 0]);
  const [offsets, setOffsets] = useState<[number, number]>([0, 0]);
  const [headingWidth, setHeadingWidth] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lineRefs = useRef<(HTMLSpanElement | null)[]>([null, null]);
  const frame = useRef<number | null>(null);

  // Measure the real rendered width of each line (font, viewport and
  // wrapping all change it) so the pen tracks the writing point.
  useEffect(() => {
    const measure = () => {
      setHeadingWidth(headingRef.current?.offsetWidth ?? 0);
      setWidths([
        lineRefs.current[0]?.offsetWidth ?? 0,
        lineRefs.current[1]?.offsetWidth ?? 0,
      ]);
      setOffsets([
        lineRefs.current[0]?.offsetLeft ?? 0,
        lineRefs.current[1]?.offsetLeft ?? 0,
      ]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (headingRef.current) observer.observe(headingRef.current);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => observer.disconnect();
  }, [line1, line2]);

  useIsoLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress(1);
      return;
    }
    const navigation = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    const refreshed = navigation?.type === "reload";
    try {
      if (!refreshed && sessionStorage.getItem(SESSION_KEY)) {
        setProgress(1);
        return;
      }
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Storage unavailable: just play the animation.
    }

    const startFrame = requestAnimationFrame(() => {
      setPlaying(true);
      setProgress(0);
      const started = performance.now();
      const tick = (now: number) => {
        const value = Math.min(1, (now - started) / DURATION_MS);
        setProgress(value);
        if (value < 1) {
          frame.current = requestAnimationFrame(tick);
        } else {
          setPlaying(false);
          frame.current = null;
        }
      };
      frame.current = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(startFrame);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, []);

  // Each line's share of the run follows its measured width, so the
  // pen moves at a steady writing speed across both lines.
  const totalWidth = widths[0] + widths[1];
  const line1Share =
    totalWidth > 0 ? (1 - LINE_GAP) * (widths[0] / totalWidth) : 0.45;
  const lineProgress = (index: number) => {
    const raw =
      index === 0
        ? progress / line1Share
        : (progress - line1Share - LINE_GAP) / (1 - line1Share - LINE_GAP);
    return handEase(Math.max(0, Math.min(1, raw)));
  };
  const activeLine = progress < line1Share + LINE_GAP ? 0 : 1;
  const activeProgress = lineProgress(activeLine);
  const done = progress >= 1;

  const renderLine = (text: string, index: number) => {
    const value = lineProgress(index);
    // Reveal from the right (RTL writing direction): clip the left side away.
    const clip = `inset(0 0 0 ${(1 - value) * 100}%)`;
    const at = text.indexOf(keyword);
    // The underline draws once the keyword itself has been written.
    const keywordWritten =
      done || value >= (at + keyword.length) / Math.max(1, text.length);
    return (
      <span className="nb-hero-line relative block" aria-hidden="true">
        <span
          ref={(node) => {
            lineRefs.current[index] = node;
          }}
          className="nb-hero-line-text inline-block pb-[0.24em] whitespace-nowrap"
          style={{ clipPath: clip }}
        >
          {at >= 0 ? (
            <>
              {text.slice(0, at)}
              <span
                className={`nb-underline text-brand ${keywordWritten ? "nb-underline-done" : ""}`}
              >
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

  // Pen nib at the writing point: the line is right-aligned, so the
  // revealed text ends `revealed` px left of the line's right edge.
  const lineWidth = widths[activeLine];
  const penLeft =
    headingWidth > 0 && lineWidth > 0
      ? offsets[activeLine] + lineWidth * (1 - activeProgress)
      : null;

  return (
    <div className="relative">
      <noscript>
        <style>{`.nb-hero-line-text{clip-path:none!important}`}</style>
      </noscript>
      <h1
        ref={headingRef}
        id="welcome-heading"
        aria-label={`${line1} ${line2}`}
        className="nb-hero-title relative leading-snug font-black"
      >
        {renderLine(line1, 0)}
        {renderLine(line2, 1)}
        {playing && penLeft !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute z-10 text-brand"
            style={{
              left: `${penLeft}px`,
              top:
                activeLine === 0
                  ? "0.55em"
                  : "calc(1.375em + 0.24em + 0.55em)",
              transform: "translate(-30%, -70%) rotate(-18deg)",
            }}
          >
            <PenLine className="size-6" strokeWidth={2} />
          </span>
        )}
      </h1>
    </div>
  );
}
