// The folders outside a project that its agent may read and write, chosen by the user for that project (Réglages › Dossier).
// Kept in the user's data (<home>/folder-access.json), never in the project: a downloaded repository cannot grant itself
// the user's disk. Each is checked like the project itself (core/path-guard.mts): no link on the way, no .env or .git.
import { realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { canonicalFolderPath, folderKey } from './folders.mts';
import { JsonStore } from './json-store.mts';

export const MAX_EXTRA_FOLDERS = 10;
export const FOLDER_ACCESS_UNREADABLE = 'Le fichier des accès par dossier (folder-access.json) est illisible : il est laissé intact.';

/** The folders a path may be granted as: an existing directory that is not a drive or filesystem root. */
async function checkedFolder(value: unknown): Promise<string> {
  if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) throw new Error('Dossier absolu requis');
  const real = await realpath(value).catch(() => { throw new Error(`Dossier introuvable : ${value}`); });
  if (!(await stat(real)).isDirectory()) throw new Error(`Ce n’est pas un dossier : ${value}`);
  if (dirname(real) === real) throw new Error('La racine d’un disque ne peut pas être autorisée : choisis un dossier précis.');
  return real;
}

export class FolderAccess {
  private readonly file: string;
  private readonly store = new JsonStore();
  constructor(home: string) {
    if (!isAbsolute(home)) throw new Error('Répertoire de données absolu requis');
    this.file = join(home, 'folder-access.json');
  }

  private async all(): Promise<Record<string, unknown>> {
    let raw: unknown;
    try { raw = await this.store.read<unknown>(this.file, {}); } catch { throw new Error(FOLDER_ACCESS_UNREADABLE); }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(FOLDER_ACCESS_UNREADABLE);
    return { ...raw as Record<string, unknown> };
  }

  /** The extra folders of `folder`, still existing (a vanished one is simply not offered); [] without any. */
  async get(folder: unknown): Promise<string[]> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) return [];
    const entry = (await this.all())[folderKey(await canonicalFolderPath(folder))];
    if (!Array.isArray(entry)) return [];
    const alive: string[] = [];
    for (const item of entry) { try { alive.push(await checkedFolder(item)); } catch { /* gone or no longer valid */ } }
    return alive;
  }

  async set(folder: string, folders: unknown): Promise<string[]> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) throw new Error('Dossier absolu requis');
    if (!Array.isArray(folders) || folders.length > MAX_EXTRA_FOLDERS) throw new Error(`${MAX_EXTRA_FOLDERS} dossiers supplémentaires au plus`);
    const checked: string[] = [];
    for (const item of folders) {
      const real = await checkedFolder(item);
      if (!checked.some(other => folderKey(other) === folderKey(real))) checked.push(real);
    }
    const key = folderKey(await canonicalFolderPath(folder));
    await this.all();
    await this.store.update<unknown>(this.file, {}, current => ({ ...(current as Record<string, unknown>), [key]: checked }), { backup: false });
    return checked;
  }
}
