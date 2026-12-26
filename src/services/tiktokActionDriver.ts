import type { SingleRemovalResult } from "@/types/removal";
import { sleep, waitForCondition } from "@/utils/async";
import { DOM_ATTRS, TIMING } from "@/utils/constants";
import {
  CAPTCHA_SELECTORS,
  ENGAGEMENT_ANCHOR_SELECTORS,
  FAVORITES_ITEM_SELECTORS,
  FAVORITES_LIST_SELECTORS,
  FAVORITES_POSTS_SUBTAB_SELECTORS,
  FAVORITES_TAB_SELECTORS,
  FAVORITE_ADD_LABEL_PATTERN,
  FAVORITE_ARIA_LABEL_PATTERN,
  FAVORITE_BUTTON_SELECTORS,
  FAVORITE_LEGACY_ICON_SELECTOR,
  FAVORITE_REMOVE_LABEL_PATTERN,
  MEDIA_VIEW_OPEN_SELECTORS,
  MODAL_CLOSE_SELECTORS,
  MODAL_CONTAINER_SELECTORS,
  NON_FAVORITE_ACTION_LABEL_PATTERN,
  isTikTokFavoriteYellow,
  queryFirstSelector
} from "@/utils/selectors";
import {
  findFavoriteCardById,
  getProfilePath,
  isFavoritesViewActive
} from "./favoritesDetector";

/** État lu du bouton Favori natif de TikTok. */
export type NativeFavoriteState = "favorited" | "not_favorited" | "unknown";

/** Contrat minimal permettant de tester le moteur avec un driver DOM réel ou injecté. */
export interface FavoriteRemovalDriver {
  removeFavoriteVideo(videoId: string, signal?: AbortSignal): Promise<SingleRemovalResult>;
}

/** Détecte si TikTok affiche actuellement une vérification anti-bot / captcha. */
export function isCaptchaPresent(doc: Document = document): boolean {
  for (const selector of CAPTCHA_SELECTORS) {
    const node = doc.querySelector<HTMLElement>(selector);
    if (node) {
      const style = window.getComputedStyle(node);
      if (style.display !== "none" && style.visibility !== "hidden") {
        return true;
      }
    }
  }
  return false;
}

/**
 * Coupe le son et met en pause les lecteurs `<video>` / `<audio>` ouverts par TikTok
 * afin que le traitement progressif reste discret pour l'utilisateur.
 */
export function muteActiveMedia(doc: Document = document): void {
  const mediaElements = doc.querySelectorAll<HTMLMediaElement>("video, audio");
  for (const media of Array.from(mediaElements)) {
    media.muted = true;
    media.volume = 0;
    try {
      if (!media.paused) {
        media.pause();
      }
    } catch {
      // Certains environnements (ou médias non prêts) peuvent rejeter `pause()`.
    }
  }
}

/** Vérifie si un élément possède un ancêtre (jusqu'à `maxDepth` niveaux) contenant un sélecteur d'ancre d'engagement. */
function isInsideEngagementBar(element: HTMLElement, maxDepth = 4): boolean {
  let cursor: HTMLElement | null = element.parentElement;
  for (let depth = 0; depth < maxDepth && cursor && cursor !== document.body; depth += 1) {
    if (ENGAGEMENT_ANCHOR_SELECTORS.some((selector) => Boolean(cursor?.querySelector(selector)))) {
      return true;
    }
    cursor = cursor.parentElement;
  }
  return false;
}

/** Vérifie qu'un bouton n'est pas un onglet du profil ou un autre bouton d'engagement (Like, Comment, Share). */
function isExcludedButton(button: HTMLElement): boolean {
  if (button.getAttribute("role") === "tab") {
    return true;
  }
  const excludedIcon = button.querySelector(
    '[data-e2e="browse-like-icon"], [data-e2e="like-icon"], [data-e2e="browse-comment-icon"], [data-e2e="comment-icon"], [data-e2e="share-icon"], [data-e2e="browse-share-icon"]'
  );
  if (excludedIcon) {
    return true;
  }
  const label = button.getAttribute("aria-label") ?? "";
  return Boolean(label && NON_FAVORITE_ACTION_LABEL_PATTERN.test(label) && !FAVORITE_ARIA_LABEL_PATTERN.test(label));
}

/**
 * Localise le bouton cliquable natif « Favoris / Enregistrer » dans la modale vidéo
 * ou sur une page détail `/video/` ou `/photo/` de TikTok.
 *
 * Stratégies ordonnées du plus fiable au plus résilient :
 * 1. Attributs `data-e2e` explicites (`browse-collect-icon`, `favorite-icon`, etc.).
 * 2. Attributs legacy TikTok (`undefined-icon` / `undefined-count`) situés dans la barre d'engagement.
 * 3. Bouton portant un `aria-label` multilingue correspondant aux favoris/signets (hors onglets de profil).
 * 4. Détection structurelle dans le conteneur commun aux boutons Like et Commentaire.
 */
