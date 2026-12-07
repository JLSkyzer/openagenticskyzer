# P-010 — Ce que `~/.claude` a et que `~/.openagent` devrait avoir

- **Date** : 2026-12-04
- **Statut** : fait (2026-12-07) — idées 32, 33, 34, 36, 37, 38, 39, 40, 41, 42, 43, 44 implémentées ; idée 35 (crochets) faite ensuite (2026-12-08) : événement `before_tool` seulement, `hooks.json` global et par projet, accord du fichier du projet, écran en lecture seule
- **Question posée** : en comparant le dossier `~/.claude` (Claude Code) au dossier `~/.openagent` (données de l'appli), quels systèmes et fonctionnalités de `.claude` devraient exister côté `.openagent` ?
- **Hypothèse de lecture** : « chez .openagent » est lu comme « chez l'appli », c'est-à-dire la façon dont l'appli stocke et entretient ses données. Lecture seule ; aucun fichier modifié.
- **Note de sécurité** : `~/.openagent/config.json` contient un jeton Hugging Face en clair. Sa valeur n'est pas reproduite ici.

## Réponse courte

`~/.claude` est un dossier **versionné** (dépôt git), avec une politique explicite : secrets exclus, mémoire des projets conservée, sessions et caches exclus, sauvegardes tournantes, journaux, compétences, crochets d'événements et nettoyage daté. `~/.openagent` ne contient que `config.json`, `folders.json`, un index sémantique, un dossier `sessions/` vide et une sauvegarde d'octobre. Le code de l'appli prévoit déjà plusieurs de ces systèmes (rétention, journal des tours, instantanés, instance unique), mais **rien de récent n'a été écrit dans `~/.openagent` depuis le 4 octobre** : l'appli actuelle ne semble pas utiliser ce dossier. Quinze idées sont proposées (numéros 30 à 44).

## Faits

### Ce que contient `~/.claude`

- **Dépôt git** : `~/.claude/.git` existe, avec des commits récents (`3c71d48`, `93cbd56`, `e4949dd`…) (vérifié par `git log`).
- **Politique de versionnement** : `~/.claude/.gitignore` exclut `.credentials.json`, `config.json`, `history.jsonl`, `sessions/`, `session-env/`, `shell-snapshots/`, `paste-cache/`, `debug/`, `cache/`, `backups/`, `stats-cache.json`, `.last-cleanup`, `.last-update-result.json`, `downloads/` ; il **garde** `projects/*/memory/` (mémoire réinjectable sur un nouveau projet) (vérifié).
- **Identifiants séparés** : `.credentials.json` (330 octets), exclu du versionnement, distinct de `config.json` (vérifié).
- **Journaux** : `bash-commands.log` ≈ 50 Mo, `cost-tracker.log` ≈ 50 Mo, `history.jsonl` ≈ 2,9 Mo, sans rotation visible (vérifié par `ls`).
- **Instantanés de fichiers** : `file-history/` ≈ 172 Mo, 9 683 fichiers (vérifié).
- **Sauvegardes tournantes** : `backups/.claude.json.backup.<horodatage>`, une toutes les minutes ce jour, avec cinq fichiers présents (vérifié).
- **Compétences** : `skills/` avec de très nombreux dossiers (animation, blender, gitnexus, marketing, etc.) ; `skills/learned` (vérifié par `ls`).
- **Crochets d'événements** : `settings.json` déclare `PreToolUse`, `PostToolUse`, `SessionStart` ; `hooks/` contient `ci-after-push.py`, `sync-marketplace-submodules.cjs`, `gitnexus/` (vérifié par `ls` et lecture des clés, sans valeurs).
- **Suivi d'état** : `state/skill-runs.jsonl` (journal des exécutions de compétences), `state/mcp-discover-verdicts.json` (vérifié par `ls`).
- **Nettoyage daté** : `.last-cleanup` contient un horodatage (`2026-12-04T16:47:14Z`) (vérifié).
- **Résultat de mise à jour** : `.last-update-result.json` consigne version de départ, version d'arrivée, issue (vérifié).
- **Mémoire par projet** : 24 dossiers `projects/*/memory/` (vérifié par comptage).
- **Coordination** : `lancement-minecraft.txt` et `lancement-minecraft-attente.txt` servent de verrou entre sessions (vérifié).
- **Plugins** : `plugins/` ≈ 437 Mo, 24 678 fichiers (vérifié) ; `enabledPlugins` et `extraKnownMarketplaces` dans `settings.json` (clés vérifiées).

### Ce que contient `~/.openagent`

- `config.json` (dernière écriture le 14 septembre), `folders.json` (dernière écriture le 18 septembre), `folders.json.pre-electron.bak`, `knowledge/chroma.sqlite3` (188 Ko, 14 septembre), `sessions/` (vide), `backup-2026-10-04/` (historique de deux projets, 4 octobre) (vérifié).
- **Dossier de données par défaut** de l'appli : `~/.openagent` (`electron/core/data-home.cjs:50`, vérifié). Pas de `OPENAGENT_HOME` défini (vérifié).
- **Clés obsolètes** dans `config.json` : `provider` (valeur `openrouter`, incompatible avec la règle « modèles locaux uniquement ») et `use_jina_reader`, absentes de `electron/core/settings.mts` (vérifié : 0 occurrence).
- **Jeton en clair** : `hf_token` dans `config.json`, alors que `.claude` place ses identifiants à part et les exclut du versionnement (vérifié, valeur non reproduite).

### Ce que le code de l'appli prévoit déjà

- **Rétention** : `electron/core/cleanup.mts` déplace les dossiers plus anciens que `retentionDays` vers `retention-archive/`, sans jamais vider l'archive ; lancé au démarrage du worker (`worker.mjs:258`) (vérifié). Or `~/.openagent` n'a pas de `retention-archive/`, alors que `folders.json` contient des entrées datées de septembre : la purge n'a pas tourné dans ce dossier.
- **Journal des tours** : `electron/core/turn-log.mts`, un fichier JSON Lines par jour dans `<données>/logs/turns/` (vérifié). Absent de `~/.openagent`.
- **Instance unique** : `main.cjs:469`, `app.requestSingleInstanceLock()` (vérifié).
- **Instantanés de conversation** : copies `structuredClone` des messages à chaque branche (`core/conversations.mts:68-89`, vérifié). Ce ne sont pas des instantanés de fichiers ; il n'existe pas d'annulation de modification de fichier.
- **Mémoire de projet** : `OPENAGENT.md`, lu par `core/context.mts` et `core/project-analyzer.mts` (vérifié).
- **Crochets, compétences, journal de mise à jour, sauvegardes tournantes** : aucune occurrence dans `electron/core/` ni `worker.mjs` (recherche par mots-clés : `hook`, `skill`, `last-update`, `backup` ; résultats hors sujet ou absents) (vérifié par recherche).

## Idées proposées (numérotation à la suite de P-001)

| N° | Idée (miroir de `.claude`) | Constat appuyant l'idée |
|---|---|---|
| 30 | Identifiants dans un fichier dédié, exclu des sauvegardes (variante de l'idée 1) | `hf_token` en clair dans `config.json` |
| 31 | Versionner les réglages et la mémoire de projet, avec une liste d'exclusions | `.claude` est versionné avec une politique écrite |
| 32 | Mémoire de projet qui survit au déplacement ou à la suppression du dossier | `projects/*/memory/` gardé et réinjectable |
| 33 | Plafond et rotation des journaux | `bash-commands.log` et `cost-tracker.log` ≈ 50 Mo sans rotation |
| 34 | Tableau de performance local (tokens par seconde, chargement, temps par tour) | remplace un suivi de coût en dollars, sans objet pour un modèle local |
| 35 | Crochets d'événements (avant et après un outil, démarrage de session) | `settings.json` et `hooks/` dans `.claude` |
| 36 | Compétences : procédures réutilisables chargées à la demande | `skills/` avec de nombreux dossiers ; l'appli n'en a aucune |
| 37 | Journal des exécutions de compétences | `state/skill-runs.jsonl` (dépend de 36) |
| 38 | Journal des mises à jour (départ, arrivée, issue) | `.last-update-result.json` |
| 39 | Sauvegardes tournantes de la configuration avant écriture | `backups/` avec cinq sauvegardes ; `folders.json.pre-electron.bak` fait à la main |
| 40 | Classer le dossier de données : configuration, données, caches, journaux, chacun avec sa rétention | `.gitignore` de `.claude` (caches et débogage à part) |
| 41 | Afficher la date de la dernière purge automatique | `.last-cleanup` ; purge non visible dans `~/.openagent` |
| 42 | Retirer les clés obsolètes de `config.json` et migrer | `provider` (openrouter) et `use_jina_reader` |
| 43 | Historique d'annulation des modifications de fichiers, avec plafond | `file-history/` ≈ 172 Mo ; l'appli n'a pas d'annulation de fichier |
| 44 | Cache des statuts MCP (découverte, authentification requise) | `state/mcp-discover-verdicts.json`, `mcp-needs-auth-cache.json` |

## Décisions utilisateur (2026-12-04)

- **Retenues (13)** : 32 (mémoire de projet réutilisable), 33 (rotation des journaux), 34 (tableau de performance local), 35 (crochets d'événements), 36 (compétences), 37 (journal des compétences), 38 (journal des mises à jour), 39 (sauvegardes tournantes), 40 (classement des données en quatre catégories), 41 (date de la dernière purge), 42 (retrait des clés obsolètes), 43 (annulation de fichiers plafonnée), 44 (cache des statuts MCP).
- **Écartées (2)** : 30 (identifiants dans un fichier à part, variante de l'idée 1 : l'idée 1, chiffrement du token, reste retenue) et 31 (versionnement des réglages avec git).

## Options et compromis

- **Idée 31 (versionner)** : utile pour revenir en arrière sur les réglages, mais le dossier de données peut contenir des données personnelles. Il faut une liste d'exclusions avant tout dépôt distant.
- **Idée 33 (rotation)** : une rotation par taille est simple ; une rotation par date est plus lisible pour un diagnostic.
- **Idée 35 (crochets)** : ouvre une extensibilité forte, mais augmente la surface de sécurité (un crochet peut lancer une commande). À relier à l'idée 11 (plancher de sécurité) et à l'idée 23 (mode « auto »).
- **Idée 36 (compétences)** : c'est une fonctionnalité produit, pas seulement une protection ; elle recoupe le travail de la session principale. À arbitrer.
- **Idée 43 (annulation de fichiers)** : coûteuse en espace ; elle doit être plafonnée dès le départ.

## Recommandation

Traiter d'abord 42 (clés obsolètes, coût nul), 41 (vérifier la purge, car la rétention ne semble pas avoir tourné) et 33 (rotation des journaux). Ensuite 39 (sauvegardes) et 38 (journal des mises à jour). Les fonctionnalités (35, 36, 37, 43) relèvent d'un arbitrage produit avec la session principale. L'idée 1 (chiffrer le token) reste la priorité sécurité, puisque 30 est écartée.

## Non vérifié

- Si l'appli actuelle écrit ailleurs (une variable, un profil de développement ou un autre dossier de données) : l'absence de traces récentes est constatée, la cause ne l'est pas.
- La taille exacte de `plugins/` et de `projects/` n'a pas été comptée au-delà des comptages de fichiers.
- Le contenu des journaux n'a pas été lu (volume et données personnelles).
- Aucune valeur de secret n'a été lue ni reproduite.

## Questions restant à trancher

- Le dossier `~/.openagent` doit-il redevenir le dossier de données actif, ou faut-il le déclarer obsolète ?
- Le jeton Hugging Face en clair doit-il être révoqué et recréé si ce dossier a été copié ou synchronisé ailleurs ?
