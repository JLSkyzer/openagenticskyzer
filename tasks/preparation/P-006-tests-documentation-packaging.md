# P-006 — Tests, documentation et packaging

- **Date** : 2026-12-04
- **Statut** : fait le 2026-12-08 — idée 26 : `window-tests-registered.test.mts` vérifie que chaque test de fenêtre a son lanceur et son entrée `npm run test:*` ; idée 18 : la CSP (`renderer-loading.test.mts`) et la mort du worker (`main-worker-death.test.mts`) étaient déjà couvertes ; README Node 24 correct (seul `@types/node` est en 26).
- **Question posée** : quels points de tests, de documentation et de packaging doivent être revus ?
- **Périmètre** : `electron/tests/`, `electron/package.json`, `electron/scripts/`, `README.md`, `docs/superpowers/specs/`.

## Réponse courte

`npm test` lance 138 suites `*.test.mts`, mais les tests de fenêtre (environ 80 scripts `*.cjs`) n'y sont pas. Aucun test ne couvre la reprise après crash du worker ni la CSP en build packagé. L'installeur n'est pas signé (idée 19 écartée). La documentation d'architecture est absente et le README est en retard sur Node.js. Les idées retenues sont 18 (tests de crash et de CSP) et 26 (rapport de tests honnête).

## Faits

- **Suite principale** : `npm test` lance `tests/all.mts`, qui importe les 138 `*.test.mts` (lu par l'agent, par lecture de `package.json` et des imports).
- **Tests de fenêtre** : environ 80 scripts `*.cjs` et `run-*.cjs` ne sont pas dans `npm test` et ouvrent de vraies fenêtres (lu par l'agent).
- **Couverture** : aucun import direct depuis `tests/` pour `core/path-guard.mts` et `core/git-safety.mts`, deux gardes de sécurité (lu par l'agent, couverture indirecte non vérifiée).
- **Installeur** : `electron/package.json:159-161`, cible NSIS sans configuration de signature (lu par l'agent). `README.md:9` le reconnaît.
- **Publication** : `scripts/release-win.cjs:154`, `gh release upload … --clobber`, jamais exécuté (`tasks/todo.md:3539`, lu par l'agent).
- **Mise à jour** : `updater.cjs:118`, installation à la fermeture sans confirmation (lu par l'agent).
- **Version de Node** : `README.md:29` demande Node.js 24, `package.json:68` vise `@types/node ^26.5` (lu par l'agent).
- **Documentation d'architecture** : aucun document à jour ne décrit les modules de `electron/` ; `docs/superpowers/specs/` contient 15 fichiers, dont une spec roadmap de 269 Ko et une note de 452 octets (lu par l'agent).
- **Racine** : `ollama meilleur modèle.txt`, `superpowers.lnk`, `app_launcher.*` sont hors périmètre mais à classer ou retirer (lu par l'agent).
- **Chez Strata** (pour comparaison) : `tools/check` distingue réussi, échoué, ignoré et « non exécuté » (`tools/check:17-19`, lu par l'agent). Voir P-008.

## Idées retenues

| N° | Idée | Détail |
|---|---|---|
| 18 | Tester la reprise après crash et la CSP packagée | deux cas ajoutés à la suite automatique |
| 26 | Rapport de tests honnête | un test de fenêtre non lancé doit apparaître comme « non lancé », pas comme absent |

## Écartée

- **Idée 19 (signature de l'installeur)** : écartée par l'utilisateur. C'est en tension avec le choix « public » : à revoir avant toute diffusion publique, avec un coût à chiffrer.

## Options et compromis

- **Idée 18** : les tests de fenêtre sont lents et dépendent du bureau ; les ajouter à `npm test` peut le rendre instable. Une suite séparée est plus sûre.
- **Idée 26** : un rapport à trois états est plus honnête, mais demande de réécrire le lanceur de tests.

## Recommandation

Commencer par 26 (rapport honnête) pour que les tests manquants se voient. Puis 18.

## Non vérifié

- Le nombre exact de scripts de fenêtre et de suites (rapports d'agents).
- Le contenu réel de la spec roadmap de 269 Ko.

## Questions restant à trancher

- Les tests de fenêtre doivent-ils entrer dans `npm test`, ou rester une suite séparée ?
- La signature de l'installeur (19) doit-elle être revue avant la première diffusion publique ?
