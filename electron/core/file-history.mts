// Undo for the agent's file edits (P-010, idea 43). Before edit_file rewrites a file, its bytes are kept in
// `<project>/.openagent/file-history/` (one file per version, `<time>-<id>.bak`) with an index (`index.json`). The folder
// is capped at HISTORY_MAX_BYTES: the oldest versions go first. `undoLast` puts the newest version of a file back, and
// only when the file still holds what the agent wrote (never over a change made since by someone else).
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { metadataDirectory } from './json-store.mts';
import { JsonStore } from './json-store.mts';

export const HISTORY_DIRECTORY = 'file-history';
export const HISTORY_MAX_BYTES = 200 * 1024 * 1024;
/** A file bigger than this is not kept (the cap would be spent on one version). */
export const HISTORY_MAX_FILE_BYTES = 20 * 1024 * 1024;

export interface HistoryEntry {
  id: string;
  /** The project-relative path, with `/`. */
  path: string;
  at: string;
  bytes: number;
  /** SHA-256 of what the agent wrote (the file after the edit): undo is refused when the file no longer matches it. */
  after: string;
}

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const store = new JsonStore();

async function directory(folder: string): Promise<string> {
  const dir = join(await metadataDirectory(folder), HISTORY_DIRECTORY);
  await mkdir(dir, { recursive: true });
  const info = await lstat(dir);
  if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Historique des fichiers redirigé ou invalide');
  return dir;
}

const indexFile = (dir: string) => join(dir, 'index.json');

/** The versions kept, oldest first. A missing or broken index is an empty history. */
export async function listHistory(folder: string): Promise<HistoryEntry[]> {
  try {
    const raw = await store.read<unknown>(indexFile(await directory(folder)), []);
    return Array.isArray(raw) ? raw.filter(item => item && typeof item.id === 'string' && typeof item.path === 'string' && typeof item.after === 'string') : [];
  } catch { return []; }
}

/**
 * Keeps `before` (the file as it was) for `path`, noting `after` (what is about to be written). Returns the entry, or null
 * when the file is too big or the history cannot be written: an edit is never stopped by its own history.
 */
export async function recordVersion(folder: string, path: string, before: Buffer, after: Buffer, now: Date = new Date(), maxBytes: number = HISTORY_MAX_BYTES): Promise<HistoryEntry | null> {
  if (before.length > HISTORY_MAX_FILE_BYTES) return null;
  try {
    const dir = await directory(folder);
    const entry: HistoryEntry = { id: `${now.getTime()}-${randomUUID().slice(0, 8)}`, path: path.replace(/\\/g, '/'), at: now.toISOString(), bytes: before.length, after: sha(after) };
    await writeFile(join(dir, `${entry.id}.bak`), before, { flag: 'wx', mode: 0o600 });
    await store.update<HistoryEntry[]>(indexFile(dir), [], list => {
      const next = [...(Array.isArray(list) ? list : []), entry];
      let total = next.reduce((sum, item) => sum + item.bytes, 0);
      while (total > maxBytes && next.length > 1) { const old = next.shift()!; total -= old.bytes; void rm(join(dir, `${old.id}.bak`), { force: true }); }
      return next;
    }, { backup: false });
    return entry;
  } catch { return null; }
}

export type UndoResult = { restored: string; entry: HistoryEntry } | { refused: 'no-history' | 'changed-since' | 'missing-backup' | 'unreadable' };

/**
 * Puts back the newest kept version of `path` (or of the newest edited file when `path` is omitted), writing it where the
 * file is (`target`, the path on disk the caller already checked). Refused when the file no longer holds what the agent
 * wrote — it was changed since — so an undo never throws away someone else's work. The version is removed once used.
 */
export async function undoLast(folder: string, target: (relative: string) => Promise<string>, path?: string): Promise<UndoResult> {
  const wanted = path?.replace(/\\/g, '/');
  const list = await listHistory(folder);
  const entry = [...list].reverse().find(item => !wanted || item.path === wanted);
  if (!entry) return { refused: 'no-history' };
  const dir = await directory(folder);
  let before: Buffer;
  try { before = await readFile(join(dir, `${entry.id}.bak`)); } catch { return { refused: 'missing-backup' }; }
  let file: string;
  let current: Buffer;
  try { file = await target(entry.path); current = await readFile(file); } catch { return { refused: 'unreadable' }; }
  if (sha(current) !== entry.after) return { refused: 'changed-since' };
  await writeFile(file, before);
  await store.update<HistoryEntry[]>(indexFile(dir), [], rest => (Array.isArray(rest) ? rest : []).filter(item => item.id !== entry.id), { backup: false });
  await rm(join(dir, `${entry.id}.bak`), { force: true });
  return { restored: entry.path, entry };
}
