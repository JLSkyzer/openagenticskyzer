// The data folder explains itself. At the worker's start, the folders the user may drop files into (knowledge/,
// tools/) and the turn log's logs/ are created when missing, and LISEZMOI.txt — the one file the app owns there and
// rewrites — says what each entry is. Nothing that exists is ever modified, moved or overwritten, LISEZMOI.txt aside.
// Every entry described below is one the app really reads or writes (checked against the code, 2026-10-22):
// config.json (settings.mts), *.pre-electron.bak (json-store.mts), folders.json (folders.mts), gguf-library.json
// (gguf-library.mts), mcp.json (mcp-config.mts), prompts.json (prompts.mts: read only), trusted-projects.json
// (project-trust.mts), memory.md (memory-tools.mts, context.mts), learnings.jsonl (context.mts: read only),
// estimates.v3.json (offload-estimate.mts), redirect.json (data-home.cjs, data-dir.mts), knowledge/ (knowledge-base.mts),
// tools/ (plugin-loader.mts), models/ (catalogue-service.mts modelsDir), model-downloads.json (model-download.mts),
// catalogue-installs.json (catalogue-service.mts), project-models.json (project-models.mts), cuda-pack/ (cuda-pack.mts),
// perception/ (perception-runtime.mts for runtime/, perception-server.mts and perception-orphans.cjs for servers/),
// perception-models.json and project-perception.json (perception-store.mts), models/perception/ (catalogue-service.mts
// perceptionModelsDir), retention-archive/ (cleanup.mts), logs/turns/ (turn-log.mts),
// and per project .openagent/ (json-store.mts::metadataDirectory and the same modules, workspace.mts for trash/,
// semantic-index.mts for index/, conversations.mts for the two history files).
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { EOL } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** Created at start when missing. cuda-pack/ is not: it belongs to its installer. */
export const DATA_FOLDERS = ['knowledge', 'tools', 'logs'] as const;
export const README_FILE = 'LISEZMOI.txt';

