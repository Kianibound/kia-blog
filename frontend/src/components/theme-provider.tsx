"use client";

import type { ReactNode } from "react";
import { ThemeProvider as NextThemeProvider } from "next-themes";
import { themeStorageKey } from "@/lib/theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemeProvider
      attribute="data-theme"
      storageKey={themeStorageKey}
      defaultTheme="system"
      enableSystem
      // No disableTransitionOnChange: ThemeToggle adds a scoped
      // .theme-transition class so colors crossfade ~300ms.
    >
      {children}
    </NextThemeProvider>
  );
}
