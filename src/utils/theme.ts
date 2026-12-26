import type { ThemeMode } from "@/types/settings";

export type ResolvedTheme = "light" | "dark";

/**
 * Résout le thème effectif (`light` ou `dark`) en tenant compte de la préférence système.
 */
export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

/**
 * Écoute les changements de thème du système d'exploitation lorsque le mode `system` est actif.
 */
export function subscribeSystemTheme(callback: (theme: ResolvedTheme) => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const listener = (event: MediaQueryListEvent): void => {
    callback(event.matches ? "dark" : "light");
  };
  mediaQuery.addEventListener("change", listener);
  return () => mediaQuery.removeEventListener("change", listener);
}

