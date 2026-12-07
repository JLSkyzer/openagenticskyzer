// P-011 ideas 45, 46 and 47: copy the skills of `~/.claude/skills` into the data home's `skills/`, read-only on the Claude side.
// A manifest remembers the hash of each skill as last synced. Per skill: nothing yet at the destination → copy; only the
// source changed → update; only the destination changed (the user edited the copy) → keep it; both changed, or a skill of
// the same name that we never synced → conflict, reported and left untouched. Nothing is ever deleted and `~/.claude` is never written.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SKILL_MAX_BYTES, SKILL_NAME } from './skills.mts';
import { translateToolNames } from './claude-tool-names.mts';

export type SyncAction = 'copier' | 'mettre-a-jour' | 'inchange' | 'garder-la-copie' | 'conflit';
export interface SyncItem { name: string; action: SyncAction; reason: string }
export interface SyncReport { source: string; dryRun: boolean; items: SyncItem[]; copied: number; conflicts: number; error?: string }
type Manifest = { version: 1; skills: Record<string, { hash: string }> };

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
export const manifestFile = (home: string) => join(home, 'skills-sync.json');

async function readRegular(file: string): Promise<string | undefined> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > SKILL_MAX_BYTES) return undefined;
    return await readFile(file, 'utf8');
  } catch { return undefined; }
}

async function readManifest(home: string): Promise<Manifest> {
  try {
    const parsed = JSON.parse(await readFile(manifestFile(home), 'utf8')) as Manifest;
    if (parsed?.version === 1 && parsed.skills && typeof parsed.skills === 'object') return parsed;
  } catch { /* first run, or unreadable: start again, which can only make more conflicts, never overwrite */ }
  return { version: 1, skills: {} };
}

/** The decision for one skill, from the three hashes (source, destination, last synced). Pure. */
export function decide(source: string, dest: string | undefined, synced: string | undefined): { action: SyncAction; reason: string } {
  if (dest === undefined) return { action: 'copier', reason: 'pas encore dans openagent' };
  if (synced === undefined) return dest === source
    ? { action: 'inchange', reason: 'déjà identique' }
    : { action: 'conflit', reason: 'une compétence du même nom existe déjà dans openagent et n’a jamais été synchronisée' };
  const sourceChanged = source !== synced;
  const destChanged = dest !== synced;
  if (sourceChanged && destChanged) return dest === source
    ? { action: 'inchange', reason: 'modifiée des deux côtés, mais identique' }
    : { action: 'conflit', reason: 'modifiée des deux côtés depuis la dernière synchronisation' };
  if (sourceChanged) return { action: 'mettre-a-jour', reason: 'modifiée dans Claude' };
  if (destChanged) return { action: 'garder-la-copie', reason: 'modifiée dans openagent, la source n’a pas bougé' };
  return { action: 'inchange', reason: 'à jour' };
}

/** One skill to bring over: its name in openagent and the SKILL.md it comes from. */
export interface SkillSource { name: string; file: string }

/** `dryRun` computes the plan and writes nothing (the « voir ce qui sera copié » button). */
export async function syncSkills(home: string, claudeSkillsDir: string, opts: { dryRun?: boolean } = {}): Promise<SyncReport> {
  let names: string[];
  try { names = (await readdir(claudeSkillsDir)).sort(); }
  catch { return { source: claudeSkillsDir, dryRun: opts.dryRun === true, items: [], copied: 0, conflicts: 0, error: 'Dossier des compétences de Claude introuvable.' }; }
  return syncSkillSources(home, claudeSkillsDir, names.filter(name => SKILL_NAME.test(name)).map(name => ({ name, file: join(claudeSkillsDir, name, 'SKILL.md') })), opts);
}

/** The shared core: the same three-hash rule for any list of sources (Claude's own skills, a plugin's skills). */
export async function syncSkillSources(home: string, label: string, sources: readonly SkillSource[], opts: { dryRun?: boolean } = {}): Promise<SyncReport> {
  const dryRun = opts.dryRun === true;
  const report: SyncReport = { source: label, dryRun, items: [], copied: 0, conflicts: 0 };
  const manifest = await readManifest(home);
  const destRoot = join(home, 'skills');
  for (const { name, file } of sources) {
    if (!SKILL_NAME.test(name)) continue;
    const raw = await readRegular(file);
    if (raw === undefined) continue;
    // Claude's tool names become openagent's before the hash, so the three-hash rule compares what we actually write.
    const source = translateToolNames(raw);
    const destFile = join(destRoot, name, 'SKILL.md');
    const dest = await readRegular(destFile);
    // A destination that exists but cannot be read as a regular file (link, too big) is never replaced.
    if (dest === undefined && await lstat(destFile).then(() => true, () => false)) {
      report.items.push({ name, action: 'conflit', reason: 'le fichier existant dans openagent n’est pas lisible' });
      report.conflicts++;
      continue;
    }
    const verdict = decide(sha(source), dest === undefined ? undefined : sha(dest), manifest.skills[name]?.hash);
    report.items.push({ name, ...verdict });
    if (verdict.action === 'conflit') { report.conflicts++; continue; }
    if (verdict.action === 'copier' || verdict.action === 'mettre-a-jour') {
      report.copied++;
      if (!dryRun) {
        await mkdir(dirname(destFile), { recursive: true });
        const tmp = `${destFile}.tmp`;
        await writeFile(tmp, source);
        await rename(tmp, destFile);
        manifest.skills[name] = { hash: sha(source) };
      }
    } else if (verdict.action === 'inchange' && !dryRun && dest !== undefined && manifest.skills[name]?.hash === undefined) {
      manifest.skills[name] = { hash: sha(dest) };
    }
  }
  if (!dryRun) {
    await mkdir(home, { recursive: true });
    await writeFile(manifestFile(home), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return report;
}
