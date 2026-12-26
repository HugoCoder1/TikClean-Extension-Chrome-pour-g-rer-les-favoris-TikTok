import type { FavoriteMediaType } from "@/types/video";

/**
 * Attend un délai donné avec prise en charge propre de l'annulation via `AbortSignal`.
 */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException("Opération interrompue", "AbortError"));
  }
  return new Promise<void>((resolve, reject) => {
    const timerId = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    const onAbort = (): void => {
      window.clearTimeout(timerId);
      cleanup();
      reject(new DOMException("Opération interrompue", "AbortError"));
    };

    const cleanup = (): void => {
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface WaitForConditionOptions {
  timeoutMs: number;
  intervalMs?: number;
  signal?: AbortSignal;
}

/**
 * Interroge périodiquement un prédicat jusqu'à obtenir une valeur truthy ou expirer.
 * Retourne `null` en cas de timeout afin de laisser l'appelant produire une erreur métier claire.
 */
export async function waitForCondition<T>(
  predicate: () => T | null | undefined | false,
  options: WaitForConditionOptions
): Promise<T | null> {
  const { timeoutMs, intervalMs = 100, signal } = options;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    if (signal?.aborted) {
      throw new DOMException("Opération interrompue", "AbortError");
    }
    const result = predicate();
    if (result) {
      return result;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      break;
    }
    await sleep(Math.min(intervalMs, remaining), signal);
  }

  return null;
}

/**
 * Crée une version débouncée d'une fonction avec méthode `cancel` pour nettoyer proprement au démontage.
 */
export function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delayMs: number
): ((...args: TArgs) => void) & { cancel: () => void } {
  let timerId: number | null = null;

  const debounced = (...args: TArgs): void => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
    timerId = window.setTimeout(() => {
      timerId = null;
      fn(...args);
    }, delayMs);
  };

  debounced.cancel = (): void => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  return debounced;
}

export interface ParsedTikTokUrl {
  id: string;
  authorHandle: string;
  mediaType: FavoriteMediaType;
  canonicalUrl: string;
}

/**
 * Extrait l'identifiant stable, l'auteur et le type de média depuis une URL TikTok
 * (`/video/<id>` ou `/photo/<id>`).
 */
export function parseTikTokVideoUrl(rawHref: string): ParsedTikTokUrl | null {
  if (!rawHref) {
    return null;
  }

  let pathname: string;
  let origin = "https://www.tiktok.com";
  try {
    const parsed = new URL(rawHref, origin);
    pathname = parsed.pathname;
    origin = parsed.origin;
  } catch {
    return null;
  }

  const fullMatch = pathname.match(/\/@([^/]+)\/(video|photo)\/(\d+)/i);
  if (fullMatch && fullMatch[1] && fullMatch[2] && fullMatch[3]) {
    const mediaType = fullMatch[2].toLowerCase() as FavoriteMediaType;
    return {
      authorHandle: `@${fullMatch[1]}`,
      mediaType,
      id: fullMatch[3],
      canonicalUrl: `${origin}/@${fullMatch[1]}/${mediaType}/${fullMatch[3]}`
    };
  }

  const fallbackMatch = pathname.match(/\/(video|photo)\/(\d+)/i);
  if (fallbackMatch && fallbackMatch[1] && fallbackMatch[2]) {
    const mediaType = fallbackMatch[1].toLowerCase() as FavoriteMediaType;
    return {
      authorHandle: "@inconnu",
      mediaType,
      id: fallbackMatch[2],
      canonicalUrl: `${origin}/${mediaType}/${fallbackMatch[2]}`
    };
  }

  return null;
}

