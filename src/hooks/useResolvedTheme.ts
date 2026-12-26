import { onUnmounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";
import type { ThemeMode } from "@/types/settings";
import { resolveTheme, subscribeSystemTheme, type ResolvedTheme } from "@/utils/theme";

/** Résout de manière réactive le thème actif (`light` ou `dark`) en écoutant le système. */
export function useResolvedTheme(modeSource: MaybeRefOrGetter<ThemeMode>): Ref<ResolvedTheme> {
  const resolved = ref<ResolvedTheme>(resolveTheme(toValue(modeSource)));
  let unsubscribe: (() => void) | null = null;

  const stopWatch = watch(
    () => toValue(modeSource),
    (mode) => {
      unsubscribe?.();
      unsubscribe = null;
      resolved.value = resolveTheme(mode);
      if (mode === "system") {
        unsubscribe = subscribeSystemTheme((next) => {
          resolved.value = next;
        });
      }
    },
    { immediate: true }
  );

  onUnmounted(() => {
    stopWatch();
    unsubscribe?.();
  });

  return resolved;
}
