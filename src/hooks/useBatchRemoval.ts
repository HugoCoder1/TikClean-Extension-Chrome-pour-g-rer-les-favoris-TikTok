import { computed, ref, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter, type Ref } from "vue";
import { BatchRemovalEngine } from "@/services/batchRemovalEngine";
import { TikTokSilentRemovalDriver } from "@/services/silentRemovalDriver";
import { appendSessionSummary } from "@/services/storageService";
import {
  TikTokNativeActionDriver,
  type FavoriteRemovalDriver
} from "@/services/tiktokActionDriver";
import type {
  FailedVideoEntry,
  RemovalProgress,
  SessionSummary
} from "@/types/removal";
import type { RemovalMode } from "@/types/settings";
import type { FavoriteVideo, VideoProcessingStatus } from "@/types/video";

function createInitialProgress(): RemovalProgress {
  return {
    phase: "idle",
    total: 0,
    processed: 0,
    succeeded: 0,
    failed: 0,
    currentVideoId: null,
    pauseReason: null,
    cooldownRemainingSec: null,
    startedAt: null,
    finishedAt: null,
    deferredByBatchLimit: 0
  };
}

export interface UseBatchRemovalParams {
  removalMode: MaybeRefOrGetter<RemovalMode>;
  delayMs: MaybeRefOrGetter<number>;
  maxBatchSize: MaybeRefOrGetter<number>;
  removedIds: MaybeRefOrGetter<ReadonlySet<string>>;
  onVideoStatus: (videoId: string, status: VideoProcessingStatus, errorMessage?: string) => void;
  onVideoRemoved: (videoId: string) => void;
  onSessionComplete: (summary: SessionSummary) => void;
}

export interface UseBatchRemovalReturn {
  progress: Ref<RemovalProgress>;
  failures: Ref<FailedVideoEntry[]>;
  queuedIds: Ref<Set<string>>;
  isRunning: ComputedRef<boolean>;
  isPaused: ComputedRef<boolean>;
  startBatch: (videos: readonly FavoriteVideo[]) => Promise<SessionSummary | null>;
  enqueueVideos: (videos: readonly FavoriteVideo[]) => number;
  pauseBatch: () => void;
  resumeBatch: () => void;
  stopBatch: () => void;
  resetSummary: () => void;
}

/**
 * Composable Vue 3 orchestrant le moteur de suppression progressive en masse :
 * sélection du pilote actif (`silent` sans ouverture de vidéo, ou `native_ui`),
 * pause, reprise, arrêt et journal d'échecs.
 */
export function useBatchRemoval(params: UseBatchRemovalParams): UseBatchRemovalReturn {
  const progress = ref<RemovalProgress>(createInitialProgress());
  const failures = ref<FailedVideoEntry[]>([]);
  const queuedIds = shallowRef<Set<string>>(new Set());

  const silentDriver = new TikTokSilentRemovalDriver();
  const nativeDriver = new TikTokNativeActionDriver();

  // Route dynamiquement chaque opération vers le pilote configuré par l'utilisateur.
  const activeDriver: FavoriteRemovalDriver = {
    removeFavoriteVideo: (videoId, signal) => {
      const mode = toValue(params.removalMode);
      return mode === "native_ui"
        ? nativeDriver.removeFavoriteVideo(videoId, signal)
        : silentDriver.removeFavoriteVideo(videoId, signal);
    }
  };

  const engine = new BatchRemovalEngine(activeDriver);

  watch(
    () => toValue(params.delayMs),
    (nextDelay) => {
      engine.setDelayMs(nextDelay);
    }
  );

  const startBatch = async (
    videos: readonly FavoriteVideo[]
  ): Promise<SessionSummary | null> => {
    if (engine.isRunning() || videos.length === 0) {
      return null;
    }

    failures.value = [];

    const summary = await engine.run({
      videos,
      alreadyRemovedIds: toValue(params.removedIds),
      delayMs: toValue(params.delayMs),
      maxBatchSize: toValue(params.maxBatchSize),
      onProgress: (nextProgress) => {
        progress.value = nextProgress;
        queuedIds.value = new Set(engine.getQueuedIds());
      },
      onVideoStatus: params.onVideoStatus,
      onVideoRemoved: params.onVideoRemoved,
      onFailure: (entry) => {
        failures.value = [...failures.value, entry];
      }
    });

    queuedIds.value = new Set();

    try {
      await appendSessionSummary(summary);
    } catch {
      // Une erreur de quota de stockage ne doit pas masquer le résultat final.
    }

    params.onSessionComplete(summary);
    return summary;
  };

  const enqueueVideos = (videos: readonly FavoriteVideo[]): number => {
    const added = engine.enqueue(videos);
    if (added > 0) {
      queuedIds.value = new Set(engine.getQueuedIds());
    }
    return added;
  };

  const pauseBatch = (): void => {
    engine.pause();
    if (progress.value.phase === "running") {
      progress.value = {
        ...progress.value,
        phase: "paused",
        pauseReason: "Mise en pause demandée (effective dès la fin de la vidéo en cours)."
      };
    }
  };

  const resumeBatch = (): void => {
    engine.resume();
  };

  const stopBatch = (): void => {
    engine.stop();
  };

  const resetSummary = (): void => {
    if (engine.isRunning()) {
      return;
    }
    progress.value = createInitialProgress();
    failures.value = [];
  };

  const isRunning = computed(
    () => progress.value.phase === "running" || progress.value.phase === "paused"
  );
  const isPaused = computed(() => progress.value.phase === "paused");

  return {
    progress,
    failures,
    queuedIds,
    isRunning,
    isPaused,
    startBatch,
    enqueueVideos,
    pauseBatch,
    resumeBatch,
    stopBatch,
    resetSummary
  };
}