export function findNativeFavoriteButton(root: ParentNode = document): HTMLElement | null {
  // 1. Sélecteurs `data-e2e` explicites.
  const direct = queryFirstSelector<HTMLElement>(FAVORITE_BUTTON_SELECTORS, root);
  if (direct) {
    const button = direct.closest<HTMLElement>("button") ?? direct;
    if (!isExcludedButton(button)) {
      return button;
    }
  }

  // 2. Fallback vérifié : TikTok rend souvent l'icône signet avec `data-e2e="undefined-icon"`
  //    (ou `undefined-count`) dans la barre d'actions de la modale / vue photo.
  const legacyNodes = Array.from(root.querySelectorAll<HTMLElement>(FAVORITE_LEGACY_ICON_SELECTOR));
  for (const node of legacyNodes) {
    const button = node.closest<HTMLElement>("button") ?? node;
    if (isExcludedButton(button)) {
      continue;
    }
    const label = button.getAttribute("aria-label") ?? "";
    if (FAVORITE_ARIA_LABEL_PATTERN.test(label) || isInsideEngagementBar(button, 5)) {
      return button;
    }
  }

  // 3. Recherche par `aria-label` multilingue sur un `<button>` (en excluant les onglets de profil).
  const labeledButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("button[aria-label]"));
  for (const button of labeledButtons) {
    if (isExcludedButton(button)) {
      continue;
    }
    const label = button.getAttribute("aria-label") ?? "";
    if (FAVORITE_ARIA_LABEL_PATTERN.test(label)) {
      return button;
    }
  }

  // 4. Détection structurelle : dans le panneau d'actions contenant Like + Commentaire,
  //    le bouton Favoris est le bouton d'action avec icône SVG situé entre Commentaire et Partage.
  const likeAnchor = root.querySelector<HTMLElement>(
    '[data-e2e="browse-like-icon"], [data-e2e="like-icon"]'
  );
  const commentAnchor = root.querySelector<HTMLElement>(
    '[data-e2e="browse-comment-icon"], [data-e2e="comment-icon"]'
  );

  if (likeAnchor && commentAnchor) {
    let commonBar: HTMLElement | null = likeAnchor.parentElement;
    for (let depth = 0; depth < 6 && commonBar && commonBar !== document.body; depth += 1) {
      if (commonBar.contains(commentAnchor)) {
        break;
      }
      commonBar = commonBar.parentElement;
    }

    if (commonBar && commonBar.contains(commentAnchor)) {
      const actionButtons = Array.from(commonBar.querySelectorAll<HTMLButtonElement>("button"));
      for (const button of actionButtons) {
        if (isExcludedButton(button)) {
          continue;
        }
        // Un bouton Favoris contient une icône SVG (et souvent un compteur <strong>).
        if (button.querySelector("svg")) {
          return button;
        }
      }
    }
  }

  return null;
}

/**
 * Inspecte les signaux DOM réels du bouton Favori afin de déterminer de manière fiable
 * si la vidéo (ou le carrousel photo) est actuellement enregistrée en favoris ou non.
 *
 * Ordre de priorité (conçu pour résister aux `aria-label` statiques de TikTok) :
 * 1. Attribut ARIA `aria-pressed` (`"true"` / `"false"`).
 * 2. Attribut `aria-label` explicite de retrait (« Retirer des favoris », « Remove from Favorites »).
 * 3. Couleur jaune active `#FACE15` / `rgb(250, 206, 21)` sur le bouton, son `<span>` icône, le `<svg>` ou ses `<path>`.
 * 4. Couleur explicite non jaune sur le `<svg>` / `<path>` ou `color` calculé.
 * 5. En dernier recours, `aria-label` explicite d'ajout.
 */
