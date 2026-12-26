<script setup lang="ts">
import {
  CheckSquare,
  Download,
  ListPlus,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Settings,
  Square,
  Trash2,
  X
} from "lucide-vue-next";
import { onUnmounted, ref, watch } from "vue";
import { formatVideoCount } from "@/utils/format";

const props = defineProps<{
  selectionMode: boolean;
  detectedCount: number;
  selectableCount: number;
  selectedCount: number;
  removedInSessionCount: number;
  loadingMore: boolean;
  reachedEnd: boolean;
  isBatchRunning: boolean;
  pendingEnqueueCount: number;
  confirmBeforeRemove: boolean;
}>();

const emit = defineEmits<{
  toggleSelectionMode: [];
  selectAll: [];
  deselectAll: [];
  invertSelection: [];
  loadMore: [];
  requestRemove: [];
  quickConfirmedRemove: [];
  enqueueSelected: [];
  openOptions: [];
}>();

// Confirmation rapide en deux temps lorsque la modale détaillée est désactivée dans les paramètres.
const armedQuickConfirm = ref(false);
let armTimerId: number | null = null;

const disarmQuickConfirm = (): void => {
  armedQuickConfirm.value = false;
  if (armTimerId !== null) {
    window.clearTimeout(armTimerId);
    armTimerId = null;
  }
};

watch(
  () => [props.selectedCount, props.selectionMode, props.isBatchRunning],
  () => disarmQuickConfirm()
);

onUnmounted(() => disarmQuickConfirm());

const handleRemoveClick = (): void => {
  if (props.selectedCount === 0 || props.isBatchRunning) {
    return;
  }
  if (props.confirmBeforeRemove) {
    emit("requestRemove");
    return;
  }
  if (!armedQuickConfirm.value) {
    armedQuickConfirm.value = true;
    armTimerId = window.setTimeout(() => disarmQuickConfirm(), 5000);
    return;
  }
  disarmQuickConfirm();
  emit("quickConfirmedRemove");
};
</script>

