import { computed, ref, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter, type Ref } from "vue";
import type { FavoriteVideo } from "@/types/video";

export interface ToggleVideoOptions {
  /** Si true, sélectionne la plage complète depuis la dernière carte cliquée (Shift + clic). */
  shiftKey?: boolean;
}

export interface UseVideoSelectionReturn {
  selectionMode: Ref<boolean>;
  selectedIds: Ref<Set<string>>;
  selectedVideos: ComputedRef<FavoriteVideo[]>;
  selectedCount: ComputedRef<number>;
  selectableCount: ComputedRef<number>;
  allSelectableSelected: ComputedRef<boolean>;
  setSelectionMode: (active: boolean) => void;
  toggleSelectionMode: () => void;
  toggleVideo: (videoId: string, options?: ToggleVideoOptions) => void;
  selectRange: (
    startId: string,
    endId: string,
    shouldSelect: boolean,
    baseIds?: ReadonlySet<string>
  ) => void;
  selectAll: () => void;
  deselectAll: () => void;
  invertSelection: () => void;
  selectSpecificIds: (ids: readonly string[]) => void;
  removeFromSelection: (videoId: string) => void;
}

/**
 * Composable Vue 3 gérant la sélection multiple des vidéos favorites vérifiées.
 *
 * - Exclut automatiquement les vidéos déjà retirées ou non vérifiées dans la grille Favoris.
 * - Prend en charge la sélection par plage (glisser comme Photos sur iPhone + Shift + clic).
 * - Préserve intégralement les sélections en cours lors du chargement infini de nouvelles vidéos.
 */
export function useVideoSelection(
  videosSource: MaybeRefOrGetter<readonly FavoriteVideo[]>
): UseVideoSelectionReturn {
  const selectionMode = ref(false);
  const selectedIds = shallowRef<Set<string>>(new Set());
  const lastToggledId = ref<string | null>(null);

  const selectableVideos = computed(() =>
    toValue(videosSource).filter(
      (video) => video.verifiedInFavoritesGrid && video.status !== "removed"
    )
  );

  const selectableIdSet = computed(
    () => new Set(selectableVideos.value.map((video) => video.id))
  );

  // Nettoie automatiquement de la sélection toute vidéo venant d'être confirmée comme retirée.
  watch(selectableIdSet, (validIds) => {
    if (selectedIds.value.size === 0) {
      return;
    }
    let changed = false;
    const next = new Set<string>();
    for (const id of selectedIds.value) {
      if (validIds.has(id)) {
        next.add(id);
      } else {
        changed = true;
      }
    }
    if (changed) {
      selectedIds.value = next;
    }
  });

  const setSelectionMode = (active: boolean): void => {
    selectionMode.value = active;
    if (!active) {
      lastToggledId.value = null;
    }
  };

  const toggleSelectionMode = (): void => {
    setSelectionMode(!selectionMode.value);
  };

  /**
   * Applique une sélection ou désélection sur la plage ordonnée `[startId, endId]`.
   * Passer `baseIds` (instantané avant le début du glisser) permet de réduire la plage
   * en revenant en arrière pendant le glisser, exactement comme dans l'app Photos d'iOS.
   */
  const selectRange = (
    startId: string,
    endId: string,
    shouldSelect: boolean,
    baseIds?: ReadonlySet<string>
  ): void => {
    const ordered = selectableVideos.value;
    const startIndex = ordered.findIndex((video) => video.id === startId);
    const endIndex = ordered.findIndex((video) => video.id === endId);
    if (startIndex === -1 || endIndex === -1) {
      return;
    }

    const from = Math.min(startIndex, endIndex);
    const to = Math.max(startIndex, endIndex);
    const next = new Set<string>(baseIds ?? selectedIds.value);

    for (let i = from; i <= to; i += 1) {
      const video = ordered[i];
      if (!video) {
        continue;
      }
      if (shouldSelect) {
        next.add(video.id);
      } else {
        next.delete(video.id);
      }
    }

    selectedIds.value = next;
    lastToggledId.value = endId;
  };

  const toggleVideo = (videoId: string, options?: ToggleVideoOptions): void => {
    if (!selectableIdSet.value.has(videoId)) {
      return;
    }

    if (options?.shiftKey && lastToggledId.value && selectableIdSet.value.has(lastToggledId.value)) {
      selectRange(lastToggledId.value, videoId, true);
      return;
    }

    const next = new Set(selectedIds.value);
    if (next.has(videoId)) {
      next.delete(videoId);
    } else {
      next.add(videoId);
    }
    selectedIds.value = next;
    lastToggledId.value = videoId;
  };

  const selectAll = (): void => {
    selectedIds.value = new Set(selectableVideos.value.map((video) => video.id));
  };

  const deselectAll = (): void => {
    selectedIds.value = new Set();
    lastToggledId.value = null;
  };

  const invertSelection = (): void => {
    const next = new Set<string>();
    for (const video of selectableVideos.value) {
      if (!selectedIds.value.has(video.id)) {
        next.add(video.id);
      }
    }
    selectedIds.value = next;
  };

  const selectSpecificIds = (ids: readonly string[]): void => {
    const next = new Set<string>();
    for (const id of ids) {
      if (selectableIdSet.value.has(id)) {
        next.add(id);
      }
    }
    selectedIds.value = next;
  };

  const removeFromSelection = (videoId: string): void => {
    if (!selectedIds.value.has(videoId)) {
      return;
    }
    const next = new Set(selectedIds.value);
    next.delete(videoId);
    selectedIds.value = next;
  };

  const selectedVideos = computed(() =>
    selectableVideos.value.filter((video) => selectedIds.value.has(video.id))
  );
  const selectableCount = computed(() => selectableVideos.value.length);
  const selectedCount = computed(() => selectedVideos.value.length);
  const allSelectableSelected = computed(
    () => selectableCount.value > 0 && selectedCount.value === selectableCount.value
  );

  return {
    selectionMode,
    selectedIds,
    selectedVideos,
    selectedCount,
    selectableCount,
    allSelectableSelected,
    setSelectionMode,
    toggleSelectionMode,
    toggleVideo,
    selectRange,
    selectAll,
    deselectAll,
    invertSelection,
    selectSpecificIds,
    removeFromSelection
  };
}
