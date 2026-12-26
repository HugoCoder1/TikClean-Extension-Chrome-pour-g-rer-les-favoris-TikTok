import { computed, ref, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter, type Ref } from "vue";
import type { FavoriteVideo } from "@/types/video";

export interface UseVideoSelectionReturn {
  selectionMode: Ref<boolean>;
  selectedIds: Ref<Set<string>>;
  selectedVideos: ComputedRef<FavoriteVideo[]>;
  selectedCount: ComputedRef<number>;
  selectableCount: ComputedRef<number>;
  allSelectableSelected: ComputedRef<boolean>;
  setSelectionMode: (active: boolean) => void;
  toggleSelectionMode: () => void;
  toggleVideo: (videoId: string) => void;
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
 * - Préserve intégralement les sélections en cours lors du chargement infini de nouvelles vidéos.
 */
export function useVideoSelection(
  videosSource: MaybeRefOrGetter<readonly FavoriteVideo[]>
): UseVideoSelectionReturn {
  const selectionMode = ref(false);
  const selectedIds = shallowRef<Set<string>>(new Set());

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
  };

  const toggleSelectionMode = (): void => {
    selectionMode.value = !selectionMode.value;
  };

  const toggleVideo = (videoId: string): void => {
    if (!selectableIdSet.value.has(videoId)) {
      return;
    }
    const next = new Set(selectedIds.value);
    if (next.has(videoId)) {
      next.delete(videoId);
    } else {
      next.add(videoId);
    }
    selectedIds.value = next;
  };

  const selectAll = (): void => {
    selectedIds.value = new Set(selectableVideos.value.map((video) => video.id));
  };

  const deselectAll = (): void => {
    selectedIds.value = new Set();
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
    selectAll,
    deselectAll,
    invertSelection,
    selectSpecificIds,
    removeFromSelection
  };
}
