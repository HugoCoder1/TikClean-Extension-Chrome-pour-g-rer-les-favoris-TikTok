import {
  computed,
  onUnmounted,
  ref,
  shallowRef,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref
} from "vue";
import { CardOverlayManager, type OverlayToggleOptions } from "@/services/cardOverlayManager";
import {
  extractFavoriteCards,
  getFavoritesContext,
  getFavoritesGridContainer,
  type DetectedFavoriteCard
} from "@/services/favoritesDetector";
import { loadMoreFavorites, type LoadMoreResult } from "@/services/infiniteScrollService";
import { getProcessedCache, recordRemovedVideoIds } from "@/services/storageService";
import type { FavoriteVideo, VideoProcessingStatus } from "@/types/video";
import { debounce } from "@/utils/async";
import { DOM_ATTRS, TIMING } from "@/utils/constants";

export interface UseFavoritesScannerParams {
  enabled: MaybeRefOrGetter<boolean>;
  selectionMode: MaybeRefOrGetter<boolean>;
  selectedIds: MaybeRefOrGetter<ReadonlySet<string>>;
  /** Empêche de vider l'index pendant qu'un lot ouvre temporairement une modale vidéo/photo. */
  preserveDuringBatch?: MaybeRefOrGetter<boolean>;
  onToggleSelect: (videoId: string, options?: OverlayToggleOptions) => void;
  onDragRange: (
    startId: string,
    endId: string,
    shouldSelect: boolean,
    baseIds: ReadonlySet<string>
  ) => void;
}

export interface UseFavoritesScannerReturn {
  isAuthenticated: Ref<boolean>;
  isOwnProfile: Ref<boolean>;
  isFavoritesView: Ref<boolean>;
  profilePath: Ref<string | null>;
  gridContainer: Ref<HTMLElement | null>;
  videos: ComputedRef<FavoriteVideo[]>;
  removedIds: Ref<Set<string>>;
  loadingMore: Ref<boolean>;
  reachedEnd: Ref<boolean>;
  triggerLoadMore: () => Promise<LoadMoreResult>;
  updateVideoStatus: (
    videoId: string,
    status: VideoProcessingStatus,
    errorMessage?: string
  ) => void;
  markVideoRemoved: (videoId: string) => void;
  rescanNow: () => void;
}

/**
 * Composable Vue 3 observant le DOM TikTok (navigation SPA + chargement infini) pour :
 * - vérifier la session connectée et l'onglet Favoris du propre profil utilisateur ;
 * - exposer le conteneur de grille au-dessus duquel téléporter la barre d'outils ;
 * - maintenir la liste dédupliquée des vidéos favorites vérifiées ;
 * - synchroniser et nettoyer les overlays de sélection sur les miniatures.
 */
