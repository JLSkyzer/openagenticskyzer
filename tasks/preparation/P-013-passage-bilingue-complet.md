# P-013 — Passage complet en mode bilingue (français / anglais)

Date : 2026-12-06 · Statut : brouillon (à relire)

## Objectif

Toute l’app existe en **français et en anglais**, au choix de l’utilisateur : l’interface, les menus et boîtes de dialogue,
les messages d’erreur, les rapports (perception, exports, journaux), les textes envoyés au modèle (instructions et
descriptions d’outils), les fichiers que l’app écrit pour l’utilisateur, l’installeur. Le français reste la langue par
défaut et la source de vérité tant que l’anglais n’est pas relu.

Ce qui ne change **jamais** : les noms d’outils, les clés de paramètres, les identifiants, les clés de réglages (le modèle
et le code les utilisent tels quels).

## État observé (code compté le 2026-12-06)

| Zone | Mesure | Remarque |
|---|---|---|
| Interface (`renderer-src/src`) | 66 fichiers avec accents, ~110 lignes de texte JSX | Aucune bibliothèque i18n, aucun fichier de textes |
| Cœur (`core/*.mts`) | 76 fichiers, ~650 lignes accentuées, ~150 `throw`/`error:` en français | Les messages sont écrits en dur |
| Processus principal et moteur | `main.cjs` 43 lignes, `worker.mjs` 87, `updater.cjs` 3, `preload.cjs` 2 | Menus, dialogues, notifications, bannières |
| Instructions du modèle | `core/system-prompt.mts`, `core/perception.mts` | Texte français envoyé au modèle |
| Descriptions d’outils | `tool-kit.mts`, `tool-texts-slim.mts` (table `SLIM_TOOL_TEXTS`, hash `REPLACED`) | Voir le lot 5 : c’est l’ancien contenu de cette note |
| Tests | 82 fichiers de tests sur 190 comparent un texte français | Contrainte forte : voir « Conception » 4 |
| Réglage de langue | aucun (`settings.mts` n’en a pas) | À créer |

## Conception

1. **Un petit module maison, sans bibliothèque** : `core/i18n/` avec `fr.mts` et `en.mts` (objets clé → texte, avec
   `{variable}` et pluriels simples), et `t(clé, variables?)`. Il est dans `core/` parce que l’interface importe déjà des
   modules de `core/` (voir `HardwareTab.tsx`) : **un seul jeu de catalogues pour le moteur et l’interface**.
2. **Réglage `language`** (`'auto' | 'fr' | 'en'`, global, défaut `auto` = langue du système, `fr` si inconnue). Un second
   réglage éventuel `modelLanguage` pour les textes envoyés au modèle (voir « Points à trancher »). Changer la langue
   s’applique tout de suite (interface) ; ce qui est déjà écrit (historique, journaux, rapports passés) ne se traduit pas.
3. **Langue courante unique par processus** : `setLanguage()` appelé au démarrage et à chaque changement de réglage
   (opération du worker, message vers le processus principal). `t()` lit cette valeur : le code qui lève une erreur écrit
   `throw new Error(t('index.gpu.indisponible'))` et n’a rien d’autre à savoir.
4. **Les tests restent en français par défaut** : la langue vaut `fr` dans tous les tests existants, donc leurs comparaisons
   de texte ne bougent pas (82 fichiers non touchés). On ajoute des tests en `en` seulement là où c’est utile.
5. **Garde-fous automatiques** (ajoutés en premier, ils guident tout le reste) :
   - parité : `fr` et `en` ont les mêmes clés et les mêmes `{variables}` ; une clé sans traduction est une erreur de test ;
   - **cliquet** : un test compte les littéraux accentués restants hors catalogues dans les dossiers déjà migrés et refuse
     qu’ils augmentent ; la valeur baisse lot après lot jusqu’à 0 ;
   - noms d’outils et clés de paramètres : le test existant `tool-contracts` continue de les figer.
