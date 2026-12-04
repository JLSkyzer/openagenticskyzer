import { isAbsolute, join } from 'node:path';
import { mkdir, readdir } from 'node:fs/promises';
import { isInside, rebaseSavedPaths, samePath } from './home-paths.mts';
import { JsonStore } from './json-store.mts';
import { CompleteCopyError, moveEntry } from './safe-move.mts';
import { REDIRECT_FILE, resolveDataHome } from './data-home.cjs';

export interface MigrationResult {
  moved: number;
  errors: string[];
}

/** Seams for the tests: how an entry moves (a move across drives on one drive), and the rewrite of saved paths. */
export interface MigrationSeams {
  move?: (src: string, dst: string) => Promise<void>;
  rebase?: typeof rebaseSavedPaths;
}

/**
 * Resolves the real data home at startup. The fixed OS-default location (`~/.openagent`, never
 * itself relocated) always holds a tiny redirect.json once the user has moved their data
 * elsewhere — everything else (settings, conversations, folder history…) lives at whatever it
 * points to. No redirect on disk means the default location IS the real home, as always.
 * Defined once in core/data-home.cjs, which main.cjs (at startup) and worker.mjs both use.
 */
export { resolveDataHome };

function redirectPath(defaultHome: string): string {
  return join(defaultHome, REDIRECT_FILE);
}

/** How many entries a refusal names before it only counts the rest. */
const NAMED_ENTRIES = 10;

/** Throws, naming them, when `newDir` holds any entry that is data: everything but the redirect pointer and the
 * current or default home itself (a new folder chosen as the parent of the home). */
async function refuseOccupiedTarget(newDir: string, currentHome: string, defaultHome: string): Promise<void> {
  const occupied = (await readdir(newDir)).filter(name => {
    if (name === REDIRECT_FILE) return false;
    const entry = join(newDir, name);
    return ![currentHome, defaultHome].some(home => samePath(entry, home) || isInside(home, entry));
  }).sort();
  if (occupied.length === 0) return;
  const named = occupied.slice(0, NAMED_ENTRIES).join(', ');
  const more = occupied.length > NAMED_ENTRIES ? ` et ${occupied.length - NAMED_ENTRIES} autre(s)` : '';
  throw new Error(`Le dossier ${newDir} contient déjà : ${named}${more}. Choisissez un dossier vide : rien n’a été déplacé.`);
}

/**
 * Moves EVERYTHING in `currentHome` — files and folders (knowledge/, tools/, caches, retention-archive/…) — into
 * `newDir` (created if needed), each entry through core/safe-move.mts (one rename on the same drive; across drives a
 * copy checked byte for byte before the source is removed; never over an existing entry), then points the fixed
 * redirect at `defaultHome` to `newDir`, so the next start (worker AND main process) finds it there. An entry that
 * cannot move is listed in `errors`, named, with the reason (a folder held by another program, a new folder chosen
 * inside that entry). `moved` counts top-level entries, a folder counting as one. A restart is required, as before.
 * The saved paths into the home under an entry that moved (the models folder, by default) — or whose complete copy is
 * in the new home while its source was partly removed — are rewritten to the new home first (core/home-paths.mts); a
 * file that cannot be rewritten is listed in `errors` too.
 *
 * Refused as a whole, before anything moves and before the redirect is written, when `newDir` already holds anything
 * but redirect.json (and the current or default home itself, when `newDir` contains it): pointing the next start at a
 * folder that already holds data would make that copy — possibly a stale folders.json or config.json — the live one.
 */
export async function migrateDataDir(currentHome: string, defaultHome: string, newDir: string, seams: MigrationSeams = {}): Promise<MigrationResult> {
  const move = seams.move ?? moveEntry;
  const rebase = seams.rebase ?? rebaseSavedPaths;
  if (!isAbsolute(newDir)) throw new Error('Chemin absolu requis');
  await mkdir(newDir, { recursive: true });
  const moved: string[] = [];
  // The entries whose saved paths follow them: those moved, and those whose complete checked copy is in the new home
  // while their source was partly removed (a file held open). One whose source was not removed at all keeps its paths.
  const followed: string[] = [];
  const errors: string[] = [];
  if (!samePath(newDir, currentHome)) {
    await refuseOccupiedTarget(newDir, currentHome, defaultHome);
    let entries: string[] = [];
    // Only a home that does not exist is empty. Any other failure (EPERM, EACCES, ENOTDIR…) stops here, BEFORE the
    // redirect is written: pointing at a new folder that received nothing would make the data look lost.
    try { entries = await readdir(currentHome); }
    catch (error: any) { if (error?.code !== 'ENOENT') throw error; }
    for (const name of entries) {
      if (name === REDIRECT_FILE) continue; // the pointer itself never moves with the data
      const src = join(currentHome, name);
      if (samePath(src, newDir)) continue; // the new folder, chosen inside the old one
      if (isInside(newDir, src)) { errors.push(`${name} : contient le nouveau dossier, non déplacé`); continue; }
      try {
        await move(src, join(newDir, name));
        moved.push(name);
        followed.push(name);
      } catch (error: any) {
        errors.push(`${name} : ${error instanceof Error ? error.message : String(error)}`);
        if (error instanceof CompleteCopyError && !error.sourceIntact) followed.push(name);
      }
    }
    // Before the redirect: the new home is never live with paths into the old one. Should the app die between the two,
    // the redirect still names the old home, as for any move cut short — the files there are already in their new place.
    // Whatever the rewrite throws, the data has moved: the redirect below is still written, and the failure listed.
    try { errors.push(...await rebase(currentHome, newDir, followed)); }
    catch (error) { errors.push(`chemins enregistrés : ${error instanceof Error ? error.message : String(error)}`); }
  }
  const store = new JsonStore();
  await store.update<Record<string, unknown>>(redirectPath(defaultHome), {}, () => ({ data_dir: newDir }));
  return { moved: moved.length, errors };
}
