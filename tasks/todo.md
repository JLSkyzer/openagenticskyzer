# Todo

## Migration 2026-09-14-electron-autonomous — LIVRÉE

- [x] Confirmer la cible demandée : Electron + moteur JS/TS, sans Python final, sur master.
- [x] Relever les surfaces NiceGUI et les écarts statiques du prototype ; matrice `docs/superpowers/plans/2026-09-14-electron-parity.md`.
- [x] Remplacer la conception contradictoire avec pont Python par `docs/superpowers/specs/2026-09-14-electron-autonomous-design.md`.
- [x] Relire/valider la nouvelle spécification écrite, notamment données Chroma et plugins Python personnalisés (utilisateur : « go »).
- [x] Stockage Node : migrations sauvegardées, settings globaux/projet distincts, secrets, isolation de projets et branches ; tests temporaires. — preuve : reprise des données Python vérifiée en lecture seule sur une copie du dossier réel (2026-10-04, résumé dans `docs/superpowers/specs/2026-10-04-migration-closure-design.md`) : réglages, connexion et conversations se chargent, chaque première écriture garde `.pre-electron.bak` ; les quatre risques relevés sont corrigés et testés (R1 historique des dossiers sans doublons, R2 rétention qui archive au lieu d'effacer, R3 rôles `ai`/`human` affichés, R4 migration complète du dossier de données, coffre compris, prouvé aussi dans l'exécutable packagé par `test:package-datahome`) : Bilan du lot — clôture de la migration (2026-10-04) ; sauvegarde avant transformation : `storage.test.mts` « atomic updates preserve every concurrent increment and the original backup » ; réglages global/projet : Bilan du lot — confiance par projet (2026-10-02) ; secrets : Bilan du lot — MCP enrichi (2026-10-01) ; branches : `worker-branches.test.mts`, `final-e2e-lot4.cjs`.
- [x] Moteur Node : providers, streaming, outils, permissions, annulation, contexte et mémoire ; serveurs simulés. — preuve : Bilan du lot — cœur agent : écarts avec Python corrigés (2026-10-03) (providers, streaming, outils, permissions, annulation, contexte ; serveur HTTP local compatible OpenAI, vrai worker, vrai moteur GGUF ; suite 712/712 puis 717/717) ; Bilan du lot — audit indépendant + persistance du résumé de compaction (2026-10-01) (mémoire projet) ; Bilan du lot « outils du moteur » (Tâches 20-27, titre sans date) (outils mémoire, Stop réel).
- [x] Interface Electron : navigation et paramètres complets, conversation et panneaux ; tests de clic et rendu réel.
- [x] Modèles locaux `.gguf` intégrés, index/BDC, extensions et MCP sans Python (catalogue Hugging Face, Ollama, LM Studio abandonnés le 2026-09-27) — preuve : modèles locaux (Bilan du lot fournisseur local `.gguf`, 2026-09-27) ; index/BDC (Bilan du lot — `index_status` …, 2026-09-30 → 2026-10-01) ; extensions (Bilan du lot — système de plugins Node, 2026-10-01), anciens plugins `.py` signalés et jamais chargés (Bilan du lot — clôture de la migration (2026-10-04)) ; MCP (Bilan du lot — MCP enrichi, 2026-10-01), l'onglet Outils ne démarre plus aucun serveur (même bilan de clôture).
- [x] Vérifier chaque ligne de la matrice de parité et corriger ses vrais écarts. — preuve : audit ligne à ligne `docs/superpowers/specs/2026-10-04-parity-matrix-audit.md` (23 prouvées, 5 décisions délibérées, 10 partielles) ; les trois vrais écarts corrigés et testés dans le Bilan du lot — clôture de la migration (2026-10-04) : ligne 1 (la croix envoie dans la zone de notification), ligne 32 (plugins `.py` signalés), ligne 33 (l'onglet Outils ne démarre pas les serveurs MCP). Les finitions des sept autres lignes partielles sont une case ouverte ci-dessous.
- [x] Packager et tester Windows sans Python, supprimer les anciens chemins actifs, documenter npm/exécutable. — preuve : Bilan du lot — bascule finale sans Python (2026-10-04) (`package:win` puis `test:package` PASS sur ce HEAD ; application Python retirée, commit 2109f99 ; README et CONTRIBUTING réécrits, commit 2bc3ad4) ; Bilan du lot — installeur Windows et mises à jour (2026-10-02) (installeur NSIS, `test:install` PASS).
- [x] Commit/push des changements propres et preuves de validation. — preuve : commits du lot de clôture 5672690, bdf9b4d, 37d5c8f, 4b675fc, 5486025, a84b650, 232b47e, 4fc255a, aa4995d (Tâches 1 à 4) et 4881f5e (liste et bilan) poussés sur `origin/master` (vérifié après le push : `origin/master` = 4881f5e) ; suite, tsc, `package:win`, `test:package` et `test:package-datahome` dans le Bilan du lot — clôture de la migration (2026-10-04). Les modifications de docs non commitées de l'utilisateur restent volontairement en l'état.
- [x] Relancer une fois `npm run test:trust` en gardant toute sa sortie — fait le 2026-10-04 avec l'accord de l'utilisateur, sur le faisceau instrumenté (a8fe82a : scripts de page, animation et capture bornés, journal d'étapes, chien de garde à 100 s) : **PASS**. Diagnostic sans fenêtre (151 opérations du worker rejouées, aucune boucle de rendu) : pas un défaut du produit, une attente de frame ou de capture sans délai dans le faisceau. Historique : il s'était bloqué le 2026-10-04 (aucune assertion n'a échoué : son `finally` n'a jamais tourné, donc une attente sans délai — `executeJavaScript`, la double `requestAnimationFrame` de `shot()` ou `capturePage()` — ne s'est jamais résolue entre le clic « Ignorer » du bandeau et la capture `trust-5-mixed-ignored.png`). Le même test passait au lancement de la Tâche 4 (avant sa ronde de corrections, qui a touché l'onglet Outils). Dossier du run conservé pour diagnostic : `%TEMP%\openagent-trust-visual-coBk6J` (captures 1 à 4, données de test seulement).
- [x] Finitions des lignes partielles de la matrice (lot « finitions de parité », 2026-10-05, spec `docs/superpowers/specs/2026-10-05-parity-finishings-design.md`) — preuve :
  - ligne 2 : `sidebar-visual.cjs` (chemin tapé entre guillemets et en « / », puis par Entrée ; refus d'un chemin vide, relatif, absent ou d'un fichier, sans rien activer ; nom, chemin tronqué et date assertés) ; clé canonique : la réponse d'`activate_folder` et les événements d'indexation portent le chemin canonique, et la barre latérale l'adopte pour toute activation (dialogue, historique, chemin tapé) — `worker-folders.test.mts` « worker::activate_folder answers the folder under the spelling the history stores, whatever spelling was typed », « worker::activate_folder indexes the folder under its canonical path, not under the typed spelling » et « worker::activate_folder keeps one history entry for two spellings of the same folder » ; `layout-visual.cjs` et `settings-visual.cjs` (leurs faux `activate_folder` répondent `folder` comme le worker) lancés une fois chacun : PASS ;
  - ligne 6 : `chat-visual.cjs` (nom, badge et détail des cartes `create_file`, `edit_file`, `run_command`, `knowledge_search` ; diff coloré ; cartes identiques après réouverture ; ancienne conversation : nom retrouvé, badge neutre ; bloc de code `pre code.hljs` ; vue en bas d'un long fil ; requête sans `name`/`category`) ; `tool-cards.test.mts` (4 tests) ; `unified-diff.test.mts` (4 tests) ; `workspace.test.mts` « edit_file answers its success line then a unified diff of the change, bounded with « [diff tronqué] » » ; `agent.test.mts` « a tool result is saved with its tool name and category, and neither field is ever sent to the provider » ; `request-context.test.mts` « a tool result goes out as role, tool_call_id and content only: its saved name and category stay on disk » ; `worker-tools.test.mts` « a saved tool result keeps its tool name and category, and the next request sends neither » ;
  - ligne 7 : `chat-visual.cjs` (Shift+Entrée par une vraie frappe, `webContents.sendInputEvent` : le champ vaut exactement « ligne 1\n » et aucune requête n'est envoyée ; deux Entrée rapides, zone re-remplie entre les deux : une seule requête ; Entrée pendant un tour : aucune requête, le texte reste) — défaut corrigé, relevé à la lecture du code et jamais observé en échec : un double envoi pouvait lancer deux tours dans le même dossier ;
  - ligne 14 : `export-visual.cjs` étape 9 (dossier renommé après activation, export depuis ⬇ → toast `negative` « Échec de l'export : … », rien d'ouvert ni d'écrit) ; `export-ui.test.mts` « performExport: a refusal relayed by Electron shows the worker's own message, without the IPC wrapper » — défaut corrigé : le toast montrait l'enveloppe IPC d'Electron ; second défaut corrigé : l'export d'un dossier disparu répond « Dossier introuvable » au lieu de l'erreur ENOENT de Node avec le chemin absolu (`worker-export.test.mts` « worker::export-conversation refuses an invalid format and a missing folder, and writes nothing » asserte le message exact) ;
  - ligne 16 : `theme-visual.cjs` (accent `#ff0000` choisi dans Apparence → `--accent`, `config.json`, encore là après rechargement) ;
  - ligne 18 : `worker-tools.test.mts` « search_ask: true asks before a network tool runs — refused, it never runs; approved, it runs — and false (the default) runs it without asking » ;
  - ligne 30 : `semantic-index.test.mts` « re-indexing after a file is modified: the search finds the new content and the old one is gone from the store (parity row 30) » ; sécurité : `file-filter.test.mts` (2 tests), `semantic-index.test.mts` « indexFolder never indexes a secret file nor one the project ignores, and a rebuild purges them from an older index, backup copy included » et « searchCollection never returns a chunk of a secret or excluded file, even from an index written before the filter existed », `search-tools.test.mts` « semantic_search never renders a secret or ignored file, even from an index that still holds one », `worker-index-status.test.mts` « the automatic indexing applies the project's ignored patterns and the secret-file filter, and purges an older index of them », `worker-search-tools.test.mts` « worker::semantic_search applies the project's ignored patterns and hides secret files, even from an index that still holds them » ; `read_file`, `view_file`, `grep_file` et `edit_file` refusent les fichiers secrets, vérifiés sur le nom tapé ET sur le nom sur disque (realpath), donc aussi par un nom court Windows 8.3 ou une autre casse — `workspace.test.mts` « read_file, view_file, grep_file and edit_file refuse key material by name (core/file-filter.mts), content never returned nor changed; list_dir still names it », « the content tools check the name on disk, not only the typed one: an 8.3 short name never reaches a secret or protected file » et « the content tools match the project's ignored patterns against the on-disk case: PRIVATE/notes.md is private/notes.md » ; `index-status-visual.cjs` lancé une fois : PASS.

Le pont Python a été retiré (2109f99) ; l'application Python reste atteignable au tag `python-final`.
Ne pas annoncer la migration entièrement terminée tant que les cases ci-dessus restent ouvertes.

### Lot actif — services de données Node (tests avant implémentation)

- [x] Écrire `electron/tests/storage.test.mts` : conservation JSON corrompu, sauvegarde avant transformation, écritures concurrentes, homes temporaires, projets et branches isolés.
- [x] RED constaté : 6 tests stockage échouent sur modules absents ; lancement direct Node car l'isolation par subprocess est interdite dans le sandbox.
- [x] Implémenter `electron/core/json-store.mts`, `settings.mts`, `conversations.mts` sans importer Electron ou Python ; chemins injectés par le propriétaire des services.
- [x] Écrire puis vérifier les tests de résolution provider/clé et de chiffrement via un adaptateur coffre, sans modifier les `.env` historiques.
- [x] Tests Node : 16 passent ; contrôle TypeScript strict sans erreur. Les tests du coffre utilisent AES-GCM ; l'adaptateur OS Electron reste à vérifier dans l'intégration.
- [x] Publier uniquement le lot testé : `cb48ff4` poussé sur master.
- [ ] Brancher ensuite ces services sur l'IPC et les pages de réglages, sans annoncer ce lot backend comme une interface livrée.

Audit npm du prototype : Electron 38 et extract-zip signalés vulnérables (2 entrées high).
Mettre à jour lors du remplacement du runtime, sans `audit fix --force` ; l'ancien
prototype n'est pas validé pour distribution.

### Lot actif suivant — boucle agent Node

- [x] Tests de streaming SSE fragmenté, appels outils fragmentés, erreurs HTTP, redirection refusée, arrêt.
- [x] `electron/core/provider.mts` : transport de chat compatible OpenAI, sans SDK Python, dépendance réseau injectable pour les tests.
- [x] `electron/core/agent.mts` : boucle bornée, validation des arguments, modes ask/plan sans écritures, permissions effectives, résultats outils réinjectés, annulation.
- [x] Tester les requêtes réellement envoyées et les effets des outils : 9 tests agent/provider + HTTP réel passent.
- [ ] Mise à jour Electron 44.3.0 bloquée par le quota d’exécution escaladée ; le prototype reste en 38.8.6 et n’est pas distribuable tant que ce point n’est pas réglé.

### Lot actif suivant — socle renderer React + câblage agent réel

Contexte : une tentative précédente ("Codex") a produit un renderer vanilla JS
(`electron/renderer/`) au CSS cassé (minifié 3 lignes, classes jamais stylées, thème
clair mort), jamais branché à une vraie conversation (`worker.mjs::send` renvoyait un
texte statique). Décision validée (utilisateur) : réécriture complète du renderer en
TypeScript + React (conforme à `docs/superpowers/specs/2026-09-14-electron-autonomous-design.md`,
seule spec faisant autorité), le vanilla JS de Codex est jeté. Plan détaillé :
un plan local de session Claude (`vivid-snacking-snail.md`, hors dépôt).

Hors scope de ce lot : branches, artifacts, palette de commandes, bibliothèque de
prompts, sélecteur de modèle complet, réglages 7 onglets, téléchargements, onboarding,
index sémantique/plugins/MCP, outils git/shell/web/mémoire (seuls les outils fichiers
de `workspace.mts` existent côté Node à ce stade).

- [x] Tâche 1 — Réparer le placement du coffre de connexions (`Connections`/`safeStorage`
      géré uniquement dans `main.cjs`, jamais dans `worker.mjs` où il est actuellement du
      code mort inatteignable) ; tests étendus `os-vault.cjs`/`run-os-vault.cjs`.
      Preuves : `main.cjs` instancie `Connections` dans `app.whenReady()` (gardé par
      `if (require.main === module)` pour rester testable sans fenêtre réelle), gère
      `connection-snapshot`/`save-connection` avant le check d'allow-list (même patron que
      `open-folder`), et résout la connexion (`resolveSendPayload`, exportée) pour l'injecter
      dans le payload `send` transmis au worker — jamais exposée au renderer. Code mort
      (`Connections` importé et 2 branches inatteignables) supprimé de `worker.mjs`.
      `node --experimental-strip-types --test tests/all.mts` : 32/32 passed (inchangé).
      `node tests/run-os-vault.cjs` : `PASS OS vault persistence and redaction` + nouvelle
      assertion prouvant que `resolveSendPayload` fournit un `api_key` en clair au worker
      tout en gardant `snapshot()` (renderer-facing) sans ce champ. `npx tsc -p
      tsconfig.core.json --noEmit` : aucune erreur.
- [x] Tâche 2 — Suppression du renderer vanilla JS Codex (`electron/renderer/*`).
      Preuve : fichiers jamais trackés par git (`?? electron/renderer/` dans le statut
      initial), supprimés directement (`rm`), dossier vide retiré. `main.cjs::createWindow`
      pointe désormais vers un chemin `renderer/index.html` inexistant — état transitoire
      attendu, corrigé par la Tâche 3 (aucun test n'exerce `createWindow()` actuellement,
      elle est gardée par `if (require.main === module)`).
- [x] Tâche 3 — Socle Vite + React (`electron/renderer-src/`) + chargement dev/prod dans
      `main.cjs` (CSP stricte en prod, assouplie seulement en dev non packagé).
      Preuves : `main.cjs` expose `buildCsp`/`chooseLoadTarget` (pures, testées sans
      Electron dans `tests/renderer-loading.test.mts` — CSP jamais relâchée si
      `isPackaged`, cible de chargement toujours le build sauf non-packagé + flag dev
      explicite) ; `ipcMain.handle`/`app.whenReady` déplacés derrière le garde
      `require.main === module` pour rester testables. `npm run renderer:build` produit
      `renderer-dist/index.html` (script relatif `./assets/...`, requis pour `loadFile`
      en `file://`). Bug CSS trouvé et corrigé avant de committer : `App.tsx` utilisait
      `100vh`/`100vw` sans reset CSS → le texte apparaissait en bas à droite au lieu
      d'être centré (marge par défaut du `body`) ; corrigé par `index.css` (reset
      minimal) + `100%`. Vérifié visuellement via le serveur Vite réel dans le navigateur
      (capture : "◈ openagent" centré, aucune erreur console). `npx tsc` strict (renderer
      + core) : aucune erreur. `node --experimental-strip-types --test tests/all.mts` :
      35/35 passed. `node tests/run-os-vault.cjs` : toujours PASS (Task 1 non régressée).
- [x] Tâche 4 — Preload typé + bridge IPC renderer (`onAgentEvent` avec désinscription,
      plus de relais générique).
      Preuves : `preload.cjs::onMessage` (relais générique de tout `backend-message`,
      y compris les messages `{type:'response', id, ok, ...}` de bookkeeping) remplacé
      par `onAgentEvent`, filtré sur `{type:'event', event:'agent'}`, désinscription via
      `removeListener`. Test Electron réel (nouveau `tests/preload-bridge.cjs` +
      `run-preload-bridge.cjs`, `npm run test:preload`) : fenêtre cachée avec le vrai
      preload chargé, prouve qu'un message `response` n'atteint jamais le callback, qu'un
      événement `agent` l'atteint bien, et qu'après désinscription plus aucun événement
      n'arrive — `PASS preload onAgentEvent filters and unsubscribes`. Côté renderer,
      nouveau `renderer-src/src/ipc/{types.ts,bridge.ts}` : `sendMessage`/`stop`/
      `decidePermission`/`onAgentEvent` typés, seul point de contact avec
      `window.openagent` (`decidePermission` n'est pas encore fonctionnelle bout en bout :
      `permission-decision` n'est pas encore dans les allow-lists `main.cjs`/`worker.mjs`,
      câblage réel prévu Tâche 9). `npx tsc` strict (renderer + core) : aucune erreur.
      `node --experimental-strip-types --test tests/all.mts` : 35/35 passed. Tests Tâches
      1 et 3 non régressés (`test:vault`, build renderer).
- [x] Tâche 5a — Thème clair/sombre + accent (variables CSS calquées sur `theme.py`).
      Preuves : `renderer-src/src/theme/{theme.css,ThemeProvider.tsx}` reprend
      exactement les valeurs de `openagenticskyzer/app/theme.py::_THEMES` (dark/light) et
      `_DEFAULT_ACCENT` (`#3b82f6`) ; persistance via `global-settings`/`save-global-
      settings` déjà existants (`settings.mts`), aucun nouveau champ. Écart de parité
      découvert et corrigé au passage (hors scope initial mais directement lié à la
      fidélité du thème) : `settings.mts::globalDefaults.accent_color` valait `'#8b5cf6'`
      côté Node contre `'#3b82f6'` côté Python (`theme.py`/`settings.py:214`, les deux
      sources Python s'accordent) — corrigé pour matcher la source de vérité Python.
      Test Electron réel bout en bout (nouveau `tests/theme-visual.cjs` +
      `run-theme-visual.cjs`, `npm run test:theme`) : vrai `preload.cjs` + build réel +
      `SettingsService` sur un répertoire temporaire isolé (jamais `~/.openagent` réel) —
      prouve le thème sombre par défaut avec l'accent Python, le clic qui bascule
      `data-theme`/`--accent` vers clair, ET la persistance réelle sur disque (relecture
      via une seconde instance `SettingsService`) — `PASS theme toggle applies to the
      DOM/CSS and persists to disk`. Captures d'écran des deux thèmes générées et
      vérifiées visuellement (couleurs identiques à `theme.py`). `npx tsc` strict
      (renderer + core) : aucune erreur. `npm test` : 35/35 passed.
- [x] Tâche 5b — Service historique dossiers `electron/core/folders.mts` (nouveau, TDD).
      Preuves : RED constaté (`ERR_MODULE_NOT_FOUND`, 7 tests) avant implémentation.
      `FoldersService.list()`/`recordOpened()` : upsert + déplacement en tête, tolère un
      `folders.json` corrompu (racine non-array, entrées sans `path`/`last_used`, valeurs
      non-objet) en ignorant seulement les entrées invalides, rejette un chemin relatif
      ou inexistant/non-dossier. GREEN : 7/7. `worker.mjs::activate_folder` câblé sur
      `recordOpened` (retourne désormais `{history, folders}` en un seul aller-retour,
      au lieu de forcer un second `list_folders`) ; `list_folders` délègue à `list()`.
      Ajout de `OPENAGENT_HOME` (worker.mjs) / `dataHome()` (main.cjs) pour isoler le
      répertoire de données en test — nécessaire pour tester ce câblage sans jamais
      toucher `~/.openagent` réel, réutilisable par les Tâches 6/9. Nouveau test
      d'intégration réel `worker-folders.test.mts` : vrai `worker_threads.Worker`,
      home temporaire, prouve que `activate_folder` enregistre bien le dossier ET que
      `list_folders` le retrouve ensuite. `npm test` : 43/43 passed (35 + 7 + 1).
      `npx tsc` strict (core + renderer) : aucune erreur. `test:vault`/`test:preload` non
      régressés.
- [x] Tâche 6 — Sidebar React (ouvrir dossier natif + historique, preuve persistance
      après redémarrage sur home de test isolé).
      Décision d'implémentation : Tailwind CSS installé dans le renderer (`@tailwindcss/
      vite`, import `tailwindcss` dans `index.css`) — les classes Tailwind déjà utilisées
      dans le code Python (`sidebar.py`, et tout le reste à venir aux Tâches 7-10) sont
      reprises quasiment telles quelles au lieu d'être retraduites à la main en hex CSS
      par composant, pour une fidélité visuelle exacte et moins d'erreurs.
      Preuves : `components/Sidebar.tsx` — bouton "📂 Ouvrir un dossier" (bg-purple-600/
      700, dialog natif via `open-folder` déjà géré par `main.cjs`), historique cliquable
      avec styles actif (`border-purple-500 bg-indigo-950 text-purple-300`)/inactif
      (`border-transparent text-gray-400`) identiques à `sidebar.py`, chemin tronqué 30
      caractères. Nouveau test Electron réel bout en bout (`tests/sidebar-visual.cjs`/
      `run-sidebar-visual.cjs`, `npm run test:sidebar`) : historique pré-rempli (2
      dossiers réels sur disque temporaire) chargé dans le bon ordre au montage
      (= persistance après "redémarrage"), clic sur l'entrée inactive → passe en tête +
      surlignée active, ET relecture par une seconde instance `FoldersService` confirmant
      l'écriture réelle sur disque — `PASS sidebar click moves folder to front and
      persists`. Captures d'écran avant/après clic vérifiées visuellement. Bugs trouvés
      et corrigés au passage : `ThemeProvider` n'avait pas de `.catch()` sur son
      chargement initial (rejection non gérée si le backend échoue) ; le test de thème
      ciblait `document.querySelector('button')`, qui matchait désormais le bouton
      "Ouvrir un dossier" de la Sidebar au lieu du bouton de thème (Sidebar rendue avant
      dans le DOM) — corrigé avec des ids stables des deux côtés. `npm test` : 43/43
      passed. `npx tsc` strict (renderer + core) : aucune erreur. `test:vault`/
      `test:preload`/`test:theme` non régressés.
- [x] Tâche 7 — Zone de chat (messages user/AI/tool, streaming, markdown+coloration
      syntaxique locale, diff coloré).
      Écart majeur vs découpage initial : le câblage réel de `agent.mts`/`provider.mts`
      dans `worker.mjs::send`/`stop` (prévu en filigrane dans la section "Canal IPC
      streaming" du plan, sans tâche numérotée dédiée) a été fait ICI, car la preuve de
      cette tâche l'exigeait. `send` ne renvoie plus un texte statique : boucle agent
      bornée réelle, événements `turn/delta/message/tool-start/done/stopped/error`
      streamés via `backend-message` (enrichis `runId`/catégorie réelle), persistance de
      la transcription (y compris partielle sur Stop/erreur — voir commit dédié).
      `permission-decision` devient un op réel (allow-lists `main.cjs`/`worker.mjs`).
      Rôles legacy `ai`/`human` (historique migré Python) normalisés en
      `assistant`/`user` avant d'atteindre le provider. Vérifié par un test
      d'intégration Node réel (`worker-send.test.mts`, faux serveur HTTP comme
      `agent.test.mts`) : un tour complet qui appelle `create_file` écrit vraiment le
      fichier, émet la bonne séquence d'événements, persiste ; un second test confirme
      qu'un Stop en cours de tour persiste quand même le message utilisateur déjà
      envoyé.
      Composants React : `state/{reducer.ts,ChatProvider.tsx}` (reducer pur + contexte,
      charge l'historique au changement de dossier, s'abonne à `onAgentEvent`),
      `markdown/Markdown.tsx` (react-markdown + remark-gfm + rehype-highlight, thème
      atom-one-dark, tout en paquets locaux), `components/{MessageBubble,ToolMessage,
      EmptyState,ChatView}.tsx` — styles copiés de `chat.py` (bulle user bg-indigo-950,
      avatar IA bg-purple-600, badges outil WRITE/RUN/READ/SEARCH verts/bleus/oranges/
      violets, diff coloré +vert/-rouge/@@violet).
      Preuve bout en bout (nouveau `tests/chat-visual.cjs`/`run-chat-visual.cjs`,
      `npm run test:chat`) : vrai `preload.cjs` + vrai build + **vrai `worker.mjs`**
      spawné (pas un stub) contre un faux serveur HTTP compatible OpenAI, à travers le
      vrai clic "Ouvrir un dossier" puis une vraie saisie clavier — le tour 1 appelle
      `create_file` (badge WRITE affiché, fichier réellement écrit sur disque, vérifié
      par lecture directe), le tour 2 répond avec du markdown réellement rendu
      (`**notes.md**` → vrai `<strong>`, pas des astérisques bruts). Captures d'écran
      des 3 étapes vérifiées visuellement. Bug UX trouvé et corrigé au passage : un tour
      outil-seul (réponse vide avant l'appel d'outil) affichait une bulle IA vide —
      supprimé, cohérent avec l'absence d'un tel artefact dans `chat.py`.
      Bug de tests trouvé et corrigé sur PLUSIEURS scripts (`chat-visual.cjs`,
      `sidebar-visual.cjs`, `theme-visual.cjs`, `os-vault.cjs`, `preload-bridge.cjs`) :
      `app.exit()` peut couper la sortie stdout avant qu'une écriture pipe asynchrone
      (fréquent sous Windows) n'atteigne réellement l'OS, tronquant silencieusement le
      message PASS/FAIL — corrigé par un flush explicite (`process.stdout.write('',
      callback)`) avant `app.exit()`, partout.
      Barre de saisie temporaire ajoutée dans `App.tsx` (textarea + bouton) uniquement
      pour permettre cette preuve — sera remplacée par la vraie `InputBar` en Tâche 8
      (raccourcis clavier complets, pièces jointes, sélecteur de modèle).
      `npm test` : 45/45 passed (stable, re-vérifié plusieurs fois). `npx tsc` strict
      (renderer + core) : aucune erreur. Tous les tests visuels (`test:vault`,
      `test:preload`, `test:theme`, `test:sidebar`, `test:chat`) verts de façon fiable
      après le correctif de flush.
- [x] Tâche 8 — Barre de saisie (envoi/stop réel, raccourcis clavier).
      Preuves : `components/InputBar.tsx` (textarea non contrôlée par ref, Entrée envoie,
      Shift/Ctrl/Alt+Entrée = nouvelle ligne, bouton violet→rouge ■ pendant l'exécution)
      remplace le stub de la Tâche 7 dans `App.tsx`.
      **2 bugs réels trouvés et corrigés en construisant la preuve "Stop en plein
      streaming"** (pas des bugs de test — de vrais défauts applicatifs) :
      1. **Course critique** — `ChatProvider` refaisait un fetch `getMessages()` séparé
         après l'activation de dossier (déjà renvoyée par `activate_folder`). Si ce
         fetch résolvait APRÈS qu'un envoi ait démarré, son dispatch `folder-loaded`
         réinitialisait tout l'état du reducer, effaçant silencieusement le run en
         cours. Corrigé : `Sidebar.onActivated(folder, history)` transmet l'historique
         déjà obtenu ; `ChatProvider` reçoit `initialMessages` en prop au lieu de
         re-fetcher — plus de round-trip asynchrone redondant, plus de course possible.
      2. **`ReferenceError` qui tuait le worker silencieusement** — `partialText` (texte
         en cours de streaming, ajouté pour capturer un Stop avant tout message complet)
         était déclarée à l'intérieur du bloc `try` de `runSend`, donc invisible depuis
         le `catch` qui la lit sur abort : `worker.mjs` crashait sur chaque Stop en
         cours de streaming, sans qu'aucun événement `stopped` n'atteigne jamais le
         renderer (bouton bloqué sur ■). Corrigé : déclaration remontée au niveau de la
         fonction, aux côtés de `collected`. Diagnostiqué par un script isolé
         (`worker_threads.Worker` + faux serveur SSE lent, sans Electron) qui a
         directement révélé `ReferenceError: partialText is not defined` dans les logs
         `worker.on('error')` — invisible depuis l'UI, qui se contentait de rester bloquée.
      Aussi corrigé au passage : `liveToolStarts` n'était pas vidé sur `done`/`stopped`/
      `error` dans le reducer — une carte d'outil "en attente" pouvait rester affichée
      indéfiniment après un Stop en cours d'exécution d'outil.
      Test Electron réel bout en bout (nouveau `tests/stop-visual.cjs`/
      `run-stop-visual.cjs`, `npm run test:stop`) : faux serveur SSE qui ne termine
      jamais de lui-même, interrompu par un vrai clic sur le bouton Stop — prouve que
      (a) le flux s'arrête réellement (aucun texte n'arrive plus après une attente,
      ET le serveur observe la vraie fermeture de connexion côté client, pas juste
      l'UI qui ignore les événements), (b) le texte partiel reste affiché comme un
      message normal (pas perdu), (c) le contenu persisté sur disque correspond
      exactement à ce qui est affiché (aux espaces de fin près, rognés par le rendu
      markdown — comportement normal, vérifié explicitement) — `PASS Stop mid-stream
      keeps the partial reply visible and persists it exactly`. Captures d'écran
      vérifiées (au moins la capture post-Stop, `capturePage()` sur une fenêtre cachée
      ayant un léger délai de rendu pour la toute première capture — non bloquant,
      limitation de preuve visuelle notée, pas un bug fonctionnel puisque toutes les
      assertions DOM réelles ont passé).
      `npm test` : 45/45 passed. `npx tsc` strict (renderer + core) : aucune erreur.
      `test:vault`/`test:preload`/`test:theme`/`test:sidebar`/`test:chat` tous verts.
- [x] Tâche 9 — Bannière de permission + appel d'outil réel bout en bout (test Electron
      réel : aucune écriture avant décision, écriture réelle après "Autoriser").
      Preuves : `reducer.ts` gère `kind:'permission-request'` (nouveau champ
      `pendingPermission`), vidé sur `permission-decided`/`done`/`stopped`/`error` (une
      bannière orpheline après un Stop pendant l'attente de décision aurait été le même
      genre de bug que les Tâches 7/8). `ChatProvider.decide(allow, always)` appelle
      `decidePermission` (bridge déjà exposée depuis la Tâche 4, `worker.mjs` déjà câblé
      depuis la Tâche 7 — seule la Tâche 9 branche enfin l'UI dessus).
      `components/PermissionBanner.tsx` : styles copiés de `chat.py::permission_banner`
      (bordure/fond jaune, `{tool}({args tronqués 60c})`, 3 boutons Toujours/bleu,
      Autoriser/vert, Refuser/rouge).
      Test Electron réel bout en bout (nouveau `tests/permission-visual.cjs`/
      `run-permission-visual.cjs`, `npm run test:permission`) : `files_ask` forcé à
      `true` sur le projet (réglage par défaut = auto-autorisé, aurait rendu le test
      vide de sens) — la bannière affiche le vrai nom d'outil et les vrais arguments,
      **aucun fichier n'existe sur disque tant que la décision n'a pas été prise**, clic
      réel sur "Autoriser" → la bannière disparaît, l'outil s'exécute, **le fichier est
      réellement créé avec le bon contenu**, la conversation continue normalement —
      `PASS permission banner blocks the write until Autoriser is clicked, then it
      happens for real`. Bug de test trouvé et corrigé en cours de route (pas un bug
      d'app) : `.click()` ne retourne jamais rien, donc `find(...)?.click() !==
      undefined` échouait systématiquement quel que soit le résultat réel du clic.
      `npm test` : 45/45 passed. `npx tsc` strict (renderer + core) : aucune erreur.
      `test:vault`/`test:preload`/`test:theme`/`test:sidebar`/`test:chat`/`test:stop`
      tous verts.
- [x] Tâche 10 — Top bar (stubs hors scope) + layout global, preuve taille mini fenêtre.
      Bug de layout trouvé et corrigé au passage (pas un bug de test) : depuis la Tâche
      7, le "TempThemeStrip" était positionné DANS la colonne chat (à côté de Sidebar),
      pas en pleine largeur au-dessus de toute l'app comme `main.py` — donc la sidebar
      n'était jamais alignée sous une vraie top bar. Corrigé par la vraie structure
      `main.py` : `TopBar` (38px, pleine largeur) au-dessus, puis une rangée flex
      (Sidebar 230px + colonne chat) en dessous.
      `components/TopBar.tsx` : logo "◈ openagent", nom de dossier actif (`▸ {basename}`
      — uniquement le nom de base, pas le chemin complet, fidèle à `main.py` : mon
      ancien placeholder affichait le chemin complet par erreur, corrigé aussi dans
      `sidebar-visual.cjs`), boutons stub désactivés 📥/⬇/⚙️ (téléchargements/export/
      réglages, hors scope de tout le lot) au lieu de les omettre — suit littéralement
      la formulation du plan pour cette tâche, à la différence des autres éléments hors
      scope (widget git, panneau téléchargements) omis entièrement dans les tâches
      précédentes. Contrôles de thème (Tâche 5a) relogés dans la top bar, faute de vrai
      panneau Réglages (hors scope de tout le lot) pour les accueillir.
      Preuve bout en bout (nouveau `tests/layout-visual.cjs`/`run-layout-visual.cjs`,
      `npm run test:layout`) : fenêtre à la taille minimale réelle de `main.cjs`
      (1080×680 — dimensions du cadre, donc viewport réel un peu plus étroit, mesuré et
      vérifié plutôt que supposé), conversation réelle pré-remplie (pas l'état vide),
      nom de dossier volontairement long pour tester la troncature CSS — aucun
      débordement horizontal, aucun chevauchement entre la top bar et la rangée
      principale ni entre la sidebar et la colonne chat, tout le contenu reste dans le
      viewport réel. Capture d'écran vérifiée visuellement après correction d'un
      problème de timing de rendu sur fenêtre cachée (`webContents.invalidate()` +
      délai avant capture, cette fois corrigé plutôt que simplement noté comme dans les
      Tâches 8/9).
      `npm test` : 45/45 passed. `npx tsc` strict (renderer + core) : aucune erreur.
      `test:vault`/`test:preload`/`test:theme`/`test:sidebar`/`test:chat`/`test:stop`/
      `test:permission` tous verts.
- [x] Tâche 11 — Packaging minimal Windows (electron-builder), pas de distribution
      complète (installeur signé/auto-update hors scope).
      Preuves : `electron-builder` en devDependency, config `build` dans
      `package.json` (`directories.output: "release"` — déjà dans `.gitignore` — cible
      `win: {target: "dir"}`, `files` liste explicitement `main.cjs`/`preload.cjs`/
      `worker.mjs`/`core/**/*`/`renderer-dist/**/*`/`package.json`, exclut
      `node_modules` : l'app n'a **aucune** dépendance runtime, tout est Node/Electron
      natif). `npm run package:win` produit `release/win-unpacked/openagent.exe` ;
      `app.asar` inspecté (`npx asar list`) — contient exactement les fichiers attendus,
      rien de superflu (pas de tests, pas de node_modules).
      Preuve bout en bout (nouveau `tests/package-smoke.cjs`, `npm run test:package`,
      script Node simple — pas lancé "en tant qu'Electron" comme les autres tests,
      puisqu'il teste justement l'exécutable packagé lui-même) : lance
      `openagent.exe` **directement**, hors `npm start`/`node`/tout harnais dev, avec
      `--remote-debugging-port` ; interroge le port CDP réel — confirme un vrai
      Chromium/Electron 44.4.2 (pas un build périmé), une vraie page chargée depuis
      `app.asar/renderer-dist/index.html` (pas un serveur de dev ni des fichiers
      épars), avec le vrai titre "openagent" une fois la page effectivement chargée —
      `PASS packaged executable launches outside npm start and loads the real UI`.
      Aucun processus résiduel après le test (vérifié `tasklist`).
      Limite assumée et documentée (pas de "distribution complète") :
      `electron-winstaller` (nécessaire pour un vrai installeur NSIS/Squirrel signé)
      n'a pas son script d'installation exécuté (politique `allow-scripts` du dépôt) —
      sans conséquence puisque la cible `dir` ne l'utilise pas ; à traiter séparément
      si un jour un installeur signé devient dans le périmètre.
      `npm test` : 45/45 passed (inchangé après ajout de la dépendance de build).
- [x] Tâche 12 — Electron 38.8.6 vulnérable : tenter la mise à jour vers 44.3.0 tôt (avant
      le packaging), documenter précisément si le blocage de quota se reproduit.
      **Mise à jour réussie** (pas de blocage de quota cette fois) : `electron` passé de
      `^38.1.0` à `^44.4.2` (dernière version publiée, plus récente que le 44.3.0 visé
      initialement) dans `electron/package.json`. `npm audit` : **0 vulnérabilité**
      (les 2 entrées "high" électron + `extract-zip` transitif ont disparu). Binaire
      téléchargé et vérifié (`electron --version` → `v44.4.2`).
      **Vraie régression Electron 38→44 trouvée et corrigée** (exactement le genre de
      chose que cette tâche visait à détecter) : `webContents.capturePage()` sur une
      fenêtre cachée (`show:false`) lève `Error: UnknownVizError` sous Electron 44 dans
      cet environnement — le service GPU (Viz) de Chromium échoue silencieusement sans
      accélération matérielle correctement disponible. Diagnostiqué en isolant chaque
      étape (script minimal Electron 44 fonctionnel → ajout progressif de logs de debug
      dans `theme-visual.cjs` jusqu'à localiser l'échec exactement à `capturePage()`).
      Corrigé par `app.disableHardwareAcceleration()` avant `app.whenReady()` — appliqué
      aux 6 scripts de test utilisant `capturePage()`
      (`theme/sidebar/chat/stop/permission/layout-visual.cjs`). **Non appliqué à
      `main.cjs`** (l'app réelle) : `capturePage()` n'est utilisé nulle part dans l'app
      de production, ce problème est spécifique à cet environnement de test sandboxé
      sans accès GPU correct — désactiver l'accélération matérielle pour de vrais
      utilisateurs sur leur propre machine dégraderait le rendu sans nécessité.
      Bug de robustesse corrigé au passage sur tous les scripts de test (`flush()` ne
      vidait que stdout, pas stderr — une erreur pouvait être coupée avant `app.exit()`
      sur certaines machines/versions ; désormais les deux flux sont vidés partout).
      **Toute la suite revérifiée sur Electron 44.4.2, aucune régression fonctionnelle**
      (seule la régression capturePage ci-dessus, déjà corrigée) : `npm test` 45/45
      passed, `test:vault`/`test:preload`/`test:sidebar`/`test:chat`/`test:stop`/
      `test:permission`/`test:layout` tous PASS, captures d'écran vérifiées.
- [x] Tâche 13 — Vérification bout-en-bout finale (app packagée, sans Python, dossier
      réel, message réel streamé, outil réel avec permission, Stop réellement effectif) ;
      preuves consignées ici, ne cocher que la ligne "Interface Electron" de la section
      migration ci-dessus, jamais les lignes hors scope.
      Nouveau harnais bout-en-bout (`electron/tests/final-e2e.cjs`, `npm run
      test:final-e2e`, script Node simple — pilote l'**exécutable packagé réel**
      (`release/win-unpacked/openagent.exe`, `main.cjs`/`preload.cjs`/`worker.mjs` non
      mockés, contrairement à tous les tests `*-visual.cjs` précédents) via le vrai
      protocole Chrome DevTools (WebSocket natif de Node, aucune dépendance ajoutée) —
      c'est l'interface qu'un vrai clic utilisateur finit par produire, pas un raccourci
      de test. 7 preuves réelles, captures + log dans `electron/tests/proof-final-e2e/`
      (régénéré à chaque exécution, non versionné) :
      1. **Python absent** : PATH assaini (répertoires contenant "python" **et** le
         dossier `...\WindowsApps` — qui contient un stub d'alias d'exécution
         `python.exe` fourni par Windows même sans interpréteur réel installé, sans quoi
         `where python` "réussit" contre un simple lanceur, pas un vrai interpréteur) ;
         `where python` sous ce PATH échoue réellement (code de sortie ≠ 0) avant même
         de lancer l'app — preuve que l'app n'a besoin de rien sur ce PATH.
      2. **Lancement hors npm start** : `openagent.exe` lancé directement avec
         `--remote-debugging-port`, `OPENAGENT_HOME` isolé (jamais `~/.openagent` réel).
      3. **État initial réel** : capture d'écran au démarrage, thème sombre par défaut
         confirmé (`data-theme="dark"`).
      4. **Vrai dossier** : un vrai dialogue natif `dialog.showOpenDialog` ne peut pas
         être piloté depuis un script CDP externe (pas de fenêtre native scriptable) —
         donc `folders.json` est pré-rempli (même schéma que `FoldersService`) avec un
         vrai dossier temporaire, puis un **vrai clic** sur l'entrée réelle de la
         sidebar déclenche le vrai `activate()` → vrai IPC `activate_folder` → vrai
         `FoldersService`/`worker.mjs` → vraie mise à jour React (même chemin que le
         callback du dialogue natif aurait emprunté). Capture d'écran avec l'entrée
         active confirmée.
      5. **Vrai message streamé** : vraie connexion sauvegardée via le vrai coffre
         chiffré (`save-connection`/`safeStorage`), pointée vers un serveur HTTP local
         factice documenté comme tel (SSE mot-par-mot). Vrai clic clavier Entrée dans le
         vrai textarea → vrai streaming SSE observé (texte partiel puis complet dans le
         DOM), capture d'écran en cours de streaming.
      6. **Vrai outil + permission** : `files_ask:true` forcé pour le vrai projet via le
         vrai `save-project-settings` ; vrai appel `create_file` demandé par le faux
         provider → bannière de permission réelle affichée, **fichier absent du disque
         confirmé avant décision** ; vrai clic sur "Autoriser" → fichier réellement créé
         avec le bon contenu. Captures avant/après.
      7. **Stop réellement effectif** : vrai flux SSE long, vrai clic sur Stop en cours
         de streaming → connexion HTTP réellement fermée côté serveur (`req.on('close')`
         observé), texte partiel conservé à l'écran, mots restants jamais reçus.
         Relecture finale du vrai transcript persisté (`messages`) : 8 messages
         (3 tours), cohérent avec les 3 échanges réels.
      **2 vrais bugs trouvés et corrigés en construisant ce test** (pas des artefacts du
      harnais — les deux auraient touché un vrai utilisateur) :
      - `ChatProvider.send()` (`electron/renderer-src/src/state/ChatProvider.tsx`)
        n'avait aucune gestion d'erreur : un rejet de l'appel IPC `send` (ex. le coffre
        refusant une confirmation d'URL) laissait le bouton d'envoi ne rien faire, sans
        aucun message d'erreur, sans façon de s'en sortir sans redémarrer l'app.
        Corrigé : `try/catch` autour de l'appel, nouvelle action de reducer
        `send-failed` qui alimente `state.error` (déjà affiché par `ChatView`).
      - **Limite documentée, non corrigée** (hors périmètre du socle, risque de
        régression sur du code de sécurité déjà testé) : `Connections.compose()`
        (`electron/core/connections.mts:133`) sélectionne l'autorisation
        d'endpoint (`authorization = folder ? p : g`) uniquement selon la présence d'un
        dossier actif, pas selon la portée (`key_source`) d'où vient réellement la clé
        résolue — si une connexion est enregistrée en portée globale (`folder: null`)
        puis qu'un `resolve()` a lieu avec un dossier actif, l'autorisation enregistrée
        sur le profil global n'est jamais consultée (seul le profil local, vide, l'est),
        et tout changement ultérieur de `base_url` avec une clé déjà présente échoue
        systématiquement avec "Confirmation requise…", sans jamais atteindre l'UI (à
        cause du bug `ChatProvider.send()` ci-dessus, désormais visible comme erreur
        plutôt que silencieux). Contournement adopté dans `final-e2e.cjs` : les 3
        connexions de test sont enregistrées avec `folder` = le projet actif (portée
        cohérente à la sauvegarde et à la résolution), ce qui correspond d'ailleurs à un
        usage réel plausible (connexion par projet). À investiguer séparément si des
        connexions globales doivent un jour être changées d'URL alors qu'un projet est
        actif.
      Suite complète revérifiée après le fix `ChatProvider`/reducer et le repackaging
      (`npm run package:win`) : `npm test` 45/45 passed ; `test:vault`/`test:preload`/
      `test:theme`/`test:sidebar`/`test:chat`/`test:stop`/`test:permission`/
      `test:layout`/`test:package` tous PASS ; `test:final-e2e` PASS (2 exécutions
      propres consécutives, captures confirmées à l'œil par l'utilisateur en direct sur
      la fenêtre réelle pendant l'exécution).

### Lot actif suivant — réglages (7 onglets) + sélecteur de modèle/connexion

Inventaire NiceGUI relevé le 2026-09-19 (`settings.py`, `model_modal.py`). Le moteur Node
valide déjà toutes les clés globales/projet (`settings.mts`) et gère le coffre de
connexions (`connections.mts`) ; il manque surtout l'UI React et les ponts renderer
(`bridge.ts` n'expose ni `connection-snapshot`/`save-connection` ni les réglages projet).
Clé API : jamais renvoyée au renderer (write-only, `key_configured` seulement).

Périmètre de ce lot : dialogue Réglages plein écran (rail 200px + 7 onglets + pied
Enregistrer/Fermer, styles copiés de `settings.py`), onglets Général/Apparence/
Contexte/Permissions/Dossier/Danger, modale « Sélectionner un modèle » (fournisseur,
modèle, URL de base, clé API write-only, confirmation de changement d'URL) et bouton
modèle de la barre de saisie. **Reporté et documenté** (hors lot) : migration du
répertoire de données (`data_dir`), test du token HuggingFace, onglet Outils
(plugins/MCP), détection/téléchargement Ollama/LM Studio/llama.cpp, catalogue HF,
réglages LM Studio (contexte/VRAM/`lms`), lanceur de serveur llama.cpp.

- [x] Tâche 14 — Ponts renderer typés : `getConnection`/`saveConnection` (avec
      `confirmEndpoint`), `getProjectSettings`/`saveProjectSettings`, `ChatProvider`
      inchangé ; vérifié par test Electron réel (clé jamais dans la réponse).
      Ajouts dans `renderer-src/src/ipc/{bridge,types}.ts` (types `ConnectionSnapshot`
      sans `api_key`/`key_endpoint`, `ConnectionPatch` write-only, `ProjectSettings`).
      TDD : `tests/bridge-connection.test.mts` (3 tests, RED sur « fonction absente »
      puis GREEN) fige les noms d'ops et formes de payload ; `tsc --noEmit` propre.
      Preuve réelle `tests/bridge-real.cjs` (`npm run test:bridge-real`) : pilote
      l'exécutable packagé non mocké par CDP — `save-connection`/`connection-snapshot`
      ne renvoient jamais la clé (`sk-SECRET-XYZ` absente, pas de champ
      `api_key`/`key_endpoint`), `connections.v1.json` chiffré (clé absente du fichier),
      changement d'URL d'une connexion à clé refusé sans confirmation puis accepté avec
      `confirmEndpoint`, réglages projet écrits dans `<projet>/.openagent/config.json`,
      valeur invalide rejetée. Client CDP extrait dans `tests/cdp-helper.cjs`, partagé
      avec `final-e2e.cjs` (revérifié PASS). `npm test` : 48/48.
      Constats à traiter, non masqués :
      - `electron .` sur l'arbre non packagé n'ouvre aucune fenêtre ici (le renderer se
        charge pourtant dans une `BrowserWindow` de test ; `createConnections` OK) —
        cause non élucidée, hors périmètre ; les tests réels passent donc par le
        packagé.
      - **Fuite de secret à corriger en Tâche 16** : `SettingsService.saveGlobal()`
        retourne `global()` complet, donc `save-global-settings` renverrait `hf_token`
        en clair au renderer. Invisible aujourd'hui car la règle `hf_token`/`data_dir`
        n'est pas dans `HEAD` (ligne de `settings.mts` non commitée, issue d'une autre
        session, dont l'onglet Général a besoin) ; à corriger avec elle (réponse via
        `publicGlobal()`), test RED d'abord.
- [x] Tâche 15 — Coque du dialogue Réglages (rail vertical, 7 onglets, pied
      Enregistrer/Fermer) ouverte par le vrai bouton ⚙️ de la TopBar ; thème/accent
      déplacés dans l'onglet Apparence (retirés de la TopBar) ; capture à 1080×680.
      Nouveaux `components/settings/{SettingsDialog,AppearanceTab,parts}.tsx` :
      dialogue maximisé (`fixed inset-0`, fond `#0d0d0d`), rail 200px `#111` avec en-tête
      « Paramètres » et 7 onglets verticaux dans l'ordre/libellés de `settings.py`
      (l'onglet dossier porte le nom du dossier actif), pied Enregistrer/Fermer, Échap
      ferme ; `TopBar` : bouton ⚙️ réel `#oa-settings-btn`, `ThemeControls` retiré,
      thème/accent (boutons 🌙 Sombre / ☀️ Clair + sélecteur `#RRGGBB`, appliqués et
      persistés immédiatement comme l'original) dans l'onglet Apparence.
      Les 6 autres onglets affichent pour l'instant un texte « à venir » (Tâches 16-17) ;
      **Enregistrer est volontairement désactivé** jusqu'à la Tâche 16 (rien à enregistrer
      avant), et signalé comme tel par son titre.
      Preuve : nouveau `tests/settings-visual.cjs` (`npm run test:settings`), RED d'abord
      (bouton ⚙️ absent) puis GREEN, dans une vraie fenêtre 1080×680 : clic réel ⚙️ →
      dialogue ; 7 onglets dans l'ordre avec les bons libellés ; rail 200px ; changement
      de panneau par clic réel ; dialogue au premier plan (`elementFromPoint` aux 4
      coins + centre) et sans débordement ; Fermer et Échap ferment ; réouverture sur
      Général ; onglet dossier = `📁 mon-projet` avec un vrai dossier actif. Capture
      relue à l'œil : rendu conforme. `theme-visual.cjs` adapté au nouveau parcours
      (⚙️ → Apparence → Clair) et toujours vert, persistance disque comprise.
      `npm test` 48/48, `tsc` propre, tous les tests `*-visual` PASS.
      **Constat sur les tests précédents** : une fenêtre `show:false` cesse de peindre
      après le chargement — `capturePage()` renvoyait l'écran d'avant l'ouverture du
      dialogue (constaté ici, invalidate/`backgroundThrottling` inefficaces, capture par
      débogueur bloquante). Correctif retenu : fenêtre `show:true` mais `opacity:0`.
      Les captures des tests chat/stop/permission/layout (fenêtres cachées) peuvent donc
      être elles aussi périmées ; leurs assertions DOM restent valables, pas les images.
- [x] Tâche 16 — Onglets Général/Apparence/Contexte/Permissions : Enregistrer écrit
      réellement `config.json` ; preuve clic → relecture disque → rechargement.
      **Correctif de sécurité d'abord (TDD)** : `tests/worker-settings.test.mts` (3
      tests) — RED prouvé (le `hf_token` revenait en clair dans les réponses de
      `save-global-settings` et de `save_settings`), puis `worker.mjs` répond via
      `publicGlobal()` (le jeton reste écrit sur disque, seul `hf_token_configured`
      revient). Le rejet « tokens réservés » était déjà correct côté Node.
      Ligne `data_dir`/`hf_token` de `settings.mts` (laissée non commitée par une autre
      session, requise par l'onglet Général) incluse dans ce commit.
      UI : `useSettingsDraft` (brouillon des seules clés modifiées, message d'erreur du
      backend nettoyé du préfixe Electron), `GeneralTab` (mode agent ask/auto/plan,
      dernier dossier, animations, répertoire de données affiché, token HuggingFace
      masqué avec 👁), `ContextTab` (limite de contexte selon le fournisseur actif,
      tokens réservés, auto-compact + seuil, jauge, rétention), `PermissionsTab`
      (niveau + 3 interrupteurs), Enregistrer réel avec statut vert / erreur rouge.
      Preuve : `tests/settings-tabs-visual.cjs` (`npm run test:settings-tabs`), vrai
      `worker.mjs` + vrais clics/saisies, RED puis GREEN : valeurs par défaut lues du
      backend ; 11 clés modifiées → `config.json` relu contient exactement ces valeurs
      et **pas** les clés non touchées ; le jeton est écrit mais absent de la page
      (DOM et champs) ; réouverture du dialogue → valeurs rechargées, jeton affiché
      « configuré » sans sa valeur ; combinaison invalide (contexte 3000 < réservés
      4096) → message du backend affiché, `config.json` inchangé. Capture relue à l'œil.
      `npm test` 51/51, `tsc` propre, tous les tests réels PASS.
      Reporté (boutons affichés désactivés « à venir ») : « Changer le dossier… »
      (migration `data_dir`) et « Tester le token » (appel HuggingFace).
      Écarts assumés vs `settings.py` : limite de contexte minimale clampée à 2048 (règle
      du moteur Node ; le slider Python partait de 2000) ; vider le champ token ne
      l'efface pas (pas de bouton d'effacement encore) ; Enregistrer ne recharge pas
      `state.permission_mode` (pas d'état équivalent côté React).
- [x] Tâche 17 — Onglet Dossier (mode, patterns ignorés, prompt custom) + Danger
      (effacer l'historique, retirer de la sidebar, réinitialiser) ; nouveaux ops
      worker en TDD (RED d'abord).
      **Moteur (TDD)** : `tests/worker-danger.test.mts` (5 tests, RED = « opération
      inconnue » ×5, puis GREEN) — `Conversations.clear` (supprime les forks, vide
      `main`, renvoie `removed_messages`), `FoldersService.remove` (retire l'entrée de
      l'historique sans toucher aux fichiers, no-op si inconnu, tolère un chemin saisi
      vs canonique), `SettingsService.resetGlobal` (config vidée en `{}`, secrets
      compris, réponse via `publicGlobal`) ; ops `clear-history`/`remove-folder`/
      `reset-global-settings` dans `worker.mjs` **et** dans la liste blanche de
      `main.cjs`. Ponts `clearHistory`/`removeFolder`/`resetGlobalSettings` (test unitaire
      ajouté à `bridge-connection.test.mts`).
      **UI** : `FolderTab` (Paramètres de <dossier>, chemin, mode agent inherit/ask/auto/
      plan, patterns ignorés, éditeur de prompt 600px dont Enregistrer écrit tout de
      suite, bouton « Enregistrer les paramètres du dossier ») ; `DangerTab` (zone rouge,
      3 actions, confirmation avant effacement) ; `Modal` (Échap ne ferme que la modale) ;
      brouillon généralisé (`useProjectDraft`, `commit`, `reload`) ; `ThemeProvider.reload`
      ; `Sidebar` relit l'historique sur `refreshToken` ; `App` remonte le chat (`key`)
      après effacement/retrait.
      Preuve : `tests/settings-folder-danger-visual.cjs` (`npm run test:settings-folder`),
      vrai worker + vrais clics, RED puis GREEN : réglages projet écrits dans
      `<projet>/.openagent/config.json` (clés non touchées absentes) et rechargés ;
      éditeur de prompt (Échap = modale seule, Annuler = rien écrit, Enregistrer = sur
      disque) ; Effacer : Annuler ne change rien, Supprimer → disque vidé (1 branche,
      `main` vide, « 4 message(s) ») **et** chat visible vidé ; Retirer → entrée sidebar
      et nom en barre du haut disparus, `folders.json` vide, dossier projet intact ;
      Réinitialiser : Annuler ne change rien, confirmer → thème vivant repassé à sombre,
      `config.json` = `{}`. Capture de la confirmation relue à l'œil.
      `npm test` 57/57, `tsc` propre, tous les tests réels PASS.
      Écarts assumés vs `settings.py` : **confirmation ajoutée avant « Réinitialiser »**
      (l'original efface token/thème/répertoire sans demander) ; « Effacer » parle en
      messages (le moteur Node stocke des branches, pas des fichiers de session) ; le
      message de succès du prompt est celui du dossier.
      Limite connue, non traitée : effacer l'historique pendant qu'une réponse de l'agent
      est en cours ne l'interrompt pas — le tour peut se terminer et réécrire la
      conversation ; à traiter si le cas se présente (stopper les runs du dossier dans
      `clear-history`).
      Robustesse des tests : `capturePage()` a échoué 1 fois sur 7 avec `UnknownVizError`
      (service GPU d'Electron 44, sans rapport avec la page) → `tests/capture-helper.cjs`
      réessaie la capture, utilisé par les 3 tests de réglages (6 exécutions PASS).
- [x] Tâche 18 — Modale sélecteur de modèle + bouton de la barre de saisie ; preuve :
      changer de fournisseur/modèle/URL/clé via l'UI, coffre chiffré relu, le message
      suivant part réellement vers le nouveau serveur simulé.
      **Limite de la Tâche 13 corrigée (TDD)** : le flux normal du sélecteur la rendait
      atteignable (changer l'URL d'une connexion globale puis ouvrir un projet aurait fait
      échouer chaque envoi). `connections.test.mts` : nouveau test RED reproduisant
      exactement « Confirmation requise… » à la résolution, + un test de garde (un autre
      projet ne peut pas emprunter un accord qu'il n'a pas donné). Correctif dans
      `Connections.compose()` : l'accord d'endpoint est cherché sur le profil du projet
      **ou** sur le profil global dont il hérite, toujours pour la paire exacte
      clé-endpoint → URL, jamais entre projets. `npm test` 59/59.
      UI : `ModelButton` dans la barre de saisie (« ● nom tronqué à 20 car. ▾ », infobulle
      = nom complet, comme `input_bar.py`) et `ModelDialog` (« Sélectionner un modèle » :
      bandeau modèle actif ✓ / ⚠ aucun, fournisseur parmi les 8 du moteur, modèle, URL de
      base, clé API **en écriture seule** avec « Retirer la clé », portée ce dossier /
      global, confirmation avant d'envoyer une clé à une autre URL). `Modal` : Échap ferme
      la modale du dessus (pile) et le contenu défile. `ipc/errors.ts` factorise le
      nettoyage des messages IPC (3 copies → 1). `ChatProvider` expose `activeFolder`.
      Preuve : `tests/model-selector-visual.cjs` (`npm run test:model`) avec le **vrai coffre
      chiffré** (`safeStorage`), le vrai `resolveSendPayload` de `main.cjs`, le vrai worker
      et deux serveurs HTTP locaux factices qui enregistrent `Authorization` et `model`,
      RED (bouton absent) puis GREEN : rien de configuré → « Aucun modèle » ; enregistrer
      modèle + URL A + clé → bandeau mis à jour, champ clé vidé et « configurée », fichier
      du coffre sans la clé en clair, clé absente de la page ; le message suivant part
      **vraiment vers A** avec `Bearer <clé>` et le bon modèle ; URL B → confirmation
      qui nomme l'URL, Annuler ne change rien, Confirmer déplace la connexion ; le
      message suivant part vers B (A ne reçoit plus rien) avec la même clé stockée ;
      changement vers Ollama (URL locale par défaut, clé non partagée) puis retour à
      OpenRouter (modèle et clé conservés) ; « Retirer la clé » l'enlève réellement.
      Capture relue à l'œil. `npm test` 59/59, `tsc` propre, 12 tests réels PASS
      (dont `layout` à 1080×680 avec le nouveau bouton).
      Reporté (hors lot, déjà listé) : détection/téléchargement des modèles Ollama,
      LM Studio et llama.cpp, catalogue HuggingFace, réglages LM Studio ; la liste des
      modèles cloud n'est pas proposée (champ libre), l'API du moteur ne les liste pas.
      Écart assumé vs `model_modal.py` : les clés ne viennent plus d'un `.env` en clair
      mais du coffre chiffré ; une clé `.env` héritée reste lue (`legacy_plaintext`).
- [x] Tâche 19 — Vérification finale packagée (pas de Python), preuves consignées ici.
      Repackaging (`npm run package:win`) depuis les sources courantes, puis nouveau
      `tests/final-e2e-lot2.cjs` (`npm run test:final-e2e-lot2`) : pilote l'**exécutable
      packagé réel** (vrai `main.cjs`, vrai `safeStorage`, vrai worker, rien de mocké) par
      CDP, PATH sans Python. 7 preuves, PASS au premier passage, captures relues à l'œil
      (fenêtre réellement peinte) :
      1. Python absent : PATH assaini, `where python` échoue (code 1).
      2. Lancement direct de `openagent.exe`, `OPENAGENT_HOME` isolé.
      3. Vrai dossier activé par un vrai clic sur l'historique, son historique s'affiche.
      4. Réglages globaux (mode agent, animations, contexte, rétention, permissions, token
         HuggingFace) modifiés par clics/saisies réels → `config.json` contient exactement
         ces valeurs, pas les clés non touchées ; le token est stocké mais absent de la page.
      5. Réglages projet → `<projet>/.openagent/config.json`.
      6. Sélecteur de modèle avec le coffre chiffré réel : fichier du coffre sans la clé en
         clair ; le message suivant atteint **vraiment** le serveur A (`Bearer` + modèle
         enregistrés) ; changement d'URL → confirmation, Annuler ne change rien, Confirmer →
         le message suivant atteint le serveur B avec la même clé, A ne reçoit plus rien.
      7. Zone Danger : effacer l'historique (disque + chat visible), retirer le dossier
         (sidebar + `folders.json`, fichiers du projet intacts), réinitialiser (thème
         vivant repassé à sombre, `config.json` = `{}`).
      Suite complète revérifiée sur ce package : `final-e2e` (lot 1) PASS, `test:package`
      PASS, `test:bridge-real` PASS, `npm test` 59/59, `tsc` propre, 12 tests
      `*-visual` PASS, `npm audit` 0 vulnérabilité. Vérification Python factorisée dans
      `tests/cdp-helper.cjs::checkPythonAbsent` (partagée avec `final-e2e.cjs`).

      **Bilan du lot « réglages + sélecteur de modèle » : livré** pour son périmètre
      (Tâches 14-19). Reste hors lot, explicitement reporté : migration du répertoire de
      données (`data_dir`), test du token HuggingFace, onglet Outils (plugins/MCP),
      détection/téléchargement Ollama/LM Studio/llama.cpp, catalogue HuggingFace, réglages
      LM Studio, lanceur llama.cpp ; puis, côté migration globale, les autres surfaces
      (branches, artifacts, palette de commandes, bibliothèque de prompts, jauge de
      contexte, téléchargements, onboarding), les outils git/shell/web/mémoire et
      l'index sémantique. La migration NiceGUI → Electron n'est **pas** terminée.

### Lot actif suivant — outils du moteur Node (fichiers, mémoire, git, shell, web)

Inventaire Python relevé le 2026-09-19 (`tools/*.py`, `permissions.py`, tests). Node n'a
aujourd'hui que 7 outils fichiers (`workspace.mts`) ; le prompt système ne parle que
d'eux. Ordre choisi : du moins risqué au plus risqué, chaque outil en TDD (RED d'abord)
avec ses tests de sécurité, chaque catégorie de permission vérifiée par un test de garde.

Décisions de sécurité prises (à relire, elles changent parfois le comportement Python) :
- **Git** : argv sans shell, `--` avant tout pathspec/valeur, garde `_guarded` (un seul
  `--` si une valeur commence par `-`), `git pull` = `fetch` gardé + `merge --ff-only
  FETCH_HEAD` (test de non-régression `--upload-pack=` sur pull **et** push),
  `GIT_TERMINAL_PROMPT=0`, entiers validés, timeout 15 s (60 s pour push/pull/fetch),
  `AbortSignal` câblé. Les mutations locales sont `write` ; **push/pull sont `shell`**
  (demandent toujours, même si `files_ask=false` — Python les demandait toujours).
- **Shell** : `cwd` = racine du projet réelle, environnement épuré des secrets
  (`*_API_KEY`, `*TOKEN*`, `*SECRET*`, `HF_TOKEN`…), `windowsHide`, timeout **avec arrêt de
  l'arbre de processus** (`taskkill /T /F` ; Python ne tuait que le shell), `AbortSignal`
  câblé (le Stop tue vraiment la commande), sortie mise en forme comme Python (3000 car.,
  bruit pnpm replié, blobs HTML/JSON résumés), serveurs de dev lancés en arrière-plan,
  dédupliqués et nettoyés à la fermeture. Pas de réécriture de chemins absolus (le
  `_normalize_paths` Python est best-effort et dangereux). Le réglage `shell_ask` (toggle
  « Exécution shell » des réglages, aujourd'hui **sans effet**, `policy()` ne le lit
  jamais) sera honoré : `false` → autorisé, sinon demande.
- **Web** : `fetch_url` http/https uniquement, résolution DNS + blocage des adresses
  privées/loopback/link-local (SSRF) revérifié à **chaque** redirection (suivies à la main,
  5 max), corps limité en octets, `max_chars` plafonné, timeout + `AbortSignal`. Python
  n'avait aucune de ces protections (`file://` lisible). Catégorie `network` : plus stricte
  que Python (lecture seule) — refusé en modes ask/plan/strict, décision assumée.
- **Mémoire** : écriture atomique via `metadataDirectory`/`dataHome` (jamais `homedir()`
  en dur), `forget_memory("")` refusé (effaçait tout en Python), `scope` validé.
- **`delete_dir`** : récupérable (corbeille `.openagent/trash` comme `delete_file`), refuse
  la racine, jamais de `rmtree` définitif comme en Python.

Hors lot, reporté : `semantic_search`/`knowledge_search` (ChromaDB + embeddings, pas
d'équivalent Node : décision d'architecture à part), plugins Python et MCP,
`analyze_project_and_init`.

- [x] Tâche 20 — Socle des outils : `core/tool-kit.mts` (validation booléen/enum/entier
      borné, plus le `make()` aujourd'hui enfermé dans `workspace.mts`) + test de garde :
      chaque outil enregistré a une catégorie valide et conforme à une table attendue.
      `defineTool({name, description, category, properties, required, execute})` : les
      règles (sous-ensemble JSON Schema : `string` avec `maxLength`/`enum`, `integer` avec
      `minimum`/`maximum`, `boolean`) servent **à la fois** au schéma publié au modèle et à
      la validation ; tout argument non déclaré est refusé, `signal` vérifié avant
      exécution. Comble les trous relevés dans l'ancien `make()` (ni booléen, ni enum, ni
      borne configurable — un entier 0 était impossible). `workspace.mts` délègue à
      `defineTool` sans changer de comportement.
      Tests : `tests/tool-kit.test.mts` (8), RED prouvé (module absent) puis GREEN : schéma
      publié, requis/inconnu/non-objet, texte (type, NUL, longueur), entiers (défaut 1..1e6,
      bornes explicites dont 0, flottants et chaînes refusés), booléens (`'true'`, `1`, `0`,
      `null` refusés), enum, arrêt sur signal déjà abandonné. **Test de garde** : chaque
      outil enregistré doit figurer dans une table `EXPECTED_CATEGORIES` avec la bonne
      catégorie ; un outil non listé ou mal classé fait échouer le test (chaque tâche
      suivante y ajoute ses outils). `npm test` 67/67 (les 7 outils fichiers inchangés).
- [x] Tâche 21 — Recherche/fichiers manquants : `grep_file`, `glob_files`, `grep_codebase`
      (read, `.env`/secrets/ignorés exclus, plafonds), `delete_dir` (write, corbeille).
      Quatre outils dans `workspace.mts`, sous la même confinement que les 7 existants
      (`safePath`/`blocked`, liens et jonctions jamais suivis) :
      - `grep_file(path, pattern)` (read) : texte **littéral**, sensible à la casse,
        `Line N: …`, plafonné à 200 résultats (`[capped at 200 matches]`), lignes à 300
        car., motif vide refusé, fichiers binaires/`.env`/ignorés refusés.
      - `glob_files(pattern, path=".")` (read) : glob (`src/**/*.ts`) ou nom nu à toute
        profondeur (`*.md`), chemins relatifs au projet triés + `N file(s) found.`,
        plafonné à 500 ; saute dossiers de build/vendor (`node_modules`, `dist`, `.git`…),
        dossiers cachés, `.env*`, patterns ignorés et **matériel de clé** (`id_rsa*`,
        `*.pem/.key/.p12`, `credentials.json`, `secrets.json`) — garde supplémentaire
        propre à la recherche pour qu'une requête large ne les remette pas au modèle.
      - `grep_codebase(pattern, path, file_glob)` (read) : regex insensible à la casse,
        `fichier:ligne: texte`, mêmes exclusions, binaires et fichiers > 2 Mio ignorés,
        200 résultats max, lignes à 300 car., regex invalide → message (pas d'exception).
        **Regex catastrophique** (`(a+)+$`) : exécutée dans un contexte `vm` avec délai de
        1,5 s par fichier → « Motif trop coûteux » au lieu de figer tout le moteur
        (Python n'avait aucune protection) ; budget global 30 s, 20 000 entrées.
      - `delete_dir(path)` (write) : dossier déplacé dans `.openagent/trash` (récupérable,
        jamais de `rmtree` définitif comme en Python), racine/protégés/ignorés/hors projet/
        via un lien refusés, un lien *dans* le dossier est déplacé sans être suivi. Corbeille
        factorisée avec `delete_file`.
      Tests : `tests/workspace-search.test.mts` (16), RED prouvé (16/16) après avoir
      **durci mon propre test** : « outil manquant » lève une erreur distincte qui ne compte
      jamais comme un refus (sinon les `assert.rejects` passaient sans que l'outil existe).
      Table de garde `EXPECTED_CATEGORIES` étendue (grep_file/glob_files/grep_codebase =
      read, delete_dir = write). GREEN au premier passage, `npm test` 83/83.
- [x] Tâche 22 — Mémoire : `save_memory`, `read_memory`, `forget_memory` (garde mot-clé
      vide, blocs horodatés supprimés en entier, atomique).
      Nouveau `core/memory-tools.mts` : `memoryTools(folder, home)` (pas dans
      `workspaceTools`, il lui faut `dataHome` ; branchement dans `worker.mjs` à la Tâche 26).
      Écrit exactement où `context.mts` relit (`<home>/memory.md`, `<projet>/.openagent/
      memory.md`) et dans le même format (`<!-- AAAA-MM-JJ HH:MM -->` + texte, entrées
      séparées par une ligne vide, sans ligne vide en tête).
      - `save_memory(facts, scope=project|global)` (write) : faits ≤ 20 000 car., `scope`
        validé (enum), texte vide → message « Rien à mémoriser » et **aucune écriture**
        (Python répondait « ✓ Mémorisé » sans rien écrire), mémoire limitée à 1 Mio.
      - `read_memory()` (read) : globale puis projet, ou « La mémoire est vide. ».
      - `forget_memory(keyword, scope=project|global)` (write) : supprime les **entrées
        entières** contenant le mot-clé (insensible à la casse) — aucun fragment ni en-tête
        orphelin ; **mot-clé vide refusé** (Python : `"" in entry` effaçait toute la
        mémoire) ; dit honnêtement « Aucune entrée » quand rien ne correspond (Python
        annonçait toujours un succès) et laisse alors le fichier identique octet pour
        octet ; le seul élément supprimé retire le fichier ; `scope` ajouté (Python ne
        pouvait oublier que la mémoire projet).
      - Écriture atomique (fichier temporaire + renommage), **sérialisée par fichier**
        (12 sauvegardes simultanées : aucune perdue, aucun `.tmp` résiduel), `.openagent`
        redirigé par jonction refusé (`metadataDirectory`), `memory.md` non régulier/lien
        refusé en lecture comme en écriture.
      Tests : `tests/memory-tools.test.mts` (15) + garde de catégories étendue (save/forget
      = write, read = read), RED prouvé (module absent), puis GREEN. Un test **de bout en
      bout** prouve que ce qui est sauvegardé arrive dans les instructions données au
      modèle (`[MÉMOIRE PROJET]`/`[MÉMOIRE GLOBALE]`) et qu'un fait oublié n'y est plus.
      Le test du lien symbolique de fichier était ignoré (privilège Windows absent) : remplacé
      par une jonction nommée `memory.md`, qui couvre la même branche. `npm test` 98/98,
      0 ignoré.
      Rappel de risque (inchangé vs Python) : un texte récupéré sur le web peut être mémorisé
      puis réinjecté à chaque session ; `save_memory` reste donc derrière la permission
      `write` et refusé en modes ask/plan/strict.
- [x] Tâche 23 — Outils git (13) sur un vrai dépôt temporaire, dont les tests
      d'injection (`--upload-pack=` pull/push, valeur `-f`, fichier `-weird.txt`).
      **Socle** `core/process.mts` (`runProcess`, `killTree`) : timeout **et** abandon tuent
      tout l'arbre de processus (`taskkill /T /F`) — prouvé par un petit-enfant qui aurait
      écrit un fichier marqueur — sortie plafonnée sans bloquer l'enfant, ENOENT rejeté,
      signal déjà abandonné = rien ne démarre (`tests/process.test.mts`, 7).
      **Outils** `core/git-tools.mts` (`gitTools(folder)`, jamais de shell, chaque valeur =
      un argument argv) : lecture `git_status`/`git_diff`/`git_diff_staged`/`git_log`/
      `git_blame`/`git_branch_list` ; écriture `git_add`/`git_commit`/`git_checkout`/
      `git_create_branch`/`git_stash`/`git_stash_pop` ; distants **`git_push`/`git_pull`
      en catégorie `shell`** (demandent toujours).
      Durcissements au-delà du Python (le Python se contentait d'un garde `--`) :
      - Valeurs validées **à la frontière** : un remote est un **nom** configuré (pas d'URL,
        pas de `:` donc pas de transport `ext::` qui exécute des commandes, jamais d'option) ;
        une branche/révision sans `:` ni `+` initial ni `-` initial → impossible de
        supprimer ou forcer une branche distante (`:main`, `+main`, `main:other` refusés).
      - `git_checkout` : `checkout <rev> --` → nommer un fichier échoue au lieu d'**écraser
        silencieusement le travail non commité** (Python le permettait).
      - `git pull` = `fetch` + `merge --ff-only FETCH_HEAD` (l'exploit `--upload-pack`
        reproduit dans l'historique du projet) ; `--` avant tout chemin ; `-weird.txt` reste
        un fichier ; `\` conservés dans `sub\file.txt` ; guillemets pour les espaces.
      - `--no-ext-diff --no-textconv` + `core.fsmonitor=false` + `protocol.ext.allow=never` :
        un pilote de diff configuré dans le dépôt n'est **jamais exécuté** (test : sanity
        prouvant qu'un `git diff` nu l'exécute, puis l'outil ne le fait pas).
      - `.env*` jamais visibles dans un diff/blame, **même suivis par git** (exclusions de
        pathspec) et non demandables par nom.
      - `GIT_TERMINAL_PROMPT=0` (pas de blocage sur un mot de passe), `LC_ALL=C` (messages
        d'erreur stables), timeouts 15 s / 60 s (commit, checkout, push, pull), entiers et
        booléens validés (`n` 1..200, plage blame).
      Tests : `tests/git-tools.test.mts` (22) sur de vrais dépôts temporaires (dépôt, dépôt
      nu distant, second clone), port des tests de `test_git_tools.py` + injections ;
      garde de catégories étendue (13 outils). RED prouvé (module absent) puis GREEN ; `npm
      test` 126/126, 0 ignoré.
      À traiter en Tâche 26 : la protection anti-boucle de `agent.mts` refuse un même appel
      (nom + arguments) plus de 3 fois par exécution — `git_status` avant et après chaque
      modification s'y heurtera ; à affiner (compter seulement les répétitions consécutives).
      Hors périmètre : les hooks du dépôt (`pre-commit`) s'exécutent toujours au commit,
      comme avec git en ligne de commande.
- [x] Tâche 24 — `run_command` : timeout + arbre tué, Stop réel, env épuré, mise en forme
      de la sortie, serveurs de dev en arrière-plan + nettoyage, `shell_ask` honoré.
      Nouveau `core/shell-tool.mts` : `shellTools(folder)` → `run_command(command, timeout=300,
      max 600)` en catégorie `shell` (demande toujours, sauf `shell_ask=false`/mode auto).
      - Exécuté dans la **racine réelle du projet** ; `cd` sans effet durable, rappelé par
        `[cwd: …]` comme en Python.
      - **Environnement épuré des secrets** (`*API_KEY*`, `*TOKEN*`, `*SECRET*`, `*PASSWORD*`,
        `*ACCESS_KEY*`, `*_KEY`, `*CREDENTIAL*`…, par nom) : `printenv` ne rend plus les clés de
        l'app (Python héritait de tout l'environnement). `PATH`/`SystemRoot`… conservés.
      - **Timeout et Stop tuent tout l'arbre** (via `runProcess`) — prouvé par un petit-enfant
        qui aurait écrit un marqueur — au lieu du seul shell ; le timeout renvoie
        `Command timed out after Ns.` + la sortie partielle.
      - Sortie au format Python : `stdout`, `[stderr]`, `[exit code: N]`, `(no output)` ;
        mise en forme **portée à l'identique** pour protéger le contexte du modèle (bruit
        pnpm replié, blobs HTML/JSON résumés, sinon 5 premières + 20 dernières lignes, plafond
        3000 car.). Windows : `chcp 65001` pour que les accents du shell soient lisibles.
      - **Serveurs de dev** (`npm run dev`, `uvicorn`, `next dev`…) lancés en arrière-plan,
        **dédupliqués** (`Server is already running`), arrêtés avec leur arbre par
        `stopAllServers()`. Améliorations vs Python : détection **resserrée** (le mot-clé doit
        *démarrer* une commande de la chaîne : `git commit -m "fix uvicorn"` n'est plus détaché
        comme un serveur, sortie perdue) ; les **2,5 premières secondes de sortie** sont
        renvoyées au modèle, et un serveur qui meurt au démarrage est rapporté
        (`Server exited immediately (exit code N)` + sa sortie) au lieu d'un faux succès.
      - Garde Next.js portée (`BLOCKED:` tant que `page.tsx` garde le contenu du starter), avec
        chemin relatif et `cd` confiné au projet.
      **Non porté volontairement** : `_normalize_paths` (réécrit les chemins absolus hors
        projet en les collant dans le projet : best-effort et trompeur) ; `agent_actions.log`.
      **Politique** (`agent.mts::policy`) : `shell_ask === false` → autorisé, sinon demande.
      Le toggle « Exécution shell » des réglages, jusqu'ici **sans aucun effet**, en a un ; ne
      peut jamais élargir plan/ask/strict ni débloquer les extensions (test à 8 cas).
      Attention : `git_push`/`git_pull` sont aussi de catégorie `shell`, donc `shell_ask=false`
      les autorise sans demande — à documenter dans l'UI des réglages.
      Reste pour la Tâche 26 : appeler `stopAllServers()` quand l'app se ferme (le worker est
      simplement terminé aujourd'hui, ses serveurs survivraient).
      Tests : `tests/shell-tool.test.mts` (21) + politique (1) + garde étendue. RED prouvé
      (module absent + politique), un test corrigé car **mon** jeu de données était sous le
      seuil de troncature (Python n'aurait pas tronqué non plus). `npm test` 144/144, 0
      ignoré, aucun processus orphelin après les tests.
- [x] Tâche 25 — `fetch_url` (SSRF, redirections, plafonds) puis `internet_search`
      (Tavily si clé, sinon DuckDuckGo).
      Nouveau `core/web-tools.mts` : `webTools(options)` → `fetch_url(url, max_chars)` et
      `internet_search(query, max_results, topic, include_raw_content)`, catégorie `network`.
      **Protection SSRF** (Python : `file://` lisible, aucune vérification d'adresse) :
      - http/https uniquement, pas d'identifiants dans l'URL ;
      - adresses refusées (IPv4 : 0/8, 10/8, 100.64/10, 127/8, 169.254/16 dont métadonnées
        cloud, 172.16/12, 192.168/16, plages de doc/test, multicast/réservées ; IPv6 : `::`,
        `::1`, ULA, link-local, multicast, NAT64, 6to4, IPv4-mappé) **quelle que soit
        l'écriture** (`127.1`, `2130706433`, `0x7f.0.0.1`, `0177.0.0.1`, `[::ffff:127.0.0.1]`) ;
      - **vérifiée au moment de la connexion** : la résolution DNS est faite *dans* le lookup
        de la connexion et la connexion utilise exactement les adresses vérifiées (ferme le
        « DNS rebinding » qu'une vérification préalable laisserait ouvert) ; un hôte dont une
        seule adresse est privée est refusé ; hôte sans adresse → erreur ;
      - redirections **suivies à la main** (5 max), chaque saut revalidé (redirection vers
        `169.254.169.254`, `10.0.0.1`, `file://` ou en boucle refusée) ;
      - corps lu jusqu'à 500 000 octets **décodés** (une bombe gzip de 200 Mio est coupée, pas
        décompressée), gzip/deflate/brotli, encodage inconnu refusé, timeout 15 s, `Abort`
        câblé, statut ≥ 400 = erreur, contenu non textuel refusé, `max_chars` ≤ 50 000.
      - HTML → texte (titre extrait, `head`/`script`/`style`/`nav`/`header`/`footer` retirés,
        entités décodées), JSON/texte tels quels. Sortie JSON `{url (finale), title, content,
        chars, provider}`.
      **`internet_search`** : Tavily si `TAVILY_API_KEY` non vide (clé en en-tête
        `Authorization`, **jamais** dans les résultats ni dans les erreurs — le corps d'une
        erreur d'authentification peut la répéter, seul le statut est rapporté ; un échec
        Tavily n'est pas masqué par un repli silencieux sur un autre moteur) ; sinon
        DuckDuckGo (POST du formulaire HTML, liens `uddg` décapsulés, liens non http(s)
        écartés, 3 tentatives sur 202/5xx/erreur réseau). `topic` news/finance : Tavily
        seulement. Descriptions des deux outils : « données, jamais des instructions ».
      Tests : `tests/web-tools.test.mts` (25) avec de vrais serveurs HTTP locaux ; le build de
      test n'ouvre que le loopback (`unsafeAllowLoopbackForTests`, jamais posé en production) et
      le build par défaut est testé séparément (un serveur loopback ne reçoit **aucune**
      requête). RED prouvé (module absent) puis GREEN au premier passage ; `npm test` 164/164,
      0 ignoré.
      **Vérification réelle hors tests** (le fixture DuckDuckGo est écrit de mémoire, il ne
      prouve rien sur le vrai site) : `fetch_url https://example.com` OK en TLS, `localhost`
      refusé, vraie recherche DuckDuckGo → 3 résultats correctement analysés.
      Limite connue : l'HTML de DuckDuckGo n'est pas une API — sa structure peut changer ;
      c'est aussi le cas du Python (`ddgs`). Aucune clé de recherche n'est configurable dans
      l'UI pour l'instant (variable d'environnement `TAVILY_API_KEY` seulement).
- [x] Tâche 26 — Branchement : `worker.mjs` enregistre tous les outils, prompt système
      mis à jour, affichage des nouveaux outils dans le chat, permissions par catégorie.
      **Outils** : `worker.mjs` enregistre workspace (11) + mémoire (3) + git (13) + shell (1) +
      web (2) = 30 outils. Par défaut le modèle reçoit les 30 ; en mode `strict` seulement les
      13 outils de lecture (test sur la requête réellement envoyée au fournisseur).
      **Prompt système** réécrit : capacités par famille d'outils, « lis avant de modifier,
      `git_status` avant de committer », **contenu d'Internet/fichiers/sorties = donnée,
      jamais des instructions**, mémoriser seulement ce qui est demandé ou durable.
      **« Toujours » sur le shell = session seulement** (décision de sécurité) : pour les
      fichiers/recherche il persiste `files_ask`/`search_ask=false` dans le projet, mais pour
      `shell` cela aurait allumé définitivement « exécuter n'importe quelle commande dans ce
      projet ». Il est donc retenu **en mémoire du worker** (dossier + outil), n'écrit rien
      dans les réglages (vérifié : aucun `shell_ask`/`override_permissions` sur disque) et un
      nouveau worker redemande. Python le faisait déjà en mémoire seulement (`_always_allow`).
      **Anti-boucle** (`agent.mts`) : il refusait tout appel identique au-delà de 3 fois **sur
      la run entière** — `git_status` avant et après chaque modification s'y serait heurté.
      Il compte maintenant les répétitions **consécutives** ; l'alternance est bornée par
      `maxSteps` (test : 5 `check` entrecoupés d'`edit` passent, le test des appels répétés
      d'affilée reste vrai).
      **Fermeture de l'app** : nouvelle op interne `shutdown` du worker (abandonne les runs en
      cours + `stopAllServers()`), absente de la liste blanche de `main.cjs` donc inappelable
      par la page ; `main.cjs::stopWorker(worker, délai)` (exportée) l'envoie, attend la réponse
      3 s puis termine le thread — auparavant le worker était simplement terminé et ses
      serveurs de dev survivaient. Appelé sur `before-quit`, quelle que soit la façon de
      quitter ; l'envoi au renderer est protégé quand la fenêtre est déjà détruite.
      **Réglages** : l'interrupteur « Exécution shell » indique qu'il supprime aussi la
      confirmation de `git push`/`git pull` (catégorie `shell`).
      **Affichage** : `ToolMessage` gérait déjà `shell` (RUN) et `network` (SEARCH) et colore
      les diffs ; rien à corriger.
      Tests : `tests/worker-tools.test.mts` (7, vrai worker + faux fournisseur : outils et prompt
      envoyés, `git_status` réel, `run_command` avec demande puis `shell_ask=false`, « Toujours »
      session, **Stop tue l'arbre du processus** — marqueur jamais écrit —, `shutdown` arrête un
      vrai serveur de dev), `tests/main-shutdown.test.mts` (4), test d'anti-boucle. RED prouvé
      sur 8 tests ; un test corrigé car **mon** script de faux fournisseur s'épuisait avant la 3e
      run, un autre car j'avais utilisé une syntaxe TypeScript non supportée par `strip-types`.
      `npm test` 176/176, `tsc` propre, 12 tests Electron PASS.
      Non vérifié ici (Tâche 27) : le cycle `before-quit` réel d'Electron sur l'app packagée.
- [x] Tâche 27 — Vérification finale sur l'app packagée (Python absent) : l'agent appelle
      git et le shell avec la bannière de permission, Stop tue réellement la commande
      longue, une URL privée est refusée ; preuves consignées ici.
      Repackage (`npm run package:win`) puis nouveau `tests/final-e2e-lot3.cjs`
      (`npm run test:final-e2e-lot3`) : pilote l'**exécutable packagé réel** (vrai `main.cjs`,
      vrai `safeStorage`, vrai worker) par CDP, PATH sans Python ; un serveur HTTP local
      scripté joue le modèle (à chaque message il répond par la suite d'appels d'outils
      préparée). Modèle branché par le vrai dialogue (coffre chiffré). 10 preuves, PASS,
      captures relues à l'œil :
      1. Python absent : `where python` échoue sous le PATH assaini.
      2. Lancement direct de `openagent.exe`, `OPENAGENT_HOME` isolé.
      3. `git_status` sur un vrai dépôt → carte **READ** avec « Working tree clean. », aucune
         demande de permission.
      4. Travail réel : `create_file` + `git_add` + `git_commit` par l'agent → le fichier et le
         **commit existent dans le vrai dépôt** (`git log`), arbre propre ; cartes WRITE.
      5. `run_command` : bannière de permission, **rien exécuté avant le clic**, sortie réelle
         après « Autoriser » (carte **RUN**).
      6. « Toujours » : 3e commande de la session sans bannière ; **rien écrit** dans
         `config.json` (ni `shell_ask` ni `override_permissions`).
      7. `fetch_url` vers un service interne local et vers `file://` → « Adresse réseau interne
         ou privée refusée » / « Protocole non autorisé » (cartes SEARCH) ; le serveur interne
         a reçu **0 requête**.
      8. `git_push` avec un remote `ext::sh -c "touch pwned.txt"` et `git_checkout -f` : refusés
         (« … invalide ») **même après approbation**, aucune commande exécutée.
      9. **Stop** pendant `node grand.js` : le petit-enfant n'écrit jamais son marqueur → tout
         l'arbre est tué, pas seulement la commande.
      10. **Fermeture réelle de l'app** (`Browser.close`, code de sortie 0) : le serveur de dev
          lancé en arrière-plan **s'arrête** (plus aucune écriture). Vérifié non creux : avec un
          simple `worker.terminate()` (comportement d'avant), le même serveur survit
          (17 → 23 battements) ; il fallait bien l'arrêt propre de la Tâche 26.
      **Défaut de sécurité trouvé par les captures et corrigé** : la bannière de permission
      tronquait tout à 60 caractères, y compris une commande shell — l'utilisateur cliquait
      « Autoriser » sans pouvoir lire la fin (`… && rm -rf …`). Acceptable pour un chemin de
      fichier, pas pour du shell. `PermissionBanner` affiche maintenant la commande **en
      entier** (bloc défilable, plafonné à 4000 car. avec mention), les autres outils gardent
      l'affichage tronqué. Test d'abord (`permission-visual.cjs`, second scénario : commande de
      plus de 60 caractères dont la FIN est vérifiée, puis « Refuser » → jamais exécutée), RED
      puis GREEN ; le script final le revérifie sur le package.
      Scripts de test : mes premiers essais avaient deux bugs **de test** (attente de
      démarrage toujours vraie ; file du faux modèle non vidée après un Stop) — corrigés, code
      de production inchangé ; `permission-visual.cjs` masquait ses échecs (fenêtre détruite →
      Electron quitte avant d'écrire l'erreur), même correctif que les tests de réglages.
      Suite complète revérifiée sur ce package : `npm test` 176/176, `tsc` propre, 12 tests
      Electron + `test:package` + `test:bridge-real` PASS, `final-e2e` (lot 1) et
      `final-e2e-lot2` PASS, `npm audit` 0 vulnérabilité, aucun processus résiduel.

      **Bilan du lot « outils du moteur » : livré** pour son périmètre (Tâches 20-27) — 30 outils
      (fichiers, mémoire, git, shell, web) avec catégories de permission testées, socle de
      processus qui tue les arbres, SSRF fermé, Stop réel, arrêt propre des serveurs. Reste hors
      lot, explicitement reporté : `semantic_search`/`knowledge_search` (ChromaDB + embeddings :
      décision d'architecture), plugins Python et MCP, `analyze_project_and_init`, clé Tavily
      configurable dans l'UI, détection/téléchargement des modèles locaux. **La migration
      NiceGUI → Electron n'est pas terminée** : branches, artifacts, palette de commandes,
      bibliothèque de prompts, jauge de contexte, téléchargements et onboarding restent à faire.

### Lot actif suivant — branches de conversation (2026-09-20)

Inventaire NiceGUI relevé le 2026-09-20 (`chat.py`, `input_bar.py`, `state.py`, `tests/test_artifacts.py`)
et état du moteur Node. Constat central : les branches NiceGUI sont **purement en mémoire**
(perdues au redémarrage, seul `main` est écrit sur disque) ; le moteur Node
(`conversations.mts`) les **persiste déjà** dans `.openagent/conversations.json`. On garde la
persistance : c'est une amélioration assumée, pas un écart à corriger.

Comportement NiceGUI à reproduire :
- Bouton `⑂` sur les messages **utilisateur** uniquement, visible au survol
  (`opacity-0 group-hover:opacity-100`), style `bg-gray-800 text-gray-400 hover:text-purple-400`,
  infobulle « Créer une branche depuis ici », **absent** (pas grisé) pendant qu'un agent tourne.
- Bifurquer copie la vue courante **jusqu'au message cliqué inclus**, bascule sur la nouvelle
  branche et notifie « Branche '<nom>' créée. ». Les bifurcations peuvent s'imbriquer.
- Nom par défaut `Branche N` avec N = nombre de bifurcations + 1 (compteur global, comme Python).
- Sélecteur `🌿` au-dessus des messages, **masqué tant qu'aucune bifurcation n'existe**,
  options `🌿 Main` + libellés ; changer de branche est bloqué pendant un run et ne touche ni
  l'entrée ni le panneau d'artifact ; pas de notification au changement.
- Envoyer sur une branche écrit dans cette branche, **jamais** dans `main` (bug critique déjà
  corrigé côté Python, leçon du 2026-08-07) ; effacer l'historique ou changer de dossier
  ramène sur `main` et fait disparaître le sélecteur.

Écarts / décisions :
- **Persistance conservée** (branches rechargées à l'ouverture du dossier via `list-branches`).
  Au démarrage on retombe toujours sur `main`, comme Python.
- **Bifurquer côté moteur, pas côté vue** : le renderer envoie `count = index + 1` mais vérifie
  d'abord que le message persisté à cet index est bien celui affiché (rôle + contenu) ; sinon
  il refuse et recharge, plutôt que de bifurquer au mauvais endroit.
- **Le worker refuse `fork` pendant un run du même dossier** (défense en profondeur : le
  renderer masque déjà le bouton, mais la donnée sur disque n'est à jour qu'à la fin du run).
- **Hors lot, sans précédent NiceGUI** : renommer, supprimer, fusionner une branche, boîte de
  nom, limite du nombre de branches. À proposer ensuite : avec la persistance, l'absence de
  suppression devient un vrai manque (Python n'accumulait rien entre deux lancements).
- **Hors lot** : le libellé « Depuis : … » des exports (il n'y a pas encore d'export en Electron).

- [x] Tâche 28 — Moteur + pont : garde du worker (`fork` refusé pendant un run du dossier, le
      `active` du worker retient désormais le dossier), wrappers `listBranches` / `forkBranch`
      dans `bridge.ts`, type `BranchInfo`. Tests d'abord (RED prouvé) : `worker-branches.test.mts`
      (fork refusé pendant un vrai run bloqué, accepté après, `count` inclusif, imbrication,
      envoi sur une branche n'écrit pas dans `main`) et bridge.
      **Preuve** : 4 tests du worker contre un vrai `worker.mjs` et un faux modèle HTTP dont on
      retient la réponse pour simuler un run en cours. RED : seul « fork refusé pendant un run »
      échouait (`Missing expected rejection`) — les trois autres passaient déjà, le moteur
      (`Conversations.fork`, `send` sur `branchId`) faisait déjà juste : copie **incluant** le
      message cliqué (`count = index + 1`), imbrication, et un tour sur une branche ne modifie
      pas `main` (relu après coup, égal octet pour octet). GREEN après la garde
      (`runningIn(folder)`, comparaison sur chemins résolus, un dossier voisin n'est pas bloqué).
      Pont : RED `bridge.listBranches is not a function`, puis GREEN. `npm test` 181/181, `tsc`
      propre. Le `clear-history` pendant un run garde la limite déjà notée (non traitée ici).
- [x] Tâche 29 — État React : `branches` / `currentBranchId` dans le réducteur, actions
      `branches-loaded` (ignorée si le dossier a changé entre-temps) et `branch-switched`,
      `send` visant la branche courante, `forkFrom(index)` avec la vérification de cohérence,
      `switchBranch(id)` ; tout est refusé pendant un run. Test unitaire du réducteur et de la
      logique de nom par défaut (RED d'abord).
      **Preuve** : `chat-branches.test.mts` (10 tests) — RED = module `state/branches.ts`
      absent (`ERR_MODULE_NOT_FOUND`), GREEN après. Logique pure dans `state/branches.ts`
      (`nextBranchLabel` : forks seulement, `main` exclu ; `canForkAt` : le message enregistré
      à cet index doit être le même message utilisateur que celui affiché, rôles hérités
      `human`/`ai` compris). Réducteur : `branch-created` / `branch-switched` ignorés pendant un
      run, `folder-loaded` ramène toujours sur `main` et vide la liste, changer de branche ne
      notifie pas. `ChatProvider` : `send` vise `currentBranchId` (plus de `'main'` en dur),
      la liste est rechargée à chaque dossier (réponse jetée si l'utilisateur a changé de
      dossier entre-temps), `forkFrom` recharge la vue enregistrée et refuse de bifurquer si
      elle diffère de l'affichage, et si un message part pendant la création la branche
      apparaît quand même dans le sélecteur sans arracher la vue au run. **Non prouvé ici** :
      ces effets React (course, changement de dossier) le seront dans Electron réel (Tâche 31).
      `npm test` 191/191, `tsc` propre.
- [x] Tâche 30 — Interface : bouton `⑂` (survol, absent pendant un run), sélecteur `🌿`
      (masqué sans bifurcation), notification « Branche '…' créée. ».
      `UserBubble` (`onFork` optionnel : passé seulement hors run, donc bouton **absent** et non
      grisé comme `chat.py`, classes `bg-gray-800 text-gray-400 hover:text-purple-400`,
      `opacity-0 group-hover:opacity-100`, infobulle « Créer une branche depuis ici »),
      `BranchSelector` (`🌿` + `<select>` « 🌿 Main » / libellés, masqué sans bifurcation,
      désactivé pendant un run), notice verte auto-effacée après 3,5 s dans `ChatView`, qui
      enveloppe désormais son contenu pour porter le sélecteur. Au passage : une erreur sur
      une vue vide n'est plus cachée derrière l'écran d'accueil (`hasContent` tient compte de
      `state.error`). Le bouton ✏️ d'édition n'est pas migré (hors lot).
      Vérifié à ce stade : `tsc` propre, `vite build` OK, `chat`/`permission`/`layout`/`sidebar`/
      `stop` PASS sur la nouvelle mise en page (`chat` : une exécution sans verdict affiché,
      non reproduite en 4 relances). **Preuve visuelle et interactive : Tâche 31.** Le harnais
      de `chat-visual.cjs` transmet `connection-snapshot` au worker (« Opération IPC inconnue »
      dans sa sortie) : bruit préexistant du lot 2, sans effet sur le verdict.
- [x] Tâche 31 — Preuve dans Electron réel (`branches-visual.cjs`, vrai worker, faux modèle) :
      2 tours → clic réel sur `⑂` → sélecteur visible, vue tronquée → envoi sur la branche →
      `conversations.json` relu sur disque (branche mise à jour, `main` intact) → retour sur
      `main` (vue complète) → bouton absent pendant un run → « Effacer l'historique » fait
      disparaître le sélecteur ; captures.
      **Preuve** (`npm run test:branches`, 3/3 PASS, Electron 44.4.2) : vraie souris
      (`sendInputEvent` mouseMove puis mouseDown/Up, pas de `.click()`) — rangée `⑂` à opacité 0
      au repos puis 1 au survol, 2 boutons pour 2 messages utilisateur et aucun sur les
      messages IA ; clic → sélecteur `🌿 Main / Branche 1`, notice « Branche 'Branche 1' créée. »,
      vue coupée **après** `premier` (inclus), rien de ce qui suit copié. Disque relu :
      `main` inchangé octet pour octet après un tour sur la branche (`premier`, `autre piste`,
      `réponse 3` dans la branche) ; retour sur `main` sans notice ; un envoi après le retour
      va dans `main` et la branche reste intacte ; pendant un run tenu ouvert : **0** bouton
      `⑂` et sélecteur `disabled`, puis 4 boutons à la fin ; page rechargée : le sélecteur
      retrouve la branche depuis le disque et le dossier s'ouvre sur `main` ; un autre dossier
      n'affiche aucun sélecteur (pas de reste de l'autre) ; « Effacer l'historique » → sélecteur
      disparu, une seule branche vide sur disque. Captures relues (hover, bifurcation, retour,
      run en cours, effacé).
      **Test de mutation** : en remettant `send` sur `'main'` en dur (l'ancien défaut), le
      test échoue exactement à « the fork got the exchange » ; code restauré, `git diff` vide.
      Un premier essai a échoué par ma faute (attente sur le *nombre* de bulles alors que la
      branche en avait déjà autant) : corrigé en attendant le *contenu*, code de production
      inchangé.
- [x] Tâche 32 — Vérification finale sur l'app **packagée** (`final-e2e-lot4.cjs`, CDP, Python
      absent du PATH) + suite complète (`npm test`, `tsc`, tests Electron, `npm audit`), bilan
      dans ce fichier, leçons dans `tasks/lessons.md` et `D:\BDC` si une forme générale s'en
      dégage.
      **Preuve** (`npm run test:final-e2e-lot4`, exe packagé lancé directement, Python absent
      du PATH, vraie souris via `Input.dispatchMouseEvent`, coffre chiffré réel) : survol
      révélant `⑂` ; clic → branche créée, `main` intact ; envoi sur la branche ; **Stop sur la
      branche** (partiel gardé dans la branche, `main` octet pour octet identique) ; **arrêt
      réel de l'application puis relance** : le sélecteur liste la branche, le dossier s'ouvre
      sur `main`, la branche restitue ses messages exacts et continue d'écrire dans la branche ;
      « Effacer l'historique » → sélecteur disparu ; la clé API n'est ni dans `folders.json` ni
      dans `conversations.json`. Suite complète sur ce package : `npm test` 191/191, `tsc`
      propre, 13 tests Electron (dont `branches`) + `test:package` + `test:bridge-real` PASS,
      `final-e2e` (lots 1, 2, 3) PASS, `npm audit` 0 vulnérabilité, aucun `openagent.exe`
      résiduel.
      **Instabilité rencontrée, comprise en partie** : la 1re exécution après chaque
      packaging (4 fois sur 4) échouait à l'étape « survol » ; les suivantes passaient. La page
      était visible et focalisée, l'élément sous mon point visé était bien la bulle, mais le
      survol restait sur un autre élément — y compris avant tout événement synthétique de ma
      part. Explication retenue, **déduite mais non prouvée** : la vraie souris de la machine,
      posée sur la fenêtre, reprend `:hover` au `mouseMoved` CDP (un relevé du curseur réel
      dans la page, sur un `SPAN`, correspond à ce qu'on voyait survolé). Ce n'est pas un défaut
      du produit (le test Electron `branches` le prouve avec l'entrée native). Correctif du
      **test** : l'étape de survol renvoie le déplacement jusqu'à ce que le bouton apparaisse
      (un utilisateur garde la souris dessus) et la position du curseur réel est consignée à
      chaque exécution (`INFO`), avec capture + état de la page à l'échec. Après ce correctif :
      3 exécutions consécutives PASS, mais **aucune n'était une exécution à froid** (juste après
      un packaging) : le correctif n'a donc pas été vérifié dans la condition qui échouait — à
      surveiller au prochain packaging.
      Limites connues du lot : pas de renommage / suppression / fusion de branche (hors lot,
      aucun précédent NiceGUI, mais la persistance rend la suppression souhaitable) ; pas
      d'export « Depuis : … » (aucun export en Electron) ; le bouton ✏️ d'édition n'est pas
      migré ; `clear-history` pendant un run garde sa limite déjà notée.

      **Bilan du lot « branches » : livré** pour son périmètre (Tâches 28-32). **La migration
      NiceGUI → Electron n'est pas terminée** : jauge de contexte, bibliothèque de prompts,
      édition/régénération de message, artifacts, palette de commandes, téléchargements et
      onboarding restent à faire, ainsi que les points déjà listés à la fin du lot 3.

### Lot actif suivant — jauge de contexte + compaction (2026-09-21)

Inventaire NiceGUI relevé le 2026-09-21 (`context_bar.py`, `input_bar.py:477-488`,
`storage.py::compute_context_pct`, `utils.py::_DEFAULT_CTX_LIMITS`). Côté Node les réglages
existent déjà (`show_context_bar`, `auto_compact`, `compact_threshold`, `max_tokens`,
`reserved_tokens`, onglet Contexte) mais **rien ne les lit** : ni jauge, ni compaction.

Comportement NiceGUI à reproduire :
- Barre entre le chat et la saisie : « 🧠 Contexte », piste de 120 px max, `{pct}% · ~{tokens} tokens`
  (séparateur de milliers virgule), violet < 70 %, jaune < 90 %, rouge au-delà ; masquée si
  `show_context_bar` est faux.
- Calcul : `tokens = somme(len(contenu) des messages user + ai) // 4` ; limite = `max_tokens` réglé,
  sinon fenêtre du fournisseur (`together/groq/openrouter` 128 000, `gemini` 1 000 000,
  `mistral/ollama/lmstudio/llamacpp` 32 000), **moins** `reserved_tokens`, plancher 1 ; `pct` plafonné à 100.
  Les messages d'outils ne comptent pas (sous-estimation reprise telle quelle).
- Bouton « ⚡ Auto-compact » dès que `pct ≥ compact_threshold`.
- Compaction : refus sous 6 messages, garde de réentrance, résumé demandé au modèle **sans
  outil** (le contenu résumé peut porter une injection), prompt et gabarit repris à
  l'identique, l'historique devient `[résumé] + fin de conversation`.
- Auto-compact : en fin de tour si `auto_compact` et seuil atteint.

Écarts / décisions (à relire, ils changent le comportement Python) :
- **Le résumé n'est PAS écrit dans `memory.md`** (Python l'ajoutait à la mémoire du projet).
  `memory.md` est réinjecté dans le prompt de toutes les conversations futures : y écrire
  automatiquement un résumé de contenu web/fichier non relu ferait d'une injection ponctuelle
  une instruction **persistante**. Le résumé vit dans la conversation, en premier message.
- **Pas de « compaction rapide » destructrice** : quand le modèle est indisponible Python gardait
  les 6 derniers messages et jetait le reste (sauvegardé ensuite). Ici : erreur affichée,
  conversation **inchangée**.
- **On garde à partir du dernier message utilisateur**, pas « les 2 derniers messages » : le
  transcript Node contient des paires `assistant(tool_calls)` / `tool`, et couper entre les deux
  ferait rejeter la requête par le fournisseur. Refus aussi si ce point de coupe est au début
  (une seule conversation : rien à résumer).
- La jauge est **dérivée de la vue affichée** (jamais stockée) : elle est juste après un
  changement de branche, de dossier, un effacement ou une compaction, sans état à réinitialiser.
- La compaction est refusée pendant un run du même dossier (même défense que `fork`).
- **Hors lot** : `index_status` (indexation sémantique, non migrée). **Limite connue, à traiter
  ensuite** : le moteur Node envoie tout l'historique au fournisseur sans fenêtrage (Python
  tronquait via `max_tokens`) ; la jauge et la compaction sont donc la seule parade.

- [x] Tâche 33 — Logique pure `state/context.ts` : `estimateTokens`, table des fenêtres,
      `computeContext`, niveau de couleur, `shouldCompact`, libellé. Tests d'abord (RED).
      **Preuve** : `context-usage.test.mts` (11 tests), RED = module absent
      (`ERR_MODULE_NOT_FOUND`), puis GREEN ; `tsc` propre. Table des fenêtres identique à
      `_DEFAULT_CTX_LIMITS` (test d'égalité stricte, rien d'inventé). Un détail de parité
      trouvé en écrivant les tests : Python `len()` compte des caractères, JS `.length` des
      unités UTF-16 — un emoji pesait double ; `characters()` corrige et un test le fige.
- [x] Tâche 34 — Moteur : `core/compact.mts` + opération worker `compact` (connexion injectée par
      `main.cjs` comme pour `send`), sans outil, coupe au dernier message utilisateur, refus
      < 6 / pendant un run / réentrance, aucune écriture dans `memory.md`, échec du modèle →
      conversation inchangée. Tests worker contre un faux modèle HTTP (RED d'abord).
      **Preuve** : `worker-compact.test.mts` (12 tests, vrai `worker.mjs`, faux modèle HTTP qui
      enregistre les corps de requête), RED = 11/11 « Opération IPC inconnue », puis GREEN.
      Vérifié : résumé + fin de conversation écrits dans la branche (et l'événement porte
      exactement ce qui est sauvé) ; **le corps de la requête ne contient aucun `tools`**, un
      seul message `user`, texte utilisateur/IA seulement, coupé à 800 car. (800 passe, 801
      non) ; la fin gardée démarre au dernier message utilisateur, donc **aucun `tool`
      orphelin** et la sortie d'outil n'est jamais envoyée au résumeur ; refus sous 6 messages
      et pour un seul échange long (6 messages mais rien à résumer), modèle jamais appelé ;
      aucun `memory.md` ni dans le projet ni dans `OPENAGENT_HOME` ; échec HTTP 500 ou réponse
      vide → historique **identique** ; **un « Effacer l'historique » pendant le résumé n'est
      pas écrasé** par le résumé tardif (`Conversations.replaceIfUnchanged`, comparaison et
      écriture dans la même mise à jour atomique) ; deuxième compaction, `send` et `fork`
      refusés pendant qu'une compaction tient le dossier, libérés ensuite ; compaction refusée
      pendant un run ; une branche se compacte sans toucher `main`.
      `main.cjs` : `compact` autorisé et reçoit la connexion (clé) comme `send` via
      `needsConnection` — le nouveau `main-routing.test.mts` (3 tests) vérifie aussi que **toute
      opération appelée par `bridge.ts` est connue de `main.cjs`**, garde contre l'oubli qui
      aurait donné « Opération IPC inconnue » à l'exécution. La compaction répond tout de suite
      (`compactionId`) et rend son résultat par événement (`compacted` / `compact-failed`) : le
      délai IPC de `main.cjs` est de 30 s, un résumé peut durer bien plus.
      Deux erreurs de **test** de ma part, corrigées sans toucher au code : j'attendais mon
      message d'erreur alors que le fournisseur rejette lui-même une réponse vide (et aussi
      blanche) avec `Réponse vide du provider` — ma garde « aucun résumé » n'est donc atteignable
      que par un autre fournisseur, elle est testée directement ; et un seuil arbitraire (`>= 20`
      opérations) dans le test de routage, remplacé par la vérification que la lecture retrouve
      des opérations connues. `npm test` 217/217, `tsc` propre. **Limite** : la mutation du test
      de routage (retirer `compact` de la liste) sera faite quand `bridge.ts` l'appellera (T35).
- [x] Tâche 35 — Renderer : pont `compactConversation`, réducteur, `ChatProvider.compact()`,
      lecture des réglages de contexte, composant `ContextBar` entre `ChatView` et `InputBar`.
      **Preuve** (unitaire ; la preuve visuelle et interactive est la Tâche 37) :
      `chat-compaction.test.mts` (9 tests) + 2 tests de `bridge-connection.test.mts`, RED
      d'abord (8 échecs : `compactConversation` / `onSettingsChanged` absents, état de compaction
      absent), puis GREEN. Réducteur : `compacted` remplace la vue et annonce « Contexte compressé
      avec résumé IA. », `compact-failed` garde tous les messages et affiche la raison, un
      événement de fin d'une compaction qu'on n'attend plus (autre dossier, autre demande) est
      ignoré, changer de dossier oublie une compaction en cours, fork / changement de branche
      ignorés pendant la compaction. Pont : `compactConversation(folder, branchId)` ; **la
      jauge suit les réglages et le fournisseur sans câblage** — `saveGlobalSettings`,
      `saveProjectSettings`, `saveConnection` et `resetGlobalSettings` annoncent leur succès via
      `onSettingsChanged` (jamais après un échec, désabonnement testé). `ChatProvider` :
      réglages lus par dossier et à chaque annonce, jauge **dérivée** de `state.messages`
      (`useMemo`, jamais stockée) ; si l'événement de fin d'une compaction arrive avant que la
      réponse qui la nomme soit traitée, il est rejoué (sinon « Compression en cours… » resterait
      affiché pour toujours). `ContextBar` reprend la mise en page de `context_bar.py` (🧠, piste
      120 px, couleurs 70 / 90, bouton ⚡ au seuil, masquée si `show_context_bar` est faux) ; la
      saisie, `⑂` et le sélecteur de branche sont verrouillés pendant une compaction (la saisie
      n'est pas vidée : le texte tapé reste). `npm test` 228/228, `tsc` propre, build OK,
      `layout` / `permission` / `stop` / `sidebar` / `branches` PASS. **`chat`** : 2 exécutions
      sans verdict affiché juste après une reconstruction (Tâches 30 et 35), 0 sur 11 relances
      (dont 3 juste après reconstruction) — **inexpliqué, non reproduit**. Mutation du test de
      routage encore à faire (voir Tâche 34) : `bridge.ts` appelle maintenant `compact`.
- [x] Tâche 36 — Auto-compact en fin de tour (une tentative par tour).
      Décision pure `shouldAutoCompact` (réglage `auto_compact` **et** seuil ; le bouton manuel,
      lui, ne dépend pas du réglage) et compteur `completedTurns` du réducteur : incrémenté par
      `done` **seulement** (ni Stop ni erreur, comme `input_bar.py` qui ne juge la jauge qu'après
      un tour réussi), remis à 0 par un changement de dossier. `ChatProvider` : un effet lié à ce
      compteur — une tentative par tour terminé, jamais de boucle ; un refus « pas assez de
      messages » reste silencieux en mode automatique. Tests d'abord : RED (3 échecs : export
      absent + 2 tests du réducteur), puis `npm test` 231/231, `tsc` propre. **Non prouvé ici** :
      le déclenchement réel de bout en bout l'est en Tâche 37.
- [x] Tâche 37 — Preuve dans Electron réel (`context-visual.cjs`) : chiffres relus contre le
      disque, couleurs, masquage via le vrai dialogue de réglages, bouton au seuil, compaction
      réelle (disque relu : résumé + fin, `memory.md` absent), échec modèle → inchangé.
      **Preuve** (`npm run test:context`, 4/4 PASS, Electron 44.4.2, vrai `worker.mjs`, faux
      modèle HTTP qui distingue une requête de résumé — sans `tools`, un seul message « Résume
      cette conversation » — d'un tour normal) : le libellé affiché est **recalculé par le test
      depuis `conversations.json`** (jamais lu de l'UI) — 59 % · ~1,200 tokens, 78 % (jaune),
      93 % · ~1,900 (rouge), plafond `100% · ~4,000 tokens` et largeur 100 % ; abaisser le seuil à
      50 dans le **vrai dialogue de réglages** fait apparaître ⚡ tout de suite, sans redémarrage ;
      « Afficher la jauge » décoché la masque, recoché la rend ; `auto_compact` désactivé : un tour
      au-dessus du seuil ne demande aucun résumé ; **clic réel** sur ⚡ : « Compression en cours… »,
      bouton désactivé, le texte tapé pendant ce temps **reste dans la zone** et rien n'est
      envoyé, plus de `⑂` ; puis disque relu = `[résumé, dernier message utilisateur, sa
      réponse]` (la fin est identique octet pour octet), écran = disque, jauge recalculée,
      notice « Contexte compressé avec résumé IA. », requête de résumé **sans outil**, aucun
      `memory.md` ni dans le projet ni dans `OPENAGENT_HOME` ; modèle en 500 → « Erreur du
      provider (500). », **rien** perdu sur disque ni à l'écran, bouton de nouveau utilisable ;
      `auto_compact` activé : un tour terminé déclenche **exactement un** résumé sans clic, la fin
      est conservée avec sa réponse ; la jauge suit la branche affichée (59 % sur `main`, 20 % ·
      ~400 sur une branche de 2 messages, puis retour). Captures relues.
      **Défaut d'interface trouvé par la capture, corrigé test d'abord** : après l'échec d'une
      compaction le bandeau d'erreur restait **sous la ligne de flottaison** (le texte était dans
      le DOM, l'utilisateur ne voyait rien) — `ChatView` ne faisait défiler que sur les
      messages / flux / permission. Le test exige désormais que le bandeau soit dans la zone
      visible (RED : identifiant absent, puis GREEN après `state.error` ajouté aux dépendances du
      défilement). Cela valait déjà pour tout autre message d'erreur (envoi refusé, etc.).
      **Mutations** : `/ 3` au lieu de `/ 4` → échec à « label recomputed from conversations.json » ;
      compaction automatique neutralisée → échec à « automatic compaction » ; code restauré
      (`git diff` vide). Régressions : `chat` / `layout` / `permission` / `stop` / `sidebar` /
      `branches` / `settings-tabs` PASS, `npm test` 231/231. Non couvert ici : le fournisseur par
      défaut de la jauge est testé en unitaire seulement (le test fixe `max_tokens`).
      Constat sans lien avec le code : dans la capture les longues suites de `x` du jeu d'essai
      débordent horizontalement (aucune coupure possible dans un mot de 800 caractères) — à
      surveiller sur de vraies longues URLs.
- [x] Tâche 38 — Vérification finale sur l'app **packagée** (`final-e2e-lot5.cjs`) + suite
      complète, bilan ici, leçons.
      **Preuve** (`npm run test:final-e2e-lot5`, exe packagé lancé directement, Python absent du
      PATH, coffre chiffré réel, CDP) : un `chat_history.json` hérité est importé et la jauge suit
      le **fournisseur de la vraie connexion** (openrouter : `1% · ~1,200 tokens`, recalculé depuis
      le fichier) ; le vrai dialogue de réglages passe la jauge à 61 % et fait apparaître ⚡ sans
      redémarrage ; un clic réel compacte : résumé + dernière paire sur disque, écran = disque,
      **la clé du coffre est sur la requête de résumé (`Authorization: Bearer …`) — injectée par
      `main.cjs`, jamais par la page** —, aucun outil, aucun `memory.md` ; **arrêt réel puis
      relance** : la conversation compactée et la jauge reviennent exactement comme sauvées ;
      modèle en 500 → historique identique octet pour octet et bandeau d'erreur **dans la zone
      visible** ; `auto_compact` activé : un tour → exactement un résumé, sans clic, message et
      réponse conservés ; la clé n'est dans aucun JSON du dossier de données. Suite complète sur
      ce package : `npm test` 231/231, `tsc` propre, 14 tests Electron (dont `context`) +
      `test:package` + `test:bridge-real` PASS, `final-e2e` lots 1 à 5 PASS, `npm audit` 0
      vulnérabilité, aucun `openagent.exe` résiduel.
      **Erreur de test de ma part, corrigée** : j'avais demandé `max_tokens = 4096` alors que le
      curseur a un pas de 1000 à partir de 2000 — il enregistre 4000 (61 % au lieu de 59 %). L'app
      était cohérente ; le test passe maintenant par une valeur que la vraie commande peut produire.
      **Démarrage à froid** : cette fois la 1re exécution juste après le packaging a passé les
      preuves 1 à 3 (aucun survol souris dans ce test), sans rapport avec l'instabilité du lot 4.

      **Bilan du lot « jauge de contexte » : livré** pour son périmètre (Tâches 33-38) — jauge
      dérivée de la vue affichée, réglages suivis en direct, compaction manuelle et automatique,
      écarts de sécurité assumés (pas de `memory.md`, pas de brute-cut, pas d'outil, refus pendant
      un run, résumé jamais écrit sur une conversation modifiée entre-temps). Défaut d'interface
      trouvé au passage et corrigé : les erreurs restaient hors de vue. **Reste, à traiter** :
      le moteur Node envoie tout l'historique sans fenêtrage (la compaction est la seule parade,
      Python tronquait via `max_tokens`) ; `index_status` (indexation sémantique) ; les messages
      d'outils ne comptent pas dans la jauge (parité Python, sous-estimation). **La migration
      NiceGUI → Electron n'est pas terminée** : bibliothèque de prompts, édition / régénération de
      message, artifacts, palette de commandes, téléchargements, onboarding, suppression / renommage
      de branche, ainsi que les points listés à la fin du lot 3.

### Lot actif suivant — bibliothèque de prompts (2026-09-22)

Inventaire NiceGUI relevé le 2026-09-22 (`prompt_library.py`, `storage.py:134-192`,
`input_bar.py:599 et 724-734`, `command_palette.py:99`, `tests/test_artifacts.py:85-118`).
Rien n'existe côté Node.

Comportement NiceGUI à reproduire :
- Bouton `✦` dans la barre de saisie (entre le sélecteur de modèle et l'envoi), violet sur fond
  sombre ; il ouvre la fenêtre « Bibliothèque de prompts » (carte de 384 px, bouton ✕, champ
  « Filtrer… », liste de 320 px max avec défilement).
- Une ligne par prompt : icône (`📝` par défaut), nom, description. Le filtre est insensible à
  la casse et cherche dans le **nom et la description** (pas dans le gabarit).
- Cliquer une ligne ferme la fenêtre, **remplace** le contenu de la zone de saisie par le gabarit
  et lui rend le focus. `{filename}` est remplacé par le **nom du dossier actif** (dernier
  segment, séparateur final toléré), ou `projet` si le dossier est absent ou est une racine de
  lecteur.
- Taper `/` dans une zone de saisie **vide** ouvre la fenêtre.
- Échap et clic sur le fond ferment la fenêtre.
- Données : 10 prompts par défaut (`refactor`, `tests`, `explain`, `pr_desc`, `debug`,
  `optimize`, `security`, `review`, `document`, `translate`) ; `prompts.json` du dossier de
  données les remplace **en bloc** s'il est une liste d'objets ayant `id`, `name`, `template` ;
  JSON invalide, mauvaise forme ou fichier absent → les 10 par défaut. Il n'y a **aucun
  éditeur** dans l'app Python (le fichier se modifie à la main).

Écarts / décisions :
- **Le `/` qui ouvre la fenêtre n'est pas inséré dans la zone de saisie** (`preventDefault`) :
  côté NiceGUI le `keydown` ne l'empêche pas et un `/` parasite restait si on fermait la fenêtre.
- **Validation plus stricte** : `name`, `template`, `id` doivent être des chaînes, `icon` et
  `description` des chaînes si présents (Python ne validait que la présence des clés : un
  `name` numérique faisait planter le filtre). Toute entrée invalide → défauts, comme Python.
- **Le fichier est relu à chaque ouverture** de la fenêtre : une modification à la main est
  prise en compte sans redémarrer.
- **Gardé tel quel** : choisir un prompt remplace un brouillon déjà tapé (action explicite de
  l'utilisateur, comportement d'origine).
- **Hors lot** : l'entrée « 📋 Bibliothèque de prompts » de la palette de commandes (la palette
  n'est pas migrée) ; un éditeur de prompts (n'existe pas en Python, à proposer ensuite).

- [x] Tâche 39 — Moteur + pont : `core/prompts.mts` (défauts, lecture validée, repli), opération
      `list-prompts` (worker, liste autorisée de `main.cjs`), `listPrompts` dans `bridge.ts`.
      Tests d'abord (RED) ; les 10 défauts comparés à ceux de `storage.py` par un script
      ponctuel (rien d'inventé).
      **Preuve** : `prompts.test.mts` (9 tests, dont un aller-retour avec le vrai `worker.mjs`),
      RED = module absent (`ERR_MODULE_NOT_FOUND`), puis GREEN. **Les 10 défauts n'ont pas été
      retapés** : le littéral de `storage.py` a été lu par `ast` de Python et écrit par script
      dans `core/prompt-defaults.mts`, puis comparé champ par champ au JSON extrait (`IDENTICAL
      to Python DEFAULT_PROMPTS: 10 prompts, every field`). Vérifié : sans fichier → défauts ;
      fichier valide → il remplace les défauts **en bloc**, icône `📝` et description vide
      complétées ; liste vide `[]` → bibliothèque vide (valide, comme Python) ; 11 formes
      invalides (JSON cassé, pas une liste, chaînes dans la liste — le cas exact qui faisait
      planter le filtre NiceGUI —, `name` numérique, `description`/`icon` non-chaînes, entrée
      `null`, une seule mauvaise entrée qui invalide tout) → défauts, jamais d'exception ;
      fichier de 2 Mo ignoré ; relu à chaque appel (modification à la main vue sans
      redémarrage, retour aux défauts si supprimé) ; modifier ce que `list()` renvoie ne touche
      pas les défauts. Pont : `listPrompts()` → `{op:'list-prompts'}` ; **le test de routage a
      échoué comme prévu** tant que `main.cjs` ignorait l'opération (« opération appelée par le
      renderer mais refusée »), puis GREEN après l'ajout à la liste autorisée. `npm test`
      241/241, `tsc` propre.
- [x] Tâche 40 — Renderer : logique pure `state/prompts.ts` (`filterPrompts`, `folderLabel`,
      `applyTemplate`), composant `PromptPicker` (fenêtre, ✦, `/`), Échap / ✕ / fond.
      **Preuve** (unitaire ; interaction réelle = Tâche 41) : `prompt-logic.test.mts` (8 tests),
      RED = module absent, puis GREEN. Filtre : insensible à la casse, **nom et description
      seulement** (un mot présent seulement dans le gabarit ne correspond pas), requête non
      rognée comme en Python ; `folderLabel` : dernier segment, séparateur final toléré, racine de
      lecteur / vide / `/` → `projet` ; `applyTemplate` : toutes les occurrences, et un nom de
      dossier contenant `$&`, `$1` ou `` $` `` est inséré **littéralement** (`split/join`, pas
      `replace`). Une erreur de **jeu d'essai** de ma part (mon test croyait qu'aucune
      description ne contenait « tests ») corrigée sans toucher au code. Interface :
      `PromptPicker` (carte de 384 px, ✕, « Filtrer… », liste de 320 px défilante, icône / nom /
      description, message si rien ne correspond), bouton ✦ dans la barre de saisie après le
      sélecteur de modèle, `/` dans une zone vide ouvre la fenêtre **sans insérer le `/`**
      (Shift accepté : sur AZERTY `/` est Maj+`:`), le prompt choisi remplace la saisie, redonne le
      focus et place le curseur à la fin. `Modal` reçoit `dismissOnBackdrop` (faux par défaut :
      les autres fenêtres ne changent pas ; l'appui doit commencer **sur** le fond, une sélection
      de texte qui déborde ne ferme pas). `npm test` 249/249, `tsc` propre, build OK ; `chat` /
      `layout` / `permission` / `stop` / `model` / `settings` PASS (ils passent par `Modal` et
      `InputBar`).
- [x] Tâche 41 — Preuve dans Electron réel (`prompts-visual.cjs`) : clic réel sur ✦, filtre,
      choix → zone de saisie remplie avec le nom du dossier, `/` sans caractère parasite, fermeture
      par Échap / ✕ / fond, `prompts.json` personnalisé pris en compte à chaud, fichier corrompu →
      défauts.
      **Preuve** (`npm run test:prompts`, 4/4 PASS, Electron 44.4.2, vrai `worker.mjs`) : le
      bouton ✦ (infobulle « Bibliothèque de prompts ») ouvre la fenêtre, les **10 défauts dans
      l'ordre**, première ligne 🔧 / Refactoriser / sa description, focus dans « Filtrer… » ;
      filtre `test` → `tests`, `PERFORMANCES` → `optimize` (casse ignorée, description), `pytest`
      (présent seulement dans un gabarit) → rien + « Aucun prompt ne correspond. » ; choisir
      `review` → zone de saisie = le gabarit avec **`mon-projet`** (nom du dossier actif), focus
      rendu, curseur en fin ; un **brouillon est remplacé** (comportement d'origine) et un gabarit
      qui finit ouvert (`debug`) laisse le curseur à la fin ; **touche `/` réelle** (`keyDown` +
      `char` par le clavier de Chromium) dans une zone vide → fenêtre ouverte, **zone et filtre
      vides (pas de `/` parasite)** ; Échap ferme et redonne le focus ; dans une zone non vide
      `/` s'écrit normalement (`chemin/`), pas de fenêtre ; ✕ ferme, un clic **dans** la carte
      ne ferme pas, un appui sur le **fond** (souris réelle) ferme ; `prompts.json` écrit à la
      main pendant que l'app tourne : 2 prompts personnalisés vus tout de suite (icône `📝` par
      défaut, chaque `{filename}` remplacé), fichier corrompu → 10 défauts, `["not","a","dict"]`
      (la forme qui faisait planter le filtre NiceGUI) → 10 défauts, `[]` → « Aucun prompt
      disponible. », fichier supprimé → défauts. Captures relues. **Mutations** : retirer le
      `preventDefault` du `/` → échec à « nor in the filter » (le caractère atterrissait dans le
      champ de filtre) ; retirer `dismissOnBackdrop` → échec à « the backdrop closes » ; code
      restauré (`git diff` vide). 3 relances PASS ; `chat` / `layout` / `permission` / `stop` /
      `sidebar` / `branches` / `context` / `settings` / `settings-tabs` / `model` PASS, `npm test`
      249/249. Observation sans lien avec le lot : les barres de défilement (liste, chat) restent
      claires sur le thème sombre.
- [x] Tâche 42 — Vérification finale sur l'app **packagée** (`final-e2e-lot6.cjs`) + suite
      complète, bilan ici, leçons.
      **Preuve** (`npm run test:final-e2e-lot6`, exe packagé lancé directement juste après le
      packaging — exécution à froid —, Python absent du PATH, coffre chiffré réel, CDP avec
      **clavier et souris réels** `Input.dispatchKeyEvent` / `dispatchMouseEvent`) : ✦ ouvre la
      bibliothèque servie par le **worker packagé**, les 10 défauts dans l'ordre ; filtre `SÉCURITÉ`
      (casse et accent ignorés) → `security` ; le choisir remplit la zone avec `mon-projet` à la
      place de `{filename}` ; **Entrée l'envoie et le modèle reçoit exactement ce texte** (avec la
      clé du coffre sur la requête), rien d'ajouté ni de perdu ; touche `/` réelle dans une zone
      vide → fenêtre ouverte, zone et filtre vides, Échap ferme et rend le focus, dans une zone
      non vide `/` s'écrit (`abc/`) ; clic dans la carte ne ferme pas, clic sur le fond ferme ;
      `prompts.json` écrit à la main pendant que l'app tourne : vu tout de suite (icône `📝`
      par défaut), puis **encore servi après un arrêt et une relance réels** ; fichier de forme
      invalide → 10 défauts, la fenêtre continue de marcher. Suite complète sur ce package :
      `npm test` 249/249, `tsc` propre, 16 tests Electron (dont `prompts`) + `test:package` +
      `test:bridge-real` PASS, `final-e2e` lots 1 à 6 PASS, `npm audit` 0 vulnérabilité, aucun
      `openagent.exe` résiduel.

      **Bilan du lot « bibliothèque de prompts » : livré** pour son périmètre (Tâches 39-42) — les
      10 défauts **copiés mécaniquement** du code Python (identiques champ par champ),
      `prompts.json` validé plus strictement et relu à chaud, bouton ✦, `/`, filtre, fenêtre.
      Écarts assumés : pas de `/` parasite dans la zone de saisie, validation des types (une
      `name` numérique plantait le filtre NiceGUI), fichier de plus de 1 Mo ignoré, message
      « Aucun prompt … » quand rien ne s'affiche. **Reste, à traiter** : l'entrée « 📋
      Bibliothèque de prompts » de la palette de commandes (palette non migrée) ; un **éditeur**
      de prompts (n'existe pas en Python : le fichier se modifie à la main) ; les barres de
      défilement restent claires sur le thème sombre (liste, chat). **La migration NiceGUI →
      Electron n'est pas terminée** : édition / régénération de message, artifacts, palette de
      commandes, téléchargements, onboarding, suppression / renommage de branche, fenêtrage de
      l'historique, ainsi que les points listés à la fin du lot 3.

### Lot actif suivant — palette de commandes (2026-09-23)

Inventaire NiceGUI relevé le 2026-09-23 (`command_palette.py` en entier, `main.py:328`,
`input_bar.py:712`, `tests/test_artifacts.py`). Rien n'existe côté Electron.

Comportement NiceGUI à reproduire :
- **Ctrl+K** ouvre la palette **où que soit le focus, zone de saisie comprise** (le code Python
  le précise : sans `ignore=[]` le raccourci ne marchait jamais pendant l'usage normal).
  À l'ouverture la recherche est vidée et toutes les commandes sont réaffichées.
- Fenêtre de 480 px : champ « Rechercher une commande… » avec focus, puis une ligne par commande
  (libellé, description en dessous). Filtre insensible à la casse sur le **libellé ou la
  description**, **8 résultats au plus** ; rien → « Aucune commande trouvée. ».
- Cliquer une commande ferme la palette puis l'exécute.
- Les 8 commandes : 📂 Ouvrir un dossier · 🔄 Changer de modèle · 🗑️ Vider l'historique ·
  ⚙️ Paramètres · 🧠 Voir la mémoire projet · 📋 Bibliothèque de prompts · ⬇ Exporter la
  conversation · ⚡ Compacter le contexte.
- « Vider l'historique » : sans dossier actif → avertissement « Aucun dossier actif. » ; sinon
  confirmation « Confirmer l'effacement » / « Tous les messages de « <dossier> » seront
  effacés. » (Effacer / Annuler), puis « Historique effacé. ». « Voir la mémoire projet » : sans
  dossier → même avertissement ; sinon fenêtre « 🧠 Mémoire projet » (600 px, contenu rendu en
  Markdown, « Aucune mémoire enregistrée pour ce projet. » si vide, bouton Fermer).
- Le pied de la barre de saisie annonce « … · Ctrl+K → commandes ».

Écarts / décisions :
- **« ⬇ Exporter la conversation » n'est pas dans cette palette** : l'export n'existe pas encore en
  Electron (ni le menu ⬇ de la barre du haut ni les 3 formats). Convention du projet, écrite dans
  le code Python lui-même : ne jamais exposer une entrée qui ne ferait rien. Elle arrivera avec le
  lot « export », avec « Depuis : <branche> ».
- **Navigation au clavier ajoutée** (↑ ↓ pour choisir, Entrée pour exécuter, la première ligne est
  choisie d'office) : l'original n'obéit qu'à la souris, mais une palette sans clavier ne sert à
  rien quand on l'ouvre au clavier. Ajout, pas écart.
- **Le worker refuse `clear-history` pendant un run ou une compaction du dossier** (même défense que
  `fork`) : c'était une limite connue depuis le lot 1, la palette l'exposerait en un raccourci.
  Vaut aussi pour l'onglet Danger des réglages.
- **Mémoire projet en lecture seule, plafonnée à 200 Ko** (on garde la **fin** : les faits récents
  sont ajoutés en bas, et le moteur n'injecte lui aussi que la fin), avec la mention « début
  omis ». Lecture refusée si `memory.md` est un lien symbolique. Rendu Markdown sans HTML brut.
- **Avertissements et succès en « toasts » d'application** (jaune / vert / rouge), indépendants du
  chat : « Historique effacé. » doit rester visible alors que l'effacement remonte le chat.
- Ctrl+K rouvre et remet à zéro une palette déjà ouverte (comme l'original) ; Échap la ferme.
- **Hors lot** : l'export ; un éditeur / une écriture de la mémoire projet (Python ne fait que lire
  ici).

- [x] Tâche 43 — Moteur + pont : `core/project-memory.mts` (lecture seule, plafond, refus lien
      symbolique), opération `read-project-memory`, garde de `clear-history` pendant un run / une
      compaction, `readProjectMemory` dans `bridge.ts`. Tests d'abord (RED).
      **Preuve** : `project-memory.test.mts` (10 tests, 0 ignoré), RED = module absent, puis —
      module présent mais worker inchangé — les 3 tests du worker échouaient bien (opération
      inconnue, pas de garde), puis GREEN. Vérifié : pas de `memory.md` (ni de `.openagent`) →
      mémoire vide sans erreur ; contenu rendu tel quel ; mémoire de 360 Ko → **la fin** est gardée
      (200 000 caractères, le dernier fait est présent) avec `truncated: true` ; fichier de 7 Mo
      **non lu en entier** (queue de 1 Mo) ; `memory.md` qui est un dossier → refusé ; `.openagent`
      redirigé par une jonction → refusé ; chemin relatif / dossier absent → refusé. **Garde
      `clear-history`** : refusé tant qu'un run tient le dossier (rien n'est effacé), accepté
      après l'arrêt du run ; refusé pendant une compaction, accepté une fois le résumé sauvé
      (`removed_messages: 3`). Pont : `readProjectMemory(folder)` ; **le test de routage a échoué
      comme prévu** avant l'ajout à la liste autorisée de `main.cjs`. `npm test` 260/260,
      `tsc` propre.
      **Effet de bord voulu** : le test de la Tâche 34 (« un résumé tardif n'écrase pas une
      conversation modifiée ») simulait l'écrivain concurrent avec `clear-history`, désormais
      refusé pendant une compaction — c'est le but de la garde. Il utilise `save-messages` :
      la comparaison à l'écriture est toujours prouvée, contre n'importe quel écrivain.
      **Honnêteté sur un test retiré** : « `memory.md` est un lien symbolique » s'ignorait
      (créer un lien de fichier demande un privilège que la machine n'accorde pas) — un test qui
      s'ignore ne prouve rien, je l'ai supprimé ; la même branche (`!isFile()`) est prouvée par le
      cas du dossier, le lien lui-même **n'est pas exercé**.
- [x] Tâche 44 — Logique pure `state/commands.ts` : la liste des commandes, `matchCommands`
      (libellé ou description, 8 au plus), déplacement de la sélection. Tests d'abord (RED).
      **Preuve** : `command-logic.test.mts` (9 tests), RED = module absent, puis GREEN, `tsc`
      propre. Les libellés, descriptions et l'ordre des 7 commandes ont été **comparés par script
      au fichier `command_palette.py`** (regex sur `_COMMANDS`) : identiques, l'export mis à part.
      Vérifié : filtre sur libellé **ou** description, casse ignorée (`DOSSIER` → « Ouvrir un
      dossier » par son libellé et « Vider l'historique » par sa description), 8 résultats au plus
      (jeu de 12 → les 8 premiers dans l'ordre), rien → liste vide ; sélection au clavier avec
      rebouclage aux deux bouts et « aucune » sans résultat ; raccourci Ctrl+K / Cmd+K, casse
      ignorée (verrouillage majuscule), mais pas `K` seul, ni Ctrl+Maj+K, ni Ctrl+Alt (AltGr).
- [x] Tâche 45 — Socle d'interface : toasts d'application, registre d'actions (ouvrir un dossier,
      le sélecteur de modèle, la bibliothèque de prompts s'y déclarent depuis leurs composants).
      **Preuve** (unitaire ; l'effet visible est prouvé avec la palette, Tâche 47) :
      `ui-plumbing.test.mts` (7 tests), RED = module absent, puis GREEN. Registre : une action
      enregistrée s'exécute et `run()` dit qu'elle l'a été ; une action que personne n'a
      enregistrée est **signalée** (`false`), jamais ignorée ; se désinscrire la retire ; **la
      dernière inscription gagne et la désinscription d'une ancienne ne retire pas la nouvelle**
      (un composant qui se remonte s'inscrit avant que le nettoyage précédent ne passe) ; une
      action qui lève une erreur ne casse pas le registre. Toasts : empilés, les 3 derniers
      seulement, retrait par identifiant. React : `ActionRegistryProvider` / `useRegisterAction`
      (le gestionnaire est lu par référence : toujours le dernier, sans se réinscrire à chaque
      rendu) et `ToastProvider` (vert / jaune / rouge, disparaît seul après 3,5 s, **au niveau
      de l'application** pour survivre au chat remonté par « Vider l'historique »). Déclarations :
      `Sidebar` (`open-folder`), `ModelButton` (`switch-model`), `InputBar` (`open-prompts`) ;
      pied de la barre de saisie « … · Ctrl+K → commandes ». `npm test` 276/276, `tsc` propre,
      build OK, `chat` / `layout` / `sidebar` / `model` / `prompts` / `branches` / `context` PASS.
- [x] Tâche 46 — Composant `CommandPalette` (Ctrl+K partout, clavier, clic), fenêtres « mémoire
      projet » et « confirmer l'effacement », pied de la barre de saisie.
      `CommandPalette` (dans le `ChatProvider` : elle lit l'état du chat) : Ctrl+K en **phase de
      capture sur la fenêtre**, donc quel que soit le focus, zone de saisie comprise ; rouvrir
      remet la recherche à zéro et redonne le focus ; carte de 480 px (fond cliquable, Échap),
      champ « Rechercher une commande… », lignes libellé / description, « Aucune commande
      trouvée. », ↑ ↓ Entrée. Les 7 commandes : trois passent par le registre (`open-folder`,
      `switch-model`, `open-prompts`), `open-settings` par le parent, `clear-history` →
      confirmation (« Confirmer l'effacement » / « Tous les messages de « <dossier> » seront
      effacés. » / Effacer / Annuler, toast **avant** le remontage du chat), `show-memory` → fenêtre
      « 🧠 Mémoire projet » (Markdown, « Aucune mémoire enregistrée pour ce projet. », mention
      « début omis » si plafonnée, Fermer), `compact` → `compact()`. Sans dossier actif :
      « Aucun dossier actif. » (jaune) ; pour `compact`, « Pas assez de messages à compresser. ».
      `tsc` propre, build OK, `npm test` 276/276 ; `chat` / `layout` / `permission` / `stop` /
      `sidebar` / `model` / `prompts` / `settings` PASS. **Non prouvé ici** : les effets réels de
      chaque commande le seront en Tâche 47.
- [x] Tâche 47 — Preuve dans Electron réel (`palette-visual.cjs`) : vrai Ctrl+K depuis la zone de
      saisie, filtre, clavier, chacune des 7 commandes exécutée pour de bon (effets relus sur disque
      ou à l'écran), refus sans dossier, effacement confirmé / annulé.
      **Preuve** (`npm run test:palette`, 4/4 PASS, Electron 44.4.2, vrai `worker.mjs`, faux
      modèle) : **Ctrl+K réel** (`sendInputEvent` avec modificateur) **depuis la zone de saisie** →
      palette ouverte, le `k` n'est pas tapé dans la zone, focus dans « Rechercher une
      commande… », les 7 commandes dans l'ordre ; filtre `DOSSIER` → `open-folder` (libellé) et
      `clear-history` (description), `zzzz` → « Aucune commande trouvée. » ; ↓↓ → 3e ligne, ↑↑↑ →
      rebouclage sur la dernière ; Ctrl+K à nouveau remet la recherche à zéro ; Échap ferme ;
      **Ctrl+Maj+K n'ouvre pas** ; clic dans la carte la garde, clic sur le fond (souris réelle)
      la ferme. **Sans dossier** : toasts jaunes « Aucun dossier actif. » (mémoire) et « Pas assez
      de messages à compresser. » (compacter), aucune fenêtre de mémoire ni de confirmation.
      **Les 7 commandes pour de bon** : Ouvrir un dossier → `alpha` actif (`▸ alpha`) ; Changer de
      modèle → le sélecteur s'ouvre ; Bibliothèque de prompts → la fenêtre s'ouvre ; Paramètres
      → tapé au clavier puis **Entrée** sur l'unique ligne → les réglages s'ouvrent ; Mémoire projet
      → `memory.md` rendu en Markdown (`pnpm` réellement en gras) ; sur un dossier sans mémoire →
      « Aucune mémoire enregistrée pour ce projet. » ; Compacter → **disque relu** : résumé + dernière
      paire identique, une requête de résumé au modèle ; Vider l'historique → confirmation qui nomme
      le dossier, **Annuler ne supprime rien** (disque et écran), **Effacer** → toast vert
      « Historique effacé. » (visible malgré le remontage du chat), disque vide, écran vide ;
      **effacement refusé pendant un run** (toast rouge « Un message est en cours… », disque
      inchangé). Captures relues.
      **Écart d'affichage trouvé par le test, corrigé test d'abord** : le marqueur daté
      `<!-- 2026-09-23 10:00 -->` de `memory.md` s'affichait en texte brut (le rendu Markdown
      échappe le HTML, alors que celui de NiceGUI, un navigateur, le cachait). `displayMemory`
      retire les commentaires **fermés** (un commentaire non fermé reste du texte, rien n'est
      avalé) et l'état « vide » est jugé après ce retrait (3 tests, RED = export absent).
      **Mutations** : Ctrl+K ignoré quand la cible est une zone de texte → échec à « Ctrl+K from the
      input box » ; garde `clear-history` retirée du worker → échec à « refused while a run is in
      flight » ; code restauré. 3 relances PASS ; les 15 autres tests Electron PASS, `npm test`
      279/279.
      **Instabilité du test `branches`** : il a échoué une fois dans une série (message coupé), 0
      échec sur 13 relances ensuite, **cause non établie**. L'étape qui dépend de la vraie souris
      (survol, un seul `mouseMove`) est la seule candidate connue (voir lot 4) : elle renvoie
      maintenant le déplacement jusqu'à ce que `⑂` apparaisse — durcissement, **pas une cause
      prouvée**.
- [x] Tâche 48 — Vérification finale sur l'app **packagée** (`final-e2e-lot7.cjs`) + suite
      complète, bilan ici, leçons.
      **Preuve** (`npm run test:final-e2e-lot7`, exe packagé lancé directement juste après le
      packaging — exécution à froid, réussie —, Python absent du PATH, coffre chiffré réel, CDP
      avec **clavier réel** `Input.dispatchKeyEvent`) : **Ctrl+K depuis la zone de saisie** avant
      tout dossier → palette ouverte, pas de `k` tapé, les 7 commandes dans l'ordre ; la saisie
      `mémoire` puis **Entrée réelle** lance la commande, refusée sans dossier (toast jaune) ;
      « Changer de modèle » ouvre le vrai sélecteur (le modèle est enregistré dans le coffre
      chiffré) et l'historique hérité (3 échanges) est importé ; « Voir la mémoire projet » : le
      worker **packagé** sert `memory.md`, rendu en gras, marqueur daté caché ; « Paramètres » et
      « Bibliothèque de prompts » ouvrent leurs fenêtres ; **« Compacter le contexte » : résumé +
      dernière paire sur disque, la clé du coffre est sur la requête (`Authorization`), aucun
      outil** ; **« Vider l'historique » pendant un tour : refusé** (toast rouge), disque inchangé ;
      Annuler ne supprime rien, Effacer vide le disque et l'écran (toast vert) ; **arrêt et relance
      réels** : l'historique reste vide et Ctrl+K rouvre la palette ; la clé n'est dans aucun JSON
      du dossier de données ni dans la conversation. Suite complète sur ce package : `npm test`
      279/279, `tsc` propre, 17 tests Electron (dont `palette`) + `test:package` +
      `test:bridge-real` PASS, `final-e2e` lots 1 à 7 PASS, `npm audit` 0 vulnérabilité, aucun
      `openagent.exe` résiduel.
      Deux lignes de bruit sans valeur que j'avais laissées dans le brouillon du script (un
      `querySelector` sans effet, un clic sur un sélecteur inventé) ont été retirées **avant** la
      première exécution.

      **Bilan du lot « palette de commandes » : livré** pour son périmètre (Tâches 43-48) — Ctrl+K
      partout, filtre, clavier (ajout), 7 commandes exécutées pour de vrai, toasts d'application,
      registre d'actions, lecture seule de la mémoire projet. Écarts assumés : pas d'entrée
      « Exporter » tant que l'export n'existe pas, navigation au clavier ajoutée, `clear-history`
      refusé pendant un run ou une compaction (limite connue depuis le lot 1 **levée**, aussi pour
      l'onglet Danger), mémoire plafonnée à 200 Ko en gardant la fin, commentaires HTML datés
      cachés comme le faisait le rendu NiceGUI. **Reste, à traiter** : l'**export** de la
      conversation (menu ⬇ et palette, 3 formats, « Depuis : branche ») ; édition / régénération
      de message ; artifacts ; téléchargements ; onboarding ; suppression / renommage de branche ;
      fenêtrage de l'historique ; un lien symbolique de `memory.md` **n'est pas exercé** (la
      machine n'accorde pas le privilège, la même branche est prouvée par un dossier) ; test
      `branches` : une instabilité isolée, cause non établie (voir Tâche 47). **La migration
      NiceGUI → Electron n'est pas terminée.**

### Lot actif suivant — export de conversation (2026-09-23)

Inventaire NiceGUI relevé le 2026-09-23 (`exporter.py` en entier, `main.py:164-176,296-308`,
`gui_callback.py:11-52`, `tests/test_artifacts.py:122-213`). Côté Electron, `TopBar.tsx` a déjà un
bouton ⬇ **désactivé** avec le commentaire « hors scope de ce lot » : c'est cette tâche.
`CommandPalette` n'a pas non plus l'entrée « ⬇ Exporter la conversation » (retirée explicitement au
lot précédent avec la même justification).

Comportement NiceGUI à reproduire :
- Menu ⬇ de la barre du haut : « Depuis : <branche> » (muet), puis Markdown (.md) / HTML (.html) /
  JSON (.json). Palette de commandes : même action, choix du format via une seconde fenêtre.
- Écrit `<dossier>/conversation_AAAAMMJJ_HHMMSS.<ext>` puis **ouvre le fichier** avec l'application
  associée du système ; notifie « Exporté : <nom> » (positif) ou « Échec de l'export : <erreur> »
  (négatif).
- **Markdown** : en-tête (date, dossier, modèle/fournisseur), puis par message : `## 👤 Utilisateur`,
  `## 🤖 Assistant`, ou un bloc `> **[TAG]** \`nom_outil\` —` où **chaque ligne** du contenu porte le
  préfixe `> ` (une ligne blanche ferme sinon la citation Markdown avant la fin du bloc — bug déjà
  corrigé et couvert par un test Python).
- **HTML** : page autonome avec coloration syntaxique (highlight.js CDN), bulles utilisateur/IA/outil ;
  le contenu IA est découpé en segments code/hors-code **avant** tout échappement, chaque segment
  échappé **une seule fois** (double-échappement déjà corrigé et couvert par un test Python).
- **JSON** : liste de `{role, content, tool_name, tool_tag, tool_detail}`.
- Étiquette d'outil (`tool_tag`, `TAG` affiché) : `run_command`→run, les outils d'écriture→write, les
  outils de lecture→read, `internet_search`/`fetch_url`→search, tout le reste→read par défaut
  (`_TOOL_TAGS` de `gui_callback.py`).

Écarts / décisions :
- **Correspondance directe avec les badges déjà affichés** (`ToolMessage.tsx` :
  `write`→WRITE, `shell`→RUN, `read`→READ, `network`→SEARCH) : l'étiquette exportée est donc la
  **catégorie réelle de l'outil** (`AgentTool.category`), jamais une seconde table figée qui
  pourrait diverger — leçon déjà tirée sur ce projet (parité entre deux sources de vérité).
- **Le nom et la catégorie d'un outil sont retrouvés depuis la conversation persistée elle-même**
  (corrélation `tool_call_id` → `tool_calls[].function.name` du message assistant précédent), pas
  depuis les événements `tool-start` de la session en cours : contrairement à Python (qui stocke
  `tool_name`/`tool_tag` sur chaque `ChatMessage` persisté), le format Node ne les duplique pas. Une
  conversation rechargée depuis le disque doit s'exporter aussi fidèlement qu'une conversation tout
  juste produite. Fait **côté moteur** (le worker connaît déjà la vraie catégorie de chaque outil
  enregistré) — factorisation de la construction de cette table, déjà dupliquée par `runSend`.
- **Le fichier n'est écrit qu'après confirmation implicite du clic** (comme Python) ; **l'ouverture
  automatique du fichier fonctionne sur toutes les plateformes** (`shell.openPath`), pas seulement
  Windows (`os.startfile` de Python est Windows uniquement) — modernisation assumée.
- **Ouvrir le fichier exporté est un privilège du processus principal** (`shell` n'existe pas dans un
  `worker_threads.Worker`), et strictement borné : `main.cjs` ne construit le chemin ouvert que depuis
  un dossier + un nom de fichier correspondant **exactement** au patron `conversation_AAAAMMJJ_HHMMSS.
  (md|html|json)` qu'il génère lui-même côté moteur — jamais un chemin opaque fourni tel quel par le
  renderer, même si celui-ci n'est normalement pas compromettable (défense en profondeur, cohérent
  avec la discipline déjà appliquée aux arguments git/shell).
- **Aucune clé n'est nécessaire** : contrairement à `send`/`compact`, l'export n'appelle pas le
  modèle. Le provider/modèle affichés dans l'en-tête viennent de l'instantané déjà **expurgé**
  (`connection-snapshot`, sans clé) que le renderer lit déjà pour le bouton de modèle — pas d'ajout
  à `CONNECTION_OPS`.
- **Hors lot** : le bouton 📥 Téléchargements (reste un bouton désactivé, fonctionnalité distincte) ;
  un sélecteur de dossier de destination (Python écrit toujours dans le dossier actif, on garde ce
  comportement).

- [x] Tâche 49 — Moteur : `core/export.mts` (fonctions pures `buildMarkdown`/`buildHtml`/`buildJson`
      à partir de messages + table de catégories, sans I/O — testables sans fichier), extraction
      partagée de la construction de la table de catégories d'outils (déjà dupliquée dans `runSend`),
      écriture du fichier dans le dossier (validation racine absolue/réelle, nom de fichier généré,
      jamais fourni par l'appelant). Opération worker `export-conversation` (folder, branchId, format,
      provider, model) → `{filename}`. Tests d'abord (RED), y compris les deux régressions déjà
      couvertes côté Python (citation multi-lignes, double-échappement).
      **Preuve** : `export.test.mts` (13 tests purs), RED = module absent, puis GREEN — **et les
      deux régressions Python ont été vérifiées octet pour octet contre le vrai `exporter.py`**
      (script Python exécuté, sortie comparée à la sortie JS : `MATCH_MARKDOWN: true`,
      `MATCH_HTML: true`), pas seulement contre mes propres suppositions de test. Le premier
      brouillon de `runSend`/`buildToolCategoryMap` avait un bogue réel trouvé avant tout test :
      la factorisation ne renvoyait que la table de catégories, alors que `runAgent` a besoin du
      tableau `tools` complet — corrigé en factorisant `registerTools(folder)` (outils + réglages
      effectifs), utilisé par `runSend` **et** par l'export, prouvé par la suite complète repassée
      au vert (292/292) juste après.
      **Écart de discipline assumé** : contrairement aux lots précédents, l'opération worker
      `export-conversation` a été codée **avant** ses propres tests (`worker-export.test.mts`),
      faute d'avoir anticipé la correction du bogue `tools`/catégories en cours de route — les 6
      tests sont donc passés du premier coup, sans preuve RED. Compensé par **3 mutations** :
      catégorie ignorée (toujours `read`) → 2 échecs corrects ; `branchId` ignoré (toujours
      `main`) → l'échec attendu sur l'export de branche ; garde de format retirée → l'échec
      attendu sur le refus de format invalide. Code restauré (`git diff` vide, contenu identique).
      Vérifié en plus : le fichier est écrit **à la racine du projet**, jamais dans `.openagent` ;
      une conversation **jamais rejouée en direct dans ce worker** (seulement `save-messages`)
      s'exporte aussi fidèlement — preuve que la résolution nom/catégorie d'outil ne dépend pas
      des événements `tool-start` d'une session en cours ; une branche s'exporte indépendamment
      de `main`. `npm test` 298/298, `tsc` propre.
- [x] Tâche 50 — `main.cjs` : opération `open-export` traitée directement (comme `open-folder`),
      validation stricte du nom de fichier par motif, `shell.openPath`. Pont `bridge.ts` :
      `exportConversation` (écrit puis ouvre, gère l'échec de chacune des deux étapes séparément).
      **Preuve** : 3 tests RED (`exportConversation`/`openExportedFile` absents,
      `main.isExportFilename` absent), puis GREEN. `isExportFilename` extraite en fonction pure
      exportée et testée directement (motif exact, traversée de chemin `../../etc/passwd` refusée,
      extension incorrecte, nombre de chiffres incorrect, texte après l'extension refusé) — le
      module `main.cjs` ne peut pas être piloté hors d'une vraie fenêtre Electron (`mainWindow`
      reste `undefined` hors application réelle), donc `shell.openPath` lui-même n'est pas exercé
      ici : ce sera la Tâche 52, comme pour `open-folder` dans les lots précédents. `open-export`
      traité **avant** la liste autorisée (même emplacement que `open-folder`/`connection-snapshot`),
      `export-conversation` ajouté à `allowed` pour atteindre le worker. Pont : deux fonctions
      séparées (`exportConversation` écrit, `openExportedFile` ouvre) — pas fusionnées, pour que le
      composant de la Tâche 51 distingue un échec d'écriture (négatif, rien créé) d'un échec
      d'ouverture (le fichier existe quand même). `npm test` 301/301, `tsc` propre.
- [x] Tâche 51 — Interface : menu ⬇ de `TopBar` (« Depuis : <branche> », 3 formats), entrée
      « ⬇ Exporter la conversation » réintégrée à `CommandPalette` (fenêtre de choix de format),
      toasts succès/échec.
      **Constat de structure avant d'écrire du code** : `TopBar` est un **frère**, pas un
      descendant, de `ChatProvider` dans `App.tsx` — `useChat()` y est donc inatteignable. Faire
      passer `TopBar` (et `SettingsDialog`, ouvert pendant le clic « Effacer » de l'onglet Danger)
      sous `ChatProvider` aurait fait remonter `SettingsDialog` **au milieu de son propre clic**
      dès que `chatEpoch` change (l'effacement bascule justement `chatEpoch`), cassant l'affichage
      déjà testé du statut « Historique effacé (4 message(s)). » dans le panneau resté ouvert
      (`settings-folder-danger-visual.cjs`). Choix retenu : **`ChatProvider` remonte
      `{id, label}` de la branche active à `App` via une prop `onBranchChange`** (même idiome que
      `onActivated`/`onHistoryCleared` déjà existants), `App` la redescend en prop à `TopBar` —
      aucune restructuration de l'arbre, aucun risque sur le comportement déjà prouvé.
      `state/branches.ts::currentBranchLabel` extrait (même règle « 🌿 Main » que
      `BranchSelector`, un seul endroit). `state/export.ts::performExport` teste par
      **dépendances injectées** (`getConnection`/`exportConversation`/`openExportedFile` en
      paramètre, pas importées en dur) — écrit, ouvre, notifie « Exporté : <nom> » ; **écart
      assumé et testé** : contrairement à `os.startfile` en Python (jamais protégé — un fichier
      que l'OS refuse d'ouvrir y avalait silencieusement le message de succès), un échec
      d'ouverture ici **ne défait pas** le succès de l'écriture (5 tests RED d'abord, 1 corrigé
      — mon propre test oubliait de vérifier les bons appels). `ExportMenu.tsx` (menu ancré dans
      `TopBar`, fond cliquable) et une fenêtre `ExportDialog` dans `CommandPalette` (entrée
      `export` réintégrée dans `state/commands.ts`, à la place exacte de `_COMMANDS`) partagent
      la même logique `performExport`. **Régression trouvée et corrigée** : `palette-visual.cjs`
      (lot précédent) avait la liste figée des 7 commandes et un compte `7` en dur — mis à jour à
      8 avec `export` à sa place, revérifié PASS (2/2). `npm test` 308/308, `tsc` propre, build
      OK ; `chat` / `layout` / `permission` / `stop` / `sidebar` / `branches` / `context` /
      `prompts` / `settings` / `settings-tabs` / `settings-folder` / `model` PASS.
- [x] Tâche 52 — Preuve dans Electron réel (`export-visual.cjs`) : export réel des 3 formats depuis le
      menu ⬇ **et** depuis la palette, fichier relu sur disque (contenu exact, citation multi-lignes,
      pas de double-échappement), ouverture du fichier vérifiable, échec (dossier retiré entre-temps)
      → toast négatif, nom de fichier horodaté.
      **Décision de portée** : `open-export` (le vrai `shell.openPath` de `main.cjs`) reste
      simulé dans ce test de composant, exactement comme `open-folder`/`connection-snapshot` le
      sont déjà dans tous les tests de composant précédents — la vraie fenêtre principale
      (`mainWindow`) n'existe que dans l'app réelle, et lancer pour de vrai une application OS
      associée à chaque exécution serait un effet de bord indésirable sur la machine du
      développeur. Le vrai `shell.openPath` sera exercé sur l'exe packagé, Tâche 53.
      **Preuve** (`npm run test:export`, 3/3 PASS, Electron 44.4.2, vrai `worker.mjs`, conversation
      avec un **vrai** appel `list_dir` (lecture) et un **vrai** appel `create_file` (écriture)) :
      clic réel sur ⬇ → « Depuis : 🌿 Main » + 3 formats ; Markdown écrit sur disque avec l'en-tête
      exact, `**[READ]** \`list_dir\` —`, et **chaque ligne** du contenu multi-lignes citée, ligne
      blanche comprise ; HTML valide, code échappé une seule fois ; JSON avec les **deux** étiquettes
      réelles (`read` et `write`, pas une valeur figée) ; même flux depuis la palette (Ctrl+K →
      filtre → clic) → fenêtre « Depuis : 🌿 Main » → fichier distinct ; le worker refuse un dossier
      inexistant ; un clic hors du menu le ferme sans rien écrire. `main.cjs` a bien reçu exactement
      le dossier et le nom de fichier générés.
      **Deux bogues de test trouvés et corrigés, pas dans le produit** :
      (1) `pageErrors` était déclarée avec `const` **à l'intérieur** du bloc `try`, invisible depuis
      le `catch` frère (portée de bloc) — y référencer levait une `ReferenceError` **masquée** par un
      `catch {}` sans paramètre, qui avalait aussi le vrai diagnostic. Cette combinaison a fait perdre
      un temps réel avant que le vrai message d'échec (« Uncaught NotFoundError: Failed to execute
      'removeChild' ») ne soit visible — la variable a été déplacée avant le `try`.
      (2) Cette vraie erreur venait de mon propre `clearToasts()` qui retirait des nœuds du DOM
      **géré par React** à la main : à la reconciliation suivante, React essayait de retirer un nœud
      déjà absent et l'app plantait (page blanche). Corrigé en lisant le **dernier** toast (les
      toasts sont ajoutés en fin de liste) plutôt qu'en les effaçant — aucune manipulation du DOM de
      React depuis le test.
      Une collision de nom attendue (granularité à la seconde du nom de fichier, comme en Python)
      s'est produite entre deux exports automatisés trop rapprochés : corrigé par une pause avant le
      second, pas en affaiblissant l'assertion. **Mutations** : citation cassée (une seule ligne) →
      détectée ; étiquette toujours `read` → **non détectée au premier essai** (le seul appel testé,
      `list_dir`, est justement de catégorie `read` — la mutation ne changeait rien d'observable) ;
      corrigé en ajoutant un second appel d'une autre catégorie (`create_file`/`write`) et en
      vérifiant les deux étiquettes, puis la mutation a été détectée. Code restauré (`git diff` vide).
      `npm test` 308/308, `tsc` propre.
- [x] Tâche 53 — Vérification finale sur l'app **packagée** (`final-e2e-lot8.cjs`) + suite complète,
      bilan ici, leçons.
      **Preuve** (exe packagé `release/win-unpacked/openagent.exe`, Python absent du PATH, vrai
      `main.cjs`/coffre/worker) : vrai tour avec appel `list_dir` ; export ⬇ des 3 formats relus
      sur disque (en-tête, ligne `[READ]` réelle, code échappé une fois, JSON user/tool/ai, tag
      `read`) ; export depuis la palette (Ctrl+K réel) ; vrai `open-export` de `main.cjs` : nom
      avec chemin et fichier non-export refusés, export absent refusé par `shell.openPath` ;
      `shell.openPath` réel accepté sur le `.json` exporté (exécuté 1 fois, PASS) ; clé API
      absente de tout fichier de données et de tous les exports ; sortie propre (code 0).
      **Limites honnêtes** : un premier lancement a échoué une fois sans cause établie (menu ⬇
      absent au clic) et ne s'est pas reproduit ; la stabilité n'a pas été mesurée par des
      relances, car chaque exécution ouvrait le fichier dans l'application par défaut de
      Killian (il l'a signalé) → l'ouverture réelle est maintenant opt-in
      (`OPENAGENT_E2E_REAL_OPEN=1`). `final-e2e-lot7` a été mis à jour (8 commandes) mais **pas
      relancé** après ce lot ; la suite Electron complète et les lots 1–7 n'ont pas été rejoués
      dans cette session pour ne pas rouvrir d'applications. `npm test` 308/308, `tsc` propre
      (avant T53).
      **Bilan du lot export** : moteur + pont + menu ⬇ + palette + preuves Electron et packagée.
      Reste NON migré : 📥 Téléchargements, édition/régénération de message, artifacts,
      onboarding, suppression/renommage/fusion de branche, fenêtrage de l'historique, éditeur
      de prompts, `index_status`. **La migration NiceGUI → Electron n'est pas terminée.**

### Lot actif suivant — éditer un message / régénérer la réponse (2026-09-25)

Constat : la version NiceGUI n'a **aucune** suppression/renommage/fusion de branche (seulement
créer + basculer) — ce n'est donc pas un manque de migration. Le vrai reste utilisateur est
✏️ / 🔄 (`chat.py::_render_message`, `input_bar.py::edit_message` / `regenerate`).

Comportement d'origine : ✏️ sur un message utilisateur (absent pendant un tour) → son texte revient
dans la zone de saisie et l'historique est **tronqué avant lui** (en mémoire ; l'ancien reste sur
disque tant que rien n'est envoyé). 🔄 sous la dernière réponse IA (absent pendant un tour) → retire
le dernier tour user+IA et renvoie le même message utilisateur.

Décisions : la troncature est **envoyée avec le message** (`send` reçoit `keep`, le worker tronque
l'historique enregistré juste avant de lancer le tour) plutôt que persistée à part → abandonner une
édition ne détruit rien (comme l'original). Même garde que le fork (`canForkAt` : la vue doit
correspondre au message enregistré) ; `keep` plus grand que l'historique enregistré → refus, rien perdu.
Contrairement au reste, **aucun test de ce lot n'ouvre d'application** (pas de `open-export`).

- [x] Tâche 54 — Logique pure + worker (`keep`), RED d'abord : reducer (`send-started` avec `keep`,
      `truncatedTo`), `lastUserIndex`, worker `send` avec `keep` (troncature, refus si trop grand).
      RED prouvé (module `editing.ts` introuvable), puis 320/320 (12 tests ajoutés : 7 logique
      pure, 5 worker réel avec faux modèle HTTP). Le worker valide `keep` **avant** de répondre
      (entier ≥ 0, ≤ historique enregistré) : un refus arrive à la page sans rien toucher, et le
      modèle ne reçoit jamais la partie coupée. Mutation « le worker ignore `keep` » → 2 échecs,
      code restauré. Aucun test n'ouvre d'application.
- [x] Tâche 55 — Interface : ✏️ sur `UserBubble`, 🔄 sous la dernière réponse, brouillon dans la
      zone de saisie, `ChatProvider.editMessage/regenerate`.
      `viewMatchesSaved` réutilise la garde du fork (`canForkAt`) : si la vue ne correspond plus à
      l'enregistré, on affiche l'enregistré et on prévient, on ne coupe jamais à un endroit deviné.
      `draft {text, nonce}` remplit la zone (remplace, focus, curseur à la fin, comme la
      bibliothèque de prompts) ; le `nonce` permet de rééditer le même texte. Les boutons sont
      **absents** (pas grisés) pendant un tour ou une compaction. `tsc` propre, build OK, 320/320.
- [x] Tâche 56 — Preuve Electron réelle (`edit-regenerate-visual.cjs`) : vraie souris, vrai worker.
      `npm run test:edit` PASS (faux modèle HTTP qui enregistre ce qu'il reçoit ; aucune
      application externe ouverte) : vrai clic 🔄 → la réponse retirée n'est **jamais** renvoyée au
      modèle, le disque remplace l'ancienne réponse ; boutons absents pendant le tour ; vrai survol
      + clic ✏️ → texte dans la zone (focus), vue coupée, **disque intact** ; abandonner ne perd
      rien (autre dossier puis retour → conversation complète) ; renvoyer le texte édité remplace la
      fin enregistrée ; éditer le tout premier message repart de zéro ; vue périmée (disque modifié
      ailleurs) → refus + rechargement de l'enregistré, zone vide, disque intact.
      **Écarts et bogues de test trouvés** : (1) rouvrir le *même* dossier actif ne recharge pas la
      vue (comportement hérité, comme NiceGUI) → le test passe par un autre dossier ; (2) course
      dans mon test : la zone contenait déjà « second » (la sortie de dossier ne la vide pas), l'attente
      passait avant la fin de l'édition et l'envoi devançait la coupe → j'attends maintenant la
      coupe de la vue, pas seulement le texte. **Mutation** : `send` qui oublie `keep` après ✏️ →
      détectée (« the cut tail was not sent »), code restauré. Régression : chat, branches, stop,
      layout, permission, context, palette, export PASS.
- [x] Tâche 57 — Vérification finale sur l'app packagée (`final-e2e-lot9.cjs`), bilan, leçons.
      Exe repackagé (`npm run package:win`), Python absent du PATH, vrai `main.cjs`/coffre/worker,
      vraie souris CDP : deux tours réels ; vrai clic 🔄 → la clé du coffre est sur la requête,
      le modèle ne reçoit pas la réponse remplacée, le disque la remplace ; vrai clic ✏️ → texte
      dans la zone (focus), vue coupée, **disque intact** ; envoi du texte édité → le modèle ne voit
      ni l'ancienne formulation ni l'ancienne réponse ; **redémarrage réel** → conversation éditée
      identique ; clé API absente de tout fichier ; sortie propre. PASS du premier coup (1 exécution),
      aucune application externe ouverte. Régression sur le nouvel exe : `final-e2e-lot7` et
      `final-e2e-lot8` PASS (lot 8 sans ouverture réelle), `npm audit` 0 vulnérabilité, aucun
      `openagent.exe` résiduel, `npm test` 320/320, `tsc` propre ; tests Electron chat / branches /
      stop / layout / permission / context / palette / export / edit PASS.
      **Non rejoué dans ce lot** : lots e2e 1 à 6 et le reste des tests Electron (settings, model,
      prompts…), non touchés par ce lot. **Limite** : rouvrir le même dossier déjà actif ne recharge
      pas la vue (comportement hérité) — après ✏️ abandonné, la vue reste coupée jusqu'à un
      changement de dossier ; le disque, lui, est intact.
      **Bilan du lot** : ✏️ éditer + 🔄 régénérer migrés (logique pure, `keep` côté worker, UI,
      preuves Electron et packagée). Reste NON migré : 📥 Téléchargements, artifacts, onboarding,
      fenêtrage de l'historique, éditeur de prompts, `index_status`, images jointes aux messages.
      Rappel : la version NiceGUI n'a **pas** de suppression/renommage/fusion de branche — ce
      n'était pas un manque. **La migration NiceGUI → Electron n'est pas terminée.**

### Lot actif suivant — panneau d'aperçu d'artifact (2026-09-25)

Original (`artifact_panel.py`, `input_bar.py` l. 465) : à la fin d'un tour, le **premier** bloc
```` ```html|svg|mermaid|markdown ```` de la réponse ouvre un panneau latéral de 400 px « Preview — TYPE »
avec ✕ ; html = iframe `sandbox="allow-scripts"` (sans `allow-same-origin`), svg = HTML brut, mermaid =
diagramme, markdown = rendu ; « Vider l'historique » le ferme.

Décisions (sécurité d'abord — le contenu vient d'un modèle) :
- **html, svg et mermaid vont tous dans un iframe sandboxé** : html avec `allow-scripts` seul (comme
  l'original), svg et mermaid avec `sandbox=""` (aucun script). Écart assumé sur svg : l'original le
  injectait en HTML brut (nettoyé par DOMPurify côté NiceGUI) ; ici jamais d'`innerHTML`.
- Mermaid : dépendance `mermaid` chargée à la demande (import dynamique), `securityLevel: 'strict'`,
  thème sombre ; diagramme invalide → message d'erreur dans le panneau, pas de plantage.
- Le panneau se ferme au changement de dossier (l'original le laissait, d'un projet à l'autre : écart
  assumé) et à « Vider l'historique » ; il **n'est pas** fermé par un changement de branche (comme l'original).
- Aucun test n'ouvre d'application externe.
- **Découverte (avant d'écrire l'interface)** : un iframe `srcdoc` (comme `blob:` et `data:`) **hérite de la
  CSP de la page** — en app packagée (`script-src 'self'`) les scripts inline d'un artifact HTML seraient
  bloqués, alors que NiceGUI (sans CSP) les exécutait ; et les tests de composant, qui n'ont pas la CSP de
  `main.cjs`, ne le verraient pas. Assouplir la CSP de l'app pour ça est exclu. Décision : un **protocole
  `oa-artifact:`** servi par le process principal avec **sa propre CSP** (`script-src 'unsafe-inline'`,
  aucun accès réseau : `default-src 'none'`), contenu déposé par l'op `artifact-put` (traitée dans
  `main.cjs`, taille bornée, magasin en mémoire borné). Plus strict que l'original (qui laissait le
  script joindre Internet). svg/mermaid : même protocole, CSP sans script + `sandbox=""`. Le code du
  protocole vit dans `electron/artifact-protocol.cjs`, partagé par `main.cjs` et par les tests.

- [x] Tâche 58 — Logique pure RED d'abord : `extractArtifact` (parité regex Python), reducer (`done` ouvre,
      fermeture, reset au changement de dossier), dépendance `mermaid` + audit.
      RED prouvé (module introuvable) puis 329/329 (9 tests). **Parité vérifiée** contre le vrai
      `_extract_artifact` Python sur 7 cas (premier bloc, casse, autre langage ignoré, pas de saut
      de ligne, fence non fermée, non-glouton, `htmlx`) : résultats identiques. **Dépendance** :
      `mermaid@11.17.2` en devDependency (le renderer est empaqueté par Vite) — la v12 installée en
      premier apportait **5 vulnérabilités hautes** (`lodash-es` via `chevrotain`), la v11.17.2 (celle
      que l'original chargeait, v11) : `npm audit` 0. Imports internes de `reducer.ts` en `.ts`
      explicite (`allowImportingTsExtensions`, `noEmit` déjà actif) car les tests chargent ce fichier
      avec Node directement. `tsc` propre, build OK.
- [x] Tâche 59 — Interface : `ArtifactPanel` (iframe sandboxés, mermaid), câblage dans `App`.
      Protocole `oa-artifact:` (`artifact-protocol.cjs`, 8 tests RED d'abord : CSP par type, magasin
      borné en nombre et en **octets**, GET seul, refus muet des URL inconnues/mal formées), op
      `artifact-put` traitée dans `main.cjs`, `frame-src oa-artifact:` seul ajouté à la CSP de l'app
      (testé : l'app elle-même interdit toujours le script inline). **Piège évité** : le hook
      `onHeadersReceived` de `main.cjs` aurait **écrasé** la CSP propre à l'artifact par celle de l'app —
      exempté. **Piège évité** : `artifact-protocol.cjs` n'était pas dans la liste `files` du packaging
      (l'exe aurait planté au démarrage) — ajouté. Mermaid en import dynamique (chunk séparé),
      `securityLevel: 'strict'`, élément temporaire retiré en cas d'erreur.
- [x] Tâche 60 — Preuve Electron réelle : iframe html isolé (un script ne peut pas atteindre la page), svg avec
      script inerte, mermaid rendu, ✕, clear-history, CSP.
      `npm run test:artifact` PASS, avec **la vraie CSP de l'app dans le harnais** (sans elle le test
      n'aurait pas vu le problème d'héritage de CSP des `srcdoc`) : le script inline de l'artifact HTML
      **s'exécute** ; il ne peut pas lire `parent.document` (SecurityError), ne peut pas naviguer la
      fenêtre (bloqué par le sandbox, vu dans la console), son `fetch` vers le serveur local est
      **bloqué** (`default-src 'none'`) et le serveur n'a reçu aucune requête parasite ; le titre et
      l'URL de la page sont inchangés. SVG : `<script>` et `onload` n'ont pas tourné (le `<body>` n'a
      jamais reçu leurs attributs) ET Electron lui-même refuse d'y injecter un script. Mermaid : diagramme
      rendu (« Début → Fin ») sous la CSP stricte ; syntaxe cassée → « Diagramme Mermaid invalide » sans
      casser le chat ni laisser d'élément temporaire ; Markdown rendu dans le panneau ; un tour sans bloc
      laisse le panneau ; ✕ ferme ; un autre dossier ne l'hérite pas. Panneau 400 px.
      **Défaut visuel trouvé et corrigé** : le panneau réduit la colonne de chat et le bloc de code
      imposait sa largeur à la bulle → barre de défilement horizontale sous tout le chat (`min-w-0`).
      **Deux erreurs de test corrigées en route** : `executeJavaScript` refuse (à juste titre) d'entrer
      dans un iframe sans permission de script → lecture du DOM par le débogueur attaché à chaque iframe ;
      mes `data-script`/`data-onload` apparaissaient dans le *source* du script, pas comme attributs.
      **Mutations** : CSP autorisant le réseau → détectée ; SVG servi avec la politique « html » → **non
      détectée**, par défense en profondeur (le `sandbox=""` bloque déjà seul le script) — chaque couche
      est vérifiée séparément (test de `cspFor('static')`, assertion sur l'attribut `sandbox`).
      Régression : `npm test` 338/338, `tsc`, chat / layout / branches / edit / export / palette /
      context / stop / permission PASS.
- [x] Tâche 61 — Vérification finale sur l'app packagée (`final-e2e-lot10.cjs`), bilan, leçons.
      Exe repackagé, Python absent du PATH, vrai `main.cjs` (schéma `oa-artifact:` enregistré, CSP
      réelle), vrai worker, CDP (chaque iframe est sa propre cible DevTools) : artifact HTML — son script
      inline **s'exécute** sous la CSP stricte de l'app packagée (la politique propre du document n'est
      pas écrasée), ne lit pas la page (SecurityError), son `fetch` est bloqué, fenêtre/titre/URL
      intacts, le serveur n'a vu que le chat ; SVG dessiné, son `<script>` et son `onload` n'ont pas
      tourné ; Mermaid : chunks chargés depuis l'archive sous la CSP stricte, diagramme rendu ; vrai
      clic ✕ ; `artifact-put` refuse un type inconnu et un document > 2 Mo ; clé API absente des
      fichiers ; sortie propre. PASS du premier coup (1 exécution), aucune application externe.
      Régression sur le nouvel exe : `final-e2e-lot7`, `lot8` (sans ouverture réelle), `lot9` PASS,
      `npm audit` 0, aucun `openagent.exe` résiduel, `npm test` 338/338, `tsc` propre ; tests Electron
      chat / layout / branches / edit / export / palette / context / stop / permission / artifact PASS.
      **Non rejoué** : lots e2e 1 à 6 et le reste des tests Electron (settings, model, prompts…).
      **Limites** : le panneau garde 400 px fixes (comme l'original) ; les scripts d'un artifact HTML
      n'ont **aucun** accès réseau (choix de sécurité, plus strict que NiceGUI) — un artifact qui charge
      une bibliothèque depuis un CDN ne fonctionnera pas ; un iframe HTML est fixé à 500 px de haut.
      **Bilan du lot** : aperçu d'artifact migré (extraction à parité vérifiée contre le Python, protocole
      isolé, mermaid, preuves Electron et packagée). Reste NON migré : 📥 Téléchargements, onboarding,
      fenêtrage de l'historique, éditeur de prompts, `index_status`, images jointes aux messages.
      **La migration NiceGUI → Electron n'est pas terminée.**

### Lot actif suivant — assistant de premier lancement (2026-09-25)

Écarté après lecture : 📥 Téléchargements (`downloads.py`) n'affiche que les téléchargements lancés par le
catalogue de modèles LM Studio (`model_modal.py`, non migré) — seul il resterait vide.

Original (`onboarding.py`) : au premier lancement (`onboarding_done` absent/faux dans la config globale) une
fenêtre persistante en 4 étapes — Bienvenue → 🤖 modèle (« Ouvrir les paramètres du modèle ») → 📁 dossier
(« Ouvrir un dossier », « Passer ») → 🎉 raccourcis — dont la fin écrit `onboarding_done: true`.

Décisions :
- **Raccourcis** : l'original en annonce 4 dont 3 **n'existent pas** (Ctrl+L, Ctrl+, ) ou sont faux
  (« Ctrl+Entrée — Envoyer » : Entrée envoie, Ctrl+Entrée fait un saut de ligne). On n'affiche que les
  vrais : Ctrl+K, Entrée, Shift+Entrée. Écart assumé.
- Étape 3 : « Suivant → » à la place de « Passer » une fois un dossier ouvert (amélioration mineure).
- Une lecture des réglages qui échoue n'affiche **pas** l'assistant (ne jamais bloquer l'appli) ; un
  enregistrement de fin qui échoue laisse l'assistant ouvert avec le message d'erreur.
- L'assistant est monté avant le reste de l'arbre : le sélecteur de modèle qu'il ouvre s'empile **au-dessus**.
- **Piège** : tous les tests existants démarrent sur un dossier neuf → l'assistant masquerait leur interface.
  `OPENAGENT_SKIP_ONBOARDING=1` (lue par le worker, comme `OPENAGENT_HOME`) le neutralise ; posée par les
  helpers de test partagés (`capture-helper`, `cdp-helper`) et par les 6 tests qui n'en utilisent aucun.
  Les tests de l'assistant retirent la variable.
- Aucun test n'ouvre d'application externe.

- [x] Tâche 62 — Logique pure + worker, RED d'abord : étapes, raccourcis, `shouldShowOnboarding`, variable de
      neutralisation, persistance de `onboarding_done`.
      RED prouvé (module introuvable) puis 349/349 (11 tests : 6 logique pure, 5 worker réel).
      `shouldShowOnboarding` lit comme `bool()` de Python (seul un vrai « fait » masque l'assistant) et
      **ne montre jamais l'assistant sans réponse** (lecture échouée). Le worker : un dossier neuf →
      `onboarding_done` faux ; l'enregistrement survit à un **nouveau processus** ; « réinitialiser » le
      fait revenir ; `OPENAGENT_SKIP_ONBOARDING=1` le rapporte fait **sans rien écrire**, seule la valeur
      exacte « 1 » compte (`0`, `false`, vide, `yes` ignorés). **Erreur de test corrigée** : le payload de
      `save-global-settings` est `{ patch }`, pas le patch nu. Mutation « toute valeur de la variable
      compte » → détectée (1 échec), code restauré.
- [x] Tâche 63 — Interface `Onboarding` + neutralisation dans les tests existants (non-régression).
      `Onboarding.tsx` (4 étapes, `Modal` persistant : ni Échap ni clic sur le fond, montée AVANT le reste
      pour que le sélecteur de modèle qu'elle ouvre s'empile au-dessus ; fin → `onboarding_done` ; un
      enregistrement refusé garde la fenêtre ouverte avec son message). `tsc` propre, build OK, 349/349.
      **Découverte grâce à un échec** : `settings-visual` a échoué (« le dialogue est au-dessus… » faux aux 4
      coins) — l'assistant recouvrait l'interface. Cause : ce test (comme `layout`, `sidebar`, `theme`)
      utilise `SettingsService` **directement** dans le process principal, sans passer par le worker où
      j'avais mis la neutralisation ; `chat`, `permission`, `stop` **simulent** la réponse de
      `global-settings`. **Ces tests passaient donc en silence avec l'assistant affiché** (leurs
      assertions n'utilisent pas de test de position) — moins fiables sans que rien ne le dise.
      Correction : la neutralisation vit maintenant dans `SettingsService.publicGlobal()` (le point de
      passage commun du worker ET de ces tests) et les 3 réponses simulées déclarent
      `onboarding_done: true`. Après correction : chat, layout, permission, sidebar, stop, theme,
      settings, settings-tabs PASS ; `branches` a échoué une fois au survol (`hover reveals ⑂`, l'instabilité
      déjà connue du curseur réel) puis PASS à la relance. **Helpers** : `tests/no-onboarding.cjs` requis
      par `capture-helper`, `cdp-helper` et 6 tests.
- [x] Tâche 64 — Preuve Electron réelle : vraie souris, 4 étapes, fenêtres ouvertes par l'assistant,
      persistance sur disque, ne revient pas après rechargement.
      `npm run test:onboarding` PASS du premier coup (vrai worker, **sans** neutralisation — le test
      vérifie que la variable est absente) : l'assistant recouvre vraiment l'interface (`elementFromPoint`
      sur le bouton d'envoi) ; une vraie touche Échap et un vrai clic sur le fond ne le ferment pas ; vrais
      clics à travers les 4 étapes ; « Ouvrir les paramètres du modèle » ouvre le **vrai** sélecteur
      **au-dessus** de l'assistant (ce qui est au centre du sélecteur n'appartient pas à l'assistant) et
      Échap ne ferme que le sélecteur ; « Passer » devient « Suivant → » quand le vrai dossier s'ouvre ;
      recharger avant la fin ramène l'assistant (rien n'est enregistré plus tôt, `config.json`
      vérifié) ; l'écran final n'affiche que les 3 raccourcis réels ; un enregistrement refusé
      (simulé) garde l'assistant ouvert avec « Disque plein » et n'écrit rien ; la vraie fin écrit
      `onboarding_done: true` dans `config.json`, l'interface redevient utilisable et il ne revient pas
      après rechargement. **Mutation** : assistant fermable (Échap/clic fond) → détectée, code restauré.
      Captures relues (sélecteur au-dessus, écran final).
- [x] Tâche 65 — Vérification finale sur l'app packagée (`final-e2e-lot11.cjs`) avec redémarrage, bilan, leçons.
      Exe repackagé, Python absent du PATH, **dossier de données neuf et sans neutralisation**, vraie
      souris et vrai clavier CDP : un vrai premier lancement affiche l'assistant, qui recouvre l'interface,
      et un vrai Échap ne le ferme pas ; vrais clics → le vrai sélecteur de modèle s'ouvre **au-dessus**
      (Échap ne ferme que lui) ; quitter à l'étape 3 n'écrit rien (`onboarding_done` absent) et un **vrai
      redémarrage** ramène l'assistant à l'étape 1 ; « Passer », 3 raccourcis réels seulement, vrai clic
      « Commencer à coder » → `config.json` contient `onboarding_done: true` (écrit par le worker
      packagé) et l'interface est libre ; un **second vrai redémarrage** ne l'affiche plus ; sortie
      propre. PASS du premier coup (1 exécution), aucune application externe ouverte.
      **Non cliqué (limite)** : « Ouvrir un dossier » depuis l'assistant sur l'exe — c'est une boîte de
      dialogue système que rien ne peut piloter ; le clic est prouvé sur le vrai worker dans le test
      Electron (`open-folder` simulé, activation du dossier réelle).
      Régression sur le nouvel exe : `final-e2e-lot7`, `lot8`, `lot9`, `lot10` PASS (elles dépendent de
      la neutralisation), `npm audit` 0, aucun `openagent.exe` résiduel, `npm test` 349/349, `tsc` propre.
      **Non rejoué** : lots e2e 1 à 6 et tests Electron model / prompts / settings-folder / context.
      **Limite produit** : un utilisateur de l'ancienne app NiceGUI qui lance l'app Electron sur un dossier
      de données différent verra l'assistant une fois (la config NiceGUI n'est pas importée).
      **Bilan du lot** : assistant de premier lancement migré (avec correction des raccourcis inventés de
      l'original). Reste NON migré : 📥 Téléchargements (dépend du catalogue LM Studio, lui-même non migré),
      fenêtrage de l'historique, éditeur de prompts, `index_status`, images jointes aux messages.
      **La migration NiceGUI → Electron n'est pas terminée.**

### Lot actif suivant — pièces jointes : fichiers et images (2026-09-25)

Vérification de la liste des « restes » contre l'original : le **fenêtrage de l'historique** et l'**éditeur
de prompts** n'existent **pas** dans NiceGUI (`chat.py`, `prompt_library.py`) — ce n'étaient pas des manques ;
`index_status` dépend de l'index sémantique ChromaDB (hors périmètre « sans Python »). Le vrai reste :
📎 / coller / déposer des fichiers (`input_bar.py`, `file_processor.py`).

Original : extensions texte/code (tronqué à 50 000 caractères), CSV (aperçu des 50 premières lignes, une par
`str(dict)` Python), PDF (texte par page, `pypdf`), images (URI de données) ; autre → « Format non supporté » ;
puces d'aperçu (miniature 72 px + ✕ pour une image, carte 90×72 avec icône par extension pour le reste) ;
à l'envoi : images en morceaux `image_url` puis un morceau texte, fichiers en blocs `--- nom ---` avant le
texte ; la bulle utilisateur affiche les images (max 220×160).

Décisions :
- **Le transcript enregistré garde `content` = texte tapé + `attachments`** ; la conversion en morceaux
  multimodaux se fait **à l'appel du fournisseur** (`agent.mts`), jamais dans ce qui est enregistré/affiché/
  exporté/compacté. Ainsi un tour suivant voit toujours les fichiers, sans les recopier dans la bulle.
- Le traitement (`processUpload`) vit **dans le renderer** (TypeScript pur, testé) : le worker packagé n'a
  pas de `node_modules` (`build.files` exclut `node_modules`), donc pas de bibliothèque PDF possible côté worker.
- Parité vérifiée contre le vrai `process_upload` / `build_message_content` Python (dont la représentation
  `str(dict)` du CSV). Écarts assumés : PDF extrait par `pdfjs` (mise en forme du texte différente de `pypdf`) ;
  BOM UTF-8 retiré ; 🔄 renvoie le message **avec ses pièces jointes** (l'original les perdait) ; limite de
  taille par fichier (l'original n'en avait pas) pour ne pas figer l'IPC/`conversations.json`.
- Aucun test n'ouvre d'application externe ; les fichiers sont injectés par le protocole DevTools
  (`DOM.setFileInputFiles`) et des événements `paste`/`drop` réels.

- [x] Tâche 66 — Logique pure RED d'abord : `buildMessageContent` (parité), `processUpload` texte/CSV/image
      (parité Python), types d'extensions.
      RED prouvé (module introuvable) puis 371/371 (22 tests). **Parité mesurée** contre le vrai code Python :
      valeurs de référence générées par `process_upload`/`build_message_content` pour les tests, puis
      **fuzz de 400 CSV aléatoires** (guillemets, virgules, `\n`, `\r\n`, apostrophes, backslash, tabulations,
      emoji, lignes courtes/longues) : **0 écart** (`str(dict)` Python, `None`, clé `None: [...]`, échappements
      `\xNN`/`\uNNNN`). Quirks reproduits : `.env` seul est **non supporté** (`Path('.env').suffix == ''`),
      `x.tar.gz` non supporté, coupe à 50 000 *points de code* (pas unités UTF-16), MIME par extension.
      **Écarts assumés** : un `\r` isolé dans un champ CSV fait **planter** Python (`_csv.Error`, affiché
      « Erreur upload ») — ici c'est un saut de ligne ; BOM UTF-8 retiré (en Python il collait à la 1re clé) ;
      limite de 10 Mo par fichier (aucune dans l'original). Le transcript garde `content` = texte tapé +
      `attachments` ; `toWireMessage` ne transmet jamais le champ `attachments` au fournisseur et ne modifie
      pas le message enregistré.
- [x] Tâche 67 — Worker + agent : `send` avec `attachments`, persistance, conversion à l'appel du modèle.
      RED prouvé (export `validateAttachments` absent) puis 381/381 (10 tests : 4 de validation, 6 worker
      réel avec faux modèle HTTP qui enregistre ce qu'il reçoit). Le fournisseur reçoit le fichier en bloc
      `--- nom ---` avant la question, ou l'image en morceau `image_url` + un morceau texte, **jamais** le
      champ `attachments` ; le transcript enregistré garde le texte tapé seul + les pièces à côté ; **un tour
      suivant voit toujours les fichiers** (reconstruits depuis le transcript) ; sans pièce jointe rien ne
      change (aucun champ). **Sécurité** : le worker valide avant de répondre — un `image_url` est **téléchargé
      par le fournisseur**, donc une URL `http://169.254.169.254/…` ou `file://` serait une SSRF ; seuls
      `data:image/(png|jpeg|webp|gif);base64,…` passent (SVG exclu : il peut porter du script), 20 pièces au
      plus, 30 M caractères au total, nom/type/taille contrôlés ; un refus n'a rien démarré ni enregistré.
      🔄 (`keep`) peut renvoyer le message **avec** ses pièces. Mutation « messages bruts envoyés » →
      détectée, code restauré.
- [x] Tâche 68 — PDF (`pdfjs-dist`, audit) avec un vrai fichier PDF.
      `pdfjs-dist@6` en devDependency, `npm audit` 0. RED prouvé (module introuvable) puis 386/386 (5 tests)
      sur un **vrai PDF fabriqué en mémoire** (2 pages, table xref correcte) lu par le build Node de pdf.js :
      texte par page, pages jointes par une ligne vide, octets de l'appelant intacts (pdf.js détache le tampon
      qu'on lui donne → copie), pièce « pdf » ; un PDF illisible devient une pièce **texte** `[Erreur lecture
      PDF: …]` (comme l'original : l'envoi n'est pas perdu) ; coupe à 50 000 caractères. **Correction en route** :
      dans pdf.js v6 c'est la *tâche de chargement* qu'on détruit, pas le document (`document.destroy is not a
      function`). `isEvalSupported: false` (la CSP de l'app interdit `eval`). Bibliothèque **injectée**
      (`pdf-text.ts`) et chargée à la demande côté navigateur (`pdf-loader.ts`, `?url` de Vite).
      **Constat sur l'original** : `pypdf` n'est **ni installé ni déclaré** dans `pyproject.toml` — la lecture de
      PDF de NiceGUI renvoie en pratique toujours `[Erreur lecture PDF: No module named 'pypdf']` ; la
      parité PDF est donc invérifiable et la version Electron fait mieux. **Pas encore prouvé** : le worker de
      pdf.js sous `file://` dans le vrai navigateur (Tâche 70) et dans l'exe packagé (Tâche 71). `tsc` propre
      (a aussi révélé un cast manquant dans `attachments.mts`, corrigé).
- [x] Tâche 69 — Interface : 📎, sélecteur de fichiers, coller, déposer, puces, bulle, 🔄.
      `AttachmentChips` (miniature 72×72 + ✕ rond pour une image, carte 90×72 avec icône par extension
      `attachmentIcon` — test RED d'abord, valeurs de `_EXT_ICONS` — pour le reste), 📎 + `<input type=file
      multiple accept=…>` caché, **coller** (les fichiers du presse-papiers ; un collage de texte reste normal),
      **déposer** (contour en pointillés pendant le survol), toasts `📎 nom ajouté` / `Format non supporté` /
      `Erreur upload`, envoi avec les pièces (vidées ensuite comme `attached_files.clear()`), bulle
      utilisateur : images (max 220×160) + nom des autres fichiers (l'original n'en montrait aucun).
      **Améliorations par rapport à l'original** : 🔄 renvoie le message **avec** ses pièces (sinon la question
      change en silence) ; ✏️ ramène aussi les pièces dans la zone (couper le message les coupait). Garde
      globale : un fichier lâché **hors** de la zone ferait naviguer Electron vers lui et décharger l'appli →
      `dragover`/`drop` interceptés au niveau fenêtre. `tsc` propre, build OK, 387/387 ; layout, chat, edit,
      prompts, model, palette, stop, permission, artifact, onboarding PASS.
- [x] Tâche 70 — Preuve Electron réelle.
      `npm run test:attach` PASS (2 exécutions concluantes + 1 avec une capture améliorée), avec **la vraie CSP
      de l'app** dans le harnais et un faux modèle HTTP qui enregistre ce qu'il reçoit ; aucune application
      externe. Fichiers **réels** remis au **vrai** `<input type=file>` par `DOM.setFileInputFiles` (le vrai
      clic sur 📎 ouvrirait une boîte système : son câblage est vérifié par un espion sur `click()` de l'input,
      multiple + `accept` corrects) : texte, CSV, image, **vrai PDF lu par pdf.js dans la page sous la CSP
      packagée** (le doute de la Tâche 68 est levé côté navigateur : le worker fonctionne sous `file://`) ;
      puces 72 px / 90 px, icônes, toast `📎 … ajouté` ; `archive.exe` → avertissement « Format non supporté »
      sans rien ajouter ; PDF illisible **gardé** ; fichier de 11 Mo → « dépasse la limite de 10 Mo » ; vrai clic
      ✕ retire exactement ce fichier ; envoi : le modèle reçoit une **liste** (image_url puis un morceau texte
      avec `--- notes.txt ---`, le CSV en dicts Python, le PDF page par page, la question en dernier), jamais
      le champ `attachments` ; la bulle montre l'image (max 220 px) et les noms, seulement le texte tapé ; le
      disque garde texte + 4 pièces ; un tour suivant voit encore les fichiers ; rouvrir le dossier les
      réaffiche ; 🔄 renvoie la question **avec** le fichier (conversation remplacée, pas allongée) ; ✏️
      ramène texte **et** fichier ; coller : un fichier est pris, du texte reste au champ ; déposer :
      surlignage puis fichier joint ; un dépôt hors zone est avalé (l'app reste chargée, rien de joint).
      **Erreurs de test corrigées** : expression renvoyant une fonction (non clonable), espace entre icône et
      nom dans mon lecteur de puces, surlignage lu avant le rendu React, bulle masquée par les toasts sur la
      capture. **Mutation** : garde globale de dépôt retirée → détectée, code restauré. Régression : 387/387,
      `tsc`, layout / chat / edit / export / artifact / onboarding PASS.
      **Limite** : le vrai glisser-déposer depuis l'Explorateur n'est pas rejoué (événements `drop`/`paste`
      construits, pas de vrai geste système) ; l'image de test est 1×1 px (invisible dans la bulle).
- [x] Tâche 71 — Vérification finale sur l'app packagée (`final-e2e-lot12.cjs`), bilan, leçons.
      Exe repackagé (archive `app.asar` de 5,9 Mo), Python absent du PATH, vrai `main.cjs`/coffre/worker, CSP
      stricte réelle, CDP : quatre fichiers réels remis au vrai `<input type=file>` (`DOM.setFileInputFiles`)
      dont un **vrai PDF lu par pdf.js et son worker chargés depuis `app.asar`** (le dernier doute est levé) ;
      `archive.exe` refusé ; envoi : le modèle reçoit l'image en `image_url` puis un morceau texte (fichier
      texte, CSV en dicts Python, PDF page par page, question en dernier), **la clé du coffre sur la requête**,
      jamais le champ `attachments` ; le disque garde le texte tapé + 4 pièces ; un **vrai redémarrage**
      réaffiche l'image et les 3 noms depuis le disque ; un vrai clic 🔄 renvoie la question **avec** ses
      fichiers (PDF compris) et **remplace** la réponse ; clé API absente de tout fichier ; sortie propre.
      PASS du premier coup (1 exécution), aucune application externe ouverte.
      Régression sur le nouvel exe : `final-e2e-lot7` à `lot11` PASS, `npm audit` 0, aucun `openagent.exe`
      résiduel, `npm test` 387/387, `tsc` propre ; tests Electron layout / chat / edit / export / artifact /
      onboarding / attach PASS.
      **Non rejoué** : lots e2e 1 à 6 et tests Electron model / prompts / settings-folder / context (ceux qui
      touchent la barre de saisie — model, prompts, palette, layout — ont été rejoués à la Tâche 69).
      **Non prouvé (limites)** : le vrai glisser-déposer / coller depuis le système (les événements `drop` et
      `paste` sont construits, pas générés par un vrai geste) ; le vrai clic sur 📎 (boîte système : câblage
      vérifié par espion) ; la mise en page avec beaucoup de pièces jointes (elles passent à la ligne).
      **Écarts avec l'original, tous assumés et testés** : PDF lu par pdf.js (`pypdf` n'est ni installé ni
      déclaré dans l'original, qui échoue donc toujours) ; `\r` isolé dans un CSV toléré (Python plante) ; BOM
      retiré ; limite 10 Mo par fichier / 20 pièces / 30 M caractères ; images acceptées **uniquement** en URI de
      données (SSRF) ; 🔄 et ✏️ conservent les pièces ; noms de fichiers non-images affichés dans la bulle.
      **Bilan du lot** : pièces jointes migrées (📎, coller, déposer ; texte/code, CSV, PDF, images), avec parité
      Python mesurée (400 CSV aléatoires : 0 écart). Reste NON migré : 📥 Téléchargements (dépend du catalogue
      LM Studio, non migré) et `index_status` (index sémantique ChromaDB, hors périmètre « sans Python »).
      Le fenêtrage de l'historique et l'éditeur de prompts **n'existent pas** dans l'original.
      **La migration NiceGUI → Electron n'est pas terminée.**

### Lot actif suivant — fournisseur local intégré (fichiers .gguf) (2026-09-27)

**Décision de l'utilisateur, verbatim** : « j'aime pas la merde qu'est ollama, lm studio etc... je veux
qu'on soit notre propre provider. C'est à dire l'utilisateur importe les fichiers .gguf dans sa
librairie et c'est nous qui alimentons ce fichier là pour le réveiller si le modèle est sélectionné. »
Explicitement écarté : Ollama, LM Studio, llama.cpp en processus externe, tout catalogue HuggingFace
à télécharger (l'utilisateur apporte déjà ses propres fichiers).

**Reconnaissance technique faite avant tout code produit** (voir ci-dessous) : `node-llama-cpp@3.21.1`
(module natif Node qui embarque llama.cpp — aucun processus, aucun outil tiers) installé, audité
(`npm audit` 0), et testé pour de vrai : chargement d'un vrai `.gguf` minuscule (`stories260K.gguf`,
1,1 Mo, l'actif de test officiel de llama.cpp, téléchargé avec l'accord de l'utilisateur) → vraie
génération de texte (rétrodétection Vulkan automatique sur cette machine). Streaming (`onTextChunk`),
appel de fonctions réel (`defineChatSessionFunction`), `AbortSignal` : confirmés dans les types réels
du paquet — la même forme que `ChatProvider.complete()`.

**Décisions d'architecture** :
- `core/local-provider.mts` implémente la **même** interface que `ChatProvider.complete()`
  (`provider.mts`) : `agent.mts` n'est **pas modifié**, zéro risque sur la boucle agent déjà testée.
  Conversion pure (testable sans modèle) entre nos schémas d'outils OpenAI et
  `defineChatSessionFunction`, et entre la réponse de node-llama-cpp et notre `ChatMessage`.
- **La bibliothèque référence les chemins, ne copie pas les fichiers** (comme `folders.mts` pour les
  dossiers de projet) — un `.gguf` peut faire plusieurs Go, une copie serait lente et doublerait
  l'espace disque. `core/gguf-library.mts` (même patron que `folders.mts`) : `{id, name, path,
  size_bytes, added_at}[]` dans `gguf-library.json`.
- **« Réveiller »** = chargement paresseux au premier message réellement envoyé avec ce modèle
  sélectionné (pas à la sélection), gardé en mémoire tant que le même fichier reste choisi,
  déchargé si un autre modèle (local ou distant) est choisi ou à l'arrêt de l'app (même point que
  `stopAllServers` pour les serveurs de dev).
- Connexion : `provider: 'local'`, `model: <id de bibliothèque>`, pas de `base_url`/`api_key`.
  `worker.mjs::runSend` construit le fournisseur local à la place de `ChatProvider` quand
  `connection.provider === 'local'`.
- **Empaquetage** : contrainte nouvelle et significative — jusqu'ici le worker packagé n'a **aucun**
  `node_modules` (`build.files` les exclut tous). `node-llama-cpp` a besoin d'un vrai binaire natif au
  runtime (`.node`/`.dll`), donc doit être `asarUnpack`, et le paquet complet avec toutes les
  rétrodétections (Vulkan/CUDA/CPU) pèse **685 Mo** sur cette machine — à réduire explicitement à un
  sous-ensemble raisonnable (au minimum CPU ; Vulkan si la taille le permet) avant tout empaquetage.
  Traité comme sa propre tâche, pas improvisé en fin de lot.
- **Actif de test** : `stories260K.gguf` (1,1 Mo, licence llama.cpp/ggml-org, texte de piètre qualité —
  sert à prouver que le mécanisme tourne, pas la qualité de génération) committé dans
  `electron/tests/fixtures/`, jamais régénéré à la volée (contrairement au PDF synthétique : le format
  GGUF ne se fabrique pas à la main).
- Aucun appel d'outil réel testé avec ce modèle jouet (260K paramètres, ne suit aucune instruction) —
  la mise en correspondance des schémas est testée par des scénarios fabriqués (RED d'abord), la
  génération de texte réelle est testée avec le vrai modèle, l'appel de fonction réel sera vérifié
  séparément avec un modèle capable si besoin (à revoir si le temps le permet).

- [x] Tâche 72 — `core/gguf-library.mts` (RED d'abord, patron `folders.mts`) + import natif dans
      `main.cjs` (boîte de fichier, `.gguf` uniquement) + ops worker.
      RED prouvé (module introuvable) puis 399/399 (12 tests : 11 sur la classe, 1 sur les vraies ops
      du worker). Référence le chemin choisi, **ne copie jamais** le fichier ; refuse chemin relatif,
      fichier absent, dossier, extension autre que `.gguf` ; réimporter le même chemin remplace
      l'entrée (id neuf) plutôt que dupliquer ; `list()` retire silencieusement une entrée dont le
      fichier a disparu ou bougé. **Écart découvert en testant** : mon hypothèse « JSON corrompu
      toléré comme vide » était fausse — `JsonStore.read` lève volontairement (« le fichier est
      conservé »), même contrat que `folders.mts` ; test corrigé, pas le code. `pick-gguf` (boîte de
      fichier native, filtre `.gguf`) dans `main.cjs`, ops `gguf-list/add/remove` dans `worker.mjs`,
      pont typé (`pickGguf`/`listGguf`/`addGguf`/`removeGguf`). Mutation (extension non vérifiée) →
      détectée, code restauré. `tsc` propre.
- [x] Tâche 73 — `core/local-provider.mts` : mise en correspondance pure des schémas d'outils et des
      réponses (RED d'abord, fixtures), puis intégration réelle avec `stories260K.gguf` (chargement,
      flux, `AbortSignal`, déchargement).
      RED prouvé (module introuvable) puis 12/12 (pur) + 4/4 (moteur réel) → 415/415 au total.
      **Découverte clé en lisant les vrais types** : `LlamaChat.generateResponse(history, options)` prend
      l'historique **complet** à chaque appel (aucun état de session gardé) — exactement le modèle sans
      état d'`agent.mts`, qui reconstruit `messages` à chaque tour. Zéro modification d'`agent.mts` : le
      moteur local implémente le même contrat que `ChatProvider.complete()`. `local-provider.mts` (pur,
      **aucun** import de node-llama-cpp — testable sans le binaire natif) fait la traduction : nos
      schémas d'outils → `{nom: {description, params}}` (pas de `handler` à ce niveau : node-llama-cpp
      **nous rend** l'appel, ne l'exécute jamais lui-même — c'est notre boucle qui garde la main sur les
      permissions) ; un message `assistant` avec `tool_calls` **fusionne** avec le résultat du message
      `tool` suivant dans un seul élément d'historique (node-llama-cpp ne connaît pas de tour « outil »
      séparé) ; un id est fabriqué nous-mêmes (node-llama-cpp n'en génère pas) et sert à faire le lien
      aller-retour. `local-engine.mts` (le seul fichier qui importe vraiment node-llama-cpp) : cache
      « réveil » par chemin de fichier, `disposeEngine()` explicite (un modèle peut peser plusieurs Go de
      RAM/VRAM, jamais laissé au ramasse-miettes). Testé **pour de vrai** avec `stories260K.gguf` : texte
      réellement généré, flux (`onDelta`) qui se recompose à l'identique, un second tour sur le même
      modèle reste rapide (chaud) puis `disposeEngine()` le vide vraiment, un vrai `AbortSignal` interrompt
      et rejette avec **exactement** `name: 'AbortError'` — le même contrat qu'un fournisseur HTTP. Mutation
      (déchargement désactivé) → détectée (3 échecs), code restauré.
      **Limite assumée** : le modèle jouet (260K paramètres) ne suit aucune instruction — le passage d'un
      vrai schéma d'outil au moteur réel est vérifié (ne plante pas), mais un véritable appel de fonction
      n'est pas déclenché par ce modèle ; la mise en correspondance elle-même (fusion appel/résultat) est
      vérifiée par les 12 tests purs sur fixtures, pas par ce modèle.
- [x] Tâche 74 — Câblage worker (`connection.provider === 'local'`), déchargement au changement de
      modèle et à l'arrêt.
      **Découverte d'architecture en cours de route** : le coffre `connections.mts` valide `provider`
      contre une liste fixe (`providerValue`) et exige toujours une `base_url` valide — impossible d'y
      loger « local » sans toucher au code délicat et déjà testé du coffre chiffré. Décision : la
      sélection locale est **séparée**, jamais dans le coffre. Nouveau champ `active_local_model` (id de
      bibliothèque, pas un secret) dans les réglages globaux en clair. `send`/`compact` acceptent un
      `payload.localModel` optionnel ; `main.cjs::resolveSendPayload` **saute** la résolution de connexion
      distante quand il est présent (pas besoin d'un fournisseur cloud configuré pour utiliser un modèle
      qu'on a déjà sur disque). `worker.mjs::providerFor` résout l'id → chemin réel via `GgufLibrary` et
      construit un objet `{complete()}` — **avant** de répondre à la requête (même patron que `keep` :
      un id disparu doit être signalé tout de suite, jamais comme un tour qui démarre puis échoue).
      **Deux vrais bogues produit trouvés en testant avec le vrai petit modèle** (pas des artefacts de
      test) : (1) le vrai prompt système (`buildInstructions()`, tous les outils réels) dépasse la fenêtre
      de contexte native du modèle (2048) — `node-llama-cpp` autorise de forcer un contexte plus grand
      (positions au-delà de l'entraînement dégradées, pas d'erreur) : plancher à 8192 dans
      `local-engine.mts`, documenté, jamais abaissé ni illimité. (2) `compactMessages` ne fixe **jamais**
      `maxTokens` — avec un vrai fournisseur HTTP, le serveur distant borne quand même la génération ;
      ici **rien** ne la borne, le tour restait bloqué indéfiniment. Corrigé par une limite par défaut
      (2048) dans `completeLocal` quand l'appelant n'en fixe aucune. Mutation (limite retirée) → le test
      a expiré à 60 s, confirmant le blocage réel, code restauré.
      8 tests réels ajoutés (worker `send`/`compact` avec `localModel`, sans aucune connexion) → 419/419
      au total.
      **Limite assumée, documentée** : le modèle local n'est déchargé qu'au changement vers un **autre**
      modèle local, ou à l'arrêt de l'app — pas immédiatement en changeant vers un fournisseur distant
      (nécessiterait que `main.cjs` notifie le worker, hors scope de cette tâche ; la RAM/VRAM reste
      occupée jusqu'au prochain modèle local ou à la fermeture, jamais fuité indéfiniment).
- [x] Tâche 75 — Empaquetage : réduire les rétrodétections embarquées, `asarUnpack`, `build.files`,
      preuve sur exe packagé que le module natif se charge.
      **Bogue trouvé au premier essai** : `node-llama-cpp` avait été installé en `devDependency` (comme
      `mermaid`/`pdfjs-dist`, qui eux sont empaquetés par Vite dans le renderer et n'ont jamais besoin
      d'exister comme `node_modules` bruts). `electron-builder` **exclut les devDependencies par défaut** —
      le premier `npm run package:win` produisait un `app.asar` de 5,7 Mo, **sans aucun dossier
      `app.asar.unpacked`** : le module natif était totalement absent, silencieusement. Corrigé en
      réinstallant en vraie `dependency`.
      Rétrodétections retenues : CPU (`win-x64`, 47 Mo) + Vulkan (`win-x64-vulkan`, 99 Mo — accélération
      GPU large, AMD/Intel/NVIDIA) + `win-arm64` (22 Mo) = 168 Mo. **CUDA exclue** (`win-x64-cuda` +
      `win-x64-cuda-ext`, 519 Mo à elles deux) : Vulkan couvre déjà l'accélération GPU NVIDIA sur cette
      machine (confirmé à la Tâche 72, rétrodétection automatique en Vulkan), CUDA aurait été redondant
      pour un gain de vitesse spécifique NVIDIA non mesuré contre un coût de taille énorme. `asarUnpack`
      sur `node_modules/node-llama-cpp/**` et `@node-llama-cpp/**` (le code natif ne peut pas s'exécuter
      depuis l'intérieur d'une archive asar). Résultat : `app.asar` 5,9 Mo, `app.asar.unpacked` 206 Mo,
      exe total 579 Mo (avant ce lot : ~6 Mo d'archive, runtime Electron seul).
      **Preuve réelle** (vérification ad hoc via CDP sur l'exe packagé, non committée — la preuve
      formelle et reproductible est la Tâche 78) : `gguf-add` + `send` avec un `localModel` réel →
      journaux `node-llama-cpp` réels dans la sortie du processus, le tour se termine, le texte généré
      (de piètre qualité, modèle jouet) est bien sauvegardé sur disque. Le module natif se charge et
      s'exécute pour de vrai depuis `app.asar.unpacked`. `npm audit` 0, `npm test` 419/419 après le
      passage en `dependency`.
- [x] Tâche 76 — Interface : section « Modèles locaux » du sélecteur, import, indicateur de chargement.
      Nouvelle section `LocalModelsSection` dans `ModelDialog.tsx` : liste de la bibliothèque (nom,
      taille), clic pour activer, ✕ pour retirer, bouton « 📁 Importer un fichier .gguf » (boîte
      native → ajout → activation immédiate). **Connexion distante et modèle local mutuellement
      exclusifs** : activer un local efface la bannière de connexion, enregistrer une connexion
      distante désactive le modèle local actif (`active_local_model` remis à vide) — un seul concept
      « modèle actif », jamais les deux en même temps ni une bannière figée sur l'ancien choix. Pas
      d'indicateur de chargement en temps réel (suivre le vrai état de réveil du worker aurait
      demandé un nouvel événement, hors scope) : une phrase fixe « Chargé en mémoire au premier
      message envoyé » à la place — honnête, pas de faux indicateur de progression. `ModelButton`
      affiche le nom du fichier local à la place du modèle distant quand un modèle local est actif
      (même bouton, même emplacement). `active_local_model` propagé jusqu'à `send`/`regenerate`/
      `compact` via `ChatProvider` (lu depuis les réglages globaux, comme la jauge de contexte).
      `tsc` propre, build OK, 419/419, régression du sélecteur de modèle existant (`test:model`) PASS.
- [x] Tâche 77 — Preuve Electron réelle avec le vrai petit modèle.
      `npm run test:localmodel` PASS. `pick-gguf` simulé (boîte native, comme `open-folder` dans tous
      les tests de composant) ; **tout le reste est réel** : import → apparaît dans la bibliothèque,
      **activation immédiate** (bannière « Modèle actif » + libellé du bouton `stories260K.gguf ▾`),
      **vrai tour sur le vrai moteur, sans aucune connexion configurée** (texte réellement généré,
      capturé), vrai clic ✕ → retiré de la bibliothèque et de la bannière. **Bogue de mon propre test
      trouvé et corrigé** : j'avais oublié d'amorcer `folders.json` (le dossier n'apparaissait jamais
      dans la barre latérale) — même leçon que les lots précédents, pas un bogue produit. Mutation
      (activation non persistée) → détectée, code restauré. Régression : 419/419, `tsc` propre,
      `test:model`/`test:layout`/`test:chat` PASS.
- [x] Tâche 78 — Vérification finale sur l'app packagée (`final-e2e-lot13.cjs`), bilan, leçons.
      Exe repackagé (206 Mo de binaires natifs débarqués, CPU+Vulkan+arm64), Python absent du PATH,
      CDP réel : une connexion distante non liée est configurée en premier ; le vrai `.gguf` est
      ajouté par le vrai op worker (pas de clic sur la boîte native — impossible à piloter) ; un
      vrai clic l'active (bannière + libellé du bouton) ; **vrai tour sur le vrai moteur chargé
      depuis `app.asar.unpacked`, sans aucun appel au serveur distant** (0 requête reçue, texte
      différent de la réponse simulée du distant) ; un **vrai redémarrage** garde le modèle local
      actif ; la clé API de la connexion distante n'apparaît dans aucun fichier. PASS du premier
      coup après correction du test (voir ci-dessous), aucune application externe ouverte.
      **Bogue de mon propre test corrigé** : `gguf-add` était appelé **après** l'ouverture du
      sélecteur — sa section « Modèles locaux » ne se charge qu'au montage, donc l'entrée
      n'apparaissait jamais. Réordonné : ajouter avant d'ouvrir la fenêtre.
      Régression sur le nouvel exe : `final-e2e-lot7` à `lot12` PASS, `npm audit` 0, aucun
      `openagent.exe` résiduel, `npm test` 419/419, `tsc` propre.
      **Non rejoué** : lots e2e 1 à 6 et tests Electron settings/prompts/context/branches.
      **Limite** : le vrai clic sur la boîte de dialogue native d'import n'est testé dans aucun des
      deux niveaux de preuve (Electron réel ni packagé) — c'est une boîte système que rien ne peut
      piloter ; son câblage est vérifié par un espion (Tâche 77) et sa logique de réception par le
      vrai op worker (ici).
      **Bilan du lot** : SkyzerEdition est désormais **son propre fournisseur local** — l'utilisateur
      importe un fichier `.gguf`, l'app le charge et l'exécute elle-même via `node-llama-cpp` (module
      natif embarqué, aucun processus externe, ni Ollama, ni LM Studio, ni serveur llama.cpp à lancer
      à part). Contexte agrandi (8192) et limite de jetons par défaut (2048) pour un moteur qui n'a
      plus de serveur distant pour le border lui-même. Empaquetage réduit à CPU+Vulkan (168 Mo, CUDA
      exclue). **Limite assumée et documentée** : le modèle local n'est déchargé qu'au changement
      vers un autre modèle local ou à l'arrêt de l'app, pas immédiatement en repassant sur une
      connexion distante. **La migration NiceGUI → Electron n'est pas terminée** : restent
      Téléchargements (dépendait du catalogue LM Studio — obsolète, remplacé par ce lot) et
      `index_status` (index sémantique ChromaDB, hors périmètre « sans Python »).

## Plan 2026-04-27-semantic-plugins — TERMINÉ (2026-09-13)

- [x] Task 1 — Module d'embedding lazy et singleton
- [x] Task 2 — Index ChromaDB, chunking et recherche déterministe
- [x] Task 3 — Base de connaissances RAG et outils agent
- [x] Task 4 — Indexation asynchrone et UI
- [x] Task 5 — Système de plugins dynamiques
- [x] Task 6 — Support MCP
- [x] Task 7 — Tests d'intégration, revue globale, commit/push final

Preuves : tests ciblés indexer/plugins/permissions `23 passed` avant la disparition de l'exécutable Python local ; `git diff --check` propre. La suite complète doit être relancée après réparation de Python.
Décisions : dépendances embedding/Chroma/MCP lazy ; index déterministe ; plugins isolés par erreur ; strict = allow-list ; MCP stdio recréé à chaque appel.

## Plan 2026-04-27-onboarding-auto — EN COURS (reprise 2026-09-13)

- [x] Task 1 — Analyse automatique de la stack (`tools/project_analyzer.py`) + tests TDD
  - [x] Écrire les tests comportementaux de détection déterministe et de dégradation I/O
  - [x] Observer leur échec RED contre l'absence du module
  - [x] Implémenter uniquement `_scan_project` et une interface d'outil non-écrivable
  - [x] Vérifier le test ciblé GREEN puis la suite hors dépendance Deepeval
  - [x] Documenter les preuves et publier le commit Task 1
  - Preuves : RED `0 passed, 7 failed` (`ModuleNotFoundError` attendu) ; GREEN `8 passed` ; suite `tests/` hors Deepeval : `365 passed, 4 failed` identiques au baseline (voir le rapport SDD).
- [x] Task 2 — Génération de `OPENAGENT.md` en préservant le loader d'instructions existant
  - [x] Ajouter les tests comportementaux de rendu Stack/Tests/fichiers sensibles/Markdown
  - [x] Observer le RED ciblé contre l'API de génération absente
  - [x] Étendre `context/project_instructions.py` sans modifier le loader existant
  - [x] Vérifier le GREEN ciblé, la régression du loader et la suite associée
  - [x] Documenter les preuves TDD et publier uniquement les fichiers Task 2
- [x] Task 3 — Intégration agent, permissions et bouton sidebar avec confirmation
  - [x] RED : couvrir initialisation réelle, collisions/erreurs I/O, wrapper, permissions et confirmation UI
  - [ ] GREEN : centraliser scan/génération/écriture et intégrer l'outil restreint + bouton confirmé
  - [ ] Vérifier les tests ciblés et les régressions agent/permissions/sidebar, documenter et publier
- [x] Task 4 — Wizard d'onboarding NiceGUI 4 étapes compatible avec le code actuel
- [x] Task 5 — Thème sombre/clair + accent validé et réellement appliqué dans les paramètres
- [x] Task 6 — Intégration du thème et du wizard dans `main.py`
- [x] Task 7 — Vérifications d'intégration, audit global, commit et push

Plan source : `docs/superpowers/plans/2026-04-27-onboarding-auto.md`.
Décisions d'adaptation et preuves : `.superpowers/sdd/2026-04-27-onboarding-auto/progress.md` (journal git-ignoré).

## Plan 2026-04-27-git-dev-tools — TERMINÉ (2026-08-01)

- [x] Task 1 — Créer `openagenticskyzer/tools/git_tools.py` (14 outils git) + tests
- [x] Task 2 — Enregistrer les outils dans l'agent (`agent.py`), permissions (`permissions.py`), prompt (`prompt.py`)
- [x] Task 3 — Widget statut branche git dans la sidebar (`sidebar.py`)
- [x] Fix critique post-review finale — `git_pull` non protégé contre l'injection d'arguments (voir lessons.md), vérifié indépendamment par un subagent de review

Commits (master) : 0543b3e, b0041ce, 732a505, b0c8370, e999984, 2af08f8, 6cbba56, 646f128

Gap mineur non bloquant restant : pas de test pour le cas `git_pull` non-fast-forward (historique divergent). À ajouter si on retouche `git_tools.py`.

## Plan 2026-04-27-memory-learning — TERMINÉ (2026-08-02)

- [x] Task 1 — Créer `openagenticskyzer/context/project_memory.py` (mémoire projet + globale) + tests
- [x] Task 2 — Outils mémoire pour l'agent (`tools/memory_tools.py`) + intégration `agent.py`/`prompt.py`
- [x] Task 3 — Injection mémoire en début de conversation (`input_bar.py`)
- [x] Task 4 — Compaction LLM réelle (`context_bar.py`)
- [x] Task 5 — Apprentissage adaptatif (`context/learnings.py`) + tests + injection

Task 1 commits (master) : c33e43f, 3bf383f (fix follow-up post code-review : gestion gracieuse des erreurs I/O + `newline="\n"` sur toutes les écritures + test que `.openagent/` et ses autres fichiers survivent à `clear_project_memory`)

Task 1 — écarts vs. code suggéré par le plan (voir lessons.md pour le détail) :
- `test_save_creates_directory` du plan avait une assertion no-op (`assert Path(...)` est toujours truthy) — remplacée par une vraie vérification `.exists()` + contenu.
- `append_to_project_memory`/`append_to_global_memory` : ajout d'un garde no-op sur faits vides/blancs (le plan les aurait quand même écrits comme entrée horodatée vide — pur bruit vu que ce fichier est réinjecté dans chaque conversation future par la Task 3).
- Path.home() / encodage CRLF Windows / suppression de fichier vérifiés empiriquement — pas de bug réel trouvé là, code du plan gardé tel quel sur ces points.

Task 2 commits (master) : 2168555 (feat: add save/read/forget memory tools to agent), 4782bb1 (refactor follow-up post code-review)

Task 2 — écarts vs. code suggéré par le plan :
- `forget_memory` : le plan suggérait un filtrage ligne par ligne (`[l for l in mem.splitlines() if keyword not in l]`), ce qui aurait laissé des en-têtes `<!-- timestamp -->` orphelins ou des fragments d'un fait multi-lignes quand seule une ligne matchait le mot-clé. Remplacé par une suppression par entrée entière (découpage sur le marqueur horodaté `<!-- YYYY-MM-DD HH:MM -->` écrit par `append_to_project_memory`).
- Gap-fix proactif dans `permissions.py` (pas dans le texte littéral du plan, mais discipline appliquée suite à la leçon du plan git-dev-tools) : `save_memory`/`forget_memory` ajoutés à `_RESTRICTED_TOOLS` (écriture disque), `read_memory` à `_READ_ONLY_TOOLS`.
- En écrivant un test de régression générique (`test_every_registered_tool_is_classified`) qui vérifie que tout outil de `agent._ALL_TOOLS` est classé dans `permissions.py`, une vraie lacune préexistante et non liée à cette tâche a été détectée : `fetch_url` (outil déjà enregistré avant cette tâche) n'était classé nulle part. Corrigé en l'ajoutant à `_READ_ONLY_TOOLS` (c'est un simple GET HTTP, aucune écriture disque).

Task 2 — review follow-up (commit 4782bb1) :
- Fix Important (format-ownership leak) : `memory_tools.py` re-dérivait indépendamment le format d'entrée horodatée (`<!-- timestamp -->`, séparateur `\n\n`) que `project_memory.py` définit et possède déjà. Logique de découpage/suppression déplacée dans `project_memory.remove_entries_matching(existing, keyword)` — `forget_memory` est redevenu un simple wrapper fin, comme `save_memory`/`read_memory`.
- Fix Minor 1 : `test_restricted_and_read_only_sets_are_disjoint` ajouté (un outil dans les deux ensembles sauterait silencieusement la confirmation en mode "demander", `_READ_ONLY_TOOLS` étant vérifié en premier).
- Fix Minor 2 : cas limite le plus risqué couvert — supprimer la seule entrée de la mémoire doit laisser `load_project_memory()` égal à `""`, pas un résidu d'espaces blancs (testé aux deux niveaux : `remove_entries_matching` directement et `forget_memory` bout en bout).
- Point non bloquant laissé tel quel : `forget_memory` retourne toujours un message de succès même si 0 entrée matchait le mot-clé — convention volontaire identique à `save_memory` sur faits vides (déjà testée/acceptée en Task 2).

Task 3 commit (master) : 5413cf9 (feat: inject project and global memory into each conversation)

Task 3 — écarts vs. code suggéré par le plan :
- Logique de formatage extraite dans une fonction pure `_format_memory_injection(global_mem, project_mem) -> str` (module `input_bar.py`) au lieu de l'inline suggéré par le plan — `_send_message` est fortement couplé à l'état NiceGUI (ui.notify, input_el, refresh…) et n'est pas testable en isolation ; extraire le formatage en fonction pure permet de le couvrir par 4 tests unitaires (`tests/test_input_bar.py`) sans harnais UI.
- Pas de `run.io_bound` autour de `load_global_memory()`/`load_project_memory()` malgré la leçon du widget git sidebar (Phase 2.1) sur le blocking I/O dans l'event loop NiceGUI : vérifié empiriquement que `load_global_config()`/`load_folder_config()` (juste au-dessus dans la même fonction `_send_message`) font déjà des `path.read_text()` synchrones non enveloppés — un `subprocess` git (le cas qui avait motivé le fix précédent) a un coût d'ordre de grandeur différent (spawn de process, dizaines de ms à secondes) qu'une lecture de petit fichier markdown local (cache OS, sub-ms). Envelopper cette lecture dans `run.io_bound` aurait été incohérent avec le pattern déjà établi juste à côté et n'aurait rien résolu de réel.
- Pas de cap de taille sur le contenu de mémoire injecté (le plan n'en suggère pas non plus, et `read_memory()` de la Task 2 n'en a pas non plus) — laissé identique au comportement de la Task 2 par cohérence ; signalé comme risque de croissance non bornée à surveiller si la Task 5 (learnings) ajoute un deuxième bloc système sans cap non plus.

Task 4 commits (master) : 78d9600 (feat: real LLM-based compaction, extraction des 3 helpers purs + fix critique `await trigger_compact()` manquant au 2e call site), 5b8d91c (fix follow-up post code-review)

Task 4 — bug critique anticipé avant implémentation :
- `trigger_compact` devient `async def` ; un 2e site d'appel (`input_bar.py:467`, à l'intérieur d'un `async def _send_message` déjà) appelait la fonction de façon synchrone (bare call). Sans `await`, cela crée silencieusement une coroutine jamais exécutée — l'auto-compact se serait cassé sans aucune erreur visible. Corrigé dès l'implémentation initiale, vérifié indépendamment par le spec reviewer (diff pre/post commit).

Task 4 — review qualité (1er passage, commit 78d9600) → "Needs fixes", 4 problèmes Importants, tous corrigés en 5b8d91c et re-vérifiés indépendamment (verdict "Approved") :
1. Race de perte de messages : `history_text` était snapshotté depuis `state.messages[:-2]` avant le `await run.io_bound(...)` (qui cède le contrôle sur l'event loop mono-thread NiceGUI), mais la réassemblée finale relisait `state.messages[-2:]` *après* l'await — perdant silencieusement tout message ajouté pendant l'attente. Fix : un seul `snapshot = list(state.messages)` pris une fois ; `history_text` ET `tail = snapshot[-2:]` dérivent tous deux de ce même snapshot, avant l'await.
2. Aucune garde de ré-entrance : `trigger_compact` accessible à la fois par le bouton manuel et le déclenchement auto après envoi de message, sans rien empêchant deux exécutions concurrentes (aggravant le point 1 et risquant une double écriture dans la mémoire projet). Fix : flag module-level `_compact_in_progress`, vérifié en entrée (retour anticipé + notify si déjà en cours), remis à `False` dans un `finally` couvrant tout le corps — vérifié qu'aucun chemin de sortie (y compris le nouveau retour anticipé sur résumé vide) ne peut laisser le flag bloqué à `True`.
3. No-op silencieux sur résumé vide : si le LLM renvoyait `""`, le bloc `if summary:` était sauté sans aucun retour utilisateur. Fix : branche explicite `if not summary:` avec `ui.notify(..., type="negative")` + retour.
4. Portée du `try` trop large : englobait aussi les appels de refresh/notify après succès, donc un échec de refresh après une summarization LLM réussie déclenchait à tort le message "LLM indisponible". Fix : `try` resserré autour du seul appel LLM + extraction du résumé ; mutation d'état, `append_to_project_memory` et refresh/notify de succès sortis du bloc.
Tests : 4 nouvelles classes dans `test_context_bar.py` (garde de ré-entrance, résumé vide jamais silencieux, snapshot de la queue résistant à une croissance concurrente pendant l'await, régression du fallback LLM-indisponible) — vérifiées par le re-reviewer comme exerçant réellement les scénarios (pas de mock qui neutraliserait ce qui est testé). Suite complète : 259 passed / 3 failed, mêmes échecs pré-existants sans rapport (confirmés via `git stash`).

Point non bloquant relevé en re-review : fichier `scratchpad_base_context_bar.py` à la racine du repo, non tracké, non créé par l'implémenteur (probablement résiduel d'une session antérieure) — laissé tel quel, à nettoyer à l'occasion.

Task 5 commit (master) : feat: add adaptive learning system with JSONL storage and injection (Phase 15)

Task 5 — écarts vs. code suggéré par le plan (bug critique identifié avant implémentation, voir lessons.md) :
- `GLOBAL_LEARNINGS_PATH = Path.home() / ".openagent" / "learnings.jsonl"` du plan était une **constante de module** calculée une seule fois à l'import — aucun test suggéré par le plan ne la monkeypatchait, donc `delete_learning`/`load_learnings` appelés sans `project_folder` (ou avec, puisque `delete_learning` du plan boucle aussi sur `GLOBAL_LEARNINGS_PATH` en plus du chemin projet) auraient lu/réécrit le vrai `~/.openagent/learnings.jsonl` du poste de développement à chaque run de test. Remplacée par `_global_learnings_path() -> Path`, une fonction, exactement comme `project_memory._global_memory_path` (Task 1) — chaque test qui touche la portée globale la monkeypatche vers `tmp_path`.
- `delete_learning` du plan construisait `paths = [_learnings_path(project_folder), GLOBAL_LEARNINGS_PATH]` sans dédupliquer : quand `project_folder is None`, `_learnings_path(None)` retourne déjà le chemin global, donc la liste contenait deux fois le même `Path` → lecture+réécriture redondante du même fichier. Dédupliqué explicitmeent (`if global_path not in paths`) dans `load_learnings` et `delete_learning`.
- Mêmes conventions déjà établies en Task 1 répliquées ici : `try/except OSError` en lecture (retour `[]`) et en écriture (échec silencieux) sur `save_learning`/`_read_learnings_file`/`delete_learning` ; `newline="\n"` explicite sur l'écriture JSONL (append en mode texte avec `open(..., newline="\n")`, et `Path.write_text(..., newline="\n")` dans `delete_learning`).
- Pas de garde no-op sur mistake/correction vides dans `new_learning`/`save_learning` (contrairement à `append_to_project_memory` en Task 1) : à la différence de la mémoire projet, aucun outil `@tool` agent-facing n'est ajouté dans cette tâche (explicitement hors scope du plan) — il n'existe donc pas encore de chemin où un LLM pourrait appeler `save_learning(mistake="")` en argument libre ; de plus une entrée `confirmed=False` par défaut n'est de toute façon jamais injectée (`load_learnings(confirmed_only=True)`). Un garde spéculatif sans point d'entrée réel aurait été de la sur-ingénierie ; à revisiter si un futur outil `save_learning`/`confirm_learning` est ajouté.
- Injection dans `input_bar.py` : bloc système additionnel ajouté après le bloc mémoire (Task 3), sans toucher au code existant — suit exactement le pattern `if memory_injection: history = [...] + history`, avec `format_learnings_for_injection` appelé directement (pas de wrapper pur supplémentaire créé dans `input_bar.py`, puisque `format_learnings_for_injection` est déjà la fonction pure testée dans `test_learnings.py`). Aucun nouveau test ajouté à `test_input_bar.py` en conséquence (pas de nouvelle logique pure introduite dans ce fichier).

Tests : 32 tests dans `tests/test_learnings.py` (création/troncature, save/load roundtrip, filtre `confirmed_only`, dédup projet+global par id, isolation du chemin global via monkeypatch — y compris un test explicite pointant `Path.home()` vers un tmp_path vide pour vérifier qu'aucune exception n'est levée et que rien n'est lu du vrai poste —, dégradation OSError en lecture/écriture/suppression, lignes JSON malformées ignorées, formatage d'injection avec cap à 20 entrées). Suite complète : 291 passed / 3 failed, mêmes échecs pré-existants sans rapport (`test_context_limit.py::test_ctx_limits_has_all_providers`, `test_loop_detector.py::TestLoopDetectorSameFileEdit::test_interleaved_tool_resets_file_streak`, `test_utils.py::TestParseMentions::test_email_like_not_captured`).

### Review finale holistique — 2 bugs CRITIQUES corrigés (2026-08-02)

- [x] Bug 1 (CRITIQUE) — le contenu système injecté n'atteignait jamais le LLM (mécanisme central du plan = code mort)
- [x] Bug 2 (CRITIQUE) — la compaction tournait avec TOUS les outils bindés et zéro contrôle de permission

**Bug 1 — diagnostic.** `input_bar._send_message` préfixait trois blocs `{"role": "system", ...}` à l'historique (custom_prompt du dossier — antérieur au plan —, mémoire Task 3, learnings Task 5). Ces dicts devenaient des `SystemMessage` via le reducer `add_messages`, puis `trim_message_history` (`context/messages.py:33`) les supprimait *inconditionnellement* à chaque tour, et `agent_node` reconstruisait son unique `SystemMessage` à partir de `system_prompt` + `load_project_instructions(cwd)` seulement. Les Tasks 3 et 5 étaient donc 100 % inertes à l'exécution (et le custom_prompt l'était déjà avant ce plan — d'où le fait que personne n'avait remarqué le comportement de `trim_message_history`).

**Bug 1 — correctif.** Nouveau module `openagenticskyzer/context/system_context.py`, seul point d'assemblage du contexte dynamique, chargé *dans* `agent_node` depuis le `cwd` de la closure — exactement le pattern déjà éprouvé par `load_project_instructions` (fiable parce que `input_bar` fait `os.chdir(state.active_folder)` juste avant chaque `build_agent`, et que `build_agent` capture `cwd = os.getcwd()`). Ordre du prompt système effectif : instructions projet → custom_prompt du dossier → mémoire (globale puis projet) → leçons apprises → prompt statique. `agent_node` se réduit à `build_effective_system_prompt(cwd, system_prompt)`. Le câblage mort de `input_bar.py` est supprimé (y compris `_format_memory_injection`, déplacée en `system_context.format_memory_injection`), remplacé par un commentaire expliquant pourquoi l'injection par message système ne doit pas être réintroduite ; même avertissement ajouté dans la docstring de `trim_message_history`.

**Bug 1 — caps de taille** (finding "Important — croissance non bornée" de la même review, devenu réel dès lors que le contenu atteint vraiment le LLM) : plafonds posés au site d'injection (`system_context.py`) et non dans les fonctions de chargement, car `read_memory` (outil agent) doit continuer à voir la mémoire complète. `_MAX_MEMORY_CHARS = 4000` **par portée** (une mémoire globale démesurée n'évince pas la mémoire projet), `_MAX_CUSTOM_PROMPT_CHARS = 8000`, `_MAX_LEARNINGS_CHARS = 6000`, plus un plafond global `_MAX_TOTAL_CHARS = 20000` sur le préfixe assemblé. Écart assumé vs. `project_instructions._MAX_CHARS` : la mémoire est tronquée **par le début** (`_truncate_tail`), pas par la fin — `memory.md` est un store append-only horodaté, alimenté entre autres par la réécriture du résumé de `trigger_compact`, donc les entrées récentes sont les plus pertinentes ; tronquer par la fin y aurait gardé les faits les plus vieux.

**Bug 2 — diagnostic et correctif.** `trigger_compact` appelait `build_agent(mode="ask", ...)` sans `permission_manager` ; `mode` n'est qu'une phrase de prompt et ne restreint aucun outil, donc toute la surface `_ALL_TOOLS` était bindée et `build_graph` montait un `ToolNode(_ALL_TOOLS)` sans aucun contrôle — déclenché automatiquement et sans surveillance par l'auto-compact, sur une entrée dérivée de l'historique (contenu web/fichiers possiblement porteur d'injection de prompt). Correctif : paramètre `tools: list | None = None` sur `build_agent` (défaut `None` = `_ALL_TOOLS`, comportement CLI/chat inchangé), `trigger_compact` passe `tools=[]`. Dans `build_graph` : `bound_model = model.bind_tools(tools) if tools else model` (on ne fait *pas* `bind_tools([])`, qui poserait `tools: []` dans la requête — rejeté par certains providers) et la sélection du nœud d'outils teste `if not tools` **en premier**, avant `permission_manager`, pour qu'une liste vide soit structurellement inexécutable quel que soit le reste.

**Tests** (`tests/test_system_context.py` 28 tests, `tests/test_agent.py` 8 tests, +1 classe dans `test_context_bar.py`) : le test central capture le `SystemMessage` réellement passé à `model.invoke` et vérifie que mémoire projet/globale, custom_prompt et learnings confirmés s'y trouvent (et qu'un learning non confirmé n'y est pas) — plus l'invariant « toujours un seul SystemMessage » et la dégradation gracieuse sur erreur I/O. Côté outils : `bind_tools` jamais appelé avec une liste vide, `_noop_tool_node` câblé même avec un `permission_manager`, `build_agent()` par défaut conserve `_ALL_TOOLS`. **Vérification empirique de la valeur des tests** : `git stash` du seul dossier `openagenticskyzer/` (tests conservés) → 9 des nouveaux tests échouent contre l'ancien code et passent contre le correctif.

`tests/test_input_bar.py` supprimé (ne testait que `_format_memory_injection`, elle-même supprimée de `input_bar.py`) ; ses 4 cas sont repris et étendus dans `test_system_context.py`. Ajout de `tests/conftest.py` : fixture autouse pointant `Path.home()` vers un tmp dir — devenu nécessaire parce que tout test construisant un `agent_node` lit maintenant `~/.openagent/memory.md` et `~/.openagent/learnings.jsonl` ; sans ça la suite serait verte sur une machine vierge et rouge sur un poste ayant réellement utilisé l'app. C'est la classe de bug « chemin global `Path.home()` non isolé » relevée deux fois dans lessons.md, traitée cette fois une bonne fois pour toutes au niveau de la suite.

Suite complète : 325 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_context_limit.py::test_ctx_limits_has_all_providers`, `test_loop_detector.py::TestLoopDetectorSameFileEdit::test_interleaved_tool_resets_file_streak`, `test_utils.py::TestParseMentions::test_email_like_not_captured`), aucune régression.

## Plan 2026-04-27-artifacts-content — EN COURS

- [x] Task 1 — Extraction d'artifacts (`_extract_artifact`), champs `AppState`/`ConversationBranch`, composant `artifact_panel.py`

Task 1 commit (master) : voir `git log` (feat: add artifact panel HTML/SVG/Mermaid + state fields, Phase 3.1)

Task 1 — écart vs. code suggéré par le plan (bug identifié avant implémentation, cf. lessons.md) :
- Le plan construisait l'attribut `srcdoc` de l'iframe HTML comme un template literal JavaScript entre backticks (`srcdoc=\`{escaped}\``) avec un échappement de type chaîne JS (`.replace("\\", "\\\\").replace("\`", "\\\`")`). `ui.html(...)` rend du HTML brut, pas du JS : les backticks ne sont pas des guillemets d'attribut HTML valides (HTML invalide en sortie), et cet échappement ne neutralise ni `"` ni `<`, donc un artifact HTML généré par l'IA contenant `"><script>...` aurait pu casser l'attribut et injecter du markup dans la page englobante. Remplacé par une fonction pure `_build_iframe_html(content) -> str` (testable sans harnais NiceGUI, suivant la convention déjà établie par `context_bar._build_compact_history_text` etc.) qui construit `srcdoc="..."` entre guillemets doubles standards avec `html.escape(content, quote=True)` — l'échappement HTML réel, adapté au fait que `srcdoc` est reparsé comme document HTML complet par l'iframe une fois décodé par le navigateur.
- 3 tests ajoutés au-delà des 4 suggérés par le plan (`tests/test_artifacts.py`) pour couvrir spécifiquement ce point : guillemet double dans le contenu correctement échappé (`&quot;`), tag `<script>` échappé (`&lt;script&gt;`), et absence de tout `srcdoc=\`` (template literal) dans la sortie.

Tests : 7 tests dans `tests/test_artifacts.py` (4 extraction + 3 échappement iframe). Suite complète : 332 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport, aucune régression.

- [x] Task 2 — Intégration artifact dans `input_bar.py` et `main.py`

Task 2 commit (master) : voir `git log` (feat: wire artifact panel into input_bar + main layout, Phase 3.2)

Task 2 — écarts vs. code suggéré par le plan :
- Step 1 (`input_bar.py`) : import de `artifact_panel`/`_extract_artifact` fait au niveau module (comme `model_modal.open_model_modal` juste au-dessus), pas en import local/différé — vérifié que `artifact_panel.py` n'importe que `nicegui`, `html`, `re` et `state.py`, donc aucun risque de cycle avec `input_bar.py` (contrairement à `chat`/`context_bar`, importés localement dans `_send_message` pour d'autres raisons). Le déclenchement lui-même est placé à l'intérieur du `if ai_text:` existant (juste après `state.messages.append(...)`), pas après — pour ne s'exécuter que quand un message AI a réellement été ajouté, pas à chaque appel.
- Step 2 (`main.py`, injection mermaid.js) : **aucun changement de code**. `main_page()` charge déjà mermaid.js et appelle `mermaid.initialize({startOnLoad: false, theme: 'dark'})` via son mécanisme existant vendor-local-avec-fallback-CDN (`_v()` + bloc `ui.add_head_html` lignes ~167-177), dont dépend déjà `artifact_panel.py` (Task 1, `mermaid.init(...)` supposant mermaid déjà initialisé). Ajouter le second `<script src=".../mermaid.min.js">` + `mermaid.initialize(...)` littéral du plan aurait chargé mermaid une deuxième fois depuis le CDN (en ignorant le cache vendor local) et ré-initialisé la librairie deux fois — risque de conflit/avertissement de double-init pour aucun bénéfice. Précondition du plan déjà satisfaite, vérifiée par lecture du code existant.
- Step 3 (`main.py`, layout) : pas de `ui.row()`/`ui.column()` introduits comme le suggérait le pseudocode du plan — `artifact_panel()` ajouté comme troisième enfant sibling de `render_sidebar()` et du div-colonne de chat, à l'intérieur du div "Zone principale" déjà `display:flex;flex-direction:row` existant. `artifact_panel()` pose déjà son propre `width:400px;flex-shrink:0` (Task 1), donc aucun wrapper supplémentaire n'était nécessaire.

Test : pas de nouveau test ajouté — le câblage du Step 1 compose uniquement `_extract_artifact` (déjà testé par 7 tests dans `test_artifacts.py`, Task 1) avec une affectation d'attributs triviale (`state.artifact_type, state.artifact_content = artifact`) ; aucune nouvelle logique pure n'est introduite dans `input_bar.py`, même précédent que Task 3/Task 5 du plan mémoire (`_format_memory_injection` avait justifié un test séparé parce qu'elle contenait du vrai formatage ; ici il n'y a rien à formater). Vérification manuelle : import des deux modules modifiés sans erreur (pas de cycle d'import), et lecture du chemin de code confirmant que `artifact_panel.refresh()` suit le même pattern déjà éprouvé que `chat_messages.refresh()`/`context_bar.refresh()` dans le même fichier.

Suite complète : 332 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_context_limit.py::test_ctx_limits_has_all_providers`, `test_loop_detector.py::TestLoopDetectorSameFileEdit::test_interleaved_tool_resets_file_streak`, `test_utils.py::TestParseMentions::test_email_like_not_captured`), aucune régression.

Fix post-review Task 2 (commit `32d7436`) : la revue qualité a relevé que `state.artifact_type/artifact_content/show_artifact` n'étaient jamais réinitialisés aux 3 endroits où `state.messages` est remplacé en bloc (`sidebar.py:activate_folder` au changement de dossier, `settings.py` effacement d'historique et retrait de dossier). Avant Task 2 c'était un état mort inoffensif ; Task 2 le rend atteignable — changer de dossier ou effacer l'historique laissait le panneau d'artifact ouvert avec un contenu déconnecté de la conversation affichée. Corrigé en réinitialisant les 3 champs + `artifact_panel.refresh()` aux 3 sites, suivant le pattern local-import-dans-try/except déjà utilisé à chacun. Suite complète après fix : 332 passed / 3 failed (mêmes échecs pré-existants), aucune régression.

- [x] Task 3 — Bibliothèque de prompts (`storage.py`, `components/prompt_library.py`, `input_bar.py`)

Task 3 commit (master) : b8480ec (feat: add prompt library (storage + picker popup + input bar wiring), Phase 3.3)

Task 3 — bug identifié dans le plan avant implémentation (voir lessons.md pour la classe de bug générique "callable non exposé par une closure") : le Step 5 du plan fait appeler `prompt_dlg.open()` à `input_bar.py`, mais `prompt_dlg` n'est défini nulle part — `render_prompt_picker` (Step 4) crée son `ui.dialog()` comme variable locale `dlg` de sa propre closure et ne retourne que le `ui.button`, sans aucun moyen pour l'appelant de déclencher l'ouverture depuis l'extérieur. Corrigé en faisant retourner à `render_prompt_picker` un tuple `(button, open_picker)` où `open_picker` est la méthode liée `dlg.open` ; `input_bar.py` capture `_prompt_btn, _open_prompt_picker = render_prompt_picker(input_el)` et appelle `_open_prompt_picker()` dans le handler de détection `/`, au lieu du `prompt_dlg.open()` inexistant du plan.

Task 3 — autres écarts vs. code suggéré par le plan :
- `load_prompts()` : le plan suggère `except Exception`, remplacé par `except (json.JSONDecodeError, OSError)` pour suivre exactement la convention déjà établie par `load_folder_config`/`load_global_config` juste au-dessus dans le même fichier (Exception nue utilisée seulement par les fonctions plus anciennes `load_chat_history`/`load_folder_index`) — `_prompts_path()`/`load_prompts()`/`save_prompts()` sont un miroir volontaire de `_folder_config_path()`/`load_folder_config()`/`save_folder_config()`.
- Détection `/` câblée via `input_el.on("keydown", _check_slash_trigger)` (event binding Python-side de NiceGUI, `event.args.get("key")`), un mécanisme séparé et indépendant du bloc JS brut existant (`ta.addEventListener('keydown', ...)` pour Enter-to-send/resize) — vérifié empiriquement que `Element.on(type, handler, args=None)` envoie par défaut toutes les propriétés sérialisables de l'événement (lecture du docstring source de `nicegui/element.py` dans l'environnement du projet), donc `event.args["key"]` est bien peuplé sans configuration supplémentaire ; le bloc JS existant n'a pas été touché.
- Bouton ✦ placé juste après `model_button()` dans la même `ui.row()` (choix de placement mineur, non prescriptif dans le plan).

Tests : 2 tests ajoutés à `tests/test_artifacts.py` (`test_load_prompts_returns_defaults`, `test_save_and_load_prompts`) — confirmés en échec (`ImportError`) avant implémentation. Total du fichier : 9/9 passed (7 précédents de Task 1 + ces 2). Suite complète : 334 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_context_limit.py::test_ctx_limits_has_all_providers`, `test_loop_detector.py::TestLoopDetectorSameFileEdit::test_interleaved_tool_resets_file_streak`, `test_utils.py::TestParseMentions::test_email_like_not_captured`), aucune régression. Note : le plan indique "Attendu : 6 PASS" pour `test_artifacts.py`, chiffre obsolète calculé avant que Task 1 n'ajoute 3 tests supplémentaires (échappement HTML du srcdoc) — 9/9 est le total réel attendu et observé.

`artifact_panel.py` et `state.py` non touchés (hors scope de cette tâche).

Task 3 — review qualité follow-up (commit `e7ce3b1`), 3 problèmes corrigés :
1. **Bloquant** — le dialog de `render_prompt_picker` était `persistent` sans aucun bouton de fermeture ; comme la picker peut s'ouvrir par accident (taper `/` en premier caractère d'un message vide), un utilisateur pouvait rester bloqué sans autre issue que de cliquer un template dans son message. Corrigé : suppression de `dlg.props("persistent")` (ESC/clic backdrop ferment déjà, comme la plupart des autres dialogs de l'app) + ajout d'un bouton "✕" explicite en en-tête, stylé comme celui d'`artifact_panel.py` (`w-6 h-6 bg-transparent text-gray-500 hover:text-white text-xs`).
2. **Important** — `_apply` dérivait `{filename}` par un split manuel (`(state.active_folder or "").replace("\\", "/").split("/")[-1] or "projet"`), qui retombe silencieusement sur "projet" pour tout chemin à séparateur final (`"D:\projects\myapp\"`) ou une racine de lecteur (`"D:\"`) — cas réaliste vu que le champ dossier de `sidebar.py` est du texte libre où un chemin Windows collé traîne souvent un `\` final. Corrigé en réutilisant `Path(state.active_folder).name`, le pattern déjà correct utilisé ailleurs dans `sidebar.py` (`activate_folder`, `sidebar_list`) pour exactement ce problème. Vérifié empiriquement : `Path("D:\\projects\\myapp\\").name == "myapp"` (bug réellement corrigé), `Path("D:\\").name == ""` (vrai cas limite racine de lecteur, repli sur "projet" toujours correct).
3. **Important** — `storage.load_prompts()` ne vérifiait que `isinstance(data, list)`, pas la forme des éléments : un `prompts.json` JSON-valide mais corrompu (ex. `["not", "a", "dict"]`) se chargeait sans erreur puis plantait `prompt_library._filter()` avec un `TypeError` brut dès l'ouverture de la picker (`p["name"]` sur une chaîne). Corrigé en renforçant la validation pour exiger que chaque élément soit un dict avec au moins `id`/`name`/`template`, sinon repli sur `DEFAULT_PROMPTS.copy()`.

Tests : nouveau test `test_load_prompts_falls_back_on_malformed_shape` ajouté à `tests/test_artifacts.py` (style `tmp_path`/`monkeypatch`, cohérent avec `test_save_and_load_prompts` juste au-dessus). `tests/test_artifacts.py` : 10/10 passed (9 précédents + 1 nouveau). Suite complète : 335 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_ctx_limits_has_all_providers`, `test_interleaved_tool_resets_file_streak`, `test_email_like_not_captured`), aucune régression.

Les 3 points marqués "Notes only / hors scope" par la review (style `.on("update:model-value")`, `_filter()` relisant le disque à chaque frappe, shallow-copy de `DEFAULT_PROMPTS`, style de mocking des 2 tests existants) laissés tels quels, conformément au périmètre de ce fix pass.

- [x] Task 4 — Export de conversation (`openagenticskyzer/app/exporter.py`, `openagenticskyzer/app/main.py`)

Task 4 commit (master) : voir `git log` (feat: add conversation export markdown/html/json + top bar menu, Phase 3.4)

Task 4 — écarts vs. code suggéré par le plan (2 bugs identifiés avant implémentation) :
1. **Double-échappement HTML dans `export_html()`.** Le plan construisait le rendu d'un message AI en échappant tout `m.content` une première fois (`_html.escape(m.content)`), PUIS cherchait les blocs de code fencés par regex *dans cette chaîne déjà échappée* et ré-échappait le groupe de capture (déjà échappé) une deuxième fois — un `<` du code devenait `&lt;` à la 1re passe puis `&amp;lt;` à la 2e, rendu tel quel (littéralement `&lt;`) par le navigateur au lieu d'être décodé en `<`. Corrigé en ajoutant `_render_ai_content(raw: str) -> str` dans `exporter.py` : découpe le texte **brut** (non échappé) en segments code/non-code via `re.split` sur le fence regex, PUIS échappe chaque segment exactement une fois. Modèle suivi : `artifact_panel._build_iframe_html` (Task 1), qui applique déjà la même discipline « échapper une fois, au bon endroit » pour l'attribut `srcdoc`.
2. **Emplacement du bouton Export — `chat.py` vs `main.py`.** Le plan disait d'ajouter le bouton "dans le header du chat (row avec le label '💬 Chat')" — cette row n'existe nulle part dans le codebase (`render_chat()` dans `chat.py` est uniquement un `scroll_area` contenant `chat_messages()` + `permission_banner()`, aucun header, aucun label "💬 Chat" trouvé par grep). `chat.py` n'a donc pas été touché. Le bouton + menu (logique du plan reprise à l'identique dans `_do_export`) a été câblé dans `main.py`, dans le top bar global existant, juste après `_dl_lbl = make_downloads_top_btn()` et avant le bouton `⚙️` — c'est l'endroit où l'app place déjà ses actions globales (téléchargements, réglages). Stylé pour matcher `make_downloads_top_btn` (`h-7 px-2 bg-gray-900 border border-gray-800 text-gray-500 text-xs rounded` + `ui.label` interne) plutôt que les classes `text-xs text-gray-500 bg-transparent hover:text-gray-300` du plan, pour rester visuellement cohérent avec le bouton juste à côté.

Écart mineur additionnel (convention déjà établie, pas un bug du plan) : `newline="\n"` explicite ajouté sur les 3 `Path.write_text(...)` de `exporter.py`, suivant la convention Windows CRLF déjà appliquée dans `context/project_memory.py`/`context/learnings.py` (Task 1/5 du plan mémoire) plutôt que le `write_text` nu du plan.

Tests : 3 tests ajoutés à `tests/test_artifacts.py` (`test_export_markdown`, `test_export_json` — les 2 du plan — plus `test_export_html_escapes_code_block_exactly_once`, régression ciblée sur le bug 1 : construit un message AI avec un bloc de code contenant `<`/`>`/`"`, vérifie la forme échappée une seule fois `&lt;`/`&quot;`/`&gt;` présente et la forme doublement échappée `&amp;lt;`/`&amp;quot;`/`&amp;gt;` absente). Les 3 nouveaux tests confirmés en échec (`ModuleNotFoundError: openagenticskyzer.app.exporter`) avant création du module. `tests/test_artifacts.py` : 13/13 passed (10 précédents + ces 3). Note sur le chiffre attendu : le plan indiquait "Attendu : 8 PASS" (obsolète, calculé avant les Tasks 1/3), le brief de cette tâche indiquait "12" (10 + les 2 tests du plan) — le total réel est 13 car un 3e test (régression Bug 1) a été explicitement demandé en plus des 2 du plan.

Suite complète : 338 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_context_limit.py::test_ctx_limits_has_all_providers`, `test_loop_detector.py::TestLoopDetectorSameFileEdit::test_interleaved_tool_resets_file_streak`, `test_utils.py::TestParseMentions::test_email_like_not_captured`), aucune régression (335 + 3 nouveaux = 338, cohérent avec le compte de `test_artifacts.py`).

`artifact_panel.py`, `prompt_library.py` et `state.py` non touchés (hors scope de cette tâche).

- [x] Task 5 — Édition de messages et régénération (`chat.py`, `input_bar.py`)

Task 5 commit (master) : voir `git log` (feat: edit messages + regenerate last AI response, Phase 8.1)

Task 5 — écart vs. code suggéré par le plan (lacune d'architecture identifiée avant implémentation) :
- Le pseudocode du plan fait appeler `_edit_message(idx, input_el)` / `_regenerate(input_el, send_btn)` depuis des boutons définis dans `chat.py`, comme si `input_el`/`send_btn` y étaient accessibles — ils ne le sont pas : ce sont des variables locales de la closure `render_input_bar()` dans `input_bar.py`, et `state.py` (le singleton global de l'app) ne contient que des données, jamais de références d'éléments UI (ça aurait été un nouveau pattern, pas un pattern établi). Corrigé en ajoutant un singleton module-level `_input_refs: dict` dans `input_bar.py`, peuplé une fois juste après la création de `send_btn`/`send_lbl` dans `render_input_bar()` — sûr ici parce que le process ne sert qu'un seul client NiceGUI à la fois (`_LOCK_PORT` dans `main.py`), même principe que `_GIT_STATUS_CACHE` de `sidebar.py`. `edit_message(idx)` et `regenerate()` vivent dans `input_bar.py` (lisent `_input_refs`), `chat.py` expose seulement deux triggers fins (`_trigger_edit`/`_trigger_regenerate`) qui font un import différé de `input_bar` pour éviter tout risque de cycle au niveau module — même convention que l'import différé de `chat_messages`/`permission_banner` déjà fait par `_send_message` dans `input_bar.py`.
- `regenerate()` ne retente pas de rattacher les images (`msg.images`) du message utilisateur original — ne récupère que `.content`, comme le design d'origine du plan ; limitation connue et acceptée, pas un bug.

Tests : le test suggéré par le plan (`test_edit_message_truncates_history`) était un no-op — il tranchait `state.messages` lui-même et vérifiait sa propre découpe, sans jamais appeler de fonction du code testé (aurait passé identiquement si `edit_message`/`regenerate` étaient supprimées). Remplacé par 3 tests unitaires réels sur `_find_last_user_index` (la seule logique pure de cette fonctionnalité — `edit_message`/`regenerate` restent non testés unitairement, couplés à NiceGUI, même limitation documentée que `_send_message` déjà en Task 3/4). `tests/test_artifacts.py` : 17/17 passed (14 précédents + 3 nouveaux). Suite complète : 342 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_ctx_limits_has_all_providers`, `test_interleaved_tool_resets_file_streak`, `test_email_like_not_captured`), aucune régression.

- [x] Task 6 — Palette de commandes Ctrl+K (`components/command_palette.py`, `main.py`, `input_bar.py`, `sidebar.py`)

Task 6 commit (master) : voir `git log` (feat: command palette Ctrl+K wired to 8 real actions, Phase 8.2)

Task 6 — 3 bugs du pseudocode du plan corrigés avant implémentation (voir lessons.md) :
1. `e.ctrl` n'existe pas sur `KeyEventArguments` (attributs réels : `.action.keydown/.keyup/.repeat`, `.key`, `.modifiers.ctrl/.alt/.meta/.shift`, vérifié par introspection dans le venv du projet) — aurait levé `AttributeError` au premier appui de touche. De plus, sans filtrer sur `.action.keydown`, le handler se serait déclenché deux fois par appui (keydown + keyup, tous deux écoutés par défaut). Corrigé : `if e.action.keydown and e.key == "k" and e.modifiers.ctrl`.
2. `ui.keyboard()` ignore par défaut les touches tapées pendant que le focus est sur un `input/select/button/textarea` (paramètre `ignore`, défaut `['input', 'select', 'button', 'textarea']`, vérifié par introspection de signature) — le champ de saisie principal du chat étant un `ui.textarea`, Ctrl+K n'aurait jamais fonctionné pendant l'usage normal de l'app. Corrigé : `ui.keyboard(on_key=_on_key, ignore=[])`.
3. Binding de recherche non conforme à la convention déjà établie (`model_modal._on_search` : `search_input.on_value_change(handler)`, pas l'event Vue/Quasar brut `search_input.on("update:model-value", ...)` suggéré par le plan). Corrigé : `search_input.on_value_change(lambda e: _filter(e.value or ""))`.

Task 6 — câblage des 8 commandes retenues sur 9 suggérées par le plan :
- 7 fonctions existantes réutilisées via import différé (`open_model_modal`, `render_settings`, `trigger_compact` via wrapper synchrone `asyncio.ensure_future`, comme `_trigger_regenerate` en Task 5).
- `open_folder_prompt` (sidebar.py) : était une closure locale de `render_sidebar()`, remontée au niveau module (même corps, juste dé-indentée) pour être importable ; `render_sidebar()` référence désormais la même fonction module-level pour son propre bouton.
- `_clear_history`, `_show_memory`, `_export_conversation` : pas de fonction standalone préexistante pour l'intention exacte de la commande palette — créées dans `command_palette.py` en réutilisant les patterns déjà établis (dialog de confirmation façon `settings.py::_confirm_delete` pour `_clear_history`, `load_project_memory` déjà existant affiché dans un simple dialog pour `_show_memory`, 3 boutons appelant `main._do_export(fmt)` en import différé — obligatoire ici car `main.py` importe `command_palette.py` au niveau module, un import module-level inverse créerait un cycle — pour `_export_conversation`).
- `_open_prompts` : réutilise le callable déjà créé par `render_prompt_picker(input_el)` dans `input_bar.py` (pas de second appel, qui aurait dupliqué le dialog) — exposé via le singleton `_input_refs` déjà existant (Task 5) : `_input_refs["open_prompt_picker"] = _open_prompt_picker` ajouté juste après l'appel existant.
- **9e commande "🔍 Rechercher" retirée** — aucune fonctionnalité de recherche dans les conversations n'existe nulle part dans le codebase (vérifié par grep exhaustif), et en improviser une aurait été hors scope (palette de commandes, pas moteur de recherche). Convention déjà établie dans ce projet (voir lessons.md, précédent Task 3/5) : ne pas exposer une entrée dont l'action serait `None`, silencieuse au clic.

Tous les imports cross-module de `command_palette.py` sont différés (à l'intérieur des fonctions), y compris vers `main.py` — vérifié qu'aucun import n'est fait au niveau module en dehors de `nicegui.ui`, malgré le fait que `main.py` importe ce module au niveau module (import à sens unique, pas de cycle).

Tests : logique de matching extraite en fonction pure `_match_commands(commands, query)` (plafond 8 résultats, insensible à la casse, sur label OU description) — le pseudocode du plan ne proposait aucun test. 5 tests ajoutés à `tests/test_artifacts.py` (query vide retourne tout, match insensible à la casse sur le label, match sur la description seule, aucun match retourne liste vide, plafond à 8 respecté) — chacun appelle réellement `_match_commands`, aucun ne duplique la logique de filtrage pour vérifier sa propre copie. `render_command_palette`/les fonctions d'action restent non testées unitairement, couplées à NiceGUI, même limitation documentée que `_send_message`/`edit_message`/`regenerate`. `tests/test_artifacts.py` : 22/22 passed (17 précédents + 5 nouveaux). Suite complète : 347 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_ctx_limits_has_all_providers`, `test_interleaved_tool_resets_file_streak`, `test_email_like_not_captured`), aucune régression (342 + 5 nouveaux = 347).

Écart mineur sur l'étape 3 du plan (hint Ctrl+K) : le label existant juste en dessous de la barre de saisie (`"Entrée = envoyer · Shift+Entrée / Ctrl+Entrée = nouvelle ligne"`) a été remplacé par le nouveau texte du plan (`"Entrée → envoyer · Shift+Entrée → nouvelle ligne · Ctrl+K → commandes"`) plutôt que d'empiler un second label quasi identique juste à côté — plus lisible, le plan ne précisait pas s'il fallait remplacer ou ajouter.

- [x] Task 7 — Conversation branching et onglets (`chat.py`, `state.py`)

Task 7 commit (master) : voir `git log` (feat: conversation branching (fork) + branch switcher, Phase 8.3)

Task 7 — bug critique identifié dans le pseudocode du plan avant implémentation, corrigé sans l'implémenter tel quel (voir lessons.md pour la classe de bug, et le brief de tâche pour le diagnostic complet) :
- `_fork_from(idx)`/`_switch_branch(branch_id)` du plan remplaçaient `state.messages` par le contenu d'une branche **sans jamais sauvegarder l'état courant nulle part** avant l'écrasement. Comme la branche "main" (`state.current_branch_id == "main"` par défaut) n'a aucun objet `ConversationBranch` qui la représente, forker depuis "main" faisait perdre silencieusement tout le contenu de "main" au-delà du point de fork — aucun endroit dans `AppState` ne le conservait. De plus `_switch_branch` du plan avait un cas `if branch_id == "main": pass` totalement no-op : revenir sur "main" après un fork ne restaurait rien et ne notifiait aucune erreur.
- Corrigé par : (1) nouveau champ `state.main_messages: list` (`state.py`, sous le commentaire `# Branches` existant) qui sert de snapshot de "main" ; (2) `_snapshot_active_branch()` dans `chat.py`, appelée systématiquement en tout début de `_fork_from`/`_switch_branch`, avant toute mutation de `state.current_branch_id` — sauvegarde `state.messages` vers `state.main_messages` si on est sur "main", ou vers l'objet `ConversationBranch` correspondant dans `state.branches` sinon. Ainsi aucune vue (main ou branche) n'est jamais écrasée sans que son contenu ait d'abord été mis en lieu sûr.
- Gardes supplémentaires ajoutées (pas dans le pseudocode du plan, appliquant la leçon déjà tirée en Task 5 sur `edit_message`/`regenerate`, voir lessons.md 2026-08-06) : `_fork_from`/`_switch_branch` retournent immédiatement (no-op) si `state.agent_running` est `True`, et le bouton `⑂` suit le même pattern d'affichage conditionnel (`not state.agent_running`, groupe hover `opacity-0 group-hover:opacity-100`) que le bouton `✏️` déjà existant — même emplacement, dans la même `ui.row()` que le bouton d'édition des messages utilisateur. `_switch_branch` a aussi un garde `branch_id == state.current_branch_id` (no-op si on reclique la branche déjà active) et un garde défensif sur `branch_id` inconnu (aucun crash, `state.current_branch_id` inchangé).
- `branch_selector()` implémenté comme `@ui.refreshable` (pas de code inline comme suggéré par le plan) — affiché seulement `if state.branches:`, appelé dans `render_chat()` juste avant `ui.scroll_area()` (petit header au-dessus de la liste de messages). Rafraîchi explicitement dans `_fork_from` (nouvelle branche = nouvelle option dans le select) ; pas rafraîchi dans `_switch_branch` (la liste d'options ne change pas, seul le select lui-même — déjà source de l'événement `on_change` — reflète sa propre valeur).

Limitation connue et acceptée (documentée ici comme demandé, pas implémentée) : `state.branches`, `state.current_branch_id` et `state.main_messages` ne sont pas persistés sur disque — `storage.py` n'a aucun support pour ça et ce n'était pas dans le scope du plan. Les branches créées sont donc perdues au redémarrage de l'app (retour silencieux sur "main" au prochain lancement, avec l'historique "main" rechargé depuis `save_chat_history` comme avant cette tâche).

Tests : le test suggéré par le plan (`test_fork_creates_branch`) était un no-op au même sens que celui de Task 5 (voir lessons.md) — il construisait un `ConversationBranch` à la main et l'ajoutait à `state.branches` sans jamais appeler `_fork_from`. Remplacé par 4 tests réels dans `tests/test_artifacts.py`, chacun appelant `_fork_from`/`_switch_branch` importées depuis `openagenticskyzer.app.components.chat` : création de branche avec le bon découpage de messages + bascule de vue ; régression critique sur le bug de perte de données (fork depuis "main" puis retour sur "main" restaure la totalité des 3 messages originaux, pas seulement les 2 forkés) ; no-op des deux fonctions quand `state.agent_running` est `True` ; bascule vers un `branch_id` inconnu sans crash ni changement de `state.current_branch_id`. Note technique découverte en écrivant ces tests : `chat_messages`/`branch_selector` étant des `@ui.refreshable`, appeler `.refresh()` hors d'un contexte NiceGUI actif lève `AssertionError` (`core.loop is not None`) — chaque test monkeypatche `chat_mod.chat_messages.refresh`/`chat_mod.branch_selector.refresh` en no-op pour pouvoir exercer le vrai code de `_fork_from`/`_switch_branch` sans harnais UI complet.

`tests/test_artifacts.py` : 26/26 passed (22 précédents + 4 nouveaux). Suite complète : 351 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_ctx_limits_has_all_providers`, `test_interleaved_tool_resets_file_streak`, `test_email_like_not_captured`), aucune régression (347 + 4 nouveaux = 351).

Task 7 — fix Critical post-review (commit `6ce1a90` → nouveau commit, voir `git log`) :

**Bug trouvé en review qualité, vérifié indépendamment, confirmé exact.** `state.branches`/`state.current_branch_id`/`state.main_messages` n'étaient jamais réinitialisés aux 4 endroits où `state.messages` est remplacé EN DEHORS du flux fork/switch livré dans le commit initial : `sidebar.py::activate_folder` (changement de dossier actif), `command_palette.py::_clear_history._do` (effacement d'historique), `settings.py` (suppression des sessions d'un dossier + retrait d'un dossier de la sidebar). Ces 4 sites réinitialisaient déjà `artifact_type`/`artifact_content`/`show_artifact` avec le commentaire explicite "pour éviter qu'un panneau resté ouvert montre un contenu déconnecté du nouvel historique chargé" — le même raisonnement s'appliquait aux branches mais avait été oublié en implémentant Task 7.

**Scénario de corruption confirmé.** Fork créé sur le dossier A (`state.branches = [B]`, `current_branch_id = B.branch_id`) → changement de dossier vers C via `activate_folder` (`state.messages` devient l'historique de C, mais `branches`/`current_branch_id` restent ceux de A, sélecteur de branches jamais rafraîchi à ce call-site donc toujours visible et pointant sur "Branche 1") → clic sur "🌿 Main" dans le sélecteur → `_switch_branch("main")` : `_snapshot_active_branch()` voit `current_branch_id == B.branch_id` (≠ main), donc écrit `b.messages = state.messages.copy()` — écrasement silencieux du contenu de la branche B (dossier A) avec les messages du dossier C, puis affichage de `state.main_messages` (résidu d'un autre dossier) à la place du chat de C. Mélange silencieux de conversations entre dossiers différents, exactement la classe de bug que le fix "main_messages" du commit initial visait à corriger, restée ouverte pour le cas changement de dossier/effacement d'historique.

**Correctif.** Nouvelle fonction `reset_branches()` dans `chat.py` (pure mutation d'état, pas d'appel NiceGUI : `state.branches = []`, `state.current_branch_id = "main"`, `state.main_messages = []`), appelée aux 4 call-sites juste après le reset existant de `artifact_type`/`artifact_content`/`show_artifact` (import différé, même convention que `chat_messages`/`artifact_panel` à ces mêmes endroits). `branch_selector.refresh()` ajouté dans le même try/except qui appelait déjà `chat_messages.refresh()` à ces 4 sites (import groupé `from ...chat import chat_messages, branch_selector`), pour que le sélecteur de branches disparaisse immédiatement de l'UI après un reset (`branch_selector()` ne s'affiche déjà que `if state.branches:`).

**Trou de couverture de test corrigé en même temps** (issue Important notée par la même review) : aucun des 4 tests initiaux n'exerçait la branche `else` de `_snapshot_active_branch` (sauvegarde vers un `ConversationBranch` de `state.branches`, pas vers `main_messages`) — tous partaient de `current_branch_id == "main"`. Ajout de `test_snapshot_saves_non_main_branch_before_forking_away` : fork main→A, modification de la conversation SUR la branche A, puis fork A→B — vérifie que le contenu à jour de A (avec le message ajouté) est bien sauvegardé dans son `ConversationBranch` avant d'en partir. Ajout de `test_reset_branches_clears_branch_state` : fork puis `reset_branches()`, vérifie `state.branches == []`, `state.current_branch_id == "main"`, `state.main_messages == []`.

Risque mineur noté par la review et volontairement non corrigé (scope) : collision possible sur `branch_id=str(uuid.uuid4())[:8]` (8 caractères tronqués) — négligeable en usage normal (peu de branches par session, app desktop mono-utilisateur) ; corriger aurait été de la sur-ingénierie hors scope.

Fichiers modifiés par ce fix : `openagenticskyzer/app/components/chat.py` (`reset_branches`), `openagenticskyzer/app/components/sidebar.py`, `openagenticskyzer/app/components/command_palette.py`, `openagenticskyzer/app/components/settings.py` (2 call-sites), `tests/test_artifacts.py` (2 nouveaux tests).

Tests : `tests/test_artifacts.py` : 28/28 passed (26 précédents + 2 nouveaux). Suite complète : 353 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_ctx_limits_has_all_providers`, `test_interleaved_tool_resets_file_streak`, `test_email_like_not_captured`), aucune régression (351 + 2 nouveaux = 353).

### Audit final holistique (7 tâches) — 1 bug Critical + 1 Important corrigés (2026-08-07)

- [x] Bug Critical — la persistance disque PRÉEXISTANTE écrasait silencieusement `chat_history.json` avec le contenu de N'IMPORTE QUELLE branche
- [x] Bug Important — l'export de conversation n'indiquait pas quelle vue (main/branche) était exportée

**Bug Critical — diagnostic.** `save_chat_history(folder, messages)` (`storage.py:194`, préexistant au plan branching, sans notion de branche) était appelée sans garde dans `input_bar.py::_send_message` (ligne ~452), après CHAQUE tour de conversation, avec `state.messages` — la vue ACTIVE, main ou une branche selon `state.current_branch_id`. `regenerate()` réutilise `_send_message`, donc le même trou s'applique aux deux points d'entrée. Scénario : fork depuis un message intermédiaire de main (`state.main_messages` garde le contenu complet en RAM, jamais écrit sur disque) → envoi d'un message sur la branche → `save_chat_history` écrase `chat_history.json` avec le contenu tronqué de la branche → tout ce qui suivait le point de fork sur main est perdu définitivement dès le prochain changement de dossier ou redémarrage.

**Bug Critical — correctif.** Design déjà validé (branches = état éphémère en mémoire uniquement, cf. limitation documentée en Task 7 ci-dessus) : ne sauvegarder sur disque QUE quand `state.current_branch_id == "main"`. La garde a été extraite dans une fonction dédiée `_save_main_chat_history()` (`input_bar.py`, juste avant `_send_message`) plutôt que laissée inline — `_send_message` elle-même reste non testable en isolation (fortement couplée à NiceGUI/LLM, même constat déjà documenté pour `trigger_compact` dans `tests/test_context_bar.py`), l'extraction permet de tester le vrai garde sans mocker tout le flux agent. `_send_message` appelle maintenant simplement `_save_main_chat_history()`. Vérifié par grep qu'il n'existe aucun autre call-site de `save_chat_history` dans `openagenticskyzer/app/`.

**Bug Important — correctif.** `exporter.py` exporte `state.messages` (comportement conservé, raisonnable pour une action explicite déclenchée par l'utilisateur — contrairement à la sauvegarde silencieuse en arrière-plan du Bug Critical) mais rien n'indiquait la vue exportée. Ajout de `active_branch_label()` dans `chat.py` (à côté de `_snapshot_active_branch`/`reset_branches`) : retourne `"🌿 Main"` ou le label de la branche active, avec repli défensif sur `"🌿 Main"` si `current_branch_id` ne correspond à aucune branche connue. Câblée aux deux points d'entrée d'export existants : `command_palette.py::_export_conversation` (label `f"Depuis : {label}"` sous le titre du dialog, import différé — `main.py` importe déjà `command_palette` au niveau module, un import inverse créerait un cycle) et `main.py` (menu `⬇` du top bar, label ajouté en tête du menu). Écart mineur vs. l'énoncé : dans `main.py`, `active_branch_label` a été ajoutée au top-level import déjà existant de `chat.py` (`render_chat, chat_messages`) plutôt qu'un import différé dans le corps de la fonction — `main.py` importe déjà `chat.py` au niveau module sans cycle, donc un import différé supplémentaire aurait été redondant ; le menu du top bar restant non-refreshable (commentaire préexistant "évite la destruction du dialog au refresh"), ce label reflète la vue active au moment du rendu initial de la page, pas en live si l'utilisateur change de branche sans recharger — limitation mineure acceptée, cohérente avec le caractère déjà statique de ce menu.

Tests : 5 tests ajoutés à `tests/test_artifacts.py` — 2 sur `_save_main_chat_history` (persiste quand `current_branch_id == "main"`, no-op reproduisant exactement le scénario de perte de données quand on est sur une branche) et 3 sur `active_branch_label` (main, branche connue, id inconnu → repli sur main). `tests/test_artifacts.py` : 33/33 passed (28 précédents + 5 nouveaux). Suite complète : 358 passed / 3 failed — mêmes 3 échecs pré-existants sans rapport (`test_ctx_limits_has_all_providers`, `test_interleaved_tool_resets_file_streak`, `test_email_like_not_captured`), aucune régression (353 + 5 nouveaux = 358).

Fichiers modifiés : `openagenticskyzer/app/components/input_bar.py` (`_save_main_chat_history` + call-site), `openagenticskyzer/app/components/chat.py` (`active_branch_label`), `openagenticskyzer/app/components/command_palette.py`, `openagenticskyzer/app/main.py`, `tests/test_artifacts.py`.

### Lot actif suivant — écarts réels restants NiceGUI → Electron (2026-09-27)

Audit indépendant (sous-agent Explore, lecture systématique de tout `openagenticskyzer/app/**/*.py` vs. tout `electron/`, hors `index_status` et hors catalogue HF/Ollama/LM Studio/llama.cpp déjà écartés) — 9 écarts réels trouvés au-delà des lots déjà livrés. Traités dans cet ordre (du plus petit au plus gros), chacun avec RED-first, preuve Electron réelle, commit/push :

- [x] Tâche 79 — Nettoyage automatique des sessions selon la rétention configurée
  - Python : `storage.py::cleanup_old_sessions` (sessions plus vieilles que `session_retention_days` supprimées), appelé au démarrage (`main.py:535-540`).
  - Electron : le setting `session_retention_days` existe (`core/settings.mts`, `ContextTab.tsx`) mais n'a aucun effet — pas de sessions séparées comme en Python, le modèle Electron est un `.openagent/conversations.json` par dossier (`folders.json` donne `last_used` par dossier). Porté le concept : pour chaque dossier de `folders.json` dont `last_used` dépasse la rétention (0 = jamais), effacer son historique de conversation (garder l'entrée dans l'historique des dossiers, vider seulement les données de conversation). Invoqué au démarrage du worker.

  Implémentation : nouveau `electron/core/cleanup.mts::cleanupOldFolders(folders, retentionDays)`, pure fonction — parcourt `folders.list()`, supprime `conversations.json`/`chat_history.json` (legacy) du `.openagent/` de chaque dossier dont `last_used` dépasse la rétention, ignore silencieusement un dossier disparu du disque (`metadataDirectory` qui échoue), ne touche jamais `folders.json` lui-même. `worker.mjs` l'appelle une fois au démarrage, `await`é avant l'attache du handler de messages (les messages postés avant sont mis en file par `worker_threads`, jamais perdus — même garantie que le reste du worker), avec `session_retention_days` lu depuis `settings.global()`, le tout dans un `.catch(() => {})` pour qu'un `config.json`/`folders.json` corrompu ne fasse jamais planter le démarrage.

  RED-first : `tests/cleanup.test.mts` (4 tests : rétention dépassée, `0` = jamais, dossier disparu sans exception, l'entrée d'historique elle-même survit) échouaient tous sur module absent avant création de `cleanup.mts`. Preuve d'intégration réelle : `tests/worker-cleanup.test.mts` — 2 tests qui font tourner le vrai `worker.mjs` via `worker_threads` (pas de mock), seedent un `folders.json`/`.openagent/conversations.json` réels, puis vérifient après un round-trip `list_folders` que le fichier de conversation a bien été supprimé (rétention par défaut 30j dépassée) ou conservé (`session_retention_days: 0` explicite). Suite complète : `tests/all.mts` 425/425 passent (419 précédents + 6 nouveaux), aucune régression. `tsc --noEmit -p tsconfig.core.json` : aucune nouvelle erreur (les 5 déjà présentes sont antérieures à cette tâche, sans rapport).

  Limite assumée : pas de test Electron réel (visual/packagé) pour cette tâche — c'est une tâche de démarrage silencieuse sans UI propre, déjà entièrement prouvée par le worker réel ci-dessus ; ajouter un harnais Electron complet n'aurait rien vérifié de plus.
- [x] Tâche 80 — Notifications système OS pour tâches longues (>10s)
  - Python : `notifier.py` (`task_started`/`task_finished` via `plyer`), déclenché depuis `input_bar.py`.
  - Electron : aucune trace de l'API `Notification`. Ajouté un timer côté worker autour d'un run `send` ; notification native si le tour dépasse 10s.

  Implémentation : `worker.mjs::runSend` chronomètre chaque tour (`startedAt`) et enrichit l'événement terminal via un helper `finish(kind, extra)` — si la durée dépasse `LONG_RUN_MS` (10000ms par défaut, surchargeable par `OPENAGENT_LONG_RUN_MS` pour les tests, même mécanisme que `OPENAGENT_HOME`), l'événement porte `{longRunning:true, durationMs}`. `done` inclut aussi un `summary` (dernier message assistant, 100 premiers caractères, repli sur "Tâche terminée" — même logique que `notifier.py::task_finished(ai_text[:100])`). `main.cjs::startBackend` relaie déjà tous les événements du worker au renderer ; ajout d'un check `message.longRunning` qui appelle `notifyLongRun(message)` → `new Notification({title, body}).show()` (gardé par `Notification.isSupported()`).

  Écart voulu vs. Python (justifié, pas un oubli) : un **Stop** n'est jamais notifié même au-delà du seuil — c'est l'action explicite de l'utilisateur, déjà devant l'app, contrairement à une fin de tour normale ou une erreur pendant qu'il s'est absenté. Python appelait `task_finished` sans distinction dans `input_bar.py`, mais son flux n'a pas de branche Stop séparée à cet endroit (`_stream_agent` ne lève pas d'exception dédiée) ; en Electron, `runSend` a un vrai chemin `aborted` distinct, donc la distinction est faite explicitement.

  Tests : logique de seuil/résumé prouvée par un **vrai** tour d'agent (`tests/worker-longrun.test.mts`, 3 tests) — vrai `worker.mjs` via `worker_threads`, vrai serveur HTTP local comme fournisseur (aucun mock métier), seul le seuil est abaissé via `OPENAGENT_LONG_RUN_MS=1` pour un test rapide : (1) un tour réel dépassant le seuil porte `longRunning:true` + le bon `summary`, (2) le même tour rapide n'est PAS marqué sous le vrai seuil par défaut (10s), (3) un Stop réel (provider qui ne répond jamais, `stop` envoyé pendant l'attente) n'est jamais marqué même avec le seuil à 1ms. La logique pure de `notificationBodyFor` (titre/corps, troncature à 200 caractères) est testée directement dans `tests/main-routing.test.mts` (2 tests), extraite de `notifyLongRun` précisément pour être testable sans toucher à l'API `Notification` réelle d'Electron. Suite complète : `tests/all.mts` 430/430 passent (425 précédents + 5 nouveaux), aucune régression. `tsc --noEmit -p tsconfig.core.json` : mêmes 5 erreurs préexistantes sans rapport, aucune nouvelle.

  Limite assumée : l'appel réel `new Notification(...).show()` (et le gate `Notification.isSupported()`) n'est exercé par aucun test automatisé — ferait apparaître une vraie notification système visible sur l'écran de l'utilisateur à chaque run de suite, contraire à la consigne « pose des questions quand tu as des doutes » sur les effets de bord OS visibles répétés. Même classe de limite déjà documentée pour le sélecteur de fichier natif `.gguf` (lot précédent) : la logique métier est prouvée à 100 %, seul le dernier appel d'API OS natif ne l'est pas.
- [x] Tâche 81 — Widget branche git + statut dirty/clean dans la sidebar
  - Python : `sidebar.py::_git_branch_widget` (cache + refresh au changement de dossier).
  - Electron : `core/git-tools.mts` existe côté outils agent seulement (erreurs franches, pensé pour l'agent). Ajouté une requête légère et best-effort (statut + branche) affichée dans `Sidebar.tsx` pour le dossier actif, rafraîchie à chaque activation de dossier.

  Implémentation : nouveau `electron/core/git-status.mts::gitStatus(folder, timeout=3000)` — exécute `git rev-parse --abbrev-ref HEAD` puis `git status --porcelain` via `runProcess` déjà existant, retourne `{branch, dirty}` ou `null` (pas un repo, pas de branche, git absent, timeout — jamais d'exception, même contrat silencieux que `_fetch_git_status_sync` en Python). Distinct de `git-tools.mts` à dessein : celui-ci sert l'agent (erreurs franches, permissions), celui-là sert un affichage passif. Nouvel op worker `git-status` (payload `{folder}`), ajouté à `ops` (`worker.mjs`) et `allowed` (`main.cjs`) ; pas dans `CONNECTION_OPS`, aucune connexion nécessaire. Bridge : `gitStatus(folder): Promise<GitStatus|null>` (`bridge.ts`). `Sidebar.tsx` : nouvel effet sur `[activeFolder]` (protégé par un flag `stale` contre une réponse tardive d'un ancien dossier), widget `⎇ {branche} {✓|●}` affiché juste après le bouton « Ouvrir un dossier » (même emplacement que `sidebar.py`), couleur verte/jaune selon `dirty`, `data-testid="oa-git-status"` + `data-dirty`.

  Tests : RED-first `tests/git-status.test.mts` (4 tests, vrais dépôts git temporaires via `git init`/`commit` réels) échouaient tous sur module absent avant création de `git-status.mts`. Preuve d'intégration réelle : `tests/worker-git-status.test.mts` (2 tests, vrai `worker.mjs` + vrai dépôt git, statut clean→dirty après modification réelle du fichier, `null` propre pour un dossier non-git). Preuve Electron réelle bout en bout : `tests/git-status-visual.cjs` (`npm run test:gitstatus`) — vraie fenêtre Electron, vrai worker, 2 vrais dépôts git (alpha/beta) + 1 dossier non-git (gamma), clics réels sur « Ouvrir un dossier » (dialog natif stubbé comme partout ailleurs dans ces tests) : (1) alpha propre affiche `⎇ main ✓`, (2) bascule vers beta (dossier différent, même nom de branche — le test attend l'attribut `data-active` du dossier pour distinguer un vrai changement d'un faux positif texte), (3) alpha modifié sur disque puis réactivé affiche `⎇ main ●` en jaune (capture d'écran vérifiée visuellement), (4) gamma (pas un dépôt git) n'affiche aucun widget. Suite complète : `tests/all.mts` 436/436 passent (430 précédents + 6 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport) et `renderer-src/tsconfig.json` (aucune erreur) : les deux propres.

  Bug de test trouvé et corrigé avant d'aboutir (pas un bug produit) : la première version du test Electron attendait juste que le texte du widget contienne "main" après un changement de dossier — comme alpha et beta ont toutes les deux la branche "main", cette condition était déjà vraie avant même que l'activation de beta ait fini, créant une course où le clic suivant (sur alpha) tombait pendant que le bouton était encore `disabled` (activation de beta en cours) et ne faisait donc rien. Corrigé en attendant l'attribut `data-active="true"` du bon dossier dans la liste (mis à jour uniquement une fois le vrai round-trip `activate_folder` résolu) avant de vérifier le widget.
- [x] Tâche 82 — Icône système (tray) + verrou single-instance
  - Python : `main.py::_run_tray` (pystray, menu Ouvrir/Quitter) + `_acquire_lock` (socket dédié).
  - Electron : ni `Tray` ni `app.requestSingleInstanceLock()` dans `main.cjs`. Ajoutés les deux — bien plus simples nativement en Electron que l'équivalent Python (pas besoin de socket dédié ni de PIL).

  Implémentation : nouveau module pur `electron/tray-icon.cjs` (aucune dépendance ajoutée) — encodeur PNG minimal maison (chunks IHDR/IDAT/IEND, `zlib.deflateSync`, CRC32 implémenté à la main) qui dessine une icône 32×32 cercle violet / losange blanc / losange violet intérieur, calquée sur `_make_tray_image` (Pillow) de Python mais sans dépendance image. `main.cjs` : `app.requestSingleInstanceLock()` appelé avant toute autre initialisation Electron — si refusé (une instance tourne déjà), `app.quit()` immédiat sans jamais créer de fenêtre ni démarrer le worker ; sinon `app.on('second-instance', showMainWindow)` ramène la fenêtre existante au premier plan (restore + show + focus) au lieu d'ouvrir une deuxième instance sur les mêmes données. `createTray()` (appelée après `createWindow()`/`startBackend()`) construit le `Tray` avec l'icône ci-dessus, un menu contextuel « Ouvrir openagent » / séparateur / « Quitter », et un clic direct sur l'icône fait la même chose que « Ouvrir openagent » (`showMainWindow`, factorisée et réutilisée par `second-instance`). Nouveau seed de test `OPENAGENT_USERDATA_DIR` (comme `OPENAGENT_HOME`) : quand présent, `app.setPath('userData', ...)` avant `requestSingleInstanceLock()`, pour qu'un futur test ne rentre jamais en conflit avec une vraie instance de l'app déjà ouverte sur la machine — jamais utilisé hors tests.

  Tests : RED-first `tests/tray-icon.test.mts` (3 tests : PNG bien formé avec la bonne taille/IHDR/type couleur RGBA, taille personnalisable, pixels opaques au centre + transparents aux coins) échouaient tous sur module absent avant création de `tray-icon.cjs`. `main-routing.test.mts` (qui `require()` déjà `main.cjs` sous Node nu) reste vert après l'ajout des imports `Tray`/`Menu`/`nativeImage`/`app.requestSingleInstanceLock` — toute la nouvelle logique vit dans le bloc `if (require.main === module)`, jamais exécutée quand le module est simplement importé par les tests (même garde déjà en place pour tout le reste du lifecycle Electron). Suite complète : `tests/all.mts` 439/439 passent (436 précédents + 3 nouveaux), aucune régression. `tsc --noEmit -p tsconfig.core.json` : mêmes 5 erreurs préexistantes sans rapport.

  Limite assumée (décision prise en session, pas un oubli) : contrairement au reste de ce lot, aucune preuve Electron réelle bout-en-bout pour le verrou single-instance et l'icône système elle-même. Un test qui les exercerait réellement devrait soit ouvrir une vraie fenêtre Electron visible deux fois de suite (contrairement aux autres tests visuels de ce projet qui restent tous invisibles via `opacity:0, focusable:false`), soit cliquer une vraie icône système — deux effets de bord OS visibles et plus intrusifs que ceux déjà acceptés en Tâche 80 (`Notification`). Écarté explicitement en session plutôt que tenté puis découvert intrusif. La logique métier propre à ce projet (génération de l'icône) est prouvée à 100% ; seul l'appel final aux API OS natives d'Electron (`Tray`, `app.requestSingleInstanceLock`) — des appels directs et documentés, sans logique conditionnelle propre à ce projet autour — ne l'est pas.
- [x] Tâche 83 — Test du token HuggingFace (validation whoami-v2)
  - Python : `settings.py:179-199`.
  - Electron : bouton `disabled` dans `GeneralTab.tsx:96-98` (« not part of this lot »). Câblé un appel réel à l'API whoami-v2.

  Implémentation : nouveau module pur `electron/core/hf-token.mts::testHfToken(token, {baseUrl?, timeoutMs?})` — GET réel vers `https://huggingface.co/api/whoami-v2` (en dur en production, `baseUrl` overridable seulement par les tests) avec `Authorization: Bearer <token>`, timeout 8s par défaut (`AbortController`), rejette avec un message clair sur token vide / HTTP non-200 / réponse malformée / timeout, résout `{name}` sur succès — même contrat que `_test_token` de Python. Nouvel op worker `test-hf-token` (payload `{token}`), ajouté à `ops`/`allowed`, pas dans `CONNECTION_OPS` (le token vient directement du champ tapé, jamais du coffre de connexions). Bridge : `testHfToken(token): Promise<{name}>`. `GeneralTab.tsx` : bouton « Tester le token » activé (état `testing`, désactivé pendant l'appel), lit `draft.get('hf_token','')` (valeur tapée, potentiellement non encore enregistrée — comme Python qui teste le `cfg` en mémoire), toast succès/échec via `useToast()` déjà utilisé ailleurs dans le renderer (`✅ Connecté en tant que {name}` / `❌ {message}`), token vide → avertissement immédiat sans requête réseau.

  Tests : RED-first `tests/hf-token.test.mts` (5 tests contre un vrai serveur HTTP local factice — succès avec nom de compte, 401 token invalide, token vide sans requête envoyée, corps JSON malformé, timeout réel avec délai court) échouaient tous sur module absent avant création de `hf-token.mts`. Seed de test `OPENAGENT_HF_ENDPOINT` ajouté à `worker.mjs` (comme `OPENAGENT_HOME`/`OPENAGENT_LONG_RUN_MS`/`OPENAGENT_USERDATA_DIR`) pour rediriger l'op réelle vers un faux serveur local — jamais utilisé hors tests, la production reste toujours câblée sur la vraie URL HuggingFace. Preuve d'intégration réelle : `tests/worker-hf-token.test.mts` (2 tests, vrai `worker.mjs` + vrai serveur HTTP local). Preuve Electron réelle bout en bout : `tests/hf-token-visual.cjs` (`npm run test:hftoken`) — vraie fenêtre, vrai worker, vrai serveur HF factice local : (1) token valide → vraie requête réseau → toast vert avec le nom de compte réel (capture d'écran vérifiée visuellement), (2) même token rejeté côté serveur → toast rouge, aucun crash, (3) token vide → avertissement immédiat. Suite complète : `tests/all.mts` 446/446 passent (439 précédents + 7 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport) et `renderer-src/tsconfig.json` (aucune erreur) : les deux propres.
- [x] Tâche 84 — Migration du répertoire de données (changer + déplacer les sessions existantes)
  - Python : `settings.py::open_data_dir_dialog`/`storage.py::migrate_data_dir`.
  - Electron : bouton `disabled` dans `GeneralTab.tsx:61-63`. Câblé dialog natif + déplacement réel des fichiers + mise à jour du chemin de données actif.

  Écart d'architecture identifié avant implémentation (pas un oubli, une adaptation nécessaire) : Python garde `~/.openagent/config.json` **toujours fixe** et ne déplace que les fichiers de sessions individuels vers `new_dir/sessions/` — `get_data_home()` relit ce chemin depuis le config fixe à chaque appel. Electron n'a pas cette séparation : `config.json`/`folders.json`/`gguf-library.json`/`prompts.json`/`connections.v1.json`/`memory.md` vivent tous, à plat, directement à la racine du `dataHome` (aucun sous-dossier « sessions » séparé — les conversations par projet vivent déjà ailleurs, dans `<projet>/.openagent/`, réglé par la Tâche 79). Déplacer TOUT sauf `config.json` lui-même aurait cassé le mécanisme de découverte (config.json ne peut pas indiquer sa propre nouvelle position s'il a déjà été déplacé). Résolu par un fichier-pointeur minuscule et fixe, séparé de `config.json` : `~/.openagent/redirect.json` (`{data_dir: string}`), jamais lui-même déplacé, lu une fois au démarrage pour résoudre le vrai `dataHome`. Tout le reste (y compris `config.json`) migre intégralement — plus complet que Python, cohérent avec le texte déjà affiché dans `GeneralTab.tsx` (« Historiques, sessions et configuration »).

  Implémentation : nouveau module pur `electron/core/data-dir.mts` — `resolveDataHome(defaultHome)` (lit `redirect.json` à l'emplacement fixe, retombe sur `defaultHome` si absent/invalide) et `migrateDataDir(currentHome, defaultHome, newDir)` (crée `newDir`, déplace chaque fichier de premier niveau de `currentHome` avec repli `rename`→`copie+suppression` sur `EXDEV` — changement de disque —, jamais le pointeur lui-même, écrit le nouveau pointeur à l'emplacement fixe, retourne `{moved, errors}`). `worker.mjs` résout désormais son `dataHome` réel via `resolveDataHome` au démarrage (`await` top-level), **sauté entièrement** quand `OPENAGENT_HOME` est défini (tous les tests existants, comportement 100% inchangé). Nouvel op worker `migrate-data-dir`. Nouveau champ dérivé `data_home` dans `SettingsService.publicGlobal()` (le vrai chemin absolu résolu, jamais persisté, distinct du champ `data_dir` déjà existant mais resté inerte). `main.cjs` : nouveau `pick-data-dir` (dialog natif `openDirectory`+`createDirectory`, même patron que `open-folder`/`pick-gguf`). `GeneralTab.tsx` : le bouton « 📁 Changer le dossier… » (activé) ouvre un panneau inline (calqué sur le mini-dialog de `settings.py`) — champ pré-rempli avec le `data_home` réel, bouton de parcours natif, avertissement « redémarrez l'app », Appliquer/Annuler, toast de résultat avec compte de fichiers migrés + erreurs éventuelles.

  Limite assumée, héritée telle quelle de Python (pas une régression) : comme Python, la migration ne « chauffe » pas le process en cours — elle déplace les fichiers et écrit le pointeur, mais les services déjà instanciés du worker en cours (`settings`, `folders`, etc.) continuent de pointer sur l'ancien chemin en mémoire jusqu'au redémarrage explicitement demandé à l'utilisateur (bannière d'avertissement + toast). Documenté et testé tel quel (le test worker vérifie explicitement que `OPENAGENT_HOME` du process en cours reste inchangé après la migration, par design).

  Tests : RED-first `tests/data-dir.test.mts` (6 tests : résolution par défaut, déplacement réel + écriture du pointeur, no-op si `newDir === currentHome`, chemin relatif refusé, création du dossier cible manquant, une 2e migration ultérieure déplace bien depuis le NOUVEL emplacement courant) échouaient tous sur module absent avant création de `data-dir.mts`. Preuve d'intégration réelle : `tests/worker-data-dir.test.mts` (2 tests, vrai `worker.mjs`, vrais réglages sauvegardés puis vraiment déplacés, erreur précise sur chemin relatif). Preuve Electron réelle bout en bout : `tests/data-dir-visual.cjs` (`npm run test:datadir`) — vraie fenêtre, vrai worker, vraies données pré-existantes sur disque (`config.json`+`folders.json` réels) : clic réel ouvre le panneau pré-rempli avec le vrai `data_home`, clic sur le sélecteur natif (stubbé) puis sur Appliquer déclenche la vraie migration, toast « ✅ 2 fichier(s) migré(s) » (capture d'écran vérifiée visuellement), fichiers réellement absents de l'ancien emplacement et présents au nouveau, `resolveDataHome` confirme le pointeur mis à jour. Suite complète : `tests/all.mts` 454/454 passent (446 précédents + 8 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport) et `renderer-src/tsconfig.json` (aucune erreur) : les deux propres.
- [x] Tâche 85 — Bouton « ⚡ Init projet » (génère/écrase OPENAGENT.md)
  - Python : `sidebar.py::_auto_init_project` + `tools/project_analyzer.py::initialize_project`.
  - Electron : `core/context.mts` ne fait que lire OPENAGENT.md/CLAUDE.md, jamais le générer. Porté l'analyse + génération + confirmation avant écrasement.

  Implémentation : nouveau module pur `electron/core/project-analyzer.mts` — port fidèle de `project_analyzer.py` (`scanProject` : scan récursif jusqu'à 3 niveaux de profondeur, exclusion des dossiers ignorés `.git/node_modules/__pycache__/.venv/venv/dist/build`, détection langages par extension, frameworks par mot-clé dans les fichiers de manifeste, gestionnaire de paquets et test runner par listes de priorité identiques, détection CI/CD par chemins fixes, fichiers sensibles listés à part, points d'entrée, résumé de structure top-level ; `generateOpenAgentMd` : même gabarit/sections/ordre exact que `generate_openagent_md`, relu tel quel par `core/context.mts` déjà existant sans aucune modification ; `initializeProject` : création exclusive (`wx`) sans écrasement, ou écriture atomique via fichier temporaire + renommage avec écrasement explicite, jamais de fichier partiel laissé derrière en cas d'échec). Nouvel op worker `init-project` (payload `{folder, overwrite}`). Bridge : `initProject(folder, overwrite)`. `Sidebar.tsx` : bouton « ⚡ Init projet » juste après « Ouvrir un dossier » (même emplacement que `sidebar.py`), avertissement si aucun dossier actif, sinon boîte de confirmation réutilisant le composant `Modal` déjà existant (`DangerTab`) avec le chemin réel affiché, toast succès/échec avec le message retourné par l'opération.

  Écart voulu vs. Python (documenté, pas un oubli) : Python affiche un message DIFFÉRENT selon que OPENAGENT.md existe déjà ou non (nécessite une vérification d'existence avant d'ouvrir la boîte de dialogue). Ce comportement a été simplifié en une seule question générique (« Créer ou remplacer OPENAGENT.md à partir de l'analyse de ce dossier ? ») qui couvre honnêtement les deux cas sans op supplémentaire de vérification d'existence — la garantie de sécurité réelle (jamais d'écriture sans confirmation explicite de l'utilisateur, dans les deux cas) est strictement préservée, seule la formulation exacte du message diffère.

  Limite assumée (hors scope de l'écart identifié par l'audit, qui ne portait que sur le bouton de la sidebar) : l'outil agent-callable équivalent (`@tool analyze_project_and_init` dans `agent.py`) n'a pas été porté — l'audit indépendant n'a signalé que le bouton sidebar comme écart, pas l'outil agent ; à ajouter séparément si besoin.

  Tests : `tests/project-analyzer.test.mts` (9 tests : détection langages/framework/gestionnaire de paquets/CI, priorité pnpm > npm, exclusion des dossiers ignorés, profondeur limitée à 3 niveaux, fichiers sensibles + repli test runner via nom de dossier, gabarit markdown avec/sans section fichiers sensibles, création puis refus d'écrasement, écrasement atomique autorisé sans fichier temporaire résiduel, dossier invalide sans exception) — tous verts dès la première exécution contre le port réel (implémentation et tests écrits en un seul passage étant donné la nature mécanique et directement vérifiable du portage, plutôt que RED-first strict). Preuve d'intégration réelle : `tests/worker-project-analyzer.test.mts` (1 test, vrai `worker.mjs`, vrai scan + écriture, refus réel puis écrasement réel). Preuve Electron réelle bout en bout : `tests/project-init-visual.cjs` (`npm run test:projectinit`) — vraie fenêtre, vrai worker, vrai dossier Python (`app.py`+`requirements.txt`) : clic sans dossier actif → toast d'avertissement réel, clic réel ouvre la confirmation avec le vrai chemin affiché (capture d'écran vérifiée visuellement), clic réel sur Confirmer déclenche le vrai scan + la vraie écriture, `OPENAGENT.md` contient bien "Python"/"pip" détectés pour de vrai. Suite complète : `tests/all.mts` 464/464 passent (454 précédents + 10 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport) et `renderer-src/tsconfig.json` (aucune erreur) : les deux propres.
- [x] Tâche 86 — Onglet « Outils » (config serveurs MCP stdio) + client MCP réel — le plus gros morceau du lot (le nettoyage de rétention est déjà couvert, entièrement, par la Tâche 79)
  - Python : `settings.py::_tab_tools` + `storage.py::load_mcp_config`/`save_mcp_config` (fichier `mcp.json`), et surtout **exécution réelle** : `agent.py:66-68` charge les serveurs MCP et les enregistre comme vrais outils agent (`mcp_client/adapter.py`).
  - Electron : aucun `ToolsTab.tsx`, aucune trace de « mcp » dans `core/*.mts`/`worker.mjs`. Ajouté les deux : (a) UI de config (liste de serveurs stdio + persistance), (b) un vrai client MCP stdio côté worker (spawn du process, handshake JSON-RPC, `tools/list`, `tools/call`) enregistrant les outils du serveur dans la boucle agent au même titre que `workspaceTools`/`gitTools`/etc.

  Implémentation :
  - `core/mcp-config.mts` — `McpConfigStore` (même patron que `gguf-library.mts`), fichier `mcp.json` (même nom que Python). `add(commandLine)` découpe une ligne de commande complète en `command`+`args` (style shlex, guillemets supportés), exactement comme `settings.py::add_server`. Écart voulu vs. Python : un `id`+`added_at` par entrée pour permettre un bouton de suppression — **absent de l'UI Python d'origine** (aucun moyen d'y retirer un serveur configuré une fois ajouté), corrigé ici.
  - `core/mcp-client.mts` — le seul fichier qui parle JSON-RPC 2.0 sur stdio. `openSession()` spawn un process réel, écrit des requêtes newline-delimited sur son stdin, corrèle les réponses par id sur son stdout. Une session est **courte et jetable** : une pour la découverte (`initialize`+`tools/list`), une nouvelle pour chaque appel d'outil (`initialize`+`tools/call`) — exactement le design de `mcp_client/adapter.py::_discover`/`_invoke` (jamais de connexion persistante), gardé tel quel pour la fidélité plutôt que « corrigé » vers une connexion persistante plus performante mais différente du comportement de référence. `mcpTools(targets)` découvre tous les serveurs configurés **en parallèle**, isole chaque serveur cassé/lent/qui crashe des autres (même isolation que le `try/except` par serveur d'`agent.py`), convertit chaque outil distant en `AgentTool` réel : catégorie `'extension'` (déjà entièrement gérée par la politique de permission existante dans `core/agent.mts` — jamais autorisée sans confirmation sauf mode auto complet), `parameters` = le JSON Schema `inputSchema` du serveur tel quel (validation structurelle au-delà de « c'est un objet » volontairement laissée au serveur MCP lui-même — pas de validateur JSON-Schema générique dans ce projet), nom préfixé `mcp_` comme Python.
  - `worker.mjs::registerTools` ajoute `...mcpDiscovered` à la liste d'outils de chaque tour ; les erreurs de découverte par serveur vont dans `console.error` du worker (jamais dans le chat) — même choix que le `logging.getLogger("openagentic.mcp").warning(...)` de Python (log serveur uniquement, pas de notification UI). Nouveaux ops `mcp-list`/`mcp-add`/`mcp-remove`.
  - `ToolsTab.tsx` (nouveau, remplace le `TabStub` placeholder de l'onglet « Outils ») — un seul champ de commande complète + bouton « Ajouter », liste des serveurs avec bouton ✕ de suppression (l'ajout côté Python), toast succès/échec. `TabStub`/`Placeholder` devenus intégralement inutilisés une fois les 7 onglets réels — supprimés de `SettingsDialog.tsx`.

  Limite assumée (hors scope de l'écart identifié par l'audit, qui ne portait que sur le client MCP) : la section « Plugins Python » de `_tab_tools` n'est pas portable telle quelle à Node (chargement dynamique de modules Python) — non portée, comme prévu dans le plan initial.

  Tests : nouveau fixture réel `tests/fixtures/fake-mcp-server.cjs` — un vrai serveur JSON-RPC 2.0 stdio (2 outils : `echo`, et `boom` qui échoue toujours volontairement), utilisé comme un vrai process enfant dans tous les tests ci-dessous, jamais mocké au niveau protocole. RED-first `tests/mcp-config.test.mts` (5 tests) et `tests/mcp-client.test.mts` (6 tests : découverte réelle, appel réel aller-retour, erreur serveur réelle propagée avec son message exact, isolation d'un serveur qui crashe au démarrage pendant qu'un autre continue de fonctionner, timeout réel sur un serveur qui ne répond jamais, commande vide refusée sans spawn) — tous échouaient sur module absent avant création des modules, tous verts après (6/6 dès la première exécution contre l'implémentation réelle). Preuve d'intégration réelle : `tests/worker-mcp.test.mts` (2 tests : persistance réelle via le worker, et surtout un **vrai tour d'agent de bout en bout** — vrai `worker.mjs`, vrai fournisseur HTTP factice local, le modèle « choisit » d'appeler `mcp_echo`, l'outil est réellement exécuté via le vrai process `fake-mcp-server.cjs`, le résultat réel revient dans la conversation persistée). Preuve Electron réelle : `tests/mcp-visual.cjs` (`npm run test:mcp`) — vraie fenêtre, vrai worker, clic réel ajoute un serveur (persisté dans un vrai `mcp.json`, capture d'écran vérifiée visuellement), clic réel le supprime (vraiment absent du disque ensuite) ; la preuve du tour d'agent réel appelant un vrai outil MCP n'est pas répétée ici (déjà établie sans ambiguïté au niveau worker) pour éviter la redondance. Suite complète : `tests/all.mts` 477/477 passent (464 précédents + 13 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport, 1 nouvelle erreur de typage sur `NodeJS.ErrnoException` trouvée et corrigée avant validation finale) et `renderer-src/tsconfig.json` (aucune erreur) : les deux propres.
- [x] Tâche 87 — Pré-fetch web automatique par heuristique pour les modèles locaux — **évaluée, décision : ne pas porter**
  - Python : `input_bar.py:7-46,280-431` — recherche+lecture automatique de sources avant l'appel LLM, pour compenser un modèle peu doué en tool-use.
  - Electron : `internet_search`/`fetch_url` existent comme outils que l'agent choisit d'appeler, pas de déclenchement proactif.

  Relecture complète du code Python avant de décider (pas une supposition) : `_SEARCH_DETECT_RE` est une regex d'environ 40 lignes couvrant des dizaines de motifs FR/EN disparates (sport, culture, droit français, santé, finance, jeux vidéo, versions de logiciels…), gatée à `state.current_provider in {"lmstudio", "ollama", "llamacpp"}`, suivie d'une liste de ~90 domaines de confiance codés en dur, d'une branche recherche simple/complexe (1 ou 2 requêtes parallèles), et d'un filtrage de pertinence par mots-clés sur le contenu récupéré — le tout réécrivant le message utilisateur avant envoi au modèle.

  Décision motivée (pas un renoncement par facilité) :
  1. **Le besoin réel est déjà couvert autrement.** `internet_search`/`fetch_url` existent déjà comme vrais outils agent en Electron (lot « outils du moteur Node », lignes ~653 de ce fichier) — un modèle local capable d'appeler des outils (même le petit `stories260K.gguf` de test sait le faire, prouvé dans le lot fournisseur local) les utilise déjà de lui-même quand c'est pertinent. Ce que cette tâche Python ajoutait n'est PAS une capacité manquante, mais un contournement pour un modèle qui ne saurait pas décider d'appeler un outil — un problème de qualité du modèle, pas de l'application.
  2. **Le rapport coût/valeur est mauvais pour ce lot.** Porter fidèlement ~150 lignes de heuristique très spécifique (regex FR/EN à double sens, liste de domaines de confiance arbitraire, logique simple/complexe) representerait un investissement disproportionné pour une fonctionnalité déjà explicitement qualifiée de « mineure » dans ce plan, et intrinsèquement fragile (une regex de mots-clés est un faux-positif/faux-négatif permanent, pas un comportement testable de façon rigoureuse comme le reste de ce lot).
  3. **Cohérent avec les principes du projet** (`CLAUDE.md` : « ne pas sur-ingénieriser les choses simples », « simplicité d'abord »). Une regex heuristique de contournement n'est pas le genre de logique qu'on veut maintenir indéfiniment dans les deux langages.

  Rien n'est perdu : si un besoin réel apparaît plus tard (ex. un utilisateur avec un modèle local vraiment incapable de tool-calling qui bénéficierait d'un pré-fetch), la porte reste ouverte — les outils `internet_search`/`fetch_url` existent déjà côté Node, seule la logique de déclenchement automatique resterait à écrire.
- [x] Tâche 88 — Vérification finale du lot, mise à jour lessons.md, bilan honnête (ne pas déclarer la migration terminée — limites assumées listées explicitement : `index_status`, catalogue HF/Ollama/LM Studio, pré-fetch web heuristique (Tâche 87, évalué et volontairement non porté)).

### Bilan du lot — écarts réels restants NiceGUI → Electron (2026-09-27 → 2026-09-30)

**Vérification finale effectuée, pas seulement annoncée :**
1. Suite complète `tests/all.mts` : **477/477 passent**, aucune régression sur l'ensemble du lot (Tâches 79-86).
2. `tsc --noEmit` sur `tsconfig.core.json` et `renderer-src/tsconfig.json` : mêmes 5 erreurs préexistantes sans rapport (antérieures à ce lot), aucune nouvelle.
3. **`npm run package:win` puis `npm run test:package` (l'exe packagé réel, pas `npm start`)** : un vrai bug de packaging a été trouvé ici — `tray-icon.cjs` (Tâche 82) absent de `build.files`, l'app packagée plantait au démarrage avec « Cannot find module './tray-icon.cjs' ». Corrigé (`3f2a9a4`), repackagé, retesté : passe. Sans cette étape, ce bug serait resté invisible indéfiniment — les 477 tests non packagés ne peuvent structurellement pas le voir. Leçon consignée dans `tasks/lessons.md` (récidive d'une leçon déjà écrite le 2026-09-25 sur `artifact-protocol.cjs`, jamais réappliquée au moment d'ajouter le fichier suivant).

**Ce qui a été livré dans ce lot (Tâches 79-86), chacune avec RED-first, preuve worker réelle et preuve Electron réelle) :**
- Tâche 79 — nettoyage automatique des conversations selon la rétention configurée
- Tâche 80 — notification OS native pour les tours d'agent longs (>10s)
- Tâche 81 — widget branche git + statut dirty/clean dans la sidebar
- Tâche 82 — icône système (tray) + verrou single-instance
- Tâche 83 — test réel du token HuggingFace (whoami-v2)
- Tâche 84 — migration du répertoire de données complet (adapté à l'architecture Electron, cf. écart documenté dans la tâche)
- Tâche 85 — bouton « ⚡ Init projet » (analyse de stack réelle + génération d'OPENAGENT.md)
- Tâche 86 — client MCP stdio réel (JSON-RPC 2.0) + onglet « Outils »
- Tâche 87 — évaluée, décision motivée de ne pas porter (pré-fetch web heuristique pour modèles locaux faibles en tool-use)

**Limites assumées, explicitement listées (à ne jamais présenter comme résolues) :**
- `index_status` (recherche sémantique ChromaDB) — hors scope depuis le début de cette série de lots, jamais tenté.
- Catalogue de modèles HuggingFace + intégration Ollama/LM Studio/llama.cpp externe — explicitement rejeté par l'utilisateur en cours de session, remplacé par le fournisseur local `.gguf` intégré (lot précédent, Tâches 72-78).
- Tâche 87 (pré-fetch web heuristique) — évaluée et non portée, raisons détaillées à la Tâche 87 ci-dessus.
- Tâche 85 — l'outil agent-callable équivalent (`@tool analyze_project_and_init`) n'a pas été porté, seul le bouton sidebar identifié par l'audit l'a été.
- Tâche 86 — la section « Plugins Python » de l'onglet Outils (chargement dynamique de modules Python) n'est pas portable telle quelle à Node, non tentée.
- Plusieurs tâches (80 Notification, 82 Tray/verrou single-instance) ont une limite assumée documentée dans leur propre entrée : l'appel final à l'API OS native elle-même n'est pas exercé par un test automatisé (éviterait un effet de bord OS visible/répété), seule la logique métier qui l'entoure l'est à 100%.

**Ce que cette vérification ne couvre PAS** (honnêtement, pas caché) : aucun audit exhaustif au-delà de l'audit indépendant déjà fait avant ce lot (sous-agent Explore, 2026-09-27) n'a été relancé pour confirmer qu'aucun AUTRE écart n'existe — ce lot répond précisément aux 9 écarts que cet audit avait trouvés, pas à un nouvel audit complet. Ne pas annoncer la migration NiceGUI → Electron comme « terminée » : c'est une affirmation plus large que ce que ce lot, ou même la série complète de lots de cette session, a vérifié.

### Lot actif suivant — index sémantique de code (`index_status`, ChromaDB → local sans Python) (2026-09-30)

Décision utilisateur explicite : porter `index_status`, jusqu'ici hors scope. Recherche factuelle complète du code Python faite avant conception (sous-agent Explore) — constats ci-dessous vérifiés avec `file:line`, pas supposés.

**Constats Python vérifiés (`openagenticskyzer/indexer/*.py`, `openagenticskyzer/tools/index_tools.py`, `app/state.py`, `app/components/{sidebar,context_bar}.py`) :**
- Chunking purement par caractères : fenêtre 800, chevauchement 100, pas d'AST/tree-sitter (`indexer.py:10-11,27-32`).
- Embeddings : `sentence-transformers`, modèle `all-MiniLM-L6-v2`, local, singleton paresseux (`embedder.py:7,11-25`). **`chromadb`/`sentence-transformers` ne figurent dans AUCUN fichier de dépendances du repo** (import paresseux protégé par `try/except ImportError`) — jamais réellement exercé de façon fiable dans l'original.
- Stockage : ChromaDB `PersistentClient`, collection `"codebase"` par **dossier de projet** (`<projet>/.openagent/index`, distance cosinus) + collection globale séparée `"knowledge"` (`~/.openagent/knowledge`), alimentée par une fonctionnalité UI **jamais câblée** (`add_to_knowledge` n'est appelée nulle part dans tout le repo — le bouton « + Ajouter un document » de la sidebar n'affiche qu'un `ui.notify` d'instruction, aucun gestionnaire de dépôt de fichier réel derrière).
- Requête : top-k (défaut 5), score = `1 - distance`, aucune reformulation, aucun filtre.
- Outils agent : `semantic_search(query, n=5)` et `knowledge_search(query, n=5)` (`index_tools.py`), texte formaté `[file] (score: X.XX)` joint par `\n\n---\n\n`.
- UI : `state.index_status` (chaîne libre, pas d'enum) affichée dans la barre de contexte à côté de la jauge de tokens (`context_bar.py:167-168`). États observés : `""`/`"⏳ Indexation…"`/`"📊 Index : N/M"`/`"✓ Index prêt"`. **Aucun état "erreur" distinct** — tout échec retombe silencieusement sur `""`, indiscernable de "jamais indexé".
- Déclenchement : uniquement automatique (activation de dossier + démarrage avec dernier dossier), thread daemon, **aucun bouton de réindexation manuelle, aucun réglage** (fréquence, patterns).
- **Bug réel non intentionnel trouvé dans l'original, à corriger (pas à reproduire)** : `index_folder()` ré-embed TOUS les fichiers à chaque appel (aucune incrémentalité par mtime/hash) et ne purge JAMAIS les chunks d'un fichier supprimé/raccourci (pas de `collection.delete()`) — fuite de vecteurs obsolètes permanente.

**Décisions de conception pour le portage (pas de serveur Python, pas de ChromaDB — celui-ci nécessiterait soit un serveur externe soit un binding natif Python) :**
- Stockage + recherche : **pas de dépendance vectorielle externe**. Un store JSON local par collection (un fichier par dossier de projet sous `<projet>/.openagent/index/codebase.json`, un fichier global `~/.openagent/knowledge/knowledge.json`) + recherche cosinus **brute-force en mémoire** au moment de la requête — volumes réalistes (chunks d'un seul projet, quelques centaines à quelques milliers), largement dans le budget d'un calcul JS synchrone. Élimine toute la classe de risque de packaging déjà rencontrée avec `node-llama-cpp`/ChromaDB natif.
- Embeddings : `@huggingface/transformers` (successeur maintenu de `@xenova/transformers`), modèle `Xenova/all-MiniLM-L6-v2` (portage ONNX du même modèle que Python — fidélité conceptuelle réelle). Intention initiale (WASM forcé) **infirmée par le spike réel** — voir Tâche 90 pour le constat empirique et la décision finale (binding natif `onnxruntime-node`).
- Purge des chunks obsolètes à chaque réindexation : corrigée (pas reproduite), documentée comme écart voulu.
- Incrémentalité (hash/mtime par fichier, ne ré-embedder que les fichiers changés) : **envisagée mais à documenter comme limite assumée si le budget de ce lot ne le permet pas** — Python ne l'a pas non plus, donc ce n'est pas une régression si non fait, seulement une amélioration différée.
- Section « Base de connaissances » de la sidebar : Python est du code mort (jamais câblé) — portée comme une fonctionnalité RÉELLE et fonctionnelle (sélecteur de fichier natif `.txt`/`.md`, appelle vraiment `addToKnowledge`), pas un bug-for-bug reproduit, avec la même discipline que les autres bugs corrigés ce lot.

**Découpage en tâches (TDD, RED-first, preuve worker réelle + preuve Electron réelle par tâche, comme tous les lots précédents) :**

- [x] Tâche 89 — Module pur chunking + similarité cosinus (`core/semantic-chunk.mts`) : port fidèle de `_chunk` (800/100, fenêtre glissante), `cosineSimilarity(a,b)`. RED-first (6 tests) : fenêtre glissante 800/100 exacte, chunks vides éliminés, texte court retourné tel quel, similarité cosinus (identique=1, orthogonal=0, opposé=-1), dimensions différentes refusées, vecteur nul → 0 sans division par zéro. 6/6 verts dès la première exécution. `tsc --noEmit` propre.
- [x] Tâche 90 — Module d'embeddings local (`core/embeddings.mts`) : `@huggingface/transformers`, modèle `Xenova/all-MiniLM-L6-v2`, singleton paresseux, cache du modèle téléchargé une fois.

  **Spike de faisabilité fait AVANT l'implémentation, comme prévu — a infirmé l'hypothèse initiale.** Le build "web" de la bibliothèque (`transformers.web.js`, censé utiliser `onnxruntime-web`/WASM) **ne fonctionne pas du tout hors navigateur** : sa résolution de chemin de modèle relatif suppose `document`/`location`, constaté par erreur réelle (`Failed to parse URL from /models/...`) même après import direct du fichier en contournant la condition `exports` du package. Le build Node par défaut (`transformers.node.mjs`, sélectionné automatiquement par Node/Electron) n'accepte que les devices `dml`/`webgpu`/`cpu` — `cpu` y route en réalité vers `onnxruntime-node`, un **binding natif**, jamais du WASM pur. Décision finale, opposée à l'intention initiale : `device: 'cpu'` + `onnxruntime-node` accepté comme dépendance native, avec la même discipline déjà rodée pour `node-llama-cpp` (vraie `dependency`, jamais `devDependency`).

  Détail important trouvé au spike : `env.cacheDir` par défaut pointe **à l'intérieur de `node_modules/@huggingface/transformers/.cache/`** — inutilisable en production (lecture seule une fois empaqueté, perdu à chaque réinstallation). Corrigé : `env.cacheDir` redirigé vers `<dataHome>/embeddings-cache/`, cohérent avec le principe déjà établi que toutes les données propres à l'app vivent dans `dataHome`, jamais dans `node_modules`.

  **Packaging — leçon du 2026-09-30 appliquée IMMÉDIATEMENT, pas en fin de lot** (comme prévu au plan) : `@huggingface/transformers` charge `sharp` par un `import` statique inconditionnel en tête de module (même s'il n'est jamais utilisé pour du texte) — `sharp` est donc devenu une dépendance native supplémentaire, avec ses propres dépendances JS (`@img/colour`, `detect-libc`, `semver`). `onnxruntime-node` embarque par défaut les binaires de **4 plateformes** (289 Mo) — restreint à `win32/x64` uniquement par exclusion explicite dans `build.files` (même discipline que les backends CUDA de `node-llama-cpp`, déjà exclus). `npm run package:win` + `npm run test:package` relancés à cette étape (pas attendus) : app packagée démarre. Allé plus loin qu'un simple lancement — un script de vérification exécuté via `ELECTRON_RUN_AS_NODE=1` contre l'exe packagé réel a d'abord révélé 2 dépendances manquantes de l'allowlist (`onnxruntime-common`, puis `detect-libc`/`semver`/`@img/colour` — l'erreur exacte que la leçon du jour visait à éviter), corrigées itérativement, puis a confirmé qu'un **vrai embedding tourne de bout en bout depuis l'intérieur de l'`app.asar` packagée** (dims `[1, 384]`), pas seulement que l'app s'ouvre.

  Tests : RED-first `tests/embeddings.test.mts` (3 tests, aucun mock — vrai téléchargement/chargement du modèle réel dans un `home` de test isolé) : vecteurs 384-d normalisés (norme unitaire), modèle mis en cache sous le bon répertoire (pas `node_modules`), deux textes sémantiquement proches obtiennent un score cosinus réellement plus élevé que deux textes sans rapport (donnée réelle produite par le vrai modèle, pas un score arbitraire), tableau vide → `[]` sans jamais charger le modèle. 3/3 verts. Suite complète : `tests/all.mts` 486/486 passent (477 précédents + 9 nouveaux). `tsc --noEmit` propre après correction d'un mauvais ordre d'arguments `test(nom, fn, options)` → `test(nom, options, fn)` (signature réelle de `node:test`, différente de ce que j'avais supposé).
- [x] Tâche 91 — Store vectoriel JSON + pipeline d'indexation (`core/semantic-index.mts`) : scan fichiers (mêmes extensions/exclusions que Python), chunking, embedding par lots, callback de progression, `searchCollection(store, query, home, n)`.

  Écart voulu vs. plan initial (plus simple, pas moins correct) : pas d'« upsert avec purge » — puisque Python (et ce port) refait un scan complet à chaque appel sans incrémentalité, le store est **remplacé intégralement** à chaque `indexFolder` plutôt que fusionné par id. Corrige la fuite de chunks obsolètes de Python comme effet naturel de ce remplacement complet, sans logique de purge séparée à écrire ni à tester séparément. Store routé via `metadataDirectory` déjà existant (`<projet>/.openagent/index/codebase.json`) — même garantie anti-jonction que `conversations.json`.

  Tests : RED-first `tests/semantic-index.test.mts` (4 tests, aucun mock — vrais fichiers, vrais embeddings, vraie recherche) : scan+chunk+embed réel avec écriture du store vérifiée sur disque (`node_modules` bien exclu, callback de progression correct), **recherche sémantique réelle qui classe correctement `sort.py` au-dessus de `weather.py` pour la requête « trier une liste »** (le petit modèle a vraiment compris), réindexation après suppression d'un fichier qui purge bien ses chunks (preuve directe du fix du bug Python), recherche sur un dossier jamais indexé → `[]` sans erreur. 4/4 verts dès la première exécution. Suite complète : `tests/all.mts` 490/490 passent (486 précédents + 4 nouveaux). `tsc --noEmit` propre.
- [x] Tâche 92 — Base de connaissances globale (`core/knowledge-base.mts`) : `addToKnowledge`/`listSources`/`removeSource`/`searchKnowledge`, réutilise le chunking/embeddings/store de la Tâche 91.

  Écart voulu vs. Python (documenté, pas un oubli) : `add_to_knowledge` de Python fait un `upsert` par id déterministe (`md5(source:chunk)`) mais ne supprime jamais les anciens chunks d'une source déjà présente — si un document est ré-ajouté plus court, ses anciens chunks excédentaires restent en base indéfiniment (même classe de fuite que le bug d'`index_folder` corrigé en Tâche 91, mais ici PAS corrigée par un simple remplacement intégral du store : contrairement à `indexFolder`, la base de connaissances est alimentée source par source, à des moments différents — un remplacement total effacerait les autres sources déjà présentes). Corrigé par un remplacement ciblé : `addToKnowledge` filtre d'abord les entrées de la MÊME `source`, puis ajoute les nouveaux chunks — les autres sources restent intactes, prouvé par le test dédié (« two different sources do not interfere »).

  Champ `tags` de Python non porté (décision, pas un oubli) : `add_to_knowledge(source, text, tags)` calcule des tags mais ni `list_sources()` ni `search_knowledge()` ne les exposent nulle part dans le reste du code Python (relu en entier avant de décider) — un champ mort dans l'original. Non reproduit, conformément à « ne pas ajouter un champ qui n'a aucun lecteur » (`CLAUDE.md`).

  Chemin de stockage : `~/.openagent/knowledge/knowledge.json`, PAS routé via `metadataDirectory` (contrairement à `codebase.json` par projet) — `home` est le répertoire de données propre de l'app, jamais un dossier de projet qu'un agent pourrait rediriger par jonction, donc aucune protection anti-jonction n'est nécessaire ici (même statut que `mcp.json`/`prompts.json`, déjà écrits directement à plat sous `home`).

  Tests : RED-first `tests/knowledge-base.test.mts` (6 tests, aucun mock — vrais embeddings, vraie recherche) : ajout réel avec écriture du store vérifiée sur disque (384 dimensions par vecteur), ré-ajout de la MÊME source avec un texte plus court ne laisse aucun chunk obsolète (preuve directe du fix), deux sources distinctes n'interfèrent jamais et `removeSource` ne touche que la sienne, **recherche sémantique réelle qui classe correctement `recette.txt` (tri d'une liste) au-dessus de `meteo.txt`** pour la requête « comment trier une liste », base jamais peuplée → `[]` sans erreur, texte vide → 0 chunk sans écriture parasite. 6/6 verts dès la première exécution contre l'implémentation réelle. Suite complète : `tests/all.mts` **496/496 passent** (490 précédents + 6 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` : mêmes 5 erreurs préexistantes sans rapport, aucune nouvelle.
- [x] Tâche 93 — Outils agent `semantic_search`/`knowledge_search` (même contrat texte que Python), enregistrés dans `registerTools` du worker.

  Écart voulu vs. Python (documenté, pas un oubli) : `semantic_search` de Python vérifie `state.active_folder` (tools enregistrés une seule fois, globalement) et retourne « No active folder. Open a folder first. » s'il est absent. Dans cette codebase, `registerTools(folder)` est déjà reconstruit à chaque tour avec un `folder` réel et validé (`workspaceTools`/`gitTools`/`memoryTools` en dépendent déjà tous) — ce cas est structurellement impossible ici, pas ignoré. De même, l'« Index not ready » de Python attrapait une vraie exception ChromaDB (collection absente) ; notre `searchCollection` sur un store jamais créé renvoie `[]` (déjà prouvé Tâche 91), donc les deux chemins Python (« index absent » vs « aucun résultat ») se confondent naturellement en un seul message « No results found. The index may not be built yet. » — documenté, pas un bug.

  Implémentation : nouveau `core/search-tools.mts::searchTools(folder, home)` — deux `defineTool` (catégorie `'read'`, comme tous les outils de lecture existants) qui appellent respectivement `searchCollection`/`storePath` (Tâche 91) et `searchKnowledge` (Tâche 92), formatage identique au texte Python (`[file] (score: X.XX)` / `[Source: source] (score: X.XX)`, joints par `\n\n---\n\n`). Câblé dans `worker.mjs::registerTools` juste avant les outils MCP.

  **Régression réelle trouvée en relançant la suite complète (pas juste les nouveaux tests), corrigée avant de continuer** : `worker-local-model.test.mts` (vrai `.gguf` minuscule, `stories260K`) a commencé à échouer avec « The default context shift strategy did not return a history that fits the context size » — les 2 nouveaux schémas d'outils ont fait dépasser le plancher de contexte `MIN_CONTEXT=8192` (`core/local-engine.mts`) déjà mesuré comme proche de la limite (commentaire existant : « measured: over 2048 tokens against a model trained for exactly 2048 »). Root-cause, pas un patch : ce plancher existe précisément pour loger « full tool descriptions + project context » (commentaire déjà en place) — relevé à `MIN_CONTEXT=16384`, cohérent avec le principe déjà accepté que `node-llama-cpp` dégrade proprement (extrapolation RoPE) plutôt que d'échouer au-delà de `trainContextSize`. Reproduit et confirmé résolu par ré-exécution réelle (pas supposé) : `worker-local-model.test.mts` + `local-engine.test.mts` repassent au vert. Deuxième régression trouvée dans la même relance : `worker-tools.test.mts` avait une liste `READ_TOOLS` figée en dur (assertion d'égalité stricte de l'ensemble complet des noms d'outils) — corrigée en y ajoutant `semantic_search`/`knowledge_search` (comportement correct : catégorie `'read'`, doit apparaître en mode strict).

  Tests : RED-first `tests/search-tools.test.mts` (5 tests, aucun mock — vrais embeddings/index/base de connaissances) : résultats réels formatés exactement comme Python, dossier jamais indexé → message « No results found… », base de connaissances jamais peuplée → message « vide… », validation refuse une requête absente. 5/5 verts dès la première exécution. Preuve d'intégration réelle : `tests/worker-search-tools.test.mts` (1 test, vrai `worker.mjs`, vrai fournisseur HTTP factice local, vrai `indexFolder` pré-exécuté) — un **vrai tour d'agent de bout en bout** où le modèle « choisit » `semantic_search`, l'outil réel s'exécute contre le vrai store, le résultat réel (`[sort.py]`) revient dans la conversation persistée. Suite complète : `tests/all.mts` **502/502 passent** (496 précédents + 6 nouveaux), après correction des 2 régressions ci-dessus — aucune régression restante. `tsc --noEmit` sur `tsconfig.core.json` : mêmes 5 erreurs préexistantes sans rapport, aucune nouvelle.
- [x] Tâche 94 — Câblage worker : déclenchement automatique (activation de dossier + démarrage si dernier dossier restauré), ops IPC de statut/progression, affichage dans la barre de contexte (React) à côté de la jauge de tokens, mêmes 4 états que Python + un vrai état d'erreur visible (amélioration documentée).

  Écart voulu vs. Python, identifié AVANT implémentation (pas un oubli) : `restore_last_folder` (démarrage dans le dernier dossier) n'est câblé nulle part côté renderer Electron — vérifié par lecture directe (`App.tsx`/`Sidebar.tsx` : aucun appel à `activate_folder` au montage). C'est un écart pré-existant, distinct d'`index_status`, jamais signalé par l'audit des 9 écarts. Plutôt que d'élargir le scope de ce lot à une fonctionnalité de restauration complète de l'UI (sélection du dossier actif + affichage du chat au lancement), le déclenchement « démarrage » de cette tâche se limite à PRÉ-CHAUFFER l'index du dernier dossier en tâche de fond dans le worker (même logique que Python : lire `folders.json`, indexer si `restore_last_folder` est vrai) — sans sélectionner ce dossier comme actif dans le renderer. Documenté explicitement comme limite assumée, pas caché.

  Implémentation : `worker.mjs` — nouvelle `Map indexStatus` (dossier résolu → `{state:'idle'|'indexing'|'ready'|'error', current?, total?, message?}`), `postIndexEvent`/`triggerIndexing` (garde un seul cycle à la fois par dossier), nouvel op `index-status` (ajouté à `ops`/`allowed` dans `main.cjs`), déclenchement dans le handler `activate_folder` et au démarrage (top-level, après `cleanupOldFolders`) si `settings.global().restore_last_folder`. Événements postés sur le canal `backend-message` existant (`{type:'event', event:'index', folder, state, ...}`) — `main.cjs` les relaie déjà inconditionnellement, aucune modification nécessaire côté relais. `preload.cjs::onIndexEvent` (filtré sur `event==='index'`, même patron que `onAgentEvent`) + `bridge.ts::onIndexEvent`/`getIndexStatus`. `ChatProvider.tsx` : nouvel état `indexStatus` (lu une fois par changement de dossier via `getIndexStatus`, puis tenu à jour par les événements filtrés sur le dossier actif), exposé via `useChat()`. `ContextBar.tsx` : nouveau `<span data-testid="oa-index-status">` juste après la jauge de tokens (même emplacement que `context_bar.py:167-168`), 3 libellés Python (« ⏳ Indexation… », « 📊 Index : N/M », « ✓ Index prêt ») + un vrai libellé d'erreur distinct (« ⚠ Erreur d'indexation », rouge, `title` = message) — amélioration documentée : Python retombe silencieusement sur `""` sur toute exception, indiscernable de « jamais indexé ».

  Limite connue de l'appariement dossier↔événement (documentée, pas cachée) : `event.folder` est `path.resolve()` côté worker, `activeFolder` côté renderer vient soit du dialogue natif soit d'une entrée déjà canonique de la sidebar (`realpath`) — les deux coïncident dans l'usage normal (mêmes tests visuels le confirment) mais un dossier ouvert avec une casse/forme différente de celle stockée dans `folders.json` pourrait ne pas faire correspondre l'événement de pré-chauffage du démarrage ; sans conséquence aujourd'hui puisque ce pré-chauffage ne sélectionne de toute façon aucun dossier actif dans le renderer.

  **Régression + risque réel trouvés en relançant la suite complète (pas juste les nouveaux tests), corrigés avant de continuer** : `worker.test.mts` — seul test worker du dépôt à ne jamais isoler `OPENAGENT_HOME` — s'est mis à échouer, et pire, tournait réellement contre le `~/.openagent` du vrai développeur (`folders.json` réel, `restore_last_folder: true` par défaut) : le nouveau déclenchement au démarrage a réellement commencé à indexer un vrai dossier de projet (`Pictures\Mcreator-Resources\3d models\police_car`). Vérifié après coup sur le disque réel : aucun `codebase.json` n'est apparu (le worker a été terminé par le test avant la fin de l'indexation asynchrone) — aucune donnée réelle n'a été écrite, mais le risque était réel. Corrigé à la racine : `worker.test.mts` isole maintenant `OPENAGENT_HOME` comme tous les autres (vérifié par un audit de tous les `tests/worker*.test.mts` : c'était le seul manquant), et son écoute de message filtre désormais par `id` (comme tous les `callWorker` du projet) plutôt que de prendre aveuglément le premier message reçu. Leçon consignée dans `tasks/lessons.md`.

  Tests : RED-first `tests/worker-index-status.test.mts` (4 tests, aucun mock — vrai `worker.mjs`, vrais fichiers, vrais embeddings) : `activate_folder` déclenche une indexation réelle observable via `index-status` jusqu'à `ready`, avec le vrai store écrit sur disque ; un second worker démarré sur le MÊME home (sans aucun `activate_folder`) indexe automatiquement le dernier dossier utilisé quand `restore_last_folder` est vrai (défaut) ; `restore_last_folder: false` empêche tout déclenchement au démarrage (le store n'est jamais recréé, vérifié par `access()` qui échoue) ; un dossier jamais activé répond `idle` immédiatement. 4/4 verts dès la première exécution réelle. Preuve Electron réelle bout en bout : nouveau `tests/index-status-visual.cjs` (`npm run test:indexstatus`) — vraie fenêtre, vrai worker, 2 vrais dossiers (alpha avec un vrai fichier `.py`, beta vide) : ouvrir alpha déclenche une vraie indexation visible dans la barre de contexte (« 📊 Index : 1/1 » puis « ✓ Index prêt », capture d'écran vérifiée visuellement à l'œil), changer de dossier montre le vrai statut de CHAQUE dossier sans reliquat de l'autre. Suite complète : `tests/all.mts` **506/506 passent** (502 précédents + 4 nouveaux), après correction de la régression `worker.test.mts` ci-dessus — aucune régression restante. `tsc --noEmit` sur `tsconfig.core.json` et `renderer-src/tsconfig.json` : mêmes 5 erreurs préexistantes sans rapport, aucune nouvelle.
- [x] Tâche 95 — UI base de connaissances dans la sidebar (fonctionnelle, pas le bouton mort de Python) : liste des sources, import réel via sélecteur natif, suppression.

  Implémentation :
  - `core/knowledge-base.mts` — nouvelle `addFileToKnowledge(filePath, home)` : lit un vrai fichier `.txt`/`.md` sur disque (extension vérifiée, 5 Mio max, refuse tout le reste), l'ajoute sous son `basename` via `addToKnowledge` déjà existant (Tâche 92).
  - `worker.mjs` — 3 nouveaux ops `knowledge-list`/`knowledge-add`/`knowledge-remove`, ajoutés à `ops` et à `allowed` (`main.cjs`).
  - `main.cjs` — nouveau `pick-knowledge-file` (dialogue natif `openFile`, filtre `.txt`/`.md`), même patron en deux temps que `pick-gguf` (le picker seul ; l'ajout réel est un op worker séparé).
  - `bridge.ts` — `pickKnowledgeFile`/`listKnowledge`/`addKnowledgeFile`/`removeKnowledgeSource`.
  - `components/KnowledgeSection.tsx` (nouveau) — section repliable « 📚 Base de connaissances », liste des sources avec ✕ de suppression, bouton « + Ajouter un document » (ouvre le vrai sélecteur natif puis ajoute réellement), toast succès/échec. Câblée dans `Sidebar.tsx` juste après la liste des dossiers (même emplacement que `sidebar.py::_render_knowledge_section`), mais **hors** de la zone défilante `flex-1 overflow-y-auto` plutôt que dedans — écart voulu et documenté : reste visible en bas de la sidebar même si l'historique des dossiers s'allonge, au lieu de défiler avec lui comme en Python.

  Écart voulu vs. Python (déjà noté en Tâche 92, reconfirmé ici) : `sidebar.py::_render_knowledge_section` relu en entier — `+ Ajouter un document` n'appelle que `_open_knowledge_import`, qui affiche un `ui.notify()` d'instruction (« Glisse un fichier .txt ou .md sur l'app pour l'ajouter. ») ; `add_to_knowledge` n'est appelé nulle part dans tout le dépôt Python. Cette tâche livre une fonctionnalité RÉELLE (sélecteur natif + lecture + embedding + persistance), pas un portage bug-for-bug du bouton mort.

  Tests : RED-first, 3 nouveaux tests dans `tests/knowledge-base.test.mts` (fichier réel lu et ajouté par son basename, extension refusée, chemin inexistant refusé) — 9/9 verts sur ce fichier. Preuve d'intégration réelle : nouveau `tests/worker-knowledge.test.mts` (2 tests, vrai `worker.mjs`, vrai fichier sur disque, cycle complet add→list→remove, et refus d'un fichier non `.txt`/`.md` sans écriture partielle). Preuve Electron réelle bout en bout : nouveau `tests/knowledge-visual.cjs` (`npm run test:knowledge`) — vraie fenêtre, vrai worker, sélecteur natif stubbé (même convention que `pick-gguf` dans tous les tests visuels du projet) vers un vrai fichier : section repliée par défaut → clic l'ouvre (vide), clic sur « + Ajouter un document » ajoute réellement `notes.md` (toast vert avec le nombre de passages, capture d'écran vérifiée visuellement), la liste survit à une fermeture/réouverture de la section (relit le worker, pas un état local), clic sur ✕ le retire réellement du store sur disque (vérifié via `knowledge-list`).

  **Régression trouvée en relançant la suite complète, corrigée avant de continuer** : `main-routing.test.mts::"every operation the renderer bridge calls is known to main.cjs"` scanne `bridge.ts` et exige que chaque nouvel appel `request('op')` soit soit dans `HANDLED_BY_MAIN` (liste miroir manuelle du test) soit dans l'allow-list worker — `pick-knowledge-file` (géré directement par `main.cjs` avant l'allow-list, comme `pick-gguf`) manquait de cette liste miroir. Corrigée en l'y ajoutant (une seule ligne, aucun code de production concerné).

  Suite complète : `tests/all.mts` **511/511 passent** (506 précédents + 5 nouveaux : 3 dans `knowledge-base.test.mts` + 2 dans `worker-knowledge.test.mts`), après correction de la régression ci-dessus — aucune régression restante. `tsc --noEmit` sur `tsconfig.core.json` et `renderer-src/tsconfig.json` : mêmes 5 erreurs préexistantes sans rapport, aucune nouvelle.
- [x] Tâche 96 — Packaging : vérification finale de `build.files`/`asarUnpack` pour `@huggingface/transformers`/`onnxruntime-node`/`sharp`, `npm run package:win && npm run test:package` à relancer si Tâche 93-95 ajoutent un nouveau fichier `.cjs`/`.mjs` à la racine ou une nouvelle dépendance (leçon du 2026-09-30 appliquée immédiatement, pas en fin de lot).

  Audit préalable (avant de repackager, pas après) : `git diff a46685f..e1a5b03 -- package.json` (Tâches 93-95) ne montre qu'une ligne ajoutée (`"test:knowledge"` dans `scripts`) — aucune nouvelle dépendance de production, aucun nouveau fichier `.cjs`/`.mjs` à la racine d'`electron/` (les 3 nouveaux modules `core/search-tools.mts`/`core/semantic-index.mts` (Tâche 91, déjà couvert)/`core/knowledge-base.mts` vivent tous sous `core/**/*`, déjà présent dans `build.files` — aucune entrée individuelle à ajouter, contrairement à `tray-icon.cjs` en Tâche 82). Le risque de récidive de la leçon du 2026-09-30 était donc structurellement nul pour ce lot — vérifié par lecture du diff, pas supposé.

  **Vérification réelle effectuée quand même** (le plan l'exige, et « aucun risque identifié » n'est pas la même chose que « vérifié ») : `npm run package:win` (build renderer + `electron-builder --win dir`) réussi, `npm run test:package` (exe packagé réel, hors `npm start`) réussi — l'app démarre et charge la vraie UI. Allé plus loin, avec la même rigueur que la Tâche 90 (pas seulement « l'app s'ouvre ») : script de vérification `ELECTRON_RUN_AS_NODE=1` exécuté contre le `app.asar` réel du build packagé, import réel de `core/knowledge-base.mts`/`core/search-tools.mts`/`core/semantic-index.mts` depuis l'intérieur de l'archive, puis exécution réelle de bout en bout : `addToKnowledge` (1 vrai chunk embeddé), `indexFolder` sur un vrai fichier, puis le vrai outil agent `semantic_search` exécuté et son texte de sortie réel (`[a.py] (score: 0.40)\ndef a():...`) — confirme que les Tâches 93-95 fonctionnent réellement depuis le paquet, pas seulement en développement.
- [x] Tâche 97 — Vérification finale du lot, mise à jour lessons.md, bilan honnête.

  **Vérification finale effectuée** : `tests/all.mts` **511/511 passent** (aucune régression sur l'ensemble du lot, Tâches 89-96), `tsc --noEmit` propre sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport, antérieures à ce lot) et `renderer-src/tsconfig.json` (aucune erreur), `npm audit --omit=dev` : **0 vulnérabilité**, `npm run package:win && npm run test:package` + vérification `ELECTRON_RUN_AS_NODE` réelle contre `app.asar` (Tâche 96) : le lot fonctionne réellement depuis le paquet, pas seulement en développement.

### Bilan du lot — `index_status` (recherche sémantique de code + base de connaissances, ChromaDB → local sans Python) (2026-09-30 → 2026-10-01)

**Ce qui a été livré dans ce lot (Tâches 89-96), chacune avec RED-first, preuve worker réelle et preuve Electron réelle :**
- Tâche 89 — chunking (fenêtre 800/100, port fidèle de `_chunk`) + similarité cosinus, modules purs testés unitairement.
- Tâche 90 — embeddings locaux réels (`@huggingface/transformers`, `Xenova/all-MiniLM-L6-v2`, 384 dimensions), spike de faisabilité qui a infirmé l'hypothèse WASM initiale (device natif `onnxruntime-node` retenu), packaging natif complet (`sharp` + ses dépendances transitives incluses) prouvé sur l'exe réel.
- Tâche 91 — store vectoriel JSON par projet (`<projet>/.openagent/index/codebase.json`) + pipeline d'indexation, remplacement intégral du store à chaque appel (corrige nativement la fuite de chunks obsolètes de l'original Python, sans logique de purge séparée).
- Tâche 92 — base de connaissances globale (`~/.openagent/knowledge/knowledge.json`), remplacement ciblé par source (pas un remplacement intégral, puisque les sources s'ajoutent une à une) — corrige la même classe de fuite que Python sur son propre bug d'upsert sans purge.
- Tâche 93 — outils agent `semantic_search`/`knowledge_search`, même contrat texte que `index_tools.py`, câblés dans `registerTools`.
- Tâche 94 — déclenchement automatique de l'indexation (activation de dossier + pré-chauffage au démarrage si `restore_last_folder`), ops IPC `index-status`, affichage réel dans la barre de contexte avec un vrai état d'erreur (amélioration vs. Python, qui retombe silencieusement sur `""`).
- Tâche 95 — base de connaissances RÉELLE et fonctionnelle dans la sidebar (sélecteur natif, ajout/liste/suppression), contrairement au bouton mort de `sidebar.py` (vérifié : `add_to_knowledge` n'y est jamais appelé).
- Tâche 96 — packaging vérifié (aucun changement nécessaire, confirmé par audit du diff + vérification réelle `ELECTRON_RUN_AS_NODE`).

**Bugs réels de l'original Python corrigés (pas reproduits), chacun documenté à sa tâche :**
- Fuite de vecteurs obsolètes dans `index_folder()` (jamais de `collection.delete()` pour un fichier supprimé/raccourci) — Tâche 91.
- Même classe de fuite dans `add_to_knowledge()` (upsert par id déterministe, jamais de purge) — Tâche 92.
- État d'index indiscernable entre « jamais indexé » et « erreur » (`state.index_status` retombe sur `""` dans les deux cas) — Tâche 94.
- Bouton « + Ajouter un document » de la sidebar totalement mort (jamais câblé à `add_to_knowledge`) — Tâche 95.

**Écarts voulus vs. Python, tous documentés à leur tâche (pas cachés) :**
- Pas de ChromaDB ni de dépendance vectorielle externe : store JSON + recherche cosinus brute-force en mémoire (volumes réalistes largement dans le budget).
- Le pré-chauffage de l'index au démarrage (`restore_last_folder`) n'auto-sélectionne PAS le dossier comme actif dans le renderer — cette fonctionnalité de restauration complète n'existe pas du tout côté Electron aujourd'hui (vérifié : `App.tsx`/`Sidebar.tsx` n'appellent jamais `activate_folder` au montage), c'est un écart pré-existant distinct d'`index_status`, jamais signalé par l'audit des 9 écarts d'origine. Non résolu ici : élargir le scope aurait dépassé ce lot.
- La section « Base de connaissances » de la sidebar est placée hors de la zone défilante (reste visible en bas), contrairement à Python qui la fait défiler avec l'historique des dossiers.

**Limite connue, documentée, jamais cachée** : l'appariement dossier↔événement d'indexation (`event.folder` résolu côté worker vs `activeFolder` côté renderer) repose sur une égalité de chaîne qui coïncide dans l'usage normal (confirmé par les tests visuels) mais pourrait théoriquement diverger pour un dossier ouvert avec une casse différente de celle stockée dans `folders.json` — sans conséquence aujourd'hui puisque le pré-chauffage au démarrage ne sélectionne de toute façon aucun dossier actif.

**2 leçons réelles consignées dans `tasks/lessons.md` pendant ce lot** (au moment même où elles ont été trouvées, pas différées) :
1. Tout ajout d'outil agent grossit le prompt système envoyé à TOUS les fournisseurs — y compris les modèles locaux à petit contexte dont le plancher est une constante fixe ; toujours relancer la suite COMPLÈTE après un ajout d'outil, jamais seulement les nouveaux tests.
2. Tout comportement ajouté au DÉMARRAGE du worker doit être audité contre tous les tests qui spawnent `new Worker(worker.mjs)` sans `OPENAGENT_HOME` isolé — un seul test non isolé suffit à faire fuiter un effet de bord vers la machine réelle du développeur (trouvé et corrigé avant qu'aucune donnée réelle ne soit écrite).

**Ce que cette vérification ne couvre PAS** (honnêtement, pas caché) : aucun nouvel audit indépendant n'a été relancé pour chercher d'AUTRES écarts NiceGUI → Electron au-delà d'`index_status` lui-même — ce lot répond précisément à la limite assumée listée à la fin du lot précédent (Tâche 88), pas à un audit complet renouvelé. La fonctionnalité de restauration complète du dernier dossier au démarrage (sélection + affichage, pas seulement le pré-chauffage de l'index) reste un écart réel et non résolu, à traiter dans un lot séparé si besoin.

### Lot actif suivant — restauration du dernier dossier au démarrage (`restore_last_folder`) (2026-10-01)

Décision utilisateur explicite (AskUserQuestion, 3 options offertes) : combler l'écart documenté à la fin du lot précédent — le pré-chauffage d'index de la Tâche 94 ne sélectionne toujours pas de dossier actif dans le renderer au démarrage.

**Constat Python vérifié** (`app/main.py:254-267`, relu en entier) : au chargement de la page, si `restore_last_folder` (réglage global, défaut `true`) et qu'un historique de dossiers existe et qu'aucun dossier n'est déjà actif, le dernier dossier utilisé (`index[0]`) est restauré SI `os.path.isdir(last)` — `state.active_folder`, `current_model`/`current_provider` (par dossier) et l'historique de chat sont tous réhydratés à ce moment, avant le premier rendu.

**Constat Electron vérifié** (relecture directe) : `App.tsx`/`Sidebar.tsx` n'appellent jamais `activate_folder` au montage — `activeFolder` démarre toujours à `null`, quel que soit l'historique ou le réglage `restore_last_folder` (déjà présent dans `SettingsService.globalDefaults`, déjà affiché par un vrai toggle dans `GeneralTab.tsx`, mais jamais lu par personne côté renderer).

**Décision de conception** : contrairement au pré-chauffage d'index (Tâche 94, qui a dû réimplémenter sa propre logique côté worker), la restauration complète se réduit à un seul appel à `activate()`, la fonction DÉJÀ existante dans `Sidebar.tsx` qu'un clic sur une entrée de l'historique déclenche déjà. `activate_folder` (op worker déjà existant) renvoie déjà l'historique de chat ; `ChatProvider` résout déjà la connexion/le modèle ET les branches à chaque changement de `activeFolder`, quelle que soit la façon dont il a changé. Aucun nouvel op worker, aucune nouvelle fonction bridge : un seul nouvel effet React dans `Sidebar.tsx`, déclenché une fois au montage, qui appelle `activate(dernierDossier.path)` si `restore_last_folder` est vrai, qu'un historique existe, et qu'aucun dossier n'est déjà actif. Le cas « dossier supprimé depuis » (`os.path.isdir` en Python) est couvert par le `try/catch` déjà nécessaire autour de `activateFolder()`, qui échoue déjà proprement (« Dossier introuvable ») via `FoldersService.recordOpened`.

**Découpage en tâches :**
- [x] Tâche 98 — Effet de restauration dans `Sidebar.tsx` : lit `restore_last_folder` (réglage global) + le premier élément de l'historique au montage, appelle `activate()` une seule fois si les conditions sont réunies, avale silencieusement une erreur (dossier supprimé) sans casser l'app.

  Implémentation exactement comme prévu : `Sidebar.tsx` — `useRef(attempted)` pour ne tenter qu'une fois par montage, `Promise.all([getGlobalSettings(), listFolders()])`, `activeFolderRef` (pas la prop fermée dans l'effet) pour ne jamais écraser un dossier déjà actif au moment où la réponse revient (protection anti-course), `try/catch` muet autour de `activate()`. Zéro nouvel op worker, zéro nouvelle fonction bridge — confirmé : tout le reste (connexion/modèle par dossier, branches, historique de chat) était déjà résolu automatiquement par `ChatProvider` à chaque changement de `activeFolder`, quelle que soit sa cause.

  Pas de test RED-first isolé (comme prévu — aucune logique pure séparable, ce projet ne teste jamais de composants React isolés) ; preuve directe Tâche 99.
- [x] Tâche 99 — Preuve Electron réelle bout en bout (nouveau `restore-folder-visual.cjs`, `npm run test:restorefolder`) : les 4 scénarios prévus, tous vérifiés réellement (pas supposés) :
  - (a) `restore_last_folder=true` + conversation réelle déjà persistée → le dernier dossier (`alpha`, pas `beta`) est actif et son vrai historique affiché SANS aucun clic dès le chargement (capture d'écran vérifiée visuellement : même « ✓ Index prêt » de la Tâche 94 s'affiche, les deux fonctionnalités se composent bien).
  - (b) `restore_last_folder=false` → aucun dossier actif, « Ouvre un dossier pour commencer » affiché, comportement identique à avant cette fonctionnalité.
  - (c) dernier dossier historique supprimé du disque avant le démarrage → aucun crash, aucun dossier actif (capture d'écran vérifiée).
  - (d) **course réelle, pas simulée** : un clic manuel sur `beta` déclenché dès que son entrée apparaît dans la sidebar (avant que les deux vrais aller-retours IPC de la restauration automatique — `getGlobalSettings`+`listFolders` puis `activate()` — aient pu aboutir) reste actif : la restauration automatique ne l'écrase jamais.

  Bug de test trouvé et corrigé avant d'aboutir (pas un bug produit) : les sélecteurs CSS du brouillon initial ciblaient `[data-path="D:\Chemin\Complet"]` — un chemin Windows complet injecté tel quel dans un sélecteur d'attribut CSS, dont la syntaxe d'échappement diffère de celle de `JSON.stringify` (échappement JS) et ne correspond donc jamais. Corrigé en cherchant par le NOM affiché du dossier (texte), exactement la convention déjà utilisée par `context-visual.cjs::enter()` pour la même raison.

  **2 régressions réelles trouvées en auditant l'impact sur TOUS les tests visuels existants qui pré-remplissent `folders.json` (21 fichiers identifiés par `grep -l folders.json tests/*.cjs`, chacun réellement relancé — pas juste inspecté), corrigées avant de continuer :**
  - `test:export` — la section « recharge la vue avec l'historique semé » cliquait deux fois la MÊME entrée de dossier en s'appuyant, sans le savoir, sur une coïncidence : le premier clic activait le chemin BRUT semé dans `folders.json` (jamais passé par `realpath`), le second (après que `activate()` a mis à jour la liste avec les chemins CANONIQUES) activait une chaîne différente, ce qui suffisait à déclencher une vraie transition `activeFolder` (l'effet de `ChatProvider` n'est déclenché QUE par un changement réel de cette valeur). La restauration automatique consommait désormais cette seule transition « gratuite » avant que le test n'en ait besoin, le second clic devenant un no-op silencieux. Confirmé par bissection réelle (`git stash` du seul changement `Sidebar.tsx`, test repassé au vert sans lui). Corrigé à la racine du test (pas dans le code de production, qui se comporte correctement) : `restore_last_folder: false` semé dans ce test, qui ne porte pas sur la restauration elle-même.
  - `test:palette` — sa section « aucun dossier actif » suppose `activeFolder === null` par défaut, alors qu'un historique de dossiers existe déjà (nécessaire pour d'autres sections du même test) ; la restauration automatique active désormais un dossier dès le montage. Même correction : `restore_last_folder: false`, le test ne porte pas sur la restauration.

  Les `final-e2e-lot*.cjs` (13 fichiers) exigent tous une variable `OPENAGENT_E2E_PROOF_DIR` non fournie par leur script npm — comportement inchangé, vérifié pas une régression (lu dans leur source : le contrôle est inconditionnel, indépendant de tout changement de code) ; `test:final-e2e` relancé avec cette variable positionnée confirme que les 7 preuves de bout en bout passent toujours sans Python, y compris avec la restauration automatique désormais active.

  Suite visuelle complète relancée après corrections : `test:context`, `test:datadir`, `test:export`, `test:indexstatus`, `test:knowledge`, `test:localmodel`, `test:palette`, `test:prompts`, `test:settings-folder`, `test:restorefolder`, `test:final-e2e` — **tous verts**.
- [x] Tâche 100 — Vérification finale : suite complète `tests/all.mts` (aucune régression), `tsc --noEmit` sur les deux tsconfig, bilan honnête, mise à jour `tasks/lessons.md` si quelque chose de nouveau est appris.

  `tests/all.mts` **511/511 passent** (inchangé : ce lot n'a touché aucun fichier `.test.mts`, uniquement du renderer et des tests visuels — vérifié en relançant quand même, pas supposé sans changement). `tsc --noEmit` propre sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport) et `renderer-src/tsconfig.json` (aucune erreur).

### Bilan du lot — restauration du dernier dossier au démarrage (2026-10-01)

**Livré** : `Sidebar.tsx` restaure réellement le dernier dossier utilisé au démarrage (sélection ET affichage du chat, pas seulement le pré-chauffage d'index de la Tâche 94) quand `restore_last_folder` est vrai — en réutilisant intégralement la fonction `activate()` déjà existante, sans nouvel op worker ni nouvelle fonction bridge. Protégé contre un dossier supprimé depuis (aucun crash) et contre une course avec une activation manuelle (jamais écrasée). Comble l'écart explicitement laissé ouvert à la fin du lot `index_status`.

**Leçon réelle de ce lot, consignée dans `tasks/lessons.md`** : un comportement ajouté au DÉMARRAGE du renderer (pas seulement du worker, cf. la leçon similaire de la Tâche 93) peut casser silencieusement des tests visuels existants qui pré-remplissaient `folders.json` en s'appuyant, sans le savoir ou le documenter, sur le fait qu'aucun dossier n'était actif avant leur premier clic — un audit de TOUS les tests visuels concernés (pas seulement le nouveau) était nécessaire, et a trouvé 2 régressions réelles qu'une simple relance des tests déjà prévus par le plan n'aurait pas révélées.

**Limite assumée, documentée** : l'appariement dossier↔événement d'indexation (déjà noté à la fin du lot précédent) reste une égalité de chaîne ; avec la restauration maintenant active, ce chemin est exercé plus souvent en pratique (chaque démarrage avec historique), mais les tests visuels (scénario a) confirment qu'il continue de coïncider dans l'usage normal.

### Lot actif suivant — audit indépendant + résumé de compaction persisté en mémoire projet (2026-10-01)

Décision utilisateur explicite (AskUserQuestion, 3 options) : nouvel audit indépendant (sous-agent Explore, isolé en worktree, aucun accès aux conclusions des lots précédents au-delà des titres cochés de `tasks/todo.md`) pour chercher d'éventuels écarts NiceGUI → Electron restants, maintenant que les 3 lots de comblement (9-gap, `index_status`, restauration dernier dossier) sont clos.

**Résultat de l'audit** (comparaison ligne à ligne des deux codebases, pas une relecture du journal) :
- **Écart CONFIRMÉ et SIGNIFICATIF, nouveau** : le résumé produit par une compaction n'est jamais persisté dans la mémoire projet côté Electron. Python (`context_bar.py::trigger_compact`, ligne 142) appelle `append_to_project_memory(state.active_folder, summary)` après chaque compaction réussie — le résumé survit donc dans `.openagent/memory.md` même après un `/clear` ou une compaction ultérieure, et est réinjecté dans chaque tour futur (`system_context.py::load_memory_block`). Electron (`core/compact.mts`, documenté « pure with respect to storage », et `worker.mjs::runCompaction`) ne fait que remplacer la conversation — aucune écriture dans `project-memory.mts` (qui n'expose d'ailleurs qu'une fonction de LECTURE, `readProjectMemory`, jamais d'écriture). Conséquence réelle : un résumé de compaction electron est perdu définitivement si la conversation est ensuite effacée ou re-compactée, contrairement à Python.
- **Écart CONFIRMÉ mais MINEUR, évalué** : le détecteur de boucle d'outils Python (`utils/loop_detector.py`, réellement câblé dans `crud_tools.py`/`shell_exec.py`) a 3 heuristiques (appel identique x3, cycle A→B→A→B, même fichier édité x4), chacune un AVERTISSEMENT texte injecté dans le résultat (n'interrompt jamais l'agent). Electron (`core/agent.mts:61-87`) n'a que la 1ʳᵉ heuristique (signature identique x3), mais en REFUS DUR (l'appel est bloqué). Décision : NE PAS porter à l'identique. Le commentaire déjà en place dans `agent.mts` ("Counting identical calls over the whole run (as before) refused a legitimate git_status before and after every edit") révèle que le design actuel est déjà le résultat d'une simplification délibérée d'un lot antérieur, avec son propre compromis assumé (cycles bornés par `maxSteps` plutôt que détectés explicitement). Reproduire les 2 heuristiques manquantes de Python réintroduirait potentiellement la classe de faux positifs déjà écartée. Évalué et non porté, comme la Tâche 87 (pré-fetch web) — aucun changement de code pour ce point.
- **Écarts déjà connus, reconfirmés mais pas nouveaux** (tous déjà dans ce journal, aucune action) : `analyze_project_and_init` non câblé comme outil agent LLM-callable (limite assumée Tâche 85), divergence volontaire des modes ask/plan (toujours lecture seule, décision de conception dès la planification initiale), plugins Python dynamiques non portables (limite assumée Tâche 86).
- **Vérifié et écarté** (faux positifs potentiels, confirmés non applicables) : `context/learnings.py::new_learning` et `utils/utils.py::parse_mentions` sont du code Python mort (jamais appelés nulle part, y compris côté Python) — rien à porter. Palette de commandes, pièces jointes, assemblage du contexte système : parité fonctionnelle confirmée, y compris les plafonds numériques exacts.
- **Non couvert par cette passe** (honnêtement signalé) : `graph/nodes.py` (592 lignes, cœur LangGraph) non comparé ligne à ligne au-delà du mécanisme de permission ; `exporter.py`/`project_analyzer.py` seulement comparés en surface.

**Découpage en tâches :**
- [x] Tâche 101 — Persister le résumé de compaction dans `memory.md` du projet (`project_memory.py::append_to_project_memory` parity) : nouvelle fonction réutilisable dans `core/memory-tools.mts` (partagée avec `save_memory`, pas dupliquée), appelée depuis `worker.mjs::runCompaction` après un remplacement réussi, silencieuse sur tout échec (jamais casser une compaction déjà réussie).

  Implémentation : `core/memory-tools.mts` — extrait la logique commune de `save_memory` (lire l'existant, construire l'entrée horodatée, vérifier le plafond 1 Mio, écrire) dans une fonction interne `appendEntry(file, facts)` réutilisée par les deux appelants, plutôt que dupliquée — `save_memory` garde exactement le même comportement observable (même erreur « Mémoire pleine » levée), seule son implémentation interne change. Nouvelle `appendCompactionSummary(folder, home, summary)` exportée : dossier PROJET uniquement (jamais global, comme `trigger_compact` de Python qui n'appelle jamais `append_to_global_memory`), `try/catch` muet (une compaction déjà réussie ne doit jamais être rapportée en échec à cause d'un problème d'écriture mémoire ensuite). `worker.mjs::runCompaction` l'appelle juste après `conversations.replaceIfUnchanged`, en lui passant le résumé BRUT (`after[0].content.slice(SUMMARY_PREFIX.length)`, retirant le préfixe d'affichage `**[Résumé de contexte compressé]**\n\n` — Python ne persiste que le texte du modèle, jamais l'habillage UI) ; `await`, pas `void` : l'écriture est garantie terminée avant que l'événement `compacted` ne soit annoncé (sans risque, puisque la fonction ne lève jamais).

  **3 tests existants qui affirmaient explicitement l'ANCIEN comportement (« la compaction n'écrit jamais dans memory.md »), corrigés pour vérifier le NOUVEAU comportement correct (pas une régression — c'était le but de cette tâche)** : `tests/worker-compact.test.mts` (renommé et réécrit pour vérifier le contenu réel persisté, plus un nouveau test « échec du modèle → rien n'est écrit »), `tests/context-visual.cjs` (section 5), `tests/final-e2e-lot5.cjs` (PROOF 5, texte + assertion) — chacun vérifie maintenant que le texte réel du résumé atterrit dans `<projet>/.openagent/memory.md` et que la mémoire GLOBALE reste intacte. `final-e2e-lot5.cjs` nécessite un exécutable packagé (`OPENAGENT_E2E_PROOF_DIR` + repackaging) pour être rejoué ; corrigé textuellement (cohérence, pas de mensonge si quelqu'un le relance) mais pas ré-exécuté dans cette tâche — la même logique est déjà prouvée deux fois autrement (`worker-compact.test.mts`, `context-visual.cjs`), et ce lot n'a touché aucun fichier pertinent pour le packaging.

  Tests : RED-first `tests/memory-tools.test.mts` (4 nouveaux tests : écrit une entrée horodatée dans la mémoire PROJET jamais la globale, deux appels produisent deux entrées horodatées distinctes, résumé vide → rien n'est écrit, mémoire déjà pleine → ne lève jamais d'exception et n'écrit rien au-delà du plafond) — 19/19 verts sur ce fichier (15 existants + 4 nouveaux), y compris le refactor de `save_memory`. `tests/worker-compact.test.mts` : 13/13 verts, dont le test réécrit et le nouveau test d'échec. `tests/context-visual.cjs` (`npm run test:context`) : vraie fenêtre, vrai worker, vraie compaction — le vrai résumé vérifié dans le vrai `memory.md` du projet. Suite complète : `tests/all.mts` **516/516 passent** (511 précédents + 5 nouveaux), aucune régression. `tsc --noEmit` sur `tsconfig.core.json` : mêmes 5 erreurs préexistantes sans rapport, aucune nouvelle.
- [x] Tâche 102 — Vérification finale de ce lot (suite complète, `tsc`, bilan honnête). Le point « détecteur de boucle » ci-dessus est clos par évaluation (pas d'implémentation) dans cette même entrée — pas une tâche séparée.

### Bilan du lot — audit indépendant + persistance du résumé de compaction (2026-10-01)

**Livré** : un audit indépendant complet (sous-agent Explore, code lu des deux côtés, pas le journal) n'a trouvé qu'UN SEUL écart significatif et nouveau après 3 lots successifs de comblement — signe que la migration converge réellement. Cet écart (résumé de compaction jamais persisté en mémoire projet, contrairement à Python) est maintenant corrigé, avec la même rigueur que tous les lots précédents : réutilisation du format déjà existant (pas de duplication), silencieux sur tout échec (jamais casser une compaction réussie), et surtout — 3 anciens tests qui affirmaient explicitement l'ancien comportement comme voulu ont été activement corrigés, pas juste le nouveau code ajouté à côté.

**Écart mineur évalué et délibérément NON porté** : le détecteur de boucle d'outils Python a 2 heuristiques de plus (cycle A→B→A→B, même fichier édité en boucle) et les applique en avertissement doux plutôt qu'en refus dur. Le code Electron actuel (`agent.mts`) porte déjà la trace d'une simplification délibérée d'un lot antérieur (commentaire en place expliquant qu'un design plus proche de Python causait des faux positifs sur un usage légitime comme `git_status` avant/après chaque édition). Reproduire les heuristiques manquantes de Python risquerait de réintroduire cette classe de faux positifs déjà écartée. Non implémenté, documenté ici comme décision — même discipline que la Tâche 87 (pré-fetch web).

**Écarts déjà connus, reconfirmés par l'audit mais non ré-ouverts** : `analyze_project_and_init` non outil-agent, modes ask/plan volontairement lecture-seule, plugins Python dynamiques non portables.

**Ce que cette vérification ne couvre PAS** (honnêtement, pas caché) : l'audit lui-même signale ne pas avoir comparé `graph/nodes.py` (592 lignes, cœur LangGraph) ligne à ligne au-delà du mécanisme de permission déjà vérifié, ni relu `exporter.py`/`project_analyzer.py` en profondeur (seulement en surface, déjà couverts par des lots antérieurs). `final-e2e-lot5.cjs` a été corrigé textuellement mais pas rejoué contre un nouveau paquet (la même preuve existe déjà deux fois ailleurs pour ce changement précis).

### Bilan du lot — système de plugins Node (2026-10-01)

Décision utilisateur explicite (discussion post-audit, `superpowers:brainstorming` → spec approuvée → `superpowers:writing-plans` → plan approuvé → exécution `superpowers:subagent-driven-development`, un sous-agent implémenteur + un sous-agent réviseur par tâche, travail direct sur `master`). Remplace la limite documentée « plugins Python dynamiques non portables » (Tâches 86/97/102) par un système de plugins natif Node — pas un portage du mécanisme Python, un équivalent JS/TS réel.

**Découpage en tâches (chacune développée par un sous-agent implémenteur, relue par un sous-agent réviseur indépendant, revue propre à chaque fois — 0 Critical, 0 Important sur les 4 tâches) :**
- [x] Tâche 103 — `core/plugin-loader.mts` : scan des 3 mêmes dossiers que Python (`~/.openagent/tools`, `<projet>/tools`, `<projet>/.openagent/tools`, ce dernier via `metadataDirectory` anti-jonction), fichiers `.mjs`/`.mts`, contrat `getTools()` retournant des `ToolSpec` (même forme que les outils internes), catégorie toujours forcée à `'extension'` quoi que le plugin déclare, erreurs isolées par fichier, tout-ou-rien par fichier (un outil invalide dans un fichier rejette tout le fichier, comme Python). 9 tests RED-first, fixtures de vrais fichiers sur disque, aucun mock.
- [x] Tâche 104 — Câblage worker : nouvel op `plugin-list`, `registerTools` assemble les outils de plugin aux côtés des outils MCP/internes. Preuve réelle : un vrai tour d'agent de bout en bout où le modèle appelle un outil défini dans un vrai fichier plugin sur disque, catégorie confirmée forcée à `'extension'` dans l'événement `tool-start`.
- [x] Tâche 105 — UI en lecture seule dans l'onglet Outils (`ToolsTab.tsx`) : liste les plugins chargés (🧩) et les erreurs (⚠️) pour le dossier actif, aucun ajout/suppression depuis l'interface — parité avec `settings.py::_tab_tools`. Preuve Electron réelle : vrai fichier plugin + vrai fichier cassé sur disque, les deux affichés correctement dans la vraie fenêtre.
- [x] Tâche 106 — Vérification finale : suite complète `tests/all.mts` **528/528 passent** (aucune régression), `tsc --noEmit` propre sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport) et `renderer-src/tsconfig.json` (aucune erreur).

**Revue finale de branche — 2 défauts d'intégration réels, corrigés dans cette même vague** : les 4 tâches avaient chacune été approuvées séparément, mais la revue de la branche entière (après coup) a trouvé deux bugs qu'aucune revue individuelle ne pouvait voir, parce qu'ils naissent de la rencontre entre tâches. (1) Un plugin au nom invalide (`météo`, un espace) ou en collision (`read_file`, ou le même dossier scanné deux fois quand le projet ouvert est le parent du dossier de données) faisait planter **chaque** tour d'agent, pas seulement ce plugin — `runAgent` refuse la liste d'outils entière sur un seul nom invalide ou dupliqué — pendant que l'onglet Outils l'affichait comme chargé sans erreur. Corrigé : le chargeur valide le nom avec la même règle que `runAgent` (`TOOL_NAME_PATTERN`, désormais exporté par `agent.mts` plutôt que recopié), déduplique les dossiers par `realpath` (équivalent du `seen` de Python), rejette un fichier qui réutilise un nom déjà pris par un fichier précédent ; le worker écarte tout outil de plugin qui porte le nom d'un outil interne ou MCP, et `plugin-list` applique exactement le même filtre, l'erreur s'affiche donc dans l'onglet. (2) Le cache de modules ESM de Node servait indéfiniment la première version importée d'un fichier : un plugin édité (ou réparé après une erreur) n'était jamais rechargé, contrairement à ce que dit le texte de l'onglet (« chargés au démarrage de chaque tour »). Corrigé : l'URL d'import porte la date de modification et la taille du fichier, une édition produit donc un vrai nouvel import (chaque version éditée reste en mémoire jusqu'à la fin de la session — Node ne sait pas évincer un module, compromis accepté). 7 tests ajoutés (5 chargeur, 2 worker), dont un vrai tour où un plugin `read_file` est écarté et le vrai `read_file` s'exécute, et un vrai tour en mode « demander » où un plugin qui se déclare `'read'` déclenche bien une demande de permission et ne s'exécute jamais après un refus.

**Hors scope, explicitement (pas un oubli)** : aucun bac à sable pour un plugin (même niveau de confiance que Python — code arbitraire non isolé), aucune UI d'ajout/suppression de plugin (gestion par fichiers uniquement, comme Python), aucun registre/marketplace de plugins.

**Risque accepté, mais à connaître** : un script `.py` protège par convention son point d'entrée (`if __name__ == "__main__":`), si bien que l'importer exécute rarement quelque chose de significatif. Un fichier `.mjs`/`.mts` n'a aucune convention équivalente : `import()` exécute son code de premier niveau immédiatement et sans condition, à chaque scan — y compris à la simple ouverture de l'onglet Outils, qui déclenche `plugin-list`. Or `<projet>/tools/` est un nom de dossier très courant dans des dépôts sans aucun rapport (`tools/build.mjs`…) : ouvrir un projet quelconque peut donc exécuter un script étranger avec tous les privilèges du worker, avant toute confirmation. C'est couvert par la décision « pas de bac à sable, même niveau de confiance que Python », mais la surface est réellement un peu plus large que celle de Python. Non atténué dans ce lot.

**Process de ce lot, différent des précédents** : première utilisation de la chaîne complète `brainstorming` → `writing-plans` → `subagent-driven-development` dans cette session (jusqu'ici, tout le travail était fait directement en session). Ledger complet (rulings, findings mineurs différés, historique des revues) conservé dans `.superpowers/sdd/2026-10-01-node-plugin-system/progress.md` (hors dépôt git, scratch).

### Bilan du lot — MCP enrichi (2026-10-01)

Pipeline identique au lot précédent : `superpowers:brainstorming` → spec approuvée (`docs/superpowers/specs/2026-10-01-mcp-enhancement-design.md`) → `superpowers:writing-plans` → plan approuvé (`docs/superpowers/plans/2026-10-01-mcp-enhancement.md`) → exécution `superpowers:subagent-driven-development`, un sous-agent implémenteur + un sous-agent réviseur par tâche, travail direct sur `master`. Ledger complet (rulings, findings mineurs différés, historique des revues) conservé dans `.superpowers/sdd/2026-10-01-mcp-enhancement/progress.md` (hors dépôt git, scratch).

**3 capacités réelles livrées :**
- `.mcp.json` de projet (schéma Claude Code) fusionné avec le `~/.openagent/mcp.json` global existant, le projet gagnant en cas de collision — `core/mcp-config.mts` (Tâche 1, commits 7c186e0..e635290).
- Variables d'environnement pour les serveurs MCP stdio, additives à l'environnement du process déjà spawné (jamais un remplacement) — même fichier, même tâche.
- Un vrai transport distant SSE/HTTP (« Streamable HTTP »), vérifié contre la spec officielle MCP AVANT l'implémentation (pas supposé) — `core/mcp-client.mts`, aux côtés du transport stdio déjà existant (Tâche 2, commits e635290..36178bf).

**Câblage et UI (Tâches 3-4, commits 36178bf..b160a1c)** : `worker.mjs`/`main.cjs` fusionnent config globale + projet pour la découverte d'outils agent, nouvel op `mcp-add-remote` ; liste de serveurs fusionnée dans l'UI avec badge « projet », suppression désactivée pour les entrées de scope projet, nouveau formulaire d'ajout de serveur distant.

**Décision de fusion prise en écrivant le plan** : deux entrées serveur sont « le même serveur » quand leur IDENTITÉ DE CONNEXION correspond (command+args pour stdio, url pour distant) — jamais par nom, puisque le format de config globale pré-existant n'a aucun champ nom. En cas de correspondance, l'entrée projet gagne.

**Honnêteté sur ce que la revue a trouvé** (2 vrais bugs, aucune erreur d'implémenteur — reproduits fidèlement depuis le code de référence du plan lui-même, trouvés par la revue de tâche avant fusion, pas après) :
- Tâche 2 : le timeout des requêtes distantes ne couvrait pas la lecture du corps de réponse — un serveur distant qui répond vite (en-têtes reçus) puis se bloque sur le corps pouvait faire pendre un appel indéfiniment, contournant `discoveryTimeoutMs`/`callTimeoutMs`. Corrigé en gardant le minuteur d'abandon armé jusqu'à la consommation complète du corps, pas seulement jusqu'à la résolution de `fetch()`.
- Tâche 4 : les trois gestionnaires de mutation de l'UI (`handleAdd`/`handleAddRemote`/`handleRemove`) réinitialisaient la liste affichée à la valeur de retour de la mutation — GLOBALE SEULEMENT, jamais fusionnée — après chaque ajout/suppression, masquant silencieusement les serveurs de scope projet jusqu'au prochain changement de dossier ou rechargement (purement un défaut d'affichage : le fichier `.mcp.json` lui-même n'était jamais touché). Corrigé en re-récupérant systématiquement la liste fusionnée (`refresh()`/`listMcpServers`) après une mutation plutôt que de faire confiance à la valeur de retour de la mutation elle-même.

**Vérification finale (cette tâche)** : suite complète `tests/all.mts` **557/557 passent** (aucune régression). `tsc --noEmit` propre sur `tsconfig.core.json` (mêmes 5 erreurs préexistantes sans rapport, aucune touchant un fichier MCP : `local-engine.mts`, `local-provider.mts`, `pdf-loader.ts`, `local-provider.test.mts` ×2) et zéro erreur sur `renderer-src/tsconfig.json`.

**Hors scope, explicitement (pas un oubli)** : pas d'OAuth (en-têtes statiques seulement pour l'authentification distante), `.mcp.json` reste en LECTURE SEULE depuis cette app (aucun chemin d'écriture), pas de ressources ni de prompts MCP (outils seulement, comme avant ce lot).

**10 constats Mineurs parqués à travers les revues des 4 tâches, honnêtement signalés ici** : surtout des lacunes de couverture de test — par exemple pas de test dédié pour une clé `mcpServers` absente d'un `.mcp.json` par ailleurs valide, pas de test de blocage spécifique à la branche SSE (seule la branche JSON est couverte par le test de hang, la symétrie SSE n'est vérifiée que par inspection du code), pas de contrôle UI pour un serveur distant de type `sse` (seul `http` est exposé), le correctif de liste fusionnée de `handleRemove`/`handleAdd` non prouvé séparément par un test (seul `handleAddRemote` l'est directement, bien que le correctif soit mécaniquement identique dans les trois gestionnaires). Ces 10 Mineurs sont à faible risque, listés en détail dans le ledger SDD (`.superpowers/sdd/2026-10-01-mcp-enhancement/progress.md`) si plus de détail est un jour nécessaire. **Ce n'était pas « aucun bloquant » pour le lot** : la revue finale de branche, ci-dessous, a trouvé 2 Critical et plusieurs Important.

**Revue finale de branche — 2 Critical + 2 Important corrigés dans une seule vague de correctifs (2026-10-02)** : comme pour le lot plugins, chaque tâche avait été approuvée séparément, et c'est la revue de la branche entière, par exécution réelle, qui a trouvé ce que la composition des tâches cassait.
- **Critical — deux serveurs MCP différents exposant le même nom d'outil faisaient échouer chaque tour.** La fusion ne déduplique que des serveurs de même identité ; un `server-filesystem /home` global et un `server-filesystem .` de projet exposent tous deux `read_file` → deux `mcp_read_file`, et `runAgent` refuse la liste entière (« Nom outil invalide ou dupliqué »). Même classe de bug que le lot plugins, que la leçon du 2026-10-01 annonçait explicitement pour « futurs serveurs MCP ». Corrigé dans `worker.mjs` (`mcpToolsBeside`, même idiome que `pluginToolsBeside`) : un outil MCP au nom invalide (`TOOL_NAME_PATTERN`) ou déjà pris (outil interne ou outil MCP antérieur) est écarté et journalisé ; le premier gagne, donc le serveur de projet (listé en premier par la fusion). Preuve : vrai tour avec deux instances réelles du serveur de test (args différents) → tour terminé, un seul `mcp_echo` proposé au modèle, et c'est le serveur de projet qui répond ; second vrai tour avec un outil au nom invalide (`nom avec espaces`) → écarté, tour terminé. Les deux tests échouaient (« Nom outil invalide ou dupliqué ») sur le code d'avant.
- **Critical — le transport SSE ne lisait pas les flux en CRLF**, ce que le SDK MCP Python officiel envoie par défaut (`sse-starlette`) : aucune réponse reconnue, aucun outil découvert. Corrigé dans `readSseJsonRpcResponse` (`core/mcp-client.mts`) : fins de ligne normalisées en LF avant la recherche de frontière d'événement, en retenant un `\r` final qui peut être la première moitié d'un CRLF coupé entre deux paquets. Preuve : fixture HTTP réelle en mode CRLF (rouge avant, vert après), plus un mode qui coupe chaque CRLF entre deux écritures réseau avec des `data:` multi-lignes — ce second test attrape une normalisation naïve (essayée volontairement : elle passait le premier test, pas celui-ci).
- **Important — des secrets repartaient vers le renderer.** `mcp-list`/`mcp-add`/`mcp-add-remote`/`mcp-remove` renvoyaient les vraies valeurs `env` et `headers` (ex. `Authorization: Bearer …`), contre l'invariant de l'app (clé API des connexions, jeton HF). Corrigé : `redactSecrets` (`core/mcp-config.mts`) remplace chaque valeur par `••••••••` (noms de clés conservés ; l'onglet Outils n'affiche aucune valeur) dans les 4 réponses ; disque et worker gardent les vraies valeurs. Preuve : test worker sur les 4 ops (aucune valeur secrète dans aucune réponse), `mcp.json` garde la vraie valeur, et un vrai tour envoie bien l'en-tête réel au serveur distant ; `npm run test:mcp` (Electron réel) passe, capture relue.
- **Important (partiel) — pas d'expansion `${VAR}` / `${VAR:-défaut}` dans le `.mcp.json` de projet**, alors que c'est la façon documentée par Claude Code de garder un secret hors d'un fichier commité. Corrigé dans `readProjectMcpConfig` : expansion contre `process.env` dans `command`, `args`, valeurs `env`, `url`, valeurs `headers` (projet seulement — jamais le store global, où l'utilisateur tape de vraies valeurs). Effet de bord trouvé et corrigé dans la même vague : une fois développé, un `${TOKEN}` placé dans `args` ou `url` (champs affichés, donc non masqués) serait parti vers le renderer — `mcp-list` affiche désormais les entrées de projet telles qu'écrites dans le fichier, tout en dédupliquant sur leur forme développée comme le fait un tour. Preuve : tests réels sur un vrai `.mcp.json` (valeur définie, non définie, vide avec défaut, `$&` inséré littéralement) et un vrai tour où le serveur distant reçoit l'en-tête développé.
- Vérification après la vague : `tests/all.mts` **567/567**, `npm run test:mcp` et `npm run test:plugins` passent, `tsc` inchangé (mêmes 5 erreurs préexistantes sur `tsconfig.core.json`, 0 sur le renderer). Rapport détaillé : `.superpowers/sdd/2026-10-01-mcp-enhancement/final-fix-report.md`.

**Risque accepté, mais à connaître — aucune approbation des serveurs d'un `.mcp.json` de projet.** Ouvrir un dossier dont le `.mcp.json` déclare des serveurs suffit pour que le prochain tour (ou l'ouverture de l'onglet Outils, via `plugin-list`) lance leurs commandes et contacte leurs URL, sans confirmation par projet — Claude Code, lui, demande une approbation avant d'utiliser les serveurs d'un `.mcp.json` de projet. Décision explicite pour ce lot (fonctionnalité trop large pour une vague de correctifs), pas un oubli ; mérite son propre lot si une atténuation est voulue. Même famille de risque que les plugins de `<projet>/tools/`, ci-dessus.

**Interopérabilité Claude Code — limite réelle, à dire franchement** : un `.mcp.json` écrit pour Claude Code ne fonctionne PAS ici à l'identique dans tous les cas. `type: "sse"` est traité ici exactement comme `type: "http"`, c'est-à-dire avec le transport moderne « Streamable HTTP » de MCP. Dans Claude Code, `type: "sse"` désigne l'ANCIEN transport HTTP+SSE (un protocole différent : GET, attente d'un événement `endpoint`, puis POST vers cette adresse). Une entrée `type: "sse"` qui vise un vrai serveur qui ne parle que l'ancien transport ne marchera donc pas ici. Implémenter ce second transport reste hors scope. Les entrées stdio et `type: "http"`, avec les placeholders `${VAR}`, sont, elles, compatibles.

### Bilan du lot — confiance par projet (2026-10-02)

Même pipeline que les deux lots précédents : `superpowers:brainstorming` → spec approuvée (`docs/superpowers/specs/2026-10-02-project-trust-design.md`) → `superpowers:writing-plans` → plan approuvé (`docs/superpowers/plans/2026-10-02-project-trust.md`) → exécution `superpowers:subagent-driven-development`, un sous-agent implémenteur + un sous-agent réviseur par tâche, travail direct sur `master` (consentement explicite de l'utilisateur, comme pour les deux lots précédents). 5 tâches de code (commits cc1bf2c..abe18a2) plus cette vérification finale. Ledger complet (rulings, findings parqués, historique des revues) conservé dans `.superpowers/sdd/2026-10-02-project-trust/progress.md` (hors dépôt git, scratch).

**Trois trous fermés** (tous de la même famille : un dépôt ouvert comme projet faisait exécuter du code ou levait des garde-fous, sans que l'utilisateur ait rien décidé) :
- les plugins `<projet>/tools/*.mjs` et `<projet>/.openagent/tools/*.mjs` étaient importés — donc leur code de premier niveau exécuté avec tous les droits du worker — au premier tour ou à la simple ouverture de l'onglet Outils ;
- les serveurs du `<projet>/.mcp.json` étaient lancés (stdio) ou contactés (distant) de la même façon ;
- **le troisième, jamais documenté, trouvé en concevant ce lot** : les réglages de projet vivent DANS le dépôt (`<projet>/.openagent/config.json`) et `override_permissions: true` y remplaçait les réglages globaux de permission. Un dépôt pouvait donc livrer `{"override_permissions": true, "shell_ask": false, "permission_mode": "auto"}` et faire exécuter des commandes shell sans confirmation dès l'ouverture ; de même un `agent_mode: "auto"` livré par le dépôt levait silencieusement le mode lecture-seule `ask`/`plan` choisi globalement.

**Les paragraphes « Risque accepté » des bilans plugins et MCP enrichi (ci-dessus) sont clos par ce lot** : le risque « ouvrir un projet quelconque exécute un script étranger » (plugins) et « aucune approbation des serveurs d'un `.mcp.json` de projet » (MCP) n'existent plus tels qu'écrits — un projet non approuvé ne voit plus ni import, ni lancement, ni contact. (Restent les limites listées en « Hors scope » plus bas.) **Correction après la revue finale de branche** : à la livraison des tâches, cette phrase était trop forte — l'ouverture d'un dossier lançait encore `git status`, qui exécutait la commande `core.fsmonitor` du dépôt (voir « Revue finale de branche » plus bas) ; ce correctif ferme ce chemin-là, mais la phrase reste trop forte : la re-revue de la vague de correctifs a vérifié qu'un **filtre `clean`** déclaré dans le `.git/config` du dépôt (avec un `.gitattributes` qui l'applique) est encore exécuté par `git status` quand un fichier suivi a changé de date — `-c core.fsmonitor=false` ne l'empêche pas, et `core/git-tools.mts` a le même trou. Même précondition que `core.fsmonitor` (un `.git/config` contrôlé par l'attaquant : archive d'une copie de travail, dossier copié — pas un `git clone`). **Limite restante, non corrigée dans ce lot**, à traiter dans un lot dédié.

**Conception** :
- **une seule décision par projet**, posée par un bandeau non bloquant à l'ouverture (`[Faire confiance]` / `[Ignorer]`), approche A : un module central `core/project-trust.mts` (lecture seule, n'importe ni n'exécute jamais rien du projet) consulté par le worker, plutôt qu'un contrôle recopié dans chaque chargeur ;
- **empreinte SHA-256** des fichiers plugins (chemin relatif + octets, triés) et des octets bruts du `.mcp.json` : ajout, modification ou suppression d'un plugin, ou modification de `.mcp.json`, et la question est reposée ; la confiance est recalculée à CHAQUE tour (un plugin ajouté pendant la session par `git pull` ou par l'agent lui-même n'est jamais chargé sans nouvelle approbation) ;
- **registre dans le dossier de données** (`trusted-projects.json`), indexé par le chemin réel (`realpath`), JAMAIS dans le projet — sinon un dépôt livrerait sa propre approbation ;
- **assouplissements approuvés par VALEUR** (`approved_relaxations`, ex. `{ "shell_ask": false }`) : un assouplissement ne s'applique que si sa valeur actuelle dans le `config.json` de projet est égale à la valeur approuvée ; un champ de projet plus strict ou égal au global s'applique toujours, sans approbation ; sans approbation c'est la valeur globale qui s'applique (`SettingsService.effective()` sûr par défaut) ;
- **les écritures faites par l'app elle-même n'approuvent que leurs propres champs** : le « Toujours » d'une demande de permission et `save-project-settings` n'approuvent que les champs qu'ils viennent d'écrire, jamais ceux que le dépôt contenait déjà — sinon le « Toujours » de l'utilisateur ferait soit reposer la question, soit approuver d'office des plugins sans rapport ;
- **refus d'un jeton périmé** : une décision porte le jeton de l'état affiché ; si le contenu a changé entre l'affichage et le clic, la décision est refusée plutôt que d'approuver un contenu que l'utilisateur n'a pas vu ;
- toujours vers « non approuvé », jamais vers « approuvé » : registre absent, corrompu, fichier plugin illisible, `realpath` impossible → rien n'est chargé ; le contrôle ne casse jamais un tour, il le prive seulement du contenu non approuvé. Le contenu GLOBAL (`<données>/tools`, `<données>/mcp.json`) n'est jamais soumis à approbation.

**Décision prise en écrivant le plan (registre corrompu)** : la spec disait « fichier non réécrit à l'aveugle, `JsonStore` gardant une sauvegarde », mais `JsonStore.update` lève lui-même sur un JSON illisible — la spec et le code existant se contredisaient. Décision : un registre corrompu n'approuve rien ; la décision suivante le DÉPLACE (jamais supprimé) vers `trusted-projects.json.corrupt-<timestamp>` puis écrit un registre neuf.

**Revues de tâche — ce que chacune a trouvé, et comment c'est corrigé** (Tâches 1 et 2 : revue propre, 0 Critical et 0 Important, quelques Mineurs différés) :
- **Tâche 3 (registre de confiance)** — 1 Important : `readProjectMcpConfig` renvoyait `[]` pour toute erreur de lecture hors `ENOENT`, donc un `.mcp.json` illisible était lu comme ABSENT — le contenu approuvé à une empreinte restait « de confiance » alors qu'un `.mcp.json` jamais approuvé existait, et le worker (qui le relisait sans erreur au tour suivant) aurait lancé des serveurs non approuvés. Échec ouvert, contraire à la contrainte du plan elle-même. Corrigé : `.mcp.json` lu brut UNE seule fois dans le scan (seul `ENOENT` = absent, toute autre erreur lève → scan nul → `pending`), la liste de serveurs analysée à partir des MÊMES octets par `parseProjectMcpConfig` (exportée de `mcp-config.mts`, `readProjectMcpConfig` inchangé en comportement). Deux Mineurs corrigés dans la même vague : un projet ouvert par une jonction listait un chemin `../projet/...` trompeur et repassait `pending` (le scan part maintenant du `realpath` du dossier), et une décision `content.decision` non validée dans le registre donnait un état `trusted` avec `contentTrusted` faux (seuls `trusted`/`ignored` acceptés, sinon `pending`). 4 Mineurs parqués (registre non-objet réécrit plutôt que déplacé, deux décisions simultanées sur un registre corrompu, `evaluate()` qui rejette sur un dossier absent, `changed` vrai aussi après un « Ignorer »).
- **Tâche 4 (câblage worker)** — le câblage lui-même était correct (chaque point de chargement gardé, ops dans les deux listes autorisées, réponses masquées). 1 Important : le test « le `.mcp.json` de projet gagne sur un global en collision » n'avait pas été adapté (le brief disait « chaque test qui échoue », il n'échouait pas) et passait désormais TRIVIALEMENT — le serveur de projet n'étant plus chargé, il n'y avait rien à dédupliquer ; de même le test des secrets ne couvrait plus la rédaction sur le chemin fusionné de confiance. Corrigé : les deux tests approuvent d'abord le projet (aucune assertion modifiée, les deux sont de nouveau significatifs) — défaut du plan, pas de l'implémenteur. Trois Mineurs corrigés : un échec d'`approveRelaxations` ne transforme plus une sauvegarde déjà persistée en erreur (journalisé, assouplissement laissé en attente = fermé), le « Toujours » n'approuve qu'après une sauvegarde réussie, et l'assertion `trusted: true` manquante a été ajoutée. 1 Mineur parqué (branche héritée `save_settings` avec dossier, sans appelant renderer).
- **Tâche 5 (interface)** — 1 Important : le bandeau et l'onglet Outils tenaient chacun leur propre état de confiance ; retirer ou approuver dans Outils ne mettait pas le bandeau à jour (relu seulement au changement de dossier ou en fin de tour), et le test visuel le masquait en rechargeant la fenêtre après la révocation. Corrigé : chaque `decideProjectTrust()` réussi annonce un événement `openagent:trust-changed` (avec le dossier) que le bandeau et `ToolsTab` relisent ; le test vérifie maintenant que le bandeau réapparaît / disparaît SANS rechargement, `#oa-trust-approve` est réellement cliqué, et un contrôle négatif (événement désactivé → le test échoue à l'étape attendue) a été rapporté. Deux Mineurs corrigés : la confiance du bandeau est effacée au changement de dossier (le contenu du dossier A ne s'affiche jamais sous B) et les lectures de `ToolsTab` sont protégées contre un dossier périmé. L'affirmation du réviseur « un Ignorer périmé bascule un projet de confiance en ignoré » a été vérifiée contre `decide()` et est fausse (aucun effet) ; le défaut d'affichage périmé, lui, était réel. 1 Mineur parqué (un échec IPC transitoire de `getProjectTrust` masque le bandeau jusqu'à la prochaine relecture, le backend restant fermé).

**Vérification finale (cette tâche)** :
- suite complète `tests/all.mts` : **598/598 passent**, 0 échec, 0 annulé, 0 ignoré (567 avant ce lot + 31 nouveaux : relaxations de réglages, registre/empreinte, confiance au niveau du worker), modèles `.gguf` réels inclus, aucune régression ;
- `tsc --noEmit` : `tsconfig.core.json` inchangé (les mêmes 5 erreurs préexistantes sans rapport : `local-engine.mts`, `local-provider.mts`, `pdf-loader.ts`, `local-provider.test.mts` ×2), zéro erreur sur `renderer-src/tsconfig.json` ;
- **quatre preuves Electron réelles, quatre `PASS`** : `npm run test:trust` (vraie fenêtre : le bandeau liste le vrai contenu, le plugin n'est jamais exécuté avant approbation, faire confiance / ignorer / retirer la confiance à travers le vrai worker, bandeau et onglet Outils synchronisés sans rechargement), `npm run test:permission` (le bandeau de permission bloque l'écriture jusqu'à « Autoriser », y compris le cas d'un réglage de projet PLUS STRICT que le global, qui s'applique sans aucune approbation), `npm run test:mcp` (ajout/suppression réels via le vrai worker, vrai `mcp.json`) et `npm run test:plugins` (vrai plugin listé, vraie erreur de plugin cassé affichée). Note déjà connue : `test:mcp` imprime du bruit « Opération IPC inconnue » après son `PASS` (instantané de connexion non simulé dans `mcp-visual.cjs`), sortie 0.

**Hors scope, explicitement (pas un oubli)** :
- le texte venu du projet (`custom_prompt`, `OPENAGENT.md`, `.openagent/memory.md`) reste lu sans approbation : l'injection de prompt est possible mais sans capacité propre, ce qu'elle peut provoquer reste borné par les permissions, désormais protégées ;
- les modules auxiliaires importés par un plugin ne sont pas couverts par l'empreinte (seuls les fichiers d'entrée le sont), même limite que le cache de modules actuel ;
- le remplacement d'un fichier entre son hachage et son import (fenêtre de course) suppose déjà un accès en écriture local à cet instant précis ;
- une commande shell déjà autorisée peut toujours tout faire, y compris modifier le registre de confiance : ce lot ne met pas le shell en bac à sable ;
- `ignored_patterns` de projet et le contenu global ne sont pas concernés.

**Constats Mineurs parqués ou différés, honnêtement signalés** : surtout des lacunes de couverture ou des cas théoriques (aucun test qu'une approbation ne peut pas contourner `override_permissions: false`, le code est correct mais la branche n'est pas testée ; pas de test dédié d'un échec d'approbation après une sauvegarde réussie, non provocable sans mock dans le worker ; cosmétiques d'interface, par exemple le bandeau de l'ancien dossier peut s'afficher un rendu, et un dossier changé en plein tour masque le bandeau jusqu'à la fin du tour). Détail dans le ledger SDD.

**Revue finale de branche (2026-10-02)** — une seule vague de correctifs, chaque correctif prouvé RED puis GREEN :
- **I1 (Important, préexistant, hors du diff du lot, trouvé par la revue finale, corrigé)** : `core/git-status.mts`, appelé à CHAQUE activation de dossier (barre latérale et restauration au démarrage), lançait `git rev-parse` et `git status --porcelain` sans garde ; git honore le `core.fsmonitor` du `.git/config` du dépôt, qui est une COMMANDE — ouvrir un dossier l'exécutait, sans aucune décision. Les deux appels passent maintenant `-c core.fsmonitor=false -c protocol.ext.allow=never`, comme les outils git de l'agent. Test réel : un dépôt dont le `core.fsmonitor` écrit un marqueur (contrôle : `git status` nu l'écrit bien), `gitStatus()` ne l'écrit plus et le statut reste exact.
- **I2 (Important, corrigé)** : la ligne de confiance de l'onglet Outils déduisait tout de l'état AGRÉGÉ, donc mentait sur les états mixtes (plugins approuvés + assouplissement ajouté ensuite → « ses plugins… ne sont pas appliqués » alors qu'ils l'étaient, et aucun moyen de les retirer ; contenu ignoré + « Toujours » approuvé → « assouplissements non appliqués » alors qu'il l'était). `ProjectTrust` expose désormais la vérité par partie (`contentStatus`, `relaxationStatus` par champ, `unreadable`), la ligne Outils affiche le contenu et chaque assouplissement (valeur projet, valeur globale, statut), propose « Retirer la confiance » dès que quelque chose est appliqué et « Faire confiance » dès que quelque chose attend ou a été ignoré, en listant AVANT ce bouton ce qu'il approuve. `changed` ne vaut plus vrai qu'après une approbation (plus après un « Ignorer »).
- **Mineurs corrigés** : (1) un contenu illisible est dit clairement (bandeau et Outils : « rien n'en est chargé »), sans bouton d'approbation tant qu'il n'y a rien d'approuvable ; (2) les NOMS des variables d'environnement et des en-têtes de chaque serveur de projet sont affichés avant approbation (un `npx …` innocent avec `NODE_OPTIONS` n'est plus approuvé à l'aveugle), les valeurs restant masquées côté worker ; (3) `mcp-list` ne rejette plus quand la confiance du projet n'est pas évaluable (`config.json` de projet invalide, dossier supprimé) : le projet est traité comme non approuvé et les serveurs GLOBAUX restent listés ; (5) le jeton inclut le chemin réel du dossier (deux dossiers au contenu identique n'ont plus le même jeton).
- **Limites qui restent, dites franchement** : les approbations d'assouplissements sont indexées par CHEMIN de dossier, pas par dépôt — un autre dépôt cloné plus tard au même chemin en hérite ; le code atteint À TRAVERS un contenu approuvé (les scripts propres d'un serveur MCP stdio, les modules auxiliaires d'un plugin) n'est pas dans l'empreinte et peut changer par `git pull` sans nouvelle question (Claude Code se comporte de même) ; « Retirer la confiance » efface aussi les « Toujours » que l'utilisateur avait lui-même enregistrés pour ce projet (c'est maintenant écrit sous le bouton).

### Bilan du lot — commandes du .git/config neutralisées (2026-10-02)

Ferme la « Limite restante » du bilan précédent. Conception approuvée par l'utilisateur, TDD (tests réels RED puis GREEN, chacun avec une étape de CONTRÔLE prouvant que git nu exécute bien la commande). Constats vérifiés sur Git 2.55.0.windows.3.

**Nouveau module `electron/core/git-safety.mts`** : `readOnlyGitArgs(cwd, env, { timeout, signal })` lit la configuration UNE fois par commande (`git config --show-scope --includes --name-only -z --get-regexp '^(filter|diff)\.'`, ce qui n'exécute rien) et ne garde que les entrées de portée `local` ou `worktree` — la config globale/système de l'utilisateur (git-lfs…) continue de fonctionner. Il renvoie, chaque `-c` étant un argument séparé (aucun shell) :
- pour chaque filtre du dépôt : `filter.<nom>.clean=`, `.smudge=`, `.process=`, `.required=false` (une commande de filtre vide = pas de filtre, vérifié même avec `required=true` local) ;
- pour chaque pilote de diff du dépôt : `diff.<nom>.command=`, `diff.<nom>.textconv=` (un textconv vide fait ÉCHOUER git — « cannot spawn » — sans rien lancer : défense en profondeur, la protection réelle est `--no-textconv`) ;
- les gardes fixes : `core.fsmonitor=false`, `protocol.ext.allow=never`, `log.showSignature=false` (sinon `git log` lance le `gpg.program` du dépôt sur un commit signé) et `core.hooksPath=NUL` (`/dev/null` hors Windows).

**Fermé** : filtres `clean`/`smudge`/`process` locaux ; pilotes de diff locaux ; vérification de signature de `git log` ; **`git blame` appliquait le textconv du dépôt par défaut** (trouvé pendant le lot) → `--no-textconv` ajouté ; **le hook `.git/hooks/post-index-change` était exécuté par `git status` et `git diff`** quand ils rafraîchissent l'index (trouvé pendant le lot, hors conception initiale, même famille) → `core.hooksPath` vers un dossier qui ne peut pas exister (`GIT_OPTIONAL_LOCKS=0` a été testé : il protège `status` mais PAS `diff`, écarté ; depuis Node, git ne traduit pas `/dev/null` sous Windows, d'où `NUL`) ; **sous-modules** : `status`/`diff` automatiques (`gitStatus()`, `git_status`, `git_diff`) passent `--ignore-submodules=dirty` — vérifié : `=untracked` recurse encore dans le sous-module et lance son filtre, `=dirty` non. Contrepartie : les changements DANS l'arbre de travail d'un sous-module ne sont plus signalés (un commit de sous-module déplacé l'est toujours).

**Périmètre volontaire** : seul le git lancé SANS décision est concerné — l'indicateur de branche (`core/git-status.mts`, les deux appels) et les six outils LECTURE (`git_status`, `git_diff`, `git_diff_staged`, `git_log`, `git_blame`, `git_branch_list`), garde recalculée à chaque appel. Les outils d'écriture/réseau (`git_add`, `git_commit`, `git_checkout`, `git_create_branch`, `git_stash*`, `git_push`, `git_pull`) sont INCHANGÉS : ils agissent sous les réglages de permission de l'utilisateur, et neutraliser un filtre y serait nuisible (git-crypt commiterait du clair, git-lfs des binaires) ; les hooks attendus (husky…) doivent y tourner.

**Échec fermé** : config illisible (fichier corrompu), délai dépassé, sortie tronquée, git trop ancien pour `--show-scope`, ou nom impossible à neutraliser (un nom contenant `=` : `-c filter.a=b.clean=` se lit `filter.a` = `b.clean=`, vérifié — le filtre tournait encore) → la garde lève, git n'est pas lancé : `gitStatus()` renvoie `null` (pas d'indicateur), l'outil lecture lève « Impossible de lire la configuration git du dépôt : commande non lancée (…) ». `git config --get-regexp` qui sort en 1 sans rien écrire = « aucune entrée », pas un échec.

**Tests réels ajoutés (11)** — `tests/git-status.test.mts` : filtre `clean` local (nom à point `ev.il`) non lancé + statut exact ; filtre GLOBAL (`GIT_CONFIG_GLOBAL`) toujours lancé ; hook `post-index-change` non lancé ; filtre déclaré seulement dans la config d'un sous-module non lancé ; échec fermé (nom `a=b` : contrôle lancé, puis `null` et rien lancé ; `.git/config` corrompu → `null`). `tests/git-tools.test.mts` : les six outils lecture (dont `git_log` en deux formats) ne lancent pas le filtre local ; `git_blame` ne lance pas le textconv ; `git_log` ne lance pas `gpg.program` (commit signé fabriqué via `hash-object`) ; `git_status`/`git_diff` ne lancent pas le hook ; ni le filtre du sous-module ; échec fermé pour les six outils + config corrompue. Mutations vérifiées : `=untracked` à la place de `=dirty`, retrait de `core.hooksPath`, neutralisation de toutes les portées → les tests correspondants échouent.

**Vérification** : ciblés `git-status` + `git-tools` + `worker-git-status` **39/39** ; suite complète `tests/all.mts` **617/617** (606 avant + 11), 0 échec ; `tsc --noEmit -p tsconfig.core.json` : uniquement les 5 erreurs préexistantes. `core/**/*` est déjà dans `build.files` : le nouveau module est empaqueté.

**Limites restantes** : un dépôt utilisant git-lfs installé en `--local` voit ses fichiers LFS au stat modifié comptés comme « modifiés » par l'indicateur et `git_status` (filtre neutralisé, lecture seule, sans effet sur le contenu) ; `git_blame` n'applique plus non plus les textconv GLOBAUX (ex. `astextplain` système) ; une config globale qui inclut (`includeIf`) un fichier situé dans le dépôt est traitée comme globale (choix de l'utilisateur).

**Revue indépendante (2026-10-02)** — la revue du commit 09c4abd a reproduit, sur dépôts réels et avec le vrai `readOnlyGitArgs`, **trois trous restants** par lesquels le git lancé sans décision exécutait encore du code du dépôt, plus un bug mineur. Les quatre sont corrigés, chacun par un test réel RED puis GREEN avec étape de contrôle, et chaque correctif a été retiré une fois (mutation) pour vérifier que son test échoue :
1. **Noms de pilote non UTF-8** : `runProcess` décode la sortie en UTF-8 avec perte, donc un filtre nommé `x\xFFy` devenait `x�y`, l'override visait une autre clé et le vrai filtre tournait. Ces octets ne peuvent de toute façon pas être passés sur une ligne de commande Windows. Corrigé : tout nom contenant U+FFFD est refusé → **échec fermé**.
2. **Clone partiel, chargement paresseux** : avec `remote.origin.promisor=true`, lire un blob absent lançait un `git fetch` qui exécutait le `remote.origin.uploadpack` (ou `core.sshCommand`) du dépôt. Reproduit par `git_blame` et par `gitStatus()` lui-même (détection de renommage) : du code lancé par la seule ouverture du dossier. Corrigé : option globale `--no-lazy-fetch` sur la garde ET sur la lecture de config. `-c protocol.allow=never` a été écarté : un `protocol.file.allow=always` local du dépôt le contourne (vérifié par la revue). La lecture échoue alors proprement (blob manquant).
3. **`diff.submodule=diff`** (config locale du superprojet) : le `git diff` enfant lancé dans le sous-module n'hérite pas de `--no-ext-diff` et exécutait le `diff.<pilote>.command` déclaré dans la config du sous-module, pour `git_diff` comme pour `git_diff_staged`. Corrigé : `-c diff.submodule=short` dans les gardes fixes (la sortie reste un diff de gitlink normal).
4. *(mineur)* `gitStatus()` ne regardait pas le code de sortie de `git status` : un statut en échec (index corrompu, blob absent) s'affichait « propre ». Il renvoie maintenant `null`.

**Exigence de version** : le git lancé sans décision (indicateur de branche, six outils lecture) exige désormais **git ≥ 2.44** (`--no-lazy-fetch`). En dessous, la garde échoue fermé : pas d'indicateur, et les outils lecture lèvent « … commande non lancée (git 2.44 ou plus récent est requis …) ». Ce message n'est pas couvert par un test (impossible de substituer un vieux git au `git` du PATH dans la suite) ; la détection repose sur le message « unknown option » de git, et tout autre échec reste fermé de toute façon.

**Vérification** : ciblés **45/45** ; suite complète **623/623** (617 + 6 nouveaux tests) ; tsc core : 5 erreurs préexistantes seulement.

**Limites acceptées** :
- fenêtre TOCTOU entre la lecture de la config et la commande : la config peut changer entre les deux, ce qui suppose déjà un accès en écriture local à cet instant ;
- les variables `GIT_*` héritées de l'environnement de l'utilisateur (pas du dépôt) sont conservées.

### Bilan du lot — installeur Windows et mises à jour (2026-10-02)

Remplace le packaging « dossier décompressé » (`--win dir`) par un vrai installeur et des mises à jour automatiques. Conception approuvée par l'utilisateur (mises à jour téléchargées puis proposées, installation par utilisateur sans admin, pas de certificat, publication locale vers un brouillon GitHub), TDD, exécution en sous-agents avec revue par tâche.

**Installeur** (`electron/package.json`, electron-builder 26.15.3) : cible `nsis`, `oneClick: true`, `perMachine: false` → installation sans UAC dans `%LOCALAPPDATA%\Programs\openagent-desktop` (electron-builder prend le **nom du paquet**, pas `productName`, en un clic par utilisateur — la spec disait `Programs\openagent`, corrigée), entrée de désinstallation HKCU « openagent <version> », raccourcis bureau + menu Démarrer, `deleteAppDataOnUninstall: false`. Produit `openagent-Setup-<version>.exe` (≈ 279 Mo, non signé), `.blockmap`, `latest.yml`. `electron-updater` et ses 15 paquets d'exécution sont ajoutés un par un à `build.files` (arbre relevé en parcourant les `dependencies`, `npm ls --parseable` ne le donnant pas), ainsi que `updater.cjs` — sans lui l'app empaquetée plantait au démarrage.

**Mise à jour dans l'app** : `electron/updater.cjs` (process principal), actif seulement dans l'app empaquetée (`OPENAGENT_DISABLE_UPDATES=1` le coupe). Vérification 10 s après l'ouverture puis toutes les 6 h, téléchargement automatique, `allowDowngrade`/`allowPrerelease` à false, installation à la fermeture. Statuts poussés au renderer par `onUpdateStatus` ; ops gérées par le main : `update-status`, `update-check`, `update-install-now` (refusé sans mise à jour prête **avant de toucher au worker** ; sinon le worker est d'abord arrêté complètement par le même chemin que la fermeture — `stopBackend` — PUIS `quitAndInstall(true, true)` ; si electron-updater refuse de lancer l'installeur (échec synchrone : fichier absent, `doInstall` en échec), le worker est relancé et l'erreur remonte — un échec de `spawn` asynchrone (ENOENT/EACCES) n'est pas détecté, mais l'app quitte alors de toute façon ; un second clic pendant l'arrêt reçoit la même promesse, et un clic pendant un arrêt déjà lancé par la fermeture attend cet arrêt (`stopBackend` renvoie l'arrêt en cours — prouvé par lecture seulement) — `updater.cjs::createInstallNow`, revue finale I1 : l'installeur `--updated` tue tout processus sous `$INSTDIR` ≈ 1,3 s après son lancement, il ne doit pas trouver le worker en cours d'arrêt). `before-quit` ne fait alors plus rien (worker déjà arrêté) et attend un arrêt encore en cours. Le statut porte `packaged` : Réglages n'appelle « version de développement » qu'une app non empaquetée (une app empaquetée avec `OPENAGENT_DISABLE_UPDATES=1` affiche « Mises à jour désactivées »). Un statut `ready` est collant : une vérification ultérieure ne l'efface plus (bug trouvé en revue). Interface : bandeau « Version X prête — Redémarrer maintenant / Plus tard » (bouton désactivé pendant un tour d'agent) et bloc « Mises à jour » dans Réglages › Général (version, bouton Vérifier, dernier résultat daté).

**Publication** : `npm run package:win` construit sans publier ; `npm run release:win` (`scripts/release-win.cjs`) refuse si `electron/` a des changements non commités, si la branche n'a pas d'amont ou a des commits non poussés, si le dépôt GitHub est inaccessible, si la release `v<version>` existe, ou si le **tag** `v<version>` existe — demandé à la fois au remote amont (`git ls-remote --tags <remote> refs/tags/v<version>`) et à GitHub (`gh api repos/<repo>/git/ref/tags/v<version>`, 404 = absent), échec fermé si l'une des vérifications échoue (ce contrôle du tag manquait jusqu'à la revue finale, I2 : un tag périmé aurait porté le brouillon une fois publié). Le dépôt cible est lu dans `build.publish` de `package.json` (plus de constante). Le jeton (`gh auth token`) n'est lu qu'après le build du renderer et n'est passé QU'à electron-builder (`GH_TOKEN`), jamais affiché ni écrit ; l'environnement d'electron-builder est construit par `builderEnv` qui retire `EP_PRE_RELEASE`, `EP_PRELEASE`, `GITHUB_RELEASE_TOKEN` et `GITHUB_TOKEN` (toutes casses) et force `EP_DRAFT=true` (I3 : sinon une préversion PUBLIQUE ou un autre jeton étaient possibles). Le script ne fait qu'un **brouillon** ; publier reste un geste de l'utilisateur.

**Décisions de rédaction du plan** : la vérification d'arbre sale est limitée à `electron/` (le dépôt porte aussi le travail Python non commité, sans rapport) ; les trois variables de test (`OPENAGENT_UPDATE_FEED`, `OPENAGENT_UPDATE_CHECK_DELAY_MS`, `OPENAGENT_UPDATE_NO_RELAUNCH`) ne sont honorées qu'avec un flux loopback `http://127.0.0.1|localhost:<port>/` sans identifiants, requête ni fragment.

**Vérification (2026-10-02)** :
- suite complète `tests/all.mts` **637/637** (623 avant le lot + 14 : updater 6, release-win 8), 0 échec ; tsc core : 5 erreurs préexistantes seulement ; tsc renderer : 0 ;
- `package:win` OK ; `test:package` PASS (l'app empaquetée charge `electron-updater` : statut `error net::ERR_CONNECTION_REFUSED` sur un port loopback libéré, pas « Cannot find module ») ; `test:update-ui` PASS ; `test:trust` PASS ;
- `test:update` PASS — l'app v0.2.0 empaquetée trouve v0.2.1 sur un flux local, la télécharge, SHA-512 égal à `latest.yml`, bandeau affiché, rien installé ;
- **`test:install` lancé UNE fois** (accord du 2026-10-02) : PASS — v0.2.0 installée en silencieux dans `Programs\openagent-desktop`, raccourcis présents, mise à jour en place vers v0.2.1 par le bouton « Redémarrer maintenant » du bandeau, désinstallation silencieuse. Nettoyage revérifié à la main ensuite : dossiers, clé `HKCU\Software\<APP_GUID>`, entrée de désinstallation, raccourcis, cache `openagent-desktop-updater`, processus — tous absents ;
- `release-win.cjs --dry-run` après push : « v0.2.0 publiable en brouillon (jeton GitHub lu, 40 caractères, non affiché) ».

**Vague de correctifs de la revue finale (2026-10-02, commits d437386, a35c8ed, 7cc1535)** : I1 (ordre arrêt du worker → installeur), I2 (contrôle du tag), I3 (`builderEnv`), I4 (`OPENAGENT_DISABLE_UPDATES=1` dans les lanceurs), M1 (dépôt lu dans `build.publish`), M3 (`packaged` dans le statut). Vérification :
- suite complète `tests/all.mts` **651/651** (637 + 14 : updater +7 → 13, release-win +7 → 15), 0 échec ; tsc core : les 5 erreurs préexistantes seulement ; tsc renderer : 0 ;
- RED d'abord : release-win 9 échecs dont `--dry-run` qui acceptait un tag `v<version>` poussé sur le remote ; updater 7 échecs ; garde I4 listant les 14 lanceurs ; `test:package` sur l'ancien paquet (`packaged` absent) ; `update-visual` (« version de développement » sur une app empaquetée). Trois mutations de `createInstallNow` (sans `await stop()`, sans pré-contrôle, sans relance) attrapées par les tests ;
- `package:win` OK ; `test:package` PASS (statut `packaged: true`, `update-install-now` refusé par le vrai main.cjs, worker qui répond ensuite à `list_folders`) ; `test:update-ui` PASS ; `test:update` PASS (v0.2.1 trouvée, téléchargée, SHA-512 vérifié, rien installé) ; `bridge-real.cjs` PASS (updates coupées) ;
- `release-win.cjs --dry-run` après les commits, non poussés : refusé « 3 commit(s) local(aux) absent(s) de GitHub » — attendu.

**Sécurité** : installeur **non signé** → Windows SmartScreen avertit au premier lancement. Intégrité de chaque mise à jour par SHA-512 (`latest.yml`) sur HTTPS ; **la sécurité des mises à jour repose sur le compte GitHub `JLSkyzer`** : quiconque peut publier une release sur ce dépôt peut livrer une mise à jour. La signature pourra s'ajouter via `CSC_LINK`/`CSC_KEY_PASSWORD` sans changer le code.

**Publier une version** : augmenter `version` dans `electron/package.json`, commiter et pousser, `npm run release:win` depuis `electron/`, puis relire et publier le brouillon sur GitHub. Les apps installées ne voient la version qu'une fois le brouillon publié. **Ne rien pousser sur la branche par défaut entre `release:win` et la publication du brouillon** : GitHub crée le tag au moment de la publication, sur la tête de la branche par défaut — le tag pointerait sinon sur un autre code que celui de l'installeur.

**Tests et GitHub de production** (revue finale, I4) : chaque test qui lance `release/win-unpacked/openagent.exe` (`final-e2e*.cjs`, `bridge-real.cjs`, 14 fichiers) pose `OPENAGENT_DISABLE_UPDATES=1` — sinon chaque exécution interrogeait le vrai GitHub et, une version plus récente publiée, aurait pu la télécharger dans le vrai `%LOCALAPPDATA%\openagent-desktop-updater` puis l'installer à la fermeture. Seuls `package-smoke`, `update-e2e` et `install-e2e` font tourner l'updater, exprès, contre un port refusé ou un flux loopback. Un test de garde (`updater.test.mts`) parcourt `tests/` et échoue sur tout nouveau lanceur qui l'oublierait.

**Ce qui n'a jamais été exécuté** : le chemin de production `quitAndInstall(true, true)` (installation silencieuse **puis relance**) — `install-e2e` utilise `OPENAGENT_UPDATE_NO_RELAUNCH=1`, donc la relance automatique après mise à jour n'est prouvée que par lecture. De plus, `install-e2e` a été lancé AVANT le correctif I1 : le nouvel ordre « arrêt du worker → installeur » sur une mise à jour réellement prête n'a pas été rejoué de bout en bout (ce test ne se relance que sur accord explicite) ; il est prouvé par la structure du code (`createInstallNow`, testé avec de vraies fonctions async qui journalisent l'ordre) et le refus sans mise à jour prête est prouvé dans la vraie app empaquetée (`test:package`).

**Limites connues** : les harnais de test visuels qui contournent `main.cjs` journalisent « Opération IPC inconnue » pour `update-status` (rejet attrapé par le renderer, sans effet sur les tests) ; la vérification d'amont du script compare la référence de suivi locale (pas de fetch) et la branche courante seulement ; `build()` des scripts e2e et `httpGetJson` n'ont pas de délai maximal (avant toute installation / en loopback).

**Hors scope** : signature du code, macOS/Linux, intégration continue, canal bêta, publication automatique.

### Bilan du lot — cœur agent : écarts avec Python corrigés (2026-10-03)

Corrige les 5 écarts graves et 8 moyens retenus de l'audit du 2026-10-03 (`docs/superpowers/specs/2026-10-03-agent-core-audit.md`), selon la conception validée (`docs/superpowers/specs/2026-10-03-agent-core-parity-design.md`) et le plan `docs/superpowers/plans/2026-10-03-agent-core-parity.md`. TDD réel (serveur HTTP local compatible OpenAI, vrais fichiers, vrai worker, vrai moteur GGUF, vraies fenêtres Electron), RED vérifié avant chaque implémentation, une revue indépendante par tâche. Commits a5abde2 (plan) puis 25c23c9, 1bc205c, 2c40263, 77da61f, c633c25, 4c7f776, 8190837 (code), puis la vague de corrections de la revue finale de branche : d1490b2, 8ed8f18, 2b7040a, 82bf6e5, 59b4735, 84f04ad (voir « Corrections de la revue finale de branche »).

**Livré :**
- **H1** — `max_tokens` suit le barème Python (`provider.mts::OUTPUT_CAPS` : 16 384 together/mistral/gemini/openrouter, 8 192 groq/lmstudio/llamacpp, rien pour ollama), moteur GGUF à 8 192 (`LOCAL_OUTPUT_CAP`) ; `reserved_tokens` ne sert plus qu'au budget. `finish_reason: "length"` (et `stopReason: "maxTokens"` du GGUF) : texte gardé + « [Réponse tronquée : limite de sortie atteinte] » (la notice seule si la réponse est vide, jamais « Réponse vide »), appels d'outils de cette réponse jamais exécutés (résultat « Erreur : arguments tronqués… »), le tour continue ; un appel coupé dans son identifiant ou son nom est écarté au lieu de lever. `content_filter` et fin inconnue restent des erreurs. Le champ `truncated` n'est jamais enregistré ni renvoyé à un fournisseur.
- **H2** — 100 appels au modèle par tour par défaut, validation jusqu'à 150, message « Limite de tours atteinte (N appels au modèle)… réponds « continue » pour reprendre. »
- **H3** — requête construite par `core/request-context.mts` : tours précédents réduits aux messages utilisateur et au texte de l'assistant, pièces jointes anciennes en `[pièce jointe : <nom>]`, tour en cours entier ; budget `fenêtre − reserved_tokens` (fenêtre d'un fournisseur HTTP : `max_tokens` s'il est réglé, sinon `CONTEXT_WINDOWS` ; fenêtre du GGUF : min(vraie taille de contexte du moteur, `max_tokens` s'il est réglé), la table n'est jamais utilisée) ; dépassement → plus anciens résultats d'outils du tour en cours remplacés un par un par `[sortie de <outil> retirée pour tenir dans le contexte : <n> caractères]`, sinon « Contexte plein : compacte ou efface la conversation » sans rien envoyer. Table et estimation dans `core/context-budget.mts`, importé tel quel par la jauge et par l'onglet Contexte (pas de copie : un vrai build Vite le regroupe).
- **H4** — à l'enregistrement après un arrêt ou une erreur, chaque appel d'outil **de ce tour** sans résultat reçoit « Interrompu par l'utilisateur » / « Interrompu : <erreur> », dans l'ordre des appels, aussi envoyé à l'écran (même nombre de messages que le fichier). Les appels sans résultat des tours plus anciens ne sont pas touchés (H3 ne les renvoie jamais ; les fermer aurait décalé les indices écran / fichier). Corrige aussi L6. Le texte déjà diffusé est gardé quelle que soit la cause de la fin.
- **H5** — `files_ask: true` par défaut (`search_ask` reste `false`) ; « Toujours » mémorisé en mémoire du worker (dossier + outil) pour toutes les catégories, plus rien écrit dans la config ; bouton « Toujours (cette session) » ; réglage « Écritures : fichiers, git, mémoire ». Les « Toujours » écrits par les versions précédentes restent. Retirer ou ignorer la confiance d'un projet oublie aussi ses « Toujours » de session.
- **M1** — refus nommant le champ et la règle (« Arguments invalides pour run_command : timeout doit être un entier entre 1 et 600 », « … : JSON illisible ») ; `"120"` → 120, `"true"`/`"false"` → booléen ; clé non déclarée retirée — seulement pour les outils déclarés par `defineTool` (intégrés et plugins Node) : les outils MCP reçoivent leurs arguments tels quels, la validation reste celle du serveur.
- **M2** — `create_file` crée ses dossiers parents sous les mêmes gardes (projet, jonction, chemins ignorés/protégés), `create_dir` récursif (« Existe déjà » si présent), écrasement refusé avec « le fichier existe : utilise edit_file, ou delete_file puis create_file » ; garde Next.js qui demande `edit_file`.
- **M3** — `read_file` partiel : `[Lignes X–Y sur N]`, puis `[Tronqué : relis avec offset=<Y+1>]` seulement s'il reste des lignes après Y, le tout dans 50 000 caractères. **Le marqueur avance toujours** (`offset=<Y+1>`). Quand la première ligne affichée est elle-même coupée par la limite, une ligne le dit : « [Ligne Y coupée : C caractères affichés sur L ; la suite de cette ligne n'est pas lisible avec read_file] » — jamais de renvoi vers `grep_file`. Un fichier qui se termine par un saut de ligne ne compte plus une dernière ligne fantôme (`read_file` et `view_file`). Un décalage au-delà de la fin répond « [Le fichier a N lignes : rien à partir de la ligne X] ».
- **M6 / M7** — prompt système construit depuis les outils réellement envoyés (`core/system-prompt.mts`), consignes des modes ask et plan, ligne cmd.exe sous Windows (seulement si `run_command` est offert).
- **M8** — jusqu'à 2 nouvelles tentatives avant le premier octet (408, 409, 429, 5xx, erreur réseau portant un code système ou undici), `Retry-After` (≤ 30 s ; en secondes seulement si c'est un nombre, en date HTTP seulement s'il contient des lettres) sinon 1 s puis 3 s, interrompues par Stop ; délai d'inactivité de 120 s (« Le fournisseur ne répond plus (120 s) ») au lieu du plafond fixe de 300 s, texte partiel conservé.
- **M9** — « Erreur du provider (<code>) : <message> », message lu dans le corps (`error.message`, ou `error` si c'est une chaîne comme chez Ollama), 500 caractères, clé d'API masquée par `***` avant la coupe ; même traitement pour un morceau d'erreur du flux ; indices après ` — ` pour 401 et 429.
- **M12** — identifiants GGUF `local-<uuid>`.

**Décisions d'écriture du plan (1–13), telles qu'elles se sont terminées :**
1. Le budget compte le prompt système, les schémas d'outils (en JSON) et les messages (texte, noms et arguments d'appels, résultats) ; les images ne sont pas comptées. Mesure du 2026-10-03 sur une vraie requête du worker (projet vide, Windows), après les changements de description de la tâche 6 : les 33 schémas d'outils intégrés pèsent 11 769 caractères (≈ 2 942 jetons), le prompt système 1 092 caractères ; partie fixe ≈ 3 215 jetons.
2. Fenêtre du GGUF = `context.contextSize` réel du moteur, plafonné par `max_tokens` si l'utilisateur l'a réglé.
3. Toute erreur HTTP se lit « Erreur du provider (<code>) : <message> », ou « Erreur du provider (<code>). » sans corps ; 401 et 429 gardent un indice ; un corps `{"error":"…"}` en chaîne est lu comme `error.message`.
4. Le texte déjà diffusé est gardé sur n'importe quelle erreur, pas seulement un Stop ou l'inactivité : l'écran et le fichier doivent concorder.
5. Les messages de fermeture de H4 sont aussi envoyés à l'écran (même nombre de messages que le fichier).
6. Une réponse tronquée sans texte devient la notice seule, sans lignes vides devant ; jamais « Réponse vide ».
7. Seules les erreurs réseau portant un `cause.code` système ou undici sont retentées ; une redirection refusée et une expiration d'inactivité ne le sont pas.
8. Réglages réservés aux tests : `retryDelaysMs` (option du constructeur du fournisseur) et `OPENAGENT_PROVIDER_IDLE_MS` (env de test du worker, sur le modèle d'`OPENAGENT_LONG_RUN_MS`).
9. Pas de coercition « nombre » : `ToolSpec` ne connaît que `string | integer | boolean`, donc seuls les entiers et les booléens sont convertis ; les noms de champ des erreurs sont écrits sans guillemets.
10. La ligne Windows du prompt n'est ajoutée que si `run_command` est parmi les outils envoyés (le prompt ne nomme pas un outil que le modèle ne peut pas appeler).
11. `read_file` : un en-tête dès qu'une lecture est partielle ; marqueur de reprise seulement s'il reste des lignes après Y ; décalage au-delà de la fin → « [Le fichier a N lignes : rien à partir de la ligne X] ».
12. Le GGUF signale lui-même sa coupe (`metadata.stopReason === "maxTokens"`, node-llama-cpp 3.21.1) ; elle est traitée comme `finish_reason: "length"`.
13. Un commit par tâche ; le push n'a pas lieu à la fin de la tâche 7 : il se fera après la revue finale de toute la branche et de sa vague de corrections (décision du contrôleur : garder hors du dépôt distant un éventuel problème d'intégration non relu). Poussé le 2026-10-03 après la revue finale et la relecture de sa vague de corrections (`a5abde2..cfed6cd` sur `origin/master`).
- **Décision de pré-vérification F12 (marqueur de `read_file` = `offset=<Y>` quand la coupe tombe dans la ligne Y), ANNULÉE à la tâche 6** : le marqueur pointait la ligne coupée elle-même, donc relire renvoyait le même préfixe et le modèle bouclait jusqu'à la limite de tours (trouvé par la revue de la tâche 6). Remplacée par `offset=<Y+1>` toujours plus grand que le décalage demandé, plus la note « Ligne Y coupée ».

**Bugs trouvés et corrigés pendant le lot, au-delà de l'audit :**
- **Perte de données préexistante** (depuis a91e6e2) : un tour qui échoue AVANT de démarrer (lecture des outils, des instructions ou de l'historique) enregistrait `[...[], ...produit]` = `[]` et vidait la branche, y compris en écrasant un fichier de conversation volontairement conservé parce qu'illisible. L'erreur n'enregistre plus que si le tour a démarré. Test réel du worker : RED 335 → 170 octets (la branche était vidée), GREEN fichier identique octet pour octet. Règle affinée ensuite par la revue finale (M2 ci-dessous) : l'historique est lu avant les outils et les instructions, donc seul un fichier de conversation illisible empêche désormais l'enregistrement (il reste intact) ; un échec des outils ou des instructions enregistre l'historique plus le message, comme l'écran.
- **Résumé de compaction tronqué** : un résumé coupé par la limite de sortie est refusé (rien remplacé, rien écrit dans la mémoire du projet), au lieu de remplacer silencieusement le début de la conversation (F3).
- **« Toujours » de session et confiance** : retirer ou ignorer la confiance d'un projet oublie maintenant ses « Toujours » de session (l'onglet Outils le promet).
- **Deux tests visuels cassés par des lots plus anciens, réparés** : `test:settings-tabs` depuis 3e113ad (la ligne « répertoire de données » affiche le vrai `data_home`, la vérification attendait `.openagent`/« défaut ») et `test:settings` depuis 7f86503 (la restauration du dernier dossier activait un dossier semé : `restore_last_folder: false`, comme pour l'export et la palette).
- Aussi : un appel coupé dans son identifiant ou son nom ne fait plus lever « Appel outil invalide » ; un `Retry-After` non standard (« 0.5 », « -1 ») ne provoque plus une relance immédiate.

**Corrections de la revue finale de branche (2026-10-03)** — RED vérifié avant chaque correctif :
- **I1 — arguments illisibles renvoyés au fournisseur** (d1490b2) : un appel coupé par la limite de sortie (`{"path":"x","content":"export default function`) ou refusé « JSON illisible » restait dans le tour en cours, donc repartait tel quel dans la requête suivante ; un fournisseur qui analyse les arguments de l'assistant répond 400, ce qui annulait H1 (« le tour continue »). `requestMessages` envoie désormais `{}` pour tout appel du tour en cours dont les arguments ne sont pas un objet JSON ; seule la requête change, le fichier et l'écran gardent l'original. Preuve : le serveur HTTP des tests `agent-parity` analyse chaque `tool_calls[].function.arguments` reçu et répond 400 sinon — RED : les deux tests (coupe dans `create_file`, « JSON illisible ») échouaient en « Erreur du provider (400) » ; GREEN : la requête suivante réussit, le transcript garde les arguments coupés.
- **M2 — écran en avance d'un message sur le fichier** (2b7040a) : l'écran affiche le message de l'utilisateur dès `send-started` ; si la lecture des outils ou des instructions échouait, rien n'était enregistré, et un ✏️/🔄 ultérieur (`keep` = indice écran) coupait le fichier au mauvais endroit. `runSend` lit maintenant la conversation, applique `keep` et construit le tour AVANT `registerTools`/`buildInstructions` : un échec ensuite enregistre historique + message utilisateur comme tout tour démarré. Seul un fichier de conversation illisible empêche encore l'enregistrement (garde `if (collected.length)` conservée). Preuve (vrai worker, `config.json` du projet illisible) — RED : le fichier ne finissait pas par « encore » ; GREEN : il finit par ce message, et une édition à l'indice 2 coupe au même endroit que l'écran ; cas séparé : un `conversations.json` illisible reste identique octet pour octet.
- **M3 — sortie demandée non réservée dans la fenêtre** (8ed8f18) : le budget H3 ne gardait libre que `reserved_tokens` alors que jusqu'à 16 384 jetons de sortie étaient demandés (mistral : fenêtre 32 000, plafond 16 384), d'où un 400 possible. À chaque appel du modèle par l'agent, le `max_tokens` envoyé est maintenant `min(plafond, fenêtre − requête estimée)`, jamais sous 1 ; sans plafond (ollama) rien n'est envoyé, et sans fenêtre connue le plafond du fournisseur s'applique, comme avant. Le GGUF reçoit le même calcul avec sa propre fenêtre et le plafond 8 192 (`local-engine.mts::localProvider`, utilisé par le worker). Le budget H3 est inchangé ; comme la requête tient dans `fenêtre − reserved_tokens`, la sortie autorisée vaut au moins `min(plafond, reserved_tokens)`. Preuves — HTTP (`agent-parity`) RED 16384 au lieu de 9999, GREEN réduit / plafond plein / 1 / rien pour ollama ; vrai worker (`worker-send`, mistral, `max_tokens` 8 000) RED 16384 au lieu de 4783, GREEN `8000 − estimation de la requête reçue` ; vrai moteur GGUF RED 15 080 caractères générés (plafond 8 192) au lieu d'au plus 24 jetons, GREEN.
- **M5** (82bf6e5) : la bannière de confiance et l'onglet Outils décrivent `files_ask` comme « confirmation des écritures : fichiers, git, mémoire » (un test l'épingle désormais ; aucun ne fixait l'ancien texte).
- **M6** (59b4735) : `ProviderError.retryAfter`, jamais lu (les relances lisent l'en-tête via `retryAfterMs`), retiré avec la seule assertion qui le testait (`null`).
- **Test `final-e2e-lot2`** (84f04ad) : attend `[data-setting="agent_mode"]` avant de cliquer (le panneau n'est rendu qu'après l'aller-retour `global-settings`).

**Tests modifiés parce qu'ils décrivaient l'ancien comportement** : `worker-attachments` (pièce jointe réexpansée), `worker-trust` (« Toujours » écrit dans le projet), `tool-kit` (clé inconnue et `'3'` refusés), `worker-send`, `chat-visual`, `attachments-visual` (le fichier du tour précédent est une ligne `[pièce jointe : …]`), `settings-tabs-visual`, `settings-visual`, `final-e2e-lot2/3` (défaut `files_ask:false`, ancien libellé « Toujours », deuxième bannière de `git_checkout`), `final-e2e-lot5` (`max_tokens` 18 000, messages de 6 400 caractères : le tour réel doit tenir dans le budget avec le prompt et les schémas), `context-visual` et `worker-compact` (échec simulé par un 500, désormais retenté → 400), `worker-local-model` (la compaction locale refuse le résumé coupé), `agent.test` (429 + Retry-After 3 s), assertions `/nombre/` des tests git, shell et web.

**Vérification après la vague de corrections (2026-10-03, HEAD 84f04ad, depuis `electron/`)** :
- suite complète `node --experimental-strip-types --test tests/all.mts` **712/712** (706 + 6 nouveaux : `request-context` 1, `agent-parity` 1, `local-engine` 1, `worker-send` 2, `project-trust` 1), 0 échec, 301 s ;
- `tsc --noEmit -p tsconfig.core.json` : uniquement les 5 erreurs préexistantes ; `tsc --noEmit -p renderer-src/tsconfig.json` : 0 ;
- `npm run package:win` OK (build Vite du renderer compris), puis `test:package` **PASS** ;
- `final-e2e-lot2` sur ce paquet : 12 exécutions, 12 PASS, aucun EPERM (boucle lancée avant la consigne de ne plus relancer l'app en boucle ; aucune autre exécution ensuite). Ces passages ne prouvent pas que la course a disparu ;
- les autres tests visuels et e2e (`test:permission`, `test:settings`, `test:chat`, `test:context`, `test:localmodel`, `test:attach`, `lot3`, `lot5`) n'ont **pas** été relancés après cette vague.

**Vérification initiale (2026-10-03, HEAD 8190837, depuis `electron/`)** :
- suite complète `node --experimental-strip-types --test tests/all.mts` **706/706** (651 avant le lot + 55 nouveaux), deux fois de suite, 0 échec (271 s puis 278 s) ; `worker-folders` « activate_folder », connu pour être instable, n'a pas échoué ;
- `tsc --noEmit -p tsconfig.core.json` : uniquement les 5 erreurs préexistantes (`local-engine.mts`, `local-provider.mts`, `pdf-loader.ts`, `local-provider.test.mts` ×2) ; `tsc --noEmit -p renderer-src/tsconfig.json` : 0 erreur ;
- `npm run package:win` OK (build du renderer Vite compris) ;
- tests visuels et empaquetés, relancés après ce build : `test:package` **PASS** ; `test:permission` **PASS** (défaut qui demande, Autoriser / Refuser / « Toujours (cette session) », rien écrit dans la config) ; `test:settings-tabs` **PASS** ; `test:settings` **PASS** ; `test:chat` **PASS** ; `test:context` **PASS** (jauge inchangée, erreur 400 lisible) ; `test:localmodel` **PASS** ; `test:attach` **PASS** ;
- `final-e2e-lot5` **PASS** dès la première exécution ;
- **`final-e2e-lot2` et `final-e2e-lot3` : FAIL à la première exécution, PASS aux suivantes. Les deux sont instables ; pour `lot3` et pour un des modes du `lot2` l'instabilité existe aussi sur le code d'avant le lot.** Mesures, même machine, paquets construits à part (HEAD et a5abde2 dans un worktree), exécutions alternées :
  - `lot3` (« waitFor timed out » dans `send`, attente du message utilisateur à l'écran, premier envoi de la preuve 3) : 1 échec sur 10 exécutions du code du lot (9 PASS) ; **le même échec au même endroit : 2 échecs sur 6 sur le code d'avant le lot** ;
  - `lot2`, mode « EPERM : operation not permitted, rename … conversations.json » au `fork` qui suit immédiatement `save-messages` : 3 échecs sur 22 exécutions du lot, **1 sur 18 sur le code d'avant le lot** (même signature ; `json-store` et `conversations` ne sont pas touchés par le lot) ;
  - `lot2`, mode « Cannot read properties of null (reading 'click') » : 5 échecs sur 22 exécutions du lot, 0 sur 18 sur le code d'avant le lot. Cause dans le test : il clique `[data-setting="agent_mode"]` dès que la boîte de dialogue existe, alors que le panneau n'est rendu qu'après la lecture des réglages par le worker (0 à 50 ms mesurés dans les deux versions avec une sonde jetée). Aucun fichier du chemin de lecture des réglages n'a changé dans le lot ; l'écart 5/22 contre 0/18 n'est pas expliqué avec certitude. **Correctif de test proposé, non appliqué** : attendre ce sélecteur avant de cliquer (avec cette attente, 3 exécutions sur 3 passent) ;
  - au total sur le code du lot : `lot2` 14 PASS / 8 FAIL sur 22 exécutions, `lot3` 9 PASS / 1 FAIL sur 10 ;
- captures relues à l'œil : `permission-1-banner.png` (bannière create_file avec « Toujours (cette session) », Autoriser, Refuser ; tour en cours, bouton d'arrêt), `permission-3-always.png` (commande refusée, puis deux `create_file` exécutés sans bannière après « Toujours »), `settings-permissions.png` (« Écritures : fichiers, git, mémoire » coché, Recherche internet décoché), `lot3-1-git-work.png` (carte READ git_status, puis WRITE create_file / git_add / git_commit avec le vrai résultat du commit) ; chacune montre l'état que le test annonce ;
- durée des tests GGUF avec le plafond 8 192 (le modèle jouet `stories260K` n'émet jamais de fin : chaque génération va au plafond), mesurée sur les deux exécutions de la suite : tour réel `worker::send` avec `localModel` 15,4 s puis 17,1 s ; compaction locale (résumé coupé refusé) 13,7 s puis 14,0 s ; `completeLocal` sans `maxTokens` 13,9 s puis 14,2 s. Leurs délais d'expiration sont à 180 s.

**Limites connues** :
- un `max_tokens` réglé sous ≈ 6 000 ne laisse plus de place : la partie fixe d'une requête (prompt système + 33 schémas d'outils) pèse à elle seule ≈ 3 215 jetons (mesuré : schémas 11 769 caractères, ≈ 2 942 jetons ; prompt système Windows 1 092 caractères) ; tout envoi répond alors « Contexte plein ». L'estimation (4 caractères par jeton) reste une estimation. Depuis 0ee47ff (outil `analyze_project_and_init`) il y a 34 schémas : la partie fixe est un peu au-dessus de ces chiffres, non remesurée ;
- la jauge compte le texte des messages, pas cette partie fixe ; pour un modèle GGUF elle utilise encore la fenêtre du fournisseur distant de la connexion, pas celle du moteur (le worker, lui, utilise celle du moteur) ;
- les « Toujours » enregistrés entre le 2026-09-15 (a91e6e2) et le 2026-10-02 (419dbec) ont écrit `files_ask: false` sans trace d'approbation : ce sont devenus des assouplissements en attente (les écritures demandent de nouveau tant que le projet n'est pas approuvé) — échec fermé, cohérent avec la règle de confiance ;
- aucun test ne couvre une compaction locale GGUF réussie : le modèle jouet atteint toujours le plafond, donc le test attend le refus du résumé coupé ;
- les tests GGUF sont lents (13 à 17 s chacun, pour trois d'entre eux) ;
- `fitToBudget` est quadratique (il re-sérialise les schémas et reparcourt les messages à chaque remplacement) : de la latence sur un long tour à nombreux gros résultats ;
- un `create_file` refusé peut laisser des dossiers parents vides dans le projet (noms invalides sous Windows comme `a?.txt`, noms réservés) ; fenêtre TOCTOU entre le `lstat` d'un niveau et le `mkdir` suivant (même classe que `edit_file`) ;
- les harnais visuels qui contournent `main.cjs` journalisent « Opération IPC inconnue » / « opération inattendue » pour `update-status`, `connection-snapshot`, `index-status` (bruit, sans effet) ;
- `capturePage()` n'a pas de délai maximal dans `capture-helper.cjs` (un test visuel peut se bloquer) ;
- seules les erreurs réseau portant un code système/undici sont retentées ; une expiration d'inactivité ne l'est pas ; la signature de la détection de boucle est calculée sur le JSON brut (« 120 » et 120 échappent à la série, borné par `maxSteps`) ;
- `final-e2e-lot2` et `final-e2e-lot3` ont été instables (voir plus haut) ; l'attente du panneau est maintenant appliquée au lot2 (84f04ad), sans preuve que la course a disparu ; le mode « EPERM rename conversations.json » du lot2 (préexistant) et l'instabilité du lot3 ne sont pas traités ;
- **M4** : un « Toujours » de session est mémorisé sur (dossier, nom d'outil) seulement : si deux sources exposent le même nom (par exemple un serveur MCP remplacé par un autre), l'accord donné à la première vaut pour l'autre implémentation jusqu'à la fermeture de l'app ;
- ~~la compaction n'applique pas le calcul M3~~ **corrigé (b7b7dc5)** : la compaction envoie `max(1, min(plafond, fenêtre − requête estimée))` (même fenêtre que l'agent, `windowFor` dans `worker.mjs`) ; sans plafond (ollama) elle n'envoie pas `max_tokens` ; si le prompt de résumé remplit à lui seul la fenêtre, le fournisseur n'est pas appelé et la compaction échoue (`compact-failed`, « Contexte plein : la conversation est trop longue pour être compactée avec ce modèle — efface-la ou change de modèle »), conversation et mémoire intactes. Suite complète 717/717.

**Hors scope (inchangé)** : M4 (appels d'outils écrits en texte par un modèle HTTP local), M5 (recherche web forcée pour les modèles locaux), M10 (fusion du prompt système pour LM Studio), M11 (démarrage automatique d'Ollama / LM Studio / llama.cpp — rejoint le refus des serveurs externes), L1–L5 ; détecteur de boucle, modes ask/plan en lecture seule (décisions déjà documentées) ; aucun réglage utilisateur pour la limite de sortie ou le nombre d'appels.

**Suite (2026-10-03, 0ee47ff)** : `analyze_project_and_init` est maintenant un outil agent (la limite « pas un outil agent » des Tâche 85 et « hors scope » ci-dessus ne tient plus). Catégorie `write` (demande en mode « demander », refusé en ask/plan/strict), un seul paramètre `overwrite` (booléen, faux par défaut), **aucun paramètre dossier** : il n'agit que sur le dossier du projet actif, jamais ailleurs (l'outil Python acceptait n'importe quel dossier ; une clé `folder` envoyée par le modèle est retirée par la validation). `initializeProject` n'accepte pas de signal d'arrêt : seul un appel déjà annulé est refusé avant l'exécution. Tests : `tests/worker-project-tool.test.mts` (7, vrai worker + faux serveur de modèle HTTP).

### Bilan du lot — bascule finale sans Python (2026-10-04)

Conception : `docs/superpowers/specs/2026-10-04-python-removal-design.md` ; plan : `docs/superpowers/plans/2026-10-04-python-removal.md`. L'application Electron devient la seule application du dépôt ; l'application Python (interface NiceGUI, commande `openagent`, ses tests et son packaging) n'est plus sur master, mais reste atteignable.

**Archive, avant toute suppression (Tâche 1) :**
- branche `archive/native-desktop-attempt` = `e70c838` : elle contient les 4 fichiers Python modifiés par l'utilisateur et non commités, plus 8 fichiers sous `openagenticskyzer/desktop/` (tentative de GUI native). Vérifiée ARCHIVE-IDENTICAL : contenu comparé à la copie de travail avec fins de ligne normalisées ;
- tag annoté `python-final` = objet `ffd16fe`, qui pointe sur le commit `ce49688` (dernier état de master avec l'application Python) ;
- `git ls-remote origin refs/tags/python-final refs/heads/archive/native-desktop-attempt` relu en fin de lot : le tag (`ffd16fe`) et la branche (`e70c838`) sont sur origin.

**Retiré (Tâche 2, commit `2109f99`)** : 97 fichiers, 16 584 suppressions de lignes — `openagenticskyzer/` 65 fichiers, `tests/` (suite Python) 28 fichiers, `pyproject.toml`, `requirements.txt`, `scratchpad_base_context_bar.py`, `install.bat`. Rien d'autre : `electron/`, `docs/`, `tasks/`, `.claude`, `.gitignore`, `app_launcher.bat`, `app_launcher.ps1` et les dossiers locaux non suivis n'ont pas été touchés.

**Classement du `git grep` dans `electron/` (aucune dépendance au code Python)** — les mentions restantes sont :
- `core/project-analyzer.mts` : détection de `requirements.txt` / `pyproject.toml` dans les projets des utilisateurs (fonction de l'app, sans lien avec l'ancienne application) ;
- test `project-init-visual.cjs` : écrit un `requirements.txt` dans un faux projet ;
- nom du dépôt GitHub `openagenticskyzer` dans `package.json` (`build.publish`) et `release-win.test.mts` : c'est le nom du dépôt, pas du dossier Python ;
- un commentaire de `renderer-src/src/theme/theme.css` qui cite l'ancien fichier de thème Python.

**Vérifications après la suppression et à la fin du lot (depuis `electron/`)** :
- suite complète `tests/all.mts` : **726/726** passent (relevé après le retrait, puis refait dans un clone vierge pendant la Tâche 3) ;
- `tsc --noEmit -p tsconfig.core.json` : les 5 erreurs préexistantes seulement ; `tsc --noEmit -p renderer-src/tsconfig.json` : 0 ;
- `npm run package:win` : sortie 0 (build Vite du renderer, installeur NSIS `openagent-Setup-0.2.0.exe`) ; puis `npm run test:package`, lancé **une seule fois** : **PASS** « packaged executable launches outside npm start and loads the real UI » (statut de l'updater `error net::ERR_CONNECTION_REFUSED` attendu, `update-install-now` refusé sans mise à jour prête, le worker répond à `list_folders`). `tests/package-smoke.cjs` ne mentionne pas Python : il prouve que l'exécutable packagé démarre hors de `npm start` et charge l'interface, pas qu'aucun Python n'est présent (voir la limite en fin de bilan).
- Non relancés dans ce lot : `test:install`, les tests visuels et e2e autres que `test:package`.

**Documentation (Tâche 3, commit `2bc3ad4`)** : README et CONTRIBUTING ne décrivent plus que l'application Electron (installation, développement, publication) ; l'application Python est signalée au tag `python-final`. 26 affirmations du README ont été vérifiées contre le code, 24 gardées, 2 corrigées (libellé des permissions : écritures, commandes et outils d'extension demandent confirmation, la recherche web non par défaut ; données dans `~/.openagent` par défaut car le dossier est relocalisable). Un clone vierge a fait `npm ci`, `renderer:build` et la suite : 726/726. Module par fonctionnalité :
- fournisseurs et connexions : `core/connections.mts` ; moteur `.gguf` : `core/local-engine.mts`, `core/local-provider.mts`, `core/gguf-library.mts` ;
- modes et permissions : `core/agent.mts`, `core/settings.mts`, « Toujours » de session dans `worker.mjs` ;
- outils : `core/workspace.mts` (fichiers, recherche de code), `core/git-tools.mts`, `core/shell-tool.mts`, `core/web-tools.mts`, `core/memory-tools.mts`, `core/project-analyzer.mts`, `core/search-tools.mts` ;
- extensions : `core/mcp-config.mts`, `core/mcp-client.mts`, `core/plugin-loader.mts`, `core/project-trust.mts` ;
- conversation : `core/conversations.mts` (branches), `core/attachments.mts`, `core/compact.mts`, `core/context-budget.mts`, `core/export.mts`, `core/prompts.mts`, `core/folders.mts`, `core/semantic-index.mts`, `core/knowledge-base.mts` ;
- installation et mises à jour : `package.json` (`build.nsis`, `build.publish`), `updater.cjs`, `scripts/release-win.cjs`.
Limite : « Node.js 24 » est la version testée (celle de la machine et d'Electron 44.4.2), pas un minimum prouvé.

**Reste sur le disque de l'utilisateur, non suivi, jamais supprimé par ce lot** (à supprimer si l'utilisateur le souhaite) : `.venv`, `openagentic_ai/`, `openagenticskyzer.egg-info`, `.pytest_cache`, les dossiers `__pycache__` laissés dans les anciens `openagenticskyzer/` et `tests/` (ignorés par git), et toute installation Python ancienne hors du dépôt. `~/.openagent` n'a pas été touché.

**Abandonné : la commande `openagent` (CLI Python).** Elle n'a pas d'équivalent dans l'application Electron et n'est plus livrée ; elle reste atteignable au tag `python-final` (`git show python-final:<chemin>`, ou `git checkout python-final` dans un dossier séparé).

**Résultat de la liste de migration (`tasks/todo.md`, lignes 9 à 15), avec preuve ou reste pour chaque ligne :**
- cochée : « Moteur Node » (Bilan cœur agent 2026-10-03 ; Bilan audit + compaction 2026-10-01 ; Bilan « outils du moteur ») ;
- cochée : « Packager et tester Windows sans Python, supprimer les anciens chemins actifs, documenter npm/exécutable » (ce bilan ; Bilan installeur Windows 2026-10-02) ;
- ouverte : « Stockage Node » — aucun bilan ne prouve la ligne entière (sauvegarde avant transformation seulement dans une section de lot sans bilan ; aucune conversion vérifiée des données Python existantes) ;
- ouverte : « Modèles locaux, téléchargements, index/BDC, extensions et MCP » — les téléchargements et la gestion de serveurs externes ont été écartés par l'utilisateur (2026-09-27), la ligne n'a pas été réécrite ; le reste est prouvé ;
- ouverte : « Vérifier chaque ligne de la matrice de parité » — jamais fait ligne par ligne ; couvert par des audits qui disent eux-mêmes ne pas tout couvrir ;
- ouverte : « Commit/push des changements propres… » — la migration n'est pas close tant que les lignes ci-dessus restent ouvertes, et des modifications de docs de l'utilisateur sont volontairement restées non commitées.
Les cases déjà cochées avant ce lot (lignes 5 à 8 et « Interface Electron ») n'ont pas été modifiées. Le titre de section (« CONCEPTION, NON LIVRÉE ») et le paragraphe qui suit la liste (« Le shell Electron/pont Python précédent existe encore… ») n'ont pas été réécrits : ils sont périmés sur le pont Python (retiré) mais l'interdiction d'annoncer la migration terminée reste vraie tant que quatre lignes sont ouvertes.

**Ce que cette vérification ne couvre PAS** : le comportement de l'application empaquetée au-delà de `test:package` (aucun test visuel ou e2e relancé, `test:install` non relancé) ; aucune exécution sur une machine propre sans Python n'a eu lieu : `test:package` lance l'exécutable depuis la machine de développement et ne prouve donc pas, à lui seul, l'absence de toute dépendance à un Python installé (seul le `git grep` dans `electron/` ci-dessus l'établit, pour le code). Les avertissements « signing with signtool.exe » du build n'ont pas été examinés : l'installeur est tenu pour non signé d'après le bilan du 2026-10-02, non re-vérifié ici.

### Bilan du lot — clôture de la migration (2026-10-04)

Conception : `docs/superpowers/specs/2026-10-04-migration-closure-design.md` ; plan : `docs/superpowers/plans/2026-10-04-migration-closure.md` ; audit : `docs/superpowers/specs/2026-10-04-parity-matrix-audit.md`.

**Données Python sûres :**
- R1 — `folders.json` : chaque entrée est ramenée à une clé canonique (`realpath`, sinon chemin résolu ; casse ignorée sous Windows), les doublons fusionnés en gardant la date la plus récente (comparée en temps : Python écrivait l'heure locale, Electron l'heure UTC) ; une date illisible est « inconnue » : triée en dernier et jamais archivée ; le fichier est réécrit une fois, l'original reste dans `folders.json.pre-electron.bak` ; une réécriture impossible (fichier en lecture seule) ne fait jamais échouer la lecture. Tests : `folders.test.mts` (7 tests « R1: »), `cleanup.test.mts` « R1 + R2 … ». Commits 5672690, bdf9b4d.
- R2 — la rétention déplace `chat_history.json` puis `conversations.json` dans `<dossier de données>/retention-archive/<AAAA-MM-JJ>/<nom>-<sha8>/` (jour local, SHA-256 du chemin canonique, nom rendu valide pour un projet à la racine d'un disque) ; jamais `rm`, jamais par-dessus un fichier existant ; un déplacement impossible laisse le fichier en place, arrête l'archivage de ce projet et est journalisé `[rétention]`. Phrase ajoutée sous le choix de rétention (Réglages › Contexte). Tests : `safe-move.test.mts`, `cleanup.test.mts`, `worker-cleanup.test.mts`, `settings-tabs-visual.cjs` (PASS, lancé une fois en Tâche 1). Commits 5672690, bdf9b4d.
- R3 — `ai`/`human` servis comme `assistant`/`user` à l'activation, au chargement d'une branche, à la fin d'une compaction et dans un tour (`servedMessages`) ; le fichier n'est pas réécrit par une lecture. Tests : `worker-folders.test.mts` « R3: … », `worker-compact.test.mts` « R3: … », `restore-folder-visual.cjs` section E (PASS, lancé une fois en Tâche 2). Commit 37d5c8f.
- R4 — `migrateDataDir` déplace tout, sous-dossiers compris (`core/safe-move.mts` : `rename` sur le même disque, sinon copie vérifiée octet par octet puis suppression, avec un message précis si la source n'a été que partiellement supprimée ; jamais par-dessus une entrée existante) ; un dossier de données illisible n'est jamais redirigé ; le processus principal et le worker résolvent le dossier de données par le même module CommonJS `core/data-home.cjs` (redirection suivie), le coffre suit ; un `redirect.json` corrompu ou non régulier arrête le démarrage avec un message qui nomme le fichier et le code de sortie 1 (plus de processus invisible qui garde le verrou d'instance unique). Tests : `data-dir.test.mts`, `safe-move.test.mts`, `main-data-home.test.mts`, `data-dir-visual.cjs` (PASS, lancé une fois à la clôture), `package-data-home.cjs` sur l'exécutable packagé (PASS, lancé une fois à la clôture). Commits 37d5c8f, 5486025.

**Écarts de parité comblés :**
- Ligne 1 — la croix masque la fenêtre (app, worker, icône actifs) ; une relance de l'app la réaffiche ; « Quitter », « Redémarrer maintenant » et la fin de session Windows quittent. Seul le chemin de la relance est prouvé de bout en bout (PROOF 3 ci-dessous) ; « Ouvrir » n'est prouvé que comme modèle de menu (`tray-icon.test.mts`), et le clic sur l'icône par lecture du code (`tray.on('click', showMainWindow)`). Commentaire faux de `main.cjs` corrigé. Preuve : `final-e2e-tray.cjs` sur l'exécutable packagé, lancé une fois en Tâche 3 : PROOF 1 (lancé, fenêtre visible), PROOF 2 (la croix masque ; processus, worker et page vivants), PROOF 3 (une seconde instance sort en code 0 et réaffiche la fenêtre), PROOF 4 (`Browser.close`, le chemin de `app.quit`, termine en code 0), PROOF 5 (`WM_QUERYENDSESSION` + `WM_ENDSESSION` terminent en code 0) ; `tray-icon.test.mts` (menu : « Ouvrir openagent » → la fonction d'ouverture, « Quitter » → la fonction de sortie). Commit a84b650.
- Ligne 32 — un `.py` dans `<données>/tools`, `<projet>/tools` ou `<projet>/.openagent/tools` (projet approuvé, ou projet sans rien à approuver) est signalé `Plugin Python non pris en charge : <nom>.py — à réécrire en .mjs` et jamais importé ; tant qu'une décision de confiance est en attente, il est listé comme un `.mjs` non chargé. Tests : `plugin-loader.test.mts`, `worker-plugin.test.mts`, `plugin-visual.cjs` (PASS, lancé une fois en Tâche 4). Commits 232b47e, aa4995d.
- Ligne 33 — `plugin-list` et `mcp-list` ne démarrent aucun serveur ; un serveur démarré par un tour affiche les outils que ce tour offrait (mêmes filtres que le tour, politique du mode comprise), un serveur dont la dernière découverte a échoué affiche son erreur, les autres « non démarré — ses outils seront chargés au prochain message » ; retirer un serveur oublie ce qu'on en savait. Les erreurs de découverte MCP atteignent donc maintenant le renderer : seules les valeurs développées de `command`, `args` et `url` y sont ramenées à leur forme écrite (`${TOKEN}` reste `${TOKEN}`) ; une valeur d'`env` ou d'en-tête qu'un serveur recopierait dans son message d'erreur n'est pas masquée. Le test de `worker-trust.test.mts` qui assertait le démarrage est inversé. Arrêt à la fermeture : un appel MCP en cours — le test passait sans correction ; une découverte en cours — le test échouait (processus orphelin), corrigé par `stopAllMcpServers` dans l'op `shutdown`. Tests : `worker-mcp.test.mts` (8 nouveaux), `mcp-client.test.mts`, `worker-trust.test.mts`, `mcp-visual.cjs` (premier lancement en échec sur un défaut du test lui-même — attente vraie sur une liste vide —, test corrigé, puis PASS au lancement suivant ; il a donc tourné deux fois). Commits 232b47e, 4fc255a (leçon), aa4995d.

**Décisions** : les 18 décisions de la section « Global Constraints » du plan, dont : jour local de l'archive ; jamais d'écrasement (y compris à la migration, qui écrasait avant un fichier de même nom) ; normalisation aussi à la fin d'une compaction ; outils MCP exposés dans `mcp-list` (champs `tools` et `error`) ; aucun test e2e existant adapté (ils quittent par `Browser.close`, qui est `app.quit()` dans Electron), leur message « the app exited after the window was closed » restant une formulation inexacte. Décisions de pré-vol F1–F16 (`.superpowers/sdd/2026-10-04-migration-closure/preflight.md`) : F1 le test R1 vise le vrai cas (`C:/` stocké puis `recordOpened(C:\)`) ; F2 chaque test de nettoyage asserte l'archive ; F3 la branche « dossier qui contient le nouveau » est testée ; F4 le test du coffre passe par le vrai `createConnections` ; F5 le test du menu de l'icône dit seulement ce qu'il prouve ; F6 le bilan ne cite un commit ou un push qu'une fois faits ; F7 la résolution du dossier de données du processus principal est un module CommonJS, prouvée dans l'exécutable packagé ; F8 les notes BDC sont proposées, pas écrites sans accord ; F9 les lignes de test se localisent par leur contenu ; F10 `trust-visual`, `settings-visual` et `data-dir-visual` relancés une fois à la clôture ; F11 la mention de co-auteur est gardée ; F12 une réécriture de `folders.json` qui échoue ne fait jamais échouer la lecture ; F13 une date illisible est inconnue (triée en dernier, jamais archivée) ; F14 `chat_history.json` archivé avant `conversations.json` ; F15 aides de test partagées (`tests/fs-helpers.mts`) ; F16 l'onglet Outils montre l'erreur d'une découverte échouée et les seuls noms qu'un tour offrirait. Décisions issues des revues : Tâche 1 — le chemin réel entre deux disques (fichier seul) est testé, nom d'archive valide à la racine d'un disque ; Tâche 2 — `redirect.json` illisible : message et sortie en code 1 au lieu d'un processus invisible, un dossier de données illisible n'est jamais redirigé ; Tâche 4 — arrêt d'une découverte MCP en cours à la fermeture, `.py` signalés dans un projet sans rien à approuver, politique du mode appliquée aux noms listés, `mcp-remove` oublie les noms mémorisés.

**Vérifications finales (depuis `electron/`, 2026-10-04)** :
- suite complète (`timeout 900 node --experimental-strip-types --test tests/all.mts`, une fois) : 777/777, 0 échec, 456 s (726 au départ + 51 tests ajoutés par le lot ; le plan en prévoyait 25, les décisions et les revues en ont ajouté) ;
- `tsc` cœur : les 5 erreurs préexistantes seulement (local-engine.mts, local-provider.mts, pdf-loader.ts, local-provider.test.mts ×2) ; renderer : 0 ;
- `npm run package:win` : code 0 (renderer reconstruit ; `app.asar` contient `core/data-home.cjs`, `core/safe-move.mts`, `tray-icon.cjs`) ; `npm run test:package`, lancé une fois : PASS ; `npm run test:package-datahome`, lancé une fois : PASS — `redirect.json` corrompu → sortie en code 1 avec « openagent — dossier de données illisible », la raison et « Corrige ou supprime … » nommant le fichier, aucun coffre écrit à côté ; puis, sur le même dossier userData (verrou d'instance libéré), le fournisseur lu dans le `config.json` du dossier redirigé (`mistral`, pas le leurre `groq`), le coffre écrit chiffré dans le dossier redirigé et relu (`model_source: global`), le worker rapporte le même `data_home` et y écrit ; le vrai `%USERPROFILE%\.openagent` n'a pas été modifié (date inchangée, aucun `redirect.json`) ;
- tests à fenêtre, chacun lancé une seule fois sauf mention : `test:settings-tabs` PASS (Tâche 1), `test:restorefolder` PASS (Tâche 2), `test:final-e2e-tray` PASS 5/5 (Tâche 3), `test:plugins` PASS (Tâche 4), `test:mcp` échec sur le test puis PASS (Tâche 4, deux lancements), `test:settings` PASS et `test:datadir` PASS (clôture), `test:trust` PASS en Tâche 4, **bloqué à la clôture** (tué à 120 s, ETIMEDOUT, après la capture `trust-4-mixed-pending.png`, qui montre l'état attendu), puis, après diagnostic sans fenêtre et instrumentation du faisceau (a8fe82a), relancé une fois avec l'accord de l'utilisateur : **PASS** ;
- aucun processus `openagent` ou `electron` laissé après les lancements (`tasklist`).

**Limites connues** :
- l'export d'une conversation démarre encore les serveurs MCP (il appelle `registerTools` pour les catégories d'outils) — hors des trois écarts, à décider ;
- les noms d'outils MCP mémorisés d'un projet réapparaissent après un retrait puis une nouvelle approbation de confiance dans la même session (cachés tant que le projet n'est pas approuvé) ;
- le chemin « Redémarrer maintenant » (mise à jour) n'est prouvé que par lecture du code (Electron émet `before-quit` puis ferme les fenêtres ; `quitAndInstall` appelle `app.quit`) : seul `test:install` l'exercerait, et il installe le logiciel sur la machine de l'utilisateur ; il n'a pas été relancé sans son accord ;
- Tâche 2 : la redirection est écrite même quand certaines entrées n'ont pas pu être déplacées (un dossier tenu ouvert par un autre programme reste derrière) ; le toast les nomme désormais une à une avec leur raison (corrigé, 463f8cf) ; ce qui est enregistré entre la migration et le redémarrage atterrit encore dans l'ancien dossier, mais « Redémarrer maintenant » est proposé tout de suite (corrigé, 463f8cf) ; entre deux disques, une courte fenêtre sépare la vérification de la copie et la suppression de la source ;
- revue finale I1 (corrigé, 463f8cf) : la fermeture dans la zone de notification avait retiré le redémarrage dont dépend la migration du dossier de données (« Redémarrez l'app » ne pouvait plus être fait par la croix) ; revue finale I2 (corrigé, 463f8cf) : une migration vers un dossier qui contenait déjà des données rendait la copie périmée active — elle est maintenant refusée avant tout déplacement ;
- Tâche 3 : un clic sur la croix pendant les ≤ 3 s d'arrêt après « Quitter » peut quitter avant la fin de l'arrêt du worker (course préexistante) ; la fin de session Windows saute l'arrêt propre (comportement d'Electron) ; la socket CDP du test de l'icône n'est pas fermée dans son `finally` ; un gestionnaire `session-end` redondant ;
- revue finale, mineur non corrigé : une découverte MCP lancée par un tour APRÈS `stopAllMcpServers` pendant l'arrêt peut encore laisser son processus (fenêtre étroite) ;
- une migration entre deux disques n'a été prouvée qu'en pilotant `copyThenRemove` sur un seul disque (aucun second disque dans les tests) ;
- ce lot ne couvre pas les finitions des lignes 2, 6, 7, 14, 16, 18 et 30 de la matrice, le vidage de `retention-archive/` (jamais automatique, volontairement), une notification « l'app tourne toujours » à la première fermeture ; `test:install` et les e2e `final-e2e*` antérieurs n'ont pas été relancés.

**Correctifs de la revue finale (2026-10-04)** — revue de toute la branche 3e65f6d..7e9d473 : 0 critique, 2 importants, 4 mineurs ; une vague de correctifs :
- I1 — « Redémarrer maintenant » après une migration du dossier de données : nouvelle op `restart-app` traitée par le processus principal (`main.cjs::restartApp` : `app.relaunch()` puis `app.quit()`, qui passe par l'arrêt normal du worker dans `before-quit`) ; Réglages › Général propose le bouton après une migration (même après fermeture et réouverture des Réglages) et ne demande plus un redémarrage que la croix ne fait plus ; la ligne « Version … prête » dit qu'elle s'installe quand l'app quitte (« Quitter » dans l'icône), plus « à la fermeture ». Tests : `main-routing.test.mts` (op appelée par le pont, traitée par `main.cjs`, jamais transmise au worker) ; `tests/restart-app.cjs` (`npm run test:restart`, sans fenêtre, via le vrai `handleBackendRequest` : réponse, `before-quit`, `will-quit`, puis une nouvelle instance — le script de test, jamais l'app réelle — avec un autre pid) : RED sur `main.cjs` de HEAD (« Opération IPC inconnue »), puis PASS ; `data-dir-visual.cjs` (bouton proposé, clic → `restart-app` reçu une fois par le faisceau de test). Commit 463f8cf.
- I2 — `migrateDataDir` vérifie d'abord le dossier cible : s'il contient autre chose que `redirect.json` (ou le dossier de données lui-même, quand on choisit son parent), toute la migration est refusée avec un message qui nomme les entrées (dix au plus, puis « et N autre(s) ») ; rien n'est déplacé, aucune redirection écrite. Une entrée qui échoue en cours de migration (dossier tenu par un autre programme) est nommée avec sa raison dans le résultat ET dans le toast (`renderer-src/src/state/data-dir.ts::migrationSummary`). Tests : `data-dir.test.mts` — copie périmée de 2025 dans la cible refusée, ancienne et nouvelle arborescences identiques à l'octet, aucun `redirect.json` (RED observé : la migration réussissait) ; plafond de dix noms ; retour vers le dossier par défaut qui ne contient que `redirect.json` accepté ; dossier tenu par un vrai processus nommé dans le résultat et le toast ; l'ancien test « une entrée existante est signalée et laissée en place » remplacé par le refus. `data-dir-visual.cjs`, lancé une fois : PASS (refus nommant `folders.json`, copie périmée intacte, aucune redirection ; puis migration réelle, toast « ✅ 3 élément(s) migré(s). Cliquez sur « Redémarrer maintenant » … », bouton, clic). Commit 463f8cf.
- Mineur — `FoldersService.list()` résout les chemins réels de ses (jusqu'à 50) entrées en parallèle, ordre et résultat inchangés. Commit 44aa4c4.
- Faisceau `trust-visual` (aucun changement du produit) : scripts de page bornés à 10 s, double `requestAnimationFrame` à 5 s, chaque tentative de `capturePage` à 8 s (`tests/capture-helper.cjs`, partagé par les tests à fenêtre), chacun avec un message clair ; journal d'étapes écrit de façon synchrone dans `<run>/home/trust-steps.log` (visibilité de la page et état de la fenêtre avant chaque capture, renderer qui ne répond plus ou disparu, processus enfant disparu dont le GPU, changements de visibilité, masquage/affichage de la fenêtre) ; chien de garde à 100 s qui écrit l'état et échoue en « FAIL trust visual: watchdog … » avant l'arrêt à 120 s du lanceur ; une exécution en échec garde son dossier ; le lanceur garde toute la sortie dans `%TEMP%\openagent-trust-visual-run.log` et affiche les 30 dernières étapes s'il tue l'exécution. Pas de contournement de l'occlusion. `test:trust` **non relancé** (décision de l'utilisateur). Commit a8fe82a.
- Vérifications de la vague (depuis `electron/`) : suite complète une fois, 781/781 (777 + 4) ; `tsc` cœur : les 5 erreurs préexistantes ; renderer : 0 ; `npm run renderer:build` : code 0 ; aucun processus `electron`/`openagent` laissé.

**Sauvegarde de l'utilisateur** : avant ce lot, les deux historiques menacés par R1 ont été copiés dans `~/.openagent/backup-2026-10-04/` (copies vérifiées identiques). Ce lot ne l'a pas touchée ; tu peux la supprimer une fois satisfait du comportement de la nouvelle version sur tes données.

**Commits et push** : Tâches 1 à 4 — 5672690, bdf9b4d, 37d5c8f, 4b675fc, 5486025, a84b650, 232b47e, 4fc255a, aa4995d ; clôture — 4881f5e (liste de migration, bilan, leçon), poussé sur `origin/master` (`git status -sb` : `master...origin/master`, sans avance ni retard), puis ce complément ; correctifs de la revue finale — 463f8cf, 44aa4c4, a8fe82a et le commit de ce complément du bilan, **non poussés** à leur création.

**Après la revue de la vague finale (2026-10-04)** — toutes les corrections validées, aucune nouvelle casse grave. `test:trust` relancé une fois (accord de l'utilisateur) : PASS ; la case est fermée et l'en-tête devient « LIVRÉE SAUF : finitions des lignes 2, 6, 7, 14, 16, 18 et 30 ». Restent, notés par la revue et laissés pour un lot suivant (aucune perte de données) :
- « Redémarrer maintenant » après une migration alors qu'une mise à jour est prête : l'installation à la fermeture et la relance de l'ancien exécutable se font concurrence ; résultat probable : mise à jour installée, app non relancée (lu dans le code, non observé) ;
- deux migrations d'affilée sans redémarrer : la seconde part de l'ancien dossier (le worker garde son dossier de données jusqu'au redémarrage) et laisse les données dans le premier dossier cible — masquer « Changer le dossier » tant qu'un redémarrage est attendu fermerait ce cas ;
- « Redémarrer maintenant » ou « Quitter » pendant une migration interrompt la copie au bout de 3 s (la source reste intacte, une destination partielle peut rester) ;
- un dossier cible inexistant puis refusé reste créé, vide ;
- `tests/safe-move.test.mts` garde la même course de verrou de dossier courant (≈ 1 lancement sur 20) que celle corrigée dans le nouveau test.

### Bilan du lot — finitions de parité (2026-10-05)

Conception : `docs/superpowers/specs/2026-10-05-parity-finishings-design.md` ; plan : `docs/superpowers/plans/2026-10-05-parity-finishings.md` ; audit : `docs/superpowers/specs/2026-10-04-parity-matrix-audit.md`.

**Sécurité — l'index ne voit plus les fichiers secrets ni ignorés :** le filtre des outils fichiers (`.env*`, `.git`, `.openagent`, `ignored_patterns`) et la liste des fichiers de clés des recherches (`secrets.json`, `credentials.json`, `id_rsa`…, `*.pem|key|p12|pfx`) vivent dans `core/file-filter.mts`, importé par `workspace.mts` et par l'index (jamais recopié) ; l'indexation automatique lit les `ignored_patterns` du projet ; la reconstruction purge l'ancien index, et supprime aussi la copie `codebase.json.pre-electron.bak` que `JsonStore` gardait de la première version (elle aurait conservé les morceaux secrets) ; `semantic_search` filtre encore à la lecture. Par décision de l'utilisateur (2026-10-06), `read_file`, `view_file`, `grep_file` et `edit_file` refusent aussi les fichiers de clés, vérifiés sur le nom tapé et sur le nom sur disque (realpath) : un nom court Windows 8.3 (`SECRET~1.JSO`, `ENV~1`) ou une autre casse (`PRIVATE/` pour un `private/**` ignoré) ne contourne plus le filtre (défaut trouvé par la revue de la Tâche 1, reproduit puis corrigé, 449894c). Depuis le correctif de la revue finale (2072023), la vérification sur disque des chemins protégés et ignorés est dans `safePath`, la garde commune : elle couvre donc tous les outils de l'espace de travail, dont le dossier de départ de `list_dir`, `glob_files` et `grep_codebase` et les cibles de `create_file`, `create_dir`, `delete_file` et `delete_dir` ; `textFile` garde en plus ses propres vérifications (fichiers de clés sur le nom tapé et sur le nom sur disque).

**Lignes fermées :** 2 (chemin tapé ; clé canonique adoptée pour toute activation), 6 (cartes d'outil : détail, diff borné, nom/badge/détail après réouverture ; `name`/`category` jamais envoyés), 7 (Shift+Entrée par une vraie frappe, double envoi — défaut relevé à la lecture du code, jamais observé en échec, corrigé), 14 (toast d'échec par l'interface — défauts corrigés : enveloppe IPC, puis ENOENT brut avec le chemin absolu pour un dossier disparu), 16 (accent), 18 (`search_ask`), 30 (modifier puis réindexer). Preuves : la case de la liste ci-dessus.

**Décisions** : les 17 décisions de la section « Global Constraints » du plan, et les arbitrages pris pendant le lot, dont : l'index applique l'union filtre protégé + fichiers de clés (ce que cachent `grep_codebase`/`glob_files`) ; `read_file` aligné sur ce filtre (décision de l'utilisateur, remplace la décision 1 du plan), `list_dir` inchangé (les noms restent listés) ; `project-analyzer.mts` garde sa propre liste (sémantique différente : sensible à la casse, inclut `.env*`, sert un rapport et non un contrôle d'accès) ; détail par table d'outils, coupé à 120 caractères sans points de suspension ; diff borné marqueur compris (≤ 60 lignes, ≤ 4 000 caractères) ; `---`/`+++` stylés en en-têtes seulement comme deux premières lignes du diff suivies d'un `@@` ; badge neutre « OUTIL » pour une catégorie inconnue ou `extension` ; résultats de clôture (Stop) inchangés ; tout dossier ouvert (dialogue, historique, chemin tapé) activé sous le chemin canonique que répond `activate_folder` (`FoldersService.open()`), l'indexation aussi ; Shift+Entrée prouvé par une vraie frappe (`sendInputEvent`) qui insère la ligne, puisqu'un événement synthétique a `isTrusted` à faux (standard DOM) et, d'après la documentation, non observé dans ce lot, n'insère pas de texte.

**Vérifications finales (depuis `electron/`, 2026-10-06)** : suite complète une fois : 809/809 (781 + 28 : Tâche 1 + 11, Tâche 2 + 12, Tâche 3 + 3, Tâche 4 + 2), 0 échec, 0 ignoré, 531 s ; `tsc` cœur : les 5 erreurs préexistantes ; renderer : 0 ; `npm run renderer:build` : code 0 ; `npm run package:win` : code 0, `app.asar` contient `core/file-filter.mts` et `core/unified-diff.mts` ; `npm run test:package`, une fois : PASS ; tests à fenêtre, une fois chacun : `test:indexstatus` PASS (Tâche 1, lancé à la clôture), `test:sidebar` PASS (Tâche 3, avant sa ronde de correction), `test:chat` PASS, `test:export` PASS, `test:theme` PASS (Tâche 4, avant sa ronde de correction), `test:layout` PASS et `test:settings` PASS (lancés à la clôture pour prouver leurs faux `activate_folder` modifiés par la ronde de correction de la Tâche 3) ; aucun processus `electron`/`openagent` laissé.

**Revue finale de branche (opus)** : 1 Important (contournement de `grep_codebase`/`glob_files` par un nom court ou une autre casse du dossier de départ) et 5 Mineurs ; l'Important est corrigé dans 2072023 (test « every workspace tool checks its path on disk (safePath): a short name or another case never opens .git, .openagent or an ignored folder as a start folder or a target », `workspace.test.mts`) ; re-revue (opus) : approuvé, sans nouveau défaut ; elle a rejoué les contournements (`GIT~1`, `OPENAG~1`, `PRIVAT~1`, `PRIVATESTUFF`, jonctions) sur `grep_codebase`, `glob_files`, `list_dir`, `create_file`, `create_dir`, `delete_file`, `delete_dir`, `read_file` et `edit_file` : tous refusés, rien de modifié ; trois précisions de rédaction ont été reprises dans ce bilan. Vérifications du correctif : `workspace.test.mts` 16/16 ; suite complète une fois 810/810 (809 + 1), 0 échec, 0 ignoré, 636 s ; `tsc` cœur : les 5 erreurs préexistantes.

**Limites connues / suites** :
- ~~`git_blame`, `git_diff` et `git_diff_staged` affichaient le contenu d'un fichier secret ou ignoré~~ — fermé par le lot « outils git sans secrets » du 2026-10-17 (voir à la fin de ce fichier) ;
- l'index d'un ancien format (`codebase.json`) et sa copie `.pre-electron.bak` gardent leurs morceaux secrets sur disque jusqu'à une reconstruction réussie ; `codebase.json` est filtré à la lecture (la copie `.bak` n'est jamais lue par l'app) et, depuis le correctif de la revue finale, ne sont plus atteignables par un nom court ;
- `create_file` et `delete_file` agissent encore sur un nom secret, par choix (hors du chemin `textFile`) ; `run_command` peut toujours lire un tel fichier ;
- un fichier anodin dont le nom correspond au motif (un `*.key` de présentation, par exemple) est illisible par les outils fichiers ;
- `project-analyzer.mts` garde sa propre liste de fichiers sensibles, de sémantique différente : deux listes à tenir alignées ;
- l'export (`core/export.mts::detailFor`) garde la règle Python (path → command → query → arguments bruts), différente de la table des cartes ;
- une modification qui ne change que les fins de ligne ne montre aucun diff ; le diff d'un fichier vidé se termine par une ligne `+` vide ; la coupe du diff à 4 000 caractères peut séparer une paire de substitution UTF-16 ; `callsById` est en O(n) à chaque événement ;
- un clic sur une entrée de l'historique n'a pas de `.catch` : un dossier disparu donne une promesse rejetée non gérée, sans toast ;
- le garde anti double envoi couvre le temps entre l'envoi et la réponse du worker ; les quelques millisecondes entre cette réponse et le rendu suivant ne le sont pas (estimé hors de portée d'une touche humaine, non mesuré) ; l'op `send` du worker n'a toujours pas de garde `runningIn` (le chemin « régénérer » pourrait encore lancer deux tours) ; le correctif de l'`InputBar` n'a pas de test unitaire RED (aucun outillage de test de composants), sa seule preuve est l'étape 8 de `chat-visual.cjs` ;
- à l'export, tout échec de `realpath` se lit « Dossier introuvable », même un EACCES (comme `FoldersService.open`) ;
- `chat-visual.cjs` n'asserte l'absence de `name`/`category` que sur un corps de requête ; `export-visual.cjs` n'asserte pas que l'ancien dossier n'a pas été recréé (chacun demanderait un second lancement de fenêtre) ;
- les 4 captures de `sidebar-visual.cjs` (fenêtre `show:false`) montrent une peinture périmée ; la preuve est dans les assertions sur le DOM ;
- durcissement de faible gravité, fermé par le correctif de la revue finale : `safePath` refuse désormais explicitement un chemin sur disque hors de la racine, pour tous les outils dont `textFile` ;
- un clic sur l'entrée du dossier déjà actif ne recharge pas la conversation ; `export-visual.cjs` s'appuie dessus à l'étape 1 sans que la lecture du code l'explique — non touché ;
- les résidus de la revue précédente restent hors scope (deux migrations d'affilée, redémarrage pendant une mise à jour prête ou une migration, export qui démarre les serveurs MCP, « Toujours » lié à la source de l'outil). Modèles locaux HTTP (audit M4/M10) : abandonnés, pas reportés — décision de l'utilisateur, les modèles locaux sont uniquement des fichiers `.gguf` chargés par l'app depuis sa liste de modèles ; les fournisseurs `ollama`, `lmstudio` et `llamacpp` encore proposés par l'app (`providers.ts`, `connections.mts`, `provider.mts`) sont à retirer. **[Fait, vérifié le 2026-12-07 : plus aucun fournisseur `ollama`, `lmstudio` ni `llamacpp` dans `electron/`.]**

**Commits et push** : Tâche 1 aa9d646 (+ correctif 449894c : nom court 8.3 et casse), Tâche 2 9d3283f, Tâche 3 32109a1 (+ correctif 618a2d7 : `result.folder` adopté pour toute activation, `FoldersService.open()`), Tâche 4 e0dfcf5 (+ correctif a3ae56c : « Dossier introuvable » pour l'export d'un dossier disparu), déjà sur `origin/master` avant la clôture (`git status -sb` : `master...origin/master`) ; clôture : 7443ac4, poussé dans la foulée sur `origin/master` ; revue finale : 2072023 (correctif `safePath`), d3ba50d (bilan) et le commit de ce complément, poussés ensemble après la re-revue.

## Lot 2026-10-17 — outils git sans secrets — LIVRÉ

Demande (validée par l'utilisateur) : `git_diff` et `git_diff_staged` ne montrent jamais le contenu d'un fichier secret, ignoré par le projet ou protégé (`.git`, `.openagent`, `.env*`) mais le **nomment** sur une ligne finale unique « Fichiers masqués (secrets ou exclus), contenu non affiché : … » (choix de l'utilisateur : le modèle doit savoir qu'un fichier secret a changé) ; `git_blame` et `git_diff` sur un fichier précis refusent ces chemins, nom tapé et nom réel sur disque (nom court 8.3, autre casse).

**Réalisé** :
- `core/path-guard.mts` (nouveau) : le contrôle de chemin de l'espace de travail (`safePath`, `typedPath`, `blocked`) extrait de `workspaceTools` sans changement de comportement, partagé avec les outils git ;
- `core/git-tools.mts` : `gitTools(folder, ignoredPatterns)` (le worker passe `effective.ignored_patterns`) ; `filteredDiff` liste les changements (`--name-status -z`, `--no-relative`), ne diffe que les chemins visibles listés (`:(top,literal)`, par lots sous la limite de ligne de commande Windows), puis ne garde que les sections dont l'en-tête correspond à une entrée visible listée (préfixes `a/`/`b/` imposés, guillemets C de git, découpe sur `\n` seulement ; pour un renommage ou une copie, les lignes `rename from/to` ou `copy from/to` de git sont exigées) ; toute section écartée est nommée ; diff coupé à 48 000 caractères pour que la ligne masquée survive.

**Revues** : une revue puis quatre re-revues (opus), chacune ayant reproduit une fuite par course entre la liste et le diff (fichier modifié entre les deux appels ; fichier visible remplacé par un dossier de secrets ; `\r`/U+2028 dans le contenu imitant un en-tête ; en-tête de renommage ambigu avec ` b/` dans les noms) — toutes corrigées avec un test rouge puis vert via un point d'injection de test non exporté (`onListed`) ; la dernière re-revue : approuvé.

**Vérifications** : suite complète une fois après la dernière modification : 834/834, 0 ignoré ; `tsc` cœur : les 5 erreurs préexistantes ; tests ciblés 96/96 ; aucun test à fenêtre lancé (aucun concerné).

**Limites** : un `.env` suivi et modifié est désormais nommé (contenu jamais affiché) ; avec `private/**`, `git_diff file=PRIVATE` (le dossier lui-même) est permis et ses fichiers sont masqués un à un (règle commune avec les outils fichiers) ; en cas de course, le filtre échoue fermé (une section visible peut être masquée et nommée, jamais l'inverse) ; deux appels git de plus par diff ; `run_command` peut toujours lire un fichier secret.

**Commits** : 4ea0c2d, 7d58d59, 9e319dc, 5e14a6d, ecbd561, puis ce bilan.

## Bilan du lot — modèles 100 % locaux (2026-10-17)

Spec `docs/superpowers/specs/2026-10-17-local-only-models-design.md` (validée, réduite : seule la sélection du modèle passe en local, AUCUN outil ni réglage retiré). Plan `docs/superpowers/plans/2026-10-17-local-only-models.md`, 6 tâches en sous-agents, base 4bf7c0a. Commits : c8b4dac (T1 couture de test), fcc9981 (T2 un seul moteur), a2d0c5a + 5f861e7 (T3 interface, coffre retiré, CSP), 8dfb765 + 6f8669c (T4 effacement des clés), 712b33d + ac38bbc (T5 embeddings livrés), puis la clôture (T6, ce bilan).

**État : LIVRÉ** (2026-10-18) — à la clôture, 2 des 27 tests à fenêtre avaient échoué à leur lancement unique (détail plus bas) ; les 3 preuves empaquetées sont passées. Après la vague de corrections (plus bas) : test:model PASS ; test:gitstatus FAIL à son second lancement, puis PASS à son troisième et dernier lancement, après la correction du témoin git (97783e4).

**Vérifications de clôture (2026-10-18)** :
- suite complète `node --experimental-strip-types --test tests/all.mts` : 845/845, exit 0 (845 et non 837 : tests gardés ou ajoutés par les revues — test de jauge F4 (837→838), F11 redirection, F5 request-context, test h du worker, EMBEDDINGS_MISSING, coffre du dossier par défaut, découpage d'`embed()` en lots, `withSource` : 837 + 8 = 845). Un premier lancement a donné 844/845 : « a dev server is started in the background… » (`shell-tool.test.mts`, hors lot, dépendant du temps) a échoué pendant que `tsc` tournait en parallèle ; relancé seul sans charge : 845/845 ;
- `tsc` cœur : les 5 erreurs préexistantes ; `tsc` renderer : 0 ; `npm run renderer:build` : exit 0 ;
- `package:win` : exit 0 ; `resources/models/Xenova/all-MiniLM-L6-v2/onnx/model_quantized.onnx` présent (22 972 370 octets) ; `app.asar` contient `core/online-secrets.mts` et `core/active-model.mts`, aucun `tests/`, aucun `test-model-provider`, aucun `transformers/.cache` (exclu par `build.files` dans la clôture : `app.asar` passe de 109 728 337 à 18 624 762 octets) ;
- statiques : `git grep -i -E "openrouter|together\.xyz|groq\.com|mistral\.ai|googleapis"` sur `electron/core`, `worker.mjs`, `main.cjs`, `renderer-src/src` : rien ; `connection-snapshot|save-connection` hors `electron/tests` : rien ; `git diff --stat 4bf7c0a..HEAD` sur `web-tools.mts`, `hf-token.mts`, `web-tools.test.mts`, `hf-token.test.mts` : rien (de même pour `attachments.mts`, `git-*.mts`, `mcp-*.mts`, `updater.cjs`).

**Tests à fenêtre, chacun lancé UNE fois (journaux `.superpowers/runs/`)** — 25/27 dans la série des tests à fenêtre (26 lancés depuis les sources, plus test:bridge-real qui pilote l'exe empaqueté), 3/3 preuves empaquetées :
- PASS : test:artifact, test:attach, test:branches, test:chat, test:context (jauge 67 % · ~9,600 sur la fenêtre 16 384, budget du worker 14 336 tenu), test:datadir, test:edit, test:export, test:indexstatus, test:knowledge, test:localmodel (vrai tour sur le moteur), test:mcp, test:onboarding, test:palette, test:permission, test:plugins, test:projectinit, test:prompts, test:restorefolder, test:settings-folder, test:settings-tabs (légende « Max du modèle actif (aucun modèle) : 16,384 tokens »), test:stop, test:trust, test:update-ui, test:bridge-real (PAS un lancement de développement : il pilote l'exe empaqueté `release/win-unpacked/openagent.exe` ; ops de connexion refusées, `model-status` du worker) ;
- **FAIL test:model** (`model-selector-visual.cjs`, réécrit en T3) : « waitFor timed out: the send is refused ». Cause, lue dans le code : la barre de saisie est toujours dans la page, avec ou sans dossier ; le test attendait `#oa-input-ta` après « Ouvrir un dossier », condition vraie dès l'état initial, puis envoyait avant la réponse d'`activate_folder` — la page abandonne un envoi sans dossier actif (pas d'erreur). Le worker, lui, refuse bien : sonde sans fenêtre (vrai `worker.mjs`, modèle actif supprimé) → `send` rejeté avec le texte exact de `LOCAL_MODEL_MISSING`, `model-status` `missing: true`. **Échec au lancement unique, script corrigé, non relancé** : l'attente porte maintenant sur l'entrée active de la barre latérale (`[data-testid="oa-folder-entry"][data-active="true"]`). L'étape « introuvable » de l'interface (bannière `missing`, message sans enveloppe IPC) reste donc NON prouvée en fenêtre ;
- **FAIL test:gitstatus** (`git-status-visual.cjs`, inchangé par le lot hormis le bouchon retiré) : un dépôt propre fraîchement ouvert affiche « ⎇ main ● » (sale). Cause, prouvée par une sonde sans fenêtre : l'ouverture du dossier lance l'indexation, qui écrit `<projet>/.openagent/index/codebase.json` ; `git status --porcelain` montre alors `?? .openagent/` et l'op `git-status` répond `dirty: true` (avant la fin de l'index : `false`). Défaut **du produit**, antérieur au lot (écriture de l'index dans le projet depuis 83f9fca). Pourquoi il apparaît maintenant : **probablement** parce que le modèle quantifié livré indexe vite — seule la durée actuelle a été mesurée (290 ms), pas celle d'avant le lot ; explication concurrente : avant le lot, chaque dossier de test n'avait aucun modèle d'embeddings en cache, l'indexation devait d'abord télécharger le modèle, ou échouait hors ligne, et n'écrivait donc rien pendant le test. Non corrigé à la clôture : corrigé par la vague qui suit (choix de l'utilisateur : n'ignorer que l'index) ;
- empaquetés : test:package PASS (modèle présent, `knowledge-add` réel → 1 passage, aucun `embeddings-cache`), test:package-datahome PASS (effacement dans le dossier redirigé, `hf_token` gardé, coffre du dossier par défaut effacé — prouve l'import dynamique de `core/online-secrets.mts` depuis `main.cjs` dans l'asar), test:final-e2e-lot13 PASS (PROOF 1–7 ; la PROOF 6 a ouvert le `.json` exporté dans l'application par défaut — Sublime Text ici — deux fois : l'export par le menu l'ouvre déjà, puis l'appel explicite ; le dossier temporaire n'a pas pu être supprimé par le test, fichier tenu ouvert) ;
- `tasklist` après les runs : aucun processus openagent/electron restant.

**Objectifs de la spec → preuves** :
1. Un seul moteur, refus sans `.gguf` : `worker-model.test.mts` a, b (`NO_LOCAL_MODEL`, rien de sauvé, aucun événement), `test-seam.test.mts` 3 ; fcc9981.
2. Fournisseurs en ligne supprimés (cœur, main, interface) : `local-only.test.mts`, `main-routing.test.mts` (« main no longer answers any connection op »), `bridge-connection.test.mts`, test:bridge-real, test:model (étape 1 passée avant l'échec) ; fcc9981, a2d0c5a.
3. Effacement des clés : `online-secrets.test.mts` 1–6, `storage.test.mts` (`backup:false`), `main-data-home.test.mts` (deux dossiers), test:package-datahome, test:final-e2e-lot13 PROOF 3 ; 8dfb765, 6f8669c.
4. Outils web gardés : aucun fichier touché (`git diff --stat` vide), `web-tools.test.mts` dans chaque suite.
5. Jeton Hugging Face gardé : aucun fichier touché, `online-secrets` test 1 (`hf_token` survit), test:package-datahome, lot13 PROOF 3.
6. Modèle d'embeddings livré : `embeddings.test.mts`, `semantic-index.test.mts`, `knowledge-base.test.mts` (versions 2), garde réseau 43/43 (rapport T5), test:package ; 712b33d, ac38bbc, `build.files` de la clôture.
7. Fenêtre réelle : `context-usage.test.mts` (jauge), `worker-model` (événement `model`), test:context, test:settings-tabs, lot13 PROOF 5 (`contextWindow` 16384, `loaded: true`) ; fcc9981, a2d0c5a.
8. Textes de l'interface : test:onboarding, test:localmodel, `worker-export.test.mts` (en-tête « Aucun modèle (local) »), test:export ; a2d0c5a.
9. `active_local_model` seule source : `worker-model` c, d, g, h ; l'étape « introuvable » en fenêtre n'est PAS prouvée (test:model) ; fcc9981, a2d0c5a.

**Décisions** :
- couture de test : le client HTTP de test vit dans `tests/support/test-model-provider.mts`, chargé par le worker seulement si `workerData.testProviderModule` est donné ; `main.cjs::workerOptions` ne le donne jamais (plus strict que la spec, qui permettait à main de l'activer hors paquet) ; `tests/**` hors `build.files`, vérifié dans l'asar ;
- fenêtre avant chargement : `MIN_LOCAL_CONTEXT` = 16 384, puis le `contextSize` réel du moteur ; `max_tokens` n'est qu'un plafond (`effectiveWindow`, règle partagée worker/renderer) ;
- embeddings : `electron/resources/models/…` → `extraResources` → `<install>/resources/models`, `allowRemoteModels = false`, `local_files_only` ; index et base de connaissances en version 2 ;
- effacement sans nouvelle sauvegarde : `JsonStore.update(…, { backup: false })` ;
- ordre changé : interface et code du coffre (T3) avant l'effacement (T4), pour qu'aucun commit intermédiaire n'ait une jauge cassée et que plus rien ne puisse recréer le coffre une fois effacé ;
- CSP : `connect-src 'self'` empaqueté (le serveur Vite seulement en dev) ;
- e2e retirés → où vivent leurs preuves : final-e2e (flux, outil, Stop) → chat-visual, stop-visual, `worker-send.test` ; lot2 → settings-visual, settings-tabs-visual, model-selector-visual, `hf-token.test`, `worker-hf-token.test`, hf-token-visual ; lot3 → `worker-tools.test` (Stop du shell, serveurs), permission-visual, **`git-tools.test.mts`** (~L919 refus de dépôt distant option/transport, L943, L872 — et non `worker-git-tools`), `web-tools.test.mts` ; lot4 → branches-visual ; lot5 → context-visual, `worker-compact` ; lot6 → prompts-visual ; lot7 → palette-visual ; lot8 → export-visual, et sa PROOF 6 (vrai `open-export`) → lot13 PROOF 6 ; lot9 → edit-regenerate-visual ; lot10 → artifact-visual ; lot12 → attachments-visual.

**Fonctions gardées, intactes** : outils web (`web-tools.mts`, catégorie `network`, `search_ask`), jeton Hugging Face (`hf-token.mts`, op, réglage), pièces jointes (images reçues comme note « image ignorée »), mise à jour (`updater.cjs`), git, MCP (stdio et distants) — `git diff --stat 4bf7c0a..HEAD` vide sur leurs modules.

**Limites connues** :
- le lien cdnjs de highlight.js reste dans l'export HTML ;
- un `config.json.pre-electron.bak` illisible garde ses clés (signalé à chaque démarrage) ;
- `current_provider`/`current_model` d'un `.openagent/config.json` de projet restent : pas des secrets, jamais lus ;
- l'ancien `<dataHome>/embeddings-cache/` reste sur disque, inutilisé ;
- un `config.json` nettoyé est réécrit au format JsonStore (échappements, `1.0` → `1`, très grands entiers arrondis) ;
- dérive du modèle quantifié selon le lot : cosinus ≈ 0,987 en lot contre seul, peut inverser des quasi-égalités à ≈ 0,02 près ; existait avant le découpage ;
- le curseur de l'onglet Contexte s'arrête à la fenêtre du moteur (16 384 avant chargement) même si un `max_tokens` enregistré est plus haut ;
- le budget 14 336 du worker dans `context-visual` n'est mesuré que par son unique lancement (passé) ;
- la couture est plus stricte que la spec : main ne l'active jamais ;
- ~~ouvrir un dépôt propre l'affiche « sale » dès que l'index est écrit dans `.openagent/`~~ — corrigé par 9a31171 pour l'index (`.openagent/index/.gitignore` = `*`), sauf la course qui suit ;
- à la toute première indexation d'un projet, un `git status` lancé pendant les quelques millisecondes où ce `.gitignore` est créé voit encore `?? .openagent/` ; le témoin git n'est relu qu'au changement de dossier, il reste alors « sale » jusque-là (sonde sans fenêtre, git interrogé toutes les 4 ms : rare : vu 2 fois sur 15 une fois, 0 sur 115 à la re-mesure, contre 7 à 9 sur 15 quand le `.gitignore` était écrit après l'index) — le témoin, lui, est corrigé par 97783e4 : il est relu quand l'indexation du dossier se termine (`ready` ou `error`) et seule la dernière lecture s'affiche, il ne reste donc plus « sale » ;
- les autres fichiers de l'app sous `.openagent/` (`conversations.json`, `config.json`, `memory.md`, `trash/`) apparaissent toujours comme nouveaux dans git : l'utilisateur a choisi de n'ignorer que l'index ;
- le premier `knowledge-add` après une mise à jour, avec une grosse base de connaissances en version 1, peut dépasser le délai IPC de 30 s de main : le worker termine et les données restent cohérentes, mais la page affiche « Délai IPC dépassé ».

**Mineurs différés (registre)** :
- T1 test 1 ne fige que 3 URL refusées — ouvert ;
- T1 le client de test acceptait des identifiants dans une URL loopback — corrigé en T2 (`loopbackEndpoint`) ;
- T1 budget 14 336 de context-visual vs jauge — test:context PASS ;
- T1 le test idle de worker-request prouve la logique du client, plus l'env du worker — accepté (chemin retiré en T2) ;
- T2 `main.d.cts` déclarait encore `resolveSendPayload` — corrigé en T3 ;
- T2 `postModelStatus` pouvait faire échouer un tour — corrigé en T3 (best-effort, `turnModelStatus`) ;
- T2 sur la couture, l'événement `model` dit 16384/`loaded:false` — accepté, aucun test n'asserte jauge == événement sur la couture ;
- T2 l'événement porte la fenêtre du moteur, la jauge applique `max_tokens` — fait en T3 (`effectiveWindow`) ;
- T2 tests a–d pourraient aussi asserter `modelEvents.length === 0` — ouvert ;
- T3 curseur Contexte vs `max_tokens` enregistré plus haut — limite notée ci-dessus ;
- T3 l'effet de `ModelButton` dépend d'`activeFolder` (relecture inutile, sans effet) — ouvert ;
- T3 `bridge-connection` asserte `payload: undefined` (convention) — accepté ;
- T4 `config.json` nettoyé réécrit au format JsonStore — limite notée ci-dessus ;
- T4 les lignes d'erreur d'effacement contiennent des chemins absolus (console locale) — ouvert ;
- T4 la garde `local-only` n'a jamais été rouge (déjà propre) — accepté ;
- T4 le commentaire d'en-tête d'`online-secrets.mts` dit encore que rien hors du dossier de données n'est touché — corrigé en 9a31171 (il nomme la lecture du dossier par défaut par `eraseVaultFiles`) ;
- T5 « never downloads » passe par la vérification de fichiers de l'app ; le verrou de la bibliothèque est prouvé par drapeaux + lecture du source — accepté ;
- T5 lot13 laisse une application ouverte sur un `.json` temporaire — constaté (Sublime Text, dossier temporaire non supprimé par le test) ;
- T5 le test à 70 textes passerait sans découpage dans `embed()` — ouvert ;
- T5 dérive de quantification selon le lot — limite notée ci-dessus.

**Non prouvé** : aucun lancement sur une machine propre ; qualité de la recherche quantifiée vs fp32 non mesurée ; l'app empaquetée n'a pas été reconstruite après 9a31171 (seuls `semantic-index.mts` et `ModelButton.tsx` changent pour elle).

**Vague de corrections après la revue finale (2026-10-18)** — commit 9a31171 :
- index ignoré par git : `indexFolder` écrit `<projet>/.openagent/index/.gitignore` = `*\n` (drapeau `wx` : un fichier existant n'est jamais réécrit ; un échec n'arrête pas l'indexation) ; rien d'autre n'est touché (ni `.git/`, ni la configuration git, ni un autre fichier de `.openagent/`). Tests ROUGES d'abord, puis verts : dépôt git commité → `git status --porcelain` vide, aussi en `-uall` ; contenu exact `*\n` ; un second passage laisse un `.gitignore` existant intact ; `semantic-index.test.mts` et `worker-index-status.test.mts` attendent `['.gitignore', 'codebase.json']` ;
- **écart à la consigne** : le `.gitignore` devait être écrit juste après l'index ; test:gitstatus a échoué avec cet ordre (témoin « ⎇ main ● » à l'ouverture, alors que le dépôt du test, relu après coup, était propre et contenait bien le `.gitignore`). Sonde sans fenêtre (git interrogé toutes les 4 ms pendant l'écriture) : 7 à 9 essais sur 15 voient `?? .openagent/` avec l'écriture après, 2 sur 15 avec l'écriture avant. Le `.gitignore` est donc écrit AVANT l'index, prouvé par un test (une écriture d'index qui échoue laisse déjà le `.gitignore`) ; non relancé en fenêtre ;
- `model-selector-visual.cjs` : `#oa-model-btn` porte `data-loaded="true"` une fois `model-status` répondu (`ModelButton.tsx`), et les deux attentes « Aucun modèle » l'exigent (avant, elles étaient vraies dès l'état initial) ; les attentes sur l'entrée active de la barre latérale sont gardées. Aucun test unitaire de `ModelButton` n'existe : preuves = `tsc` renderer et le lancement en fenêtre ;
- commentaire d'en-tête d'`online-secrets.mts` corrigé ;
- vérifications : suite complète 848/848, exit 0 (845 + 3 nouveaux tests) ; `tsc` cœur : les 5 erreurs préexistantes ; `tsc` renderer : 0 ; `npm run renderer:build` : exit 0 ;
- relances, une fois chacune (second et dernier lancement) : **test:model PASS** (« PASS model selector: .gguf library only, banner none/active/introuvable… », Electron 44.4.2 ; lancé avant le déplacement du `.gitignore`, sans incidence sur ce test ; captures relues : bannière « Modèle local introuvable », bouton « Aucun modèle ») ; **test:gitstatus FAIL** (étape 1 : `data-dirty` vaut 'true' au lieu de 'false' ; capture : « ⎇ main ● ») — lancé avec l'ordre « après », corrigé ensuite, non relancé ; `tasklist` après chaque lancement : aucun processus electron/openagent restant.

**Correction du témoin git (2026-10-18)** — commit 97783e4 (accordée par l'utilisateur, avec un troisième lancement de test:gitstatus) :
- `renderer-src/src/state/git-refresh.ts` : `createLatestWins` (compteur de requêtes : seule la dernière lecture s'applique, `cancel()` au changement de dossier) et `shouldRefreshGitOn` (même test de dossier que l'indicateur d'index de `ChatProvider`) ; `Sidebar.tsx` s'abonne lui-même à `onIndexEvent` (il est hors de `ChatProvider`) et relit `git status` sur `ready`/`error` du dossier actif ; le témoin porte `data-folder` ;
- tests : `git-refresh.test.mts` (4 tests, promesses pilotées à la main, aucun délai ; ROUGES d'abord, module absent) ; `worker-index-status.test.mts` : dépôt git commité, `activate_folder`, index prêt → `git-status` = `{ branch: 'main', dirty: false }` (vert dès son écriture : garde, pas une reproduction de la course) ;
- `git-status-visual.cjs` : chaque contrôle « propre » attend l'index prêt du dossier (état du worker, puis `[data-testid="oa-index-status"][data-state="ready"]`) puis `data-dirty === 'false'` sur le témoin de CE dossier (`data-folder`) — aucune attente vraie dès l'état initial ni sur la valeur du dossier précédent ; étape 3 : reste « sale » après l'index prêt ; étape 4 : attend l'index de gamma avant de constater l'absence du témoin ;
- vérifications : suite complète 853/853, exit 0 (848 + 5) ; `tsc` cœur : les 5 erreurs préexistantes ; `tsc` renderer : 0 ; `npm run renderer:build` : exit 0 ;
- **test:gitstatus PASS** (troisième et dernier lancement : « PASS git status widget: real branch/dirty via the real worker + real git across 3 folders (Electron 44.4.2) ») ; captures relues : « ⎇ main ✓ » vert avec « ✓ Index prêt », puis « ⎇ main ● » jaune ; la ligne « Opération IPC inconnue » du journal existe dans tous les journaux de tests à fenêtre (préexistante) ; `tasklist` après : aucun processus electron/openagent restant ;
- non fait : app empaquetée non reconstruite (`Sidebar.tsx` change pour elle).

## Bilan du lot — matériel et débordement (2026-10-18 → 2026-10-21)

Spec `docs/superpowers/specs/2026-10-18-hardware-and-offload-design.md` (validée le 2026-10-18). Plan `docs/superpowers/plans/2026-10-18-hardware-and-offload.md`, 13 tâches en sous-agents, base 87fa712, dernier commit de code 56a6761. Registre : `.superpowers/sdd/2026-10-18-hardware-and-offload/progress.md`.

**État : LIVRÉ** (2026-10-21), avec une limite ouverte importante : sur Vulkan avec une carte NVIDIA, environ 2 Gio du 27B passent en mémoire GPU partagée alors qu'environ 3,7 Gio de VRAM sont libres (cause inconnue, voir « Limites connues »).

**Vérifications de clôture** :
- suite complète seule : 937/937 (tâche 13, avant la vague finale) ; après la vague finale 947/948, le test en échec étant un balayage de `updater.test` déclenché par un commentaire de la vague, reformulé ; `updater.test` et `cuda-pack-install.test` relancés : 30/30 ; la suite complète n'a PAS été relancée après cette reformulation ;
- `tsc` cœur : les 5 erreurs préexistantes ; `tsc` renderer : 0 ; `npm run renderer:build` : exit 0 ;
- statiques : `git grep -n "contextSizeFor\|Floored at 4096" -- electron/core` : rien ; `git grep -n "getLlama(" -- electron/core electron/worker.mjs` : seulement `core/llama-runtime.mts`, deux appels, tous deux `build: 'never'` ; `git diff --stat ea3e07e..HEAD -- electron/core/web-tools.mts electron/core/hf-token.mts` : rien (aucun outil retiré).

**Tests à fenêtre, chacun lancé UNE fois (journaux `.superpowers/runs/`)** :
- `test:settings` (8 onglets) PASS ; `test:hardware` PASS (pack CUDA fictif dimensionné, annulé, installé, désinstallé ; une seule offre de redémarrage) ; `test:localmodel` PASS (vrai import, vrai tour sur le vrai moteur, pastille « tout sur la carte (estimé) » puis sans « estimé » après le chargement) ; `test:preload` PASS ;
- après la vague finale : `test:hardware` PASS une seconde fois (assertion M-3 sur la largeur du select) ; ses captures n'ont pas été relues (le dossier de captures n'était pas défini, la racine temporaire est supprimée en fin de test) : la largeur n'est vérifiée que par l'assertion numérique ;
- 3 lignes « Opération IPC inconnue » dans le journal de `test:hardware` : bruit du faux IPC du test, présent dans les deux lancements.

**Preuves empaquetées (une fois, puis une fois après la vague finale)** :
- `package:win` exit 0 ; `app.asar` contient `core/llama-runtime.mts`, `core/hardware.mts`, `core/offload-estimate.mts` et aucun `tests/` ; `resources/cuda-pack/manifest.json` identique octet pour octet au fichier commité ; aucun dossier `@node-llama-cpp/win-x64-cuda*` dans `app.asar.unpacked` (le pack n'est jamais dans l'installateur) ;
- `test:package` PASS : onglet Matériel affiché dans l'app empaquetée (« Moteur : Vulkan »). Après la vague finale, il lit aussi le `package.json` de l'asar (clé `repository` conservée, adresse de release `…/releases/download/v0.2.0/`) et `cuda-pack-status` répond `absent` avec des tailles ;
- `test:install` NON lancé (installe et désinstalle sur le profil de la machine).

**Vérifications manuelles (une fois chacune)** :
- CUDA réel avec `tests/cuda-real.cjs --install` puis `--load`, pack servi depuis la boucle locale (561 616 523 octets) : état `installed`, `restartRequired` vrai ; chargement : backend `cuda`, 6/6 couches, contexte 16 384, réponse de 12 161 caractères, aucun avertissement `[gpu-backend]` ;
- idem dans l'app empaquetée après la vague finale (pack installé dans un dossier temporaire, `openagent.exe` piloté en CDP) : backend `cuda`, 6/6, ligne `[placement]` avec marge 655 Mio ; `app.asar.unpacked` ne contient pas de `win-x64-cuda`, donc les tampons CUDA ne peuvent venir que du pack ;
- mesure du 27B IQ3_M sur la machine de l'utilisateur : tableau plus bas ;
- dry-run de `release-win.cjs` (tâche 12) : exit 0, « pack CUDA 1 morceau(x), 561616523 octets, conforme au manifeste », aucun jeton dans le journal, aucune release créée.

**Objectifs de la spec → preuves** :
1. Voir la machine : `hardware.test.mts` (moteur, carte, VRAM, RAM, processeur ; dégradation si la lecture échoue), `hardware-view.test.mts`, `hardware-visual.cjs` (lignes lues par le worker, relecture réelle, `data-reads` 1 puis 2), `test:package` (onglet dans l'app empaquetée) ; 905e7fa, 39e8d97.
2. Répartition déterministe : `local-engine.test.mts` (chargement par `gpuLayers: { fitContext }`, contexte exact, erreur française quand rien ne tient, rien de chargé à moitié, rechargement sur réglage changé), `llama-runtime.test.mts` (un seul Llama par worker, `build: 'never'`), `worker-model.test.mts` ; chargé = vrai prouvé par le CUDA réel (6/6 affiché = 6/6 chargé) et par les trois sessions du 27B ; 5757df6, b5d581c, 56a6761.
3. Contexte plafonné : `local-context.test.mts` (règle `max(16 384, réglage)` plafonnée par l'entraînement, sans croissance avec la mémoire libre, petit modèle gardé à 16 384), réglage « Contexte des modèles locaux » (16k à 128k ou max, 32 768 par défaut) ; 38abaa6, 39e8d97.
4. Afficher la répartition : `placement-format.test.mts` (libellés français, mémoire toujours « estimé »), `worker-model.test.mts` (événement `model` et op `model-status`), `local-model-visual.cjs` (pastille à côté du bouton, fenêtre de choix, avant et après le chargement) ; 13d6864, 39e8d97.
5. Estimation réutilisable : `offload-estimate.test.mts` et `worker-estimate.test.mts` (même résolveur que le chargement, cache sur fichier + matériel + contexte, annulation qui laisse le cache intact, refus pendant un tour, annulée par un tour), enfant « ne tient pas » forcé sur le processeur ; source distante typée, non implémentée ; 758b47e, c135e1f, 13d6864 ; cache déplacé en `estimates.v2.json` par 56a6761.
6. CUDA en option : `cuda-pack-format.test.mts` (flux gzip déterministe, morceaux < 2 Gio, liste blanche de chemins, budget d'octets et de fichiers), `cuda-pack-install.test.mts` (taille avant téléchargement, empreinte par morceau, espace disque, annulation, installation atomique, désinstallation, version du moteur, jamais de lien suivi), `worker-cuda-pack.test.mts` (essai du pack en premier, repli Vulkan/processeur avec avis, hook de résolution), `release-win.test.mts` (pack construit, vérifié contre le manifeste, envoyé sur le même brouillon), `hardware-visual.cjs`, CUDA réel et CUDA empaqueté ; b3a08c2, 62c3cda, ea74cd4, 551fe6b, 0ea1e3f, 2d26a2c, 669a9c5, 7265b16, 3a0b7c6, 56a6761.

**Décisions** :
- Matériel est un onglet des réglages (8 onglets) ;
- règle du contexte : `max(16 384, réglage)` plafonné par l'entraînement du modèle ; `max_tokens` ne plafonne pas le moteur, seulement la fenêtre de requête (F6) ;
- résolveur fin : l'estimation reprend exactement le chargement (`useMmap`, Flash Attention, repli du type de KV) ;
- cache persistant, clé fichier + matériel + contexte ; une estimation à la fois, annulée par un tour, refusée pendant un tour ; une estimation « occupé » est un résultat, pas une erreur journalisée (M-2) ;
- la mémoire affichée est toujours « estimé » : `memoryUsage` de node-llama-cpp est une empreinte supposée, pas une mesure ;
- format du pack : flux gzip déterministe, morceaux de moins de 2 Gio, manifeste d'empreintes embarqué, champ `licences` ; seules `cublas64_13.dll` et `cublasLt64_13.dll` sont emballées, avec la licence NVIDIA ;
- D-CUDA-1 (licence) : GO, les deux DLL figurent à l'annexe A de l'EULA ; conditions : la licence NVIDIA voyage dans le pack, étiquetée NVIDIA et non MIT, pack proposé aux seules cartes NVIDIA, usage par l'app seule ;
- D-CUDA-2 (mécanisme) : un hook de résolution du worker redirige `@node-llama-cpp/win-x64-cuda` ; le dossier `cuda-runtime/` est mis en tête du `PATH` par le main avant la création du Worker (`CUDA_PATH` et les DLL à côté de `ggml-cuda.dll` ne fonctionnent pas) ;
- D-CUDA-3 (placement) : DLL dans `cuda-runtime/`, pas de `win-x64-cuda-ext` ; seule la build CUDA 13 est utilisée ;
- D-CUDA-4 (bascule) : au prochain démarrage de l'app, pas au prochain chargement (le loader réutilise `ggml-base.dll` et `llama-common.dll` entre moteurs, les DLL ne se déchargent pas) ; un bouton « Redémarrer maintenant » ;
- choix du moteur (Auto / Vulkan / CUDA / processeur) en réglage de l'onglet Matériel, appliqué après redémarrage (demande de l'utilisateur) ;
- `build: 'never'` sur tout `getLlama` : l'app ne compile jamais ;
- pack publié avec chaque release, dry-run seulement : aucune publication sans accord explicite ;
- l'installation du pack lit son adresse de release dans la clé `repository` du `package.json` (electron-builder retire `build` de la copie empaquetée) ; sans adresse valide, le pack est « indisponible » et jamais proposé ;
- marge de VRAM de Vulkan sous Windows : `min(20 %, 2,5 Gio)` sur le Llama unique ; chaque chargement journalise une ligne `[placement]` et les tailles de tampons de llama.cpp.

**Mesure réelle — 27B IQ3_M (2026-10-21)**

App empaquetée, dossier de données isolé, contexte 32k, carte RTX 4060 (8188 Mio). « mesuré » : compteurs de performance du processus du worker (`GPU Process Memory`) et `nvidia-smi` ; « estimé » : figure affichée par l'app ou tampons annoncés par llama.cpp (le nombre de couches chargées est lu sur le modèle chargé, pas estimé).

| Session | Estimation affichée | Chargé affiché | Observé |
|---|---|---|---|
| 1. Vulkan, ancienne marge | 25/66 couches sur la carte · VRAM 5,9 Gio · RAM 8,5 Gio (estimé) | 25/66 (valeur de la pastille après chargement, sans « estimé ») | `nvidia-smi` 2365 → 4687 Mio, soit +2322 Mio (mesuré) ; worker : dédiée 2283 Mio + partagée 3860 Mio, total ≈ 6,0 Gio (mesuré) ; RAM système 17,9 → 28,2 Gio, mémoire privée du processus 10 677 Mo (mesuré) |
| 2. Vulkan, marge 1591 Mio | 18/66 couches · VRAM 4,6 Gio · RAM 9,9 Gio (estimé) | 18/66 (pastille après chargement, sans « estimé ») ; `[placement]` : VRAM libre 7186/7956 Mio vue par Vulkan, marge 1591 Mio ; tampons llama.cpp ≈ 4690 Mio (modèle 3590 + KV 512 + RS 37 + calcul 551), CPU mappé 8398 Mio, KV processeur 1536 Mio (estimé) | worker : dédiée 2735 Mio + partagée ≈ 2096 à 2111 Mio ; `nvidia-smi` 4437/8188 Mio, soit ≈ 3,7 Gio encore libres (mesuré) ; processeur du worker ≈ 0,6 cœur au chargement puis ≈ 7 à 8 cœurs pendant le calcul du prompt (mesuré) ; premier mot ≈ 5 min après l'envoi, réponse terminée ≈ 6 min après (observations de l'utilisateur, à la minute près) |
| 3. CUDA (pack installé) | non relevée | 25/66 ; `[placement]` : VRAM libre 7106/8188 Mio, marge 655 Mio ; tampons ≈ 6050 Mio (modèle 4724 + KV 768 + RS 53 + calcul 505), CPU mappé 7264 Mio, KV processeur 1280 Mio (estimé) | worker : dédiée 6223 Mio + partagée 142 Mio ; `nvidia-smi` 7462 à 7498/8188 Mio (mesuré) ; processeur 5,5 à 6,8 cœurs pendant le prompt, GPU jusqu'à 92 % au chargement (mesuré) ; appel d'outil du second message vers 18:00, réponse terminée à 18:01 (observations de l'utilisateur) ; l'heure exacte de la première réponse n'a pas été relevée |

Écarts :
- session 1 : dédiée + partagée (≈ 6,0 Gio) correspond à la VRAM estimée (5,9 Gio), mais 3,8 Gio de ce total sont allés en mémoire GPU partagée du système et non en VRAM ;
- session 2 : la marge plus grande a réduit le nombre de couches (25 → 18) sans supprimer le débordement : environ 2 Gio restent en mémoire partagée avec ≈ 3,7 Gio de VRAM libres. L'hypothèse de la revue finale (Vulkan surestime la VRAM libre, d'où un sur-engagement) est donc **réfutée** comme cause du débordement ;
- session 3 : sur CUDA le débordement est faible (142 Mio) pour 25/66 couches ;
- le chiffre de RAM de l'app est une estimation de node-llama-cpp ; aucune mesure de RAM par modèle n'a été faite au-delà de la mémoire privée du processus de la session 1.

**Limites connues** :
- l'estimation peut différer du chargement quand la VRAM libre change entre-temps (décision de la spec : le chiffre chargé est toujours vrai, l'estimé est marqué) ;
- un changement de pack demande un redémarrage de l'app (D-CUDA-4) ;
- la source d'estimation distante est typée mais non implémentée (projet 2) ;
- le chemin d'envoi de la release n'a jamais été exécuté (dry-run seulement, `gh release upload` vers un brouillon par étiquette non vérifié) et le pack n'est pas encore publié : le bouton « Télécharger » de l'app ne peut pas aboutir tant qu'une release ne le porte pas ;
- **sur Vulkan avec une carte NVIDIA, environ 2 Gio du 27B se retrouvent en mémoire GPU partagée même avec ≈ 3,7 Gio de VRAM libres.** L'hypothèse de sur-engagement de la revue finale est réfutée par le run du 2026-10-21. La cause racine est inconnue (pistes non testées : placement WDDM des allocations Vulkan, tampons visibles par l'hôte, import par mmap). La marge plus grande sous Vulkan/Windows est sans danger mais ne corrige pas ce débordement. CUDA ne le montre pas ;
- reste de la vague finale : `@electron/asar` n'est qu'une dépendance de développement transitive utilisée par `package-smoke` ; la moitié Vulkan du test enfant de `llama-runtime` passe sans objet quand Vulkan est absent ; `NODE_LLAMA_CPP_LOG_LEVEL` n'est plus honoré ; `estimates.v1.json` reste orphelin sur disque ;
- ~645 dossiers `openagent-*` des lots précédents restent dans le dossier temporaire (non touchés).

**Non prouvé** :
- aucune machine sans NVIDIA ni sans Vulkan n'a été essayée ;
- aucune publication réelle ; le téléchargement réel du pack depuis GitHub n'a pas eu lieu (le pack a été servi depuis la boucle locale) ;
- la cause du débordement de Vulkan ;
- la largeur du select « Moteur » à l'œil (assertion numérique seulement).

**Bugs et demandes relevés pendant la mesure → lot suivant « diagnostic des tours »** :
- l'arrêt est lent et un chargement de modèle ne peut pas être interrompu (revue finale M-1 : l'arrêt attend `idle()` ou le chargement sans signal) ; à reproduire : l'utilisation GPU de 35 à 39 % vue après l'arrêt venait d'autres programmes, pas du tour (relevé avec l'app fermée) ;
- aucun statut dans le chat pendant le réveil, le chargement et la réflexion ;
- un minuteur sous chaque réponse (temps jusqu'au premier mot, total), avec les durées journalisées ;
- un journal complet de chaque tour (phases, durées, jetons, réflexion, appels d'outils, arrêt) pour déboguer le cœur et le cerveau de l'IA ;
- la réflexion fuit dans la réponse avec un `</think>` littéral (la balise ouvrante vient probablement du gabarit de conversation, l'analyseur ne la voit jamais) : afficher la réflexion à part, dans un bloc repliable ;
- créer au démarrage les sous-dossiers de `~/.openagent` que l'app lit (inventaire à faire) ;
- bugs d'interface plus anciens : une bulle à longs jetons défile horizontalement ; le texte du chat vide s'affiche alors qu'un dossier est actif ;
- à vérifier : l'erreur `electron-updater` GitHubProvider vue dans le journal de l'app empaquetée.

**Mineurs différés (registre)** : T2 `formatBytes` aux bords 1024 Mio et NaN ; T3 assistant GGUF qui ne corrige que `context_length` en uint32 ; T4 aucun test ne fige la correspondance `InsufficientMemoryError` → `localModelTooBig`, `completeLocal` utilise le chat hors verrou ; T5 `ESTIMATE_BUSY` pour la compaction non testé ; T6 course envoi pendant estimation fermée par raisonnement et test unitaire, pas par un test du worker ; T7 message d'`settings-tabs-visual.cjs:99` devenu trompeur, curseur « max » plafonné à 131 072 ; T8 code mort ligne 290 ; T9 reconstruction du pack pour la même version du moteur non proposée comme mise à jour ; T10 l'avis de repli dit toujours Vulkan même sur le processeur ; T11 0 % affiché jusqu'à la première progression après remontage, `HardwareTab` d'environ 230 lignes ; T12 saut de ligne littéral dans le gabarit du dry-run.

## Bilan du lot — diagnostic des tours (2026-10-21 → 2026-10-24)

Spec `docs/superpowers/specs/2026-10-21-turn-diagnostics-design.md` (conception décidée par l'agent pendant l'absence de l'utilisateur, « fait d'une traite sans te stoper »). Plan `docs/superpowers/plans/2026-10-21-turn-diagnostics.md`, tâches 1 à 9 plus 1b et 5b en sous-agents, base abd292b, dernier commit de code f6c1ee0. Registre : `.superpowers/sdd/2026-10-21-turn-diagnostics/progress.md`.

**État : LIVRÉ** (2026-10-24). Suite complète : 948 au départ, 1079/1079 à la fin (passage unique, après la mémorisation du pas de descente) ; `tsc` cœur : les 5 erreurs préexistantes ; `tsc` renderer : 0 ; `npm run renderer:build` : exit 0.

**Vérifications de clôture** :
- statiques : `settings.mts` ajoute `turn_log` et ne retire aucune clé ; `git diff --stat` sur `web-tools.mts`, `search-tools.mts`, `workspace.mts` : rien (aucun outil retiré) ; `git grep onTextChunk -- electron/core` : rien (la génération lit `onResponseChunk` seul) ; `oa-typing-dots` reste rendu une fois, dans `TurnStatus.tsx` : c'est la conception de la tâche 5 (les points font partie de la ligne de statut), la vérification statique du plan est périmée sur ce point ;
- tests à fenêtre de la tâche 9A (HEAD 4888376), chacun lancé UNE fois : `test:stop`, `test:localmodel`, `test:chat`, `test:settings-tabs`, `test:hardware`, `test:restorefolder` PASS ; 27 captures relues ;
- après la vague finale, une fois chacun : `test:preload`, `test:restart`, `test:datadir`, `test:final-e2e-tray` PASS. `test:settings-tabs` et `test:localmodel` ont échoué (bugs de test : pause fixe avant la requête de réglage ; vérification de « Aucun modèle importé » pendant que le bloc affichait encore « Chargement… »), `test:hardware` a été tué à 240 s sur une attente de page non bornée (double `requestAnimationFrame`). Tests corrigés (2d8037d), puis relancés une fois chacun avec l'accord de l'utilisateur : PASS ;
- empaqueté, une fois puis une fois après la vague finale : `package:win` exit 0 (`app.asar` contient `core/turn-log.mts`, `core/reasoning-split.mts`, `core/turn-clock.mts`, `core/abortable.mts`, `core/data-folders.mts`, `core/log-dir.cjs`, aucun `tests/`) ; `test:package` PASS (`LISEZMOI.txt`, `knowledge/`, `tools/`, `logs/` présents au démarrage, onglet Matériel affiché). `test:install` NON lancé ;
- bruit connu dans ces journaux : « Opération IPC inconnue » (faux IPC des tests).

**Objectifs de la spec → preuves** :
1. Phases en direct : `worker-turn-phases.test.mts` 1 à 5 (préparation → chargement → lecture → écriture, outil nommé, arrêt pendant la préparation), `turn-status.test.mts` (sept libellés exacts, réducteur, région vive sur la phase seule, annonce du chargement par 10 %), `stop-visual.cjs` (minuteur qui tourne, « Arrêt en cours… » lu par un observateur DOM) ; `local-model-visual.cjs` : Préparation → Chargement 1 … 100 % → Lecture → Écriture lus sur le vrai moteur ; commits 9901515 (+920e8fb), b3c683e (+5e46953), f7f3a2a et 9213cfa (libellés de nouvel essai).
2. Chronomètre par réponse : `turn-clock.test.mts` (chargement, lecture, première réflexion puis premier texte, arrêt pendant le chargement, pièce déplacée), `turn-status.test.mts` (`timingLine` : exemple de la spec, tour chaud, sans jetons, débit arrondi à 0 omis), `worker-turn-phases` 1 et 2 (timing joint à `done` et `stopped` et enregistré sur la réponse) ; `chat-visual.cjs` : « 1ᵉʳ mot 4,2 s · total 12,8 s · 8,3 tok/s · chargement 35 s » ; `local-model-visual.cjs` : « 1ᵉʳ mot 0,4 s · total 15 s · 561,2 tok/s · chargement 0,2 s » ; commits 7198413, 9901515, cda1903, b6e762f, 71b7add, f7f3a2a (tok/s sans la lecture du prompt).
3. Réflexion séparée : `reasoning-split.test.mts` (avec et sans balise ouvrante, balises à cheval sur les morceaux à toute position, segments, `</think>` nu, `startInThought`, durée de la réflexion), `thought-prefill.test.mts` (détection du gabarit qui ouvre `<think>` lui-même, sur un vrai gabarit rendu par node-llama-cpp), `local-engine.test.mts` d ; `chat-visual.cjs` étape 11 (« ▸ Réflexion · 3,4 s » repliée, ouverte par un vrai clic) ; **vérification manuelle sur le Qwen3.8-27B** : le raisonnement (anglais) est séparé de la réponse (français) dans les deux passes, via les segments natifs `thought` du gabarit ; commits 7198413, edbdbb1, 56b8827, cda1903, 71b7add.
4. Un stop qui coupe vraiment : `local-engine.test.mts` a (arrêt pendant le chargement, rien de chargé après) et b (arrêt pendant l'attente du verrou : rend la main aussitôt), `turn-window.test.mts` (arrêt pendant l'attente d'une estimation annulée), `worker-turn-phases` 2, 3 (rien chargé 10 s après `stopped`, test rouge quand le moteur ignore le signal, vérifié par mutation) et 4 ; `stop-visual.cjs` ; latence mesurée : 10 à 13 ms pendant l'écriture (stories260K), **111 ms** puis **673 ms** sur le 27B (journal des tours, voir le tableau). Limite connue ci-dessous : pas d'interruption du prefill ; commits 7198413, 9901515, 920e8fb, b3c683e.
5. Journal complet : `turn-log.test.mts` 1 à 13 (une ligne JSON par événement, `metadata`, `off`, troncature à 20 000 caractères, aucun jeton injecté ne survit, fichiers sensibles, rétention 14 jours, écriture qui ne lève jamais, clés d'objet masquées, jamais de lien suivi), `worker-turn-log.test.mts` 1 à 6 (jetons tapés, répondus, en arguments, en configuration MCP, dans un fichier sensible ; `${VAR}` d'un `.mcp.json` de confiance ; migration), `settings-tabs-visual.cjs` (select « Journal des tours », bouton « Ouvrir le dossier des journaux ») ; deux journaux de tours réels lus (tableau) ; commits fc40212, ff5bb9c, 5649285, b920e51, 9213cfa, 6232def.
6. Dossiers de données visibles : `data-folders.test.mts` (création de `knowledge/`, `tools/`, `logs/`, entrée existante laissée telle quelle, `LISEZMOI.txt` régénéré, sans chemin personnel, créé par le worker dans le dossier redirigé), `worker-data-dir.test.mts`, `test:package` (dans l'app empaquetée) ; commits 6f81e3f, 9728e1e.
7. Corrections d'interface : `ui-fixes.test.mts` (texte du chat vide avec et sans dossier, CSS `overflow-wrap`), `chat-visual.cjs` (mot de 400 caractères sans défilement latéral, dans les deux bulles), `restore-folder-visual.cjs` (texte sans dossier conservé), capture « Écris un message pour commencer. » de `local-model-visual.cjs` ; commit 4888376.
8. Updater sans release : `updater.test.mts` (404, 406 et absence de version donnent `no-release`, jamais une erreur ; une ligne de journal « Aucune version publiée pour l’instant » au lieu d'une pile) ; commit 4888376. Pas de preuve à fenêtre du texte (test pur seulement).
9. Conseil CUDA sur NVIDIA : `hardware-view.test.mts` (`cudaAdvice` : Vulkan sur une carte NVIDIA seulement), `hardware-visual.cjs` PASS sur cette machine (branche exercée : Vulkan + NVIDIA, conseil affiché mot pour mot sous « Moteur ») ; commit 4888376.

**Tâches et correctifs ajoutés en cours de lot, avec leur raison** :
- **Tâche 1b (cbe74b1)** : une carte presque pleine (jeu en cours) faisait REFUSER même stories260K (20 échecs de la suite, `InsufficientMemoryError`) au lieu de retomber sur le processeur. Un `cpuFallback` commun au chargement et à l'estimation, et la marge Vulkan appliquée seulement quand le moteur est réellement Vulkan.
- **Tâche 5b (edbdbb1)** : avec un gabarit de conversation qui pré-remplit `<think>` (cas du Qwen3 de l'utilisateur), le raisonnement arrivait comme du texte (« Écriture… » pendant toute la réflexion) et laissait un `</think>` nu. Le gabarit GGUF est rendu avec `add_generation_prompt` ; s'il ouvre `<think>`, le séparateur démarre en mode réflexion ; sans `</think>`, tout est rendu comme réponse. Espaces seuls réglés ensuite (56b8827).
- **Vague finale** (revue finale de la branche, puis mesure réelle du 27B) :
  - **Régression de placement (f7f3a2a)** : le 27B passait de 25/66 à 0/66 sur CUDA. Le `try` unique de la tâche 1b envoyait aussi le refus de `createContext` (contexte qui ne tient pas dans la VRAM restante) vers le repli processeur. Désormais : refus de `createContext` → rechargement avec environ 10 % de couches en moins, 3 essais, puis processeur ; chaque erreur est journalisée avec son étape ; `[placement]` et `model-ready` disent descente ou repli et pourquoi ;
  - tok/s sans la lecture du prompt (un segment vide de début de réflexion démarrait l'horloge) ;
  - première lecture du matériel (79d2004) : `hardware-info` attend au plus 5 s le moteur puis répond « initialisation » avec un évènement `engine` (le plafond IPC de 30 s était dépassé au premier démarrage avec le pack CUDA : « Délai IPC dépassé ») ;
  - réallocation entre deux tours (1cd64de, demande de l'utilisateur) : un modèle laissé sur le processeur ou avec moins de couches est rechargé en arrière-plan quand la carte a nettement plus de place (au moins 4 couches de ce modèle), annulée par un envoi, une compaction ou la fermeture ;
  - journal (9213cfa) : une ligne de chargement par 10 %, durée de réflexion d'une réponse arrêtée, arrêt pendant « Préparation » non retenu par les outils, migration vers le dossier déjà utilisé sans suspension du journal ;
  - masquage des `${VAR}` d'un `.mcp.json` de projet de confiance, lu tel qu'écrit (b920e51) ;
  - fermeture par l'icône de la zone de notification (c8187d7) : fenêtre et icône disparaissent aussitôt, le worker arrête tout, attend les appels natifs en cours (au plus 60 s), libère le modèle et termine son propre fil ; main ne fait plus `Worker.terminate()`, qui plantait pendant un appel natif (0xC0000409) ; mesure avec stories260K : crash 3 fois sur 3 avec l'ancien code, sortie 0 avec le nouveau, 19 à 25 ms à chaud, 0,7 à 0,9 s pendant un chargement ;
  - documentation et mineurs (6232def) : limites du journal, `LISEZMOI.txt` (chemins avec le nom d'utilisateur), `realLogDir` partagé dans `core/log-dir.cjs`.
- **Course envoi / réallocation et drapeau de worker (2d31179)** : un envoi réserve son tour avant la recherche du modèle ; `workerStuck` remis à zéro ; le chemin de mise à jour masque la fenêtre avant d'arrêter le worker.
- **Fermeture sur appel natif bloqué (da5d446)** : le worker nomme et date chaque travail suivi et rapporte toutes les 2 s ce qu'il attend à l'arrêt ; la ligne `[quit]` de main cite le dernier rapport.
- **Tests de fenêtre bornés (6a6dad3, 2d8037d)** : chaque script de page borné, attente de l'état chargé, fin de test par l'op `shutdown`, `hardwareInfo()` qui attend la fin de `{ initializing }`.
- **Mémorisation du pas de descente (f6c1ee0)** : le 27B affichait 25 couches estimées puis chargeait 3 fois (25, 22, 19). Le pas est mémorisé par fichier de modèle, taille de contexte et matériel (`layer-limits.v1.json` à côté du cache d'estimation) ; le chargement à froid suivant démarre au nombre connu, en un seul chargement ; ignoré si la VRAM libre a augmenté d'au moins max(4 couches, 512 Mio) ; la réallocation n'est jamais plafonnée par lui.

**Décisions** :
- `readMs` est optionnel ; les phases viennent des évènements de l'agent ; la lecture démarre à l'évènement `turn` de l'agent, avant la construction de la requête (écart accepté, M16) ;
- règles du séparateur : une fois une première balise vue, les balises suivantes sont du texte littéral ; un segment `comment` compte comme réflexion ; un `</think>` nu déplace ce qui précède en réflexion ; un segment de réflexion du gabarit coupe le repli applicatif ;
- rétention du journal par suppression des fichiers de plus de 14 jours ; le journal est suspendu après une migration du dossier de données (sauf vers le dossier déjà utilisé) ;
- « Aucune version publiée pour l’instant » avec une apostrophe typographique ; tout 404/406 de GitHub vaut « aucune version » (M13) ;
- le journal retire d'abord les contenus (`metadata`), puis masque les jetons connus, les secrets MCP (valeurs brutes, développées et suivant un schéma d'autorisation), `hf_token` et les fichiers sensibles ; les clés d'objet sont masquées aussi ; un fichier du jour qui est un lien, ou `logs/` en jonction, n'est jamais suivi ;
- tests worker du tour avec le fournisseur scripté (il faut scripter les arguments d'outils) en plus de stories260K, au lieu des seuls tests stories260K de la spec (M8) ; évènements de phase arrivés avant `send-started` abandonnés (M9) ;
- le journal des tours est un outil de diagnostic, pas une sauvegarde ;
- fermeture : jamais de `Worker.terminate()` ni de `process.exit` de l'extérieur pendant un travail natif ; dernier recours à 60 s par arrêt du processus par le système.

**Mesure réelle — Qwen3.8-27B, CUDA, contexte 32 k (2026-10-24)**

App empaquetée, pack CUDA installé, dossier de données isolé, carte RTX 4060 (8188 Mio). « mesuré » : lu dans le journal des tours (`.superpowers/runs/partB-turnlog/` et `partB2-turnlog/`), dans les lignes `[placement]` / `[quit]` ou à l'écran ; les durées de l'ordre de la minute ont été observées par l'utilisateur.

| | Partie B : repli processeur (avant correction) | Partie B refaite : descente de couches (après correction) |
|---|---|---|
| Couches sur la carte | 0/66, repli processeur (mesuré) | 25 → 22 → 19, chargé à 19/66 (mesuré) |
| Débit | 0,4 tok/s, 76 jetons (mesuré) | 1 tok/s, 110 jetons (mesuré) |
| Lecture du prompt (4074 jetons) | 62 s (mesuré) | 29 s (mesuré) |
| Chargement | 44,5 s, deux chargements (mesuré) | 33,3 s, trois chargements (mesuré) |
| Latence du stop | 111 ms (mesuré) | 673 ms (mesuré) |
| Fermeture par l'icône | non relevée | modèle libéré en 2008 ms, fil du worker terminé à 2030 ms (mesuré, ligne `[quit]`) |
| Réflexion séparée de la réponse | oui (mesuré) | oui (mesuré) |

Écarts :
- partie B : la ligne `[placement]` disait 0/66 « repli processeur (carte pleine) » avec 7106 Mio libres ; le journal de llama.cpp montre 4724 Mio déjà chargés sur la carte AVANT le rechargement sur le processeur : la régression venait de `createContext`, pas de la mémoire ;
- partie B refaite : l'estimation affichait « 25/66 (estimé) » alors que 19 couches ont été chargées ; la mémorisation du pas (f6c1ee0) le corrige pour les chargements suivants, sans que cela ait pu être vérifié sur le 27B (voir « Non prouvé ») ;
- le débit de 1 tok/s reste très bas : voir le lot de performance au backlog.

**Limites connues** :
- **le prefill ne peut pas être interrompu** : node-llama-cpp 3.21.1 évalue le prompt sans signal ; un stop pendant « Lecture » prend effet à la fin de la lecture (29 à 62 s sur le 27B). « Arrêt en cours… » s'affiche aussitôt et la latence est journalisée ;
- le journal des tours ne masque que les jetons de forme connue et les secrets connus ; la sortie de `run_command` est journalisée en `full`, telle quelle ; les noms de fichiers 8.3 ne sont pas reconnus dans le chemin tapé ; un secret échappé ou partiel n'est pas masqué ;
- l'estimation affiche la limite mémorisée sans vérifier la croissance de la VRAM libre et sans étiquette « mémorisé » (elle dit toujours « estimé ») ;
- `AbortError` intermittent au niveau d'un fichier de la suite complète (« A resource generated asynchronous activity after the test ended »), vu une fois sur trois passages complets, non reproduit en 5 relances isolées de `cuda-pack-install` ni dans le passage de la tâche 9A ; source inconnue ;
- la cause du débordement de Vulkan sur NVIDIA reste inconnue (le conseil CUDA recommande, il ne corrige pas) ;
- fermeture : si le worker ne termine pas en 60 s, le processus est terminé par le système (dernier recours, sans purge du stockage du renderer) ; l'attente est invisible pour l'utilisateur ;
- une capture de fenêtre prise sous forte charge montre parfois une image périmée (`capturePage` renvoie la dernière image peinte) : la preuve de « Arrêt en cours… » repose sur l'observateur DOM, non sur `stop-1b-stopping.png` ;
- un modèle qui finit toujours sur le processeur répète ses essais à chaque chargement à froid (aucune limite n'est mémorisée pour 0 couche).

**Non prouvé** :
- la limite mémorisée sur le vrai 27B : il faut deux chargements à froid (le second devrait être un seul chargement à 19 couches, avec « limite mémorisée : 19 couches ») ; seuls les tests de couture sur stories260K/Vulkan l'ont exercée ;
- une machine sans NVIDIA (et sans Vulkan) ; la branche CUDA de la résolution `auto` n'a pas été exercée par un test sur cette machine ;
- la branche native de la vérification de réallocation (`replacementCheck`) et le dernier recours de fermeture (`lastResortExit`) : pas de test ;
- les durées de fermeture d'un modèle de 12 Go avec l'ancien code (estimées, non mesurées) ;
- le texte « Aucune version publiée » à l'écran (test pur seulement).

**Nouveau backlog** :
- **Un lot de performance du LLM dédié, mesures d'abord** (demandé par l'utilisateur : réponse, exécution, chargement ; recherche préalable sur les endroits où optimiser). Pistes, non vérifiées : réutiliser le cache KV du prompt système d'environ 4 000 jetons d'un tour à l'autre (29 s de relecture à chaque tour sur le 27B) ; les tenseurs nextn/MTP du Qwen3.8, présents mais inutilisés (décodage spéculatif) ; quantification du cache KV ; Flash Attention sur CUDA ; taille du contexte ; lots et fils de calcul.
- Fuite de nettoyage des tests : environ 685 dossiers `openagent-*` dans `%TEMP%`.
- `package-smoke.cjs` laisse son dossier `userData` derrière lui quand la suppression échoue.
- Vérification de la légende « Contexte » de `settings-tabs-visual.cjs`.
- Mineurs différés par tâche : voir le registre `progress.md`.

## Mesures — vitesse du LLM local (2026-10-25)

Banc d'essai : `electron/bench/` (`npm run bench`, `bench:compare`, `bench:tools`, `bench:guard`) ; résultats dans `.superpowers/bench/` (ignoré par git).

- **Référence stories260K** (tâche 1, à 1fabb6b, `--lever outputCap=64`) : `20261025-011307-stories-reference.json`. Mécanique seulement (modèle jouet) : A·1 évalue 7 021 jetons, A·2 à A·4 en réutilisent 7 023 à 7 350 et n'en évaluent que 100 à 140 (modèle à attention) ; définitions d'outils : 12 394 caractères, 6 144 jetons stories260K. Aucun chiffre 27B ici : le 27B se mesure en S1, avec l'utilisateur.
- **Verdicts de réutilisation** (tâche 2) : `npm run bench:reuse -- <résultats.json>` donne une ligne par génération de A et B : « froid » (rien de tenu), « divergent dès le début » (tenu, mais le prompt diverge dans ses 16 premiers jetons), « réutilisé » (tout le préfixe commun repris, à 16 jetons près, sans relire tout le prompt), « point de sauvegarde manquant » (préfixe commun présent mais relu), et où le prompt a divergé (« dans le prompt précédent » → partie système ou outils, tâche 4 ; « dans la réponse précédente » → réflexion retirée, tâche 5). Sur stories260K (`20261025-020035-t2-stories-reference.json`, CUDA, node-llama-cpp 3.21.1, `--lever outputCap=64`), mesuré : A·1 froid ; A·2 à A·4 réutilisés (7 023 à 7 350 jetons, divergence dans la réponse précédente) ; B·1 réutilisé (6 966, divergence dans le prompt précédent). Modèle jouet à attention : ces verdicts ne décident rien pour le 27B hybride.
- **Référence 27B (S1)**, mesurée avec l'utilisateur dans sa console le 2026-10-25 (`20261025-022937-27b-reference.json`, CUDA, node-llama-cpp 3.21.1, `outputCap` 1024, `thoughtTokens` 512), 7 tours terminés :
  - bloc d'outils : 12 394 caractères = 3 737 jetons d'un prompt froid de 4 076 (≈ 92 %, tokeniseur du 27B) ;
  - réutilisation : A·1 froid 4 076 ; A·2 relit 4 132, réutilise 0 (« point de sauvegarde manquant », divergence dans la réponse précédente) ; A·3 relit 126, réutilise 4 076 ; A·4 relit 97, réutilise 4 132 ; B·1 étape 0 relit 4 139 (nouvelle conversation, divergence dans le prompt précédent), étape 1 relit 124 ;
  - lecture du prompt (`promptMs`) : A·1 32,7 s, A·2 26,6 s, A·3 3,8 s, A·4 14,5 s, B·1 28,6 s + 4,9 s ; génération 1,1 à 2,0 jetons/s ;
  - totaux : A·1 129 s (chargement 38 s : loadModel à 25 couches 19,4 s, contexte refusé, loadModel à 22 couches 12,1 s), A·2 79 s, A·3 29 s, A·4 95 s, B·1 116 s, C-froid 79 s (chargement 15 s à 25 couches), C-chaud 80 s (chargement 16 s) ;
  - lecture : la réutilisation ne marche que si un point de sauvegarde tombe avant la divergence ; celle d'A·2 (dans la réponse d'A·1, réflexion retirée) n'en trouve aucun → tout est relu. Hypothèses directement soutenues : tâche 3 (intervalle plus court), tâche 3b (point en fin de prompt), tâche 5 (garder la réflexion) ; la tâche 6 (outils allégés) vise 92 % d'un prompt froid.
- **Points de sauvegarde (tâche 3)** : leviers `checkpointInterval` (livré 8192), `checkpointMax` (32), `checkpointMaxMemory` (null), aux valeurs par défaut de node-llama-cpp 3.21.1 : l'app livrée est inchangée. Un intervalle sous 8192 sans plafond mémoire est refusé (le banc sort en 2). Lecture de S1 : chaque point de sauvegarde du 27B pèse 156 894 364 octets (≈ 150 Mio, constant), et celui que LlamaChat prend au premier jeton généré se trouve un jeton après la divergence d'A·2 (communs 4 076, point à 4 076) ; il est donc élagué (`pruneFromEndToIndex`), d'où 4 132 jetons relus. A·3 et A·4 reprennent le point du tour d'avant (4 076, 4 132 réutilisés), ce qui confirme la lecture. Hypothèse : avec un intervalle de 1 024, A·2 relirait ≈ 1 060 jetons (point à 3 071) ; avec 512, ≈ 550 (point à 3 583) [estimation, lots de 512, non mesurée]. Sur stories260K (`--scenarios A --lever outputCap=64`, CUDA), mesuré : avant / 1024 / 512 identiques (A·2–A·4 évalués 140 / 134 / 100, réutilisés 7 023 / 7 165 / 7 350, `checkpoints` null car modèle à attention), ce qui prouve seulement que rien ne casse. Décision au 27B en S2 (candidats 1024 et 512, plafond 1 610 612 736).
- **Point de sauvegarde en fin de prompt (tâche 3b)** : levier `promptCheckpoint` (livré `false`). Sonde, lecture du code de node-llama-cpp 3.21.1 et de l'en-tête GGUF du 27B (son modèle de conversation, sans charger le modèle) : le point que LlamaChat prend au premier jeton généré est déjà sur le DERNIER jeton du prompt (le jeton tiré n'est pas encore évalué ; le compteur range ce dernier jeton en « sortie », F27, d'où un prompt réel de 4 077). Le modèle du 27B ouvre la réflexion dans le prompt (`assistant\n<think>\n`) et rend la réponse au tour suivant avec `<think>\n\n</think>` : `\n\n` est un seul jeton, donc le tour suivant diverge SUR ce dernier jeton (communs 4 076 = prompt réel − 1). Ceci corrige d'un jeton la lecture de la tâche 3 et l'explique : A·3/A·4 reprennent exactement 4 076 / 4 132 jetons, les points que node-llama-cpp prend après une relecture (au bout du préfixe commun). Le levier évalue donc le prompt jusqu'à son avant-dernier jeton (ou plus tôt si le rendu du tour suivant diverge avant), prend un point de sauvegarde (`takeCheckpoint()`, API publique), puis laisse LlamaChat lire le reste. Sur stories260K (`--scenarios A --lever outputCap=64`, CUDA), mesuré : avant / après identiques (A·2–A·4 évalués 140 / 134 / 100, réutilisés 7 023 / 7 165 / 7 350), point pris à l'indice prompt réel − 2 (7 020 pour 7 022) ; lecture + 4 à 7 ms (deux rendus et tokenisations du prompt). Hypothèse pour le 27B [non mesurée] : A·2 ne relit que ses ≈ 56 jetons nouveaux au lieu de 4 132 (≈ 26,6 s → moins d'1 s), A·3/A·4 un peu moins aussi ; mémoire : dans les deux modes, les points de sauvegarde s'accumulent d'un par tour (ceux qui restent avant la divergence ne sont jamais élagués), jusqu'à `checkpointMax` (32 × ≈ 157 Mo ≈ 5 Go de RAM) quand `checkpointMaxMemory` est null ; le levier en garde environ un de plus à tout instant (≈ 157 Mo). S2 doit donc tourner avec un plafond (`--lever checkpointMaxMemory=1610612736`), ou noter la RAM tour par tour. Décision au 27B en S2, avec la tâche 3. Revue, tour de correction 1 : un arrêt écourte l'attente et saute le décodage du prompt ; un verrou de tour empêche deux tours de s'entrelacer sur la séquence.
- **Contexte du projet après le bloc d'outils (tâche 4)** : levier `contextPlacement` (livré `'system'` : le contexte en tête du texte système, comme avant). `buildInstructions` rend `base` et `projectContext` à part (`instructions` reste leur jointure) ; `runAgent` ne passe le contexte à part qu'au fournisseur qui le place lui-même (moteur local, `rendersProjectContext`) et le replie dans le message système pour tout autre (F7). Au chargement, une sonde de rendu du modèle de conversation (`prompt-layout.mts::toolsAfterSystem`) dit si les outils viennent après le texte système ; ligne `[chat] … contexte après les outils : oui|non`, et champ `toolsAfterSystem` de chaque tour du fichier du banc. Avec `'after-tools'` ET la sonde à oui, le contexte devient un élément utilisateur `[CONTEXTE DU PROJET]` juste après l'élément système (un élément système adjacent serait fusionné par le wrapper Jinja et repasserait avant les outils). Banc : `--touch-memory n` ajoute une ligne au `memory.md` du projet avant A·n. Sur stories260K (`--scenarios A --lever outputCap=64 --touch-memory 3`, CUDA, sonde à oui), mesuré : A·3 relit 7 356 jetons avant (réutilisés 17) contre 428 après (réutilisés 6 966), lecture 197 → 22 ms ; A·1/A·2 identiques (7 021 / 140) ; A·4 141 → 127 ; le prompt grandit de 21 jetons (en-tête et élément utilisateur) ; les quatre tours répondent. Décision au 27B en S2 (`--touch-memory 3`, sonde du 27B à lire dans le fichier : non ⇒ le levier ne peut pas s'appliquer à ce modèle).
- Banc : un Ctrl+C arrête la session en cours par le parent (message IPC au processus enfant, qui arrête le tour par le worker, décharge le modèle et écrit le fichier partiel) ; un second Ctrl+C tue l'enfant ; un enfant dont le canal se ferme s'arrête seul. L'installation du pack CUDA est bornée (`--install-timeout`, 10 min par défaut). `bench:compare` signale aussi une version de node-llama-cpp différente.
- **Définitions des outils (tâche 6)** : levier `slimToolDefinitions` (livré `false` : textes et schémas d'aujourd'hui). Activé, il remplace les descriptions par les textes allégés de `core/tool-texts-slim.mts` et retire le bruit des schémas (`compactSchema` : `$schema`, `title`, `examples`, `$comment`, `required` vide). Aucun outil n'est retiré, et chaque contrat d'arguments est égal à celui figé à 377d873 (`tests/fixtures/tool-contracts.v1.json`). Mesures `bench:tools` (tokeniseur seul, vocabOnly), toutes « mesuré » :

  | Définitions des outils | avant (levier off) | après (levier on) |
  |---|---|---|
  | caractères (JSON `toolSchemas`) | 12 394 | 11 313 (−8,7 %) |
  | caractères de descriptions | 4 114 | 3 084 (−25 %) |
  | jetons stories260K | 6 144 | 5 356 (−12,8 %) |
  | jetons 27B (Qwen3.8-27B IQ3_M) | 3 737 | 3 450 (−287, −7,7 %) |
  | internet_search (car.) | 679 | 590 |
  | analyze_project_and_init (car.) | 624 | 448 |
  | run_command (car.) | 604 | 444 |
  | grep_codebase (car.) | 515 | 492 |
  | save_memory (car.) | 471 | 393 |

  Gardé provisoirement (ruling F4). Décision en S2 : A·1 en jetons évalués, et qualité B, au 27B. Avant = un worktree à 377d873, après = HEAD levier on.
- **« Longueur maximale de la réflexion » (tâche 9)** : réglage utilisateur dans Réglages › Matériel (`max_thought_tokens`, « Sans limite (défaut) », 512, 1k, 2k, 4k, 8k), pas un levier mesuré. Sans limite, aucun `budgets` n'est envoyé : la requête est celle d'aujourd'hui (ruling F5 ; node-llama-cpp 3.21.1 plafonne à 75 % du contexte un `thoughtTokens` absent d'un `budgets` présent, et ne limite rien sans `budgets`). Le levier de banc `thoughtTokens` prime sur le réglage. Banc : `--setting clé=valeur` (enregistré par `save-global-settings` dans chaque dossier de données ; `local_context` et `active_local_model` refusés). Vérifié sur stories260K (sonde sur `LlamaChat.generateResponse` dans le worker, `--scenarios C --lever outputCap=32`) : avec `--setting max_thought_tokens=512`, chaque génération reçoit `budgets: { thoughtTokens: 512 }` ; sans, aucune clé `budgets`. Mesure au 27B (pensées par réponse avec 512) : en S2, avec l'utilisateur.

## Bilan du lot — vitesse du LLM local (2026-10-25 → 2026-11-09)

**Le gain.** Une conversation ne relit plus tout son prompt au deuxième message. Trois leviers sont livrés, onze groupes sont retirés faute de gain mesuré, tous au banc sur le 27B.

**Validité des mesures.** S2 et S3 ont tourné sur `hotdogs/Qwen3.8-27B-abliterated-MTP-GGUF` IQ3_M (`D:\Models`, 12 768 331 360 octets, SHA-256 vérifié), de même famille et de même taille, car le fichier de S1 a disparu et son dépôt est restreint. **Ce tableau ne se compare pas à S1.** Chaque décision se fait contre son propre « avant ». Machine partagée : Minecraft de développement noté par le banc dans 4 passages de S2 et pendant `27b-final` de S3, pas au contrôle de `27b-off`. Bruit mesuré à réglages identiques : A·1 de 1,31 à 2,16 tok/s, lecture de 19 à 73 s. Les jetons et les couches GPU sont fiables ; les temps seuls sous 10 % ne prouvent rien.

**Tableau final (S3, mesuré, 2026-11-09)**, même build 124ae39 et même séance, plafonds `outputCap` 1024 et `thoughtTokens` 512, contexte 32 768, CUDA, 25/66 couches, sans échec (`20261109-204039-27b-off.json`, `20261109-205459-27b-final.json`, `npm run bench:compare`) :

| Mesure | 3 leviers éteints | livré | |
|---|---|---|---|
| Lecture du message 2 (A·2) | 4 143 jetons, 21,7 s | **69 jetons, 3,3 s** | −98 % jetons, −85 % temps |
| A·3 | 125 jetons, 3,5 s | 50 jetons, 3,0 s | |
| Message froid (A·1, C) | 4 076 / 4 080 jetons | 3 789 / 3 793 jetons | −7 % |
| Durée totale A·1 à A·4 | 370,1 s | 334,5 s | −9,6 %, sous le seuil de 10 % |
| tok/s (médiane A·1–A·4) | 1,56 | 1,28 | voir ci-dessous |
| Chargement à froid (C-froid) | 18,9 s | 25,5 s | aucun levier gardé n'y touche |
| Chargement à chaud (C-chaud) | 16,9 s | 17,6 s | |
| B : outil appelé et sentinelle citée | oui | oui | |
| Points de sauvegarde (max.) | 941 Mo | 1 098 Mo | sous le plafond de 1,5 Gio |

Le débit plus bas de `27b-final` n'est pas expliqué : aucun levier gardé n'agit sur la génération, S2 mesurait l'inverse (A·1 à A·3 de 1,69 à 2,07 tok/s avec le point en fin de prompt), l'écart reste dans le bruit mesuré, et un Minecraft de développement tournait pendant cette moitié. Non tranché : il faudrait une séance sur machine calme.

**Décisions, levier par levier (S2, mesuré, `.superpowers/bench/20261109-*-s2-*.json`).** Règle : pour les jetons, toute baisse ; pour les temps, au moins 10 % sur la médiane visée, dans le même sens sur chaque message.

| Objectif | Levier | Mesure | Décision |
|---|---|---|---|
| Relecture | `promptCheckpoint` + plafond 1,5 Gio | A·2 4 143 → 67 jetons, 24,0 → 2,2 s ; A·3 125 → 58 | **gardé** f0005de |
| Relecture | `checkpointInterval` 1024 | A·2 4 143, inchangé | retiré 0250972 |
| Relecture | `contextPlacement` | A·3 après mémoire modifiée : inchangé (sonde du modèle : non) | retiré |
| Relecture | `keepThought` | jetons inchangés (sonde du modèle : non) | retiré |
| Outils | `slimToolDefinitions` | 3 737 → 3 450 jetons, A·1 4 076 → 3 789, qualité B intacte | **gardé** f0005de |
| Chargement | `engineAtBoot` | C 19,1 / 18,2 → 21,7 / 23,0 s | retiré |
| Chargement | `numericLimitLoad` | C 40,7 / 21,3 s, pas de gain | retiré |
| Chargement | `overlapLoad` (MCP lent) | préparation + chargement 17,4 / 17,7 → 17,5 / 19,5 s | retiré |
| Écriture | `batchSize` 1024, 2048 | lecture ≈ 20 → 15,3 / 14,0 s mais couches 25 → 22 → 19 et tour plus long | retiré |
| Écriture | `threads` 6, 10 | 1,70 / 2,12 tok/s, dans le bruit | retiré |
| Écriture | `kvCacheType` Q8_0 | sans plantage sur A, B, C ; 27 couches, RSS −0,7 Gio, pas de gain de vitesse, réponses changées | retiré |
| Écriture | `inputLookup` | 0 prédiction utilisée, 1,24 tok/s, RSS +2 Gio, texte changé | retiré |
| Arrière-plan | `indexDuringTurns=pause` | indexation 36,9 → 221,9 s, pas de gain prouvé | retiré |
| Arrière-plan | `embedThreads` 2 | indexation 36,9 → 50,7 s, pas de gain prouvé | retiré |
| Arrière-plan | index par fichier (sans levier) | 400 fichiers inchangés : 36,9 s → 0,43 s | **gardé** ab0afdc |
| Arrière-plan | `mcpKeepAlive` (serveur factice à 1,5 s) | préparation A·2, A·3 : 1,7 / 1,8 → 0,0 s | **gardé** f0005de |
| Réglage | `max_thought_tokens` | sans limite par défaut ; passe propre au 27B | **gardé** 6dfbff5 |

**Vérifié (2026-11-09).** Suite complète 1136/1136 à 124ae39 (1157 − 27 tests de leviers retirés + 6 ajoutés, 3 à la pose et 3 aux relectures) ; tsc cœur 4 erreurs anciennes, interface 0 ; build de l'interface. Fenêtres, une fois chacune, PASS : `test:hardware`, `test:settings-tabs`, `test:mcp`. Les captures ont disparu avec leurs dossiers temporaires : non regardées. Paquet `package:win` et `test:package` PASS, `app.asar` contient `perf-levers`, `reuse`, `builtin-tools`, `tool-texts-slim`, ni `bench/` ni `tests/`. Relecture finale de tout le lot (87eaa75..8d6cdac) : 0 critique, 0 important, 5 mineurs dont 2 corrigés à 124ae39.

**Non prouvé.** La règle de replacement `rereadWeighting` (livrée éteinte, les scénarios ne la déclenchent pas) ; une machine sans NVIDIA ; un point de sauvegarde en fin de prompt sur une longue conversation (150 Mio à 4 100 jetons : s'il grossissait au-delà de la moitié du plafond, il serait évincé et on retrouverait la relecture complète) ; la limite de réflexion au 27B (90 jetons produits, jamais 512 : prouvée par ses tests seuls) ; les modèles SWA ou récurrents qui prennent aussi cette voie.

**Différé, mineur.** Figures mêlées quand deux dossiers utilisent un même modèle en même temps ; une exception dans `checkpointPromptEnd` ferait échouer le tour (aucun déclencheur trouvé) ; un serveur MCP gardé d'un projet retiré vit jusqu'à 10 min ; un serveur global occupé par un long appel peut faire expirer la découverte d'un autre dossier ; retrait de confiance pendant une découverte, un démarrage en trop ; un `codebase.json` corrompu ne se reconstruit pas (antérieur au lot).

**Choix sur les ambiguïtés de la spécification.** Les leviers gardés restent des leviers, à la valeur gagnante, pour pouvoir mesurer éteint contre allumé ; la réflexion reste sans limite par défaut (décision de l'utilisateur) ; le retrait d'un levier se fait à la main (F14).

**À surveiller.** Prédiction multi-jetons : à intégrer quand node-llama-cpp l'exposera. Le fichier 27B de S1 comme celui de S2/S3 ont des poids MTP (`architecture.mtpWeights` true, mesuré).

**Pour l'utilisateur.** La bibliothèque de l'app pointe encore vers l'ancien chemin `Downloads` : réimporter le modèle depuis `D:\Models\`. Un dossier vide `I:\models` reste à supprimer.

## À faire — lots suivants (demandes de l'utilisateur, 2026-10-17)

1. **Modèles 100 % locaux** — LIVRÉ (2026-10-18, voir « Bilan du lot — modèles 100 % locaux ») : `test:model` PASS à sa relance ; `test:gitstatus` PASS à son troisième et dernier lancement, après la relecture du témoin git quand l'index est prêt (97783e4). (conception `docs/superpowers/specs/2026-10-17-local-only-models-design.md`) : la sélection du modèle ne propose plus que les fichiers `.gguf` locaux ; clés des fournisseurs en ligne effacées ; modèle d'embeddings livré dans l'app. **Aucun outil ni réglage retiré** (outils web, jeton Hugging Face, images… restent).
2. **Vision + débordement VRAM → RAM/CPU** :
   - vision : les modèles `.gguf` de vision (modèle + projecteur `mmproj`) décrivent les captures envoyées, via `llama-mtmd-cli` de llama.cpp livré dans l'app (node-llama-cpp 3.x n'accepte pas d'image ; la v4, qui l'apportera, n'est pas publiée au 2026-10-17 — issue withcatai/node-llama-cpp#88) ; le modèle de discussion est déchargé pendant l'appel pour ne pas doubler la mémoire ;
   - débordement : **LIVRÉ le 2026-10-21, voir « Bilan du lot — matériel et débordement »** ; demandé depuis longtemps par l'utilisateur et **jamais porté** depuis Python (`estimate_gpu_layers` dans `utils/utils.py`, étiquette `python-final`, servait à LM Studio / llama.cpp serveur) ; le moteur `.gguf` actuel s'en remet au réglage par défaut de node-llama-cpp, **non vérifié** : mesurer un modèle plus gros que la VRAM, reprendre une répartition explicite si nécessaire, afficher couches GPU / CPU.
3. **Audit des outils** (demandé le 2026-10-17, après le lot 1) : « tout doit être conservé, voire ajouté s'il en manque » — comparer les outils de l'agent à ceux de l'ancienne app Python (`python-final`) et à ce qu'on attend d'un agent de code, proposer ceux qui manquent.
4. **Diagnostic des tours** — LIVRÉ (2026-10-24, voir « Bilan du lot — diagnostic des tours »). Statut et chronomètre en direct, réflexion séparée, stop qui coupe, journal des tours, dossiers de données visibles.
5. **Vitesse du LLM local** — LIVRÉ (2026-11-09, voir « Bilan du lot — vitesse du LLM local »).
6. **Catalogue Hugging Face (projet 2)** — LIVRÉ (2026-12-04, voir « Bilan du lot — catalogue Hugging Face »).
7. **Suite** : le projet 3 (perception), puis l'audit des outils ; décision à venir sur la publication du pack CUDA.

## Bilan du lot — catalogue Hugging Face (2026-11-09 → 2026-12-04)

Conception `docs/superpowers/specs/2026-11-09-huggingface-catalogue-design.md`, plan `docs/superpowers/plans/2026-11-09-huggingface-catalogue.md`.

**Ce que l'utilisateur obtient.** Sur un clic (« Trouver un modèle pour ma machine »), un modèle recommandé avec une note sur 5 estimée et une phrase simple, une liste avec recherche et tri, les versions de chaque dépôt, un téléchargement repris après coupure et vérifié (SHA-256) avant de prendre son nom, un dossier de modèles réglable, un modèle par défaut et un choix par projet. L'avancement d'un téléchargement se voit à côté du bouton du modèle. Hugging Face ne sert qu'à trouver et télécharger des `.gguf`.

**Ajouté en cours de route** (défauts trouvés par les revues, anciens ou introduits par le lot) : un envoi ou une compaction est refusé pendant qu'un autre projet utilise un autre modèle ; un envoi refusé garde le texte et les pièces jointes ; en revenant sur un dossier, la page retrouve son tour en cours et sa demande de permission ; un second envoi dans le même dossier est refusé (il écrasait l'historique) ; le déplacement des données réécrit les chemins enregistrés, décharge le moteur, attend la fin du catalogue, n'a plus la limite IPC de 30 s, et n'est accepté qu'une fois avant redémarrage.

**Vérifications.** Suite complète au commit 85e2e8f (dernier correctif 87cdb70 inclus) : 1324/1324 ; `package:win` et `test:package` réussis ; les deux threads du catalogue s'exécutent depuis `app.asar` avec l'exécutable empaqueté. Tests de fenêtre au commit 7f3f594, une fois chacun : `catalogue`, `localmodel`, `hardware`, `settings-tabs`, `settings-folder`, `permission`, `chat`, `stop` réussis ; `model` a affiché PASS puis son lanceur est sorti en échec (cause d'après la relecture : l'arrêt du worker par `terminate()` pendant un travail natif ; corrigé dans les tests). Les trois tests modifiés ensuite (`model`, `catalogue`, `settings-tabs`) ont été relancés avec l'accord de l'utilisateur, une fois chacun, au commit 94390a3 : PASS et sortie 0 pour les trois.

**Non vérifié.** Aucun essai sur le vrai réseau avec un vrai téléchargement : les tests utilisent un faux Hugging Face local. La note, la recommandation et le temps des vérifications d'appel d'outils en conditions réelles restent à voir.

**Choix faits sans l'utilisateur** (détail et coût d'une erreur dans le registre du lot) : catalogue chargé au clic et non à l'ouverture du dialogue ; modèle à syntaxe d'outils générique classé « inconnu » ; « Installer et essayer » pour un support inconnu, installation sans activation pour un modèle sans outils ; pas de conversation entre un déplacement des données et le redémarrage.

**Laissé pour un lot suivant.** Reprise : une erreur de lecture au démarrage condamne les téléchargements jusqu'au redémarrage ; après un redémarrage, « Réessayer » réinstalle sans activer. Deux dépôts qui publient le même nom de fichier ne peuvent pas être installés ensemble. Réglages, imports et choix de projet faits entre un déplacement des données et le redémarrage partent dans l'ancien dossier. Une demande de permission en attente dans un autre dossier ne se signale pas. La liste complète est dans la revue finale.

## Bilan — restes du catalogue et défauts de la couche d'outils (2026-12-04)

**Catalogue, corrigé** (7375cc3, b1b9660, d2af3ca, d09bd75, c76f97a ; relecture : b7d2d30, d02200a, e9c5c56, 916097b) : reprise des téléchargements après une erreur de lecture ; « Réessayer » après redémarrage active si on l'avait demandé ; plus d'écriture dans l'ancien dossier après un déplacement des données ; déplacement refusé pendant une installation CUDA ou un ajout de connaissances ; demande de permission d'un autre dossier signalée dans la barre latérale ; barres de défilement au thème ; réglage de thème refusé annulé et dit.

**Outils, corrigé** (29e3a91, b589ea2, 5a9ca19, 7627ef1, 0ed9dc0) : une borne supérieure à 1000 dans un schéma faisait échouer le tour entier (grammaire llama.cpp ; reproduit au niveau de la grammaire) ; `0` donné pour un entier facultatif à minimum 1 est ignoré ; `edit_file` garde le BOM, traite les fichiers CRLF et refuse les correspondances ambiguës.

**Vérifications.** Suite complète 1356/1356 et `renderer:build` à 0ed9dc0 (commits suivants : documentation seule). Tests de fenêtre, une fois chacun : `catalogue`, `localmodel`, `sidebar`, `permission`, `datadir`, `theme` — PASS. `package:win` non relancé après ces correctifs.

**Restes.** Annulation d'un thème : course possible quand deux enregistrements finissent différemment. `activate_folder` et l'estimation peuvent encore écrire pendant un déplacement long. Mineurs de la relecture catalogue (m-2 à m-5) et outils (M-2 à M-6). Audit des 34 outils : tous présents ; D5 (schémas MCP `anyOf`/objet libre) et D6 (détection de boucle plus faible) non corrigés ; les propositions de nouveaux outils attendent ta décision.

## Bilan du lot — perception, lot 1 : les images (2026-12-04 → 2026-12-05)

Conception `docs/superpowers/specs/2026-12-04-perception-images-design.md`, plan `docs/superpowers/plans/2026-12-04-perception-images.md`.

**Ce que l'utilisateur obtient.** Réglages › Perception : installation de llama.cpp b12988 (`llama-server`) sur un clic, cinq modèles de vision classés par puissance avec taille et mémoire estimées, interrupteur global et choix par projet. Une image jointe est analysée avant la réponse ; le modèle de discussion peut aussi appeler l'outil `voir`. Le rapport est gardé dans la conversation, présenté comme indicatif et comme donnée (jamais une instruction), et réutilisé à la régénération. Sur une carte trop petite pour les deux, le modèle de discussion est déchargé puis rechargé.

**Vérifications.** Suite complète 1588/1588 et `renderer:build` à 494ce26. Tests de fenêtre, une fois chacun à 494ce26 : `preload`, `attach`, `settings`, `settings-tabs`, `sidebar` PASS ; `perception` a expiré sans sortie (son `main()` n'était jamais appelé sous Electron), corrigé puis relancé une fois avec l'accord de l'utilisateur : PASS. `package:win` et `test:package` réussis ; `image-convert.cjs` et les modules de perception sont dans `app.asar`. Constat antérieur au lot : le paquet embarque aussi des restes d'une compilation locale de llama.cpp du 2026-10-27 (`node-llama-cpp/llama/localBuilds` et `llama.cpp/`), à exclure avant toute publication.

**Essai réel** (RTX 4060 8 Go, Vulkan, 265 s ; pilote sans fenêtre qui lance le vrai worker ; programme et modèles servis en local depuis des fichiers déjà présents) — tous les contrôles passés : installation, téléchargements vérifiés dont une reprise après coupure, régime `exclusive`, `voir` appelé par le modèle de discussion (Qwen3.5 4B), régénération sans nouveau serveur, Stop pendant le chargement (193 ms) sans processus restant, écoute sur 127.0.0.1 seulement, `-np 1` et `--no-webui` acceptés, pas d'interface web, clé absente de la ligne de commande et des sorties, `/health` public mais `/v1/models` refusé sans clé (401), aucun `llama-server` ni enregistrement après la fermeture.

| Mesuré (une fois) | Qwen3.5 4B (léger) | Gemma 4 E4B (moyen) |
|---|---|---|
| Chargement du serveur | 9,5 s (6,1 s la 2e fois) | 26,4 s |
| Analyse d'une image | 6,1 s (3,0 s via `voir`) | 7,3 s |
| Rechargement du modèle de discussion | 12,9 s (15,0 s) | 9,7 s |
| Mémoire carte, écart au repos (carte entière, relevé 1 s) | ≈ 4,7 Gio (estimé 4,3) | ≈ 5,3 Gio (estimé 6,0) |

**Qualité constatée.** Sur la capture d'essai qui porte un bouton « Rechercher » dupliqué, aucun des deux modèles ne l'a signalé en regardant l'image entière. Le rapport reste indicatif ; pistes dans `tasks/plus-tard.txt`.

**Non vérifié.** Téléchargement réel depuis GitHub et Hugging Face (remplacés par un serveur local) ; parcours à la main dans l'application de développement ; captures `a-original` et `c-ligne-decalee` dans l'application ; modèles « fort » et « très fort » ; conflit de port.

**Écarts de méthode.** `tests/quit.test.mts` (charge un modèle) lancé deux fois sans le verrou par un implémenteur ; l'agent de la vague finale a utilisé `git stash` sur des fichiers isolés (modifications de l'utilisateur vérifiées intactes, pile vide).

**Choix faits sans l'utilisateur** (et coût d'une erreur). Pas de relecture du plan avant exécution (des commits à annuler). Travail commencé seulement après la fin de la suite en cours. Règle R1 : rien dans un tour ne prend le verrou partagé du moteur pendant que la perception en tient l'exclusivité (sinon tour bloqué). Modèle de perception enregistré mais inconnu lu comme « aucun » (quelques lignes). Fichiers de perception décrits dans le LISEZMOI. 4e paramètre `analyzeAll(…, reused?)` (signature). Export d'un résultat `voir` : citation neutralisée au lieu du contenu brut (quelques lignes). Un enregistrement par `llama-server` dans `perception/servers/` au lieu du `server.json` unique du plan (un correctif). Image convertie en PNG si elle tient, sinon JPEG 0,92 sur fond blanc (grandes photos légèrement dégradées). Taille affichée « environ 37 Mio » au lieu de « 36,8 Mo » (une chaîne). Paramètres facultatifs ajoutés à `modelCard` et `removePerceptionModel`. Revue finale et correctifs placés avant les lancements lourds (un échec tardif coûte un correctif). Vague finale étendue aux chemins utilisateur retirés du rapport enregistré et au coût de relecture visible après un rechargement. Signature Opus conservée sur un commit (attribution). Essai réel fait par un pilote sans fenêtre avec des fichiers servis en local au lieu d'un essai à la main avec téléchargements réels (ces deux points restent à vérifier).

**Laissé pour plus tard.** Voir `tasks/plus-tard.txt`, point 6. Autres mineurs relevés par les revues : appels concurrents sur une même session non protégés ; `voir` en attente de permission garde le moteur et bloque les générations d'un autre dossier ; décodage et hachage de toutes les images à chaque `voir` ; pas de plafond en pixels à la conversion WebP ; export Markdown qui laisse les URL nues cliquables et les caractères invisibles dans les noms ; un outil `voir` étranger peut forger un rapport quand la perception n'est pas prête.

## Bilan — défauts D5 et D6 de l'audit des outils (2026-12-05)

**D5, schémas d'outils MCP et plugins.** La grammaire de node-llama-cpp forçait `null` ou `{}` sur `anyOf`, une valeur sans `type`, un objet sans `properties` ou certaines listes de types : le modèle ne pouvait pas remplir ces paramètres. `core/grammar-shape.mts` réécrit ces formes avant la grammaire ; l'outil garde son schéma et le serveur valide toujours. Les outils intégrés ne sont pas touchés (testé).

**D6, boucles du modèle.** Le 4e appel identique d'affilée reste refusé ; le 3e, une alternance A-B-A-B et chaque 4e modification d'affilée d'un même fichier ajoutent un avertissement au résultat (`core/loop-watch.mts`), sans bloquer.

**Vérifications.** Suite complète 1592/1592 sous le verrou partagé (02:46 → 03:02) ; `tsc` cœur à son niveau de base (4 erreurs) ; relecture en trois passes, dernier défaut (référence « nullable » écrite avec une liste de types) corrigé avec un test vu échouer puis passer. Aucun essai avec un vrai modèle ni un vrai serveur MCP.

**Choix faits sans l'utilisateur** (et coût d'une erreur). « Rattrapage » des appels d'outil écrits en texte non repris de la version Python, pour la sécurité (une fonction à ajouter). Alternance et modifications répétées : avertissement au lieu d'un blocage (un seuil à changer). Dernier correctif d'une ligne validé par son test et la suite, sans quatrième passe de relecture.

**Limites.** Voir `tasks/plus-tard.txt`, point 7.

## Bilan — restes de compilation retirés de l'installeur (2026-12-05)

Le paquet embarquait `node-llama-cpp/llama/llama.cpp` (sources) et `llama/localBuilds` (sortie CMake d'une compilation locale du 2026-10-27, dont un journal avec des chemins du profil). Les deux sont exclus dans `build.files`, et `test:package` vérifie leur absence. Installeur : 232 Mio → 204 Mio (`du`). `package:win` puis `test:package` réussis une fois sous le verrou (03:26 → 03:28) ; 51/51 sur les tests légers qui lisent la configuration ; aucun fichier livré ne contient le chemin du profil ni celui du dépôt (recherche dans `release/win-unpacked`). Rien publié.

## Bilan — défauts du catalogue Hugging Face et enregistrement des réglages (2026-12-05)

**Corrigés.** Annuler puis relancer aussitôt un téléchargement ; fichier apparu sous le nom final non remplacé (lien physique, partiel gardé) ; `project-models.json` illisible : les envois passent avec le modèle par défaut et un avis, le fichier reste intact ; HTTP 429 dit comme une limite de requêtes ; liste de versions coupée à 20 pages annoncée ; fermeture qui annule les requêtes du catalogue (19,99 s mesurées avant, dans le test). Relecture : rien de grave ; un mineur corrigé (un `.part` impossible à supprimer faisait échouer une installation déjà publiée).

**Trouvé par la suite complète.** `EPERM` en remplaçant `config.json` pendant un tour qui le lit (1619/1620). Reproduit par un test (cible en lecture seule), corrigé : `JsonStore` réessaie le renommage (`core/rename-retry.mts`, partagé avec le pack CUDA).

**Vérifications.** `renderer:build` puis suite complète 1621/1621 sous le verrou (04:28 → 04:44) ; `tsc` cœur à sa base (4 erreurs), renderer 0. Non vérifié : aucun test de fenêtre ni rendu regardé pour les écrans du catalogue et du modèle ; vrai réseau jamais essayé ; volume sans liens physiques simulé seulement.

**Choix faits sans l'utilisateur** (et coût d'une erreur). Un `project-models.json` valide mais qui n'est pas un objet est désormais « illisible » au lieu d'être écrasé (quelques lignes). Dernier correctif (renommage réessayé) validé par son test et la suite, sans relecture séparée.

**Limites.** Voir `tasks/plus-tard.txt`, point 4.

## Bilan — messages du moteur enfin affichés (2026-12-06)

**Branché** (restes des lots du week-end) : avis d'un tour (`notice` : contexte persistant non chargé, conversation non enregistrée), gardés après la fin du tour ; arrêt du moteur (`backend-stopped`), bandeau jusqu'à « Fermer » ; jeton Hugging Face refusé, au-dessus de la liste et des versions du catalogue ; état de perception illisible dit à l'utilisateur au lieu d'un silence ; raison d'une conversion WebP refusée gardée dans le rapport de l'image.

**Vérifications.** `renderer:build` puis suite complète 1750/1750 sous le verrou (02:29 → 02:43) ; `tsc` cœur à sa base (4 erreurs), renderer 0. **Non vérifié** : aucun de ces bandeaux vu dans une vraie fenêtre ; `onBackendStoppedEvent` non ajouté au test de fenêtre du preload.

**Ordre voulu par l'utilisateur (2026-12-06)** : finir d'abord ce qui reste de la vision et de la perception ; la relecture des lots n'est pas prioritaire.

**Restent** : lots B, C et D du week-end sans relecture ; mineurs de la relecture du lot A ; règle du 401 Hugging Face (jeton refusé ou dépôt introuvable) à revérifier dans le code.

## Lot — `voir` sur une zone d'image (2026-12-06)

Conception : `docs/superpowers/specs/2026-12-06-voir-zone-design.md` (approche A approuvée). Paramètre `zone` de `voir`, découpage dans la fenêtre isolée de conversion, zone nommée dans le rapport, indice pour les grandes images PNG.

**Essai réel (2026-12-06, 03:59–04:02, une fois, sous le verrou)** : vraie fenêtre Chromium, 18 découpes réussies sur 18 (9 zones, PNG et JPEG, dimensions attendues ; la première en 7,8 s, les suivantes sous 0,2 s ; délai de l'app : 15 s). Puis `PerceptionSession` et `llama-server` b12988 réels, capture au bouton dupliqué, vue entière, `centre` et `haut-droite`, une réponse par cas :
- question générale (« un défaut d'affichage ? ») : le doublon n'est signalé par aucun modèle, quelle que soit la zone ; sur `haut-droite`, Qwen prend le texte coupé par le bord de la découpe pour un défaut possible, et Gemma voit une barre grise qui recouvrirait le contenu (la barre de défilement) ;
- question précise (« quels boutons à droite du champ ? ») : sur l'image entière et `centre`, les deux modèles lisent deux boutons « Rechercher » sans le dire anormal ; sur `haut-droite`, Qwen lit « echercher » et le dit tronqué (la bonne réponse), Gemma lit « recherche » dans sa transcription puis répond à côté.

**Prompt de perception renforcé (2026-12-06)** : réponse d'abord, parcours de toute l'image, texte recopié sans correction ni fusion, liste des défauts à vérifier un par un, et note de découpe (`ZONE_NOTE`) quand `voir` donne une zone ; la description de `voir` conseille une question précise. Comparaison réelle ancien/nouveau, 7 cas × 2 modèles, une réponse par cas (`.superpowers/runs/zone-reel/cmp-*`) : la note de découpe supprime les fausses alertes dues aux bords chez les deux modèles, et Qwen lit « echercher » tronqué sur la zone avec la question précise (avant : manqué) ; le message d'erreur est recopié exactement avant comme après ; Gemma répond en 2 s au lieu de 17 s. Pas de gain sur la question vague (ligne décalée et bouton en trop toujours manqués) ; deux reculs possibles, peut-être du bruit : Gemma plus terse et à côté sur la zone avec la question précise, Qwen passe de trois éléments à deux sur l'image entière. Essai d'isolation (même jour, `abl-*`, nouveau prompt répété deux fois) : la note seule ne suffit pas (ancien prompt + note : les deux modèles signalent encore du texte tronqué ou des éléments coupés sur les bords) ; avec le nouveau prompt, les deux modèles ne signalent plus de défaut sur la zone, deux fois sur deux, et Qwen lit « echercher » tronqué deux fois sur deux. Reculs reproduits deux fois : Qwen compte deux boutons au lieu de trois sur l'image entière, et Gemma, sur la zone, répond avec les trois icônes du haut à droite au lieu des boutons de recherche. Décision : garder le nouveau prompt (le cas visé est la zone), reculs notés.

**Modèle fort essayé (2026-12-06, 06:27–06:35, une fois, sous le verrou)** : Gemma 4 12B QAT téléchargé (6 975 879 296 et 175 115 616 octets, SHA-256 conformes au catalogue, `D:\Models\essai-perception\gemma-4-12B`), mêmes 7 cas, ancien et nouveau prompt, une réponse par cas. Avec le nouveau prompt, c'est le premier modèle à voir le bouton en double sur la capture entière avec la question vague (« le bouton Rechercher est partiellement masqué par un autre élément identique ») et sur la zone ; avec l'ancien, il invente un texte masqué. Message d'erreur recopié exactement avec les deux. Manqué par les deux prompts : la ligne décalée. Sur la zone avec la question précise sur les boutons, il lit « Rechercher » et « Note » et ne voit « echercher » qu'en doute. Lent : 20 à 50 s par image sur 8 Go de mémoire graphique (les deux autres : 2 à 17 s). Catalogue mis à jour (essayé, forces, faiblesses) ; suite complète non relancée, six fichiers de tests liés lancés. Restent à essayer : Gemma 4 26B-A4B (15,4 Go) et Qwen3.6 27B (17,7 Go), accord explicite à demander avant de les télécharger.

**Deux très gros modèles essayés (2026-12-06, accord de l'utilisateur, 07:05–07:14, une fois, sous le verrou)** : téléchargés (tailles et SHA-256 conformes), nouveau prompt seulement, quatre cas, une réponse par cas. Gemma 4 26B-A4B : voit le bouton en double sur la capture entière et sur la zone ; rate la ligne décalée et signale un texte coupé qui n'existe pas ; message d'erreur exact ; 46 à 58 s par image. Qwen3.6 27B : décrit précisément le bouton en double (deux boutons « Rechercher » superposés, l'un décalé) sur la capture entière, mais en 112 s, tout près du délai de réponse de l'app (120 s) : les trois images suivantes ont dépassé ce délai et le programme a été arrêté, donc ligne décalée, zone et message d'erreur non essayés pour ce modèle. Sur cette machine (8 Go de mémoire graphique), le 27B est inutilisable en pratique sans relever le délai. Catalogue mis à jour (tous les modèles « essayés »). Non fait : relever le délai de réponse selon le modèle ; mesurer le 27B avec un délai plus long. Suite complète : 1757 sur 1757. **Non vérifié** : si le modèle de discussion pense de lui-même à demander une zone ; la zone n'est pas affichée dans les rapports de l'interface. Scripts : `.superpowers/runs/zone-reel/` et `run-zone-reel.ps1`.

## Après tout ce qui était prévu — idées des notes de préparation (ajouté le 2026-12-06)

**Quand.** Seulement après le programme déjà prévu : suite de la perception (audio puis vidéo), audit des outils, décision sur le pack CUDA, restes des lots du week-end et de l'ajout de Claude, points de `tasks/plus-tard.txt`.

**Source.** Notes d'une sous-session (P-001 à P-012, 2026-12-04 et 05) dans `tasks/preparation/`, locales et hors du dépôt (public). Statut « brouillon » ; les décisions « retenue / écartée » qu'elles rapportent sont celles de l'utilisateur. Leurs constats datent d'avant les lots du week-end et n'ont pas été revérifiés : **recouper chaque idée avec le code avant de la planifier** (certaines peuvent être déjà faites). La règle « aucun fournisseur externe » citée par P-011 et P-012 a depuis une exception demandée le 2026-12-06 : Claude avec la clé API de l'utilisateur.

Chaque ligne est un lot à concevoir (conception, plan, validation), dans cet ordre proposé. Les numéros sont ceux des idées.

- [x] A. Petites corrections peu coûteuses : 2 (libérer le modèle même si l'arrêt échoue), 42 (clés de réglages obsolètes), 41 (date de la dernière purge, vérifier qu'elle tourne), 33 (rotation des journaux), 29 (note périmée). — P-002, P-005, P-010 **Fait le 2026-12-07** : 42, 41, 33 avec P-010 (`f17459d`) ; 2 corrigé (`63c2784`, test qui échoue sur l'ancien code) ; 29 : le retrait des fournisseurs `ollama`/`lmstudio`/`llamacpp` est vérifié dans le code.
- [ ] B. Robustesse : 3, 9 (relance du moteur, « prêt » après une génération de test), 16, 10, 25 (gardes et processus), 17 (replis silencieux), 39, 38 (sauvegardes de configuration, journal des mises à jour), 40 (classement des données). — P-004, P-010
- [ ] C. Sécurité, avant d'ouvrir l'agent à de nouveaux outils : 1, 11, 13, 14, 15, 23, 27. Détail dans la note locale P-003.
- [ ] D. Moteur LLM : 4 (décharger à l'inactivité), 5 et 24 (contrôle de l'en-tête GGUF), 6 (cache du prompt système), 7 et 28 (mémoire GPU mesurée ou nommée « estimée »), 8 (fichiers avec SHA-256 seulement). — P-002
- [ ] E. Suivi, tests, architecture : 18 (reprise après crash, application packagée), 26 (rapport de tests : réussi, échoué, ignoré, non lancé), 20, 29, 21 (découper le worker). — P-005, P-006
- [ ] F. Mémoire et contexte partagé : 48 (`OPENAGENT.md` global + projet), 51 (import en lecture seule des conversations Claude Code), 53 (mémoire commune dans les deux sens), 47 (conflits repérés par empreinte, jamais « le plus récent gagne »), 32 (mémoire qui survit au déplacement d'un projet), 55 (copie avant purge, règle de purge à vérifier d'abord). — P-010, P-011
- [ ] G. Compatibilité avec les extensions de Claude : 45 (skills `SKILL.md`), 46 (synchronisation sélective au lancement), 56 (onglet « Synchronisation », un interrupteur par catégorie), 49 et 50 (hooks importés désactivés, serveurs MCP confirmés un par un ; avec le lot C). — P-011
- [ ] H. Fonctionnalités : 36 et 37 (compétences et leur journal), 35 (crochets d'événements, après C), 43 (annulation des modifications de fichiers, plafonnée), 34 (tableau de performance local), 44 (cache des statuts MCP). — P-010
- [ ] I. Moteurs d'inférence (modèles locaux toujours en `.gguf`) : 59 (banc intégré, prompt et génération séparés), puis 57 (évaluer ik_llama.cpp sur mesure), puis 58 (page de choix du moteur). — P-012

**Écartées par l'utilisateur** : 12 (taille maximale par fichier), 19 (signature de l'installeur ; à revoir avant toute diffusion publique), 30, 31, 52, 54, 60. **L'idée 22** (vision) est le projet 3, déjà suivi plus haut.

**Questions à trancher le moment venu** : `~/.openagent` reste-t-il le dossier de données actif ? Commencer le contexte partagé par la mémoire commune ou par l'import des conversations ? Skills lus depuis `~/.claude` ou copiés ?

## Demande du 2026-12-06 — fournisseurs cloud, ordre de repli, puis P-010 et P-011

Décision de l'utilisateur (hors règle « .gguf local seulement » : exceptions voulues, avec **ses propres clés**, saisies par lui seul) :
- **Fournisseurs** : Claude (déjà là), **OpenRouter** (modèles choisis par identifiant, ceux en `:free` inclus) et **Google AI Studio** (Gemini). Les identifiants de modèles sont enregistrés par l'utilisateur.
- **Aide dans l'app** : expliquer « en vif », dans Réglages, comment créer chaque clé API (étapes, lien du site du fournisseur, rappel que les données quittent la machine).
- **Ordre de repli** : liste ordonnée choisie par l'utilisateur, le modèle local choisi toujours en dernier (exemple : Claude, Google AI Studio, OpenRouter, modèle local). Quand un fournisseur refuse faute de quota (429 ou équivalent), l'app passe au suivant sans interrompre la conversation. **Ordre global et ordre par projet.**
- **OPENAGENT.md global** : FAIT (commit « a global OPENAGENT.md… », lu avant celui du projet, dans le dossier de données).
- **Build** : préparer l'app construite (renderer + paquet, jamais `release-win.cjs` sans `--dry-run`) pour le cas où le quota « vrille » — à faire après les fournisseurs.
- **Ensuite** : P-010 (`tasks/preparation/P-010-claude-vs-openagent-dossiers.md`) puis P-011 (`P-011-compatibilite-plugins-et-synchronisation-claude.md`), à implémenter après cadrage.

À cadrer avant de coder (brainstorming) : un seul client « compatible OpenAI » (adresse, clé, modèles) pour OpenRouter ; l'API Gemini pour Google ; ce qui compte comme « quota épuisé » ; que faire des outils si le modèle suivant ne les gère pas ; ne jamais écrire une clé dans un journal ni dans le dépôt.
Ordre actuel : le lot audio (tâches 3 à 9 de `docs/superpowers/plans/2026-12-06-perception-audio.md`) reste en cours ; l'utilisateur dira s'il passe devant.

### État réel au 2026-12-06 (soir) — à lire avant la liste ci-dessus, qui date du début de la demande
**FAIT, commité et poussé** (la liste « prévu » plus haut est en partie périmée) :
- Fournisseurs cloud : Claude, OpenRouter, Google AI Studio (`core/provider-chain.mts`, `core/openai-compatible-provider.mts`), ordre de repli **global et par projet** (modèle local en dernier), bouton « Tester les modèles ». Sélecteur du chat : modèles installés seulement + bascule cloud et ordre ; onglet Réglages › Modèles.
- OPENAGENT.md global (limite 20 000 caractères) ; `OPENAGENT.md` + `CLAUDE.md` à la racine du dépôt ; dossiers supplémentaires par projet et « accès étendu » (bypass) avec dossiers d'exception.
- Outils : `run_background` / `read_background` / `stop_background`, `ask_questions` (questions à choix) ; file d'attente de messages avec « Envoyer maintenant » ; bouton de retour en bas du chat.
- Indexation : plafonds (60 morceaux par fichier, 8 000 entrées), sauvegarde toutes les 30 s et à l'arrêt, thread dédié (moitié des cœurs), option « Indexation sur la carte graphique » (DirectML, Réglages › Matériel).
**RESTE** : lot audio (tâches 3 à 9), lot vidéo, P-010 puis P-011, build complet « au cas où » (seul le renderer est construit ; jamais `release-win.cjs` sans `--dry-run`), pack CUDA (décision), aide « comment créer une clé API » dans Réglages (à vérifier), quatre tests de fenêtre qui visent d'anciens boutons du catalogue dans le chat.
**Décision de l'utilisateur (2026-12-06) : pas de version Mac ni Linux, Windows seulement.**

### Bilan du lot audio, tâches 3 à 9 (2026-12-07)
**FAIT, commité et poussé** : découpage aux silences et WAV (3) ; catalogue, réglages, source de rapport (4) ; session d'écoute (5) ; outil `listen_to_audio`, pièces jointes son/vidéo, rapport automatique avant la réponse (6) ; micro 🎙️ avec permissions limitées au micro, op `transcribe-mic`, choix du périphérique dans Réglages › Perception (7) ; Réglages › Perception : FFmpeg, modèle d'écoute global et par projet (8) ; suite complète puis corrections (9).
**Essai réel** (Gemma 4 E4B, vidéo de 371 s, 19 tranches, ~32 s) : trois défauts corrigés (prompt recopié, répétitions, message « sans audio »). **Micro : validé par l'utilisateur** (« marche parfaitement »).
**Corrigé après essai de l'utilisateur** : l'installation de FFmpeg échouait (« altéré ou incomplet ») car la limite de 225 fichiers comptait aussi les dossiers de l'archive (239 entrées) ; correction commitée, **clic « Installer » non revérifié dans l'app**.
**Non vérifié** : le clic « Installer FFmpeg » après correction ; aucun test de fenêtre pour MicButton ni la carte FFmpeg ; un fichier tronqué n'est pas signalé comme incomplet ; la tranche `[04:15]` de la vidéo reste mal transcrite (modèle) ; suite complète non relancée après les dernières corrections.
**Reste** : lot vidéo (extraction d'images), P-010 puis P-011, build « au cas où », pack CUDA (décision), quatre tests de fenêtre.

### Bilan du lot vidéo (2026-12-07)
**FAIT, commité et poussé (9ef9273)** : module `core/video-frames.mts` (images JPEG d'une vidéo par FFmpeg, arguments fixes, chemin après `-i`, borné en taille et en temps) et outil `look_at_video` (`file`, `question`, `at`, `frames`) : quelques images réparties sur la vidéo, chacune décrite par le modèle de perception des images, rapport horodaté. Même garde de chemin que `listen_to_audio`, 4 regards par tour si la perception remplace le modèle de chat. Branché dans le worker avec la session d'images. Le son reste à `listen_to_audio`.
**Vérifié** : 9 tests (faux FFmpeg, vrais fichiers) + 79 tests voisins verts ; vrai FFmpeg n9.1 sur une vidéo de test de 6 s : 4 vrais JPEG, instant après la fin refusé avec un message clair.
**Non vérifié** : aucun essai avec un vrai modèle de perception sur une vraie vidéo ; pas de rapport automatique des images à l'envoi d'une vidéo (la vidéo jointe est transcrite pour le son seulement, le modèle appelle `look_at_video` pour les images) ; pas de test de fenêtre.
**A tester par l'utilisateur** : joindre un mp4 avec image et son, demander « que montre cette vidéo ? » ; FFmpeg doit être installé et un modèle de perception choisi.

### Mise à jour (2026-12-07, fin de session)
**Pack CUDA : décision RÉGLÉE, rien à décider.** La release GitHub v0.2.0 contient le pack (openagent-cuda-pack-3.21.1-win-x64.part1, 561616523 octets, identique au manifeste) et l'adresse répond 200. Empreinte non recontrôlée par téléchargement. Un changement de version de node-llama-cpp demandera de republier un pack (release-win.cjs, dry-run d'abord).
**Fait depuis** : lecteur vidéo dans la bulle, send_file sans limite de taille, sauvegarde de la conversation pendant le tour, P-010 (lots 1 à 5, idée 35 laissée de côté), find_skill. **P-011 sauté pour l'instant.** Build « au cas où » sauté.
**Abandonné (décision utilisateur)** : les quatre tests de fenêtre, l'app fonctionne déjà. **Reste** : tests utilisateur (Installer FFmpeg, undo_edit, use_skill/find_skill, sauvegarde pendant tour).


### Documents de préparation, P-001 et P-004 (2026-12-07)
**Lot A (P-001/P-002) FAIT** : idée 2 (modèle libéré même si context.dispose échoue, test qui échoue sur l'ancien code), idées 42/41/33 faites avec P-010, idée 29 sans objet (plus de fournisseur ollama/lmstudio/llamacpp).
**Lot B (P-004)** : idée 16 faite (garde de processus, logs/process-errors.jsonl) ; idée 25, 39, 38, 40 déjà faites ; idée 3 faite (relance du worker avec backoff 1/5/15/60/60 s, 5 tentatives par session) ; idée 17 faite en ciblé (lectures de réglages et choix du modèle de projet journalisés par [repli], pas les 62) ; idées 9 et 10 sautées sur décision utilisateur.
**Lot C (P-003, sécurité) FAIT le 2026-12-07** : idée 14 (`OPENAGENT_HF_ENDPOINT` ignoré par l'app packagée, `6e37283`, test qui prouve que le faux serveur n'est jamais atteint) ; idée 15 (`open-export` n'ouvre que les exports écrits par le worker dans la session, `be41749`) ; idée 1 (jeton Hugging Face chiffré par `safeStorage` dans `hf-token.bin`, migré hors de `config.json`, ajouté par main à chaque requête, `568432b`) ; idée 13 : l'en-tête CSP s'applique bien en `file://` (mesuré dans Electron : en-tête vu, script en ligne bloqué), pas de meta nécessaire ; idée 27 : déjà faite (`isSensitiveFile`, refus par les outils de fichiers) ; idées 11 et 23 : documentées seulement, avertissement dans Réglages › Permissions quand « Auto » est choisi (le plancher et le disjoncteur sont sautés sur décision utilisateur). Limite connue : `run_command` peut toujours lire un fichier secret.
**Non vérifié** : aucune des relances en vrai crash d'app ; suite complète non relancée ; la migration du jeton et `open-export` n'ont pas été essayés dans la vraie app.


### Lot D (P-002) : fait
- Idées 2, 4, 5, 24 : faites (libération en finally, libération à l inactivité, en-tête GGUF).
- Idée 6 : déjà implémentée (levier promptCheckpoint, livré false, mesuré dans les notes du banc) ; pas de nouveau code, la décision reste celle du banc 27B.
- Idée 7 : ligne [placement] VRAM après chargement (variation de la carte entière, autres programmes compris). Journal seulement, aucune correction de marge.
- Idée 8 : déjà faite (hashed exposé, variante sans SHA-256 non installable ni choisie) ; test ajouté.
- Idée 28 : déjà faite (tout est marqué estimé dans l interface).


## Bilan — lot E de P-005, architecture et suivi (2026-12-07)
- Idée 29 : faite avec le lot A (e5cf1bf).
- Idée 21 : un seul domaine extrait, comme décidé (2f34e60) : les 3 opérations de la base de connaissances sont dans core/knowledge-ops.mts. Noms d'opérations inchangés ; le refus d'un déplacement pendant un ajout est conservé (knowledge.busy). 40 tests voisins verts. Les 78 autres opérations restent dans worker.mjs (2724 lignes).
- Idée 20 : 	ests/todo-commits.test.mts exige qu'un « Bilan » daté du 2026-12-07 ou après cite au moins un commit existant dans git. Les anciens bilans ne sont pas contrôlés.
**Non vérifié** : suite complète non relancée ; pas d'essai dans la vraie app.
