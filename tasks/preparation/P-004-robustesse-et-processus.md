# P-004 — Robustesse, relance du moteur et gestion des processus

- **Date** : 2026-12-04
- **Statut** : brouillon
- **Question posée** : que se passe-t-il quand le moteur ou un processus plante, et comment rendre l'appli plus robuste ?
- **Périmètre** : `electron/main.cjs`, `electron/worker.mjs`, `electron/core/process.mts`, `electron/core/` (replis silencieux).

## Réponse courte

Après un crash du worker, rien ne le relance : les requêtes en attente sont rejetées, puis chaque nouvelle requête part vers un worker mort et expire après 30 s. Aucune garde au niveau du processus n'existe. Les processus enfants ne meurent pas si l'appli plante. Les idées retenues sont 3, 9 (relance avec limite et moteur « prêt » après génération de test), 10 (Job Object), 16 (garde de processus), 17 (replis silencieux) et 25 (fichier d'état avec PID et date).

## Faits

- **Sortie du worker** : `electron/main.cjs:198-206` : sur `error` ou `exit`, les requêtes en attente sont rejetées (vérifié). `backend` n'est pas remis à `undefined` et rien ne relance le worker (lu par l'agent ; `startBackend` appelé à `main.cjs:189`, `509`, `511`).
- **Expiration** : `IPC_CAP_MS` de 30 s (`main.cjs:399, 452`, lu par l'agent).
- **Garde de processus** : aucune garde `uncaughtException` ni `unhandledRejection` dans `main.cjs` ni `worker.mjs` (lu par l'agent, grep).
- **Replis silencieux** : 62 `.catch(() => …)` dans `core/` et `worker.mjs` (lu par l'agent). Exemples : `core/active-model.mts:92` (projet sans modèle, `null` sans trace) ; `worker.mjs:272` (réglage illisible).
- **Arrêt d'arbre** : `electron/core/process.mts:29`, `taskkill /pid … /T /F` (vérifié). Utilisé à la fermeture normale seulement (lu par l'agent).
- **Arrêt propre** : `QUIT_CAP_MS` de 60 s, puis SIGKILL (`main.cjs:212, 305-308`, lu par l'agent).
- **Chez hermes-agent** : Job Object Windows avec `KILL_ON_JOB_CLOSE` (`processes.py:68`, vérifié) ; relance du routeur avec backoff `(1, 5, 15, 60)` s (`supervisor.py:36`, vérifié) ; « HTTP 200 » n'est pas « prêt », une génération de test est exigée (lu par l'agent) ; fichier d'état avec PID et date de création (`recovery.py`, lu par l'agent). Voir P-009.

## Idées retenues

| N° | Idée | Détail |
|---|---|---|
| 3 | Relancer le moteur après un crash | backoff court (1, 5, 15, 60 s), limite de tentatives, puis message clair |
| 9 | « Prêt » seulement après une génération de test | un worker qui répond n'est pas forcément prêt |
| 10 | Job Object Windows pour les enfants | les processus meurent avec l'appli, même en cas de plantage |
| 16 | Garde de processus | journaliser `uncaughtException` et `unhandledRejection`, proposer une relance propre |
| 17 | Ne plus avaler les erreurs | distinguer « absent » de « erreur », journaliser chaque repli |
| 25 | Fichier d'état avec PID et date | ne jamais tuer un PID réutilisé par le système |

## Options et compromis

- **Idée 3** : la relance automatique peut masquer un bug récurrent ; la limite de tentatives et le message clair évitent ce piège.
- **Idée 10** : le Job Object est une API Windows à ajouter avec précaution ; il ne concerne que les processus enfants, pas les `worker_threads`.
- **Idée 16** : une garde globale ne corrige rien en soi ; elle évite qu'une erreur isolée laisse l'appli dans un état incertain.

## Recommandation

Commencer par 3 et 9 (ils se complètent), puis 16, 17, puis 10 et 25.

## Non vérifié

- Le comportement réel d'un crash du worker (aucun test n'existe ; idée 18 de P-006 le couvrira).
- Que `backend` reste défini après un crash (lu par l'agent, non reproduit).

## Questions restant à trancher

- La relance automatique doit-elle être silencieuse, ou prévenir l'utilisateur à chaque fois ?
- Le Job Object doit-il couvrir aussi les serveurs MCP lancés en processus enfants ?
