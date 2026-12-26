import type { ProcessedSessionCache, SessionSummary } from "@/types/removal";
import {
  DEFAULT_SETTINGS,
  SETTINGS_BOUNDS,
  type RemovalMode,
  type ThemeMode,
  type TikCleanSettings
} from "@/types/settings";
import { STORAGE_KEYS, TIMING } from "@/utils/constants";

/** Valide et normalise un objet de paramètres partiel ou issu du stockage local. */
export function sanitizeSettings(raw: Partial<TikCleanSettings> | undefined): TikCleanSettings {
  const merged: TikCleanSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw ?? {})
  };

  const validThemes: readonly ThemeMode[] = ["system", "light", "dark"];
  const theme: ThemeMode = validThemes.includes(merged.theme) ? merged.theme : "system";

  const validModes: readonly RemovalMode[] = ["silent", "native_ui"];
  const removalMode: RemovalMode = validModes.includes(merged.removalMode)
    ? merged.removalMode
    : "silent";

  const delayMs = Number.isFinite(merged.delayMs)
    ? Math.min(
        SETTINGS_BOUNDS.MAX_DELAY_MS,
        Math.max(SETTINGS_BOUNDS.MIN_DELAY_MS, Math.round(merged.delayMs))
      )
    : DEFAULT_SETTINGS.delayMs;

  const maxBatchSize = Number.isFinite(merged.maxBatchSize)
    ? Math.min(
        SETTINGS_BOUNDS.MAX_BATCH_SIZE,
        Math.max(SETTINGS_BOUNDS.MIN_BATCH_SIZE, Math.round(merged.maxBatchSize))
      )
    : DEFAULT_SETTINGS.maxBatchSize;

  return {
    enabled: Boolean(merged.enabled),
    removalMode,
    delayMs,
    maxBatchSize,
    confirmBeforeRemove: Boolean(merged.confirmBeforeRemove),
    theme,
    keepHistory: Boolean(merged.keepHistory)
  };
}

/**
 * Après un rechargement de l'extension, l'ancien content script reste actif dans l'onglet
 * tant que la page n'est pas rafraîchie : `chrome.runtime.id` devient alors indéfini et
 * tout appel à `chrome.storage` lève « Extension context invalidated ».
 */
export function isExtensionContextValid(): boolean {
  try {
    return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function getStorageArea(): chrome.storage.LocalStorageArea | null {
  if (isExtensionContextValid() && chrome.storage?.local) {
    return chrome.storage.local;
  }
  return null;
}

/** Lit les paramètres courants depuis `chrome.storage.local`. */
export async function getSettings(): Promise<TikCleanSettings> {
  const area = getStorageArea();
  if (!area) {
    return { ...DEFAULT_SETTINGS };
  }
  const result = await area.get(STORAGE_KEYS.SETTINGS);
  return sanitizeSettings(result[STORAGE_KEYS.SETTINGS] as Partial<TikCleanSettings> | undefined);
}

/** Fusionne et persiste une mise à jour partielle des paramètres utilisateur. */
export async function saveSettings(
  patch: Partial<TikCleanSettings>
): Promise<TikCleanSettings> {
  const current = await getSettings();
  const next = sanitizeSettings({ ...current, ...patch });
  const area = getStorageArea();
  if (area) {
    await area.set({ [STORAGE_KEYS.SETTINGS]: next });
  }
  return next;
}

/** S'abonne en temps réel aux modifications des paramètres entre popup, options et content script. */
export function subscribeSettings(
  onChange: (settings: TikCleanSettings) => void
): () => void {
  if (typeof chrome === "undefined" || !chrome.storage?.onChanged) {
    return () => undefined;
  }

  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ): void => {
    if (areaName !== "local") {
      return;
    }
    const change = changes[STORAGE_KEYS.SETTINGS];
    if (change) {
      onChange(sanitizeSettings(change.newValue as Partial<TikCleanSettings> | undefined));
    }
  };

  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/** Récupère l'historique local des sessions de suppression (ordre décroissant). */
export async function getSessionHistory(): Promise<SessionSummary[]> {
  const area = getStorageArea();
  if (!area) {
    return [];
  }
  const result = await area.get(STORAGE_KEYS.HISTORY);
  const raw = result[STORAGE_KEYS.HISTORY];
  return Array.isArray(raw) ? (raw as SessionSummary[]) : [];
}

/** Enregistre un résumé de session dans l'historique local si l'option est activée. */
export async function appendSessionSummary(summary: SessionSummary): Promise<SessionSummary[]> {
  const settings = await getSettings();
  if (!settings.keepHistory) {
    return getSessionHistory();
  }
  const existing = await getSessionHistory();
  const next = [summary, ...existing].slice(0, TIMING.MAX_HISTORY_ENTRIES);
  const area = getStorageArea();
  if (area) {
    await area.set({ [STORAGE_KEYS.HISTORY]: next });
  }
  return next;
}

/** Efface intégralement l'historique local des sessions. */
export async function clearSessionHistory(): Promise<void> {
  const area = getStorageArea();
  if (area) {
    await area.remove(STORAGE_KEYS.HISTORY);
  }
}

/**
 * Lit les identifiants de vidéos déjà retirées pour un chemin de profil donné.
 * Permet d'éviter tout retrait accidentel en double après une reprise ou un rafraîchissement partiel.
 */
export async function getProcessedCache(profilePath: string): Promise<string[]> {
  const area = getStorageArea();
  if (!area) {
    return [];
  }
  const result = await area.get(STORAGE_KEYS.PROCESSED_CACHE);
  const cache = result[STORAGE_KEYS.PROCESSED_CACHE] as ProcessedSessionCache | undefined;
  if (!cache || cache.profilePath !== profilePath || !Array.isArray(cache.removedIds)) {
    return [];
  }
  // Expire automatiquement le cache au bout de 12 heures pour éviter un marquage obsolète.
  const twelveHoursMs = 12 * 60 * 60 * 1000;
  if (Date.now() - cache.updatedAt > twelveHoursMs) {
    await area.remove(STORAGE_KEYS.PROCESSED_CACHE);
    return [];
  }
  return cache.removedIds;
}

/** Enregistre de nouveaux identifiants retirés avec succès dans le cache de reprise local. */
export async function recordRemovedVideoIds(
  profilePath: string,
  newIds: readonly string[]
): Promise<string[]> {
  if (newIds.length === 0) {
    return getProcessedCache(profilePath);
  }
  const existing = await getProcessedCache(profilePath);
  const merged = Array.from(new Set([...existing, ...newIds])).slice(
    -TIMING.MAX_PROCESSED_CACHE_IDS
  );
  const payload: ProcessedSessionCache = {
    profilePath,
    removedIds: merged,
    updatedAt: Date.now()
  };
  const area = getStorageArea();
  if (area) {
    await area.set({ [STORAGE_KEYS.PROCESSED_CACHE]: payload });
  }
  return merged;
}

/** Réinitialise le cache local des vidéos déjà retirées pour la session. */
export async function clearProcessedCache(): Promise<void> {
  const area = getStorageArea();
  if (area) {
    await area.remove(STORAGE_KEYS.PROCESSED_CACHE);
  }
}

