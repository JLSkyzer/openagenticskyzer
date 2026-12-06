// What a project's agent may reach OUTSIDE the project folder, chosen by the user for that project (Réglages › Dossier):
//   - folders: extra folders it may read and write;
//   - bypass: « accès étendu », the whole disk except the exception folders (Windows, Program Files, the user's keys…).
// Kept in the user's data (<home>/folder-access.json), never in the project: a downloaded repository cannot grant itself
// the user's disk. Every path is still checked like the project's (core/path-guard.mts): no link on the way, no .env or .git.
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { canonicalFolderPath, folderKey } from './folders.mts';
import { JsonStore } from './json-store.mts';

export const MAX_EXTRA_FOLDERS = 10;
export const MAX_EXCEPTIONS = 50;
export const FOLDER_ACCESS_UNREADABLE = 'Le fichier des accès par dossier (folder-access.json) est illisible : il est laissé intact.';

/** The folders the wide access never reaches, whatever the user adds: the system, the installed programs, the user's
 * credentials and the app's own data (keys, settings). The user can add exceptions, never remove these. */
export function defaultExceptions(home: string): string[] {
  const user = homedir();
  const env = process.env;
  const list = process.platform === 'win32'
    ? [env.SystemRoot ?? 'C:\\Windows', env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.ProgramData,
      join(user, 'AppData'), join(user, '.ssh'), join(user, '.aws'), join(user, '.gnupg'), join(user, '.claude'), home]
    : ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/var', '/sys', '/proc', '/boot', '/dev', '/root',
      join(user, '.ssh'), join(user, '.aws'), join(user, '.gnupg'), join(user, '.claude'), home];
  return [...new Set(list.filter((item): item is string => typeof item === 'string' && isAbsolute(item)).map(item => resolve(item)))];
}

const same = (a: string, b: string) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
/** True when `path` is `folder` itself or inside it (the names compared without regard to case on Windows). */
export function insideFolder(folder: string, path: string): boolean {
  const rel = relative(process.platform === 'win32' ? folder.toLowerCase() : folder, process.platform === 'win32' ? path.toLowerCase() : path);
  return rel === '' || !(rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel));
}

/** The folders a path may be granted as: an existing directory that is not a drive or filesystem root. */
async function checkedFolder(value: unknown): Promise<string> {
  if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) throw new Error('Dossier absolu requis');
  const real = await realpath(value).catch(() => { throw new Error(`Dossier introuvable : ${value}`); });
  if (!(await stat(real)).isDirectory()) throw new Error(`Ce n’est pas un dossier : ${value}`);
  if (dirname(real) === real) throw new Error('La racine d’un disque ne peut pas être autorisée : choisis un dossier précis.');
  return real;
}

export interface Access {
  folders: string[];
  bypass: boolean;
  /** The exceptions the user added (the defaults are not stored). */
  exceptions: string[];
}
export interface AccessView extends Access { defaults: string[] }

const EMPTY: Access = { folders: [], bypass: false, exceptions: [] };

export class FolderAccess {
  private readonly file: string;
  private readonly home: string;
  private readonly store = new JsonStore();
  constructor(home: string) {
    if (!isAbsolute(home)) throw new Error('Répertoire de données absolu requis');
    this.home = home;
    this.file = join(home, 'folder-access.json');
  }

  private async all(): Promise<Record<string, unknown>> {
    let raw: unknown;
    try { raw = await this.store.read<unknown>(this.file, {}); } catch { throw new Error(FOLDER_ACCESS_UNREADABLE); }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(FOLDER_ACCESS_UNREADABLE);
    return { ...raw as Record<string, unknown> };
  }

  /** What is stored for the project, as saved; an older entry (a bare list of folders) reads as the folders. */
  private async stored(folder: unknown): Promise<Access> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) return { ...EMPTY };
    const entry = (await this.all())[folderKey(await canonicalFolderPath(folder))];
    const list = Array.isArray(entry) ? entry : (entry as { folders?: unknown } | undefined)?.folders;
    const object = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry as { bypass?: unknown; exceptions?: unknown } : {};
    const folders: string[] = [];
    for (const item of Array.isArray(list) ? list : []) { try { folders.push(await checkedFolder(item)); } catch { /* gone or no longer valid */ } }
    const exceptions = Array.isArray(object.exceptions) ? object.exceptions.filter((item): item is string => typeof item === 'string' && isAbsolute(item)) : [];
    return { folders, bypass: object.bypass === true, exceptions };
  }

  /** The extra folders of `folder`, still existing; [] without any. */
  async get(folder: unknown): Promise<string[]> {
    return (await this.stored(folder)).folders;
  }

  /** What the settings screen shows, with the fixed exceptions apart. */
  async read(folder: unknown): Promise<AccessView> {
    return { ...(await this.stored(folder)), defaults: defaultExceptions(this.home) };
  }

  /** What the tools apply: the extra folders, and the wide access with every exception (fixed and added) when on. */
  async effective(folder: unknown): Promise<{ folders: string[]; bypass: { exceptions: string[] } | null }> {
    const access = await this.stored(folder);
    return {
      folders: access.folders,
      bypass: access.bypass ? { exceptions: [...new Set([...defaultExceptions(this.home), ...access.exceptions])] } : null,
    };
  }

  /** Changes what is given: each part left out stays as it was. Returns the new state. */
  async update(folder: string, patch: { folders?: unknown; bypass?: unknown; exceptions?: unknown }): Promise<AccessView> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) throw new Error('Dossier absolu requis');
    const next = await this.stored(folder);
    if (patch.folders !== undefined) {
      if (!Array.isArray(patch.folders) || patch.folders.length > MAX_EXTRA_FOLDERS) throw new Error(`${MAX_EXTRA_FOLDERS} dossiers supplémentaires au plus`);
      const checked: string[] = [];
      for (const item of patch.folders) {
        const real = await checkedFolder(item);
        if (!checked.some(other => same(other, real))) checked.push(real);
      }
      next.folders = checked;
    }
    if (patch.bypass !== undefined) {
      if (typeof patch.bypass !== 'boolean') throw new Error('bypass doit être vrai ou faux');
      next.bypass = patch.bypass;
    }
    if (patch.exceptions !== undefined) {
      if (!Array.isArray(patch.exceptions) || patch.exceptions.length > MAX_EXCEPTIONS) throw new Error(`${MAX_EXCEPTIONS} exceptions au plus`);
      const kept: string[] = [];
      for (const item of patch.exceptions) {
        if (typeof item !== 'string' || !isAbsolute(item) || item.includes('\0')) throw new Error('Exception : dossier absolu requis');
        // A folder that exists is named as the disk names it (a link or a short name cannot dodge the exception).
        const real = await realpath(item).catch(() => resolve(item));
        if (!kept.some(other => same(other, real))) kept.push(real);
      }
      next.exceptions = kept;
    }
    const key = folderKey(await canonicalFolderPath(folder));
    await this.all();
    await this.store.update<unknown>(this.file, {}, current => ({ ...(current as Record<string, unknown>), [key]: next }), { backup: false });
    return { ...next, defaults: defaultExceptions(this.home) };
  }

  /** Compatibility: sets the extra folders only. Returns them. */
  async set(folder: string, folders: unknown): Promise<string[]> {
    return (await this.update(folder, { folders })).folders;
  }
}
