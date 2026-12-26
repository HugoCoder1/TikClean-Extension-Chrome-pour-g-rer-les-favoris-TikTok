/** Préférence d'apparence de l'interface TikClean. */
export type ThemeMode = "system" | "light" | "dark";

/**
 * Méthode utilisée pour retirer chaque vidéo sélectionnée :
 * - `silent` : requête same-origin dans la session active (aucune vidéo ne s'ouvre, zéro son).
 * - `native_ui` : ouverture de la modale native muette + clic sur le bouton Favoris (mode de secours).
 */
export type RemovalMode = "silent" | "native_ui";

/** Paramètres utilisateur persistés localement via `chrome.storage.local`. */
export interface TikCleanSettings {
  /** Active ou désactive l'injection de l'interface TikClean sur TikTok. */
  enabled: boolean;
  /** Méthode de retrait des favoris (silencieuse par défaut, ou via modale native). */
  removalMode: RemovalMode;
  /** Délai d'attente (en millisecondes) entre deux retraits consécutifs. */
  delayMs: number;
  /** Nombre maximal de vidéos traitées au cours d'un même lot. */
  maxBatchSize: number;
  /** Impose l'affichage du dialogue de confirmation avant chaque suppression en masse. */
  confirmBeforeRemove: boolean;
  /** Thème visuel de la barre d'outils, de la popup et des paramètres. */
  theme: ThemeMode;
  /** Conserve localement le résumé des sessions de nettoyage précédentes. */
  keepHistory: boolean;
}

export const SETTINGS_BOUNDS = {
  MIN_DELAY_MS: 800,
  MAX_DELAY_MS: 10000,
  MIN_BATCH_SIZE: 1,
  MAX_BATCH_SIZE: 200
} as const;

export const DEFAULT_SETTINGS: TikCleanSettings = {
  enabled: true,
  removalMode: "silent",
  delayMs: 1800,
  maxBatchSize: 50,
  confirmBeforeRemove: true,
  theme: "system",
  keepHistory: true
};
