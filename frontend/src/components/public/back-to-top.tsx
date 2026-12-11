"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { messages } from "@/i18n/messages/fa";

const SHOW_AFTER_PX = 400;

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
    <Button
      variant="outline"
      size="icon"
      className={
        visible
          ? "nb-sticky fixed bottom-4 end-4 z-40 min-h-11 min-w-11 border-0 shadow-lg motion-reduce:transition-none"
          : "nb-sticky pointer-events-none fixed bottom-4 end-4 z-40 min-h-11 min-w-11 border-0 opacity-0 shadow-lg motion-reduce:transition-none"
      }
      aria-label={messages.public.backToTop}
      aria-hidden={!visible}
      tabIndex={visible ? undefined : -1}
      onClick={scrollToTop}
    >
      <ArrowUp aria-hidden="true" />
    </Button>
  );
}
