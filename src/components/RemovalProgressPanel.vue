<script setup lang="ts">
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  X
} from "lucide-vue-next";
import { computed, onUnmounted, ref, watch } from "vue";
import type { FailedVideoEntry, RemovalProgress } from "@/types/removal";
import { SETTINGS_BOUNDS } from "@/types/settings";
import { formatDuration, formatVideoCount, truncateText } from "@/utils/format";

const props = defineProps<{
  progress: RemovalProgress;
  failures: readonly FailedVideoEntry[];
  delayMs: number;
}>();

const emit = defineEmits<{
  pause: [];
  resume: [];
  stop: [];
  closeSummary: [];
  refreshPage: [];
  increaseDelay: [];
  selectFailedVideos: [videoIds: string[]];
}>();

const showFailures = ref(true);
const pausedSeconds = ref(0);
let pauseTimerId: number | null = null;

const stopPauseTimer = (): void => {
  if (pauseTimerId !== null) {
    window.clearInterval(pauseTimerId);
    pauseTimerId = null;
  }
  pausedSeconds.value = 0;
};

watch(
  () => props.progress.phase,
  (phase) => {
    if (phase === "paused") {
      if (pauseTimerId === null) {
        pauseTimerId = window.setInterval(() => {
          pausedSeconds.value += 1;
        }, 1000);
      }
    } else {
      stopPauseTimer();
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  stopPauseTimer();
});

const isRunning = computed(() => props.progress.phase === "running");
const isPaused = computed(() => props.progress.phase === "paused");
const isFinished = computed(
  () => props.progress.phase === "completed" || props.progress.phase === "stopped"
);
const percentage = computed(() =>
  props.progress.total > 0
    ? Math.min(100, Math.round((props.progress.processed / props.progress.total) * 100))
    : 0
);
const remainingCount = computed(() =>
  Math.max(0, props.progress.total - props.progress.processed)
);
</script>

<template>
  <aside
    v-if="progress.phase !== 'idle'"
    class="pointer-events-auto fixed bottom-24 right-5 z-[2147483050] w-[calc(100vw-32px)] max-w-sm rounded-2xl border border-zinc-200 bg-white/95 p-4 shadow-floating backdrop-blur-md animate-fade-in dark:border-zinc-800 dark:bg-surface-dark/95"
    aria-live="polite"
    aria-label="Progression du retrait des favoris"
  >
    <div class="flex items-start justify-between gap-2">
      <div class="flex items-center gap-2">
        <Loader2 v-if="isRunning" class="h-4 w-4 animate-spin text-brand-500" />
        <Pause v-else-if="isPaused" class="h-4 w-4 text-amber-500" />
        <CheckCircle2 v-else-if="progress.phase === 'completed'" class="h-4 w-4 text-emerald-500" />
        <AlertCircle v-else class="h-4 w-4 text-amber-500" />

        <div>
          <h3 class="text-xs font-semibold text-zinc-900 dark:text-zinc-50">
            <template v-if="isRunning">Retrait des favoris en cours…</template>
            <template v-else-if="isPaused">Traitement en pause</template>
            <template v-else-if="progress.phase === 'completed'">Lot terminé</template>
            <template v-else>Traitement arrêté</template>
          </h3>
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
            {{ progress.processed }} / {{ progress.total }} traitée{{ progress.processed > 1 ? "s" : "" }}
            ({{ percentage }}%)
          </p>
        </div>
      </div>

      <button
        v-if="isFinished"
        type="button"
        class="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        aria-label="Fermer le panneau de progression"
        @click="emit('closeSummary')"
      >
        <X class="h-4 w-4" />
      </button>
    </div>

    <div class="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
      <div
        class="h-full rounded-full transition-all duration-300"
        :class="
          isPaused
            ? 'bg-amber-500'
            : progress.phase === 'stopped'
              ? 'bg-zinc-500'
              : 'bg-brand-500'
        "
        :style="{ width: `${percentage}%` }"
      />
    </div>

    <div class="mt-3 grid grid-cols-3 gap-2 text-center">
      <div class="rounded-xl bg-emerald-500/10 px-2 py-1.5">
        <div class="text-sm font-bold text-emerald-600 dark:text-emerald-400">
          {{ progress.succeeded }}
        </div>
        <div class="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
          Retirées
        </div>
      </div>
      <div class="rounded-xl bg-rose-500/10 px-2 py-1.5">
        <div class="text-sm font-bold text-rose-600 dark:text-rose-400">
          {{ progress.failed }}
        </div>
        <div class="text-[10px] font-medium text-rose-700/80 dark:text-rose-300/80">
          Échecs
        </div>
      </div>
      <div class="rounded-xl bg-zinc-100 px-2 py-1.5 dark:bg-zinc-800">
        <div class="text-sm font-bold text-zinc-700 dark:text-zinc-200">
          {{ remainingCount }}
        </div>
        <div class="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
          Restantes
        </div>
      </div>
    </div>

    <div
      v-if="isPaused && progress.pauseReason"
      class="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <p>{{ progress.pauseReason }}</p>
      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/70 pt-1.5 dark:border-amber-500/20">
        <span>
          En pause : <strong>{{ pausedSeconds }} s</strong> · Délai :
          <strong>{{ formatDuration(delayMs) }}</strong>
        </span>
        <button
          type="button"
          :disabled="delayMs >= SETTINGS_BOUNDS.MAX_DELAY_MS"
          class="rounded-md bg-amber-600/15 px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-600/25 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-amber-400/20 dark:text-amber-100 dark:hover:bg-amber-400/30"
          @click="emit('increaseDelay')"
        >
          +1 s délai
        </button>
      </div>
    </div>

    <p
      v-if="progress.deferredByBatchLimit > 0"
      class="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400"
    >
      {{ formatVideoCount(progress.deferredByBatchLimit) }} supplémentaires ont été conservées pour
      un lot suivant (limite par lot).
    </p>

    <div v-if="!isFinished" class="mt-3 flex items-center gap-2">
      <button
        v-if="isRunning"
        type="button"
        class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-200 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
        @click="emit('pause')"
      >
        <Pause class="h-3.5 w-3.5" />
        <span>Mettre en pause</span>
      </button>
      <button
        v-else
        type="button"
        class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-600 active:scale-[0.98]"
        @click="emit('resume')"
      >
        <Play class="h-3.5 w-3.5" />
        <span>Reprendre</span>
      </button>

      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.98] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
        title="Arrêter définitivement le lot en cours"
        @click="emit('stop')"
      >
        <Square class="h-3.5 w-3.5" />
        <span>Arrêter</span>
      </button>
    </div>

    <div v-else-if="progress.succeeded > 0" class="mt-3">
      <button
        type="button"
        class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
        @click="emit('refreshPage')"
      >
        <RefreshCw class="h-3.5 w-3.5" />
        <span>Actualiser la page TikTok</span>
      </button>
    </div>

    <div
      v-if="failures.length > 0"
      class="mt-3 border-t border-zinc-200 pt-2.5 dark:border-zinc-800"
    >
      <div class="flex items-center justify-between">
        <button
          type="button"
          class="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400"
          @click="showFailures = !showFailures"
        >
          <span>Échecs non confirmés ({{ failures.length }})</span>
          <ChevronUp v-if="showFailures" class="h-3.5 w-3.5" />
          <ChevronDown v-else class="h-3.5 w-3.5" />
        </button>

        <button
          v-if="isFinished"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          title="Resélectionner uniquement les vidéos en échec"
          @click="emit('selectFailedVideos', failures.map((item) => item.videoId))"
        >
          <RotateCcw class="h-3 w-3" />
          <span>Resélectionner</span>
        </button>
      </div>

      <ul v-if="showFailures" class="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1">
        <li
          v-for="entry in failures"
          :key="`${entry.videoId}_${entry.timestamp}`"
          class="rounded-xl border border-rose-200/70 bg-rose-50/70 p-2 text-[11px] dark:border-rose-500/20 dark:bg-rose-500/10"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-zinc-800 dark:text-zinc-100">
              {{ entry.authorHandle }}
            </span>
            <a
              :href="entry.url"
              target="_blank"
              rel="noreferrer"
              class="inline-flex items-center gap-0.5 text-[10px] font-medium text-brand-600 hover:underline dark:text-brand-400"
            >
              <span>Ouvrir</span>
              <ExternalLink class="h-2.5 w-2.5" />
            </a>
          </div>
          <p class="mt-0.5 text-zinc-600 dark:text-zinc-300">
            {{ truncateText(entry.description, 56) }}
          </p>
          <p class="mt-1 text-rose-700 dark:text-rose-300">{{ entry.message }}</p>
        </li>
      </ul>
    </div>
  </aside>
</template>