export function readNativeFavoriteState(button: HTMLElement): NativeFavoriteState {
  const ariaPressed = button.getAttribute("aria-pressed");
  if (ariaPressed === "true") {
    return "favorited";
  }
  if (ariaPressed === "false") {
    return "not_favorited";
  }

  const ariaLabel = button.getAttribute("aria-label") ?? "";
  if (FAVORITE_REMOVE_LABEL_PATTERN.test(ariaLabel)) {
    return "favorited";
  }

  // Collecte toutes les couleurs de remplissage et de texte autour de l'icône (inclut `currentColor`).
  const colorCandidates: Array<string | null> = [
    button.style.color || null,
    window.getComputedStyle(button).color
  ];

  const iconSpans = Array.from(button.querySelectorAll<HTMLElement>("span"));
  for (const span of iconSpans) {
    colorCandidates.push(span.style.color || null);
    colorCandidates.push(window.getComputedStyle(span).color);
  }

  const svg = button.querySelector<SVGSVGElement>("svg");
  if (svg) {
    colorCandidates.push(
      svg.getAttribute("fill"),
      svg.getAttribute("color"),
      svg.style.color || null,
      svg.style.fill || null,
      window.getComputedStyle(svg).fill,
      window.getComputedStyle(svg).color
    );

    for (const shape of Array.from(svg.querySelectorAll("path, polygon, rect, g, use"))) {
      colorCandidates.push(shape.getAttribute("fill"));
      colorCandidates.push(window.getComputedStyle(shape).fill);
    }

    if (colorCandidates.some((value) => isTikTokFavoriteYellow(value))) {
      return "favorited";
    }

    // Vérifie si le SVG possède une couleur explicite non jaune (blanc, gris foncé, currentColor résolu).
    const explicitSvgColors: Array<string | null> = [
      svg.getAttribute("fill"),
      svg.getAttribute("color"),
      window.getComputedStyle(svg).fill,
      window.getComputedStyle(svg).color,
      ...Array.from(svg.querySelectorAll("path, polygon, rect")).flatMap((shape) => [
        shape.getAttribute("fill"),
        window.getComputedStyle(shape).fill
      ])
    ];

    const hasExplicitNonYellowColor = explicitSvgColors.some(
      (value) =>
        Boolean(
          value &&
            value !== "none" &&
            value !== "transparent" &&
            value !== "rgba(0, 0, 0, 0)" &&
            value !== "currentcolor" &&
            value !== "currentColor"
        )
    );
    if (hasExplicitNonYellowColor) {
      return "not_favorited";
    }
  } else if (colorCandidates.some((value) => isTikTokFavoriteYellow(value))) {
    return "favorited";
  }

  if (FAVORITE_ADD_LABEL_PATTERN.test(ariaLabel)) {
    return "not_favorited";
  }

  return "unknown";
}

/** Lit la valeur numérique entière du compteur adjacent au bouton Favori si elle n'est pas abrégée (ex. pas `12.3K`). */
function readExactNumericCount(button: HTMLElement): number | null {
  const countNode =
    button.querySelector<HTMLElement>("strong, [data-e2e='undefined-count'], [data-e2e*='count']") ??
    button.parentElement?.querySelector<HTMLElement>("strong, [data-e2e='undefined-count']");
  const raw = countNode?.textContent?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return null;
  }
  return Number(raw);
}

/**
 * Retourne le conteneur global de la vue vidéo/photo ouverte.
 * Remarque importante : on ne cible JAMAIS `[data-e2e="browse-video"]` seul comme racine,
 * car sur TikTok Web les boutons d'engagement se trouvent dans un panneau latéral frère.
 */
function findActiveMediaViewRoot(videoId: string, doc: Document = document): ParentNode | null {
  const modal = queryFirstSelector<HTMLElement>(MODAL_CONTAINER_SELECTORS, doc);
  if (modal && findNativeFavoriteButton(modal)) {
    return modal;
  }

  const mediaViewOpen =
    Boolean(queryFirstSelector<HTMLElement>(MEDIA_VIEW_OPEN_SELECTORS, doc)) ||
    window.location.pathname.includes(`/${videoId}`);

  if (mediaViewOpen) {
    return doc;
  }

  return null;
}

/**
 * Ferme proprement la modale vidéo/photo native et s'assure de revenir sur l'onglet **Favoris**
 * du profil utilisateur (TikTok réinitialisant parfois le profil sur l'onglet *Vidéos* au retour).
 */
