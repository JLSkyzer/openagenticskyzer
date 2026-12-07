// A project's memory outlives its folder (P-010, idea 32). Every write of `<projet>/.openagent/memory.md` is mirrored to
// `<dataHome>/project-memory/<key>.md`, the key being a hash of the project's real path: the memory a user asked the app
// to keep is not lost when the folder is deleted, and comes back when a folder is made again at the same path (the turn's
// context reads it when memory.md is missing, and says so). Forgetting is honoured: an emptied memory removes its mirror.
// Deleting a project does not delete its mirror — that is the point; « project-memory/ » is listed in LISEZMOI.txt.
// A mirror that cannot be written never stops the memory write: the callers ignore its failure.
import { lstat, mkdir, open, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { renameWithRetry } from './rename-retry.mts';

export const MIRROR_DIRECTORY = 'project-memory';
const MAX_MIRROR_BYTES = 2 * 1024 * 1024;

/** The key of a project: the SHA-256 of its real path (lower-cased on Windows, whose paths ignore case), cut to 24 hex. */
export async function projectKey(folder: string): Promise<string> {
  let real = folder;
  try { real = await realpath(folder); } catch { /* a folder already gone keeps the path it was given */ }
  return createHash('sha256').update(process.platform === 'win32' ? real.toLowerCase() : real).digest('hex').slice(0, 24);
}

const mirrorFile = async (home: string, folder: string) => join(home, MIRROR_DIRECTORY, `${await projectKey(folder)}.md`);

async function realMirrorDirectory(home: string): Promise<string> {
  const dir = join(home, MIRROR_DIRECTORY);
  let stats;
  try { stats = await lstat(dir); }
  catch (error: any) {
    if (error?.code !== 'ENOENT') throw error;
    await mkdir(dir, { recursive: true });
    stats = await lstat(dir);
  }
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error(`${dir} n'est pas un vrai dossier : copie de la mémoire non écrite`);
  return dir;
}

/** Mirrors `content` (the whole memory); an empty one removes the mirror. */
export async function writeMirror(home: string, folder: string, content: string): Promise<void> {
  const file = await mirrorFile(home, folder);
  if (!content) { await rm(file, { force: true }); return; }
  await realMirrorDirectory(home);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temp, 'wx', 0o600);
    try { await handle.writeFile(content + '\n', 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temp, file);
  } finally { await rm(temp, { force: true }); }
}

/** The mirrored memory of a project, or '' when there is none, it is not a plain file, or it is too big. Never throws. */
export async function readMirror(home: string, folder: string): Promise<string> {
  try {
    const file = await mirrorFile(home, folder);
    const stats = await lstat(file);
    if (!stats.isFile() || stats.isSymbolicLink() || stats.size > MAX_MIRROR_BYTES) return '';
    return (await readFile(file, 'utf8')).trim();
  } catch { return ''; }
}
