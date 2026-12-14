"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { messages } from "@/i18n/messages/fa";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const transitionTimer = useRef<number | null>(null);
  // The server cannot know browser preferences. Reserve the same control until hydration.
  const mounted = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  // Enable the rotate/scale transition only after the hydrated icon has
  // painted in its resolved state, so it never spins on hydration.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const light = mounted && resolvedTheme === "light";
  const label = light ? messages.public.activateDarkMode : messages.public.activateLightMode;

  return (
    <span className="group relative inline-flex">
      <Button
        variant="outline"
        size="md"
        className="relative w-11 overflow-hidden px-0 motion-reduce:transition-none"
        disabled={!mounted}
        aria-label={label}
        onClick={() => {
          const next = light ? "dark" : "light";
          // Scoped ~300ms color crossfade for the theme flip only.
          const root = document.documentElement;
          root.classList.add("theme-transition");
          if (transitionTimer.current !== null)
            window.clearTimeout(transitionTimer.current);
          transitionTimer.current = window.setTimeout(
            () => root.classList.remove("theme-transition"),
            320,
          );
          setTheme(next);
          toast(
            next === "dark"
              ? messages.public.themeDarkToast
              : messages.public.themeLightToast,
          );
        }}
      >
        {/* Sun/moon rotate-scale crossfade; reduced motion snaps. */}
        <span aria-hidden="true" className="relative block size-[18px]">
          <Sun
            className={`nb-theme-icon ${ready ? "nb-theme-icon-ready " : ""}absolute inset-0 ${light ? "rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100"}`}
          />
          <Moon
            className={`nb-theme-icon ${ready ? "nb-theme-icon-ready " : ""}absolute inset-0 ${light ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0"}`}
          />
        </span>
      </Button>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute end-0 top-full z-30 mt-2 w-max rounded-control bg-foreground px-2 py-1 text-xs text-background opacity-0 shadow transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none"
      >
        {label}
      </span>
    </span>
  );
}
