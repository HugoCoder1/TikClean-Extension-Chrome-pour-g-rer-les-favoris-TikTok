<script setup lang="ts">
import {
  Activity,
  BookmarkMinus,
  CheckCircle2,
  ExternalLink,
  Settings,
  ShieldCheck,
  XCircle
} from "lucide-vue-next";
import { onMounted, onUnmounted, ref, watch } from "vue";
import ToggleSwitch from "@/components/ToggleSwitch.vue";
import { useResolvedTheme } from "@/hooks/useResolvedTheme";
import { useSettings } from "@/hooks/useSettings";
import { getSessionHistory } from "@/services/storageService";
import type { ActiveTabState, MessageResponse, RuntimeMessage } from "@/types/messages";
import type { SessionSummary } from "@/types/removal";
import { formatDateTime, formatDuration, formatVideoCount } from "@/utils/format";

const { settings, loading, updateSettings } = useSettings();
const resolvedTheme = useResolvedTheme(() => settings.value.theme);
const lastSession = ref<SessionSummary | null>(null);
const tabState = ref<ActiveTabState | null>(null);

watch(
  resolvedTheme,
  (theme) => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  },
  { immediate: true }
);

let active = true;

onMounted(() => {
  void getSessionHistory().then((history) => {
    if (active) {
      lastSession.value = history[0] ?? null;
    }
  });

  if (typeof chrome !== "undefined" && chrome.tabs?.query) {
    void chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(async (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab?.id || !activeTab.url?.startsWith("https://www.tiktok.com/")) {
          return;
        }
        try {
          const response = (await chrome.tabs.sendMessage(activeTab.id, {
            type: "TIKCLEAN_GET_TAB_STATE"
          } satisfies RuntimeMessage)) as MessageResponse<ActiveTabState> | undefined;
          if (active && response?.ok && response.data) {
            tabState.value = response.data;
          }
        } catch {
          // Le content script n'est pas encore injecté ou l'onglet vient d'être rechargé.
        }
      })
      .catch(() => undefined);
  }
});

onUnmounted(() => {
  active = false;
});

const handleOpenOptions = (): void => {
  if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
    void chrome.runtime.openOptionsPage();
  }
};

const handleOpenTikTok = (): void => {
  if (typeof chrome !== "undefined" && chrome.tabs?.create) {
    void chrome.tabs.create({ url: "https://www.tiktok.com/" });
  }
};
</script>

