import { appendFile, lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, isAbsolute, basename } from 'node:path';
import { metadataDirectory } from './json-store.mts';
import { SettingsService } from './settings.mts';
import { FolderAccess } from './folder-access.mts';
import { readMirror } from './project-memory-mirror.mts';
import { listSkills, skillsBlock } from './skills.mts';

/**
 * Creates an empty OPENAGENT.md in `dir` when there is none, so that people know the file exists (the global one, in the
 * data home, and each project's). Never overwrites, never follows an existing entry; a folder that cannot be written to
 * is simply left as it is. Returns whether a file was created.
 */
export async function ensureInstructionFile(dir: string): Promise<boolean> {
  if (!isAbsolute(dir)) return false;
  try {
    await writeFile(join(dir, 'OPENAGENT.md'), '', { flag: 'wx' });
  } catch {
    return false;
  }
  // In a git repository the new file would make a clean tree look modified (the ● of the sidebar): it is excluded
  // locally (.git/info/exclude, never versioned). Whoever wants to share it with the team commits it with `git add -f`.
  try {
    const git = join(dir, '.git');
    if ((await lstat(git)).isDirectory()) {
      const exclude = join(git, 'info', 'exclude');
      await mkdir(join(git, 'info'), { recursive: true });
      let current = '';
      try { current = await readFile(exclude, 'utf8'); } catch { /* none yet */ }
      if (!current.split(/\r?\n/).some(line => line.trim() === '/OPENAGENT.md')) {
        await appendFile(exclude, `${current === '' || current.endsWith('\n') ? '' : '\n'}/OPENAGENT.md\n`);
      }
    }
  } catch { /* not a repository, or not writable: the file stays, only the git hint is missing */ }
  return true;
}

/** The global OPENAGENT.md, and the whole persistent context ahead of the system prompt, in characters. */
export const GLOBAL_INSTRUCTIONS_MAX = 20000;
export const PERSISTENT_CONTEXT_MAX = 32000;

