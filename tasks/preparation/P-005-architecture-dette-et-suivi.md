# P-005 — Architecture, dette et suivi documentaire

- **Date** : 2026-12-04
- **Statut** : fait en partie (2026-12-07) — idée 29 faite (lot A) ; idée 20 : test `todo-commits.test.mts`, limité aux bilans datés du 2026-12-07 ; idée 21 : un seul domaine extrait (`core/knowledge-ops.mts`, 3 opérations), les 78 autres opérations restent dans `worker.mjs`
- **Question posée** : quels points d'architecture, de dette et de suivi doivent être revus dans l'appli Electron ?
- **Périmètre** : `electron/` et `tasks/`.

## Réponse courte

Le processus de travail (`worker.mjs`) concentre 56 opérations dans un seul gestionnaire. Plusieurs fichiers sont très longs, et des commentaires d'historique (« ruling F6 », « final review I2 ») ne sont compréhensibles que dans `todo.md`. Le suivi documentaire a des trous : trois commits récents ne figurent dans aucun fichier `tasks/`, et une note sur les fournisseurs est périmée. Les idées retenues sont 21 (découpage par domaine), 20 (lien commit/tâche) et 29 (note périmée). L'idée 12 (taille maximale par fichier) est écartée.

## Faits

- **Un seul gestionnaire** : `worker.mjs` compte 56 `if (op ===` (vérifié par grep), à partir de `worker.mjs:1265` (lu par l'agent).
- **Fichiers longs** : `core/local-engine.mts` 896 lignes, `model-download.mts` 661, `catalogue-service.mts` 464, `mcp-client.mts` 460, `cuda-pack.mts` 431 ; côté rendu, `CatalogueSection.tsx` 520, `bridge.ts` 490, `reducer.ts` 416 (lu par l'agent, comptages non revérifiés).
- **Commentaires d'historique** : `main.cjs:147` (« ruling F6 »), `main.cjs:395-398` (« final review I2 »), `main.cjs:158` (« D-CUDA-2 ») (lu par l'agent).
- **Formats coexistants** : `.cjs` à la racine, `.mjs` pour le worker, `.mts` ailleurs, sans règle écrite (lu par l'agent).
- **Commits absents de `tasks/`** : `7375cc3`, `b1b9660`, `d2af3ca` n'apparaissent dans aucun fichier `tasks/*.md` ni `tasks/*.txt` (vérifié par grep, résultat 0 pour chacun).
- **Note périmée** : `tasks/todo.md:3351` dit que les fournisseurs `ollama`, `lmstudio` et `llamacpp` restent à retirer (`providers.ts`, `connections.mts`, `provider.mts`) ; le rapport affirme que ces fichiers n'existent plus dans `electron/` (lu par l'agent, non revérifié).
- **Incohérence** : `tasks/todo.md:3761-3771` dit « laissé pour un lot suivant » pour la reprise après erreur de lecture et les écritures pendant un déplacement, alors que `7375cc3` et `d2af3ca` corrigent ces points (lu par l'agent).

## Idées retenues

| N° | Idée | Détail |
|---|---|---|
| 21 | Découper le processus de travail par domaine | un module par domaine (agent, modèles, catalogue, données), sans changer les opérations exposées |
| 20 | Chaque correction citée par son commit dans `tasks/` | une ligne de bilan donne l'identifiant, et une vérification automatique relie `tasks/` à git |
| 29 | Corriger la note périmée | corriger ou barrer la ligne de `todo.md:3351` dans le même lot |

## Écartée

- **Idée 12 (taille maximale par fichier, 2 000 lignes)** : écartée par l'utilisateur. Elle reste une référence (hermes-agent l'applique, voir P-009). À reconsidérer si le découpage de 21 ne suffit pas.

## Options et compromis

- **Idée 21** : découper par domaine est lent mais sûr si l'on garde les noms d'opérations. Un découpage trop rapide casse les tests de fenêtre, qui ne tournent pas dans `npm test`.
- **Idée 20** : une vérification automatique peut échouer sur les anciens bilans ; il faut la limiter aux lots à venir.

## Recommandation

Traiter 29 tout de suite (coût nul). Mettre en place 20 pour les lots suivants. Préparer 21 par lot, en commençant par le domaine le moins couplé.

## Non vérifié

- Les comptages de lignes (rapports d'agents, non revérifiés un par un).
- L'existence des fichiers fournisseurs cités dans `todo.md:3351` (rapporté, à confirmer).

## Questions restant à trancher

- Le découpage de `worker.mjs` (21) se fait-il avant ou après les corrections de sécurité de P-003 ?
- Faut-il archiver les anciens bilans de `todo.md`, qui pèse 564 Ko ?
