# P-012 — Moteurs d'inférence : faut-il offrir un choix, et lequel ?

- **Date** : 2026-12-05
- **Statut** : abandonné (2026-12-08) — ik_llama.cpp n'a aucune release avec binaire Windows (seule `t0002`, sans fichier), il faudrait le compiler et maintenir un second chemin de moteur ; gain non mesuré. À rouvrir si un binaire fiable apparaît.
- **Question posée** : d'autres moteurs que llama.cpp sont-ils plus rapides sur certains matériels, et peut-on proposer à l'utilisateur de choisir son moteur, avec une explication de ce que chaque choix apporte et de ce qui est possible sur sa machine ?
- **Point de départ** : une réponse de Gemini citant MLX, ExLlamaV2/V3, vLLM, TensorRT-LLM, ik_llama.cpp et KTransformers. Ses chiffres ont été vérifiés un par un ci-dessous.

## Réponse courte

- **Techniquement, un choix est faisable**, mais **pas dans le cadre actuel** : la règle produit « modèles `.gguf` uniquement, exécutés dans l'appli » exclut la plupart des moteurs cités. MLX, ExLlama (EXL2/EXL3), vLLM, TensorRT-LLM et, sauf vérification, KTransformers n'utilisent pas le format GGUF, et plusieurs tournent comme serveurs ou dans Python.
- **Le seul candidat compatible avec la règle est ik_llama.cpp** (fork de llama.cpp qui lit le GGUF), mais aucune mesure indépendante n'a été trouvée.
- **Les gains annoncés par Gemini ne sont pas établis** pour la plupart : MLX n'est pas uniformément plus rapide que llama.cpp ; ExLlama est plus rapide sur le prompt, mais plus lent sur la génération dans un test récent ; « des dizaines de fois » pour vLLM n'a pas été vérifié.
- **Recommandation** : garder llama.cpp (via `node-llama-cpp`) comme moteur unique à court terme. Préparer une page de choix seulement si la règle produit change, ou si un moteur GGUF (ik_llama.cpp) prouve un gain mesuré sur les machines des utilisateurs.

## Ce que l'appli fait déjà

- **Moteur actuel** : `node-llama-cpp` version `3.21.1` (vérifié dans `D:\Openagenticai-skyzeredition\electron\node_modules\node-llama-cpp\package.json`).
- **Backends GPU** : CUDA, Metal et Vulkan (vérifié dans le README de `node-llama-cpp`, ligne 22). Donc sur Mac, Metal est déjà disponible via llama.cpp, et l'argument « MLX est le seul moteur Mac rapide » doit être nuancé.
- **Choix de backend déjà exposé** : `auto`, `cuda`, `vulkan`, `cpu` (`electron/core/llama-runtime.mts:20-21`, vérifié). C'est le précédent d'une page de choix, mais limité à la matière GPU.
- **Aucune mention** de MLX, ExLlama, vLLM, TensorRT, KTransformers ou ik_llama dans `electron/core/`, `worker.mjs` ou `main.cjs` (vérifié par recherche).

## Règle produit : le point bloquant