<template>
  <!-- Mode normal : pilule flottante compacte et lisible en bas à droite -->
  <div
    v-if="!selectionMode"
    class="pointer-events-auto fixed bottom-5 right-5 z-[2147483000] flex items-center gap-2 rounded-2xl border border-zinc-200/90 bg-white/95 p-1.5 shadow-floating backdrop-blur-md transition-all animate-fade-in dark:border-zinc-800 dark:bg-surface-dark/95"
    role="region"
    aria-label="Barre d'outils TikClean"
  >
    <button
      type="button"
      :disabled="isBatchRunning || selectableCount === 0"
      class="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      @click="emit('toggleSelectionMode')"
    >
      <MousePointerClick class="h-4 w-4" />
      <span>Mode sélection</span>
    </button>

    <span
      class="hidden items-center rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-600 sm:inline-flex dark:bg-zinc-800/80 dark:text-zinc-300"
      title="Vidéos favorites chargées actuellement"
    >
      {{ formatVideoCount(detectedCount) }}
    </span>

    <button
      type="button"
      class="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      title="Paramètres TikClean"
      aria-label="Ouvrir les paramètres TikClean"
      @click="emit('openOptions')"
    >
      <Settings class="h-4 w-4" />
    </button>
  </div>

  <!-- Mode sélection actif : dock flottant centré en bas -->
  <div
    v-else
    class="pointer-events-auto fixed bottom-5 left-1/2 z-[2147483000] w-[calc(100vw-24px)] max-w-4xl -translate-x-1/2 rounded-2xl border border-zinc-200/90 bg-white/95 px-3 py-2.5 shadow-floating backdrop-blur-md animate-fade-in dark:border-zinc-800 dark:bg-surface-dark/95"
    role="toolbar"
    aria-label="Barre d'outils de sélection TikClean"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <!-- Groupe gauche : quitter + compteurs -->
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          :disabled="isBatchRunning"
          class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-200/80 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          title="Quitter le mode sélection"
          @click="emit('toggleSelectionMode')"
        >
          <X class="h-3.5 w-3.5" />
          <span>Quitter</span>
        </button>

        <div class="flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
          <span>{{ selectedCount }}</span>
          <span class="font-normal text-brand-600/80 dark:text-brand-200/80">
            / {{ selectableCount }} sélectionnée{{ selectedCount > 1 ? "s" : "" }}
          </span>
        </div>

        <span
          v-if="removedInSessionCount > 0"
          class="hidden rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 md:inline-flex dark:text-emerald-300"
        >
          {{ removedInSessionCount }} retirée{{ removedInSessionCount > 1 ? "s" : "" }}
        </span>
      </div>

      <!-- Groupe central : outils de sélection multiple + chargement infini -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          :disabled="isBatchRunning || selectableCount === 0 || selectedCount === selectableCount"
          class="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-zinc-800"
          title="Sélectionner toutes les vidéos favorites actuellement chargées"
          @click="emit('selectAll')"
        >
          <CheckSquare class="h-3.5 w-3.5" />
          <span>Tout</span>
        </button>

        <button
          type="button"
          :disabled="isBatchRunning || selectedCount === 0"
          class="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-zinc-800"
          title="Désélectionner toutes les vidéos"
          @click="emit('deselectAll')"
        >
          <Square class="h-3.5 w-3.5" />
          <span>Aucun</span>
        </button>

        <button
          type="button"
          :disabled="isBatchRunning || selectableCount === 0"
          class="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-zinc-800"
          title="Inverser la sélection courante"
          @click="emit('invertSelection')"
        >
          <RefreshCw class="h-3.5 w-3.5" />
          <span>Inverser</span>
        </button>

        <span class="mx-0.5 hidden h-4 w-px bg-zinc-200 sm:inline-block dark:bg-zinc-700" />

        <button
          type="button"
          :disabled="isBatchRunning || loadingMore"
          class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          title="Fait défiler la liste native de TikTok pour charger davantage de vidéos favorites"
          @click="emit('loadMore')"
        >
          <Loader2 v-if="loadingMore" class="h-3.5 w-3.5 animate-spin" />
          <Download v-else class="h-3.5 w-3.5" />
          <span>
            {{
              loadingMore
                ? "Chargement…"
                : reachedEnd
                  ? "Recharger plus"
                  : "Charger plus de favoris"
            }}
          </span>
        </button>
      </div>

      <!-- Groupe droit : action principale + paramètres -->
      <div class="flex items-center gap-1.5">
        <button
          v-if="isBatchRunning && pendingEnqueueCount > 0"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 active:scale-[0.98]"
          title="Ajouter les nouvelles vidéos sélectionnées à la file du lot en cours"
          @click="emit('enqueueSelected')"
        >
          <ListPlus class="h-3.5 w-3.5" />
          <span>Ajouter au lot ({{ pendingEnqueueCount }})</span>
        </button>

        <button
          v-else
          type="button"
          :disabled="isBatchRunning || selectedCount === 0"
          class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          :class="
            armedQuickConfirm
              ? 'bg-amber-600 hover:bg-amber-700'
              : 'bg-brand-500 hover:bg-brand-600'
          "
          @click="handleRemoveClick"
        >
          <Trash2 class="h-3.5 w-3.5" />
          <span>
            {{
              armedQuickConfirm
                ? `Confirmer le retrait (${selectedCount}) ?`
                : `Retirer des favoris${selectedCount > 0 ? ` (${selectedCount})` : ""}`
            }}
          </span>
        </button>

        <button
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          title="Paramètres TikClean"
          aria-label="Ouvrir les paramètres TikClean"
          @click="emit('openOptions')"
        >
          <Settings class="h-4 w-4" />
        </button>
      </div>
    </div>
  </div>
</template>

