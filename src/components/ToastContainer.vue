<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-vue-next";
import type { Component } from "vue";
import type { ToastItem, ToastVariant } from "@/types/toast";

defineProps<{
  toasts: readonly ToastItem[];
}>();

const emit = defineEmits<{
  dismiss: [id: string];
}>();

const VARIANT_META: Record<ToastVariant, { border: string; iconColor: string; icon: Component }> = {
  info: {
    border: "border-zinc-200 dark:border-zinc-700",
    iconColor: "text-sky-500",
    icon: Info
  },
  success: {
    border: "border-emerald-200 dark:border-emerald-500/30",
    iconColor: "text-emerald-500",
    icon: CheckCircle2
  },
  warning: {
    border: "border-amber-200 dark:border-amber-500/30",
    iconColor: "text-amber-500",
    icon: AlertTriangle
  },
  error: {
    border: "border-rose-200 dark:border-rose-500/30",
    iconColor: "text-rose-500",
    icon: XCircle
  }
};
</script>

<template>
  <div
    v-if="toasts.length > 0"
    class="pointer-events-none fixed right-5 top-20 z-[2147483200] flex w-80 max-w-[calc(100vw-24px)] flex-col gap-2"
    role="status"
    aria-live="polite"
  >
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="pointer-events-auto flex items-start gap-2.5 rounded-2xl border bg-white/95 p-3 shadow-floating backdrop-blur-md animate-fade-in dark:bg-surface-dark/95"
      :class="VARIANT_META[toast.variant].border"
    >
      <component
        :is="VARIANT_META[toast.variant].icon"
        class="mt-0.5 h-4 w-4 shrink-0"
        :class="VARIANT_META[toast.variant].iconColor"
      />
      <div class="min-w-0 flex-1">
        <p class="text-xs font-semibold text-zinc-900 dark:text-zinc-50">
          {{ toast.title }}
        </p>
        <p
          v-if="toast.description"
          class="mt-0.5 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300"
        >
          {{ toast.description }}
        </p>
      </div>
      <button
        type="button"
        class="rounded-lg p-0.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        aria-label="Fermer la notification"
        @click="emit('dismiss', toast.id)"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
</template>

