import type { FavoriteVideo } from "@/types/video";
import { parseTikTokVideoUrl, sleep, waitForCondition } from "@/utils/async";
import {
  AUTHENTICATED_UI_SELECTORS,
  FAVORITES_ITEM_SELECTORS,
  FAVORITES_LIST_SELECTORS,
  FAVORITES_POSTS_SUBTAB_SELECTORS,
  FAVORITES_TAB_SELECTORS,
  LOGGED_OUT_SELECTORS,
  NAV_SELF_PROFILE_LINK_SELECTORS,
  NON_FAVORITES_CONTAINER_SELECTORS,
  NON_FAVORITES_PROFILE_TAB_SELECTORS,
  OWN_PROFILE_EDIT_SELECTORS,
  VIDEO_LINK_SELECTORS,
  queryFirstSelector
} from "@/utils/selectors";

/** Carte vidéo détectée dans le DOM accompagnée de ses références d'éléments natifs. */
export interface DetectedFavoriteCard {
  video: Omit<FavoriteVideo, "detectedAt" | "status" | "lastError">;
  cardElement: HTMLElement;
  linkElement: HTMLAnchorElement;
}

/** Contexte complet de la page TikTok courante pour la sécurité et l'isolation par onglet. */
export interface FavoritesPageContext {
  isAuthenticated: boolean;
  isOwnProfile: boolean;
  profilePath: string | null;
  isFavoritesView: boolean;
}

/** Vérifie qu'un élément est effectivement rendu et visible dans le flux de la page. */
function isElementVisible(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  // Dans un navigateur réel, offsetParent/getClientRects confirme la visibilité.
  // En environnement jsdom (où getClientRects peut être vide), la non-masquage CSS suffit.
  return element.isConnected;
}

/**
 * Retourne le chemin normalisé du profil TikTok courant (ex. `/@moncompte`) ou `null`
 * si l'utilisateur ne se trouve pas sur une page de profil.
 */
