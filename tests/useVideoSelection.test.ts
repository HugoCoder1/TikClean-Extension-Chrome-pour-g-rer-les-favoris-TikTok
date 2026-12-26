import { effectScope, nextTick, ref } from "vue";
import { describe, expect, it } from "vitest";
import { useVideoSelection } from "@/hooks/useVideoSelection";
import type { FavoriteVideo } from "@/types/video";

function createVideo(
  id: string,
  status: FavoriteVideo["status"] = "idle",
  verifiedInFavoritesGrid = true
): FavoriteVideo {
  return {
    id,
    authorHandle: `@author_${id}`,
    mediaType: "video",
    url: `https://www.tiktok.com/@author_${id}/video/${id}`,
    thumbnailUrl: null,
    description: `Description ${id}`,
    verifiedInFavoritesGrid,
    detectedAt: 1,
    status
  };
}

describe("useVideoSelection (Vue 3 composable)", () => {
  it("gère sélection multiple, inversion, vérification favoris et conservation lors du chargement infini", async () => {
    const scope = effectScope();
    const videos = ref<FavoriteVideo[]>([
      createVideo("1"),
      createVideo("2"),
      createVideo("3", "removed"),
      createVideo("99", "idle", false)
    ]);

    const selection = scope.run(() => useVideoSelection(videos))!;

    try {
      // Seules les vidéos vérifiées en favoris et non retirées sont sélectionnables.
      expect(selection.selectableCount.value).toBe(2);

      selection.toggleVideo("1");
      expect(selection.selectedCount.value).toBe(1);
      expect(selection.selectedIds.value.has("1")).toBe(true);

      // Une vidéo non vérifiée en favoris ne peut pas être sélectionnée.
      selection.toggleVideo("99");
      expect(selection.selectedIds.value.has("99")).toBe(false);

      // Inversion : "1" est désélectionnée, "2" est sélectionnée, "3" et "99" restent exclues.
      selection.invertSelection();
      expect(Array.from(selection.selectedIds.value)).toEqual(["2"]);

      // Chargement infini : une nouvelle vidéo "4" arrive sans perdre la sélection de "2".
      videos.value = [...videos.value, createVideo("4")];
      await nextTick();
      expect(selection.selectableCount.value).toBe(3);
      expect(Array.from(selection.selectedIds.value)).toEqual(["2"]);

      // Tout sélectionner puis tout désélectionner.
      selection.selectAll();
      expect(selection.selectedCount.value).toBe(3);
      expect(selection.allSelectableSelected.value).toBe(true);

      selection.deselectAll();
      expect(selection.selectedCount.value).toBe(0);
    } finally {
      scope.stop();
    }
  });

  it("sélectionne et ajuste une plage par glisser (baseIds) et via Shift + clic", () => {
    const scope = effectScope();
    const videos = ref<FavoriteVideo[]>([
      createVideo("1"),
      createVideo("2"),
      createVideo("3", "removed"),
      createVideo("4"),
      createVideo("5")
    ]);

    const selection = scope.run(() => useVideoSelection(videos))!;

    try {
      // Shift + clic : sélectionne de "1" à "4" (en ignorant "3" retirée).
      selection.toggleVideo("1");
      selection.toggleVideo("4", { shiftKey: true });
      expect(Array.from(selection.selectedIds.value)).toEqual(["1", "2", "4"]);

      // Simulation d'un glisser depuis "2" jusqu'à "5" puis retour arrière sur "4".
      const baseIds = new Set<string>(["1"]);
      selection.selectRange("2", "5", true, baseIds);
      expect(Array.from(selection.selectedIds.value)).toEqual(["1", "2", "4", "5"]);

      selection.selectRange("2", "4", true, baseIds);
      expect(Array.from(selection.selectedIds.value)).toEqual(["1", "2", "4"]);

      // Glisser inverse (désélection de plage).
      selection.selectRange("2", "4", false, selection.selectedIds.value);
      expect(Array.from(selection.selectedIds.value)).toEqual(["1"]);
    } finally {
      scope.stop();
    }
  });
});

