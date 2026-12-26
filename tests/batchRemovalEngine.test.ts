import { describe, expect, it, vi } from "vitest";
import { BatchRemovalEngine } from "@/services/batchRemovalEngine";
import { sanitizeSettings } from "@/services/storageService";
import type { FavoriteRemovalDriver } from "@/services/tiktokActionDriver";
import type { RemovalProgress, SingleRemovalResult } from "@/types/removal";
import { SETTINGS_BOUNDS } from "@/types/settings";
import type { FavoriteVideo } from "@/types/video";

function makeVideo(id: string): FavoriteVideo {
  return {
    id,
    authorHandle: `@user_${id}`,
    mediaType: "video",
    url: `https://www.tiktok.com/@user_${id}/video/${id}`,
    thumbnailUrl: null,
    description: `Vidéo ${id}`,
    verifiedInFavoritesGrid: true,
    detectedAt: Date.now(),
    status: "idle"
  };
}

describe("BatchRemovalEngine", () => {
  it("ignore les vidéos déjà retirées, respecte maxBatchSize et remonte les échecs", async () => {
    const driver: FavoriteRemovalDriver = {
      removeFavoriteVideo: vi.fn(async (videoId: string): Promise<SingleRemovalResult> => {
        if (videoId === "3") {
          return {
            videoId,
            success: false,
            errorCode: "TOGGLE_NOT_CONFIRMED",
            errorMessage: "Changement d'état non confirmé"
          };
        }
        return { videoId, success: true };
      })
    };

    const engine = new BatchRemovalEngine(driver);
    const statuses: Array<[string, string]> = [];
    const removed: string[] = [];
    let lastProgress: RemovalProgress | null = null;

    const summary = await engine.run({
      videos: [makeVideo("1"), makeVideo("2"), makeVideo("3"), makeVideo("4")],
      alreadyRemovedIds: new Set(["1"]),
      delayMs: 5,
      maxBatchSize: 2,
      onProgress: (p) => {
        lastProgress = p;
      },
      onVideoStatus: (id, status) => statuses.push([id, status]),
      onVideoRemoved: (id) => removed.push(id),
      onFailure: () => undefined
    });

    // La vidéo 1 est ignorée (déjà retirée), 2 et 3 sont traitées (maxBatchSize = 2), 4 est différée.
    expect(summary.totalRequested).toBe(2);
    expect(summary.succeededCount).toBe(1);
    expect(summary.failedCount).toBe(1);
    expect(summary.stoppedEarly).toBe(false);
    expect(removed).toEqual(["2"]);
    expect(summary.failures[0]?.videoId).toBe("3");
    expect(lastProgress).not.toBeNull();
    expect(lastProgress!.deferredByBatchLimit).toBe(1);
    expect(statuses).toContainEqual(["2", "removed"]);
    expect(statuses).toContainEqual(["3", "failed"]);
  });

  it("met en pause automatiquement sur CAPTCHA_DETECTED puis rejoue la vidéo après reprise", async () => {
    let attemptsOnFirst = 0;
    const engineRef: { instance: BatchRemovalEngine | null } = { instance: null };

    const driver: FavoriteRemovalDriver = {
      removeFavoriteVideo: vi.fn(async (videoId: string): Promise<SingleRemovalResult> => {
        if (videoId === "10" && attemptsOnFirst === 0) {
          attemptsOnFirst += 1;
          window.setTimeout(() => engineRef.instance?.resume(), 25);
          return {
            videoId,
            success: false,
            errorCode: "CAPTCHA_DETECTED",
            errorMessage: "Captcha détecté"
          };
        }
        return { videoId, success: true };
      })
    };

    const engine = new BatchRemovalEngine(driver);
    engineRef.instance = engine;

    const phases: string[] = [];
    const summary = await engine.run({
      videos: [makeVideo("10")],
      alreadyRemovedIds: new Set(),
      delayMs: 5,
      maxBatchSize: 10,
      onProgress: (p) => phases.push(p.phase),
      onVideoStatus: () => undefined,
      onVideoRemoved: () => undefined,
      onFailure: () => undefined
    });

    expect(phases).toContain("paused");
    expect(summary.succeededCount).toBe(1);
    expect(summary.failedCount).toBe(0);
    expect(driver.removeFavoriteVideo).toHaveBeenCalledTimes(2);
  });

  it("s'arrête proprement lorsque stop() est appelé en cours de lot", async () => {
    const engineRef: { instance: BatchRemovalEngine | null } = { instance: null };

    const driver: FavoriteRemovalDriver = {
      removeFavoriteVideo: vi.fn(async (videoId: string): Promise<SingleRemovalResult> => {
        if (videoId === "1") {
          engineRef.instance?.stop();
        }
        return { videoId, success: true };
      })
    };

    const engine = new BatchRemovalEngine(driver);
    engineRef.instance = engine;

    const summary = await engine.run({
      videos: [makeVideo("1"), makeVideo("2"), makeVideo("3")],
      alreadyRemovedIds: new Set(),
      delayMs: 50,
      maxBatchSize: 10,
      onProgress: () => undefined,
      onVideoStatus: () => undefined,
      onVideoRemoved: () => undefined,
      onFailure: () => undefined
    });

    expect(summary.stoppedEarly).toBe(true);
    expect(summary.succeededCount).toBe(0);
    expect(driver.removeFavoriteVideo).toHaveBeenCalledTimes(1);
  });

  it("ajoute dynamiquement de nouvelles vidéos à la file en cours via enqueue() sans doublon", async () => {
    const engineRef: { instance: BatchRemovalEngine | null } = { instance: null };
    let addedCount = -1;

    const driver: FavoriteRemovalDriver = {
      removeFavoriteVideo: vi.fn(async (videoId: string): Promise<SingleRemovalResult> => {
        if (videoId === "1") {
          // Tente d'ajouter "2" (déjà en file), "99" (déjà retirée), "3" et "4" (nouvelles).
          addedCount = engineRef.instance?.enqueue([
            makeVideo("2"),
            makeVideo("99"),
            makeVideo("3"),
            makeVideo("4")
          ]) ?? 0;
        }
        return { videoId, success: true };
      })
    };

    const engine = new BatchRemovalEngine(driver);
    engineRef.instance = engine;

    const summary = await engine.run({
      videos: [makeVideo("1"), makeVideo("2")],
      alreadyRemovedIds: new Set(["99"]),
      delayMs: 5,
      maxBatchSize: 10,
      onProgress: () => undefined,
      onVideoStatus: () => undefined,
      onVideoRemoved: () => undefined,
      onFailure: () => undefined
    });

    expect(addedCount).toBe(2);
    expect(summary.totalRequested).toBe(4);
    expect(summary.succeededCount).toBe(4);
    expect(summary.failedCount).toBe(0);
    expect(driver.removeFavoriteVideo).toHaveBeenCalledTimes(4);
  });

  it("met en pause de récupération automatique sur RATE_LIMITED puis reprend tout seul", async () => {
    let attempts = 0;
    const cooldownValues: Array<number | null> = [];

    const driver: FavoriteRemovalDriver = {
      removeFavoriteVideo: vi.fn(async (videoId: string): Promise<SingleRemovalResult> => {
        if (videoId === "10" && attempts === 0) {
          attempts += 1;
          return {
            videoId,
            success: false,
            errorCode: "RATE_LIMITED",
            errorMessage: "HTTP 429"
          };
        }
        return { videoId, success: true };
      })
    };

    const engine = new BatchRemovalEngine(driver);
    const summary = await engine.run({
      videos: [makeVideo("10")],
      alreadyRemovedIds: new Set(),
      delayMs: 5,
      maxBatchSize: 10,
      rateLimitCooldownSec: 1,
      onProgress: (p) => {
        if (p.cooldownRemainingSec !== null) {
          cooldownValues.push(p.cooldownRemainingSec);
        }
      },
      onVideoStatus: () => undefined,
      onVideoRemoved: () => undefined,
      onFailure: () => undefined
    });

    expect(cooldownValues).toContain(1);
    expect(summary.succeededCount).toBe(1);
    expect(summary.failedCount).toBe(0);
    expect(driver.removeFavoriteVideo).toHaveBeenCalledTimes(2);
  });
});

describe("sanitizeSettings", () => {
  it("borne correctement le délai et la taille de lot", () => {
    const sanitized = sanitizeSettings({
      delayMs: 50,
      maxBatchSize: 9999,
      theme: "dark",
      enabled: false
    });

    expect(sanitized.delayMs).toBe(SETTINGS_BOUNDS.MIN_DELAY_MS);
    expect(sanitized.maxBatchSize).toBe(SETTINGS_BOUNDS.MAX_BATCH_SIZE);
    expect(sanitized.theme).toBe("dark");
    expect(sanitized.enabled).toBe(false);
  });
});

