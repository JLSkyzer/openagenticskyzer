# P-014 — Compatibilité des plugins Claude (analyse de `~/.claude/plugins`)

Statut : brouillon. Date : 2026-12-07. Aucun code écrit.
Suite de P-011 (synchronisation avec Claude), qui a laissé de côté l'import des plugins.

## 1. Ce qui a été observé (lecture seule, 7 plugins installés)

| Plugin | Manifeste | Skills | Commandes | Agents | Crochets | MCP |
|---|---|---|---|---|---|---|
| frontend-design 1.1.1 | oui | oui | non | non | non | non |
| superpowers 7.0.2 | oui | oui | non | non | `SessionStart` | non |
| vercel | `.claude-plugin/` | oui | 6 | 3 | 6 événements, ~25 scripts `.mjs` | `https://mcp.vercel.com` (OAuth) |
| ecc 2.2.1 | oui | 292 (selon manifeste) | 94 | 68 (selon manifeste) | oui, avec profils | `chrome-devtools` (npx) |
| marketing-skills | `.claude-plugin/` | oui | non | non | non | non |
| context-engineering | racine | `SKILL.md` | non | non | non | non |
| ui-ux-pro-max | `skill.json` | oui | non | non | non | non |

Seuls ont été ouverts : les manifestes, les `hooks.json`, le `.mcp.json` de vercel, un exemple de commande,
d'agent et de skill. Le contenu complet des plugins n'a pas été lu.

Structure d'un plugin : `.claude-plugin/plugin.json` (nom, version, `userConfig`, chemins `skills` et `commands`),
puis selon les cas `skills/`, `commands/`, `agents/`, `hooks/hooks.json`, `.mcp.json`. Le registre
`installed_plugins.json` donne la portée (utilisateur ou projet), le chemin d'installation et le commit.

## 2. Déjà compatible chez nous

- Skills au format `SKILL.md` (`name`, `description`) : `find_skill`, `use_skill`, synchronisation de `~/.claude/skills`.
- Ajout d'un serveur MCP (stdio ou distant) avec confirmation.

## 3. Ce qui manque (idées numérotées à partir de 56)

| # | Idée | Taille |
|---|---|---|
| 56 | Lecteur de plugins en lecture seule : `installed_plugins.json`, `plugin.json`, dossier d'installation | petite |
| 57 | Skills de plugin avec espace de noms `plugin:skill`, dont `SKILL.md` à la racine et `skill.json` | petite |
| 58 | MCP de plugin : lecture du `.mcp.json`, ajout un par un avec confirmation, secrets jamais copiés | moyenne |
| 59 | Table de traduction des noms d'outils (`Read`→`read_file`, `Edit`→`edit_file`, `Bash`→`run_command`…) | petite |
| 60 | Variables de plugin : `${CLAUDE_PLUGIN_ROOT}`, `userConfig` | moyenne |
| 61 | Crochets étendus : `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `SessionEnd`, `matcher` en regex | grosse |
| 62 | Injection de contexte par un crochet (`additionalContext`) | moyenne |
| 63 | Commandes slash : `commands/*.md`, saisie `/nom`, arguments | grosse |
| 64 | Agents (sous-agents) : `agents/*.md`, tour imbriqué dans le moteur | grosse |
| 65 | Confiance par plugin liée à une empreinte (comme `hooks-approved.json`) | moyenne |
| 66 | OAuth des serveurs MCP distants (ex. vercel) | grosse |
| 67 | Marketplaces, mises à jour, liste noire (`known_marketplaces.json`, `blocklist.json`) | grosse |
| 68 | Vérification des licences avant copie | petite |

Les scripts de plugin attendent un environnement Claude (`run-hook.cmd` avec bash, lecture de `~/.claude`).
Ils ne marcheront pas tels quels sous Windows sans bash : à mesurer avant de promettre quoi que ce soit.

## 4. Lots proposés

1. **Lot 1 — skills de plugins (56, 57, 68).** Lecture seule puis copie suivie, même règle de conflit que P-011.
   Couvre 5 plugins sur 7 (sans le crochet de superpowers). Tests sur de faux dossiers de plugins.
2. **Lot 2 — MCP de plugins (58, 65 pour la partie MCP).** Confirmation par serveur, désactivé par défaut.
3. **Lot 3 — fondations des crochets (59, 60, 65).** Table des noms d'outils, variables, confiance par empreinte.
4. **Lot 4 — crochets étendus (61, 62).** Nouveaux événements, regex, contexte injecté. Cible : le crochet de superpowers.
5. **Lot 5 — commandes slash (63).** Interface de saisie et arguments.
6. **Lot 6 — agents (64).** Demande un tour imbriqué : à cadrer à part.
7. **Lot 7 — OAuth MCP et marketplaces (66, 67).** Au besoin seulement.

Ordre conseillé : 1, 2, 3, 4, puis décision sur 5 à 7 selon l'usage réel.

### État au 2026-12-07 (soir)

- **Lots 1 à 4 : faits.** Lecteur de plugins, skills, MCP, crochets (5 événements), noms d'outils, confiance par empreinte.
- **Lot 5 : fait.** Menu des commandes au « / » dans le chat quand un plugin activé en a. Le texte de la commande (`$ARGUMENTS`, `$1`…)
  remplace le message au moment de l'envoi. Rien n'est exécuté : les lignes `!bash` d'une commande restent du texte.
- **Lot 6 : fait.** Outil `run_agent` (lecture seule) : un second tour avec le prompt de l'agent et ses outils de lecture seulement
  (jamais d'écriture, de shell, d'extension ni `run_agent`), 30 appels au plus, aucune demande de permission possible.
  Il n'est offert que si un plugin activé a des agents.
- **Lot 7 : écarté** (décision de l'utilisateur) : l'OAuth MCP et les marketplaces ne sont pas faits ; un avertissement reste affiché.
- **Test de bout en bout** (`worker-plugin-turn.test.mts`) : vrai worker + faux serveur Claude. La bannière demande l'accord, le contexte du crochet
  arrive au modèle sans être enregistré dans la conversation, `run_agent` est offert, un refus empêche le crochet.

## 5. Règles à tenir

- Rien n'est écrit dans `~/.claude`. Aucune activation automatique : tout est désactivé par défaut.
- Un plugin lance du code arbitraire : confiance par plugin, liée à l'empreinte, jamais au nom seul.
- Aucun secret copié (`env`, en-têtes, jetons). Journaux sans contenu.
- Tests sur de vrais fichiers, nouveaux tests ajoutés à `tests/all.mts`, nouveaux dossiers déclarés dans `LISEZMOI.txt`.

## 6. Questions ouvertes

- Les scripts de crochets (bash, `.cmd`) sont-ils exécutables sur ta machine ? À tester sur un plugin réel.
- Faut-il des sous-agents (lot 6), ou les commandes slash suffisent-elles ?
- Quels plugins veux-tu vraiment faire marcher en premier ?
- Les noms de skills avec espace de noms (`plugin:skill`) : les garde-t-on tels quels pour `use_skill` ?