export async function closeAndRestoreFavoritesTab(
  initialUrl: string,
  initialProfilePath: string | null,
  doc: Document = document,
  signal?: AbortSignal
): Promise<void> {
  const closeBtn = queryFirstSelector<HTMLElement>(MODAL_CLOSE_SELECTORS, doc);
  if (closeBtn) {
    closeBtn.click();
  } else if (window.location.href !== initialUrl) {
    window.history.back();
  } else {
    doc.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })
    );
  }

  const closedCleanly = await waitForCondition(
    () => {
      const stillHasCloseBtn = Boolean(queryFirstSelector<HTMLElement>(MODAL_CLOSE_SELECTORS, doc));
      const stillOnMediaUrl = /\/(?:video|photo)\/\d+/i.test(window.location.pathname);
      return !stillHasCloseBtn && !stillOnMediaUrl;
    },
    {
      timeoutMs: TIMING.MODAL_CLOSE_TIMEOUT_MS,
      intervalMs: 120,
      signal
    }
  );

  // Fallback si TikTok avait ouvert une route `/photo/` ou `/video/` pleine page sans fermer via `browse-close`.
  if (!closedCleanly && /\/(?:video|photo)\/\d+/i.test(window.location.pathname)) {
    window.history.back();
    await waitForCondition(
      () => !/\/(?:video|photo)\/\d+/i.test(window.location.pathname),
      {
        timeoutMs: TIMING.MODAL_CLOSE_TIMEOUT_MS,
        intervalMs: 120,
        signal
      }
    );
  }

  // Vérifie que l'utilisateur est bien resté sur son profil ET sur l'onglet Favoris.
  if (initialProfilePath && getProfilePath() === initialProfilePath) {
    const favoritesTab = await waitForCondition(
      () => queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc),
      {
        timeoutMs: 2500,
        intervalMs: 120,
        signal
      }
    );

    if (favoritesTab && favoritesTab.getAttribute("aria-selected") !== "true") {
      favoritesTab.click();
      await waitForCondition(
        () => {
          const refreshedTab = queryFirstSelector<HTMLElement>(FAVORITES_TAB_SELECTORS, doc);
          const gridPresent = Boolean(
            queryFirstSelector<HTMLElement>(
              [...FAVORITES_LIST_SELECTORS, ...FAVORITES_ITEM_SELECTORS],
              doc
            )
          );
          return refreshedTab?.getAttribute("aria-selected") === "true" && gridPresent;
        },
        {
          timeoutMs: 4000,
          intervalMs: 120,
          signal
        }
      );
    }

    // S'assure que le sous-onglet Vidéos/Posts (`#posts`) reste sélectionné dans les Favoris.
    const postsSubTab = queryFirstSelector<HTMLElement>(FAVORITES_POSTS_SUBTAB_SELECTORS, doc);
    if (postsSubTab && postsSubTab.getAttribute("aria-selected") === "false") {
      postsSubTab.click();
    }
  }
}

/**
 * Pilote d'interaction native TikTok (sans aucune API privée non documentée).
 *
 * Séquence stricte pour chaque vidéo ou carrousel photo :
 * 1. Vérifier l'absence de captcha et que la carte appartient bien aux favoris.
 * 2. Ouvrir la vue native en coupant immédiatement le son des lecteurs médias.
 * 3. Localiser le bouton natif Favoris sur l'ensemble de la modale / vue détail.
 * 4. Lire l'état réel AVANT clic, cliquer une seule fois, puis vérifier la transition réelle.
 * 5. Refermer la modale et restaurer l'onglet Favoris si TikTok a basculé d'onglet.
 */
export class TikTokNativeActionDriver implements FavoriteRemovalDriver {
  private readonly doc: Document;