export function getProfilePath(loc: Location = window.location): string | null {
  const match = loc.pathname.match(/^\/@([^/?#]+)/i);
  return match && match[1] ? `/@${match[1].toLowerCase()}` : null;
}

/**
 * Vérifie que l'utilisateur dispose d'une session TikTok connectée dans l'onglet courant.
 * Refuse catégoriquement l'activation lorsqu'un bouton de connexion principal est affiché.
 */
export function isUserLoggedInTikTok(doc: Document = document): boolean {
  const loginButton = queryFirstSelector<HTMLElement>(LOGGED_OUT_SELECTORS, doc);
  if (loginButton && isElementVisible(loginButton)) {
    return false;
  }

  const authIndicator = queryFirstSelector<HTMLElement>(AUTHENTICATED_UI_SELECTORS, doc);
  return Boolean(authIndicator && isElementVisible(authIndicator));
}

/** Extrait le chemin `/@handle` du profil appartenant à l'utilisateur connecté, si visible dans la navigation. */
export function getAuthenticatedUserProfilePath(doc: Document = document): string | null {
  const navLink = queryFirstSelector<HTMLAnchorElement>(NAV_SELF_PROFILE_LINK_SELECTORS, doc);
  const href = navLink?.getAttribute("href");
  if (!href) {
    return null;
  }
  const match = href.match(/\/@([^/?#]+)/i);
  return match && match[1] ? `/@${match[1].toLowerCase()}` : null;
}

/**
 * Vérifie que l'utilisateur connecté consulte bien SON propre profil TikTok
 * (et non le profil public d'un autre créateur).
 */
export function isViewingOwnProfile(
  doc: Document = document,
  loc: Location = window.location
): boolean {
  const currentProfilePath = getProfilePath(loc);
  if (!currentProfilePath || !isUserLoggedInTikTok(doc)) {
    return false;
  }

  // Si le lien de navigation vers son propre profil est présent, on vérifie la correspondance exacte
  // pour empêcher catégoriquement toute activation sur le profil d'un autre utilisateur.
  const ownPath = getAuthenticatedUserProfilePath(doc);
  if (ownPath) {
    return ownPath === currentProfilePath;
  }

  // Présence du bouton « Modifier le profil » (exclusif au propriétaire du compte).
  const editProfileBtn = queryFirstSelector<HTMLElement>(OWN_PROFILE_EDIT_SELECTORS, doc);
  if (editProfileBtn && isElementVisible(editProfileBtn)) {
    return true;
  }

  // Fallback sûr : l'onglet Favoris sur TikTok Web est privé et n'est rendu que sur son propre profil.
  const favoritesTab = queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc);
  if (favoritesTab && favoritesTab.isConnected) {
    return true;
  }

  return false;
}

/**
 * Évalue de façon stricte si la vue active est bien l'onglet Favoris (vidéos/posts)
 * du propre profil de l'utilisateur connecté, sans jamais interférer avec les autres onglets
 * (publications personnelles, vidéos aimées, republications, sons, effets).
 */
export function getFavoritesContext(
  doc: Document = document,
  loc: Location = window.location
): FavoritesPageContext {
  const profilePath = getProfilePath(loc);
  const isAuthenticated = isUserLoggedInTikTok(doc);
  const isOwnProfile = isAuthenticated && isViewingOwnProfile(doc, loc);

  if (!profilePath || !isAuthenticated || !isOwnProfile) {
    return {
      isAuthenticated,
      isOwnProfile,
      profilePath,
      isFavoritesView: false
    };
  }

  // Exclusion explicite des autres onglets du profil (Vidéos, Aimées, Republications).
  for (const selector of NON_FAVORITES_PROFILE_TAB_SELECTORS) {
    const otherTab = doc.querySelector<HTMLElement>(selector);
    if (otherTab?.getAttribute("aria-selected") === "true") {
      return {
        isAuthenticated,
        isOwnProfile,
        profilePath,
        isFavoritesView: false
      };
    }
  }

  const favoritesTab = queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc);
  const tabSelected = favoritesTab?.getAttribute("aria-selected") === "true";

  // Si l'onglet Favoris existe dans le DOM et est explicitement désélectionné, on n'active rien.
  if (favoritesTab && favoritesTab.getAttribute("aria-selected") === "false") {
    return {
      isAuthenticated,
      isOwnProfile,
      profilePath,
      isFavoritesView: false
    };
  }

  const favoritesList = queryFirstSelector<HTMLElement>(FAVORITES_LIST_SELECTORS, doc);
  const hasVisibleGrid = isElementVisible(favoritesList);

  const anyFavoriteItem = queryFirstSelector<HTMLElement>(FAVORITES_ITEM_SELECTORS, doc);
  const hasVisibleItem = isElementVisible(anyFavoriteItem);

  if (!tabSelected && !hasVisibleGrid && !hasVisibleItem) {
    return {
      isAuthenticated,
      isOwnProfile,
      profilePath,
      isFavoritesView: false
    };
  }

  // Si TikTok affiche les sous-onglets des favoris (#posts, Collections, Sons, Effets),
  // on n'active l'outil que sur le sous-onglet des vidéos/posts.
  const postsSubTab = queryFirstSelector<HTMLElement>(FAVORITES_POSTS_SUBTAB_SELECTORS, doc);
  if (postsSubTab && postsSubTab.getAttribute("aria-selected") === "false") {
    return {
      isAuthenticated,
      isOwnProfile,
      profilePath,
      isFavoritesView: false
    };
  }

  return {
    isAuthenticated,
    isOwnProfile,
    profilePath,
    isFavoritesView: true
  };
}

/** Raccourci booléen indiquant si l'onglet Favoris du propre profil connecté est actif. */
export function isFavoritesViewActive(
  doc: Document = document,
  loc: Location = window.location
): boolean {
  return getFavoritesContext(doc, loc).isFavoritesView;
}

/** Retourne le conteneur DOM principal de la grille de vidéos favorites, s'il est monté. */
export function getFavoritesGridContainer(doc: Document = document): HTMLElement | null {
  const explicitList = queryFirstSelector<HTMLElement>(FAVORITES_LIST_SELECTORS, doc);
  if (explicitList && isElementVisible(explicitList)) {
    return explicitList;
  }
  const firstCard = queryFirstSelector<HTMLElement>(FAVORITES_ITEM_SELECTORS, doc);
  if (firstCard && isElementVisible(firstCard)) {
    return firstCard.parentElement;
  }
  return null;
}

/**
 * Vérifie individuellement qu'un nœud DOM correspond bien à une carte vidéo appartenant
 * à la grille active des Favoris (et jamais aux publications personnelles ou vidéos aimées).
 */
export function verifyCardBelongsToFavorites(
  cardElement: HTMLElement,
  doc: Document = document
): boolean {
  if (!cardElement.isConnected) {
    return false;
  }

  // Rejette immédiatement tout élément issu d'un autre onglet (Vidéos publiées, Aimées, Republications).
  const excludedSelector = NON_FAVORITES_CONTAINER_SELECTORS.join(", ");
  if (cardElement.matches(excludedSelector) || cardElement.closest(excludedSelector)) {
    return false;
  }

  // Exige soit un attribut `favorites-item` explicite, soit l'appartenance directe à `favorites-item-list`.
  const itemSelector = FAVORITES_ITEM_SELECTORS.join(", ");
  const listSelector = FAVORITES_LIST_SELECTORS.join(", ");
  const isFavoriteItem =
    cardElement.matches(itemSelector) || Boolean(cardElement.closest(listSelector));

  if (!isFavoriteItem) {
    return false;
  }

  // Si un conteneur `favorites-item-list` existe dans le document, la carte doit s'y trouver.
  const explicitList = queryFirstSelector<HTMLElement>(FAVORITES_LIST_SELECTORS, doc);
  if (explicitList && !explicitList.contains(cardElement)) {
    return false;
  }

  return true;
}

/**
 * Extrait et identifie uniquement les cartes vidéo vérifiées appartenant à la grille Favoris
 * du compte TikTok connecté. Retourne un tableau vide en dehors de la vue Favoris authentifiée.
 */
export function extractFavoriteCards(
  doc: Document = document,
  loc: Location = window.location
): DetectedFavoriteCard[] {
  if (!isFavoritesViewActive(doc, loc)) {
    return [];
  }

  const seenIds = new Set<string>();
  const detected: DetectedFavoriteCard[] = [];

  const explicitList = queryFirstSelector<HTMLElement>(FAVORITES_LIST_SELECTORS, doc);
  const scopeRoot: ParentNode = explicitList ?? doc;

  // 1. Sélection prioritaire via les cartes dédiées `[data-e2e="favorites-item"]`.
  const cardSelector = FAVORITES_ITEM_SELECTORS.join(", ");
  let candidateCards = Array.from(scopeRoot.querySelectorAll<HTMLElement>(cardSelector));

  // 2. Fallback contrôlé uniquement à l'intérieur du conteneur explicite `[data-e2e="favorites-item-list"]`.
  if (candidateCards.length === 0 && explicitList) {
    const linksInGrid = Array.from(
      explicitList.querySelectorAll<HTMLAnchorElement>(VIDEO_LINK_SELECTORS)
    );
    candidateCards = linksInGrid
      .map((link) => (link.parentElement instanceof HTMLElement ? link.parentElement : link))
      .filter((el, index, arr) => arr.indexOf(el) === index);
  }

  for (const cardElement of candidateCards) {
    if (!verifyCardBelongsToFavorites(cardElement, doc)) {
      continue;
    }

    const linkElement = cardElement.matches(VIDEO_LINK_SELECTORS)
      ? (cardElement as HTMLAnchorElement)
      : cardElement.querySelector<HTMLAnchorElement>(VIDEO_LINK_SELECTORS);

    if (!linkElement) {
      continue;
    }

    const parsed = parseTikTokVideoUrl(linkElement.getAttribute("href") ?? linkElement.href);
    if (!parsed || seenIds.has(parsed.id)) {
      continue;
    }
    seenIds.add(parsed.id);

    const img = cardElement.querySelector<HTMLImageElement>("img");
    const thumbnailUrl =
      img?.currentSrc || img?.getAttribute("src") || img?.getAttribute("data-src") || null;
    const rawDescription =
      img?.getAttribute("alt") ||
      linkElement.getAttribute("aria-label") ||
      cardElement.getAttribute("aria-label") ||
      "";

    detected.push({
      video: {
        id: parsed.id,
        authorHandle: parsed.authorHandle,
        mediaType: parsed.mediaType,
        url: parsed.canonicalUrl,
        thumbnailUrl,
        description: rawDescription.trim() || `Vidéo de ${parsed.authorHandle}`,
        verifiedInFavoritesGrid: true
      },
      cardElement,
      linkElement
    });
  }

  return detected;
}

/**
 * Retrouve en direct dans le DOM une carte vérifiée appartenant aux favoris par son identifiant TikTok.
 */
export function findFavoriteCardById(
  videoId: string,
  doc: Document = document,
  loc: Location = window.location
): DetectedFavoriteCard | null {
  const cards = extractFavoriteCards(doc, loc);
  return cards.find((card) => card.video.id === videoId) ?? null;
}

/**
 * Demande à TikTok de recharger nativement sa liste des favoris sans recharger toute la page :
 * effectue un bref aller-retour sur un autre onglet du profil (`Vidéos` / `Aimées` -> `Favoris`),
 * puis s'assure que le sous-onglet `#posts` est sélectionné.
 */
export async function refreshFavoritesTabNatively(doc: Document = document): Promise<boolean> {
  const favoritesTab = queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc);
  if (!favoritesTab) {
    return false;
  }

  const alternateTab = queryFirstSelector<HTMLElement>(NON_FAVORITES_PROFILE_TAB_SELECTORS, doc);
  if (!alternateTab) {
    return false;
  }

  alternateTab.click();
  await sleep(180);

  const refreshedFavTab = queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc) ?? favoritesTab;
  refreshedFavTab.click();

  const restored = await waitForCondition(
    () => {
      const current = queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc);
      return current?.getAttribute("aria-selected") === "true";
    },
    { timeoutMs: 3500, intervalMs: 120 }
  );

  if (restored) {
    const postsSubTab = queryFirstSelector<HTMLElement>(FAVORITES_POSTS_SUBTAB_SELECTORS, doc);
    if (postsSubTab && postsSubTab.getAttribute("aria-selected") === "false") {
      postsSubTab.click();
    }
  }

  return Boolean(restored);
}
