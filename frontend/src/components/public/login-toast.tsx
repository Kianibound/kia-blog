"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { invalidateViewerContext } from "./viewer-context";

const ROLE_LABELS = {
  ADMIN: "ادمین",
  AUTHOR: "نویسنده",
  USER: "کاربر عادی",
} as const;

type LoginRole = keyof typeof ROLE_LABELS;

/**
 * Handles the login/logout landing markers (?loggedIn=1 / ?loggedOut=1
 * / ?logout=error) wherever the reader lands — logout now stays on
 * the current page instead of going to /login. The markers reset the
 * shared viewer context (server-action redirects are client-side
 * navigations, so module state would otherwise keep the previous
 * session) and are then stripped from the URL, so a later login or
 * logout landing with the same marker is handled again instead of
 * being swallowed by the once-only guard.
 */
export function LoginToast() {
  const params = useSearchParams();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const handledFor = useRef<string | null>(null);
  useEffect(() => {
    const landing =
      params.get("loggedIn") === "1"
        ? "loggedIn"
        : params.get("loggedOut") === "1"
          ? "loggedOut"
          : params.get("logout") === "error"
            ? "logoutError"
            : null;
    if (!landing) {
      handledFor.current = null;
      return;
    }
    const key = `${pathname}?${params.toString()}`;
    if (handledFor.current === key) return;
    handledFor.current = key;
    invalidateViewerContext(true);
    // Drop router-cache entries rendered for the previous viewer so
    // back/forward or tab navigation never shows the old account's
    // shell; the current route re-renders for the new session.
    router.refresh();
    if (landing === "loggedIn") {
      const roleParam = params.get("role");
      const role: LoginRole =
        roleParam === "ADMIN" || roleParam === "AUTHOR" ? roleParam : "USER";
      toast(`خوش برگشتی! به‌عنوان ${ROLE_LABELS[role]} وارد شدی.`);
    } else if (landing === "loggedOut") {
      toast("از حسابت خارج شدی.");
    } else {
      toast("خروج از حساب انجام نشد؛ دوباره تلاش کن.");
    }
    const cleaned = new URLSearchParams(params.toString());
    cleaned.delete("loggedIn");
    cleaned.delete("loggedOut");
    cleaned.delete("logout");
    cleaned.delete("role");
    const query = cleaned.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [params, pathname, router]);
  return null;
}
