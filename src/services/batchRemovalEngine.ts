import type {
  FailedVideoEntry,
  RemovalProgress,
  SessionSummary
} from "@/types/removal";
import type { FavoriteVideo, VideoProcessingStatus } from "@/types/video";
import { sleep } from "@/utils/async";
import type { FavoriteRemovalDriver } from "./tiktokActionDriver";

export interface BatchRunOptions {
  videos: readonly FavoriteVideo[];
  alreadyRemovedIds: ReadonlySet<string>;
  delayMs: number;
  maxBatchSize: number;
  onProgress: (progress: RemovalProgress) => void;
  onVideoStatus: (videoId: string, status: VideoProcessingStatus, errorMessage?: string) => void;
  onFailure: (entry: FailedVideoEntry) => void;
  onVideoRemoved: (videoId: string) => void;
}

/**
 * Moteur d'orchestration de la suppression progressive des favoris.
 *
 * Garanties métier :
 * - Traitement strictement séquentiel (jamais deux modales ouvertes simultanément).
 * - Exclusion automatique des vidéos déjà marquées comme retirées (reprise sûre sans doublon).
 * - Respect de `maxBatchSize` et `delayMs`.
 * - Contrôle fin : pause, reprise (y compris après pause automatique sur captcha) et arrêt définitif.
 */
export class BatchRemovalEngine {
  private readonly driver: FavoriteRemovalDriver;
  private abortController: AbortController | null = null;
  private isPaused = false;
  private pauseReason: string | null = null;
  private resumeResolver: (() => void) | null = null;
  private running = false;

  public constructor(driver: FavoriteRemovalDriver) {
    this.driver = driver;
  }

  public isRunning(): boolean {
    return this.running;
  }

  /** Met le lot courant en pause entre deux vidéos (ou immédiatement si en attente). */
  public pause(reason = "Traitement mis en pause par l'utilisateur."): void {
    if (!this.running || this.isPaused) {
      return;
    }
    this.isPaused = true;
    this.pauseReason = reason;
  }

  /** Reprend un lot précédemment mis en pause. */
  public resume(): void {
    if (!this.running || !this.isPaused) {
      return;
    }
    this.isPaused = false;
    this.pauseReason = null;
    if (this.resumeResolver) {
      const resolve = this.resumeResolver;
      this.resumeResolver = null;
      resolve();
    }
  }

  /** Arrête définitivement le lot en cours en annulant les temporisations actives. */
  public stop(): void {
    if (!this.running) {
      return;
    }
    this.isPaused = false;
    this.pauseReason = null;
    this.abortController?.abort();
    if (this.resumeResolver) {
      const resolve = this.resumeResolver;
      this.resumeResolver = null;
      resolve();
    }
  }

