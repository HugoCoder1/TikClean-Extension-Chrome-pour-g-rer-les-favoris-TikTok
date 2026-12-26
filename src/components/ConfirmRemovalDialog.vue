<script setup lang="ts">
import { AlertTriangle, Clock, ShieldCheck, Trash2, X } from "lucide-vue-next";
import { computed, onUnmounted, watch } from "vue";
import type { RemovalMode } from "@/types/settings";
import { formatDuration, formatVideoCount } from "@/utils/format";

const props = defineProps<{
  open: boolean;
  selectedCount: number;
  maxBatchSize: number;
  delayMs: number;
  removalMode: RemovalMode;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();

const effectiveBatchCount = computed(() => Math.min(props.selectedCount, props.maxBatchSize));
const deferredCount = computed(() => Math.max(0, props.selectedCount - effectiveBatchCount.value));
const estimatedMs = computed(() =>
  effectiveBatchCount.value * (props.delayMs + (props.removalMode === "silent" ? 350 : 1400))
);

const onKeyDown = (event: KeyboardEvent): void => {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("cancel");
  }
};

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener("keydown", onKeyDown);
    } else {
      window.removeEventListener("keydown", onKeyDown);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  window.removeEventListener("keydown", onKeyDown);
});
</script>

<template>
  <div
    v-if="open"
    class="pointer-events-auto fixed inset-0 z-[2147483100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in"
    role="dialog"
    aria-modal="true"
    aria-labelledby="tikclean-confirm-title"
    @click.self="emit('cancel')"
  >
    <div class="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-floating animate-scale-in dark:border-zinc-800 dark:bg-surface-dark">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
            <Trash2 class="h-5 w-5" />
          </div>
          <div>
            <h2
              id="tikclean-confirm-title"
              class="text-base font-semibold text-zinc-900 dark:text-zinc-50"
            >
              Retirer des favoris TikTok ?
            </h2>
            <p class="text-xs text-zinc-500 dark:text-zinc-400">
              {{
                removalMode === "silent"
                  ? "Retrait silencieux — aucune vidéo ne s'ouvrira"
                  : "Action progressive via la modale native de TikTok"
              }}
            </p>
          </div>
        </div>

        <button
          type="button"
          class="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          aria-label="Fermer"
          @click="emit('cancel')"
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="mt-4 space-y-3 text-sm text-zinc-700 dark:text-zinc-300">
        <p>
          Vous êtes sur le point de retirer
          <strong class="font-semibold text-zinc-950 dark:text-white">
            {{ formatVideoCount(effectiveBatchCount) }}
          </strong>
          de vos favoris TikTok.
        </p>

        <div
          v-if="deferredCount > 0"
          class="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Votre limite par lot est réglée à <strong>{{ maxBatchSize }}</strong>. Les
            <strong>{{ formatVideoCount(deferredCount) }}</strong> restantes resteront sélectionnées
            pour un second lot si vous le souhaitez.
          </span>
        </div>

        <div class="grid grid-cols-2 gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-surface-darkElevated">
          <div class="flex items-center gap-2 text-zinc-600 dark:text-zinc-300">
            <Clock class="h-3.5 w-3.5 text-zinc-400" />
            <div>
              <div class="text-[11px] text-zinc-400">Délai / durée estimée</div>
              <div class="font-medium text-zinc-800 dark:text-zinc-100">
                {{ formatDuration(delayMs) }} · ~{{ formatDuration(estimatedMs) }}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 text-zinc-600 dark:text-zinc-300">
            <ShieldCheck class="h-3.5 w-3.5 text-emerald-500" />
            <div>
              <div class="text-[11px] text-zinc-400">Vérification</div>
              <div class="font-medium text-zinc-800 dark:text-zinc-100">
                {{ removalMode === "silent" ? "Réponse TikTok vérifiée" : "État vérifié après clic" }}
              </div>
            </div>
          </div>
        </div>

        <p class="text-xs text-zinc-500 dark:text-zinc-400">
          Vous pourrez mettre en pause, reprendre ou arrêter définitivement le traitement à tout
          moment. Gardez cet onglet ouvert pendant l'opération.
        </p>
      </div>

      <div class="mt-5 flex items-center justify-end gap-2">
        <button
          type="button"
          class="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          @click="emit('cancel')"
        >
          Annuler
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-600 active:scale-[0.98]"
          @click="emit('confirm')"
        >
          <Trash2 class="h-3.5 w-3.5" />
          <span>Confirmer le retrait</span>
        </button>
      </div>
    </div>
  </div>
</template>