export async function buildInstructions(options: { folder: string; home: string; base: string }) {
  if (!isAbsolute(options.folder) || !isAbsolute(options.home)) throw new Error('Chemins absolus requis');
  const folder = await realpath(options.folder);
  const metadata = await metadataDirectory(folder);
  const warnings: string[] = [];
  const load = async (file: string): Promise<string | undefined> => {
    try {
      const info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 2 * 1024 * 1024) throw new Error('Fichier redirigé ou trop volumineux');
      return (await readFile(file, 'utf8')).trim();
    } catch (e: any) {
      if (e.code !== 'ENOENT') warnings.push(`${basename(file)} non chargé (${e.code || 'format ou taille invalide'})`);
      return undefined;
    }
  };
  const blocks: string[] = [];
  // The user's own global file, like ~/.claude/CLAUDE.md: read first, for every project, then the project's file below.
  const globalInstructions = await load(join(options.home, 'OPENAGENT.md'));
  if (globalInstructions) {
    // The user's own CLAUDE.md-like file is long (a workflow, rules): a cut in the middle silently dropped its second half.
    if (globalInstructions.length > GLOBAL_INSTRUCTIONS_MAX) warnings.push(`OPENAGENT.md global tronqué à ${GLOBAL_INSTRUCTIONS_MAX} caractères (${globalInstructions.length} écrits)`);
    blocks.push(`[INSTRUCTIONS GLOBALES — OPENAGENT.md]\n${globalInstructions.slice(0, GLOBAL_INSTRUCTIONS_MAX)}\n[FIN INSTRUCTIONS GLOBALES]`);
  }
  for (const name of ['OPENAGENT.md', 'CLAUDE.md']) {
    const content = await load(join(folder, name));
    // An empty file (the OPENAGENT.md created for the user to fill in) must not hide the CLAUDE.md behind it.
    if (!content) continue;
    blocks.push(`[INSTRUCTIONS PROJET — ${name}]\n${content.slice(0, 8000)}\n[FIN INSTRUCTIONS PROJET]`);
    break;
  }
  const access = await new FolderAccess(options.home).effective(folder).catch(() => ({ folders: [] as string[], bypass: null as { exceptions: string[] } | null }));
  const extraFolders = access.folders;
  if (access.bypass) {
    const excluded = access.bypass.exceptions.map(dir => `- ${dir}`).join('\n');
    blocks.push(`[ACCÈS ÉTENDU AU DISQUE]\nL’utilisateur t’a donné accès à tout le disque, par chemin absolu, avec les outils de fichiers, sauf à ces dossiers (refusés) :\n${excluded}\nLes écritures demandent toujours son accord. Reste dans ce que la tâche demande.\n[FIN ACCÈS ÉTENDU]`);
  }
  if (extraFolders.length) {
    const list = extraFolders.map(dir => `- ${dir}`).join('\n');
    blocks.push(`[DOSSIERS AUTORISÉS EN PLUS DU PROJET]\nL’utilisateur t’a donné accès à ces dossiers (lecture et écriture avec les outils de fichiers, par chemin absolu) :\n${list}\n[FIN DOSSIERS AUTORISÉS]`);
  }
  const settings = await new SettingsService(options.home).project(folder);
  if (settings.custom_prompt.trim()) blocks.push(`[CONTEXTE PERSONNALISÉ]\n${settings.custom_prompt.slice(0, 8000)}\n[FIN CONTEXTE PERSONNALISÉ]`);
  for (const [scope, dir] of [['GLOBALE', options.home], ['PROJET', metadata]]) {
    const memory = await load(join(dir, 'memory.md'));
    if (memory) blocks.push(`[MÉMOIRE ${scope}]\n${memory.slice(-4000)}\n[FIN MÉMOIRE]`);
    else if (scope === 'PROJET') {
      // P-010 idea 32: the project's memory.md is gone (its folder was deleted and made again at this path): the copy kept
      // in the data home is used, and the model is told where it comes from. Never read when memory.md exists.
      const mirrored = await readMirror(options.home, folder);
      if (mirrored) blocks.push(`[MÉMOIRE PROJET — restaurée depuis la copie gardée par l’app : le fichier .openagent/memory.md de ce dossier n’existe plus]\n${mirrored.slice(-4000)}\n[FIN MÉMOIRE]`);
    }
  }
  const learned: string[] = [];
  const seen = new Set<string>();
  for (const dir of [metadata, options.home]) {
    const source = await load(join(dir, 'learnings.jsonl'));
    if (!source) continue;
    for (const line of source.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const value = JSON.parse(line);
        if (!value || typeof value.id !== 'string' || typeof value.confirmed !== 'boolean' || typeof value.mistake !== 'string' || typeof value.correction !== 'string') throw new Error();
        if (!value.confirmed || seen.has(value.id)) continue;
        seen.add(value.id);
        if (learned.length < 20) learned.push(`À éviter : ${value.mistake.slice(0, 500)}\nFaire plutôt : ${value.correction.slice(0, 500)}`);
      } catch { warnings.push('Une ligne invalide de learnings.jsonl a été ignorée'); }
    }
  }
  if (learned.length) blocks.push(`[LEÇONS CONFIRMÉES]\n${learned.join('\n').slice(0, 6000)}\n[FIN LEÇONS]`);
  const skills = skillsBlock(await listSkills(options.home, metadata));
  if (skills) blocks.push(skills);
  const prefix = blocks.join('\n\n');
  if (prefix.length > PERSISTENT_CONTEXT_MAX) warnings.push('Contexte persistant tronqué à 32 000 caractères');
  return { instructions: [prefix.slice(0, PERSISTENT_CONTEXT_MAX), options.base].filter(Boolean).join('\n\n'), warnings: [...new Set(warnings)] };
}
