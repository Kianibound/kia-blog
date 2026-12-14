"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { messages } from "@/i18n/messages/fa";

/** Appears after a short scroll — not only at the very end. */
const SHOW_AFTER_PX = 600;

/**
 * Notebook bookmark tab fixed at the viewport edge, outside the
 * paper sheet, so it is reachable anywhere on a long article.
 */
export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > SHOW_AFTER_PX);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      className={`nb-back-to-top${visible ? " nb-back-to-top-visible" : ""} focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring`}
      aria-label={messages.public.backToTop}
      aria-hidden={!visible}
      tabIndex={visible ? undefined : -1}
      onClick={scrollToTop}
    >
      <ArrowUp aria-hidden="true" className="size-7" strokeWidth={2.5} />
    </button>
  );
}
