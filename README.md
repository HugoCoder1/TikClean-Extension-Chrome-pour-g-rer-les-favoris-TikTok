# TikClean — Extension Chrome pour gérer les favoris TikTok

**TikClean** est une extension Chrome **Manifest V3** développée en **Vue 3** (Composition API), TypeScript, Vite et Tailwind CSS permettant de sélectionner plusieurs vidéos dans vos **favoris TikTok** et de les retirer progressivement, directement depuis l'interface web officielle de TikTok (`https://www.tiktok.com`).

Elle fonctionne **100 % côté client**, sans serveur externe, sans base de données distante, sans collecter d'identifiants ni de cookies, et sans recourir à des API privées non documentées.

---

## Fonctionnalités principales

- **Intégration native et stricte dans la vue Favoris** :
  - S'active uniquement lorsque vous êtes **connecté à votre compte TikTok** et consultez l'onglet **Favoris** de **votre propre profil** (jamais sur les publications personnelles, les vidéos aimées, les republications ou le profil d'un autre utilisateur).
  - Affiche un bouton flottant discret en bas à droite (et une barre flottante centrée en mode sélection) dans un Shadow DOM isolé, sans décaler la mise en page de TikTok.
  - Vérifie l'appartenance réelle de chaque carte à la grille des favoris avant de proposer son retrait.
- **Mode sélection non intrusif** :
  - Cases à cocher superposées directement sur les miniatures uniquement quand le mode sélection est actif.
  - Clic direct sur une carte pour sélectionner ou désélectionner.
  - Actions rapides : **Tout sélectionner**, **Tout désélectionner**, **Sélection inversée**, et compteur en direct.
  - Aucune modification des autres onglets du profil et aucune perturbation de la navigation native TikTok hors mode sélection.
- **Chargement infini natif** :
  - Détection automatique des nouvelles vidéos ajoutées au DOM via `MutationObserver`.
  - Déduplication par identifiant numérique TikTok (`/video/<id>` et `/photo/<id>`).
  - Conservation intacte des sélections lors du chargement de nouvelles cartes.
  - Bouton **« Charger plus de favoris »** déclenchant le défilement natif de TikTok.
- **Suppression progressive fiable et vérifiée** :
  - Confirmation explicite obligatoire avant toute opération (modale détaillée par défaut, ou confirmation rapide en deux temps dans la barre d'outils).
  - **Mode silencieux par défaut** (`page-bridge.js` en `world: "MAIN"`) : retire chaque vidéo ou carrousel `/photo/` sans ouvrir aucune modale, sans son et sans quitter votre onglet Favoris, en vérifiant la réponse TikTok (`HTTP 2xx` + `status_code === 0`).
  - **Mode secours « Interface native »** disponible dans les paramètres : ouvre la modale en sourdine, vérifie l'état réel du bouton Favoris avant/après clic et restaure l'onglet Favoris.
  - Contrôles temps réel : **Mettre en pause**, **Reprendre**, **Arrêter définitivement**.
  - Pause automatique si TikTok affiche une vérification de sécurité (captcha), sans jamais tenter de la contourner.
  - Liste détaillée des échecs non confirmés avec possibilité de les resélectionner.
  - Cache local de reprise (12 h) pour éviter le retrait accidentel de vidéos déjà traitées.
- **Popup Chrome & page de paramètres (`chrome.storage.local`)** :
  - Activation / désactivation rapide de l'extension.
  - État en direct de l'onglet TikTok actif et statistiques de la dernière session.
  - Réglages persistants : délai entre deux opérations (`800 ms` à `10 s`), taille maximale de lot (`1` à `200`), fenêtre de confirmation détaillée, thème **Système / Clair / Sombre**, conservation et effacement de l'historique local.

---

## Analyse du DOM TikTok et stratégie de fiabilité

TikClean s'appuie sur les attributs stables exposés par l'interface desktop de TikTok (`data-e2e` et ARIA) avec des stratégies de repli ordonnées, centralisées dans [`src/utils/selectors.ts`](src/utils/selectors.ts) :

| Élément ciblé | Sélecteurs prioritaires | Stratégie de repli / vérification |
| --- | --- | --- |
| Onglet Favoris du profil | `[data-e2e="favorite-tab"]`, `[data-e2e="favorites-tab"]` | `[role="tab"][data-e2e*="favorite" i]`, `[role="tab"][class*="PFavorite"]` + vérification `aria-selected="true"` et sous-onglet `#posts` |
| Grille & cartes favorites | `[data-e2e="favorites-item-list"]`, `[data-e2e="favorites-item"]` | Liens `a[href*="/video/"]` et `a[href*="/photo/"]` dans la grille active, dédupliqués par ID numérique |
| Modale vidéo & fermeture | `[data-e2e="browse-video"]`, `[data-e2e="browse-close"]` | `[role="dialog"]`, boutons `aria-label` Fermer/Close, ou touche `Escape` / `history.back()` |
| Bouton natif Favoris | `[data-e2e="browse-collect-icon"]`, `[data-e2e="browse-favorite-icon"]`, `[data-e2e="favorite-icon"]` | `[data-e2e="undefined-icon"]` adjacent à `browse-like-icon`, puis motif multilingue sur `button[aria-label]` |
| Vérification d'état réel | `aria-pressed` (`"true"` → `"false"`) | `aria-label` explicite et disparition de la couleur jaune active `#FACE15` / `rgb(250, 206, 21)` du SVG |

Si l'état réel ne peut pas être lu avec certitude (`STATE_UNVERIFIABLE`) ou ne change pas après clic (`TOGGLE_NOT_CONFIRMED`), TikClean remonte une erreur explicite dans le panneau de progression et ne déclare jamais la vidéo comme supprimée.

---

## Architecture du projet

```text
├── public/
│   ├── manifest.json             # Manifest Chrome V3
│   └── icons/                    # Icônes 16, 32, 48 et 128 px
├── scripts/
│   ├── build-extension.mjs       # Build Vite multi-cibles (popup/options, content IIFE, SW ES)
│   └── generate-icons.mjs        # Générateur d'icônes PNG
├── src/
│   ├── background/               # Service worker Manifest V3
│   ├── components/               # Composants SFC Vue 3 (barre de grille, confirmation, progression, toasts)
│   ├── content/                  # Point d'entrée Vue 3 Shadow DOM (<Teleport>) + styles overlay cartes
│   ├── hooks/                    # Composables Vue 3 (scanner DOM, sélection, moteur de lots, paramètres, thème)
│   ├── options/                  # Page de paramètres complets (Vue 3)
│   ├── popup/                    # Popup Chrome compacte (Vue 3)
│   ├── services/                 # Détection DOM, overlays, scroll infini, pilote natif, stockage
│   ├── styles/                   # CSS Tailwind partagé (popup & options)
│   ├── types/                    # Interfaces TypeScript strictes (zéro `any`)
│   └── utils/                    # Sélecteurs, utilitaires async, thème, formatage, constantes
└── tests/                        # Tests unitaires et d'intégration DOM (Vitest + jsdom)
```

---

## Installation et compilation

### Prérequis

- **Node.js** 20+ et **npm** 10+
- **Google Chrome** (ou navigateur Chromium compatible Manifest V3)

### Commandes

```bash
# 1. Installer les dépendances
npm install

# 2. Vérifier les types, le lint, les tests et compiler l'extension
npm run check

# Ou individuellement :
npm run typecheck
npm run lint
npm run test
npm run build
```

> **Note Windows PowerShell** : si votre politique d'exécution PowerShell bloque `npm.ps1`, exécutez `npm.cmd install` et `npm.cmd run build`.

Le build génère l'extension prête à l'emploi dans le dossier **`dist/`**.

---

## Charger l'extension dans Chrome

1. Compilez le projet avec `npm run build` afin de générer le dossier `dist/`.
2. Ouvrez Google Chrome et accédez à l'adresse **`chrome://extensions`**.
3. Activez le **Mode développeur** (interrupteur en haut à droite).
4. Cliquez sur **Charger l'extension non empaquetée** (*Load unpacked*).
5. Sélectionnez le dossier **`dist/`** à la racine de ce projet.
6. Épinglez l'icône **TikClean** dans la barre d'extensions Chrome si vous souhaitez accéder rapidement à la popup.

---

## Étapes pour tester le fonctionnement

1. **Vérification de la popup et des paramètres** :
   - Cliquez sur l'icône TikClean dans Chrome : vérifiez l'interrupteur d'activation et ouvrez la page **Paramètres**.
   - Ajustez par exemple le délai à `2,0 s`, la limite de lot à `20`, et testez les thèmes Clair / Sombre / Système.
2. **Détection des favoris** :
   - Ouvrez `https://www.tiktok.com`, connectez-vous à votre compte, allez sur votre **Profil** puis ouvrez l'onglet **Favoris**.
   - Le bouton flottant **« Mode sélection »** apparaît en bas à droite avec le nombre de vidéos actuellement chargées.
3. **Sélection multiple et chargement infini** :
   - Activez **Mode sélection** : des cases à cocher apparaissent sur chaque vidéo.
   - Cliquez sur quelques vidéos, puis testez **Tout**, **Aucun**, **Inverser** et vérifiez le compteur.
   - Cliquez sur **« Charger plus de favoris »** : de nouvelles vidéos sont détectées par le `MutationObserver` sans perdre vos sélections existantes.
4. **Suppression progressive vérifiée** :
   - Sélectionnez 2 ou 3 vidéos de test puis cliquez sur **« Retirer des favoris »**.
   - Vérifiez la fenêtre de confirmation (nombre de vidéos, délai, durée estimée) puis cliquez sur **Confirmer le retrait**.
   - Observez l'ouverture de chaque modale native, le passage de l'icône favoris à l'état inactif, la mise à jour en direct du panneau de progression, puis testez **Mettre en pause** / **Reprendre** et **Arrêter**.
   - Ouvrez de nouveau la popup Chrome pour consulter les statistiques de la session enregistrée.

---

## Limites connues

- **Dépendance au DOM public de TikTok** : TikTok met régulièrement à jour ses composants front-end. Même si TikClean utilise des attributs `data-e2e`, ARIA et plusieurs fallbacks, une refonte majeure de TikTok peut nécessiter la mise à jour de [`src/utils/selectors.ts`](src/utils/selectors.ts). Dans ce cas, l'extension affiche une erreur explicite plutôt que d'annoncer un faux succès.
- **Virtualisation des très longues listes** : sur des comptes contenant des centaines ou milliers de favoris, TikTok peut démonter du DOM les cartes très éloignées du viewport. Si une carte sélectionnée n'est plus présente dans le DOM au moment de son traitement, TikClean la signale proprement (`CARD_NOT_FOUND`) pour qu'elle puisse être traitée après défilement.
- **Limitation de cadence et vérifications TikTok** : un délai trop court ou un lot très volumineux peut amener TikTok à afficher un captcha ou à ignorer temporairement des clics. TikClean recommande un délai d'au moins `1,8 s` et se met automatiquement en pause si une vérification de sécurité apparaît.
- **Onglet actif recommandé** : les navigateurs limitent les timers et les rendus DOM sur les onglets en arrière-plan ; gardez l'onglet TikTok visible pendant l'exécution d'un lot.
- **Vidéos supprimées ou passées en privé par leur auteur** : certaines vidéos inaccessibles peuvent ne pas exposer le bouton natif Favoris dans la modale web ; elles apparaîtront dans la liste des échecs non confirmés.
- **Sous-onglet Vidéos uniquement** : la sélection multiple cible les vidéos et carrousels photo de l'onglet Favoris (et non les sons, effets ou hashtags enregistrés).

