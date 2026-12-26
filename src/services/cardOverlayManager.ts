import type { VideoProcessingStatus } from "@/types/video";
import { DOM_ATTRS } from "@/utils/constants";
import type { DetectedFavoriteCard } from "./favoritesDetector";

export interface OverlaySyncParams {
  cards: readonly DetectedFavoriteCard[];
  selectionMode: boolean;
  selectedIds: ReadonlySet<string>;
  statuses: ReadonlyMap<string, VideoProcessingStatus>;
  onToggleSelect: (videoId: string) => void;
}

/**
 * Gère les overlays légers injectés sur chaque carte vidéo de la grille Favoris TikTok.
 *
 * Principes clés :
 * - En dehors du mode sélection, aucun overlay bloquant n'intercepte les clics natifs de TikTok.
 * - En mode sélection, un overlay transparent avec case à cocher capte le clic pour sélectionner
 *   ou désélectionner la carte sans ouvrir le lecteur vidéo TikTok.
 * - Les cartes déjà retirées ou en échec conservent un discret badge d'état visuel pour
 *   distinguer immédiatement ce qui est traité de ce qui reste à traiter.
 */
export class CardOverlayManager {
  private readonly mountedCards = new Set<HTMLElement>();
  private toggleHandler: (videoId: string) => void = () => undefined;

  /** Synchronise l'état visuel et interactif des overlays sur les cartes actuellement dans le DOM. */
  public sync(params: OverlaySyncParams): void {
    const { cards, selectionMode, selectedIds, statuses, onToggleSelect } = params;
    this.toggleHandler = onToggleSelect;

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
      cardElement.setAttribute(DOM_ATTRS.CARD_ID, video.id);
      cardElement.setAttribute(DOM_ATTRS.CARD_STATUS, status);
      cardElement.classList.toggle("tikclean-card-removed-hidden", status === "removed");

      const overlay = this.ensureOverlayElement(cardElement, video.id);
      this.updateOverlayState(overlay, {
        videoId: video.id,
        selectionMode,
        isSelected,
        status
      });

      this.mountedCards.add(cardElement);
    }

    // Supprime les références aux cartes retirées du DOM ou sorties de la liste active.
    for (const card of Array.from(this.mountedCards)) {
      if (!card.isConnected || !activeCards.has(card)) {
        this.detachFromCard(card);
      }
    }
  }

  /** Nettoie intégralement tous les éléments et classes ajoutés par TikClean sur les cartes TikTok. */
  public cleanup(): void {
    for (const card of Array.from(this.mountedCards)) {
      this.detachFromCard(card);
    }
    this.mountedCards.clear();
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

      // Capture le clic uniquement lorsque le mode sélection est actif et hors contournement moteur.
      overlay.addEventListener("click", (event) => {
        if (cardElement.getAttribute(DOM_ATTRS.BYPASS_INTERCEPT) === "true") {
          return;
        }
        if (overlay?.dataset.selectionMode !== "true") {
          return;
        }
        event.preventDefault();
        event.stopPropagation();

        const currentStatus = cardElement.getAttribute(DOM_ATTRS.CARD_STATUS);
        if (currentStatus === "removed" || currentStatus === "removing") {
          return;
        }
        const id = overlay.dataset.videoId;
        if (id) {
          this.toggleHandler(id);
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
    cardElement.classList.remove(
      "tikclean-card-host",
      "tikclean-card-relative",
      "tikclean-card-removed-hidden"
    );
    cardElement.removeAttribute(DOM_ATTRS.CARD_ID);
    cardElement.removeAttribute(DOM_ATTRS.CARD_STATUS);
    this.mountedCards.delete(cardElement);
  }
}

