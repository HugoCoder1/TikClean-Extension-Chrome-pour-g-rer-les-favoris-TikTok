import type { SingleRemovalResult } from "@/types/removal";
import { getProfilePath, isUserLoggedInTikTok } from "./favoritesDetector";
import { isCaptchaPresent, type FavoriteRemovalDriver } from "./tiktokActionDriver";

export const SILENT_BRIDGE_EVENTS = {
  REQUEST: "tikclean:silent-remove-request",
  RESPONSE: "tikclean:silent-remove-response"
} as const;

export interface SilentBridgeResponseDetail {
  requestId: string;
  itemId: string;
  success: boolean;
  httpStatus?: number;
  statusCode?: number;
  errorCode?: "INVALID_ITEM" | "SEC_UID_NOT_FOUND" | "RATE_LIMITED" | "TIKTOK_REJECTED" | "NETWORK_ERROR";
  errorMessage?: string;
}

const BRIDGE_TIMEOUT_MS = 10000;

/**
 * Pilote de retrait silencieux (sans ouvrir de modale ni quitter l'onglet Favoris).
 *
 * Délègue la requête same-origin au pont `page-bridge.js` injecté en `world: "MAIN"`
 * par Manifest V3, puis vérifie explicitement la réponse confirmée avant de marquer
 * la vidéo comme retirée.
 */
export class TikTokSilentRemovalDriver implements FavoriteRemovalDriver {
  private readonly doc: Document;
  private readonly timeoutMs: number;

  public constructor(doc: Document = document, timeoutMs = BRIDGE_TIMEOUT_MS) {
    this.doc = doc;
    this.timeoutMs = timeoutMs;
  }

  public async removeFavoriteVideo(
    videoId: string,
    signal?: AbortSignal
  ): Promise<SingleRemovalResult> {
    if (signal?.aborted) {
      return {
        videoId,
        success: false,
        errorCode: "STOPPED_BY_USER",
        errorMessage: "Traitement interrompu par l'utilisateur."
      };
    }

    if (isCaptchaPresent(this.doc)) {
      return {
        videoId,
        success: false,
        errorCode: "CAPTCHA_DETECTED",
        errorMessage:
          "Une vérification de sécurité TikTok est affichée. Complétez-la manuellement avant de reprendre."
      };
    }

    if (!isUserLoggedInTikTok(this.doc)) {
      return {
        videoId,
        success: false,
        errorCode: "CARD_NOT_FOUND",
        errorMessage: "Votre session TikTok semble déconnectée. Reconnectez-vous avant de reprendre."
      };
    }

    if (!getProfilePath()) {
      return {
        videoId,
        success: false,
        errorCode: "CARD_NOT_FOUND",
        errorMessage:
          "Vous avez quitté votre page de profil TikTok. Revenez sur vos Favoris pour reprendre le lot."
      };
    }

    const requestId = `tc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const response = await new Promise<SilentBridgeResponseDetail | "ABORTED" | "TIMEOUT">(
      (resolve) => {
        let settled = false;

        const cleanup = (): void => {
          window.removeEventListener(SILENT_BRIDGE_EVENTS.RESPONSE, onResponse);
          signal?.removeEventListener("abort", onAbort);
          window.clearTimeout(timerId);
        };

        const finish = (value: SilentBridgeResponseDetail | "ABORTED" | "TIMEOUT"): void => {
          if (settled) {
            return;
          }
          settled = true;
          cleanup();
          resolve(value);
        };

        const onResponse = (event: Event): void => {
          const detail = (event as CustomEvent<SilentBridgeResponseDetail>).detail;
          if (detail && detail.requestId === requestId) {
            finish(detail);
          }
        };

        const onAbort = (): void => finish("ABORTED");

        const timerId = window.setTimeout(() => finish("TIMEOUT"), this.timeoutMs);

        window.addEventListener(SILENT_BRIDGE_EVENTS.RESPONSE, onResponse);
        signal?.addEventListener("abort", onAbort, { once: true });

        window.dispatchEvent(
          new CustomEvent(SILENT_BRIDGE_EVENTS.REQUEST, {
            detail: { requestId, itemId: videoId }
          })
        );
      }
    );

    if (response === "ABORTED") {
      return {
        videoId,
        success: false,
        errorCode: "STOPPED_BY_USER",
        errorMessage: "Opération annulée par l'utilisateur."
      };
    }

    if (response === "TIMEOUT") {
      return {
        videoId,
        success: false,
        errorCode: "UNEXPECTED_ERROR",
        errorMessage:
          "Le pont de retrait silencieux n'a pas répondu à temps. Rechargez l'onglet TikTok (F5) après avoir mis à jour l'extension."
      };
    }

    if (response.success) {
      return { videoId, success: true };
    }

    if (response.errorCode === "RATE_LIMITED") {
      return {
        videoId,
        success: false,
        errorCode: "RATE_LIMITED",
        errorMessage:
          response.errorMessage ??
          "TikTok limite temporairement la cadence. Pause de récupération en cours avant reprise automatique."
      };
    }

    return {
      videoId,
      success: false,
      errorCode: "TOGGLE_NOT_CONFIRMED",
      errorMessage:
        response.errorMessage ??
        "TikTok n'a pas confirmé le retrait silencieux de cette vidéo."
    };
  }
}

