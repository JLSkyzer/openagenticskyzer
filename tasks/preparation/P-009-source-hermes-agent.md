# P-009 — Source externe : hermes-agent (NousResearch/hermes-agent)

- **Date de consultation** : 2026-12-04
- **Statut** : brouillon
- **Question posée** : que peut-on retenir de hermes-agent pour openagent ?
- **Source** : dépôt cloné en `--depth 1`. Copie durable : `D:\openagent-sources\hermes-agent` (copie, rien supprimé).
- **Licence** : MIT, « Copyright 2025 » (`LICENSE`, lu par l'agent). Reprise de code possible avec attribution ; à vérifier au moment de la reprise.
- **Nature** : agent personnel surtout en Python, avec une application Electron (`apps/desktop/`). Il ne faut pas copier son langage, seulement ses idées.

## Réponse courte

hermes-agent est très discipliné sur l'écrit (`AGENTS.md` par zone, invariants, modèle de menace). Ce qu'on retient : supervision du moteur avec backoff (idée 9), Job Object Windows (idée 10), fichier d'état avec PID et date (idée 25), plancher inconditionnel et disjoncteur (idée 11). Ce qu'on ne reprend pas : ses fichiers géants, son approbation par motifs, son multi-profils, et une règle de 2 000 lignes (idée 12, écartée).

## Faits vérifiés par la session

- **Job Object** : `hermes_cli/local_runtime/processes.py:68`, `LimitFlags = 0x2000  # KILL_ON_JOB_CLOSE` (vérifié).
- **Backoff de relance** : `hermes_cli/local_runtime/supervisor.py:36`, `_RESTART_BACKOFF_S = (1, 5, 15, 60)` (vérifié).
- **Catalogue sans SHA-256** : `hermes_cli/local_runtime/catalog.json`, aucune occurrence de `sha256` (vérifié, 0). Il est donc plus faible que notre catalogue sur ce point.

## Faits lus par l'agent (non revérifiés)

- **Garde-fous d'approbation** : `approval/gate.py` (`check_all_command_guards`, l. 1464 ; disjoncteur de refus à l. 75, seuil 3), `approval/floors.py` (plancher exécuté avant le mode yolo).
- **Modèle de menace** (`SECURITY.md` §2.2) : « la seule frontière contre un LLM hostile est l'OS » ; §2.4 : l'approbation et la redaction sont des heuristiques.
- **Contextvar par profil** : `agent/secret_scope.py`, échoue fermé.
- **Supervision** : « santé HTTP 200 » n'est pas « prêt » ; une génération de test est exigée.
- **Fichier d'état** : `recovery.py`, PID plus date de création.
- **Taille maximale** : 2 000 lignes par fichier, règle du projet (`apps/desktop/electron/main.ts` a 17 608 lignes, ce qui viole sa propre règle).
- **Préchargement** : `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` (`apps/desktop/electron/main.ts` l. 12019-12021).

## Ce qu'on retient

| Idée | Origine | Décision |
|---|---|---|
| 9 | `supervisor.py` : génération de test | retenue |
| 10 | `processes.py` : Job Object | retenue |
| 11 | `approval/floors.py`, `gate.py` : plancher et disjoncteur | retenue |
| 25 | `recovery.py` : PID et date | retenue |
| 12 | 2 000 lignes par fichier | **écartée** |

## Ce qu'on ne reprend pas

- **Approbation par motifs** (`approval/`, environ 10 600 lignes de cas particuliers) : le projet reconnaît lui-même qu'une liste de motifs est incomplète (`SECURITY.md` §2.4).
- **Multi-profils dans un processus** : risque de fuite silencieuse, lourd pour un seul utilisateur.
- **Relance automatique des tests** : elle masque l'instabilité, même signalée « FLAKY ».

## Non vérifié

- Seuls les en-têtes et signatures de `turn_*.py`, `supervisor.py` et `hardware.py` ont été lus, pas leur logique complète.
- Le téléchargement des GGUF n'a pas été suivi jusqu'à sa vérification.
- Aucun test, build ni script n'a été exécuté. Les comptages sont approximatifs.

## Questions restant à trancher

- Faut-il reprendre le Job Object tel quel, ou seulement son principe, avec une API Node adaptée ?
