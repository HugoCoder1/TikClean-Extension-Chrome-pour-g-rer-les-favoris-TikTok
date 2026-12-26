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
  /** Durée de pause automatique (en secondes) sur HTTP 429 avant reprise (défaut : 45 s). */
  rateLimitCooldownSec?: number;
  onProgress: (progress: RemovalProgress) => void;
  onVideoStatus: (videoId: string, status: VideoProcessingStatus, errorMessage?: string) => void;
  onFailure: (entry: FailedVideoEntry) => void;
  onVideoRemoved: (videoId: string) => void;
}

const DEFAULT_RATE_LIMIT_COOLDOWN_SEC = 45;
const MAX_CONSECUTIVE_RATE_LIMITS = 3;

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
  private activeDelayMs = 1800;
  private activeQueue: FavoriteVideo[] = [];
  private queuedIds = new Set<string>();
  private activeAlreadyRemovedIds: ReadonlySet<string> = new Set();
  private activeProgress: RemovalProgress | null = null;
  private activeEmitProgress: (() => void) | null = null;

  public constructor(driver: FavoriteRemovalDriver) {
    this.driver = driver;
  }

  public isRunning(): boolean {
    return this.running;
  }

  /** Retourne les identifiants actuellement présents dans la file du lot en cours. */
  public getQueuedIds(): ReadonlySet<string> {
    return this.queuedIds;
  }

  /**
   * Ajoute dynamiquement de nouvelles vidéos à la file d'attente du lot en cours.
   * Les vidéos déjà en file, déjà retirées ou en doublon sont ignorées automatiquement.
   */
  public enqueue(videos: readonly FavoriteVideo[]): number {
    if (!this.running || this.abortController?.signal.aborted || !this.activeProgress) {
      return 0;
    }

    let added = 0;
    for (const video of videos) {
      if (
        this.queuedIds.has(video.id) ||
        this.activeAlreadyRemovedIds.has(video.id) ||
        video.status === "removed"
      ) {
        continue;
      }
      this.queuedIds.add(video.id);
      this.activeQueue.push(video);
      added += 1;
    }

    if (added > 0) {
      this.activeProgress.total = this.activeQueue.length;
      this.activeEmitProgress?.();
    }

    return added;
  }

  /** Met à jour le délai entre deux vidéos à la volée (ex. après une pause HTTP 429). */
  public setDelayMs(delayMs: number): void {
    if (Number.isFinite(delayMs) && delayMs >= 0) {
      this.activeDelayMs = Math.round(delayMs);
    }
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
    this.activeDelayMs = options.delayMs;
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

    this.activeQueue = [...queue];
    this.queuedIds = new Set(queue.map((video) => video.id));
    this.activeAlreadyRemovedIds = options.alreadyRemovedIds;

    const progress: RemovalProgress = {
      phase: "running",
      total: this.activeQueue.length,
      processed: 0,
      succeeded: 0,
      failed: 0,
      currentVideoId: null,
      pauseReason: null,
      cooldownRemainingSec: null,
      startedAt,
      finishedAt: null,
      deferredByBatchLimit
    };

    const emitProgress = (): void => {
      options.onProgress({ ...progress });
    };

    this.activeProgress = progress;
    this.activeEmitProgress = emitProgress;

    emitProgress();

    let stoppedEarly = false;
    let consecutiveRateLimits = 0;
    const cooldownSec = options.rateLimitCooldownSec ?? DEFAULT_RATE_LIMIT_COOLDOWN_SEC;

    try {
      for (let index = 0; index < this.activeQueue.length; index += 1) {
        const video = this.activeQueue[index];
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
        progress.cooldownRemainingSec = null;
        progress.currentVideoId = video.id;
        emitProgress();

        options.onVideoStatus(video.id, "removing");
        const result = await this.driver.removeFavoriteVideo(video.id, signal);

        if (result.errorCode === "STOPPED_BY_USER" || signal.aborted) {
          options.onVideoStatus(video.id, "idle");
          stoppedEarly = true;
          break;
        }

        if (result.errorCode === "RATE_LIMITED") {
          options.onVideoStatus(video.id, "idle");
          consecutiveRateLimits += 1;

          // Après plusieurs HTTP 429 consécutifs sans succès, repasse en pause manuelle.
          if (consecutiveRateLimits > MAX_CONSECUTIVE_RATE_LIMITS) {
            this.isPaused = true;
            this.pauseReason =
              "TikTok continue de limiter la cadence. Patientez quelques minutes puis cliquez sur Reprendre.";
            progress.phase = "paused";
            progress.pauseReason = this.pauseReason;
            progress.cooldownRemainingSec = null;
            emitProgress();
            await this.waitIfPaused(progress, emitProgress, signal);
            if (signal.aborted) {
              stoppedEarly = true;
              break;
            }
            consecutiveRateLimits = 0;
            index -= 1;
            continue;
          }

          await this.waitCooldown(cooldownSec, progress, emitProgress, signal);
          if (signal.aborted) {
            stoppedEarly = true;
            break;
          }
          // Rejoue cette vidéo une fois la pause de récupération terminée.
          index -= 1;
          continue;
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
          progress.cooldownRemainingSec = null;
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

        consecutiveRateLimits = 0;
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
        const isLast = index === this.activeQueue.length - 1;
        if (!isLast && !signal.aborted) {
          await this.waitIfPaused(progress, emitProgress, signal);
          if (signal.aborted) {
            stoppedEarly = true;
            break;
          }
          try {
            await sleep(this.activeDelayMs, signal);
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
      progress.cooldownRemainingSec = null;
      progress.phase = stoppedEarly ? "stopped" : "completed";
      this.running = false;
      this.isPaused = false;
      this.abortController = null;
      emitProgress();
    }

    const totalRequested = this.activeQueue.length;
    this.activeQueue = [];
    this.queuedIds = new Set();
    this.activeAlreadyRemovedIds = new Set();
    this.activeProgress = null;
    this.activeEmitProgress = null;

    return {
      id: `session_${startedAt}_${Math.random().toString(36).slice(2, 8)}`,
      startedAt,
      finishedAt: progress.finishedAt ?? Date.now(),
      totalRequested,
      succeededCount: progress.succeeded,
      failedCount: progress.failed,
      stoppedEarly,
      failures
    };
  }

  /**
   * Pause automatique à compte à rebours suite à un HTTP 429 de TikTok.
   * L'utilisateur peut interrompre le compte à rebours à tout moment avec `resume()` ou `stop()`.
   */
  private async waitCooldown(
    totalSeconds: number,
    progress: RemovalProgress,
    emitProgress: () => void,
    signal: AbortSignal
  ): Promise<void> {
    this.isPaused = true;
    progress.phase = "paused";
    progress.pauseReason =
      "Pause de récupération (limite de cadence TikTok). Reprise automatique à la fin du compte à rebours.";

    for (let remaining = Math.max(0, Math.ceil(totalSeconds)); remaining > 0; remaining -= 1) {
      if (!this.isPaused || signal.aborted) {
        break;
      }
      progress.cooldownRemainingSec = remaining;
      emitProgress();

      await new Promise<void>((resolve) => {
        const timerId = window.setTimeout(() => {
          cleanup();
          resolve();
        }, 1000);

        const onWake = (): void => {
          window.clearTimeout(timerId);
          cleanup();
          resolve();
        };

        const cleanup = (): void => {
          signal.removeEventListener("abort", onWake);
          if (this.resumeResolver === onWake) {
            this.resumeResolver = null;
          }
        };

        signal.addEventListener("abort", onWake, { once: true });
        this.resumeResolver = onWake;
      });
    }

    this.isPaused = false;
    this.pauseReason = null;
    progress.cooldownRemainingSec = null;
    emitProgress();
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

