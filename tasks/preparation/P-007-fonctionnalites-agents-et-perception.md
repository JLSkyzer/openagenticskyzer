# P-007 — Fonctionnalités : agents avec outils, perception et mode « auto »

- **Date** : 2026-12-04
- **Statut** : fait (garde-fous et vision) ; import de conversation et plusieurs modèles en attente de décision
- **Mise à jour 2026-12-07** : idées 11 et 23 (avertissement du mode « auto », commit `3b99682`) et 27 (fichiers secrets refusés par les outils de fichiers) faites ; vision livrée (`look_at_image`, `listen_to_audio`, `look_at_video`). Aucun import de conversation dans le code (recherche refaite).
- **Question posée** : quelles fonctionnalités demandées (agents avec outils, perception, plusieurs modèles, import et export) doivent être préparées, et dans quel ordre ?
- **Périmètre** : `electron/core/` (outils, agent, modèles), `tasks/todo.md`, `tasks/plus-tard.txt`.

## Réponse courte

L'appli a déjà des outils de fichiers, de recherche, de git, de shell, de mémoire et de MCP. Avant d'en ajouter, trois garde-fous doivent être en place : le plancher inconditionnel (idée 11), la documentation du mode « auto » (idée 23) et la protection des fichiers secrets (idée 27). La vision (idée 22) est déjà en cours dans le projet 3 de la session principale ; le document la mentionne seulement.

## Faits

- **Outils présents** : fichiers, recherche, git, commande shell, mémoire de projet, MCP, recherche web (liste lue par l'agent dans `electron/core/`, avec les fichiers `workspace.mts`, `search-tools.mts`, `git-tools.mts`, `shell-tool.mts`, `web-tools.mts`, `memory-tools.mts`, `mcp-client.mts`).
- **Vision** : `tasks/todo.md:3748-3749` la place dans le lot « Vision + débordement VRAM » ; `tasks/todo.md:3755` indique « le projet 3 (perception), puis l'audit des outils » (vérifié). Aucun `mmproj` ni `mtmd` dans le code (lu par l'agent). `local-provider.mts:65-68` écarte les images pour un modèle local (lu par l'agent).
- **Mode « auto »** : `electron/core/agent.mts:47`, toutes les catégories accordées sans confirmation (lu par l'agent).
- **Plusieurs modèles** : la bibliothèque `gguf-library.mts` peut référencer plusieurs fichiers, mais un seul est chargé à la fois (lu par l'agent, P-002).
- **Import et export** : `core/export.mts` exporte en md, html et json (lu par l'agent). Aucun import de conversation n'a été relevé.

## Idées liées à cette note

| N° | Idée | Lien |
|---|---|---|
| 11 | Plancher de sécurité et disjoncteur | prérequis des outils (P-003) |
| 22 | Vision pour modèle local | **déjà en cours**, projet 3 : mention seule |
| 23 | Documenter le mode « auto » | prérequis des outils (P-003) |
| 27 | Protéger les fichiers secrets | prérequis des outils (P-003) |

## Options et compromis

- **Agents avec outils** : ajouter des outils avant les garde-fous augmente le risque d'action non voulue. Recommandation : 11, 23, 27 d'abord.
- **Vision** : c'est le travail en cours du projet 3 ; ne pas le dupliquer. Le document s'arrête à une mention.
- **Plusieurs modèles** et **import** : aucun de ces points n'a été soumis à décision ; à traiter dans un prochain lot.

## Recommandation

Finir les garde-fous (11, 23, 27) avant tout nouvel outil. Laisser la vision au projet 3. Préparer une note séparée pour l'import et les plusieurs modèles si l'utilisateur le demande.

## Non vérifié

- L'absence d'import de conversation (recherche par mots-clés seulement).
- Le fonctionnement réel des outils MCP sous charge.

## Questions restant à trancher

- Les plusieurs modèles simultanés sont-ils un besoin, ou seulement le changement rapide de modèle ?
- L'import de conversation doit-il être dans le prochain lot ?