  /** Exécute un lot de suppression et retourne le résumé final de la session. */
  public async run(options: BatchRunOptions): Promise<SessionSummary> {
    if (this.running) {
      throw new Error("Un lot de suppression est déjà en cours d'exécution.");
    }

    this.running = true;
    this.isPaused = false;
    this.pauseReason = null;
    this.abortController = new AbortController();
    const { signal } = this.abortController;

    // Filtre strictement les vidéos déjà retirées pour empêcher tout retrait accidentel en double.
    const eligibleVideos = options.videos.filter(
      (video) => !options.alreadyRemovedIds.has(video.id) && video.status !== "removed"
    );

    const queue = eligibleVideos.slice(0, options.maxBatchSize);
    const deferredByBatchLimit = Math.max(0, eligibleVideos.length - queue.length);
    const startedAt = Date.now();
    const failures: FailedVideoEntry[] = [];

    const progress: RemovalProgress = {
      phase: "running",
      total: queue.length,
      processed: 0,
      succeeded: 0,
      failed: 0,
      currentVideoId: null,
      pauseReason: null,
      startedAt,
      finishedAt: null,
      deferredByBatchLimit
    };

    const emitProgress = (): void => {
      options.onProgress({ ...progress });
    };

    emitProgress();

    let stoppedEarly = false;

    try {
      for (let index = 0; index < queue.length; index += 1) {
        const video = queue[index];
        if (!video) {
          continue;
        }

        if (signal.aborted) {
          stoppedEarly = true;
          break;
        }

        await this.waitIfPaused(progress, emitProgress, signal);
        if (signal.aborted) {
          stoppedEarly = true;
          break;
        }

        progress.phase = "running";
        progress.pauseReason = null;
        progress.currentVideoId = video.id;
        emitProgress();

        options.onVideoStatus(video.id, "removing");
        const result = await this.driver.removeFavoriteVideo(video.id, signal);

        if (result.errorCode === "STOPPED_BY_USER" || signal.aborted) {
          options.onVideoStatus(video.id, "idle");
          stoppedEarly = true;
          break;
        }

        if (result.errorCode === "CAPTCHA_DETECTED") {
          // Pause automatique sans compter la vidéo en échec définitif :
          // après validation manuelle du captcha, l'utilisateur pourra la retenter à la reprise.
          options.onVideoStatus(video.id, "idle");
          this.isPaused = true;
          this.pauseReason =
            result.errorMessage ??
            "Vérification TikTok détectée. Résolvez-la puis cliquez sur Reprendre.";
          progress.phase = "paused";
          progress.pauseReason = this.pauseReason;
          emitProgress();

          await this.waitIfPaused(progress, emitProgress, signal);
          if (signal.aborted) {
            stoppedEarly = true;
            break;
          }
          // Rejoue cet index après reprise de l'utilisateur.
          index -= 1;
          continue;
        }

        progress.processed += 1;

        if (result.success) {
          progress.succeeded += 1;
          options.onVideoStatus(video.id, "removed");
          options.onVideoRemoved(video.id);
        } else {
          progress.failed += 1;
          const failureEntry: FailedVideoEntry = {
            videoId: video.id,
            authorHandle: video.authorHandle,
            url: video.url,
            description: video.description,
            code: result.errorCode ?? "UNEXPECTED_ERROR",
            message:
              result.errorMessage ??
              "Impossible de confirmer le retrait de cette vidéo des favoris.",
            timestamp: Date.now()
          };
          failures.push(failureEntry);
          options.onVideoStatus(video.id, "failed", failureEntry.message);
          options.onFailure(failureEntry);
        }

        emitProgress();

        // Applique le délai configurable entre deux opérations consécutives.
        const isLast = index === queue.length - 1;
        if (!isLast && !signal.aborted) {
          await this.waitIfPaused(progress, emitProgress, signal);
          if (signal.aborted) {
            stoppedEarly = true;
            break;
          }
          try {
            await sleep(options.delayMs, signal);
          } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") {
              stoppedEarly = true;
              break;
            }
            throw error;
          }
        }
      }
    } finally {
      const finishedAt = Date.now();
      progress.currentVideoId = null;
      progress.finishedAt = finishedAt;
      progress.pauseReason = null;
      progress.phase = stoppedEarly ? "stopped" : "completed";
      this.running = false;
      this.isPaused = false;
      this.abortController = null;
      emitProgress();
    }

    return {
      id: `session_${startedAt}_${Math.random().toString(36).slice(2, 8)}`,
      startedAt,
      finishedAt: progress.finishedAt ?? Date.now(),
      totalRequested: queue.length,
      succeededCount: progress.succeeded,
      failedCount: progress.failed,
      stoppedEarly,
      failures
    };
  }

  private async waitIfPaused(
    progress: RemovalProgress,
    emitProgress: () => void,
    signal: AbortSignal
  ): Promise<void> {
    if (!this.isPaused || signal.aborted) {
      return;
    }

    progress.phase = "paused";
    progress.pauseReason = this.pauseReason;
    emitProgress();

    await new Promise<void>((resolve) => {
      const onAbort = (): void => {
        this.resumeResolver = null;
        resolve();
      };
      signal.addEventListener("abort", onAbort, { once: true });
      this.resumeResolver = () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      };
    });
  }
}

