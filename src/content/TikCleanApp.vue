<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import ConfirmRemovalDialog from "@/components/ConfirmRemovalDialog.vue";
import FloatingToolbar from "@/components/FloatingToolbar.vue";
import RemovalProgressPanel from "@/components/RemovalProgressPanel.vue";
import ToastContainer from "@/components/ToastContainer.vue";
import { useBatchRemoval } from "@/hooks/useBatchRemoval";
import { useFavoritesScanner } from "@/hooks/useFavoritesScanner";
import { useResolvedTheme } from "@/hooks/useResolvedTheme";
import { useSettings } from "@/hooks/useSettings";
import { useToast } from "@/hooks/useToast";
import { useVideoSelection, type ToggleVideoOptions } from "@/hooks/useVideoSelection";
import { refreshFavoritesTabNatively } from "@/services/favoritesDetector";
import { isExtensionContextValid } from "@/services/storageService";
import type { ActiveTabState, MessageResponse, RuntimeMessage } from "@/types/messages";
import type { SessionSummary } from "@/types/removal";
import { SETTINGS_BOUNDS } from "@/types/settings";
import { formatVideoCount } from "@/utils/format";

const { settings, updateSettings } = useSettings();
const resolvedTheme = useResolvedTheme(() => settings.value.theme);
const { toasts, pushToast, dismissToast } = useToast();

const confirmOpen = ref(false);
let toggleVideoHandler: (videoId: string, options?: ToggleVideoOptions) => void = () => undefined;
let dragRangeHandler: (
  startId: string,
  endId: string,
  shouldSelect: boolean,
  baseIds: ReadonlySet<string>
) => void = () => undefined;

const selectionModeRef = ref(false);
const selectedIdsRef = shallowRef<ReadonlySet<string>>(new Set());
const isBatchActiveRef = ref(false);

const scanner = useFavoritesScanner({
  enabled: () => settings.value.enabled,
  selectionMode: () => selectionModeRef.value,
  selectedIds: () => selectedIdsRef.value,
  preserveDuringBatch: () => isBatchActiveRef.value,
  onToggleSelect: (videoId, options) => toggleVideoHandler(videoId, options),
  onDragRange: (startId, endId, shouldSelect, baseIds) =>
    dragRangeHandler(startId, endId, shouldSelect, baseIds)
});

const selection = useVideoSelection(scanner.videos);
toggleVideoHandler = selection.toggleVideo;
dragRangeHandler = selection.selectRange;

watch(selection.selectionMode, (value) => {
  selectionModeRef.value = value;
});
watch(selection.selectedIds, (value) => {
  selectedIdsRef.value = value;
});

const handleSessionComplete = (summary: SessionSummary): void => {
  // Si au moins une vidéo a été retirée, demande à TikTok de recharger sa vraie liste
  // en faisant un aller-retour rapide d'onglet (sans F5 ni clignotement pendant le lot).
  if (summary.succeededCount > 0) {
    void refreshFavoritesTabNatively().finally(() => {
      scanner.rescanNow();
    });
  } else {
    scanner.rescanNow();
  }

  if (summary.stoppedEarly) {
    pushToast({
      variant: "warning",
      title: "Retrait arrêté",
      description: `${formatVideoCount(summary.succeededCount)} retirée${summary.succeededCount > 1 ? "s" : ""} avant l'arrêt.`
    });
    return;
  }

  if (summary.failedCount === 0) {
    pushToast({
      variant: "success",
      title: "Favoris mis à jour",
      description: `${formatVideoCount(summary.succeededCount)} retirée${summary.succeededCount > 1 ? "s" : ""} et vérifiée${summary.succeededCount > 1 ? "s" : ""}.`
    });
  } else {
    pushToast({
      variant: "warning",
      title: "Lot terminé avec des avertissements",
      description: `${summary.succeededCount} retirée(s), ${summary.failedCount} échec(s) détaillé(s) dans le panneau.`
    });
  }
};

const batch = useBatchRemoval({
  removalMode: () => settings.value.removalMode,
  delayMs: () => settings.value.delayMs,
  maxBatchSize: () => settings.value.maxBatchSize,
  removedIds: scanner.removedIds,
  onVideoStatus: scanner.updateVideoStatus,
  onVideoRemoved: (videoId) => {
    scanner.markVideoRemoved(videoId);
    selection.removeFromSelection(videoId);
  },
  onSessionComplete: handleSessionComplete
});

watch(
  batch.isRunning,
  (running) => {
    isBatchActiveRef.value = running;
  },
  { immediate: true }
);

// Quitte le mode sélection si l'extension est désactivée ou si l'utilisateur quitte les Favoris hors lot actif.
watch(
  [() => settings.value.enabled, scanner.isFavoritesView, batch.isRunning],
  ([enabled, isFavView, running]) => {
    if (!enabled || (!isFavView && !running)) {
      confirmOpen.value = false;
      if (selection.selectionMode.value) {
        selection.setSelectionMode(false);
      }
    }
  }
);

// Répond aux demandes d'état de la popup Chrome pour l'onglet TikTok actif.
const runtimeMessageListener = (
  message: RuntimeMessage,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: MessageResponse<ActiveTabState>) => void
): boolean => {
  if (message?.type !== "TIKCLEAN_GET_TAB_STATE") {
    return false;
  }
  sendResponse({
    ok: true,
    data: {
      isTikTokPage: true,
      isAuthenticated: scanner.isAuthenticated.value,
      isOwnProfile: scanner.isOwnProfile.value,
      isFavoritesView: scanner.isFavoritesView.value,
      selectionMode: selection.selectionMode.value,
      detectedCount: scanner.videos.value.length,
      selectedCount: selection.selectedCount.value,
      removedInSessionCount: scanner.removedIds.value.size
    }
  });
  return false;
};