6. **Dates, nombres, pluriels** : `Intl` avec la langue courante ; aucun « s » ajouté à la main.
7. **Sortie du modèle** : l’instruction « réponds dans la langue de l’utilisateur » remplace tout « réponds en français »
   écrit en dur ; l’app ne force pas la langue des réponses.
8. **Installeur** : NSIS multilingue (`multiLanguageInstaller`) pour fr et en, choix selon la langue du système.

## Lots (tests d’abord, sur du réel ; un commit par lot vérifié)

0. **Socle** : `core/i18n/` (`t`, `setLanguage`, catalogues vides), réglage `language`, tests de parité et cliquet,
   opération « langue » du worker, sélecteur dans Réglages › Général. Aucun texte migré : le comportement ne change pas.
1. **Interface**, par zone, une zone par commit : barre du haut et barre latérale, chat (messages, outils, questions,
   permissions), Réglages (un onglet à la fois), Matériel et modèles, onboarding, bannières, palette de commandes.
   Vérifier à l’écran que l’anglais, plus long, ne casse pas les mises en page.
2. **Processus principal** : menus, boîtes de dialogue, icône de zone de notification, notifications, mise à jour
   (`main.cjs`, `updater.cjs`, `preload.cjs`).
3. **Erreurs et messages du moteur** : `core/*.mts` et `worker.mjs`, module par module (~150 erreurs, ~650 lignes). Les
   erreurs montrées à l’utilisateur d’abord, puis les résultats d’outils lus par le modèle.
4. **Rapports et fichiers écrits** : rapports de perception, exports de conversation, `LISEZMOI.txt` du dossier de
   données, modèles d’`OPENAGENT.md`, journaux des tours (la langue du moment est consignée dans le fichier).
5. **Textes du modèle** : instructions système, instructions d’outils, puis descriptions d’outils (ancien contenu de
   cette note) :
   - `localizeToolDefinitions(tools, lang, slim)` à la place de `slimToolDefinitions`, appelée dans `builtInTools` ;
   - `SLIM_TOOL_TEXTS` devient `SLIM_TOOL_TEXTS.fr`, puis `.en` ; texte absent : repli sur le français du module ;
   - non-régression octet pour octet du résultat `fr` (3 450 tokens au relevé du 2026-11-09, `bench/tool-tokens.mts`) ;
   - outils MCP : descriptions du serveur inchangées, seul le texte de secours est traduit.
6. **Installeur et documentation** : NSIS en deux langues, `README` bilingue. Les documents internes (`tasks/`,
   `docs/`) restent en français.
7. **Fermeture** : cliquet à 0, relecture complète de l’anglais, passage de tout l’écran en `en` (capture à l’appui),
   suite de tests complète.

## Points à trancher

- **Langue des textes envoyés au modèle** : suivre la langue de l’interface, ou un réglage séparé ? Un petit modèle
  répond peut-être mieux à des instructions anglaises (hypothèse, non mesurée) : à mesurer avant de livrer l’anglais.
- **Qui relit l’anglais** : je traduis, l’utilisateur relit les écrans et les messages les plus visibles ?
- **Langue par défaut d’un nouvel utilisateur** : `auto` (langue du système) ou toujours français au départ ?
- Les **messages de commit** et les noms de fichiers générés restent en anglais / inchangés (non concernés).

## Risques

- **Volume** : environ 1 500 textes à traduire et à relire. Les lots 1 à 4 sont les plus lourds ; on avance zone par
  zone, jamais « tout d’un coup ».
- **Texte écrit en dur oublié** : couvert par le cliquet (lot 0), qui compte et empêche l’augmentation.
- **Comportement des petits modèles** : changer les descriptions d’outils ou les instructions change leurs réponses ;
  mesurer avant de livrer l’anglais (lot 5).
- **Interface plus longue en anglais** ou plus courte : vérification visuelle à chaque zone du lot 1.
- **Deux langues dans un même historique** : un utilisateur qui change de langue en cours de route voit d’anciens messages
  dans l’autre langue ; accepté, rien n’est retraduit.