Selon les consignes du projet (mémoire de session, à confirmer par l'utilisateur) : **modèles `.gguf` uniquement, exécutés dans l'appli ; pas de serveur HTTP local ni de fournisseur externe**.

| Moteur | Format de modèle | Forme d'exécution | Compatible avec la règle ? |
|---|---|---|---|
| llama.cpp (`node-llama-cpp`, actuel) | GGUF | bibliothèque dans un worker | **oui** |
| ik_llama.cpp | GGUF | fork de llama.cpp, binaire à part | **oui**, mais hors `node-llama-cpp` |
| MLX (`mlx-lm`) | format MLX (safetensors) | Python, API serveur `mlx_lm.server` | **non** (format et serveur) |
| ExLlamaV2 / V3 | EXL2 / EXL3 | Python | **non** (format) |
| vLLM | safetensors Hugging Face | Python, serveur HTTP, Linux/WSL2 | **non** (format et serveur) |
| TensorRT-LLM | moteur compilé pour une carte | NVIDIA uniquement | **non** (format compilé) |
| KTransformers | à vérifier (poids HF ou GGUF) | Python, CPU avec AMX | **à vérifier** |

## Vérification des affirmations de Gemini

| Affirmation | Ce que les sources disent | Statut |
|---|---|---|
| MLX est 20 à 40 % plus rapide que llama.cpp sur Mac | Pas de comparaison indépendante rigoureuse. Sur le prompt (prefill), llama.cpp avec Flash Attention rattrape ou dépasse souvent MLX. Sur la génération (decode), plusieurs analyses donnent MLX devant. Le chiffre 58 à 112 tokens/s vient d'Ollama, qui s'en sert pour vendre sa version MLX. | **non confirmé** ; les sources se contredisent |
| ExLlamaV2/V3 est « le roi » sur NVIDIA | EXL3 traite le prompt jusqu'à 2,5 fois plus vite ; llama.cpp décode 15 à 21 % plus vite sur des paires de taille égale (test sur RTX 5090, Atomic Chat). Les chiffres « 50 à 85 % plus rapide » concernent EXL2 et sont anciens. | **partiellement** : l'avantage porte surtout sur le prompt |
| vLLM est « des dizaines de fois plus rapide » en parallèle | Non recherché. vLLM est conçu pour le service multi-requêtes, mais l'ordre de grandeur n'est pas vérifié. | **non vérifié** |
| TensorRT-LLM est le plus rapide sur NVIDIA | Non recherché. Connu comme compilé pour une carte précise. | **non vérifié** |
| KTransformers atteint des vitesses inaccessibles à llama.cpp sur les MoE | Chiffres du projet lui-même : décodage environ 2,5 fois plus rapide sur un serveur bi-socket à CPU AMX, et un chiffre de 27,79 fois sur le prompt non confirmé. Une source tierce note que llama.cpp reste meilleur sur les prompts courts. | **vendeur, matériel précis** |
| ik_llama.cpp améliore les MoE hybrides | Fork orienté vers les noyaux CPU et les quantifications, avec optimisations MoE. Aucun benchmark direct trouvé face à llama.cpp. | **plausible, non mesuré** |

**Conclusion** : Gemini a raison sur le principe (le meilleur moteur dépend du matériel et de l'usage), mais ses chiffres sont invérifiables ou issus de fournisseurs. Il n'évoque pas le format de modèle, qui est le vrai obstacle pour nous.

## Décisions utilisateur (2026-12-05)

- **Règle `.gguf` confirmée** : les modèles restent en `.gguf`, exécutés dans l'appli, sans serveur HTTP ni fournisseur externe.
- **Retenues (3)** : 57 (évaluer ik_llama.cpp comme option avancée, après benchmark interne), 58 (page de choix du moteur avec explications et compatibilité matérielle), 59 (benchmark intégré séparant prompt et génération).
- **Écartée (1)** : 60 (MLX, ExLlama, vLLM, TensorRT-LLM), exclue par la règle `.gguf`. Ils restent une référence dans cette note.

## Options

1. **Rester sur llama.cpp seul (recommandé à court terme)** : aucune dépendance nouvelle, conforme à la règle, tous matériels couverts (CUDA, Vulkan, Metal, CPU).
2. **Ajouter ik_llama.cpp comme option avancée** : compatible GGUF. Coût : un binaire à maintenir et à signer, une compilation ou une distribution par plateforme, et une mesure de gain à faire avant d'exposer le choix.
3. **Autoriser les moteurs non GGUF (MLX, EXL, vLLM…)** : c'est une décision produit. Elle implique un runtime Python ou un serveur local, des formats de modèles différents, et un téléchargement séparé. Elle contredit la règle actuelle.
4. **Page de choix avec explications** : faisable en réutilisant le principe de `GPU_BACKEND_CHOICES`. Elle n'a de sens qu'avec au moins deux moteurs réellement disponibles. Elle doit afficher, pour chaque moteur, « possible ou non sur votre machine » (détection matérielle existante) et ses limites.
5. **Benchmark intégré** : mesurer séparément le prompt et la génération sur le modèle de l'utilisateur, puis recommander. C'est la seule façon fiable de choisir, selon les sources.

## Recommandation

- Ne pas ajouter de moteur tant que la règle `.gguf` tient.
- Si la règle est maintenue, la seule piste sérieuse est **ik_llama.cpp**, à évaluer par un benchmark interne (option 5) avant toute intégration.
- Si la règle change, la page de choix (option 4) doit venir **après** la décision sur le format, pas avant.

## Non vérifié

- Les chiffres de vLLM, TensorRT-LLM et des moteurs MoE hors KTransformers.
- Que KTransformers lise le GGUF : non vérifié.
- La règle produit elle-même : elle vient des notes de session, à confirmer par l'utilisateur.
- Le comportement de Metal dans `node-llama-cpp` sur Mac : seulement mentionné dans le README, non testé.

## Sources

- [MLX vs llama.cpp sur Apple Silicon, comparatif 2026](https://yage.ai/share/mlx-apple-silicon-en-20260331.md) (consulté 2026-12-05, recherche web)
- [Benchmark MLX vs llama.cpp, Medium](https://medium.com/@andreask_75652/benchmarking-apples-mlx-vs-llama-cpp-bbbebdc18416) (consulté 2026-12-05, recherche web)
- [EXL3 vs GGUF, Atomic Chat](https://atomic.chat/blog/guides/exl3-vs-gguf) (consulté 2026-12-05, recherche web)
- [ExLlamaV3, dépôt officiel](https://github.com/turboderp-org/exllamav3) (consulté 2026-12-05, recherche web)
- [Performant local MoE CPU inference, Hugging Face](https://huggingface.co/blog/Doctor-Shotgun/llamacpp-moe-offload-guide) (consulté 2026-12-05, recherche web)
- [KTransformers, dépôt officiel](https://github.com/kvcache-ai/ktransformers) (consulté 2026-12-05, recherche web)
- [ik_llama.cpp, présentation des fonctionnalités](https://deepwiki.com/ikawrakow/ik_llama.cpp/1.1-key-features-and-performance-improvements) (consulté 2026-12-05, recherche web)
- Observations locales : `electron/core/llama-runtime.mts:20-21`, `node_modules/node-llama-cpp` (README ligne 22, version 3.21.1).

## Questions restant à trancher

- La règle « `.gguf` uniquement » est-elle toujours valable ? C'est la question qui conditionne tout le reste.
- Si oui, faut-il tester ik_llama.cpp par un benchmark interne avant toute intégration ?
