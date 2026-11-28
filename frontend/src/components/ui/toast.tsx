"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const TOAST_DURATION_MS = 2600;

type ToastListener = (message: string) => void;

const listeners = new Set<ToastListener>();
let latestMessage: string | null = null;

/**
 * Show a short feedback message (for example after saving or deleting).
 * One message at a time: a new call replaces the current message and
 * restarts the auto-dismiss timer. Safe to call before <Toaster /> mounts;
 * the message is shown once it mounts.
 */
export function toast(message: string): void {
  latestMessage = message;
  listeners.forEach((listener) => listener(message));
}

export function Toaster() {
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const show = (next: string) => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      setMessage(next);
      timerRef.current = setTimeout(() => {
        setMessage(null);
        timerRef.current = null;
      }, TOAST_DURATION_MS);
    };
    listeners.add(show);
    if (latestMessage !== null) show(latestMessage);
    return () => {
      listeners.delete(show);
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div
      aria-hidden={message === null}
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      <p
        role="status"
        className={cn(
          "max-w-full rounded-lg bg-foreground px-5 py-3 text-center text-sm font-bold text-background shadow-overlay transition-opacity duration-200",
          message === null
            ? "translate-y-2 opacity-0"
            : "translate-y-0 opacity-100",
        )}
      >
        {message ?? ""}
      </p>
    </div>
  );
}
