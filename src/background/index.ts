import {
  appendSessionSummary,
  clearSessionHistory,
  getSessionHistory,
  getSettings,
  saveSettings
} from "@/services/storageService";
import type { MessageResponse, RuntimeMessage } from "@/types/messages";
import { DEFAULT_SETTINGS } from "@/types/settings";

/**
 * Service Worker Manifest V3 de TikClean.
 * Centralise l'initialisation du stockage local et le routage des actions d'extension
 * (ouverture de la page de paramètres, synchronisation d'historique).
 */
chrome.runtime.onInstalled.addListener(() => {
  void getSettings().then((existing) => {
    return saveSettings({ ...DEFAULT_SETTINGS, ...existing });
  });
});

chrome.runtime.onMessage.addListener(
  (
    message: RuntimeMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: MessageResponse) => void
  ): boolean => {
    if (!message || typeof message.type !== "string") {
      return false;
    }

    switch (message.type) {
      case "TIKCLEAN_OPEN_OPTIONS": {
        void chrome.runtime.openOptionsPage().then(
          () => sendResponse({ ok: true }),
          (error: unknown) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : "Impossible d'ouvrir les paramètres."
            })
        );
        return true;
      }

      case "TIKCLEAN_GET_SETTINGS": {
        void getSettings().then(
          (data) => sendResponse({ ok: true, data }),
          (error: unknown) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : "Erreur de lecture des paramètres."
            })
        );
        return true;
      }

      case "TIKCLEAN_UPDATE_SETTINGS": {
        void saveSettings(message.payload).then(
          (data) => sendResponse({ ok: true, data }),
          (error: unknown) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : "Erreur d'enregistrement."
            })
        );
        return true;
      }

      case "TIKCLEAN_RECORD_SESSION": {
        void appendSessionSummary(message.payload).then(
          (data) => sendResponse({ ok: true, data }),
          (error: unknown) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : "Erreur d'historique."
            })
        );
        return true;
      }

      case "TIKCLEAN_GET_HISTORY": {
        void getSessionHistory().then(
          (data) => sendResponse({ ok: true, data }),
          (error: unknown) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : "Erreur de lecture d'historique."
            })
        );
        return true;
      }

      case "TIKCLEAN_CLEAR_HISTORY": {
        void clearSessionHistory().then(
          () => sendResponse({ ok: true }),
          (error: unknown) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : "Erreur de suppression d'historique."
            })
        );
        return true;
      }

      default:
        return false;
    }
  }
);

