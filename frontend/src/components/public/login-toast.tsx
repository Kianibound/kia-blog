"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "@/components/ui/toast";

const ROLE_LABELS = {
  ADMIN: "ادمین",
  AUTHOR: "نویسنده",
  USER: "کاربر عادی",
} as const;

type LoginRole = keyof typeof ROLE_LABELS;

/** Shows the login-success toast once when landing with ?loggedIn=1. */
export function LoginToast() {
  const params = useSearchParams();
  const shown = useRef(false);
  useEffect(() => {
    if (params.get("loggedIn") === "1" && !shown.current) {
      shown.current = true;
      const roleParam = params.get("role");
      const role: LoginRole =
        roleParam === "ADMIN" || roleParam === "AUTHOR" ? roleParam : "USER";
      toast(`خوش برگشتی! به‌عنوان ${ROLE_LABELS[role]} وارد شدی.`);
    }
  }, [params]);
  return null;
}
