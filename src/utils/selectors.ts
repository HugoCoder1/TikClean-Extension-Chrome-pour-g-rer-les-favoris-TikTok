/**
 * Matrice centralisée des sélecteurs DOM de TikTok Web (desktop).
 *
 * Stratégie de résilience :
 * 1. Privilégier les attributs `data-e2e` stables utilisés par TikTok pour ses tests E2E.
 * 2. Compléter avec les attributs d'accessibilité (`role`, `aria-selected`, `aria-label`, `aria-pressed`).
 * 3. Prévoir des fallbacks ordonnés du plus spécifique au plus générique afin de résister
 *    aux rotations de classes CSS obfusquées de TikTok.
 */

export const FAVORITES_TAB_SELECTORS: readonly string[] = [
  '[data-e2e="favorite-tab"]',
  '[data-e2e="favorites-tab"]',
  '[role="tab"][data-e2e*="favorite" i]',
  '[role="tab"][class*="PFavorite"]'
];

/**
 * Autres onglets du profil TikTok (Vidéos publiées, Vidéos aimées, Republications) :
 * utilisés pour garantir que TikClean ne s'active jamais en dehors de l'onglet Favoris.
 */
export const NON_FAVORITES_PROFILE_TAB_SELECTORS: readonly string[] = [
  '[data-e2e="videos-tab"]',
  '[data-e2e="liked-tab"]',
  '[data-e2e="like-tab"]',
  '[data-e2e="repost-tab"]',
  '[data-e2e="reposts-tab"]'
];

/** Conteneurs et cartes des autres onglets à exclure strictement. */
export const NON_FAVORITES_CONTAINER_SELECTORS: readonly string[] = [
  '[data-e2e="user-post-item-list"]',
  '[data-e2e="user-liked-item-list"]',
  '[data-e2e="user-repost-item-list"]',
  '[data-e2e="user-post-item"]',
  '[data-e2e="user-liked-item"]',
  '[data-e2e="user-repost-item"]'
];

/** Sélecteurs indiquant que l'utilisateur n'est PAS connecté à TikTok. */
export const LOGGED_OUT_SELECTORS: readonly string[] = [
  '[data-e2e="top-login-button"]',
  '[data-e2e="login-button"]',
  'button[data-e2e="header-login-button"]'
];

/** Sélecteurs indiquant une session TikTok authentifiée dans l'interface web. */
export const AUTHENTICATED_UI_SELECTORS: readonly string[] = [
  '[data-e2e="profile-icon"]',
  '[data-e2e="nav-profile"]',
  '[data-e2e="upload-icon"]',
  '[data-e2e="inbox-icon"]',
  '[data-e2e="edit-profile-entrance"]',
  '[data-e2e="edit-profile-btn"]'
];

/** Sélecteurs présents uniquement sur le propre profil de l'utilisateur connecté. */
export const OWN_PROFILE_EDIT_SELECTORS: readonly string[] = [
  '[data-e2e="edit-profile-entrance"]',
  '[data-e2e="edit-profile-btn"]',
  'button[aria-label="Edit profile"]',
  'button[aria-label="Modifier le profil"]'
];

/** Liens de navigation pointant vers le profil de l'utilisateur actuellement connecté. */
export const NAV_SELF_PROFILE_LINK_SELECTORS: readonly string[] = [
  'a[data-e2e="nav-profile"][href*="/@"]',
  '[data-e2e="nav-profile"] a[href*="/@"]',
  '[data-e2e="profile-icon"] a[href*="/@"]',
  'a[data-e2e="profile-icon"][href*="/@"]'
];

export const FAVORITES_POSTS_SUBTAB_SELECTORS: readonly string[] = [
  "#posts",
  '[role="tab"][id="posts"]',
  '[data-e2e="favorites-posts-tab"]'
];

export const FAVORITES_LIST_SELECTORS: readonly string[] = [
  '[data-e2e="favorites-item-list"]',
  '[data-e2e="favorite-item-list"]'
];

export const FAVORITES_ITEM_SELECTORS: readonly string[] = [
  '[data-e2e="favorites-item"]',
  '[data-e2e="favorite-item"]'
];

export const VIDEO_LINK_SELECTORS =
  'a[href*="/video/"], a[href*="/photo/"]';

export const MODAL_CONTAINER_SELECTORS: readonly string[] = [
  '[role="dialog"]',
  '[class*="DivBrowserModeContainer"]',
  '[class*="DivVideoDetail"]',
  '[data-e2e="detail-video"]'
];

