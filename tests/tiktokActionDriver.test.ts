import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  TikTokNativeActionDriver,
  findNativeFavoriteButton,
  readNativeFavoriteState
} from "@/services/tiktokActionDriver";

function mountFavoriteCard(
  videoId: string,
  onOpenModal: () => void,
  mediaType: "video" | "photo" = "video"
): void {
  window.history.replaceState({}, "", "/@moncompte");
  document.body.innerHTML = `
    <header>
      <a data-e2e="nav-profile" href="/@moncompte">Profil</a>
      <button data-e2e="edit-profile-entrance">Modifier le profil</button>
    </header>
    <div role="tablist">
      <p role="tab" data-e2e="videos-tab" aria-selected="false">Vidéos</p>
      <p role="tab" data-e2e="favorite-tab" aria-selected="true">Favoris</p>
    </div>
    <button id="posts" aria-selected="true">Vidéos</button>
    <div data-e2e="favorites-item-list">
      <div data-e2e="favorites-item">
        <a href="https://www.tiktok.com/@auteur/${mediaType}/${videoId}">
          <img alt="Média test" />
        </a>
      </div>
    </div>
  `;

  const link = document.querySelector<HTMLAnchorElement>('[data-e2e="favorites-item"] a');
  link?.addEventListener("click", (event) => {
    event.preventDefault();
    onOpenModal();
  });
}

