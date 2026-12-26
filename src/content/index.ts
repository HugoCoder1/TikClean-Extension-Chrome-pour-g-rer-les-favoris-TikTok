import { createApp } from "vue";
import { DOM_ATTRS } from "@/utils/constants";
import TikCleanApp from "./TikCleanApp.vue";
import contentStyles from "./content.css?inline";

/**
 * Monte l'application Vue 3 de TikClean dans un Shadow DOM isolé afin d'éviter
 * toute collision CSS avec les feuilles de style de TikTok.
 */
function mountTikClean(): void {
  if (document.getElementById(DOM_ATTRS.ROOT_HOST_ID)) {
    return;
  }

  const host = document.createElement("div");
  host.id = DOM_ATTRS.ROOT_HOST_ID;
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.pointerEvents = "none";
  host.style.zIndex = "2147483000";

  const shadowRoot = host.attachShadow({ mode: "open" });

  const styleElement = document.createElement("style");
  styleElement.textContent = contentStyles;
  shadowRoot.appendChild(styleElement);

  const mountNode = document.createElement("div");
  shadowRoot.appendChild(mountNode);

  (document.body ?? document.documentElement).appendChild(host);

  createApp(TikCleanApp).mount(mountNode);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountTikClean, { once: true });
} else {
  mountTikClean();
}

