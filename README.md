# PixelClean Desktop

Application de bureau **Tauri 2** pour **PixelClean** : le composant web [`<pc-editor>`](https://github.com/jezoock/pixClean) (bibliothèque Stencil `pixelclean` 2.1, construite sur [`dot-stash`](https://github.com/jezoock/dot-stash)) dans une fenêtre native, avec un menu, des raccourcis, des boîtes de dialogue et l'accès aux fichiers du système.

Windows (installeurs MSI et NSIS), macOS (DMG, Apple Silicon et Intel) et Linux (AppImage et deb).

## Fonctionnalités

- **L'éditeur PixelClean complet** : détection de grille, anti-mixels, palette, fond, préréglages, annuler/rétablir. Les réglages et les préréglages perso sont mémorisés d'une session à l'autre (`persist`).
- **Menu natif** et raccourcis :

  | Menu                                    | Raccourci                               | Action                                                                                         |
  | --------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------- |
  | Fichier → Ouvrir une image…             | `Ctrl/Cmd+O`                            | Boîte de dialogue native (PNG, JPEG, WebP)                                                     |
  | Fichier → Enregistrer                   | `Ctrl/Cmd+S`                            | Écrit le PNG nettoyé dans le fichier courant, ou demande où l'écrire la première fois          |
  | Fichier → Enregistrer sous…             | `Ctrl/Cmd+Maj+S`                        | Demande toujours où écrire le PNG                                                              |
  | Fichier → Aperçu & Export PNG…          | `Ctrl/Cmd+E`                            | Affiche le panneau « Export » de l'éditeur (échelle, PNG indexé ou RGBA, taille)               |
  | Fichier → Quitter                       | `Ctrl+Q` (Linux), `Cmd+Q` (macOS)       | Ferme, après confirmation s'il reste des modifications                                         |
  | Affichage → Zoom avant / arrière / 100 % | `Ctrl/Cmd+=`, `Ctrl/Cmd+-`, `Ctrl/Cmd+0` | Zoom de l'interface                                                                            |
  | Affichage → Plein écran                 | `F11` (`Ctrl+Cmd+F` sur macOS)          |                                                                                                |
  | Affichage → Langue                      |                                         | Automatique (langue du système), Français ou English : voir « Langues » ci-dessous             |

- **Langues** : l'application est en **français** et en **anglais** : l'éditeur (`<pc-editor>` 2.1, prop `locale`), les menus natifs, le titre de la fenêtre et les boîtes de dialogue (ouvrir, enregistrer, confirmations, erreurs). Par défaut elle suit **la langue du système** (une langue non traduite donne l'anglais). *Affichage → Langue* permet de choisir *Automatique*, *Français* ou *English* ; le choix est **retenu** d'un lancement à l'autre (voir « Langues » dans l'architecture).

- **Ouvrir une image** par le menu, le bouton « Importer » de l'éditeur, « Ouvrir avec » / double-clic (associations de fichiers PNG, JPEG, WebP), un argument en ligne de commande, un glisser-déposer sur la fenêtre ou un collage (`Ctrl/Cmd+V`, fichier ou image du presse-papiers). Une seule instance : « Ouvrir avec » pendant que l'application tourne ouvre l'image dans la fenêtre existante.
- **Appliquer = enregistrer sur le disque** : « Exporter PNG » (en-tête de l'éditeur ou panneau Export) fait la même chose que *Fichier → Enregistrer*. Le PNG est encodé avec les encodeurs du moteur (`encodePngIndexed` / `encodePngRgba` de `pixelclean/engine`) selon les réglages du panneau Export (échelle 1 à 32, indexé ou RGBA). Les palettes (`.gpl`, `.hex`, `.pal`) s'exportent depuis le panneau **Palette** de l'éditeur, par la même boîte « Enregistrer » native.
- **Document** : le titre de la fenêtre suit le fichier courant et les modifications non enregistrées (`• sprite.png — PixelClean`) ; fermer, quitter, ou ouvrir une autre image demande d'abord *Enregistrer / Ne pas enregistrer / Annuler*.

## Prérequis

- **Node.js 22.18** ou plus récent (LTS 22 conseillée), npm.
- **Rust** stable (via `rustup`) et les **dépendances système de Tauri 2** (voir la [page officielle](https://v2.tauri.app/start/prerequisites/)) :

### Windows (PowerShell)

```powershell
# Outils de compilation C++ (MSVC) : charge de travail « Développement Desktop en C++ »
winget install --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"

# Rust (chaîne MSVC)
winget install --id Rustlang.Rustup
rustup default stable-msvc

# Node.js LTS
winget install --id OpenJS.NodeJS.LTS

# WebView2 : déjà présent sur Windows 10 (à jour) et 11 ; sinon :
winget install --id Microsoft.EdgeWebView2Runtime
```

Rouvrez PowerShell après ces installations (pour le `PATH`), puis vérifiez avec `rustc -V`, `cargo -V` et `node -v`. Pour construire l'installeur **MSI**, la fonctionnalité Windows facultative *VBSCRIPT* doit être activée (Paramètres → Système → Fonctionnalités facultatives) ; l'installeur NSIS n'en a pas besoin.

### macOS

```bash
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

### Linux (Debian / Ubuntu)

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

## Installation et développement

PixelClean et dot-stash ne sont pas publiés sur npm : `package.json` référence les archives `.tgz` de leurs releases GitHub (`.npmrc` : `allow-remote=root`). `npm ci` installe dot-stash 0.3.0 (peerDependency), `@stencil/core` et `pixelclean` 2.1.0.

```powershell
npm ci
npm run dev
```

`npm run dev` lance `tauri dev` : le serveur Vite (http://localhost:5173, rechargement à chaud du frontend) et l'application Rust, recompilée à chaque modification de `src-tauri/`. La première compilation Rust prend plusieurs minutes.

> Si le téléchargement direct d'une archive échoue (dépôt privé, proxy), téléchargez-la avec `gh release download v2.1.0 -R jezoock/pixClean -p '*.tgz'` et installez le fichier avec `npm install --no-save .\pixelclean-2.1.0.tgz` (le `package.json` commité garde l'URL de la release).

## Commandes

| Commande               | Rôle                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`          | `tauri dev` : Vite + application de bureau, rechargement à chaud                             |
| `npm run build`        | `tauri build` : build Vite (`dist/`), binaire optimisé et installeurs de la plateforme       |
| `npm run typecheck`    | `tsc --noEmit` sur le frontend (`src/`)                                                      |
| `npm run build:web`    | Build du frontend seul (`dist/`)                                                             |
| `npm run dev:web`      | Frontend seul dans un navigateur (sans les fonctions natives : l'éditeur travaille seul)     |
| `npm run check:rust`   | `cargo check` de `src-tauri/` (nécessite `dist/` : lancez `npm run build:web` avant)         |
| `npm run lint:rust`    | `cargo clippy` (avertissements = erreurs), comme la CI                                       |
| `npm run fmt:rust`     | `cargo fmt`                                                                                  |
| `npm run icons`        | Régénère les icônes de `src-tauri/icons/` depuis `app-icon.svg` (`tauri icon`)              |

`npm run build` dépose les installeurs dans `src-tauri/target/release/bundle/` : `msi/` et `nsis/` sous Windows, `dmg/` et `macos/` sous macOS, `appimage/` et `deb/` sous Linux. Pour un binaire sans installeur : `npm run tauri -- build --no-bundle`.

> Après `npm run icons`, supprimez les dossiers `src-tauri/icons/android` et `src-tauri/icons/ios` (l'application ne vise que le bureau).

## Développer contre un clone local de pixClean

Pour tester une modification de `pixelclean` avant sa release, construisez l'archive dans le clone puis installez-la **sans modifier** `package.json` :

```powershell
cd ..\pixClean
npm ci
npm pack                      # construit la bibliothèque et produit pixelclean-<version>.tgz
cd ..\pixClean-desktop
npm install --no-save ..\pixClean\pixelclean-2.1.0.tgz
npm run dev
```

Recommencez `npm pack` puis `npm install --no-save …` après chaque modification de pixClean (puis relancez `npm run dev` : Vite garde un cache des dépendances pré-empaquetées). Pour revenir à la version publiée : `npm ci`. Gardez un seul `@stencil/core` dans l'arbre (`npm ls @stencil/core`).

## Publier une version

Le workflow `.github/workflows/release.yml` se déclenche sur un tag `v*`. Il refuse le tag s'il ne correspond pas à la version de `package.json`, de `src-tauri/tauri.conf.json` **et** de `src-tauri/Cargo.toml`, crée une release GitHub en brouillon, construit les installeurs (Windows, macOS Apple Silicon et Intel, Linux) avec `tauri-apps/tauri-action`, les y attache, puis publie la release.

```powershell
git switch -c release/v2.1.0
npm version 2.1.0 --no-git-tag-version
# Mettez la même version dans src-tauri/tauri.conf.json ("version") et src-tauri/Cargo.toml ([package] version), puis :
cargo check --manifest-path src-tauri/Cargo.toml   # met à jour src-tauri/Cargo.lock (npm run build:web avant)
git add package.json package-lock.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "chore(release): v2.1.0"
git push -u origin release/v2.1.0
# Après le merge de la PR dans main :
git switch main
git pull
git tag v2.1.0
git push origin v2.1.0
```

Windows PowerShell 5.1 n'accepte pas `&&` : une commande par ligne, comme ci-dessus. Si le workflow échoue, supprimez le tag (`git push origin --delete v2.1.0`, `git tag --delete v2.1.0`), corrigez, puis repoussez-le.

Les installeurs ne sont **pas signés** : Windows SmartScreen affiche un avertissement (« Informations complémentaires » → « Exécuter quand même ») et macOS Gatekeeper demande d'ouvrir l'application par clic droit → Ouvrir. La signature se configure plus tard dans `bundle` de `tauri.conf.json` et les secrets du workflow.

## Architecture

```text
index.html            La page : <main id="app">, où le frontend monte <pc-editor>
src/
  main.ts             Monte <pc-editor> (mode standalone, worker, persistance) et le relie au natif :
                      menu, ouverture (dialogue, argument, glisser-déposer, collage), enregistrement,
                      état du document (chemin, modifications), titre, confirmation à la fermeture
  i18n.ts             Langue de l'application (Auto / Français / English), choix retenu, textes des dialogues
  export-png.ts       Encode le résultat en PNG (encodePngIndexed / encodePngRgba du moteur) selon le panneau Export
  paths.ts            Utilitaires de chemins (POSIX et Windows)
  style.css           La page autour de l'éditeur (l'éditeur apporte son thème)
src-tauri/
  tauri.conf.json     Fenêtre, CSP, associations de fichiers, cibles des installeurs
  capabilities/       Ce que la page a le droit d'appeler (moindre privilège)
  src/main.rs         Plugins, instance unique, argument de lancement, dépôt de fichiers, événements macOS
  src/menu.rs         Menu natif et raccourcis ; zoom, plein écran, langue, aide
  src/i18n.rs         Textes des menus natifs en français et en anglais, langue du système
  src/open_file.rs    Fichiers donnés par le système : validation, scope fs par fichier, envoi au frontend
  icons/              Icônes générées par `tauri icon` depuis app-icon.svg
.github/workflows/    ci.yml (typecheck, build, fmt, clippy, tests) ; release.yml (installeurs sur tag v*)
```

### `<pc-editor>` dans l'application

- **Enregistrement** : `defineCustomElement()` de `pixelclean/components/pc-editor.js` définit `<pc-editor>` et les `ds-*` qu'il affiche, chacun seulement s'il n'est pas déjà défini (pas de double enregistrement). L'application n'enregistre aucun autre composant dot-stash et ne charge aucune feuille de style de dot-stash : le thème PixelClean est dans le composant.
- **Mode `standalone`** : l'application est l'hôte autonome de l'éditeur (il n'y a pas d'éditeur hôte qui lui donnerait une image et reprendrait le résultat, cas du mode `plugin`). Les actions de l'éditeur sont branchées sur le natif pour ne pas doubler le menu : « Importer » ouvre la boîte de dialogue native (le sélecteur de fichiers du WebView ne donne pas le chemin) ; « Exporter PNG » et l'export PNG du panneau sont *Enregistrer*, et les exports de palette du panneau Palette ouvrent une boîte « Enregistrer » (tous sont l'événement annulable `pcExport`, qui remonte jusqu'à l'éditeur et que l'application intercepte). Le collage et le dépôt passent par l'application (chemin et état du document connus).
- **Images** : le fichier est lu en octets (`readFile` du plugin fs) et donné à `setImage()` sous forme de `Blob`. Le collage donne le fichier du presse-papiers, ou l'image lue par le plugin clipboard-manager (`PixelBuffer`).
- **Enregistrement** : `getResult()` (attend le calcul en cours), encodage PNG selon les réglages du panneau Export (suivis par `pcExportSettingsChange`), écriture par `writeFile`.
- **Modifications non enregistrées** : un `pcChange` (ou un changement des réglages d'export) après le chargement de l'image ; les `pcChange` émis pendant le chargement (détection de la grille) ne comptent pas.

### Langues

- **Choix** : *Automatique* (défaut), *Français* ou *English*, dans *Affichage → Langue* (case cochée = choix courant). *Automatique* prend la première langue de `navigator.languages` que l'application connaît (`fr-CA` donne `fr`), sinon l'anglais : c'est la règle du `'auto'` de `<pc-editor>`, donc l'éditeur et l'application s'accordent toujours. En *Automatique*, un changement de langue du système est suivi sans relancer.
- **Mémorisation** : le choix est écrit dans le `localStorage` du WebView de l'application (clé `pixclean.language`), comme les réglages de l'éditeur ; il est relu au démarrage. Sans choix mémorisé, ou si le stockage est indisponible, c'est *Automatique*.
- **Propagation** : le frontend (`src/i18n.ts`) résout la langue, la donne à l'éditeur (`editor.locale`), pose `lang` sur la page, traduit le titre et les boîtes de dialogue, puis envoie la langue et le choix au Rust avec la commande `set_language`, qui reconstruit le menu natif (`src-tauri/src/menu.rs`, textes de `src-tauri/src/i18n.rs`) et coche le choix courant. Avant que le frontend ne réponde, le menu est dans la langue du système (crate `sys-locale`).
- **Pas traduit** : les métadonnées des installeurs (`shortDescription`, `longDescription` et langue des installeurs MSI/NSIS dans `tauri.conf.json`) sont en français, car elles sont figées à la construction.
- **Erreurs** : l'éditeur affiche ses propres erreurs (`pcError`, avec un `code`) dans un toast, dans sa langue ; les erreurs de l'application (lecture, encodage, écriture d'un fichier) sont ses propres messages, traduits.

### Worker et CSP

- Le moteur tourne dans un **Web Worker module** : `import workerUrl from 'pixelclean/worker?url'` le fait émettre par Vite dans `dist/assets/`, et `editor.workerUrl = workerUrl` le désigne. Il est servi par la même origine que la page (serveur Vite en développement, protocole de Tauri `tauri://localhost` / `http://tauri.localhost` dans l'application installée) et autorisé par `worker-src 'self'`.
- **CSP stricte** (`app.security.csp`, et `devCsp` pour `tauri dev`) : `script-src 'self'` (pas de `unsafe-eval`), `worker-src 'self'`, `connect-src` limité à l'IPC de Tauri, `object-src 'none'`. Stencil injecte les styles des composants dans des éléments `<style>` à l'exécution : `style-src 'self' 'unsafe-inline'`, comme le documente pixClean, et `dangerousDisableAssetCspModification: ["style-src"]` pour que Tauri n'y ajoute pas de hachages (un hachage ou un nonce dans la directive ferait ignorer `'unsafe-inline'` au navigateur).

### Sécurité (capabilities)

La page n'a que les permissions de `src-tauri/capabilities/main.json` :

- `dialog` : ouvrir, enregistrer, messages ;
- `fs` : `read-file` et `write-file` **sans scope statique** : chaque fichier choisi par l'utilisateur est ajouté au scope à l'exécution, un par un (par le plugin dialog pour les fichiers des boîtes de dialogue ; par `src-tauri/src/open_file.rs` pour l'argument de lancement, « Ouvrir avec », l'instance unique et le glisser-déposer, après vérification de l'extension) ;
- `clipboard-manager` : lire une image seulement ;
- `core` : écouter les événements du menu, changer le titre, fermer la fenêtre ; lire une image native (taille, pixels) ;
- `allow-frontend-ready` et `allow-set-language` : les deux commandes de l'application (récupérer l'image de lancement ; dire au Rust la langue du menu).

Le plugin opener n'est utilisé que côté Rust (menu Aide) : la page n'y a pas accès.

