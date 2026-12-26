import type { SessionSummary } from "./removal";
import type { TikCleanSettings } from "./settings";

/** Messages échangés entre le service worker, la popup, les options et le content script. */
export type RuntimeMessage =
  | { type: "TIKCLEAN_GET_SETTINGS" }
  | { type: "TIKCLEAN_UPDATE_SETTINGS"; payload: Partial<TikCleanSettings> }
  | { type: "TIKCLEAN_RECORD_SESSION"; payload: SessionSummary }
  | { type: "TIKCLEAN_GET_HISTORY" }
  | { type: "TIKCLEAN_CLEAR_HISTORY" }
  | { type: "TIKCLEAN_OPEN_OPTIONS" }
  | { type: "TIKCLEAN_GET_TAB_STATE" };

/** État rapporté par le content script actif sur un onglet TikTok. */
export interface ActiveTabState {
  isTikTokPage: boolean;
  isAuthenticated: boolean;
  isOwnProfile: boolean;
  isFavoritesView: boolean;
  selectionMode: boolean;
  detectedCount: number;
  selectedCount: number;
  removedInSessionCount: number;
}

/** Réponse générique typée d'un handler `chrome.runtime.onMessage`. */
export interface MessageResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

