# openagent — instructions du projet

Application de bureau (Electron) : un agent IA qui lit, écrit et exécute dans un dossier de projet, avec un modèle local
(.gguf, node-llama-cpp) ou en ligne (Claude, Google AI Studio, OpenRouter) et un ordre de repli. Dépôt public
`JLSkyzer/openagenticskyzer`, branche `master` (on travaille directement dessus). Langue : français, avec les accents.

## Où est quoi

- `electron/main.cjs` : processus principal (fenêtre, coffre des clés, mises à jour). `electron/preload.cjs` : pont.
- `electron/worker.mjs` : le moteur, dans un `worker_threads` (agent, outils, stockage, opérations `op`).
- `electron/core/*.mts` : les modules du moteur, sans Electron. Ex. `agent.mts` (boucle), `workspace.mts` (outils de
  fichiers), `shell-tool.mts` et `background-process.mts` (commandes), `path-guard.mts` (contrôle des chemins),
  `context.mts` (instructions envoyées au modèle), `settings.mts`, `provider-chain.mts` (repli en ligne).
- `electron/renderer-src/src/` : l'interface React (Vite). `npm run renderer:build` produit `electron/renderer-dist/`.
- `electron/tests/` : les tests ; `tests/all.mts` les enregistre tous.
- `tasks/todo.md` : suivi des lots (long : lis la section « Demande du … » la plus récente, pas tout le fichier).
  `tasks/lessons.md` : les leçons, à lire avant de toucher quoi que ce soit. `docs/superpowers/` : specs et plans.
- Les notes `tasks/preparation/` (P-001…) sont dans le dépôt : plans et cadrages, sans secret ni chemin personnel.

## Commandes (depuis `electron/`)

- Lancer : `npm start` (après `npm run renderer:build`, dont dépend l'interface).
- Un test : `node --experimental-strip-types --test tests/<fichier>.mts`. Toute la suite : `npm test` (longue).
- Types : `npx tsc --noEmit -p tsconfig.core.json` et `npx tsc --noEmit -p renderer-src/tsconfig.json`.
- Les tests `npm run test:*` ouvrent une vraie fenêtre : un par un, une seule fois chacun.
- Jamais `scripts/release-win.cjs` sans `--dry-run`. Ne lance pas de gros modèle ni de build lourd sans nécessité.

## Règles de travail

- Tests d'abord, sur du réel (vrais fichiers, vrai worker) ; pas de mocks. Un nouveau test s'ajoute dans `tests/all.mts`.
- Un commit par modification terminée et vérifiée, avec les seuls fichiers modifiés (jamais `git add -A`), message
  `feat:`/`fix:`/`test:` en anglais. Pousse ensuite. Jamais `--force` ni `--no-verify`.
- Le dépôt est en `core.autocrlf=true` : édite avec les outils d'édition, pas avec des scripts qui réécrivent les fins de
  ligne. Vérifie qu'une modification s'est bien appliquée (un `replace` sans effet ne dit rien).
- Un nouveau fichier chargé par le processus principal va dans `build.files` de `electron/package.json`, dans le même commit.
- Le jeu d'outils intégrés est figé par `tests/tool-contracts.test.mts` : un nouvel outil s'ajoute à côté (voir
  `backgroundShellTools`), pas dans la liste.
- Aucun secret dans le dépôt ni dans les journaux : clés dans le coffre de l'app (`safeStorage`), jamais dans un projet.
  Seuls OpenRouter et Google AI Studio sont autorisés comme hôtes en ligne (`tests/local-only.test.mts`).
- Après une correction qui t'a appris quelque chose : une ligne dans `tasks/lessons.md` (date | ce qui a mal tourné | cause | règle).

## Pièges connus

- Sous Electron 44, `require.main !== module` pour le script d'entrée : utilise `launchedAsEntry()` (`main.cjs`).
- L'indexation sémantique tourne sur le processeur : elle est bornée (3 000 fichiers, dossiers de jeu exclus) et
  s'arrête à la fermeture du dossier. Ne la rends pas bloquante.
- Les chemins hors du projet sont refusés par `path-guard.mts` sauf les dossiers que l'utilisateur a autorisés pour ce projet.
