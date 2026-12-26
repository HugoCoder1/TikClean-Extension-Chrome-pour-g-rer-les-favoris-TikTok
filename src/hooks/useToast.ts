import { onUnmounted, ref, type Ref } from "vue";
import type { ToastItem, ToastVariant } from "@/types/toast";

export interface PushToastInput {
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs?: number;
}

export interface UseToastReturn {
  toasts: Ref<ToastItem[]>;
  pushToast: (input: PushToastInput) => string;
  dismissToast: (id: string) => void;
}

const DEFAULT_TOAST_DURATION_MS = 4500;

/** Gère une file réactive de notifications toast avec fermeture automatique et nettoyage propre. */
export function useToast(): UseToastReturn {
  const toasts = ref<ToastItem[]>([]);
  const timers = new Map<string, number>();

  const dismissToast = (id: string): void => {
    const existingTimer = timers.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      timers.delete(id);
    }
    toasts.value = toasts.value.filter((item) => item.id !== id);
  };

  const pushToast = (input: PushToastInput): string => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const item: ToastItem = {
      id,
      variant: input.variant,
      title: input.title,
      description: input.description,
      durationMs: input.durationMs ?? DEFAULT_TOAST_DURATION_MS
    };

    toasts.value = [...toasts.value.slice(-3), item];

    if (item.durationMs && item.durationMs > 0) {
      const timerId = window.setTimeout(() => {
        dismissToast(id);
      }, item.durationMs);
      timers.set(id, timerId);
    }

    return id;
  };

  onUnmounted(() => {
    for (const timerId of timers.values()) {
      window.clearTimeout(timerId);
    }
    timers.clear();
  });

  return { toasts, pushToast, dismissToast };
}