export const DATA_HOME_ENTRIES: ReadonlyArray<{ name: string; role: string }> = [
  { name: 'config.json', role: 'Les réglages globaux, écrits par l’app quand vous enregistrez les Réglages. Il contient aussi le jeton Hugging Face s’il a été saisi : ne le partagez pas.' },
  { name: 'backups/', role: 'Les 10 dernières copies de config.json (au plus une toutes les 5 minutes), faites avant chaque réécriture des réglages. Le jeton Hugging Face n’y est jamais copié. Pour revenir en arrière : copiez une sauvegarde par-dessus config.json, app fermée.' },
  { name: 'maintenance.json', role: 'La date et le bilan de la dernière purge automatique du démarrage (affichés dans Réglages › Général). Il est réécrit à chaque démarrage.' },
  { name: 'mcp-status.json', role: 'Ce que la dernière découverte a appris de chaque serveur MCP (ses outils, ou la raison de l’échec), pour que Réglages › Outils s’en souvienne après un redémarrage. Les serveurs y sont identifiés par une empreinte, jamais par leur ligne de commande ni leur URL.' },
  { name: '*.pre-electron.bak', role: 'Une copie de sécurité d’un fichier, faite une seule fois, juste avant que cette version de l’app ne le réécrive pour la première fois.' },
  { name: 'folders.json', role: 'Les dossiers de projet ouverts récemment, ceux que montre la barre latérale.' },
  { name: 'gguf-library.json', role: 'La bibliothèque de modèles .gguf : seulement les chemins des fichiers que vous avez ajoutés. Les modèles eux-mêmes ne sont jamais copiés ni déplacés.' },
  { name: 'mcp.json', role: 'Les serveurs MCP globaux, ajoutés dans Réglages › Outils.' },
  { name: 'prompts.json', role: 'Votre bibliothèque de prompts, celle qu’ouvre la touche / dans une zone de saisie vide. L’app ne l’écrit jamais : sans ce fichier, ou s’il est illisible, elle propose ses prompts par défaut.' },
  { name: 'trusted-projects.json', role: 'Vos décisions de confiance, projet par projet : ce qu’un projet peut charger (plugins, serveurs MCP, assouplissements de permission) une fois approuvé.' },
  { name: 'memory.md', role: 'La mémoire globale. Les outils de mémoire de l’agent l’écrivent quand vous le demandez ; elle est relue au début de chaque tour.' },
  { name: 'learnings.jsonl', role: 'Les apprentissages globaux. L’app les lit (seulement les lignes confirmées) mais ne les écrit jamais.' },
  { name: 'estimates.v3.json', role: 'Les dernières estimations de répartition d’un modèle entre la carte graphique et le processeur. C’est un cache : il est recalculé s’il manque.' },
  { name: 'redirect.json', role: 'Présent seulement dans le dossier par défaut (.openagent du dossier utilisateur), quand le dossier de données a été déplacé (Réglages › Général › Répertoire de données) : il indique où se trouvent désormais les données.' },
  { name: 'knowledge/', role: 'La base de connaissances (knowledge.json), alimentée depuis la section « Base de connaissances » de la barre latérale.' },
  { name: 'tools/', role: 'Vos outils : déposez-y des fichiers .mjs (ou .mts) ; ils sont chargés au tour suivant. Les anciens plugins Python (.py) y sont signalés comme non pris en charge, jamais exécutés.' },
  { name: 'models/', role: 'Les modèles .gguf téléchargés depuis le catalogue Hugging Face (bouton du modèle › « Trouver un modèle pour ma machine »), quand aucun autre « Dossier des modèles » n’est choisi. Ils peuvent peser plusieurs gigaoctets ; un fichier .part est un téléchargement pas encore fini. Retirer un modèle de la bibliothèque ne supprime pas son fichier.' },
  { name: 'model-downloads.json', role: 'La file des téléchargements du catalogue : ceux en cours ou interrompus reprennent au démarrage suivant. Ne le modifiez pas à la main.' },
  { name: 'catalogue-installs.json', role: 'Les téléchargements lancés par « Installer et utiliser » : le modèle est activé à la fin, même si l’app a été redémarrée entre-temps.' },
  { name: 'project-models.json', role: 'Le modèle choisi pour chaque projet (Réglages › Dossier), quand il diffère du modèle par défaut. Il est gardé ici, jamais dans le projet.' },
  { name: 'cuda-pack/', role: 'Le pack CUDA optionnel, installé et retiré par son installeur (Réglages › Matériel). Ne le modifiez pas à la main.' },
  { name: 'perception/', role: 'La perception des images (Réglages › Perception). runtime/ contient le programme llama.cpp, téléchargé depuis GitHub seulement quand vous cliquez sur Installer, et retiré par le bouton Supprimer. servers/ ne contient un fichier que pendant qu’un modèle de perception tourne (un par programme lancé) : il permet d’arrêter ce programme au démarrage suivant si l’app s’est fermée brutalement. Ne le modifiez pas à la main.' },
  { name: 'perception-models.json', role: 'Les modèles de perception téléchargés, et le dossier où se trouvent leurs fichiers.' },
  { name: 'project-perception.json', role: 'Le choix de perception de chaque projet (Réglages › Perception › Ce projet) : hériter du réglage global, activée ou désactivée, et son modèle. Il est gardé ici, jamais dans le projet.' },
  { name: 'models/perception/', role: 'Les modèles de perception, rangés par dépôt Hugging Face : chacun a deux fichiers, le modèle et son projecteur d’images. Ils vont dans le « Dossier des modèles » choisi, sinon dans models/ ici. Ils ne font pas partie de la bibliothèque des modèles de discussion ; Supprimer, dans Réglages › Perception, efface leurs fichiers.' },
  { name: 'project-memory/', role: 'Une copie de la mémoire de chaque projet (memory.md), faite à chaque écriture, sous un nom qui est l’empreinte du chemin du projet. Si vous supprimez un projet puis recréez un dossier au même chemin, l’agent retrouve sa mémoire. Oubliée par l’agent, une entrée l’est aussi ici. Pour l’effacer pour de bon, supprimez le fichier de ce dossier.' },
  { name: 'retention-archive/', role: 'Les conversations des projets inutilisés au-delà de la durée de rétention, archivées par date. Elles n’y sont jamais supprimées.' },
  { name: 'logs/updates.jsonl', role: 'Le journal des mises à jour : une ligne par version prête, par échec de vérification ou de téléchargement, et par installation constatée au démarrage. Il garde les 200 dernières lignes.' },
  { name: 'logs/turns/', role: 'Le journal des tours : un fichier par jour, gardé 14 jours et 50 Mo au plus (les jours les plus anciens partent d’abord), pour diagnostiquer un tour lent ou bloqué. Son niveau se règle dans Réglages › Général › « Journal des tours ». Ce n’est pas une sauvegarde : les conversations restent dans chaque projet. Il contient les chemins des dossiers, nom d’utilisateur compris, et les textes des tours : relisez-le avant de le partager.' },
  { name: 'logs/process-errors.jsonl', role: 'Le journal des erreurs que personne n’a rattrapées dans le processus principal : date, type, message et pile, jamais le contenu d’une conversation. Il garde les 200 dernières lignes.' },
  { name: 'skills/', role: 'Vos compétences globales : un dossier par compétence, avec un fichier SKILL.md (en-tête name et description, puis les instructions). L’agent ne voit que le nom et la description, et charge le reste à la demande. L’app ne les écrit jamais ; chaque projet peut avoir les siennes dans .openagent/skills/ (elles priment).' },
  { name: 'logs/skill-runs.jsonl', role: 'Le journal des compétences chargées : date, nom, portée et réussite, jamais le contenu. Il garde les 500 dernières lignes.' },
  { name: 'hooks.json', role: 'Vos crochets globaux : des commandes lancées avant un outil de l’agent (une liste « hooks » ; event before_tool, tool, command, timeout). Le code de sortie 2 refuse l’appel, tout autre résultat le laisse passer. L’app ne l’écrit jamais ; chaque projet peut avoir le sien dans .openagent/hooks.json, qui ne tourne qu’après votre accord.' },
  { name: 'hooks-approved.json', role: 'Les crochets de projet que vous avez acceptés : le chemin du projet et l’empreinte du fichier. Modifier le fichier du projet annule l’accord.' },
  { name: 'plugin-trust.json', role: 'Les plugins de Claude dont vous avez accepté les crochets : l’identifiant du plugin et l’empreinte de ses commandes. Une mise à jour du plugin qui change une commande annule l’accord.' },
  { name: 'skills-sync.json', role: 'La mémoire de la synchronisation des compétences de Claude (Réglages › Général › Synchronisation) : pour chaque compétence copiée, l’empreinte de la version synchronisée. Elle sert à repérer ce que vous avez modifié. Sans ce fichier, les compétences de même nom sont signalées en conflit et jamais écrasées.' },
  { name: 'claude-import.json', role: 'La mémoire de la copie de CLAUDE.md et des notes memory/ de Claude : pour chaque fichier copié, l’empreinte de la version synchronisée. Sans lui, un fichier déjà présent est signalé en conflit et jamais écrasé.' },
  { name: 'claude-import/', role: 'Les copies de CLAUDE.md et des notes memory/ de Claude (Réglages › Général › Synchronisation). Ce sont des notes à lire, pas des instructions : elles ne sont jamais envoyées au modèle toutes seules. Le dossier de Claude n’est jamais modifié.' },
  { name: 'claude-transcripts/', role: 'Une copie des conversations de Claude Code, gardée avant la purge que Claude fait de ses propres fichiers (30 jours par défaut, d’après des sources tierces). Elle peut être volumineuse ; vous pouvez la supprimer, elle n’est jamais relue par l’agent.' },
  { name: README_FILE, role: 'Ce fichier.' },
  { name: '<projet>/.openagent/', role: 'Dans chaque dossier de projet : config.json (réglages du projet), conversations.json (l’historique et ses branches ; chat_history.json, celui de l’ancienne version, n’est plus que lu), memory.md et learnings.jsonl (mémoire et apprentissages du projet), index/ (l’index de recherche), trash/ (les fichiers supprimés par l’agent, récupérables) et tools/ (les outils du projet).' },
];