  public constructor(doc: Document = document) {
    this.doc = doc;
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

    // Laisse une courte fenêtre si TikTok termine le re-render de l'onglet Favoris après la vidéo précédente.
    const favoritesReady = await waitForCondition(
      () => isFavoritesViewActive(this.doc),
      {
        timeoutMs: 2500,
        intervalMs: 120,
        signal
      }
    );

    if (!favoritesReady) {
      return {
        videoId,
        success: false,
        errorCode: "CARD_NOT_FOUND",
        errorMessage:
          "Vous devez rester connecté sur l'onglet Favoris de votre profil pendant le retrait."
      };
    }

    const card = findFavoriteCardById(videoId, this.doc);
    if (!card) {
      return {
        videoId,
        success: false,
        errorCode: "CARD_NOT_FOUND",
        errorMessage:
          "Cette vidéo n'est plus vérifiable dans la grille Favoris (déchargée ou hors favoris)."
      };
    }

    const initialUrl = window.location.href;
    const initialProfilePath = getProfilePath();
    let mediaViewOpened = false;

    try {
      if (typeof card.cardElement.scrollIntoView === "function") {
        card.cardElement.scrollIntoView({ behavior: "instant", block: "center" });
      }

      card.cardElement.setAttribute(DOM_ATTRS.BYPASS_INTERCEPT, "true");
      try {
        card.linkElement.click();
      } finally {
        card.cardElement.removeAttribute(DOM_ATTRS.BYPASS_INTERCEPT);
      }

      const viewRoot = await waitForCondition(
        () => {
          muteActiveMedia(this.doc);
          if (isCaptchaPresent(this.doc)) {
            return "CAPTCHA" as const;
          }
          const root = findActiveMediaViewRoot(videoId, this.doc);
          if (!root) {
            return null;
          }
          return findNativeFavoriteButton(root) ? root : null;
        },
        {
          timeoutMs: TIMING.MODAL_OPEN_TIMEOUT_MS,
          intervalMs: TIMING.STATE_POLL_INTERVAL_MS,
          signal
        }
      );

      if (viewRoot === "CAPTCHA") {
        return {
          videoId,
          success: false,
          errorCode: "CAPTCHA_DETECTED",
          errorMessage:
            "TikTok demande une vérification de sécurité. Le traitement a été mis en pause."
        };
      }

      if (!viewRoot) {
        const openedWithoutButton = findActiveMediaViewRoot(videoId, this.doc);
        if (openedWithoutButton) {
          mediaViewOpened = true;
          return {
            videoId,
            success: false,
            errorCode: "FAVORITE_BUTTON_NOT_FOUND",
            errorMessage:
              "La vue média s'est ouverte mais le bouton natif « Favoris » est introuvable."
          };
        }
        return {
          videoId,
          success: false,
          errorCode: "MODAL_OPEN_TIMEOUT",
          errorMessage:
            "Impossible d'ouvrir la vue vidéo native de TikTok dans le délai imparti."
        };
      }

      mediaViewOpened = true;
      muteActiveMedia(this.doc);

      const favButton = findNativeFavoriteButton(viewRoot);
      if (!favButton) {
        return {
          videoId,
          success: false,
          errorCode: "FAVORITE_BUTTON_NOT_FOUND",
          errorMessage: "Le bouton natif « Favoris » n'a pas pu être localisé dans la vue."
        };
      }

      const initialState = readNativeFavoriteState(favButton);
      if (initialState === "unknown") {
        return {
          videoId,
          success: false,
          errorCode: "STATE_UNVERIFIABLE",
          errorMessage:
            "Impossible de lire avec certitude l'état actuel du bouton Favoris. Aucun clic n'a été effectué par sécurité."
        };
      }

      if (initialState === "not_favorited") {
        return {
          videoId,
          success: true,
          alreadyRemoved: true
        };
      }

      const initialCount = readExactNumericCount(favButton);

      // Déclenche un unique clic natif pour retirer des favoris.
      favButton.click();

      // Vérifie que l'interface TikTok reflète réellement le retrait avant de déclarer le succès.
      const confirmed = await waitForCondition(
        () => {
          muteActiveMedia(this.doc);
          if (isCaptchaPresent(this.doc)) {
            return "CAPTCHA" as const;
          }
          const latestButton = findNativeFavoriteButton(viewRoot) ?? favButton;
          if (readNativeFavoriteState(latestButton) === "not_favorited") {
            return "CONFIRMED" as const;
          }
          if (initialCount !== null && initialCount > 0) {
            const currentCount = readExactNumericCount(latestButton);
            if (currentCount !== null && currentCount === initialCount - 1) {
              return "CONFIRMED" as const;
            }
          }
          return null;
        },
        {
          timeoutMs: TIMING.STATE_VERIFY_TIMEOUT_MS,
          intervalMs: TIMING.STATE_POLL_INTERVAL_MS,
          signal
        }
      );

      if (confirmed === "CAPTCHA") {
        return {
          videoId,
          success: false,
          errorCode: "CAPTCHA_DETECTED",
          errorMessage:
            "Une vérification TikTok est apparue après le clic. Le retrait n'a pas pu être confirmé."
        };
      }

      if (confirmed !== "CONFIRMED") {
        return {
          videoId,
          success: false,
          errorCode: "TOGGLE_NOT_CONFIRMED",
          errorMessage:
            "Le bouton Favoris n'est pas passé à l'état inactif après le clic (erreur réseau ou limite temporaire TikTok)."
        };
      }

      await sleep(220, signal);

      return {
        videoId,
        success: true
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return {
          videoId,
          success: false,
          errorCode: "STOPPED_BY_USER",
          errorMessage: "Opération annulée par l'utilisateur."
        };
      }
      const message =
        error instanceof Error ? error.message : "Erreur inattendue lors de l'interaction DOM.";
      return {
        videoId,
        success: false,
        errorCode: "UNEXPECTED_ERROR",
        errorMessage: message
      };
    } finally {
      if (mediaViewOpened || window.location.href !== initialUrl) {
        try {
          await closeAndRestoreFavoritesTab(initialUrl, initialProfilePath, this.doc);
        } catch {
          // On évite de masquer le résultat principal si la fermeture de modale rencontre une erreur.
        }
      }
    }
  }
}
