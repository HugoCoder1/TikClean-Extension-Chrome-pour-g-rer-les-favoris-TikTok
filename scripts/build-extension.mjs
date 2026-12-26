import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { build } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");

const sharedResolve = {
  alias: {
    "@": path.resolve(rootDir, "src")
  }
};

/**
 * Compile l'extension Chrome Manifest V3 (Vue 3) en trois passes distinctes :
 * 1. Pages HTML (popup et options) avec partage de chunks Vue.
 * 2. Content script autonome au format IIFE (injection fiable sans conflits ES modules).
 * 3. Service worker d'arrière-plan en module ES autonome.
 */
async function buildExtension() {
  if (existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  console.log("[TikClean] 1/3 Compilation de la popup et des paramètres (Vue 3)...");
  await build({
    root: rootDir,
    base: "./",
    configFile: false,
    plugins: [vue()],
    resolve: sharedResolve,
    publicDir: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: path.resolve(rootDir, "popup.html"),
          options: path.resolve(rootDir, "options.html")
        },
        output: {
          entryFileNames: "assets/[name]-[hash].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash].[ext]"
        }
      }
    }
  });

  console.log("[TikClean] 2/3 Compilation du content script Vue 3 (IIFE)...");
  await build({
    root: rootDir,
    configFile: false,
    plugins: [vue()],
    resolve: sharedResolve,
    publicDir: false,
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      __VUE_OPTIONS_API__: JSON.stringify(false),
      __VUE_PROD_DEVTOOLS__: JSON.stringify(false),
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: JSON.stringify(false)
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      cssCodeSplit: false,
      lib: {
        entry: path.resolve(rootDir, "src/content/index.ts"),
        name: "TikCleanContent",
        formats: ["iife"],
        fileName: () => "content.js"
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true
        }
      }
    }
  });

  console.log("[TikClean] 3/4 Compilation du pont MAIN world (retrait silencieux)...");
  await build({
    root: rootDir,
    configFile: false,
    resolve: sharedResolve,
    publicDir: false,
    define: {
      "process.env.NODE_ENV": JSON.stringify("production")
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: path.resolve(rootDir, "src/content/page-bridge.ts"),
        name: "TikCleanPageBridge",
        formats: ["iife"],
        fileName: () => "page-bridge.js"
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true
        }
      }
    }
  });

  console.log("[TikClean] 4/4 Compilation du service worker...");
  await build({
    root: rootDir,
    configFile: false,
    resolve: sharedResolve,
    publicDir: false,
    define: {
      "process.env.NODE_ENV": JSON.stringify("production")
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: path.resolve(rootDir, "src/background/index.ts"),
        formats: ["es"],
        fileName: () => "background.js"
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true
        }
      }
    }
  });

  // Copie des ressources statiques MV3 (manifest, icônes, feuille légère d'overlay cartes).
  cpSync(
    path.resolve(rootDir, "public/manifest.json"),
    path.resolve(distDir, "manifest.json")
  );
  cpSync(
    path.resolve(rootDir, "public/icons"),
    path.resolve(distDir, "icons"),
    { recursive: true }
  );
  cpSync(
    path.resolve(rootDir, "src/content/content-overlay.css"),
    path.resolve(distDir, "content-overlay.css")
  );

  console.log("[TikClean] Build Vue 3 terminé dans dist/");
}

buildExtension().catch((error) => {
  console.error("[TikClean] Échec du build :", error);
  process.exit(1);
});
