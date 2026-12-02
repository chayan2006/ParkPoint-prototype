"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { THEME_KEY } from "@/lib/theme-script";

export type ThemeChoice = "light" | "dark" | "system";
const KEY = THEME_KEY;


function apply(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const el = document.documentElement;
  el.classList.toggle("dark", dark);
  el.style.colorScheme = dark ? "dark" : "light";
  return dark ? "dark" : "light";
}

interface ThemeState {
  theme: ThemeChoice;
  resolvedTheme: "light" | "dark";
  setTheme: (t: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeState>({ theme: "system", resolvedTheme: "light", setTheme: () => {} });
export const useTheme = () => useContext(ThemeContext);

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    mq.removeEventListener("change", cb);
    window.removeEventListener("storage", cb);
  };
};
function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* storage blocked */
  }
  return "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The <head> script already applied the saved theme before paint; this keeps
  // React in sync with it (server snapshot = "system").
  const theme = useSyncExternalStore(subscribe, readChoice, () => "system" as ThemeChoice);
  const resolvedTheme = useSyncExternalStore(
    subscribe,
    () => (theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light"),
    () => "light" as const,
  );

  useEffect(() => {
    apply(theme);
  }, [theme, resolvedTheme]);

  const setTheme = useCallback((t: ThemeChoice) => {
    try {
      localStorage.setItem(KEY, t);
    } catch {
      /* storage blocked */
    }
    apply(t);
    listeners.forEach((l) => l());
  }, []);

  return <ThemeContext value={{ theme, resolvedTheme, setTheme }}>{children}</ThemeContext>;
}
