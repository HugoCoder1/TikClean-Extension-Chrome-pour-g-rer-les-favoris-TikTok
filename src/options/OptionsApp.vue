<script setup lang="ts">
import {
  BookmarkMinus,
  CheckCircle2,
  Clock,
  History,
  Layers,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2
} from "lucide-vue-next";
import { onMounted, ref, watch, type Component } from "vue";
import ToggleSwitch from "@/components/ToggleSwitch.vue";
import { useResolvedTheme } from "@/hooks/useResolvedTheme";
import { useSettings } from "@/hooks/useSettings";
import {
  clearProcessedCache,
  clearSessionHistory,
  getSessionHistory
} from "@/services/storageService";
import type { SessionSummary } from "@/types/removal";
import {
  DEFAULT_SETTINGS,
  SETTINGS_BOUNDS,
  type RemovalMode,
  type ThemeMode
} from "@/types/settings";
import { formatDateTime, formatDuration, formatVideoCount } from "@/utils/format";

const REMOVAL_MODE_OPTIONS: Array<{
  value: RemovalMode;
  title: string;
  description: string;
}> = [
  {
    value: "silent",
    title: "Silencieux (recommandé)",
    description:
      "Aucune vidéo ne s'ouvre et vous restez sur votre onglet Favoris. Utilise la session web active de TikTok."
  },
  {
    value: "native_ui",
    title: "Interface native (secours)",
    description:
      "Ouvre chaque modale en sourdine et clique sur le bouton Favoris natif. Utile si TikTok modifie son endpoint interne."
  }
];

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: Component }> = [
  { value: "system", label: "Système", icon: Monitor },
  { value: "light", label: "Clair", icon: Sun },
  { value: "dark", label: "Sombre", icon: Moon }
];

const { settings, loading, updateSettings } = useSettings();
const resolvedTheme = useResolvedTheme(() => settings.value.theme);
const history = ref<SessionSummary[]>([]);
const feedback = ref<string | null>(null);

watch(
  resolvedTheme,
  (theme) => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  },
  { immediate: true }
);

onMounted(() => {
  void getSessionHistory().then((items) => {
    history.value = items;
  });
});

const flashFeedback = (message: string): void => {
  feedback.value = message;
  window.setTimeout(() => {
    if (feedback.value === message) {
      feedback.value = null;
    }
  }, 3000);
};

const handleResetDefaults = async (): Promise<void> => {
  await updateSettings(DEFAULT_SETTINGS);
  flashFeedback("Paramètres réinitialisés aux valeurs par défaut.");
};

const handleClearHistory = async (): Promise<void> => {
  await clearSessionHistory();
  history.value = [];
  flashFeedback("Historique local effacé.");
};

const handleClearResumeCache = async (): Promise<void> => {
  await clearProcessedCache();
  flashFeedback("Cache de reprise des vidéos traitées réinitialisé.");
};

const onDelayInput = (event: Event): void => {
  const target = event.target as HTMLInputElement;
  void updateSettings({ delayMs: Number(target.value) });
};

const onBatchInput = (event: Event): void => {
  const target = event.target as HTMLInputElement;
  void updateSettings({ maxBatchSize: Number(target.value) });
};
</script>