describe("TikTokNativeActionDriver", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("retire une vidéo des favoris, coupe le son, vérifie aria-pressed et ferme la modale", async () => {
    const videoId = "7399001122334455667";
    const closeSpy = vi.fn();

    mountFavoriteCard(videoId, () => {
      const modal = document.createElement("div");
      modal.className = "DivBrowserModeContainer";
      modal.innerHTML = `
        <div data-e2e="browse-video">
          <video id="modal-player"></video>
        </div>
        <div class="DivContentContainer">
          <button type="button" data-e2e="browse-close">Fermer</button>
          <div class="DivActionItemContainer">
            <button type="button"><span data-e2e="browse-like-icon"></span></button>
            <button type="button"><span data-e2e="browse-comment-icon"></span></button>
            <button type="button" data-e2e="browse-collect-icon" aria-pressed="true">Favori</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const favBtn = modal.querySelector<HTMLButtonElement>('[data-e2e="browse-collect-icon"]');
      favBtn?.addEventListener("click", () => {
        favBtn.setAttribute("aria-pressed", "false");
      });

      const closeBtn = modal.querySelector<HTMLButtonElement>('[data-e2e="browse-close"]');
      closeBtn?.addEventListener("click", () => {
        closeSpy();
        modal.remove();
      });
    });

    const driver = new TikTokNativeActionDriver(document);
    const result = await driver.removeFavoriteVideo(videoId);

    expect(result).toEqual({ videoId, success: true });
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".DivBrowserModeContainer")).toBeNull();
  });

  it("trouve le bouton Favoris sur un post /photo/ même quand browse-video est séparé et restaure l'onglet Favoris", async () => {
    const photoId = "7720703716529163541";
    const favTabRestoreSpy = vi.fn();

    mountFavoriteCard(
      photoId,
      () => {
        // Simule le comportement réel de TikTok : la vue photo ouvre un panneau latéral
        // séparé de browse-video, avec un aria-label statique et un span jaune `rgb(250, 206, 21)`.
        window.history.pushState({}, "", `/@topfrip.authentique/photo/${photoId}`);
        const modal = document.createElement("div");
        modal.className = "DivBrowserModeContainer";
        modal.innerHTML = `
          <div data-e2e="browse-video">
            <video muted="false"></video>
          </div>
          <div class="DivRightSidebar">
            <button type="button" data-e2e="browse-close">Fermer</button>
            <div class="ActionBar">
              <div class="ActionItem">
                <button type="button" aria-label="J'aime">
                  <span data-e2e="browse-like-icon"><svg fill="#ffffff"></svg></span>
                </button>
              </div>
              <div class="ActionItem">
                <button type="button" aria-label="Commentaires">
                  <span data-e2e="browse-comment-icon"><svg fill="#ffffff"></svg></span>
                </button>
              </div>
              <div class="ActionItem">
                <button type="button" aria-label="Ajouter aux favoris 42">
                  <span data-e2e="undefined-icon" style="color: rgb(250, 206, 21)">
                    <svg fill="currentColor"><path d="M0 0h10v10z"></path></svg>
                  </span>
                  <strong data-e2e="undefined-count">42</strong>
                </button>
              </div>
              <div class="ActionItem">
                <button type="button" aria-label="Partager">
                  <span data-e2e="share-icon"><svg fill="#ffffff"></svg></span>
                </button>
              </div>
            </div>
          </div>
        `;
        document.body.appendChild(modal);

        const videoEl = modal.querySelector<HTMLVideoElement>("video")!;
        videoEl.muted = false;

        const favBtn = modal.querySelector<HTMLButtonElement>(
          'button[aria-label="Ajouter aux favoris 42"]'
        )!;
        const iconSpan = favBtn.querySelector<HTMLSpanElement>('[data-e2e="undefined-icon"]')!;
        const countEl = favBtn.querySelector<HTMLElement>('[data-e2e="undefined-count"]')!;

        favBtn.addEventListener("click", () => {
          // Au clic, la couleur jaune disparaît et le compteur passe à 41.
          iconSpan.style.color = "rgb(255, 255, 255)";
          favBtn.querySelector("svg")?.setAttribute("fill", "#FFFFFF");
          countEl.textContent = "41";
        });

        const closeBtn = modal.querySelector<HTMLButtonElement>('[data-e2e="browse-close"]')!;
        closeBtn.addEventListener("click", () => {
          modal.remove();
          window.history.replaceState({}, "", "/@moncompte");
          // Simule le bug TikTok où la fermeture réinitialise l'onglet sur "Vidéos".
          const videosTab = document.querySelector('[data-e2e="videos-tab"]');
          const favTab = document.querySelector('[data-e2e="favorite-tab"]');
          videosTab?.setAttribute("aria-selected", "true");
          favTab?.setAttribute("aria-selected", "false");
        });
      },
      "photo"
    );

    const favTab = document.querySelector<HTMLElement>('[data-e2e="favorite-tab"]')!;
    favTab.addEventListener("click", () => {
      favTabRestoreSpy();
      document.querySelector('[data-e2e="videos-tab"]')?.setAttribute("aria-selected", "false");
      favTab.setAttribute("aria-selected", "true");
    });

    const driver = new TikTokNativeActionDriver(document);
    const result = await driver.removeFavoriteVideo(photoId);

    expect(result).toEqual({ videoId: photoId, success: true });
    expect(favTabRestoreSpy).toHaveBeenCalledTimes(1);
    expect(favTab.getAttribute("aria-selected")).toBe("true");
  });

  it("localise structurellement le bouton Favoris dans la barre Like/Comment même sans data-e2e sur le signet", () => {
    document.body.innerHTML = `
      <div class="ActionBar">
        <button type="button" aria-label="J'aime">
          <span data-e2e="browse-like-icon"><svg fill="#fff"></svg></span>
        </button>
        <button type="button" aria-label="Commentaires">
          <span data-e2e="browse-comment-icon"><svg fill="#fff"></svg></span>
        </button>
        <button type="button">
          <span style="color: #FACE15"><svg fill="currentColor"><path d="M0 0"></path></svg></span>
          <strong>18</strong>
        </button>
        <button type="button" aria-label="Partager">
          <span data-e2e="share-icon"><svg fill="#fff"></svg></span>
        </button>
      </div>
    `;

    const button = findNativeFavoriteButton(document);
    expect(button).not.toBeNull();
    expect(button?.querySelector("strong")?.textContent).toBe("18");
    expect(readNativeFavoriteState(button!)).toBe("favorited");
  });

  it("ne clique pas si la vidéo est déjà retirée des favoris (évite de la ré-ajouter)", async () => {
    const videoId = "7399001122334455668";
    const favClickSpy = vi.fn();

    mountFavoriteCard(videoId, () => {
      const modal = document.createElement("div");
      modal.setAttribute("role", "dialog");
      modal.innerHTML = `
        <button type="button" data-e2e="browse-close">Fermer</button>
        <button type="button" data-e2e="browse-collect-icon" aria-pressed="false">Favori</button>
      `;
      document.body.appendChild(modal);

      modal.querySelector('[data-e2e="browse-collect-icon"]')?.addEventListener("click", favClickSpy);
      modal.querySelector('[data-e2e="browse-close"]')?.addEventListener("click", () => modal.remove());
    });

    const driver = new TikTokNativeActionDriver(document);
    const result = await driver.removeFavoriteVideo(videoId);

    expect(result).toEqual({ videoId, success: true, alreadyRemoved: true });
    expect(favClickSpy).not.toHaveBeenCalled();
  });

  it("retourne STATE_UNVERIFIABLE si l'état initial du bouton ne peut pas être déterminé", async () => {
    const videoId = "7399001122334455669";
    const favClickSpy = vi.fn();

    mountFavoriteCard(videoId, () => {
      const modal = document.createElement("div");
      modal.setAttribute("role", "dialog");
      modal.innerHTML = `
        <button type="button" data-e2e="browse-close">Fermer</button>
        <button type="button" data-e2e="browse-collect-icon">Favori</button>
      `;
      document.body.appendChild(modal);

      modal.querySelector('[data-e2e="browse-collect-icon"]')?.addEventListener("click", favClickSpy);
      modal.querySelector('[data-e2e="browse-close"]')?.addEventListener("click", () => modal.remove());
    });

    const driver = new TikTokNativeActionDriver(document);
    const result = await driver.removeFavoriteVideo(videoId);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe("STATE_UNVERIFIABLE");
    expect(favClickSpy).not.toHaveBeenCalled();
  });

  it("détecte immédiatement un captcha sans tenter de le contourner", async () => {
    const videoId = "7399001122334455670";
    mountFavoriteCard(videoId, () => undefined);
    const captcha = document.createElement("div");
    captcha.id = "captcha-verify-container";
    document.body.appendChild(captcha);

    const driver = new TikTokNativeActionDriver(document);
    const result = await driver.removeFavoriteVideo(videoId);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe("CAPTCHA_DETECTED");
  });
});