onMounted(() => {
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(runtimeMessageListener);
  }
});

onUnmounted(() => {
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.removeListener(runtimeMessageListener);
  }
});

const handleLoadMore = async (): Promise<void> => {
  const result = await scanner.triggerLoadMore();
  if (result.addedCount > 0) {
    pushToast({
      variant: "info",
      title: `${formatVideoCount(result.addedCount)} chargée${result.addedCount > 1 ? "s" : ""}`,
      description: `Total détecté : ${formatVideoCount(result.totalLoaded)}. Vos sélections existantes sont conservées.`
    });
  } else {
    pushToast({
      variant: "info",
      title: "Aucune nouvelle vidéo détectée",
      description:
        "Vous semblez avoir atteint la fin de la liste ou TikTok n'a pas encore chargé d'éléments supplémentaires."
    });
  }
};

const handleConfirmedRemoval = async (): Promise<void> => {
  confirmOpen.value = false;
  const verifiedSelection = selection.selectedVideos.value.filter(
    (video) => video.verifiedInFavoritesGrid && video.status !== "removed"
  );
  if (verifiedSelection.length === 0) {
    return;
  }
  await batch.startBatch(verifiedSelection);
};

const handleSelectFailedVideos = (failedIds: string[]): void => {
  selection.setSelectionMode(true);
  selection.selectSpecificIds(failedIds);
  pushToast({
    variant: "info",
    title: "Échecs resélectionnés",
    description: `${formatVideoCount(failedIds.length)} sélectionnée${failedIds.length > 1 ? "s" : ""} pour une nouvelle tentative.`
  });
};

const handleOpenOptions = (): void => {
  if (!isExtensionContextValid()) {
    pushToast({
      variant: "warning",
      title: "Extension mise à jour",
      description: "Actualisez la page TikTok (F5) pour réactiver TikClean."
    });
    return;
  }
  void chrome.runtime
    .sendMessage({ type: "TIKCLEAN_OPEN_OPTIONS" } satisfies RuntimeMessage)
    .catch(() => undefined);
};

const handleIncreaseDelay = (): void => {
  const nextDelay = Math.min(SETTINGS_BOUNDS.MAX_DELAY_MS, settings.value.delayMs + 1000);
  if (nextDelay === settings.value.delayMs) {
    return;
  }
  void updateSettings({ delayMs: nextDelay });
};

const pendingEnqueueVideos = computed(() => {
  if (!batch.isRunning.value) {
    return [];
  }
  return selection.selectedVideos.value.filter(
    (video) =>
      video.verifiedInFavoritesGrid &&
      video.status !== "removed" &&
      !batch.queuedIds.value.has(video.id)
  );
});

const handleEnqueueSelected = (): void => {
  const added = batch.enqueueVideos(pendingEnqueueVideos.value);
  if (added > 0) {
    pushToast({
      variant: "info",
      title: "Ajouté au lot en cours",
      description: `${formatVideoCount(added)} ajoutée${added > 1 ? "s" : ""} à la file d'attente.`
    });
  }
};

const showToolbar = computed(() => settings.value.enabled && scanner.isFavoritesView.value);
const showOverlayShell = computed(
  () =>
    settings.value.enabled &&
    (scanner.isFavoritesView.value ||
      batch.isRunning.value ||
      batch.progress.value.phase !== "idle" ||
      toasts.value.length > 0)
);
const themeClass = computed(() => (resolvedTheme.value === "dark" ? "dark" : ""));
</script>

<template>
  <div v-if="showOverlayShell" :class="themeClass">
    <div class="pointer-events-none fixed inset-0 z-[2147483000] font-sans text-zinc-900 dark:text-zinc-50">
      <FloatingToolbar
        v-if="showToolbar"
        :selection-mode="selection.selectionMode.value"
        :detected-count="scanner.videos.value.length"
        :selectable-count="selection.selectableCount.value"
        :selected-count="selection.selectedCount.value"
        :removed-in-session-count="scanner.removedIds.value.size"
        :loading-more="scanner.loadingMore.value"
        :reached-end="scanner.reachedEnd.value"
        :is-batch-running="batch.isRunning.value"
        :pending-enqueue-count="pendingEnqueueVideos.length"
        :confirm-before-remove="settings.confirmBeforeRemove"
        @toggle-selection-mode="selection.toggleSelectionMode"
        @select-all="selection.selectAll"
        @deselect-all="selection.deselectAll"
        @invert-selection="selection.invertSelection"
        @load-more="handleLoadMore"
        @request-remove="confirmOpen = true"
        @quick-confirmed-remove="handleConfirmedRemoval"
        @enqueue-selected="handleEnqueueSelected"
        @open-options="handleOpenOptions"
      />

      <ConfirmRemovalDialog
        :open="confirmOpen"
        :selected-count="selection.selectedCount.value"
        :max-batch-size="settings.maxBatchSize"
        :delay-ms="settings.delayMs"
        :removal-mode="settings.removalMode"
        @cancel="confirmOpen = false"
        @confirm="handleConfirmedRemoval"
      />

      <RemovalProgressPanel
        :progress="batch.progress.value"
        :failures="batch.failures.value"
        :delay-ms="settings.delayMs"
        @pause="batch.pauseBatch"
        @resume="batch.resumeBatch"
        @stop="batch.stopBatch"
        @close-summary="batch.resetSummary"
        @increase-delay="handleIncreaseDelay"
        @select-failed-videos="handleSelectFailedVideos"
      />

      <ToastContainer :toasts="toasts" @dismiss="dismissToast" />
    </div>
  </div>
</template>