<template>
  <div class="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-surface-dark dark:text-zinc-50">
    <div class="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <header class="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-sm">
            <BookmarkMinus class="h-6 w-6" />
          </div>
          <div>
            <h1 class="text-xl font-bold tracking-tight">Paramètres TikClean</h1>
            <p class="text-xs text-zinc-500 dark:text-zinc-400">
              Personnalisez la cadence, la sécurité et l'apparence de vos nettoyages locaux.
            </p>
          </div>
        </div>

        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-surface-darkElevated dark:text-zinc-200 dark:hover:bg-zinc-800"
          @click="void handleResetDefaults()"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          <span>Réinitialiser</span>
        </button>
      </header>

      <div
        v-if="feedback"
        class="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 animate-fade-in dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
      >
        <CheckCircle2 class="h-4 w-4 shrink-0 text-emerald-500" />
        <span>{{ feedback }}</span>
      </div>

      <div class="mt-6 space-y-5">
        <!-- Cadence et limites -->
        <section class="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-surface-darkElevated">
          <h2 class="text-sm font-semibold">Suppression progressive</h2>
          <p class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Ajustez le rythme des interactions natives afin de respecter l'interface de TikTok et
            limiter les risques de ralentissement temporaire.
          </p>

          <div class="mt-5 space-y-5">
            <!-- Méthode de retrait -->
            <div>
              <div class="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                Méthode de retrait
              </div>
              <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  v-for="option in REMOVAL_MODE_OPTIONS"
                  :key="option.value"
                  type="button"
                  :disabled="loading"
                  class="rounded-xl border p-3 text-left transition active:scale-[0.99] disabled:opacity-50"
                  :class="
                    settings.removalMode === option.value
                      ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-500/15'
                      : 'border-zinc-200 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900/40 dark:hover:bg-zinc-800'
                  "
                  @click="void updateSettings({ removalMode: option.value })"
                >
                  <div class="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {{ option.title }}
                  </div>
                  <p class="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {{ option.description }}
                  </p>
                </button>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between">
                <label
                  for="delay-range"
                  class="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100"
                >
                  <Clock class="h-4 w-4 text-brand-500" />
                  <span>Délai entre deux suppressions</span>
                </label>
                <span class="rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100">
                  {{ formatDuration(settings.delayMs) }}
                </span>
              </div>
              <input
                id="delay-range"
                type="range"
                :min="SETTINGS_BOUNDS.MIN_DELAY_MS"
                :max="SETTINGS_BOUNDS.MAX_DELAY_MS"
                :step="200"
                :value="settings.delayMs"
                :disabled="loading"
                class="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-200 accent-brand-500 dark:bg-zinc-700"
                @input="onDelayInput"
              />
              <div class="mt-1 flex justify-between text-[11px] text-zinc-400">
                <span>0,8 s (rapide)</span>
                <span>Recommandé : 1,8 s – 3 s</span>
                <span>10 s (prudent)</span>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between">
                <label
                  for="batch-range"
                  class="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100"
                >
                  <Layers class="h-4 w-4 text-brand-500" />
                  <span>Nombre maximal d'opérations par lot</span>
                </label>
                <span class="rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100">
                  {{ formatVideoCount(settings.maxBatchSize) }}
                </span>
              </div>
              <input
                id="batch-range"
                type="range"
                :min="SETTINGS_BOUNDS.MIN_BATCH_SIZE"
                :max="SETTINGS_BOUNDS.MAX_BATCH_SIZE"
                :step="1"
                :value="settings.maxBatchSize"
                :disabled="loading"
                class="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-200 accent-brand-500 dark:bg-zinc-700"
                @input="onBatchInput"
              />
              <p class="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                Si votre sélection dépasse cette limite, seules les premières vidéos seront traitées
                ; le reste demeurera sélectionné pour un lot ultérieur.
              </p>
            </div>

            <div class="flex items-start justify-between gap-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div>
                <div class="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                  Fenêtre de confirmation détaillée avant suppression
                </div>
                <p class="mt-0.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Activé : ouvre une modale récapitulative avant chaque lot. Désactivé : remplace la
                  modale par une confirmation explicite en deux clics directement dans la barre
                  d'outils (aucune suppression ne part sur un clic isolé).
                </p>
              </div>
              <ToggleSwitch
                :model-value="settings.confirmBeforeRemove"
                :disabled="loading"
                label="Afficher la fenêtre de confirmation détaillée"
                @update:model-value="(confirmBeforeRemove) => void updateSettings({ confirmBeforeRemove })"
              />
            </div>
          </div>
        </section>

        <!-- Apparence -->
        <section class="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-surface-darkElevated">
          <h2 class="text-sm font-semibold">Apparence</h2>
          <p class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Choisissez le thème appliqué à la barre d'outils, à la popup et aux paramètres.
          </p>

          <div class="mt-4 grid grid-cols-3 gap-2">
            <button
              v-for="option in THEME_OPTIONS"
              :key="option.value"
              type="button"
              class="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition active:scale-[0.98]"
              :class="
                settings.theme === option.value
                  ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-300 dark:hover:bg-zinc-800'
              "
              @click="void updateSettings({ theme: option.value })"
            >
              <component :is="option.icon" class="h-4 w-4" />
              <span>{{ option.label }}</span>
            </button>
          </div>
        </section>

        <!-- Historique local -->
        <section class="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-surface-darkElevated">
          <div class="flex items-start justify-between gap-4">
            <div>
              <div class="flex items-center gap-2">
                <History class="h-4 w-4 text-brand-500" />
                <h2 class="text-sm font-semibold">Historique local des opérations</h2>
              </div>
              <p class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Conserve les 30 dernières sessions uniquement sur votre navigateur via
                <code class="rounded bg-zinc-100 px-1 py-0.5 text-[11px] dark:bg-zinc-800">
                  chrome.storage.local
                </code>
                .
              </p>
            </div>
            <ToggleSwitch
              :model-value="settings.keepHistory"
              :disabled="loading"
              label="Conserver l'historique local des opérations"
              @update:model-value="(keepHistory) => void updateSettings({ keepHistory })"
            />
          </div>

          <div class="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              :disabled="history.length === 0"
              class="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
              @click="void handleClearHistory()"
            >
              <Trash2 class="h-3.5 w-3.5" />
              <span>Effacer l'historique ({{ history.length }})</span>
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              @click="void handleClearResumeCache()"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              <span>Réinitialiser le cache de reprise</span>
            </button>
          </div>

          <ul
            v-if="history.length > 0"
            class="mt-4 divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800"
          >
            <li
              v-for="session in history.slice(0, 8)"
              :key="session.id"
              class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
            >
              <div>
                <span class="font-semibold text-zinc-800 dark:text-zinc-100">
                  {{ formatDateTime(session.finishedAt) }}
                </span>
                <span class="ml-2 text-zinc-500 dark:text-zinc-400">
                  {{ formatVideoCount(session.totalRequested) }} ·
                  {{ formatDuration(session.finishedAt - session.startedAt)
                  }}{{ session.stoppedEarly ? " · arrêtée" : "" }}
                </span>
              </div>
              <div class="flex items-center gap-2">
                <span class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {{ session.succeededCount }} retirée{{ session.succeededCount > 1 ? "s" : "" }}
                </span>
                <span
                  v-if="session.failedCount > 0"
                  class="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
                >
                  {{ session.failedCount }} échec{{ session.failedCount > 1 ? "s" : "" }}
                </span>
              </div>
            </li>
          </ul>
        </section>

        <!-- Confidentialité -->
        <footer class="flex items-start gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-xs text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
          <ShieldCheck class="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
          <div class="leading-relaxed">
            <strong>Confidentialité garantie :</strong> TikClean fonctionne entièrement dans votre
            navigateur, n'envoie aucune donnée vers un serveur externe, ne lit ni ne stocke vos
            cookies ou identifiants TikTok, et n'utilise aucune API privée non documentée.
          </div>
        </footer>
      </div>
    </div>
  </div>
</template>
