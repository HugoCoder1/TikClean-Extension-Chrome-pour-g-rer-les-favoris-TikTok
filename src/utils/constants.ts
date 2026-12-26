/** Clés de persistance dans `chrome.storage.local` (jamais d'identifiants ni de cookies). */
export const STORAGE_KEYS = {
  SETTINGS: "tikclean_settings_v1",
  HISTORY: "tikclean_session_history_v1",
  // v2 : invalide les vidéos marquées « retirées » à tort par l'ancien mode silencieux.
  PROCESSED_CACHE: "tikclean_processed_cache_v2"
} as const;

/** Attributs DOM utilisés par TikClean pour identifier ses propres nœuds injectés. */
export const DOM_ATTRS = {
  ROOT_HOST_ID: "tikclean-shadow-root",
  CARD_ID: "data-tikclean-video-id",
  CARD_OVERLAY: "data-tikclean-overlay",
  CARD_STATUS: "data-tikclean-status",
  BYPASS_INTERCEPT: "data-tikclean-bypass"
} as const;

/** Limites et temporisations techniques pour les interactions DOM TikTok. */
export const TIMING = {
  MUTATION_DEBOUNCE_MS: 180,
  URL_POLL_INTERVAL_MS: 600,
  MODAL_OPEN_TIMEOUT_MS: 6500,
  MODAL_CLOSE_TIMEOUT_MS: 4000,
  STATE_VERIFY_TIMEOUT_MS: 4500,
  STATE_POLL_INTERVAL_MS: 120,
  SCROLL_WAIT_TIMEOUT_MS: 4500,
  MAX_HISTORY_ENTRIES: 30,
  MAX_PROCESSED_CACHE_IDS: 1500
} as const;

