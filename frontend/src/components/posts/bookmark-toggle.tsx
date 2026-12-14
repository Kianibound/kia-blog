"use client";
import { useRef, useState } from "react";
import type { BookmarkWriteResult } from "@/lib/posts-contract";
import {
  BookmarkRibbonVisual,
  useBookmarkRibbonPhase,
} from "./bookmark-ribbon";

/** Legacy saved-list ribbon: the same shared icon-first ribbon as the
 *  card ribbon (no ribbon before the click; on save it wraps the card
 *  edge and slides in elastically behind the icon), sitting in
 *  PostCard's reserved slot so it covers no text. Optimistic like the
 *  production button, with rollback on failure. */
export function BookmarkToggle({ initialSaved, action, onChange }: { initialSaved: boolean; action: (saved: boolean) => Promise<BookmarkWriteResult>; onChange?: (saved: boolean) => void }) {
  const [saved, setSaved] = useState(initialSaved);
  const [state, setState] = useState<"idle" | "pending" | "success" | "error" | "uncertain">("idle");
  const locked = useRef(false);
  const busy = state === "pending";
  const ribbonPhase = useBookmarkRibbonPhase(saved);
  const message = busy ? "در حال ثبت ذخیره‌سازی…" : state === "success" ? saved ? "مقاله ذخیره شد." : "مقاله از ذخیره‌شده‌ها حذف شد." : state === "error" ? "انجام عملیات ممکن نشد. دوباره تلاش کنید." : state === "uncertain" ? "نتیجهٔ عملیات مشخص نیست. پیش از تلاش دوباره، صفحه را بارگذاری کنید." : "";
  return <div className="relative" aria-busy={busy}>
    <button type="button" className="nb-bookmark-btn nb-bookmark-btn-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed" aria-label={saved ? "حذف از ذخیره‌شده‌ها" : "ذخیره مقاله"} aria-pressed={saved} disabled={busy || state === "uncertain"} onClick={async (event) => {
      event.stopPropagation();
      if (locked.current || state === "uncertain") return;
      locked.current = true; setState("pending");
      const previous = saved;
      const next = !saved;
      setSaved(next);
      try {
        const result = await action(next);
        if (result === "saved") { setState("success"); onChange?.(next); }
        else { setSaved(previous); setState(result); }
      } catch { setSaved(previous); setState("uncertain"); }
      finally { locked.current = false; }
    }}>
      <BookmarkRibbonVisual saved={saved} phase={ribbonPhase} busy={busy} size="card" saveTip="ذخیره در بوکمارک‌ها" unsaveTip="حذف از بوکمارک‌ها" />
    </button>
    <p role={message ? state === "error" || state === "uncertain" ? "alert" : "status" : undefined} aria-live="polite" aria-atomic="true" className={state === "error" || state === "uncertain" ? "absolute end-0 top-full z-10 mt-2 w-56 rounded-surface border border-border bg-card p-3 text-sm shadow" : "sr-only"}>{message}</p>
  </div>;
}
