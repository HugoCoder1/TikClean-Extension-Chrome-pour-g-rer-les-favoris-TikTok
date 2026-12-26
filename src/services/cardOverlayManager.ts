import type { VideoProcessingStatus } from "@/types/video";
import { DOM_ATTRS } from "@/utils/constants";
import type { DetectedFavoriteCard } from "./favoritesDetector";

export interface OverlayToggleOptions {
  shiftKey?: boolean;
}

export interface OverlaySyncParams {
  cards: readonly DetectedFavoriteCard[];
  selectionMode: boolean;
  selectedIds: ReadonlySet<string>;
  statuses: ReadonlyMap<string, VideoProcessingStatus>;
  onToggleSelect: (videoId: string, options?: OverlayToggleOptions) => void;
  onDragRange: (
    startId: string,
    endId: string,
    shouldSelect: boolean,
    baseIds: ReadonlySet<string>
  ) => void;
}

interface ActiveDragState {
  startId: string;
  lastEndId: string;
  startX: number;
  startY: number;
  lastClientX: number;
  lastClientY: number;
  shouldSelect: boolean;
  baseSelectedIds: Set<string>;
  hasDragged: boolean;
}

const DRAG_THRESHOLD_PX = 6;
const AUTO_SCROLL_EDGE_PX = 72;
const AUTO_SCROLL_STEP_PX = 14;

/**
 * Gère les overlays légers injectés sur chaque carte vidéo de la grille Favoris TikTok.
 *
 * Fonctionnalités :
 * - Hors mode sélection : aucun overlay bloquant n'intercepte les clics natifs.
 * - En mode sélection : clic simple, `Shift + clic` et glisser-sélectionner (façon Photos iOS)
 *   avec défilement automatique près des bords haut/bas de l'écran.
 * - Les cartes retirées avec succès sont masquées par CSS sans supprimer le nœud React de TikTok.
 */
export class CardOverlayManager {
  private readonly mountedCards = new Set<HTMLElement>();
  private toggleHandler: (videoId: string, options?: OverlayToggleOptions) => void = () => undefined;
  private dragRangeHandler: OverlaySyncParams["onDragRange"] = () => undefined;
  private latestSelectedIds: ReadonlySet<string> = new Set();
  private dragState: ActiveDragState | null = null;
  private suppressNextClick = false;
  private autoScrollRafId: number | null = null;

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    const state = this.dragState;
    if (!state) {
      return;
    }

    state.lastClientX = event.clientX;
    state.lastClientY = event.clientY;

    const movedDistance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
    const hitId = this.findSelectableVideoIdAt(event.clientX, event.clientY);

    if (!state.hasDragged) {
      if (movedDistance < DRAG_THRESHOLD_PX && (!hitId || hitId === state.startId)) {
        return;
      }
      state.hasDragged = true;
      document.body.classList.add("tikclean-drag-selecting");
      this.startAutoScrollLoop();
    }

    event.preventDefault();