const INTRO = 'Dossier de données d’openagent. Ce fichier est régénéré à chaque démarrage : vos modifications seraient perdues.';

/** P-010 idea 40: every entry belongs to one of four categories, each with its own rule of retention. */
export const DATA_CATEGORIES = [
  { id: 'reglages', title: 'RÉGLAGES — ce que vous avez choisi. L’app ne les supprime jamais ; config.json a des sauvegardes tournantes.' },
  { id: 'donnees', title: 'DONNÉES — ce qui est à vous (conversations, mémoire, modèles, archives). L’app ne les supprime jamais : seule une action de votre part le fait.' },
  { id: 'caches', title: 'CACHES — ce que l’app peut recalculer ou retélécharger. Vous pouvez les supprimer app fermée, sans perdre de données.' },
  { id: 'journaux', title: 'JOURNAUX — des diagnostics écrits par l’app, supprimés automatiquement quand ils vieillissent ou grossissent (voir chaque entrée).' },
] as const;
export type DataCategory = typeof DATA_CATEGORIES[number]['id'];

const CATEGORY_OF: Readonly<Record<string, DataCategory>> = {
  'config.json': 'reglages', 'backups/': 'reglages', '*.pre-electron.bak': 'reglages', 'folders.json': 'reglages',
  'gguf-library.json': 'reglages', 'mcp.json': 'reglages', 'prompts.json': 'reglages', 'trusted-projects.json': 'reglages', 'hooks.json': 'reglages', 'hooks-approved.json': 'reglages', 'plugin-trust.json': 'reglages', 'skills-sync.json': 'reglages', 'claude-import.json': 'reglages', 'claude-import/': 'donnees', 'claude-transcripts/': 'donnees',
  'project-models.json': 'reglages', 'perception-models.json': 'reglages', 'project-perception.json': 'reglages', 'redirect.json': 'reglages',
  'memory.md': 'donnees', 'learnings.jsonl': 'donnees', 'skills/': 'donnees', 'logs/skill-runs.jsonl': 'journaux', 'logs/process-errors.jsonl': 'journaux', 'knowledge/': 'donnees', 'tools/': 'donnees', 'models/': 'donnees',
  'models/perception/': 'donnees', 'project-memory/': 'donnees', 'retention-archive/': 'donnees', '<projet>/.openagent/': 'donnees',
  'model-downloads.json': 'donnees', 'catalogue-installs.json': 'donnees',
  'estimates.v3.json': 'caches', 'mcp-status.json': 'caches', 'cuda-pack/': 'caches', 'perception/': 'caches',
  'logs/turns/': 'journaux', 'logs/updates.jsonl': 'journaux', 'maintenance.json': 'journaux', [README_FILE]: 'journaux',
};

