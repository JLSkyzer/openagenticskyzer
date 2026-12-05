import { isAbsolute, basename, join, resolve } from 'node:path';
import { stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { JsonStore } from './json-store.mts';

export interface GgufEntry {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  added_at: string;
}

/** A file's identity in the library: its path resolved, case-insensitive under Windows. */
function pathKey(path: string): string {
  return process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
}

function isValidEntry(value: unknown): value is GgufEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  return typeof c.id === 'string' && typeof c.name === 'string' && typeof c.path === 'string'
    && typeof c.size_bytes === 'number' && typeof c.added_at === 'string';
}

/**
 * The user's own .gguf files ("j'importe mes fichiers .gguf dans ma librairie"): a list of REFERENCES to
 * files the user already has on disk, never a copy — a model can be many gigabytes, and copying it would
 * be slow and double the disk space for no benefit. Same pattern as FoldersService (folders.mts): a plain
 * JSON list in the app's data directory, absolute paths only, corruption tolerated as an empty list.
 */
export class GgufLibrary {
  private home: string;
  private store = new JsonStore();
  constructor(home: string) {
    if (!isAbsolute(home)) throw new Error('Répertoire de données absolu requis');
    this.home = home;
  }
  private path() {
    return join(this.home, 'gguf-library.json');
  }
  private async validEntries(): Promise<GgufEntry[]> {
    const raw = await this.store.read<unknown>(this.path(), []);
    return Array.isArray(raw) ? raw.filter(isValidEntry) : [];
  }
  /** The saved list, most recently added first — silently drops an entry whose file is gone or moved. */
  async list(): Promise<GgufEntry[]> {
    const entries = await this.validEntries();
    const present = await Promise.all(entries.map(async entry => (await this.fileOk(entry.path)) ? entry : null));
    return present.filter((entry): entry is GgufEntry => entry !== null).sort((a, b) => b.added_at.localeCompare(a.added_at));
  }
  private async fileOk(path: string): Promise<boolean> {
    try { return (await stat(path)).isFile(); } catch { return false; }
  }
  /** The list as saved, for a write: a file of the wrong shape (valid JSON, not a list) is refused, never replaced; an
   * entry this version does not recognise is kept as it is. */
  private writable(current: unknown): unknown[] {
    if (!Array.isArray(current)) throw new Error(`La bibliothèque de modèles ${this.path()} n’a pas la forme attendue (une liste) : elle est conservée telle quelle, rien n’a été modifié. Corrige ou déplace ce fichier.`);
    return current;
  }
  /** Adds a real, already-chosen .gguf file. Re-adding the same file (the same path, whatever its case under Windows)
   * refreshes its entry — size, date, path as given — under the SAME id: the active model and each project's choice
   * point at library ids. `sizeBytes` replaces the file's own size: a split model is referenced by its first part, but
   * weighs all of them. */
  async add(path: string, options: { sizeBytes?: number } = {}): Promise<GgufEntry> {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Chemin absolu requis');
    if (!path.toLowerCase().endsWith('.gguf')) throw new Error('Seuls les fichiers .gguf sont acceptés');
    const { sizeBytes } = options ?? {};
    if (sizeBytes !== undefined && (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0)) throw new Error('Taille invalide');
    let info;
    try { info = await stat(path); } catch { throw new Error('Fichier introuvable'); }
    if (!info.isFile()) throw new Error('Fichier introuvable');
    let entry!: GgufEntry;
    await this.store.update<unknown>(this.path(), [], current => {
      const saved = this.writable(current);
      const same = (value: unknown) => isValidEntry(value) && pathKey(value.path) === pathKey(path);
      const known = saved.find(same) as GgufEntry | undefined;
      entry = { id: known?.id ?? randomUUID(), name: basename(path), path, size_bytes: sizeBytes ?? info.size, added_at: new Date().toISOString() };
      return [...saved.filter(value => !same(value)), entry];
    });
    return entry;
  }
  /** Forgets an entry by id — the file itself is never touched. An unknown id is a harmless no-op. */
  async remove(id: string): Promise<GgufEntry[]> {
    await this.store.update<unknown>(this.path(), [], current =>
      this.writable(current).filter(value => !(isValidEntry(value) && value.id === id)),
    );
    return this.list();
  }
  /** The file path for a known, still-present id — null otherwise (unknown id, or the file is gone). */
  async resolve(id: string): Promise<string | null> {
    const entries = await this.list();
    return entries.find(e => e.id === id)?.path ?? null;
  }
}
