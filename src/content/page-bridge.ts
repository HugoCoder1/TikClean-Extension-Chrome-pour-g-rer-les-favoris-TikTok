/**
 * Pont léger exécuté dans le contexte `MAIN` de `https://www.tiktok.com/*`.
 *
 * Rôle unique : exécuter la requête de retrait des favoris (`POST /api/item/collect/?action=2`)
 * dans le contexte même de la page TikTok afin de réutiliser la session authentifiée et les
 * intercepteurs réseau natifs du client web TikTok, sans ouvrir aucune vidéo ni lire/stocker
 * aucun cookie ou identifiant.
 */

const REQUEST_EVENT = "tikclean:silent-remove-request";
const RESPONSE_EVENT = "tikclean:silent-remove-response";

interface SilentRemoveRequestDetail {
  requestId: string;
  itemId: string;
}

interface SilentRemoveResponseDetail {
  requestId: string;
  itemId: string;
  success: boolean;
  httpStatus?: number;
  statusCode?: number;
  errorCode?: "INVALID_ITEM" | "SEC_UID_NOT_FOUND" | "RATE_LIMITED" | "TIKTOK_REJECTED" | "NETWORK_ERROR";
  errorMessage?: string;
}

interface HydrationPayload {
  __DEFAULT_SCOPE__?: {
    "webapp.app-context"?: {
      user?: {
        secUid?: string;
      };
    };
    "webapp.user-detail"?: {
      userInfo?: {
        user?: {
          secUid?: string;
        };
      };
    };
  };
}

/** Extrait le `secUid` de la session connectée depuis les données d'hydratation présentes dans le DOM. */
function extractSecUidFromPage(): string | null {
  try {
    const scriptEl = document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__");
    if (!scriptEl?.textContent) {
      return null;
    }
    const parsed = JSON.parse(scriptEl.textContent) as HydrationPayload;
    const scope = parsed.__DEFAULT_SCOPE__;
    const contextSecUid = scope?.["webapp.app-context"]?.user?.secUid;
    if (typeof contextSecUid === "string" && contextSecUid.length > 0) {
      return contextSecUid;
    }
    const detailSecUid = scope?.["webapp.user-detail"]?.userInfo?.user?.secUid;
    if (typeof detailSecUid === "string" && detailSecUid.length > 0) {
      return detailSecUid;
    }
  } catch {
    return null;
  }
  return null;
}

function reply(detail: SilentRemoveResponseDetail): void {
  window.dispatchEvent(new CustomEvent<SilentRemoveResponseDetail>(RESPONSE_EVENT, { detail }));
}

async function handleSilentRemove(detail: SilentRemoveRequestDetail): Promise<void> {
  const { requestId, itemId } = detail;

  if (!itemId || !/^\d+$/.test(itemId)) {
    reply({
      requestId,
      itemId: itemId ?? "",
      success: false,
      errorCode: "INVALID_ITEM",
      errorMessage: "Identifiant de vidéo TikTok invalide."
    });
    return;
  }

  const secUid = extractSecUidFromPage();
  if (!secUid) {
    reply({
      requestId,
      itemId,
      success: false,
      errorCode: "SEC_UID_NOT_FOUND",
      errorMessage:
        "Contexte de session TikTok introuvable sur la page. Rechargez l'onglet ou passez en mode « Interface native » dans les paramètres."
    });
    return;
  }

  const params = new URLSearchParams({
    aid: "1988",
    action: "2",
    itemId,
    secUid
  });

  try {
    const response = await window.fetch(
      `https://www.tiktok.com/api/item/collect/?${params.toString()}`,
      {
        method: "POST",
        credentials: "include"
      }
    );

    if (response.status === 429) {
      reply({
        requestId,
        itemId,
        success: false,
        httpStatus: response.status,
        errorCode: "RATE_LIMITED",
        errorMessage:
          "TikTok limite temporairement la cadence (HTTP 429). Patientez puis reprenez avec un délai plus long."
      });
      return;
    }

    const rawText = await response.text();
    if (!response.ok) {
      reply({
        requestId,
        itemId,
        success: false,
        httpStatus: response.status,
        errorCode: "TIKTOK_REJECTED",
        errorMessage: `TikTok a refusé la requête (HTTP ${response.status}).`
      });
      return;
    }

    // Une réponse vide ne prouve rien : TikTok renvoie notamment un corps vide aux requêtes
    // qu'il n'accepte pas (signature manquante). On refuse donc de conclure à un succès.
    if (!rawText.trim()) {
      reply({
        requestId,
        itemId,
        success: false,
        httpStatus: response.status,
        errorCode: "TIKTOK_REJECTED",
        errorMessage:
          "Réponse vide de TikTok : le retrait n'est pas confirmé. Utilisez le mode « Interface native » dans les paramètres."
      });
      return;
    }

    let json: Record<string, unknown>;
    try {
      json = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      reply({
        requestId,
        itemId,
        success: false,
        httpStatus: response.status,
        errorCode: "TIKTOK_REJECTED",
        errorMessage:
          "Réponse inattendue de TikTok (JSON invalide). Vérifiez votre connexion ou utilisez le mode Interface native."
      });
      return;
    }

    const rawCode =
      typeof json.status_code === "number"
        ? json.status_code
        : typeof json.statusCode === "number"
          ? json.statusCode
          : null;

    const statusMsg =
      typeof json.status_msg === "string"
        ? json.status_msg
        : typeof json.statusMsg === "string"
          ? json.statusMsg
          : "";

    if (rawCode === 0) {
      reply({
        requestId,
        itemId,
        success: true,
        httpStatus: response.status,
        statusCode: 0
      });
      return;
    }

    // Détection de captcha / vérification de sécurité / limite de fréquence renvoyée en JSON.
    const lowerMsg = statusMsg.toLowerCase();
    if (
      rawCode === 10000 ||
      lowerMsg.includes("captcha") ||
      lowerMsg.includes("verify") ||
      lowerMsg.includes("frequently") ||
      lowerMsg.includes("too fast")
    ) {
      reply({
        requestId,
        itemId,
        success: false,
        httpStatus: response.status,
        statusCode: rawCode ?? undefined,
        errorCode: "RATE_LIMITED",
        errorMessage:
          statusMsg ||
          "TikTok demande une pause ou une vérification de sécurité. Traitement mis en pause."
      });
      return;
    }

    reply({
      requestId,
      itemId,
      success: false,
      httpStatus: response.status,
      statusCode: rawCode ?? undefined,
      errorCode: "TIKTOK_REJECTED",
      errorMessage:
        statusMsg ||
        `Retrait non confirmé par TikTok (code ${rawCode ?? "inconnu"}).`
    });
  } catch (error) {
    reply({
      requestId,
      itemId,
      success: false,
      errorCode: "NETWORK_ERROR",
      errorMessage:
        error instanceof Error
          ? `Erreur réseau : ${error.message}`
          : "Erreur réseau lors du retrait silencieux."
    });
  }
}

// Garde d'idempotence pour éviter de doubler l'écouteur lors d'un rechargement à chaud.
const BRIDGE_FLAG = "__TIKCLEAN_PAGE_BRIDGE_READY__";
const win = window as unknown as Record<string, unknown>;
if (!win[BRIDGE_FLAG]) {
  win[BRIDGE_FLAG] = true;
  window.addEventListener(REQUEST_EVENT, (event) => {
    const customEvent = event as CustomEvent<SilentRemoveRequestDetail>;
    if (customEvent.detail) {
      void handleSilentRemove(customEvent.detail);
    }
  });
}