export function useFavoritesScanner(
  params: UseFavoritesScannerParams
): UseFavoritesScannerReturn {
  const isAuthenticated = ref(false);
  const isOwnProfile = ref(false);
  const isFavoritesView = ref(false);
  const profilePath = ref<string | null>(null);
  const gridContainer = shallowRef<HTMLElement | null>(null);
  const videoMap = shallowRef<Map<string, FavoriteVideo>>(new Map());
  const removedIds = shallowRef<Set<string>>(new Set());
  const loadingMore = ref(false);
  const reachedEnd = ref(false);

  let detectedCards: DetectedFavoriteCard[] = [];
  const overlayManager = new CardOverlayManager();

  const statusesMap = computed(() => {
    const map = new Map<string, VideoProcessingStatus>();
    for (const [id, video] of videoMap.value.entries()) {
      map.set(id, video.status);
    }
    return map;
  });

  const syncOverlays = (): void => {
    if (!toValue(params.enabled) || !getFavoritesContext().isFavoritesView) {
      overlayManager.cleanup();
      return;
    }
    overlayManager.sync({
      cards: detectedCards,
      selectionMode: toValue(params.selectionMode),
      selectedIds: toValue(params.selectedIds),
      statuses: statusesMap.value,
      onToggleSelect: params.onToggleSelect,
      onDragRange: params.onDragRange
    });
  };

  const rescanNow = (): void => {
    if (!toValue(params.enabled)) {
      isFavoritesView.value = false;
      gridContainer.value = null;
      detectedCards = [];
      overlayManager.cleanup();
      return;
    }

    const context = getFavoritesContext();
    isAuthenticated.value = context.isAuthenticated;
    isOwnProfile.value = context.isOwnProfile;
    if (profilePath.value !== context.profilePath) {
      profilePath.value = context.profilePath;
    }
    isFavoritesView.value = context.isFavoritesView;

    if (!context.isFavoritesView) {
      gridContainer.value = null;
      detectedCards = [];
      overlayManager.cleanup();
      if (!toValue(params.preserveDuringBatch) && videoMap.value.size > 0) {
        videoMap.value = new Map();
      }
      return;
    }

    const liveGrid = getFavoritesGridContainer();
    if (gridContainer.value !== liveGrid) {
      gridContainer.value = liveGrid;
    }

    const cards = extractFavoriteCards();
    detectedCards = cards;

    let changed = false;
    const next = new Map(videoMap.value);
    const now = Date.now();

    for (const { video } of cards) {
      const existing = next.get(video.id);
      const alreadyRemoved = removedIds.value.has(video.id);
      if (!existing) {
        next.set(video.id, {
          ...video,
          detectedAt: now,
          status: alreadyRemoved ? "removed" : "idle"
        });
        changed = true;
      } else {
        const needsRefresh =
          (video.thumbnailUrl && video.thumbnailUrl !== existing.thumbnailUrl) ||
          (alreadyRemoved && existing.status !== "removed");
        if (needsRefresh) {
          next.set(video.id, {
            ...existing,
            thumbnailUrl: video.thumbnailUrl ?? existing.thumbnailUrl,
            status: alreadyRemoved ? "removed" : existing.status
          });
          changed = true;
        }
      }
    }

    if (changed) {
      videoMap.value = next;
    }

    syncOverlays();
  };

  // Charge le cache local de reprise lorsqu'on accède à son propre profil.
  watch(
    [profilePath, isOwnProfile],
    ([currentPath, own], _prev, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });

      if (!currentPath || !own) {
        removedIds.value = new Set();
        return;
      }

      void getProcessedCache(currentPath).then((cachedIds) => {
        if (!active || cachedIds.length === 0) {
          return;
        }
        removedIds.value = new Set([...removedIds.value, ...cachedIds]);
        if (videoMap.value.size === 0) {
          return;
        }
        let changed = false;
        const next = new Map(videoMap.value);
        for (const id of cachedIds) {
          const item = next.get(id);
          if (item && item.status !== "removed") {
            next.set(id, { ...item, status: "removed", lastError: undefined });
            changed = true;
          }
        }
        if (changed) {
          videoMap.value = next;
        }
      }).catch(() => undefined);
    },
    { immediate: true }
  );

  // Re-synchronise les overlays à chaque changement d'état interactif.
  watch(
    [
      () => toValue(params.enabled),
      isFavoritesView,
      () => toValue(params.selectionMode),
      () => toValue(params.selectedIds),
      statusesMap
    ],
    () => {
      syncOverlays();
    }
  );

  // Démarre / arrête l'observation du DOM et des changements d'URL selon `enabled`.
  watch(
    () => toValue(params.enabled),
    (isEnabled, _prev, onCleanup) => {
      if (!isEnabled) {
        overlayManager.cleanup();
        isFavoritesView.value = false;
        gridContainer.value = null;
        return;
      }

      rescanNow();

      const debouncedScan = debounce(() => {
        rescanNow();
      }, TIMING.MUTATION_DEBOUNCE_MS);

      const isOwnNode = (node: Node): boolean => {
        if (!(node instanceof HTMLElement)) {
          return false;
        }
        return (
          node.id === DOM_ATTRS.ROOT_HOST_ID ||
          node.hasAttribute(DOM_ATTRS.CARD_OVERLAY) ||
          Boolean(node.closest(`[${DOM_ATTRS.CARD_OVERLAY}="true"]`))
        );
      };

      const observer = new MutationObserver((mutations) => {
        const hasExternalMutation = mutations.some((mutation) => {
          if (isOwnNode(mutation.target)) {
            return false;
          }
          if (mutation.type === "childList") {
            const touchedNodes = [
              ...Array.from(mutation.addedNodes),
              ...Array.from(mutation.removedNodes)
            ];
            if (touchedNodes.length > 0 && touchedNodes.every(isOwnNode)) {
              return false;
            }
          }
          return true;
        });

        if (hasExternalMutation) {
          debouncedScan();
        }
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-selected"]
      });

      let lastHref = window.location.href;
      const urlPollId = window.setInterval(() => {
        if (window.location.href !== lastHref) {
          lastHref = window.location.href;
          reachedEnd.value = false;
          rescanNow();
        }
      }, TIMING.URL_POLL_INTERVAL_MS);

      const onPopState = (): void => {
        reachedEnd.value = false;
        rescanNow();
      };
      window.addEventListener("popstate", onPopState);

      onCleanup(() => {
        debouncedScan.cancel();
        observer.disconnect();
        window.clearInterval(urlPollId);
        window.removeEventListener("popstate", onPopState);
        overlayManager.cleanup();
      });
    },
    { immediate: true }
  );

  onUnmounted(() => {
    overlayManager.cleanup();
  });

  const updateVideoStatus = (
    videoId: string,
    status: VideoProcessingStatus,
    errorMessage?: string
  ): void => {
    const existing = videoMap.value.get(videoId);
    if (!existing) {
      return;
    }
    const next = new Map(videoMap.value);
    next.set(videoId, {
      ...existing,
      status,
      lastError: status === "failed" ? errorMessage : undefined
    });
    videoMap.value = next;
  };

  const markVideoRemoved = (videoId: string): void => {
    if (!removedIds.value.has(videoId)) {
      const next = new Set(removedIds.value);
      next.add(videoId);
      removedIds.value = next;
    }
    if (profilePath.value) {
      void recordRemovedVideoIds(profilePath.value, [videoId]).catch(() => undefined);
    }
  };

  const triggerLoadMore = async (): Promise<LoadMoreResult> => {
    loadingMore.value = true;
    try {
      const known = new Set(videoMap.value.keys());
      const result = await loadMoreFavorites(known);
      rescanNow();
      reachedEnd.value = result.reachedEnd;
      return result;
    } finally {
      loadingMore.value = false;
    }
  };

  const videos = computed(() => Array.from(videoMap.value.values()));

  return {
    isAuthenticated,
    isOwnProfile,
    isFavoritesView,
    profilePath,
    gridContainer,
    videos,
    removedIds,
    loadingMore,
    reachedEnd,
    triggerLoadMore,
    updateVideoStatus,
    markVideoRemoved,
    rescanNow
  };
}
