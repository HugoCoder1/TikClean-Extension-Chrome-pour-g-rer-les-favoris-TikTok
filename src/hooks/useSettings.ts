import { onMounted, onUnmounted, ref, type Ref } from "vue";
import { getSettings, saveSettings, subscribeSettings } from "@/services/storageService";
import { DEFAULT_SETTINGS, type TikCleanSettings } from "@/types/settings";

export interface UseSettingsReturn {
  settings: Ref<TikCleanSettings>;
  loading: Ref<boolean>;
  updateSettings: (patch: Partial<TikCleanSettings>) => Promise<TikCleanSettings>;
}

/**
 * Composable Vue 3 chargeant les paramètres depuis `chrome.storage.local`
 * et les synchronisant en temps réel entre popup, options et content script.
 */
export function useSettings(): UseSettingsReturn {
  const settings = ref<TikCleanSettings>({ ...DEFAULT_SETTINGS });
  const loading = ref(true);

  let active = true;
  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    void getSettings()
      .then((loaded) => {
        if (active) {
          settings.value = loaded;
          loading.value = false;
        }
      })
      .catch(() => {
        if (active) {
          loading.value = false;
        }
      });

    unsubscribe = subscribeSettings((next) => {
      if (active) {
        settings.value = next;
      }
    });
  });

  onUnmounted(() => {
    active = false;
    unsubscribe?.();
  });

  const updateSettings = async (patch: Partial<TikCleanSettings>): Promise<TikCleanSettings> => {
    const updated = await saveSettings(patch);
    settings.value = updated;
    return updated;
  };

  return { settings, loading, updateSettings };
}
