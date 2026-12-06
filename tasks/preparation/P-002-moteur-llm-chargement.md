# P-002 — Moteur de chargement des modèles LLM

- **Date** : 2026-12-04
- **Statut** : brouillon
- **Question posée** : comment le moteur charge-t-il et exécute-t-il les modèles `.gguf`, et quelles améliorations en découlent ?
- **Périmètre** : `electron/core/` (et `electron/worker.mjs`), hors `node_modules`.

## Réponse courte

Le moteur est embarqué : `node-llama-cpp` (version `^3.21.1`) tourne dans un worker thread, un seul modèle chargé à la fois. La règle produit (`.gguf` locaux, aucun fournisseur distant) est respectée. Les idées retenues portent sur la libération du modèle (2), son déchargement à l'inactivité (4), la vérification des fichiers à l'ajout (5, 24), la performance (6), le diagnostic Vulkan (7), l'intégrité du catalogue (8) et l'honnêteté de l'affichage mémoire (28).

## Faits

- **Dépendance** : `electron/package.json:183`, `"node-llama-cpp": "^3.21.1"` (vérifié).
- **Libération** : `electron/core/local-engine.mts:580-586`, `disposeLocked` met `loaded` à `null` puis appelle `context.dispose()` sans `try/finally` (vérifié). Si `dispose` lève, le modèle n'est jamais libéré.
- **Déchargement** : `disposeEngine` n'est appelé qu'à la migration du dossier de données et à l'arrêt (`local-engine.mts`, lu par l'agent). Aucun déchargement à l'inactivité ni action utilisateur (lu par l'agent).
- **Marge Vulkan** : `electron/core/llama-runtime.mts:116-125`, `min(20 % du total, 2,5 Gio)`, sur Windows seulement, avec un commentaire qui attribue la marge à un écart d'environ 1 Gio entre `VK_EXT_memory_budget` et `nvidia-smi` (vérifié).
- **Débordement Vulkan** : cause inconnue (`tasks/todo.md:3637`). Le code ne lit ni la mémoire partagée ni le compteur par processus (lu par l'agent).
- **Ajout de fichier** : `electron/core/gguf-library.mts:53-63` accepte tout fichier existant dont le nom finit par `.gguf` ; l'en-tête n'est lu qu'au chargement (`local-engine.mts:104`, lu par l'agent).
- **Lecteur GGUF** : `readGgufFileInfo` vient de `node-llama-cpp` (`local-engine.mts:9`, vérifié). Notre code n'a pas de bornes propres.
- **Cache du prompt système** : `tasks/todo.md:3650`, environ 4 000 jetons relus à chaque tour, soit 29 s sur le 27B (vérifié).
- **MTP** : `tasks/todo.md:3741`, « à intégrer quand node-llama-cpp l'exposera » (vérifié). Le drapeau `mtpWeights` est lu (`local-engine.mts:370`) mais aucun décodage multi-jetons n'est utilisé (lu par l'agent).
- **Catalogue** : `electron/core/hf-catalogue.mts:146-147`, le SHA-256 vient de la même API Hugging Face que le fichier : il protège de la corruption, pas d'un dépôt compromis (lu par l'agent). Les variantes sans SHA-256 sont proposées (`hf-catalogue.mts:147, 156-161`, lu par l'agent).
- **Estimation mémoire** : `tasks/todo.md:3507` et `3635`, la mémoire est affichée comme « estimée », jamais mesurée (vérifié par extrait).

## Idées retenues

| N° | Idée | Pourquoi | Piste |
|---|---|---|---|
| 2 | Libérer dans un `finally` | un `dispose` raté garde le modèle en mémoire | `disposeLocked` |
| 4 | Déchargement à l'inactivité + bouton « Décharger » | un 27B reste en RAM et VRAM | délai réglable |
| 5 | Lire l'en-tête à l'ajout | l'erreur arrive trop tard, en message brut | refus immédiat en français |
| 6 | Cache KV du prompt système entre les tours | 29 s de relecture par tour | **mesurer d'abord** |
| 7 | Mesurer la mémoire GPU par processus | cause Vulkan inconnue | journal avant correction |
| 8 | Ne proposer que les fichiers avec SHA-256 | le refus arrive à la fin du téléchargement | filtrer le catalogue |
| 24 | Contrôler taille et cohérence de l'en-tête avant l'appel à la bibliothèque (reformulée) | nos bornes n'existent pas ; celles de `node-llama-cpp` sont à vérifier | garde avant `readGgufFileInfo` |
| 28 | Mesurer la mémoire réelle, ou écrire « estimation » dans l'interface | affichage trompeur | au choix de l'utilisateur |

## Options et compromis

- **Idée 4 (déchargement)** : un délai court libère la mémoire, mais recharger un 27B coûte cher. Un bouton manuel seul est plus simple et ne surprend pas.
- **Idée 6 (cache KV)** : gain potentiel fort, mais le cache consomme de la mémoire. À mesurer avant de décider ; le todo note déjà un bruit de mesure important (`todo.md:3693`).
- **Idée 7 (diagnostic Vulkan)** : ajouter une mesure ne corrige rien, mais évite de corriger au hasard. C'est le préalable recommandé.

## Recommandation

Commencer par 2 (correction de quelques lignes), puis 5 et 24 (fichiers invalides), puis 7 avant toute modification de la marge Vulkan. Mesurer 6 avant de l'implémenter.

## Non vérifié

- Le comportement réel de `dispose` en cas d'erreur (lecture seule).
- Si `node-llama-cpp` 3.21.1 expose déjà une prédiction multi-jetons (non vérifié, aucune recherche externe).
- Les bornes internes de `readGgufFileInfo` (non vérifiées).

## Questions restant à trancher

- Le déchargement à l'inactivité doit-il avoir un délai par défaut, ou rester manuel au départ ?
- Pour la mémoire (28) : mesurer réellement, ou seulement clarifier l'affichage ?
