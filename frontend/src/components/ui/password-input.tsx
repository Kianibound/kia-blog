"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<
  InputProps,
  "type" | "startAddon" | "endAddon" | "error"
>;

/**
 * Password field with a show/hide eye toggle, shared by the login and
 * register pages and the guest bookmark auth modal so the three forms
 * can never drift apart. The field itself is LTR (passwords are Latin
 * by policy), so the toggle sits at the inline-end edge of the LTR
 * field — the physical right — with padding reserved so typed text
 * never slides under it. The glyph is 18px inside a 44px touch
 * target, notebook-styled like the rest of the form controls.
 */
export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div dir="ltr" className="relative">
      <Input
        {...props}
        type={visible ? "text" : "password"}
        dir="ltr"
        className={cn("pe-12", className)}
      />
      <button
        type="button"
        aria-pressed={visible}
        aria-label={visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
        onClick={() => setVisible((current) => !current)}
        className="absolute end-0 top-1/2 inline-flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {visible ? (
          <EyeOff aria-hidden="true" className="size-[18px]" strokeWidth={2} />
        ) : (
          <Eye aria-hidden="true" className="size-[18px]" strokeWidth={2} />
        )}
      </button>
    </div>
  );
}
