# P-013 — Descriptions d'outils selon la langue de l'utilisateur

Date : 2026-12-06 · Statut : brouillon (à relire)

## Objectif

Quand l'app sera bilingue (fr/en), les **descriptions** des outils envoyées au modèle suivent la langue choisie.
Les **noms** d'outils et les **clés de paramètres** ne changent jamais (identifiants que le modèle doit appeler tels quels).
Ce lot prépare la structure, sans ajouter l'anglais.

## État observé (code lu le 2026-12-06)

- `tool-kit.mts` : chaque outil a `name` + `description`. `agent.mts` (~l.91) construit la liste `{ name, description, parameters }` envoyée aux providers.
- `builtin-tools.mts` : `builtInTools(folder, dataHome, ignored, slim)` applique `slimToolDefinitions` si le levier `slimToolDefinitions` est actif (livré à `true`).
- `tool-texts-slim.mts` : table `SLIM_TOOL_TEXTS` (description + description par paramètre, `null` = supprimée), `REPLACED` (hash du texte du module remplacé), `replacesCurrent`, `UNSLIMMED_TOOLS`.
- `tests/tool-contracts.test.mts` (l.74, l.79) : vérifie que chaque texte allégé remplace bien le texte actuel du module.
- Les outils MCP (`mcp-client.mts` ~l.650) portent la description de leur serveur ; seul le texte de secours « Outil MCP … » est à nous.
- Les résultats d'outils (erreurs, rapports de perception) sont aussi en français : **hors de ce lot**, mais même besoin ensuite.

## Conception

1. **Type de langue** : `type ToolLang = 'fr' | 'en'`, défaut `'fr'`. Un réglage `toolTextLanguage` (`'auto' | 'fr' | 'en'`) dans `settings.mts`, `auto` = langue de l'interface. Découplé de la langue de l'interface : un petit modèle peut mieux répondre à des descriptions anglaises (hypothèse, non mesurée).
2. **Tables par langue** : `TOOL_TEXTS: Record<ToolLang, Record<string, SlimTexts>>`, deux niveaux de détail :
   - complet : texte du module (le français reste dans les modules, source de vérité `fr`) ;
   - allégé : `SLIM_TOOL_TEXTS` devient `SLIM_TOOL_TEXTS.fr`, puis `.en` plus tard.
   Fichier `tool-texts-en.mts` créé quand l'anglais arrive, pas avant.
3. **Point d'application unique** : une fonction `localizeToolDefinitions(tools, lang, slim)` appelée dans `builtInTools` (à la place de l'appel direct à `slimToolDefinitions`). Elle remplace uniquement `description` et les `description` des paramètres. Outil ou texte absent de la table : texte français du module (repli sûr).
4. **Garde-fou de dérive** : `REPLACED` reste indexé par clé `tool` / `tool.param` et couvre le texte français du module. Une traduction n'a pas de hash propre : elle est liée à la clé, donc elle devient « périmée » quand le texte français change.
5. **Outils MCP** : descriptions du serveur inchangées ; seul le texte de secours est traduit.

## Étapes (tests d'abord, sur du réel)

1. Test : `localizeToolDefinitions(tools, 'fr', true)` donne exactement le résultat actuel de `slimToolDefinitions` (non-régression octet pour octet des schémas).
2. Test : une langue sans table (`en` vide) retombe sur le français ; noms, `required`, types, limites inchangés dans tous les cas.
3. Refactor : `slimToolDefinitions` → fonction paramétrée par table et langue ; `SLIM_TOOL_TEXTS` → `SLIM_TOOL_TEXTS.fr`. Mettre à jour `bench/tool-tokens.mts` et `local-provider.mts` (`toGgufFunctions`), qui appellent le slim.
4. Réglage `toolTextLanguage` + passage de la langue jusqu'à `builtInTools` (worker, `settings.mts`).
5. Étendre `tool-contracts.test.mts` : boucle sur chaque langue présente ; pour chacune, mêmes clés de paramètres, aucune description vide, tous les outils couverts ou listés en `UNSLIMMED_TOOLS`.
6. Vérifier : `tool-contracts`, `worker-tools`, `perf-levers`, `bench-metrics`, `tsc` (core). Compter les tokens avec `bench/tool-tokens.mts` : le résultat `fr` ne doit pas bouger (3450 tokens au dernier relevé du 2026-11-09).

## Points ouverts

- Faut-il une table anglaise « complète » en plus de l'« allégée » ? Probablement non : l'allégé suffit, vu que le levier est livré actif.
- Où vit le réglage d'interface (langue de l'UI) quand elle existera ? À cadrer avec le chantier i18n.
- Les messages d'erreur et rapports d'outils seront un chantier suivant (même mécanisme, table de messages par langue).

## Risques

- Une traduction qui dérive du texte français sans que rien ne casse : couvert par l'étape 5.
- Changer le texte d'un outil change le comportement des petits modèles : mesurer avant de livrer l'anglais.
