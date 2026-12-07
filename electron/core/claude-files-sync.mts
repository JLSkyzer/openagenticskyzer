// P-011 ideas 46, 48 and 53: copy the global CLAUDE.md and the `memory/` notes of Claude's projects into the data home's
// `claude-import/`, never the other way round (`~/.claude` is only read). Same conflict rule as the skills (core/skills-sync.mts):
// a hash per file as last synced; if both sides changed, nothing is written and the conflict is reported. Nothing is deleted.
// The copies are NOT instructions: they are notes the user can read, or that find_skill-like tools may offer later.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { decide, type SyncItem } from './skills-sync.mts';

export const CLAUDE_IMPORT_DIR = 'claude-import';
export const claudeFilesManifest = (home: string) => join(home, 'claude-import.json');
export const IMPORT_FILE_MAX_BYTES = 256 * 1024;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const SAFE_SEGMENT = /^[\w.@ -]{1,200}$/;

export interface FilesSyncReport { dryRun: boolean; items: SyncItem[]; copied: number; conflicts: number }
type Manifest = { version: 1; files: Record<string, { hash: string }> };

async function readRegular(file: string): Promise<string | undefined> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > IMPORT_FILE_MAX_BYTES) return undefined;
    return await readFile(file, 'utf8');
  } catch { return undefined; }
}
async function readManifest(home: string): Promise<Manifest> {
  try {
    const parsed = JSON.parse(await readFile(claudeFilesManifest(home), 'utf8')) as Manifest;
    if (parsed?.version === 1 && parsed.files && typeof parsed.files === 'object') return parsed;
  } catch { /* first run: starting again can only make conflicts, never overwrite */ }
  return { version: 1, files: {} };
}

/** The files to copy, as `key` (the relative path under claude-import/) → absolute source. Only plain `.md` files. */
export async function listClaudeFiles(claudeHome: string, options: { claudeMd: boolean; memory: boolean }): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (options.claudeMd) found.set('CLAUDE.md', join(claudeHome, 'CLAUDE.md'));
  if (options.memory) {
    const projects = join(claudeHome, 'projects');
    for (const project of await readdir(projects).catch(() => [] as string[])) {
      if (!SAFE_SEGMENT.test(project)) continue;
      for (const note of await readdir(join(projects, project, 'memory')).catch(() => [] as string[])) {
        if (SAFE_SEGMENT.test(note) && note.endsWith('.md')) found.set(`memory/${project}/${note}`, join(projects, project, 'memory', note));
      }
    }
  }
  return found;
}

export async function syncClaudeFiles(home: string, claudeHome: string, options: { claudeMd: boolean; memory: boolean; dryRun?: boolean }): Promise<FilesSyncReport> {
  const dryRun = options.dryRun === true;
  const report: FilesSyncReport = { dryRun, items: [], copied: 0, conflicts: 0 };
  const manifest = await readManifest(home);
  for (const [key, sourceFile] of [...(await listClaudeFiles(claudeHome, options))].sort(([a], [b]) => a.localeCompare(b))) {
    const source = await readRegular(sourceFile);
    if (source === undefined) continue;
    const destFile = join(home, CLAUDE_IMPORT_DIR, ...key.split('/'));
    const dest = await readRegular(destFile);
    if (dest === undefined && await lstat(destFile).then(() => true, () => false)) {
      report.items.push({ name: key, action: 'conflit', reason: 'le fichier existant dans openagent n’est pas lisible' });
      report.conflicts++;
      continue;
    }
    const verdict = decide(sha(source), dest === undefined ? undefined : sha(dest), manifest.files[key]?.hash);
    report.items.push({ name: key, ...verdict });
    if (verdict.action === 'conflit') { report.conflicts++; continue; }
    if (verdict.action === 'copier' || verdict.action === 'mettre-a-jour') {
      report.copied++;
      if (!dryRun) {
        await mkdir(dirname(destFile), { recursive: true });
        await writeFile(`${destFile}.tmp`, source);
        await rename(`${destFile}.tmp`, destFile);
        manifest.files[key] = { hash: sha(source) };
      }
    } else if (verdict.action === 'inchange' && !dryRun && dest !== undefined && manifest.files[key] === undefined) {
      manifest.files[key] = { hash: sha(dest) };
    }
  }
  if (!dryRun) {
    await mkdir(home, { recursive: true });
    await writeFile(claudeFilesManifest(home), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return report;
}
