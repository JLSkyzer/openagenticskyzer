// The data home's own files that name absolute paths INTO the data home, and their rewrite after a move
// (core/data-dir.mts::migrateDataDir). The default models folder is <home>/models: the download queue, the « install and
// use » wishes, the .gguf library and the models_dir setting may all name it, and once the home moved those paths would
// point at a folder that is gone (a resumed download ended « dossier introuvable », a downloaded model left the library).
// A path is rewritten only when it lies inside the old home under a top-level entry that really moved; anything else —
// a path outside the home, in `<home>-other`, under an entry left behind — is kept as it is. Ids and every other field
// are kept: the active model and each project's choice point at library ids.
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { intentKey } from './catalogue-service.mts';
import { JsonStore } from './json-store.mts';

/** A path's identity: resolved, and case-insensitive under Windows. */
export function pathKey(p: string): string {
  return process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
}
export function samePath(a: string, b: string): boolean {
  return pathKey(a) === pathKey(b);
}
/** True when `inner` lies strictly below `outer`. */
export function isInside(inner: string, outer: string): boolean {
  const rel = relative(pathKey(outer), pathKey(inner));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

type Rebase = (path: unknown) => unknown;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Each file of the data home that saves paths into it, with what in it is a path. A shape it does not know is kept. */
const SAVED_PATHS: { file: string; rewrite(value: unknown, rebase: Rebase): unknown }[] = [
  {
    // core/model-download.mts: each job's folder and final file, and the .part files under their own path.
    file: 'model-downloads.json',
    rewrite(value, rebase) {
      if (!isObject(value)) return value;
      const out: Record<string, unknown> = { ...value };
      if (Array.isArray(value.jobs)) {
        out.jobs = value.jobs.map(job => {
          if (!isObject(job)) return job;
          const moved: Record<string, unknown> = { ...job };
          if ('dir' in job) moved.dir = rebase(job.dir);
          if ('finalPath' in job) moved.finalPath = rebase(job.finalPath);
          return moved;
        });
      }
      if (isObject(value.parts)) out.parts = Object.fromEntries(Object.entries(value.parts).map(([part, identity]) => [rebase(part), identity]));
      return out;
    },
  },
  {
    // core/catalogue-service.mts: a wish is keyed by [repo, variant, folder], the folder normalised: rebuilt the same way.
    file: 'catalogue-installs.json',
    rewrite(value, rebase) {
      if (!isObject(value) || !Array.isArray(value.activate)) return value;
      return {
        ...value,
        activate: value.activate.map(key => {
          let parsed: unknown;
          try { parsed = typeof key === 'string' ? JSON.parse(key) : null; } catch { return key; }
          if (!Array.isArray(parsed) || parsed.length !== 3 || !parsed.every(part => typeof part === 'string')) return key;
          const [repo, variantName, dir] = parsed as string[];
          const moved = rebase(dir);
          return moved === dir ? key : intentKey(repo, variantName, moved as string);
        }),
      };
    },
  },
  {
    // core/gguf-library.mts: a downloaded model, or a file the user imported from inside the home.
    file: 'gguf-library.json',
    rewrite(value, rebase) {
      if (!Array.isArray(value)) return value;
      return value.map(entry => (isObject(entry) && 'path' in entry ? { ...entry, path: rebase(entry.path) } : entry));
    },
  },
  {
    // core/perception-store.mts: each installed perception model's folder (under models/ by default).
    file: 'perception-models.json',
    rewrite(value, rebase) {
      if (!Array.isArray(value)) return value;
      return value.map(entry => (isObject(entry) && 'dir' in entry ? { ...entry, dir: rebase(entry.dir) } : entry));
    },
  },
  {
    // core/settings.mts: « Dossier des modèles », when the user chose a folder inside the home.
    file: 'config.json',
    rewrite(value, rebase) {
      return isObject(value) && 'models_dir' in value ? { ...value, models_dir: rebase(value.models_dir) } : value;
    },
  },
];

/**
 * Rewrites, in `newHome`, the saved paths that named a place in `oldHome` under one of the `moved` top-level entries, so
 * they name the same place in `newHome`. Only a file that itself moved is rewritten (one left behind is not in
 * `newHome`). A file that cannot be read or written is named in the returned errors and kept as it is: never replaced
 * by an empty value. Called before the redirect makes `newHome` live.
 */
export async function rebaseSavedPaths(oldHome: string, newHome: string, moved: readonly string[]): Promise<string[]> {
  const nameKey = (name: string) => (process.platform === 'win32' ? name.toLowerCase() : name);
  const movedNames = new Set(moved.map(nameKey));
  const rebase: Rebase = path => {
    if (typeof path !== 'string' || !isAbsolute(path) || !isInside(path, oldHome)) return path;
    const rest = relative(resolve(oldHome), resolve(path)); // the case of the saved path is kept (Windows relative() ignores case)
    return movedNames.has(nameKey(rest.split(sep)[0])) ? join(resolve(newHome), rest) : path;
  };
  const store = new JsonStore();
  const errors: string[] = [];
  for (const { file, rewrite } of SAVED_PATHS) {
    if (!movedNames.has(nameKey(file))) continue;
    const path = join(newHome, file);
    try {
      const current = await store.read<unknown>(path, undefined);
      if (current === undefined || JSON.stringify(rewrite(current, rebase)) === JSON.stringify(current)) continue;
      await store.update<unknown>(path, undefined, value => rewrite(value, rebase), { backup: false });
    } catch (error) {
      errors.push(`${file} : ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return errors;
}