/** The category of an entry of DATA_HOME_ENTRIES (an entry no category names reads as data, the safe side). */
export function categoryOf(name: string): DataCategory { return CATEGORY_OF[name] ?? 'donnees'; }

/** The title of each category, then its entries, `<name> — <role>`; paragraphs separated by blank lines; os.EOL line
 * ends (Notepad-friendly on Windows). */
export const README_TEXT: string = [
  INTRO,
  ...DATA_CATEGORIES.flatMap(category => [
    `=== ${category.title} ===`,
    ...DATA_HOME_ENTRIES.filter(entry => categoryOf(entry.name) === category.id).map(({ name, role }) => `${name} — ${role}`),
  ]),
].join(EOL + EOL) + EOL;

/**
 * Creates each of DATA_FOLDERS missing from `dataHome` — one level, never through a link: an entry of that name,
 * whatever it is (a folder, a file, a link or a junction), is left as it is. Returns the names it created.
 */
export async function ensureDataFolders(dataHome: string): Promise<string[]> {
  await mkdir(dataHome, { recursive: true });
  const created: string[] = [];
  for (const name of DATA_FOLDERS) {
    try {
      await mkdir(join(dataHome, name));
      created.push(name);
    } catch (error: any) {
      if (error?.code !== 'EEXIST') throw error;
    }
  }
  return created;
}

/** Writes README_TEXT to `<dataHome>/LISEZMOI.txt` through a temp file renamed over it: never half-written. */
export async function writeReadme(dataHome: string): Promise<void> {
  const file = join(dataHome, README_FILE);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, README_TEXT, { encoding: 'utf8', flag: 'wx' });
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}
