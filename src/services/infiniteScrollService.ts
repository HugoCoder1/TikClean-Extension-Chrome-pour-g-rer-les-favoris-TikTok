import { TIMING } from "@/utils/constants";
import { extractFavoriteCards, getFavoritesGridContainer } from "./favoritesDetector";

export interface LoadMoreResult {
  addedCount: number;
  totalLoaded: number;
  reachedEnd: boolean;
}

/**
 * Trouve le véritable conteneur défilant parent de la grille Favoris (ou le document par défaut).
 */
function findScrollContainer(grid: HTMLElement | null): HTMLElement | Window {
  let cursor: HTMLElement | null = grid?.parentElement ?? null;
  while (cursor && cursor !== document.body && cursor !== document.documentElement) {
    const style = window.getComputedStyle(cursor);
    const canScroll =
      (style.overflowY === "auto" || style.overflowY === "scroll") &&
      cursor.scrollHeight > cursor.clientHeight + 40;
    if (canScroll) {
      return cursor;
    }
    cursor = cursor.parentElement;
  }
  return window;
}

/**
 * Déclenche un défilement natif vers le bas de la grille Favoris TikTok et observe
 * via `MutationObserver` l'arrivée de nouvelles cartes vidéo dans le DOM.
 *
 * Si aucune nouvelle vidéo n'apparaît dans le délai imparti, l'opération se termine
 * proprement en signalant que la fin de liste (ou une limite temporaire) semble atteinte.
 */
export async function loadMoreFavorites(
  knownIds: ReadonlySet<string>,
  timeoutMs: number = TIMING.SCROLL_WAIT_TIMEOUT_MS
): Promise<LoadMoreResult> {
  const grid = getFavoritesGridContainer();
  const scrollTarget = findScrollContainer(grid);

  const countNewCards = (): number => {
    const current = extractFavoriteCards();
    let added = 0;
    for (const item of current) {
      if (!knownIds.has(item.video.id)) {
        added += 1;
      }
    }
    return added;
  };

  // Défilement vers la dernière carte visible ou vers le bas du conteneur pour déclencher
  // l'IntersectionObserver natif de pagination infinie de TikTok.
  const triggerNativeScroll = (): void => {
    const cards = extractFavoriteCards();
    const lastCard = cards[cards.length - 1]?.cardElement;
    if (lastCard && typeof lastCard.scrollIntoView === "function") {
      lastCard.scrollIntoView({ behavior: "smooth", block: "end" });
    }
    if (scrollTarget instanceof HTMLElement) {
      scrollTarget.scrollTo({
        top: scrollTarget.scrollHeight,
        behavior: "smooth"
      });
    } else {
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "smooth"
      });
    }
  };

  const addedCount = await new Promise<number>((resolve) => {
    let settled = false;
    let observer: MutationObserver | null = null;
    let timeoutId: number | null = null;
    let nudgeTimerId: number | null = null;

    const finish = (foundAdded: number): void => {
      if (settled) {
        return;
      }
      settled = true;
      observer?.disconnect();
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      if (nudgeTimerId !== null) {
        window.clearTimeout(nudgeTimerId);
      }
      resolve(foundAdded);
    };

    const observeTarget = grid ?? document.body;
    observer = new MutationObserver(() => {
      const added = countNewCards();
      if (added > 0) {
        // Laisse une courte fenêtre pour que le lot entier rendu par React se stabilise.
        window.setTimeout(() => finish(countNewCards()), 300);
      }
    });

    observer.observe(observeTarget, { childList: true, subtree: true });
    triggerNativeScroll();

    // Seconde sollicitation douce à mi-parcours si TikTok attend un événement scroll additionnel.
    nudgeTimerId = window.setTimeout(() => {
      if (!settled && countNewCards() === 0) {
        triggerNativeScroll();
      }
    }, Math.round(timeoutMs * 0.45));

    timeoutId = window.setTimeout(() => {
      finish(countNewCards());
    }, timeoutMs);
  });

  const totalLoaded = extractFavoriteCards().length;
  return {
    addedCount,
    totalLoaded,
    reachedEnd: addedCount === 0
  };
}
