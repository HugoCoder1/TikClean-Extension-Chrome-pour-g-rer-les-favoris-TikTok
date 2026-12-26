import { beforeEach, describe, expect, it } from "vitest";
import {
  extractFavoriteCards,
  findFavoriteCardById,
  getFavoritesContext,
  getProfilePath,
  isFavoritesViewActive,
  isUserLoggedInTikTok,
  isViewingOwnProfile,
  verifyCardBelongsToFavorites
} from "@/services/favoritesDetector";
import { parseTikTokVideoUrl } from "@/utils/async";

const OWN_PROFILE_LOC = new URL("https://www.tiktok.com/@moncompte") as unknown as Location;
const OTHER_PROFILE_LOC = new URL("https://www.tiktok.com/@autrecreateur") as unknown as Location;
const FEED_LOC = new URL("https://www.tiktok.com/foryou") as unknown as Location;

function renderAuthenticatedOwnFavoritesDom(): void {
  document.body.innerHTML = `
    <header>
      <a data-e2e="nav-profile" href="/@moncompte">Profil</a>
      <button data-e2e="edit-profile-entrance">Modifier le profil</button>
    </header>
    <div role="tablist">
      <p role="tab" data-e2e="videos-tab" aria-selected="false">Vidéos</p>
      <p role="tab" data-e2e="favorite-tab" aria-selected="true">Favoris</p>
      <p role="tab" data-e2e="liked-tab" aria-selected="false">Aimées</p>
    </div>
    <button id="posts" aria-selected="true">Vidéos</button>
    <section id="grid-wrapper">
      <div data-e2e="favorites-item-list">
        <div data-e2e="favorites-item">
          <a href="https://www.tiktok.com/@creator1/video/1111111111111111111">
            <img src="https://cdn.example/1.jpg" alt="Recette rapide" />
          </a>
        </div>
        <div data-e2e="favorites-item">
          <a href="https://www.tiktok.com/@creator1/video/1111111111111111111">
            <img src="https://cdn.example/1.jpg" alt="Doublon" />
          </a>
        </div>
        <div data-e2e="favorites-item">
          <a href="/@creator2/photo/2222222222222222222" aria-label="Carrousel voyage">
            <img src="https://cdn.example/2.jpg" />
          </a>
        </div>
      </div>
    </section>
  `;
}

describe("favoritesDetector & isolation TikTok", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("parse correctement les URLs TikTok vidéo et photo", () => {
    expect(parseTikTokVideoUrl("https://www.tiktok.com/@alice/video/7401234567890123456")).toEqual({
      id: "7401234567890123456",
      authorHandle: "@alice",
      mediaType: "video",
      canonicalUrl: "https://www.tiktok.com/@alice/video/7401234567890123456"
    });

    expect(parseTikTokVideoUrl("/@bob/photo/7409998887776665554?is_from_webapp=1")).toEqual({
      id: "7409998887776665554",
      authorHandle: "@bob",
      mediaType: "photo",
      canonicalUrl: "https://www.tiktok.com/@bob/photo/7409998887776665554"
    });

    expect(parseTikTokVideoUrl("https://www.tiktok.com/@alice")).toBeNull();
  });

  it("bloque toute activation lorsque l'utilisateur n'est pas connecté", () => {
    document.body.innerHTML = `
      <header>
        <button data-e2e="top-login-button">Connexion</button>
      </header>
      <p role="tab" data-e2e="favorite-tab" aria-selected="true">Favoris</p>
      <div data-e2e="favorites-item-list">
        <div data-e2e="favorites-item">
          <a href="https://www.tiktok.com/@creator1/video/1111111111111111111"></a>
        </div>
      </div>
    `;

    expect(isUserLoggedInTikTok(document)).toBe(false);
    expect(isFavoritesViewActive(document, OWN_PROFILE_LOC)).toBe(false);
    expect(extractFavoriteCards(document, OWN_PROFILE_LOC)).toEqual([]);
  });

  it("bloque l'activation sur le profil public d'un autre utilisateur", () => {
    document.body.innerHTML = `
      <header>
        <a data-e2e="nav-profile" href="/@moncompte">Mon profil</a>
      </header>
      <p role="tab" data-e2e="favorite-tab" aria-selected="true">Favoris</p>
      <div data-e2e="favorites-item-list">
        <div data-e2e="favorites-item">
          <a href="https://www.tiktok.com/@creator1/video/1111111111111111111"></a>
        </div>
      </div>
    `;

    expect(isUserLoggedInTikTok(document)).toBe(true);
    expect(isViewingOwnProfile(document, OTHER_PROFILE_LOC)).toBe(false);
    expect(isFavoritesViewActive(document, OTHER_PROFILE_LOC)).toBe(false);
    expect(extractFavoriteCards(document, OTHER_PROFILE_LOC)).toEqual([]);
  });

  it("ne modifie jamais les onglets Publications personnelles ou Vidéos aimées", () => {
    document.body.innerHTML = `
      <header>
        <a data-e2e="nav-profile" href="/@moncompte">Profil</a>
        <button data-e2e="edit-profile-entrance">Modifier le profil</button>
      </header>
      <div role="tablist">
        <p role="tab" data-e2e="videos-tab" aria-selected="false">Vidéos</p>
        <p role="tab" data-e2e="favorite-tab" aria-selected="false">Favoris</p>
        <p role="tab" data-e2e="liked-tab" aria-selected="true">Aimées</p>
      </div>
      <div data-e2e="user-liked-item-list">
        <div data-e2e="user-liked-item">
          <a href="https://www.tiktok.com/@creator1/video/9999999999999999999"></a>
        </div>
      </div>
    `;

    const likedCard = document.querySelector<HTMLElement>('[data-e2e="user-liked-item"]')!;
    expect(isFavoritesViewActive(document, OWN_PROFILE_LOC)).toBe(false);
    expect(verifyCardBelongsToFavorites(likedCard, document)).toBe(false);
    expect(extractFavoriteCards(document, OWN_PROFILE_LOC)).toEqual([]);
  });

  it("extrait, vérifie et déduplique uniquement les cartes de la grille Favoris du compte connecté", () => {
    renderAuthenticatedOwnFavoritesDom();

    expect(getProfilePath(OWN_PROFILE_LOC)).toBe("/@moncompte");
    expect(getFavoritesContext(document, OWN_PROFILE_LOC)).toEqual({
      isAuthenticated: true,
      isOwnProfile: true,
      profilePath: "/@moncompte",
      isFavoritesView: true
    });
    expect(isFavoritesViewActive(document, FEED_LOC)).toBe(false);

    const cards = extractFavoriteCards(document, OWN_PROFILE_LOC);
    expect(cards).toHaveLength(2);
    expect(cards[0]?.video).toMatchObject({
      id: "1111111111111111111",
      authorHandle: "@creator1",
      mediaType: "video",
      description: "Recette rapide",
      thumbnailUrl: "https://cdn.example/1.jpg",
      verifiedInFavoritesGrid: true
    });
    expect(cards[1]?.video).toMatchObject({
      id: "2222222222222222222",
      authorHandle: "@creator2",
      mediaType: "photo",
      description: "Carrousel voyage",
      verifiedInFavoritesGrid: true
    });

    const single = findFavoriteCardById("2222222222222222222", document, OWN_PROFILE_LOC);
    expect(single?.video.authorHandle).toBe("@creator2");
  });
});
