"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { invalidateViewerContext } from "./viewer-context";

const ROLE_LABELS = {
  ADMIN: "ادمین",
  AUTHOR: "نویسنده",
  USER: "کاربر عادی",
} as const;

type LoginRole = keyof typeof ROLE_LABELS;

/**
 * Shows the login-success toast once when landing with ?loggedIn=1.
 * The login/logout landings also reset the shared viewer context: the
 * server-action redirect is a client-side navigation, so the previous
 * session's account/bookmarks would otherwise linger in module state.
 */
export function LoginToast() {
  const params = useSearchParams();
  const router = useRouter();
  const shown = useRef(false);
  const resetFor = useRef<string | null>(null);
  useEffect(() => {
    const landing =
      params.get("loggedIn") === "1"
        ? "loggedIn"
        : params.get("loggedOut") === "1"
          ? "loggedOut"
          : null;
    if (landing && resetFor.current !== landing) {
      resetFor.current = landing;
      invalidateViewerContext(true);
      // Drop router-cache entries rendered for the previous viewer so
      // back/forward or tab navigation never shows the old account's
      // shell; the current route re-renders for the new session.
      router.refresh();
    }
    if (params.get("loggedIn") === "1" && !shown.current) {
      shown.current = true;
      const roleParam = params.get("role");
      const role: LoginRole =
        roleParam === "ADMIN" || roleParam === "AUTHOR" ? roleParam : "USER";
      toast(`خوش برگشتی! به‌عنوان ${ROLE_LABELS[role]} وارد شدی.`);
    }
  }, [params, router]);
  return null;
}
