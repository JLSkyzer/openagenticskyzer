# P-008 — Source externe : Strata (Niko1221/Strata)

- **Date de consultation** : 2026-12-04
- **Statut** : brouillon
- **Question posée** : que peut-on retenir de Strata pour openagent ?
- **Source** : dépôt cloné en `--depth 1`, commit `067c61c`, branche `main`. Copie durable : `D:\openagent-sources\strata` (copie, rien supprimé).
- **Licence** : MIT, « Copyright (c) 2026 Niko1221 and the Strata contributors » (`LICENSE:1-3`, lu par l'agent). Reprise de code possible avec attribution ; à vérifier au moment de la reprise.

## Réponse courte

Strata fait tourner un modèle local sur GPU grand public avec un moteur C++ maison. Ses principes sont écrits en clair (`docs/SAFETY.md`, `.github/SECURITY.md`). Ce qu'on retient : lecteur GGUF borné (idée 24), rapport de tests honnête (idée 26), et plusieurs leçons de sécurité. Ce qu'on ne reprend pas : ses faiblesses (CSP absente, bootstrap sans contrôle de hash, fichiers géants).

## Faits vérifiés par la session

- **CSP absente** : `app/desktop/src-tauri/tauri.conf.json:13`, `"csp": null` (vérifié).
- **Bootstrap Windows sans contrôle** : `START-HERE.bat`, téléchargement de l'installeur Python depuis python.org par `Invoke-WebRequest`, puis exécution, sans SHA-256 (vérifié, lignes 30-31).
- **Tests mal filtrés** : `.github/workflows/check.yml:21` et `46` filtrent sur `tests/**`, qui n'existe pas dans le dépôt (vérifié). Le dossier réel est `terminal/tests`.
- **Version** : `app/host/package.json`, `0.2.26` (vérifié).
- **Dérive de documentation** : `AGENTS.md` cite `src/`, `include/` et `serve/` à la racine, alors que le code est sous `engine/` et `terminal/` (vérifié partiellement).

## Faits lus par l'agent (non revérifiés)

- **Lecteur GGUF borné** : `app/host/server/gguf.mjs:3, 12, 25-28` ne lit que les métadonnées, avec limites d'en-tête (96 Mio), de chaînes et du nombre d'entrées, rejet des clés dupliquées et liste blanche de clés.
- **Téléchargements épinglés** : taille et SHA-256 écrits en dur par fichier (`terminal/setup.py:985-988`, `REPO_PINS`), et refus si l'épingle a disparu (`setup.py:115-116`).
- **Rapport de tests** : `tools/check` sépare réussi, échoué, ignoré et « non exécuté » (`tools/check:17-19`).
- **Passerelle d'approbation** : mode manuel, fermée par défaut (`strata-gate.mjs:12-13`).
- **Tests isolés** : chaque test s'exécute avec un HOME isolé et un délai (`app/host/scripts/test.mjs:14-17, 22`).

## Ce qu'on retient

| Idée | Origine | Note |
|---|---|---|
| 24 | lecteur GGUF borné | reprise de l'idée, à adapter (le lecteur est celui de `node-llama-cpp`) : P-002 |
| 26 | rapport de tests à quatre états | P-006 |
| 8 | épingler les empreintes | Strata épingle en dur ; nous utilisons celles de l'API Hugging Face : P-002 |

## Ce qu'on ne reprend pas

- **Pas de CSP** : ce constat ne concerne pas notre appli, qui pose une CSP (`main.cjs:62-68`).
- **Bootstrap sans hash** : nous n'avons pas vérifié notre propre bootstrap ; à contrôler avant de le juger.
- **Fichiers géants** (`setup.py` 14 703 lignes, `server.py` 10 577 lignes) : c'est une dette à éviter, non un modèle.

## Non vérifié

- Le moteur C++ (`engine/`) n'a été lu que par en-têtes et tailles.
- `zipfile.extractall` (`setup.py:5615, 6517`) n'a pas été vérifié face aux chemins malveillants.
- Aucun test n'a été exécuté.

## Questions restant à trancher

- Faut-il reprendre le lecteur GGUF de Strata comme référence, ou seulement son principe ?