<template>
  <div class="w-[360px] bg-zinc-50 text-zinc-900 dark:bg-surface-dark dark:text-zinc-50">
    <!-- En-tête -->
    <header class="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-800 dark:bg-surface-darkElevated">
      <div class="flex items-center gap-2.5">
        <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white shadow-sm">
          <BookmarkMinus class="h-5 w-5" />
        </div>
        <div>
          <h1 class="text-sm font-bold tracking-tight">TikClean</h1>
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
            Gestion des favoris TikTok
          </p>
        </div>
      </div>

      <ToggleSwitch
        :model-value="settings.enabled"
        :disabled="loading"
        label="Activer ou désactiver TikClean"
        @update:model-value="(enabled) => void updateSettings({ enabled })"
      />
    </header>

    <main class="space-y-3 p-4">
      <!-- Statut de l'onglet actif -->
      <section class="rounded-2xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-surface-darkElevated">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
            État sur l'onglet actif
          </span>
          <span
            class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
            :class="
              !settings.enabled
                ? 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                : tabState?.isFavoritesView
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            "
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="
                !settings.enabled
                  ? 'bg-zinc-400'
                  : tabState?.isFavoritesView
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
              "
            />
            <template v-if="!settings.enabled">Désactivée</template>
            <template v-else-if="tabState?.isFavoritesView">Favoris détectés</template>
            <template v-else-if="tabState?.isTikTokPage && !tabState.isAuthenticated">
              Connexion requise
            </template>
            <template v-else>En attente</template>
          </span>
        </div>

        <p
          v-if="!settings.enabled"
          class="mt-2 text-xs text-zinc-500 dark:text-zinc-400"
        >
          L'extension est actuellement désactivée. Activez l'interrupteur ci-dessus pour afficher la
          barre de sélection sur vos favoris TikTok.
        </p>

        <div
          v-else-if="tabState?.isFavoritesView"
          class="mt-2.5 grid grid-cols-3 gap-2 text-center"
        >
          <div class="rounded-xl bg-zinc-50 p-2 dark:bg-zinc-900/60">
            <div class="text-sm font-bold">{{ tabState.detectedCount }}</div>
            <div class="text-[10px] text-zinc-500 dark:text-zinc-400">Chargées</div>
          </div>
          <div class="rounded-xl bg-brand-50 p-2 dark:bg-brand-500/10">
            <div class="text-sm font-bold text-brand-600 dark:text-brand-400">
              {{ tabState.selectedCount }}
            </div>
            <div class="text-[10px] text-brand-700/80 dark:text-brand-300/80">Sélection</div>
          </div>
          <div class="rounded-xl bg-emerald-500/10 p-2">
            <div class="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              {{ tabState.removedInSessionCount }}
            </div>
            <div class="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">Retirées</div>
          </div>
        </div>

        <p
          v-else-if="tabState?.isTikTokPage && !tabState.isAuthenticated"
          class="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400"
        >
          Connectez-vous à votre compte directement sur <strong>tiktok.com</strong>, puis ouvrez
          votre profil et l'onglet <strong>Favoris</strong>. TikClean ne demande jamais vos
          identifiants.
        </p>

        <div v-else class="mt-2 space-y-2">
          <p class="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Ouvrez <strong>votre propre profil</strong> sur <strong>tiktok.com</strong> puis
            sélectionnez l'onglet <strong>Favoris</strong>. Les autres onglets (Vidéos, Aimées) ne
            sont jamais modifiés.
          </p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
            @click="handleOpenTikTok"
          >
            <span>Ouvrir TikTok</span>
            <ExternalLink class="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      <!-- Dernière session -->
      <section class="rounded-2xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-surface-darkElevated">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1.5">
            <Activity class="h-3.5 w-3.5 text-brand-500" />
            <h2 class="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
              Dernière session
            </h2>
          </div>
          <span v-if="lastSession" class="text-[10px] text-zinc-400">
            {{ formatDateTime(lastSession.finishedAt) }}
          </span>
        </div>

        <div v-if="lastSession" class="mt-2.5 space-y-2">
          <div class="grid grid-cols-2 gap-2">
            <div class="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-2.5 py-2">
              <CheckCircle2 class="h-4 w-4 shrink-0 text-emerald-500" />
              <div>
                <div class="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  {{ lastSession.succeededCount }}
                </div>
                <div class="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">Retirées</div>
              </div>
            </div>

            <div class="flex items-center gap-2 rounded-xl bg-rose-500/10 px-2.5 py-2">
              <XCircle class="h-4 w-4 shrink-0 text-rose-500" />
              <div>
                <div class="text-sm font-bold text-rose-700 dark:text-rose-300">
                  {{ lastSession.failedCount }}
                </div>
                <div class="text-[10px] text-rose-700/80 dark:text-rose-300/80">Échecs</div>
              </div>
            </div>
          </div>

          <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
            {{ formatVideoCount(lastSession.totalRequested) }} demandée{{
              lastSession.totalRequested > 1 ? "s" : ""
            }}
            · Durée {{ formatDuration(lastSession.finishedAt - lastSession.startedAt)
            }}{{ lastSession.stoppedEarly ? " (arrêtée manuellement)" : "" }}
          </p>
        </div>

        <p v-else class="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Aucune session enregistrée pour le moment.
        </p>
      </section>

      <!-- Pied de popup -->
      <div class="flex items-center justify-between gap-2 pt-1">
        <div class="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
          <ShieldCheck class="h-3.5 w-3.5 text-emerald-500" />
          <span>100 % local</span>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98] dark:border-zinc-700 dark:bg-surface-darkElevated dark:text-zinc-200 dark:hover:bg-zinc-800"
          @click="handleOpenOptions"
        >
          <Settings class="h-3.5 w-3.5" />
          <span>Paramètres</span>
        </button>
      </div>
    </main>
  </div>
</template>
