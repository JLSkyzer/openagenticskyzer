# P-003 — Sécurité de l'appli Electron

- **Date** : 2026-12-04
- **Statut** : brouillon
- **Question posée** : quelles failles, fragilités ou décisions de sécurité doivent être revues dans l'appli Electron, avant d'ouvrir l'agent à de nouveaux outils ?
- **Périmètre** : `electron/main.cjs`, `electron/worker.mjs`, `electron/core/`.

## Réponse courte

La base est solide : `contextIsolation`, `sandbox`, pas de `nodeIntegration`, contrôle de l'expéditeur, allowlist IPC, garde de chemins avec `realpath`. Les points à corriger sont : une variable d'environnement qui peut détourner le jeton Hugging Face, l'ouverture d'un export avec un dossier venu du rendu, un jeton stocké en clair, une CSP qui ne couvre peut-être pas la version packagée, les fichiers secrets accessibles aux outils, et un mode « auto » qui accorde tout. Les idées retenues sont 1, 11, 13, 14, 15, 23, 27.

## Faits

- **Fenêtre** : `main.cjs:80-83`, `contextIsolation`, `sandbox`, pas de `nodeIntegration` (lu par l'agent).
- **CSP** : `electron/main.cjs:62-68`, posée par `session.defaultSession.webRequest.onHeadersReceived` (vérifié). Aucune balise `meta` CSP dans `renderer-src/index.html` (lu par l'agent). La version packagée est chargée en `file://` (`main.cjs:87`, lu par l'agent). Qu'Electron applique l'en-tête dans ce cas n'est pas vérifié.
- **Variable de test en production** : `electron/worker.mjs:1328`, `OPENAGENT_HF_ENDPOINT` lu sans garde, alors que le commentaire juste au-dessus dit « jamais hors tests » (vérifié). Le jeton Hugging Face part en Bearer vers cette URL. Les autres points d'entrée n'acceptent que `127.0.0.1` (lu par l'agent). Autres variables de test lues sans garde `app.isPackaged` : `OPENAGENT_HOME`, `OPENAGENT_USERDATA_DIR`, `OPENAGENT_STARTUP_ERROR_FILE`, `OPENAGENT_SKIP_ONBOARDING`, `OPENAGENT_LONG_RUN_MS` (lu par l'agent).
- **Export** : `electron/main.cjs:421-428`, `open-export` contrôle le nom du fichier (`isExportFilename`) mais pas le dossier, qui vient du rendu et n'a qu'un contrôle « non vide » ; `shell.openPath` peut ouvrir un fichier arbitraire (vérifié).
- **Jeton Hugging Face** : `electron/core/settings.mts:51`, `hf_token: text(1000)`, texte clair ; aucun usage de `safeStorage` dans `electron/` (vérifié).
- **Mode « auto »** : `electron/core/agent.mts:47`, accorde toutes les catégories, dont la commande shell, sans confirmation (lu par l'agent).
- **Fichiers secrets** : `tasks/todo.md:3339` reconnaît que `create_file` et `delete_file` agissent sur des noms secrets et que `run_command` peut lire un fichier secret (cité par l'agent, à relire).
- **Garde-fous d'agent chez hermes-agent** : plancher inconditionnel et disjoncteur après 3 refus (`approval/gate.py`, `floors.py`), lu par l'agent. Voir P-009.

## Idées retenues

| N° | Idée | Priorité suggérée |
|---|---|---|
| 1 | Chiffrer le token Hugging Face avec `safeStorage` | haute |
| 13 | Meta CSP dans `index.html` comme filet, et vérification en version packagée | haute |
| 14 | Ignorer les variables « tests seulement » quand l'appli est packagée | haute |
| 15 | Ouvrir l'export par un dialogue natif ou un dossier connu | haute |
| 11 | Plancher de sécurité inconditionnel et disjoncteur avant d'ouvrir les outils | avant les outils |
| 23 | Documenter le mode « auto » et le soumettre au plancher de 11 | avant les outils |
| 27 | Liste de noms secrets refusés par défaut, avec confirmation | avant les outils |

## Options et compromis

- **Idée 1** : `safeStorage` lie le secret au compte Windows. Il protège contre la lecture directe du fichier, pas contre un programme déjà exécuté sous le même compte.
- **Idée 13** : une meta CSP ne remplace pas l'en-tête, mais protège si l'en-tête n'est pas appliqué en `file://`. Il faut d'abord vérifier sur une fenêtre packagée.
- **Idée 23** : garder le mode « auto » pour la commodité, mais le rendre explicite dans l'interface, plutôt que de le supprimer.

## Recommandation

Traiter 14 et 15 en premier (corrections simples), puis 13 après vérification en version packagée, puis 1. Les idées 11, 23 et 27 doivent être finies **avant** d'ouvrir l'agent à de nouveaux outils.

## Écarté

- **Idée 19 (signature de l'installeur)** : écartée par l'utilisateur. Voir P-006 et P-001.

## Non vérifié

- Le comportement de la CSP en `file://` (à tester sur une fenêtre packagée).
- Le contenu exact de `tasks/todo.md:3339` et `3351` (cités par l'agent, à relire).
- Les effets réels de `chmod 0600` sous Windows (`json-store.mts:70`, supposé sans effet notable).

## Questions restant à trancher

- Le mode « auto » doit-il rester disponible tel quel, ou seulement avec le plancher de 11 ?
- La liste des noms secrets de 27 : fixe dans le code, ou réglable par l'utilisateur ?
