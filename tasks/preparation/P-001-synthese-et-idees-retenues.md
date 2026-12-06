# P-001 — Synthèse et idées retenues

- **Date** : 2026-12-04
- **Statut** : brouillon
- **Question posée** : quels sont les manques, les points à revoir et les défauts mal perçus de l'appli Electron/Node.js d'openagent, et que retenir de Strata et de hermes-agent ?
- **Périmètre** : uniquement l'appli actuelle (`electron/`), hors ancienne appli Python.

## Réponse courte

Vingt-neuf idées ont été soumises une à une à l'utilisateur. Vingt-six sont retenues (dont une reformulée, la 24), deux sont écartées (la 12 et la 19), une est signalée comme déjà en cours (la 22, vision, projet 3). Le détail par thème est dans les notes P-002 à P-007 ; les sources externes sont dans P-008 et P-009.

Ordre de priorité proposé (recommandation) :

1. **Corrections à faible coût et à risque réel** : idées 2 (libération du modèle), 14 (variables de test en production), 15 (ouverture d'export), 13 (CSP de secours), 1 (token chiffré).
2. **Robustesse** : idées 3, 9 (relance et « prêt »), 16 (garde de processus), 10 (Job Object), 25 (PID et date), 17 (replis silencieux).
3. **Sécurité avant les outils** : idées 11, 23, 27 (garde-fous, mode auto documenté, fichiers secrets) à faire **avant** d'ouvrir l'agent à de nouveaux outils.
4. **Moteur LLM** : idées 4, 5, 6, 7, 8, 24, 28.
5. **Suivi, tests, architecture** : idées 18, 26, 20, 29, 21.
6. **Perception** : le projet 3 est déjà en cours dans la session principale (idée 22).

## Décisions utilisateur (tableau)

| N° | Titre court | Décision | Note |
|---|---|---|---|
| 1 | Chiffrer le token Hugging Face | retenue | P-003 |
| 2 | Libérer le modèle même si `dispose` échoue | retenue | P-002 |
| 3 | Relancer le moteur après un crash, avec limite | retenue | P-004 |
| 4 | Décharger le modèle à l'inactivité | retenue | P-002 |
| 5 | Vérifier l'en-tête GGUF à l'ajout | retenue | P-002 |
| 6 | Réutiliser le cache du prompt système | retenue | P-002 |
| 7 | Mesurer la mémoire GPU par processus (Vulkan) | retenue | P-002 |
| 8 | Ne proposer que les fichiers avec SHA-256 | retenue | P-002 |
| 9 | Moteur « prêt » seulement après une génération de test | retenue | P-004 |
| 10 | Job Object Windows pour les processus enfants | retenue | P-004 |
| 11 | Plancher de sécurité et disjoncteur avant les outils | retenue | P-003 |
| 12 | Taille maximale par fichier | **écartée** | P-005 |
| 13 | CSP de secours dans `index.html` | retenue | P-003 |
| 14 | Ignorer les variables « tests seulement » en production | retenue | P-003 |
| 15 | Ne pas faire confiance au dossier d'export venu du rendu | retenue | P-003 |
| 16 | Garde au niveau du processus principal | retenue | P-004 |
| 17 | Ne plus avaler les erreurs en silence | retenue | P-004 |
| 18 | Tester la reprise après crash et la CSP packagée | retenue | P-006 |
| 19 | Signer l'installeur Windows | **écartée** | P-006 |
| 20 | Relier chaque correction de `tasks/` à son commit | retenue | P-005 |
| 21 | Découper le processus de travail par domaine | retenue | P-005 |
| 22 | Vision pour modèle local (mmproj) | **déjà en cours** (projet 3), mention seule | P-007 |
| 23 | Documenter et encadrer le mode « auto » | retenue | P-003 |
| 24 | Contrôler l'en-tête GGUF avant l'appel à la bibliothèque (reformulée) | retenue | P-002 |
| 25 | Fichier d'état avec PID et date de création | retenue | P-004 |
| 26 | Rapport de tests honnête (réussi, échoué, ignoré, non lancé) | retenue | P-006 |
| 27 | Protéger les fichiers secrets contre `create_file` et `delete_file` | retenue | P-003 |
| 28 | Mesurer ou nommer clairement la mémoire « estimée » | retenue | P-002 |
| 29 | Corriger la note périmée sur les fournisseurs | retenue | P-005 |

## Points à trancher plus tard

- **Idée 19 écartée (signature de l'installeur)** : c'est en tension avec le choix « public » fait par l'utilisateur. À revoir avant toute diffusion publique, avec un coût à chiffrer.
- **Idée 12 écartée (taille maximale par fichier)** : à reconsidérer si `worker.mjs` ou `local-engine.mts` deviennent difficiles à relire.
- **Idée 22 (vision)** : à relier au projet 3 ; ne pas la traiter ici.

## Pour l'agent qui lira ce document

Deux options s'offrent à lui :
- **Concevoir de zéro** une fonctionnalité à partir des notes, sans recopier de code externe.
- **Aller lire les dépôts** pour une idée précise ou du code. Les copies se trouvent dans `D:\openagent-sources\strata` (MIT, notée dans P-008) et `D:\openagent-sources\hermes-agent` (MIT, notée dans P-009). Vérifier la licence avant toute reprise de code.

## Non vérifié

- Les chiffres de lignes et de fichiers sont ceux des rapports d'agents, recoupés par endroits seulement.
- Aucun test, build ni application n'a été lancé : les comportements à l'exécution (CSP en `file://`, relance après crash) restent à confirmer.

## Sources

- Rapports de lecture seule (quatre agents, 2026-12-04) ; vérifications ponctuelles faites par la session : voir P-002 à P-009.
