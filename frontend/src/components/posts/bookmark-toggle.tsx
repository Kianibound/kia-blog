"use client";
import { useRef, useState } from "react";
import { Bookmark } from "lucide-react";
import type { BookmarkWriteResult } from "@/lib/posts-contract";

/** Legacy saved-list ribbon: same icon-first ribbon as the card ribbon
 *  (emerald strip slides in from the card edge when saved, fold past
 *  the edge), sitting in PostCard's reserved slot so it covers no text. */
export function BookmarkToggle({ initialSaved, action, onChange }: { initialSaved: boolean; action: (saved: boolean) => Promise<BookmarkWriteResult>; onChange?: (saved: boolean) => void }) {
  const [saved, setSaved] = useState(initialSaved);
  const [state, setState] = useState<"idle" | "pending" | "success" | "error" | "uncertain">("idle");
  const locked = useRef(false);
  const busy = state === "pending";
  const message = busy ? "در حال ثبت ذخیره‌سازی…" : state === "success" ? saved ? "مقاله ذخیره شد." : "مقاله از ذخیره‌شده‌ها حذف شد." : state === "error" ? "انجام عملیات ممکن نشد. دوباره تلاش کنید." : state === "uncertain" ? "نتیجهٔ عملیات مشخص نیست. پیش از تلاش دوباره، صفحه را بارگذاری کنید." : "";
  return <div className="relative" aria-busy={busy}>
    <button type="button" className="nb-bookmark-btn nb-bookmark-btn-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60" aria-label={saved ? "حذف از ذخیره‌شده‌ها" : "ذخیره مقاله"} aria-pressed={saved} disabled={busy || state === "uncertain"} onClick={async (event) => {
      event.stopPropagation();
      if (locked.current || state === "uncertain") return;
      locked.current = true; setState("pending");
      const next = !saved;
      try {
        const result = await action(next);
        if (result === "saved") { setSaved(next); setState("success"); onChange?.(next); }
        else setState(result);
      } catch { setState("uncertain"); }
      finally { locked.current = false; }
    }}>
      <span aria-hidden="true" className="nb-bookmark-clip">
        <span aria-hidden="true" className={`nb-bookmark-strip${saved ? " nb-bookmark-strip-saved" : ""}`}>
          <span aria-hidden="true" className="nb-bookmark-fold" />
        </span>
      </span>
      <Bookmark aria-hidden="true" className={`nb-bookmark-glyph${saved ? " nb-bookmark-glyph-saved" : ""}${busy ? " motion-safe:animate-pulse" : ""}`} fill={saved ? "currentColor" : "none"} strokeWidth={2} />
      <span aria-hidden="true" className="nb-bookmark-tip nb-bookmark-tip-below">{saved ? "حذف از بوکمارک‌ها" : "ذخیره در بوکمارک‌ها"}</span>
    </button>
    <p role={message ? state === "error" || state === "uncertain" ? "alert" : "status" : undefined} aria-live="polite" aria-atomic="true" className={state === "error" || state === "uncertain" ? "absolute end-0 top-full z-10 mt-2 w-56 rounded-surface border border-border bg-card p-3 text-sm shadow" : "sr-only"}>{message}</p>
  </div>;
}
