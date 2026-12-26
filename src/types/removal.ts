/** Phase courante du moteur de suppression progressive. */
export type RemovalPhase = "idle" | "running" | "paused" | "completed" | "stopped";

/**
 * Codes d'erreur explicites retournés lorsqu'un retrait ne peut être effectué
 * ou vérifié de manière fiable dans l'interface native de TikTok.
 */
export type RemovalErrorCode =
  | "CARD_NOT_FOUND"
  | "MODAL_OPEN_TIMEOUT"
  | "FAVORITE_BUTTON_NOT_FOUND"
  | "STATE_UNVERIFIABLE"
  | "TOGGLE_NOT_CONFIRMED"
  | "RATE_LIMITED"
  | "CAPTCHA_DETECTED"
  | "STOPPED_BY_USER"
  | "UNEXPECTED_ERROR";

/** Détail d'une vidéo dont le retrait des favoris a échoué. */
export interface FailedVideoEntry {
  videoId: string;
  authorHandle: string;
  url: string;
  description: string;
  code: RemovalErrorCode;
  message: string;
  timestamp: number;
}

/** Résultat unitaire d'une tentative de retrait sur une vidéo. */
export interface SingleRemovalResult {
  videoId: string;
  success: boolean;
  alreadyRemoved?: boolean;
  errorCode?: RemovalErrorCode;
  errorMessage?: string;
}

/** État temps réel de la progression d'un lot de suppression. */
export interface RemovalProgress {
  phase: RemovalPhase;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  currentVideoId: string | null;
  pauseReason: string | null;
  /** Secondes restantes avant reprise automatique suite à un HTTP 429 (`null` si pause manuelle). */
  cooldownRemainingSec: number | null;
  startedAt: number | null;
  finishedAt: number | null;
  /** Nombre de vidéos écartées du lot courant car la limite `maxBatchSize` a été atteinte. */
  deferredByBatchLimit: number;
}

/** Résumé local d'une session terminée, stocké dans `chrome.storage.local`. */
export interface SessionSummary {
  id: string;
  startedAt: number;
  finishedAt: number;
  totalRequested: number;
  succeededCount: number;
  failedCount: number;
  stoppedEarly: boolean;
  failures: FailedVideoEntry[];
}

/** Identifiants déjà retirés conservés temporairement pour fiabiliser une reprise. */
export interface ProcessedSessionCache {
  profilePath: string;
  removedIds: string[];
  updatedAt: number;
}

