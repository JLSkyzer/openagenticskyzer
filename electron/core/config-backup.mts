// Rolling backups of the global settings (P-010, idea 39): before config.json is rewritten, a copy goes to
// `<dataHome>/backups/config.json.<date>`, the newest BACKUP_KEEP are kept, and at most one is taken per
// BACKUP_MIN_INTERVAL_MS (a burst of saves is one change to go back over). The copy never holds `hf_token`: a reset
// that « drops every custom value, secrets included » must not leave the token in a backup. A backup that cannot be
// made never stops the save (the caller ignores the failure). It never follows a link.
import { lstat, mkdir, open, readdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

export const BACKUP_DIR = 'backups';
export const BACKUP_KEEP = 10;
export const BACKUP_MIN_INTERVAL_MS = 5 * 60 * 1000;
const SECRET_KEYS = ['hf_token'];
const BACKUP_NAME = /^config\.json\.(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)$/;

/** `config.json.2026-12-07T14-38-00-000Z`: the ISO date with `:` and `.` made file-name safe, sortable as text. */
export function backupName(now: Date): string {
  return `config.json.${now.toISOString().replace(/[:.]/g, '-')}`;
}

function backupTime(name: string): number | null {
  const match = BACKUP_NAME.exec(name);
  if (!match) return null;
  const time = Date.parse(match[1].replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/, 'T$1:$2:$3.$4Z'));
  return Number.isNaN(time) ? null : time;
}

async function realBackupDir(home: string): Promise<string> {
  const dir = join(home, BACKUP_DIR);
  let stats;
  try { stats = await lstat(dir); }
  catch (error: any) {
    if (error?.code !== 'ENOENT') throw error;
    await mkdir(dir, { recursive: true });
    stats = await lstat(dir);
  }
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error(`${dir} n'est pas un vrai dossier : aucune sauvegarde n'y est écrite`);
  return dir;
}

/** The backups, oldest first. A missing folder is none; a name that is not ours is ignored. */
export async function listConfigBackups(home: string): Promise<string[]> {
  let names: string[];
  try { names = await readdir(join(home, BACKUP_DIR)); }
  catch (error: any) { if (error?.code === 'ENOENT') return []; throw error; }
  return names.filter(name => backupTime(name) !== null).sort();
}

/**
 * Copies `<home>/config.json` (without its secrets) to the backups folder, then keeps the newest `keep`. Returns the
 * name written, or null when there was nothing to back up (no file, an unreadable one), when the last backup is
 * younger than `minIntervalMs`, or when it is identical to the newest one.
 */
export async function backupConfig(home: string, now: Date = new Date(), options: { keep?: number; minIntervalMs?: number } = {}): Promise<string | null> {
  const keep = options.keep ?? BACKUP_KEEP;
  const minIntervalMs = options.minIntervalMs ?? BACKUP_MIN_INTERVAL_MS;
  const source = join(home, 'config.json');
  let raw: string;
  try {
    const stats = await lstat(source);
    if (stats.isSymbolicLink() || !stats.isFile()) return null;
    raw = await readFile(source, 'utf8');
  } catch (error: any) { if (error?.code === 'ENOENT') return null; throw error; }
  let parsed: unknown;
  try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const clean = Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([key]) => !SECRET_KEYS.includes(key)));
  const text = JSON.stringify(clean, null, 2) + '\n';
  const dir = await realBackupDir(home);
  const existing = await listConfigBackups(home);
  const newest = existing[existing.length - 1];
  if (newest) {
    const at = backupTime(newest) as number;
    if (now.getTime() - at < minIntervalMs) return null;
    try { if (await readFile(join(dir, newest), 'utf8') === text) return null; } catch { /* unreadable: take a new one */ }
  }
  const name = backupName(now);
  const handle = await open(join(dir, name), 'wx', 0o600);
  try { await handle.writeFile(text, 'utf8'); await handle.sync(); } finally { await handle.close(); }
  const all = [...existing, name].sort();
  for (const old of all.slice(0, Math.max(0, all.length - keep))) await unlink(join(dir, old)).catch(() => {});
  return name;
}
