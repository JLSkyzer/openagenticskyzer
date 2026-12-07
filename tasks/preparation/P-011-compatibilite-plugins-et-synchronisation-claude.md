# P-011 — Compatibilité avec le système de plugins de Claude, et synchronisation avec `~/.claude`

- **Date** : 2026-12-04
- **Statut** : fait (skills, notes, conversations, MCP et crochets importés ; plugins repris par P-014)
- **Question posée** : peut-on rendre le système de plugins de Claude compatible avec openagent ; synchroniser `~/.claude` vers openagent à chaque lancement ; et partager les conversations entre Claude Desktop et openagent dans les deux sens ? Sinon, quoi de possible à la place ?
- **Périmètre** : lecture seule de `~/.claude`, de `%APPDATA%\Claude` et de la documentation publique. Aucun fichier modifié.

## Réponse courte

- **Plugins** : **en partie**. Les skills (format ouvert `SKILL.md`) et les serveurs MCP (`.mcp.json`) sont portables. Les hooks, les commandes et les agents sont propres à Claude Code et ne peuvent pas être exécutés tels quels.
- **Synchronisation à chaque lancement, dans un seul sens** : **faisable**, à condition de ne copier que des sous-ensembles (les plugins pèsent 437 Mo) et de ne pas utiliser « le plus récent gagne » comme règle de conflit, qui perd des modifications en silence.
- **Conversations Claude Code** (sessions du Bureau incluses) : **import en lecture seule faisable** ; **écriture bidirectionnelle déconseillée**, car le format des transcripts est interne et change entre versions.
- **Conversations claude.ai** (chat web et Bureau hors Code) : **pas de source locale ni d'API trouvée** ; seul un export manuel officiel (ZIP) est possible.
- **Contexte partagé** : réaliste sous une autre forme. Une **mémoire commune** en fichiers markdown (synchronisée dans les deux sens avec une règle de conflit sûre) et un **import des conversations** dans l'index de recherche d'openagent. openagent ne peut pas *continuer* une conversation Claude : elle n'a pas de modèle Claude, et la règle produit interdit les fournisseurs externes.

## Faits vérifiés

### Plugins et skills