    if (hitId && hitId !== state.lastEndId) {
      state.lastEndId = hitId;
      this.dragRangeHandler(state.startId, hitId, state.shouldSelect, state.baseSelectedIds);
    }
  };

  private readonly onWindowPointerUp = (): void => {
    if (!this.dragState) {
      return;
    }
    const wasDrag = this.dragState.hasDragged;
    this.endDrag();
    if (wasDrag) {
      this.suppressNextClick = true;
      window.setTimeout(() => {
        this.suppressNextClick = false;
      }, 0);
    }
  };

  /** Synchronise l'état visuel et interactif des overlays sur les cartes actuellement dans le DOM. */
  public sync(params: OverlaySyncParams): void {
    const { cards, selectionMode, selectedIds, statuses, onToggleSelect, onDragRange } = params;
    this.toggleHandler = onToggleSelect;
    this.dragRangeHandler = onDragRange;
    this.latestSelectedIds = selectedIds;

    if (!selectionMode && this.dragState) {
      this.endDrag();
    }

    const activeCards = new Set<HTMLElement>();

    for (const { video, cardElement } of cards) {
      activeCards.add(cardElement);
      const status = statuses.get(video.id) ?? "idle";
      const isSelected = selectedIds.has(video.id);

      const shouldShowOverlay = selectionMode || status !== "idle";
      if (!shouldShowOverlay) {
        this.detachFromCard(cardElement);
        continue;
      }

      this.ensureCardHostPosition(cardElement);
      if (cardElement.getAttribute(DOM_ATTRS.CARD_ID) !== video.id) {
        cardElement.setAttribute(DOM_ATTRS.CARD_ID, video.id);
      }
      if (cardElement.getAttribute(DOM_ATTRS.CARD_STATUS) !== status) {
        cardElement.setAttribute(DOM_ATTRS.CARD_STATUS, status);
      }

      const overlay = this.ensureOverlayElement(cardElement, video.id);
      this.updateOverlayState(overlay, {
        videoId: video.id,
        selectionMode,
        isSelected,
        status
      });

      this.mountedCards.add(cardElement);
    }

    for (const card of Array.from(this.mountedCards)) {
      if (!card.isConnected || !activeCards.has(card)) {
        this.detachFromCard(card);
      }
    }
  }

  /** Nettoie intégralement tous les éléments, classes et écouteurs ajoutés par TikClean. */
  public cleanup(): void {
    this.endDrag();
    for (const card of Array.from(this.mountedCards)) {
      this.detachFromCard(card);
    }
    this.mountedCards.clear();
  }

  private findSelectableVideoIdAt(clientX: number, clientY: number): string | null {
    if (typeof document.elementFromPoint !== "function") {
      return null;
    }
    const element = document.elementFromPoint(clientX, clientY);
    if (!(element instanceof Element)) {
      return null;
    }
    const overlay = element.closest<HTMLElement>(`[${DOM_ATTRS.CARD_OVERLAY}="true"]`);
    if (!overlay || overlay.dataset.selectionMode !== "true") {
      return null;
    }
    const hostCard = overlay.parentElement;
    const status = hostCard?.getAttribute(DOM_ATTRS.CARD_STATUS);
    if (status === "removed" || status === "removing") {
      return null;
    }
    return overlay.dataset.videoId ?? null;
  }

  private startDrag(videoId: string, event: PointerEvent): void {
    this.endDrag();
    this.dragState = {
      startId: videoId,
      lastEndId: videoId,
      startX: event.clientX,
      startY: event.clientY,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      // Si la carte de départ est déjà cochée, le glisser désélectionne la plage ; sinon il la sélectionne.
      shouldSelect: !this.latestSelectedIds.has(videoId),
      baseSelectedIds: new Set(this.latestSelectedIds),
      hasDragged: false
    };

    window.addEventListener("pointermove", this.onWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", this.onWindowPointerUp);
    window.addEventListener("pointercancel", this.onWindowPointerUp);
  }

  private endDrag(): void {
    this.dragState = null;
    document.body.classList.remove("tikclean-drag-selecting");
    window.removeEventListener("pointermove", this.onWindowPointerMove);
    window.removeEventListener("pointerup", this.onWindowPointerUp);
    window.removeEventListener("pointercancel", this.onWindowPointerUp);
    if (this.autoScrollRafId !== null) {
      window.cancelAnimationFrame(this.autoScrollRafId);
      this.autoScrollRafId = null;
    }
  }

  private startAutoScrollLoop(): void {
    const tick = (): void => {
      const state = this.dragState;
      if (!state || !state.hasDragged) {
        this.autoScrollRafId = null;
        return;
      }

      const vh = window.innerHeight;
      let deltaY = 0;
      if (state.lastClientY < AUTO_SCROLL_EDGE_PX) {
        deltaY = -AUTO_SCROLL_STEP_PX;
      } else if (state.lastClientY > vh - AUTO_SCROLL_EDGE_PX) {
        deltaY = AUTO_SCROLL_STEP_PX;
      }

      if (deltaY !== 0) {
        window.scrollBy(0, deltaY);
        const hitId = this.findSelectableVideoIdAt(state.lastClientX, state.lastClientY);
        if (hitId && hitId !== state.lastEndId) {
          state.lastEndId = hitId;
          this.dragRangeHandler(state.startId, hitId, state.shouldSelect, state.baseSelectedIds);
        }
      }

      this.autoScrollRafId = window.requestAnimationFrame(tick);
    };

    this.autoScrollRafId = window.requestAnimationFrame(tick);
  }

  private ensureCardHostPosition(cardElement: HTMLElement): void {
    cardElement.classList.add("tikclean-card-host");
    const computed = window.getComputedStyle(cardElement);
    if (computed.position === "static") {
      cardElement.classList.add("tikclean-card-relative");
    }
  }

  private ensureOverlayElement(cardElement: HTMLElement, videoId: string): HTMLDivElement {
    let overlay = cardElement.querySelector<HTMLDivElement>(
      `:scope > [${DOM_ATTRS.CARD_OVERLAY}="true"]`
    );

    if (!overlay) {
      overlay = document.createElement("div");
      overlay.setAttribute(DOM_ATTRS.CARD_OVERLAY, "true");
      overlay.className = "tikclean-card-overlay";
      overlay.innerHTML = `
        <button type="button" class="tikclean-card-checkbox" aria-label="Sélectionner la vidéo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </button>
        <span class="tikclean-card-badge" hidden></span>
      `;

      // Empêche le drag-and-drop natif d'image/lien de Chrome pendant le glisser-sélectionner.
      overlay.addEventListener("dragstart", (event) => {
        if (overlay?.dataset.selectionMode === "true") {
          event.preventDefault();
        }
      });

      overlay.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.shiftKey) {
          return;
        }
        if (cardElement.getAttribute(DOM_ATTRS.BYPASS_INTERCEPT) === "true") {
          return;
        }
        if (overlay?.dataset.selectionMode !== "true") {
          return;
        }
        const currentStatus = cardElement.getAttribute(DOM_ATTRS.CARD_STATUS);
        if (currentStatus === "removed" || currentStatus === "removing") {
          return;
        }
        const id = overlay.dataset.videoId;
        if (id) {
          this.startDrag(id, event);
        }
      });

      overlay.addEventListener("click", (event) => {
        if (cardElement.getAttribute(DOM_ATTRS.BYPASS_INTERCEPT) === "true") {
          return;
        }
        if (overlay?.dataset.selectionMode !== "true") {
          return;
        }
        event.preventDefault();
        event.stopPropagation();

        if (this.suppressNextClick) {
          this.suppressNextClick = false;
          return;
        }

        const currentStatus = cardElement.getAttribute(DOM_ATTRS.CARD_STATUS);
        if (currentStatus === "removed" || currentStatus === "removing") {
          return;
        }
        const id = overlay.dataset.videoId;
        if (id) {
          this.toggleHandler(id, { shiftKey: event.shiftKey });
        }
      });

      cardElement.appendChild(overlay);
    }

    overlay.dataset.videoId = videoId;
    return overlay;
  }

  private updateOverlayState(
    overlay: HTMLDivElement,
    state: {
      videoId: string;
      selectionMode: boolean;
      isSelected: boolean;
      status: VideoProcessingStatus;
    }
  ): void {
    const { selectionMode, isSelected, status } = state;

    overlay.dataset.selectionMode = selectionMode ? "true" : "false";
    overlay.classList.toggle("tikclean-card-overlay--interactive", selectionMode && status !== "removed");
    overlay.classList.toggle("tikclean-card-overlay--selected", selectionMode && isSelected && status !== "removed");
    overlay.classList.toggle("tikclean-card-overlay--removed", status === "removed");
    overlay.classList.toggle("tikclean-card-overlay--removing", status === "removing");
    overlay.classList.toggle("tikclean-card-overlay--failed", status === "failed");

    const checkbox = overlay.querySelector<HTMLButtonElement>(".tikclean-card-checkbox");
    if (checkbox) {
      const showCheckbox = selectionMode && status !== "removed";
      checkbox.hidden = !showCheckbox;
      checkbox.setAttribute("aria-pressed", isSelected ? "true" : "false");
      checkbox.setAttribute(
        "aria-label",
        isSelected ? "Désélectionner cette vidéo" : "Sélectionner cette vidéo"
      );
      checkbox.classList.toggle("tikclean-card-checkbox--checked", isSelected);
      checkbox.disabled = status === "removing";
    }

    const badge = overlay.querySelector<HTMLSpanElement>(".tikclean-card-badge");
    if (badge) {
      if (status === "removed") {
        badge.hidden = false;
        badge.textContent = "Retirée";
        badge.className = "tikclean-card-badge tikclean-card-badge--removed";
      } else if (status === "removing") {
        badge.hidden = false;
        badge.textContent = "Retrait…";
        badge.className = "tikclean-card-badge tikclean-card-badge--removing";
      } else if (status === "failed") {
        badge.hidden = false;
        badge.textContent = "Échec";
        badge.className = "tikclean-card-badge tikclean-card-badge--failed";
      } else {
        badge.hidden = true;
        badge.textContent = "";
      }
    }
  }

  private detachFromCard(cardElement: HTMLElement): void {
    const existing = cardElement.querySelector(`:scope > [${DOM_ATTRS.CARD_OVERLAY}="true"]`);
    existing?.remove();
    cardElement.classList.remove("tikclean-card-host", "tikclean-card-relative");
    cardElement.removeAttribute(DOM_ATTRS.CARD_ID);
    cardElement.removeAttribute(DOM_ATTRS.CARD_STATUS);
    this.mountedCards.delete(cardElement);
  }
}
