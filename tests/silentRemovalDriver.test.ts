import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SILENT_BRIDGE_EVENTS,
  TikTokSilentRemovalDriver,
  type SilentBridgeResponseDetail
} from "@/services/silentRemovalDriver";

function mountAuthenticatedFavoritesGrid(itemId: string): void {
  window.history.replaceState({}, "", "/@moncompte");
  document.body.innerHTML = `
    <header>
      <a data-e2e="nav-profile" href="/@moncompte">Profil</a>
      <button data-e2e="edit-profile-entrance">Modifier le profil</button>
    </header>
    <p role="tab" data-e2e="favorite-tab" aria-selected="true">Favoris</p>
    <div data-e2e="favorites-item-list">
      <div data-e2e="favorites-item">
        <a href="https://www.tiktok.com/@topfrip.authentique/photo/${itemId}">
          <img alt="Chemise en lin" />
        </a>
      </div>
    </div>
  `;
}

describe("TikTokSilentRemovalDriver", () => {
  let activeListener: ((event: Event) => void) | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    if (activeListener) {
      window.removeEventListener(SILENT_BRIDGE_EVENTS.REQUEST, activeListener);
      activeListener = null;
    }
  });

  function installMockBridge(
    responder: (req: { requestId: string; itemId: string }) => Omit<SilentBridgeResponseDetail, "requestId" | "itemId">
  ): void {
    activeListener = (event: Event) => {
      const { requestId, itemId } = (
        event as CustomEvent<{ requestId: string; itemId: string }>
      ).detail;
      const result = responder({ requestId, itemId });
      window.dispatchEvent(
        new CustomEvent<SilentBridgeResponseDetail>(SILENT_BRIDGE_EVENTS.RESPONSE, {
          detail: { requestId, itemId, ...result }
        })
      );
    };
    window.addEventListener(SILENT_BRIDGE_EVENTS.REQUEST, activeListener);
  }

  it("retire silencieusement un favori sans ouvrir de modale ni quitter l'onglet Favoris", async () => {
    const itemId = "7720703716529163541";
    mountAuthenticatedFavoritesGrid(itemId);

    installMockBridge(() => ({
      success: true,
      httpStatus: 200,
      statusCode: 0
    }));

    const driver = new TikTokSilentRemovalDriver(document, 1000);
    const result = await driver.removeFavoriteVideo(itemId);

    expect(result).toEqual({ videoId: itemId, success: true });
    expect(window.location.pathname).toBe("/@moncompte");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("convertit une limitation de cadence (RATE_LIMITED) en CAPTCHA_DETECTED pour mettre le lot en pause", async () => {
    const itemId = "7720703716529163542";
    mountAuthenticatedFavoritesGrid(itemId);

    installMockBridge(() => ({
      success: false,
      httpStatus: 429,
      errorCode: "RATE_LIMITED",
      errorMessage: "Cadence limitée par TikTok"
    }));

    const driver = new TikTokSilentRemovalDriver(document, 1000);
    const result = await driver.removeFavoriteVideo(itemId);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe("CAPTCHA_DETECTED");
    expect(result.errorMessage).toContain("Cadence limitée");
  });

  it("remonte une erreur explicite TOGGLE_NOT_CONFIRMED lorsque TikTok rejette la requête", async () => {
    const itemId = "7720703716529163543";
    mountAuthenticatedFavoritesGrid(itemId);

    installMockBridge(() => ({
      success: false,
      httpStatus: 200,
      statusCode: 10202,
      errorCode: "TIKTOK_REJECTED",
      errorMessage: "Code TikTok 10202"
    }));

    const driver = new TikTokSilentRemovalDriver(document, 1000);
    const result = await driver.removeFavoriteVideo(itemId);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe("TOGGLE_NOT_CONFIRMED");
    expect(result.errorMessage).toBe("Code TikTok 10202");
  });

  it("continue le lot silencieux même si la carte DOM est virtualisée entre deux vidéos tant que la session reste connectée", async () => {
    const itemId = "7709156464887074055";
    window.history.replaceState({}, "", "/@moncompte");
    document.body.innerHTML = `
      <header>
        <a data-e2e="nav-profile" href="/@moncompte">Profil</a>
      </header>
      <div data-e2e="favorites-item-list"></div>
    `;

    installMockBridge(() => ({
      success: true,
      httpStatus: 200,
      statusCode: 0
    }));

    const driver = new TikTokSilentRemovalDriver(document, 1000);
    const result = await driver.removeFavoriteVideo(itemId);

    expect(result).toEqual({ videoId: itemId, success: true });
  });

  it("signale une erreur explicite si le pont MAIN world ne répond pas dans le délai imparti", async () => {
    const itemId = "7720703716529163544";
    mountAuthenticatedFavoritesGrid(itemId);

    const driver = new TikTokSilentRemovalDriver(document, 60);
    const result = await driver.removeFavoriteVideo(itemId);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe("UNEXPECTED_ERROR");
  });
});