- **Structure d'un plugin** : manifeste `.claude-plugin/plugin.json` ; `skills/`, `commands/`, `hooks/` à la racine du plugin ; hooks dans `hooks/hooks.json` ; serveurs MCP dans `.mcp.json` (source : [documentation officielle des plugins](https://code.claude.com/docs/en/plugins-reference), consultée 2026-12-04, recherche web, non relue en entier).
- **Marketplace** : catalogue `.claude-plugin/marketplace.json` (même source).
- **Skills** : un dossier par skill, avec `SKILL.md` (frontmatter YAML puis Markdown) ; format maintenu comme standard ouvert sous licence Apache 2.0 ([spécification Agent Skills](https://agentskills.io/specification), consultée 2026-12-04 ; la table des champs n'a pas pu être lue en entier).
- **Chez nous** : `~/.claude/skills/animation-quality-gate/SKILL.md` a un frontmatter `name`, `description`, `when_to_use`, `allowed-tools` (vérifié par lecture des clés). Le champ `allowed-tools` cite des noms d'outils propres à Claude (ex. `mcp__blender__…`), à faire correspondre aux outils d'openagent.
- **Plugins installés** : `~/.claude/plugins/` contient `installed_plugins.json`, `known_marketplaces.json`, `marketplaces/` (plusieurs dépôts avec `.claude-plugin/`), `cache/`, `data/`, `store/`, `synced/` ; environ 437 Mo et 24 678 fichiers (vérifié, P-010).
- **Hooks** : `settings.json` déclare `PreToolUse`, `PostToolUse`, `SessionStart` (vérifié par clés, P-010). Les hooks exécutent des commandes : ils relèvent des idées 11 et 35.

### Conversations

- **Transcripts Claude Code** : `~/.claude/projects/<projet>/<session>.jsonl`, 3 409 fichiers dans 46 projets (vérifié). Chaque ligne est un objet JSON ; clés de la première ligne : `sessionId`, `type`, `bridgeSessionId`, `lastSequenceNum`, `ownerAccountUuid`, `ownerOrganizationUuid` (vérifié par clés seulement).
- **Format interne** : la documentation le signale comme interne et susceptible de changer entre versions ([documentation des sessions](https://code.claude.com/docs/en/sessions), consultée 2026-12-04 ; source de recherche web).
- **Sessions du Bureau (onglet Code)** : `%APPDATA%\Claude\claude-code-sessions\` contient 20 fichiers JSON de métadonnées, avec `sessionId`, `cliSessionId`, `cwd`, `title`, `model`, `completedTurns`, `createdAt`, `lastActivityAt`, `isArchived` (vérifié par clés). Le `cliSessionId` relie la métadonnée au transcript du dossier `projects/`.
- **Purge** : une source secondaire évoque une purge après 30 jours, réglable par `cleanupPeriodDays` (non vérifié dans la documentation officielle ; à confirmer avant de s'y fier).
- **claude.ai (chat web et Bureau hors Code)** : export manuel depuis Paramètres > Confidentialité, lien par courriel, valable 24 h selon une version de la page d'aide ([aide officielle : export des données](https://support.claude.com/en/articles/9450526-exporting-your-claude-data), consultée 2026-12-04). Aucune API d'accès à l'historique n'a été trouvée (recherche sans résultat, non exhaustive). Il n'existe pas de copie locale.

### Openagenticai (appli)

- **Dossier de données** : `~/.openagent` par défaut (`electron/core/data-home.cjs:50`, vérifié).
- **Mémoire de projet** : `OPENAGENT.md`, lu par `core/context.mts` (vérifié, P-010).
- **Règle produit** : modèles `.gguf` locaux uniquement, aucun fournisseur externe (vérifié dans les consignes de cette session).

## Faisabilité par morceau

| Élément | Faisable ? | Conditions |
|---|---|---|
| Skills (`SKILL.md`) | **Oui** | copie ou lecture ; faire correspondre `allowed-tools` aux outils d'openagent ; ignorer les champs inconnus |
| Serveurs MCP (`.mcp.json`) | **Oui, avec confirmation** | déjà un client MCP chez nous ; chaque serveur validé par l'utilisateur |
| Hooks de plugins | **Non tels quels** | ils appellent des événements Claude et exécutent des commandes ; activation explicite seulement |
| Commandes et agents de plugins | **Partiellement** | propres à Claude Code ; à traduire ou ignorer |
| Installation depuis le marketplace | **Non** | hors périmètre ; lire seulement les dossiers déjà installés |
| `CLAUDE.md` global | **Partiellement** | contient des consignes de workflow Claude Code (agents, verrous Minecraft) : à importer comme mémoire optionnelle, pas comme instructions système |
| `memory/` des projets | **Oui** | markdown avec frontmatter ; synchronisation bidirectionnelle possible avec une règle de conflit |
| Transcripts Claude Code | **Oui, en lecture seule** | copie datée, indexée ; format interne à surveiller |
| Écriture dans les transcripts (pour que `claude --resume` reprenne une conversation openagent) | **Déconseillé** | format non documenté, risque de corrompre les sessions Claude |
| Conversations claude.ai | **Import manuel seulement** | export officiel ZIP ; pas d'automatisme |
| Continuer une conversation Claude dans openagent | **Non** | pas de modèle Claude ; règle produit |

## Synchronisation au lancement : pourquoi pas « le plus récent gagne »

- **Perte silencieuse** : si les deux côtés ont été modifiés, la règle écrase la version la plus ancienne sans rien signaler.
- **Date peu fiable** : une copie, une restauration ou un `git checkout` change la date de modification sans changer le contenu.
- **Alternative recommandée** : conserver, pour chaque fichier synchronisé, le **hash de la dernière version synchronisée**. Si un seul côté a changé, il se met à jour ; si les deux ont changé, c'est un **conflit affiché**, avec les deux versions conservées. La règle « le plus récent » peut rester le choix par défaut dans le seul cas où un côté est seul à avoir changé.
- **Coût au lancement** : un manifeste (taille et date) suffit pour repérer les fichiers à rehacher ; on ne rehache que ceux qui ont bougé.

## Idées proposées (numérotation à la suite de P-010)

| N° | Idée | Constat appuyant l'idée |
|---|---|---|
| 45 | Importer les skills `SKILL.md` de `~/.claude/skills` et des plugins, en lecture seule, avec une copie suivie par manifeste | format ouvert, skills déjà présents |
| 46 | Synchronisation au lancement, sélective (skills, `.mcp.json`, `memory/`, `CLAUDE.md` en option), jamais tout le dossier | `plugins/` 437 Mo, `file-history/` 172 Mo |
| 47 | Règle de conflit par hash de synchronisation, et non « le plus récent gagne » | risque de perte silencieuse, dates peu fiables |
| 48 | Importer le `CLAUDE.md` global comme mémoire optionnelle, pas comme instructions système | consignes propres à Claude Code |
| 49 | Hooks de plugins importés désactivés, activation explicite | les hooks exécutent des commandes (idées 11 et 35) |
| 50 | Serveurs MCP des plugins importés après confirmation de chaque serveur | `.mcp.json` portable, sécurité (idée 11) |
| 51 | Importer en lecture seule les conversations Claude Code (transcripts et métadonnées du Bureau), indexées pour la recherche | 3 409 transcripts, 20 sessions de Bureau |
| 52 | Écriture dans les transcripts Claude pour reprendre une conversation openagent dans Claude : **non retenue** ; remplacée par un export Markdown | format interne non documenté |
| 53 | Mémoire commune en markdown, synchronisée dans les deux sens avec la règle de 47 | `memory/` dans 24 projets |
| 54 | Import manuel de l'export officiel claude.ai (ZIP), sans automatisme | aucune source locale ni API trouvée |
| 55 | Sauvegarder les transcripts avant toute purge Claude, une fois la règle de purge confirmée | purge possible (à vérifier) |

## Décisions utilisateur (2026-12-04)

- **Retenues (9)** : 45 (import des skills SKILL.md), 46 (synchronisation sélective au lancement), 47 (conflit par hash), 48 (OPENAGENT.md à deux niveaux, voir ci-dessous), 49 (hooks désactivés à l'import), 50 (serveurs MCP après confirmation), 51 (import en lecture seule des conversations Claude Code), 53 (mémoire commune bidirectionnelle), 55 (copie des transcripts avant purge, une fois la règle vérifiée).
- **Écartées (2)** : 52 (écriture dans les transcripts Claude) et 54 (import manuel de l'export claude.ai).
- **Idée 48, précisée** : le modèle retenu est **global + projet**. Un `~/.openagent/OPENAGENT.md` s'applique à tous les projets ; un `OPENAGENT.md` dans chaque dossier de projet le complète, et le plus proche l'emporte. Aujourd'hui, `electron/core/context.mts:22-27` ne lit qu'un fichier de projet (OPENAGENT.md, puis CLAUDE.md en repli), sans fichier global. Claude fonctionne de la même façon : `~/.claude/CLAUDE.md` pour le global, `./CLAUDE.md` ou `./.claude/CLAUDE.md` pour le projet, ces derniers chargés en remontant l'arborescence ([documentation mémoire de Claude Code](https://code.claude.com/docs/en/memory), consultée 2026-12-04, recherche web). Les sources secondaires divergent sur la priorité entre fichiers locaux et fichiers de projet : à vérifier avant de figer la règle.

## Avancement (2026-12-07)

- **Lot 1 fait : idées 45, 46, 47 pour les skills.** Copie de `~/.claude/skills` vers `<données>/skills/` (copiés, pas lus à la volée), au lancement si `sync_claude_skills` est activé (désactivé par défaut) ou à la demande depuis Réglages › Général › Synchronisation, avec « Voir ce qui sera copié ». Règle de conflit par empreinte (`skills-sync.json`) : un seul côté modifié se met à jour, les deux côtés modifiés sont un conflit laissé tel quel, rien n'est supprimé, `~/.claude` n'est jamais écrit.
- **Lot 2 fait (2026-12-07) : idées 46, 48, 49, 50, 51, 53, 55.**
  - **48** : déjà en place avant ce lot (`context.mts` lit `<données>/OPENAGENT.md` puis celui du projet). Le `CLAUDE.md` global de Claude est copié dans `claude-import/` comme **note à lire**, jamais comme instructions.
  - **46 et 53** : `CLAUDE.md` et les notes `memory/` des projets de Claude sont copiés (réglages `sync_claude_md`, `sync_claude_memory`, désactivés par défaut), même règle de conflit par empreinte que les skills. **La mémoire n'est pas bidirectionnelle** : openagent ne réécrit rien dans `~/.claude`, par prudence (format non garanti par Claude). C'est un écart volontaire avec l'idée 53 telle que décidée.
  - **49 et 50** : lecture seule. Un serveur MCP de `~/.claude.json` s'ajoute un par un, par son nom, après confirmation (commande affichée, valeurs secrètes jamais copiées). Un crochet n'est jamais activé : seul un extrait `hooks.json` est affiché, pour les crochets `PreToolUse` sans filtre d'outil ; les autres événements et les noms d'outils de Claude ne sont pas transposés.
  - **51 et 55** : copie des conversations dans `claude-transcripts/` au démarrage si `backup_claude_transcripts` est actif (fichiers de plus de 100 Mo listés mais non copiés ; mesuré ici : 1 254 conversations, environ 9,8 Go, dont 19 de plus de 50 Mo). Liste en lecture seule (date, premier message), dans la copie si Claude a déjà purgé. La règle de purge (30 jours par défaut, `cleanupPeriodDays`) vient de sources tierces (rzailabs.com, github anthropics/claude-code#62476), consultées le 2026-12-07, pas de la documentation officielle. **Pas de recherche plein texte** dans ces conversations.
  - Reste : plugins de Claude (`~/.claude/plugins`, 7 installés ici) non importés ; `.mcp.json` de projet non copié ; pas de journal des copies.

## Idée 56 (ajoutée le 2026-12-04 ; **retenue**, interrupteurs par catégorie, pas par fichier)

- **Proposition** : un onglet « 🔄 Synchronisation » dans `SettingsDialog.tsx`, à côté des huit onglets existants (`electron/renderer-src/src/components/settings/`, vérifié). Un interrupteur par catégorie : skills, `.mcp.json`, mémoire (`memory/`), `CLAUDE.md`, transcripts Claude Code, hooks (désactivés et non modifiables ici, voir idée 49). Un bouton « voir ce qui sera copié » avant toute synchronisation, un journal des copies et la liste des conflits. Une case « synchroniser au lancement » permet de couper le mécanisme entièrement.
- **Lien** : précise l'idée 46 (liste choisie) et l'idée 47 (conflits visibles).
- **Point d'attention** : les hooks et les serveurs MCP ne doivent jamais s'activer par un simple interrupteur de synchronisation : leur activation reste une action séparée, avec confirmation (idées 49 et 50).

## Options et compromis

- **Idée 46 (sélection)** : copier moins, mais il faut tenir une liste à jour ; une liste trop étroite rate des skills.
- **Idée 47 (hash)** : plus de code qu'un « plus récent », mais aucune perte silencieuse.
- **Idée 51 (import des conversations)** : utile pour le contexte, mais les transcripts contiennent tout ce qui a été tapé ou collé, y compris des secrets ; l'import doit respecter les mêmes règles de rétention et de confidentialité que nos conversations.
- **Idée 53 (mémoire commune)** : c'est le seul vrai « contexte partagé » dans les deux sens ; elle suppose que les deux côtés acceptent le même format markdown.

## Recommandation

1. **Commencer par 51 et 53** : contexte partagé utile, sans écrire dans les données de Claude.
2. **Puis 45, 46, 47** : synchronisation de skills et de mémoire au lancement, avec règle de conflit sûre.
3. **Traiter 49 et 50 avec la sécurité** (idée 11), avant d'importer le moindre hook ou serveur.
4. **Ne pas faire 52** tant que Claude ne documente pas le format. Un export Markdown suffit pour transmettre une conversation.

## Non vérifié

- Le schéma exact du frontmatter Agent Skills (la table des champs n'a pas pu être lue en entier).
- La règle de purge (`cleanupPeriodDays`, 30 jours) : source secondaire.
- L'absence d'API d'accès à l'historique claude.ai : recherche sans résultat, non exhaustive ; une recherche sur la documentation développeur serait nécessaire.
- Les licences des plugins copiés (ECC, marketing, etc.) : à vérifier au cas par cas avant toute copie.
- Le comportement réel de `claude --resume` sur un transcript écrit de l'extérieur : non testé, et non recommandé.

## Sources

- [Plugins reference, Claude Code](https://code.claude.com/docs/en/plugins-reference) (consultée 2026-12-04, recherche web)
- [Sessions, Claude Code](https://code.claude.com/docs/en/sessions) (consultée 2026-12-04, recherche web)
- [Spécification Agent Skills](https://agentskills.io/specification) (consultée 2026-12-04, recherche web)
- [Exporter les données Claude, aide officielle](https://support.claude.com/en/articles/9450526-exporting-your-claude-data) (consultée 2026-12-04, recherche web)
- Observations locales : `~/.claude/` et `%APPDATA%\Claude\claude-code-sessions\` (lecture des clés seulement).

## Questions restant à trancher

- Le contexte partagé passe-t-il d'abord par la mémoire commune (53) ou par l'import des conversations (51) ?
- Les skills importés doivent-ils être lus à la volée depuis `~/.claude`, ou copiés dans le dossier d'openagent ?