/** Indique qu'une vue vidéo ou carrousel photo TikTok est ouverte (modale ou page dédiée). */
export const MEDIA_VIEW_OPEN_SELECTORS: readonly string[] = [
  '[data-e2e="browse-close"]',
  '[data-e2e="browse-video"]',
  '[data-e2e="browse-like-icon"]',
  '[data-e2e="like-icon"]',
  '[class*="DivBrowserModeContainer"]'
];

export const MODAL_CLOSE_SELECTORS: readonly string[] = [
  '[data-e2e="browse-close"]',
  'button[aria-label="Close"]',
  'button[aria-label="Fermer"]',
  'button[aria-label*="close" i]',
  'button[aria-label*="fermer" i]'
];

/**
 * Sélecteurs du bouton natif « Favoris / Enregistrer » dans la modale vidéo ou la vue photo TikTok.
 */
export const FAVORITE_BUTTON_SELECTORS: readonly string[] = [
  '[data-e2e="browse-collect-icon"]',
  '[data-e2e="browse-favorite-icon"]',
  '[data-e2e="browse-bookmark-icon"]',
  '[data-e2e="favorite-icon"]',
  '[data-e2e="collect-icon"]',
  '[data-e2e="bookmark-icon"]'
];

/**
 * Fallback vérifié lorsque TikTok rend le bouton signet avec `data-e2e="undefined-icon"`
 * ou son compteur avec `data-e2e="undefined-count"` dans la barre d'actions.
 */
export const FAVORITE_LEGACY_ICON_SELECTOR =
  '[data-e2e="undefined-icon"], [data-e2e="undefined-count"]';

export const ENGAGEMENT_ANCHOR_SELECTORS: readonly string[] = [
  '[data-e2e="browse-like-icon"]',
  '[data-e2e="like-icon"]',
  '[data-e2e="browse-comment-icon"]',
  '[data-e2e="comment-icon"]',
  '[data-e2e="share-icon"]',
  '[data-e2e="browse-share-icon"]'
];

/** Motif permettant d'exclure les autres boutons de la barre d'actions (Like, Commentaire, Partage, Repost). */
export const NON_FAVORITE_ACTION_LABEL_PATTERN =
  /(like|j'aime|aim[eé]|comment|partag|share|repost|republi|embed|int[eé]grer|copier|copy)/i;

/** Motif multilingue sur `aria-label` pour localiser le bouton Favori en dernier recours. */
export const FAVORITE_ARIA_LABEL_PATTERN =
  /(favori|favorite|favourite|bookmark|enregistrer|save|collect|colec|guarda)/i;

/** Motif indiquant explicitement un état déjà en favoris dans un `aria-label`. */
export const FAVORITE_REMOVE_LABEL_PATTERN =
  /(retirer des favoris|supprimer des favoris|remove from favorites|unfavorite|unbookmark|enregistré)/i;

/** Motif indiquant explicitement un état non favori dans un `aria-label`. */
export const FAVORITE_ADD_LABEL_PATTERN =
  /(ajouter aux favoris|add to favorites|save to favorites)/i;

/** Sélecteurs permettant de détecter l'apparition d'une vérification anti-bot / captcha TikTok. */
export const CAPTCHA_SELECTORS: readonly string[] = [
  '[id*="captcha" i]',
  '[class*="captcha_verify"]',
  '[class*="TuxModal"][aria-label*="verify" i]',
  'iframe[src*="captcha" i]'
];

/**
 * Recherche le premier élément correspondant à une liste ordonnée de sélecteurs.
 */
export function queryFirstSelector<T extends Element = HTMLElement>(
  selectors: readonly string[],
  root: ParentNode = document
): T | null {
  for (const selector of selectors) {
    const match = root.querySelector<T>(selector);
    if (match) {
      return match;
    }
  }
  return null;
}

/**
 * Indique si une couleur CSS correspond au jaune/or actif utilisé par TikTok
 * sur l'icône signet lorsqu'une vidéo est enregistrée en favoris (#FACE15 / rgb(250, 206, 21)).
 */
export function isTikTokFavoriteYellow(colorValue: string | null | undefined): boolean {
  if (!colorValue) {
    return false;
  }
  const normalized = colorValue.trim().toLowerCase();
  if (normalized === "#face15" || normalized === "#f9ce15" || normalized === "#ffd000") {
    return true;
  }
  const rgbMatch = normalized.match(
    /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/
  );
  if (!rgbMatch) {
    return false;
  }
  const r = Number(rgbMatch[1]);
  const g = Number(rgbMatch[2]);
  const b = Number(rgbMatch[3]);
  const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
  // Plage tolérante autour de rgb(250, 206, 21) pour absorber d'éventuels ajustements de palette.
  return alpha > 0.5 && r >= 225 && g >= 180 && g <= 230 && b <= 65;
}

